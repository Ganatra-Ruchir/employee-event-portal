import "server-only";
import {randomUUID} from "node:crypto";
import {sqlPool} from "@/server/db/server";
import type {PoolClient} from "pg";
import type {PortalEvent} from "@/lib/portal-model";
import {dailyLimit,recipientAllowed,sendingEnabled,siteUrl,testAddress,testRecipient,allRecipientsAllowed} from "@/server/modules/speakers/config";
import {GmailError,gmailAccessToken,sendGmail} from "@/server/modules/speakers/gmail";
import type {OutgoingEmail} from "@/server/modules/speakers/mime";
import {composeEmail,senderName} from "@/server/modules/speakers/email-content";
import type {EmailKind} from "@/server/modules/speakers/email-content";
import {createInvitationToken} from "@/server/modules/speakers/invitation-token";
import {decryptToken} from "@/server/modules/speakers/token-encryption";
import {eventRevision,record} from "@/server/modules/speakers/queue";
import {JOB_CONNECTION,USABLE,connectionId,senderKey} from "@/server/modules/speakers/connections";
import type {Connection} from "@/server/modules/speakers/connections";

const ALLOWED_SQL="lower(COALESCE((SELECT recipient_email FROM speaker_invitations WHERE id=j.invitation_id AND j.kind='invitation'),(SELECT email FROM users WHERE id=j.user_id),j.recipient_email,''))";
const MAX_ATTEMPTS=5,TODAY="(now() AT TIME ZONE 'Asia/Kolkata')::date";
export type WorkerResult={sent:number;failed:number;uncertain:number;retrying:number;skipped:number;stopped:""|"disabled"|"not_connected"|"reconnect"|"google_unavailable"|"daily_limit"};
type Job={id:string;kind:EmailKind;invitation_id:string|null;user_id:string|null;event_id:string|null;recipient_email:string|null;event_revision:string|null;attempts:number;lease:string;link?:{hash:string;oldHash:string|null;oldExpiry:Date|null}};
type Claim={job:Job;message:OutgoingEmail}|"none"|"skipped"|"daily_limit"|{deferred:string};

async function transaction<T>(fn:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await sqlPool().connect();
 try{await client.query("BEGIN");const value=await fn(client);await client.query("COMMIT");return value;}
 catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
}
// The reservation and locked_at were created in the same transaction, using PostgreSQL now().
async function refund(client:PoolClient,lease:string,sender:string|null){
 await client.query("UPDATE email_sender_usage SET used=GREATEST(used-1,0) WHERE day=($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date AND sender=$2",[lease,sender]);
}
/** A worker that died mid-job: refund only if Gmail was never called. Never retry tests automatically. */
async function recoverInterrupted(){
 await transaction(async client=>{
  const stale=await client.query("SELECT id,invitation_id,event_id,kind,sender,send_started_at,locked_at::text AS lease FROM speaker_email_jobs WHERE status='sending' AND locked_at<now()-interval '5 minutes' FOR UPDATE SKIP LOCKED");
  for(const j of stale.rows){
   const status=j.send_started_at?"uncertain":j.kind==="test"?"superseded":"queued";
   if(!j.send_started_at)await refund(client,j.lease,j.sender);
   await client.query("UPDATE speaker_email_jobs SET status=$2,locked_at=NULL,attempts=GREATEST(attempts-$3,0),last_error=$4 WHERE id=$1",[j.id,status,j.send_started_at?0:1,j.send_started_at?"Sending was interrupted; delivery is unknown":"The worker was interrupted before sending"]);
   await record(client,status==="queued"?"requeued":status,{jobId:j.id,invitationId:j.invitation_id,eventId:j.event_id},"The worker was interrupted");
  }
  const expired=await client.query("UPDATE speaker_email_jobs SET status='superseded',last_error='Test expired' WHERE kind='test' AND status='queued' AND created_at<now()-interval '5 minutes' RETURNING id");
  for(const j of expired.rows)await record(client,"superseded",{jobId:j.id},"Test expired");
 });
}
/** Locks one job, checks it is still wanted, takes one unit of the daily quota and prepares the email. */
async function claim(jobId:string|null,from:Connection,excluded:string[],testOnly:boolean):Promise<Claim>{
 const client=await sqlPool().connect(),fromEmail=from.account_email,sender=senderKey(from);
 try{
  await client.query("BEGIN");
  const job=(await client.query("SELECT j.* FROM speaker_email_jobs j WHERE j.status='queued' AND j.available_at<=now() AND ($1::text IS NULL OR j.id=$1) AND NOT(j.id=ANY($2::text[])) AND ($3::boolean AND j.kind='test' OR NOT $3::boolean AND j.kind<>'test') AND ($1::text IS NOT NULL OR $4::boolean OR  "+ALLOWED_SQL+"=$5) AND ("+JOB_CONNECTION+")=$6 ORDER BY j.priority,j.available_at,j.created_at LIMIT 1 FOR UPDATE OF j SKIP LOCKED",[jobId,excluded,testOnly,allRecipientsAllowed(),testRecipient()||"__no_recipient__",from.id])).rows[0] as Job|undefined;
  if(!job){await client.query("ROLLBACK");return "none";}
  const ids={jobId:job.id,invitationId:job.invitation_id,eventId:job.event_id};
  const drop=async(status:"superseded"|"failed",reason:string)=>{await client.query("UPDATE speaker_email_jobs SET status=$2,last_error=$3 WHERE id=$1",[job.id,status,reason]);await record(client,status,ids,reason);await client.query("COMMIT");return "skipped" as const;};
  // An event save locks the invitation first. Skipping, rather than waiting, makes a deadlock impossible.
  const inv=job.invitation_id?(await client.query("SELECT * FROM speaker_invitations WHERE id=$1 FOR UPDATE SKIP LOCKED",[job.invitation_id])).rows[0]:null;
  if(job.invitation_id&&!inv){await client.query("ROLLBACK");return {deferred:job.id};}
  const eventId=job.event_id||inv?.event_id;
  const found=eventId?(await client.query("SELECT e.status,e.starts_at,e.payload,o.name AS organization FROM events e JOIN organizations o ON o.id=e.organization_id WHERE e.id=$1",[eventId])).rows[0]:null;
  const event=found?.payload as PortalEvent|undefined;
  const person=job.user_id?(await client.query("SELECT u.full_name,u.email FROM users u JOIN registrations r ON r.user_id=u.id AND r.event_id=$2 WHERE u.id=$1 AND u.status='active' AND r.status IN ('going','waitlisted')",[job.user_id,eventId])).rows[0]:null;
  if(job.kind!=="test"){
   if(!event)return await drop("superseded","The event no longer exists");
   if(job.user_id&&!person)return await drop("superseded","No longer registered");
   if(job.kind!=="cancellation"&&new Date(found.starts_at)<=new Date())return await drop("superseded","The event has started");
   if(job.kind==="cancellation"?found.status!=="cancelled":job.kind!=="revoked"&&found.status!=="published")return await drop("superseded","The event is no longer published");
   if(job.kind==="invitation"&&inv?.response!=="pending")return await drop("superseded","Already answered or withdrawn");
   if(job.kind==="revoked"&&inv?.response!=="revoked"&&job.recipient_email===inv?.recipient_email)return await drop("superseded","The invitation is active again");
   if((job.kind==="event_update"||job.kind==="cancellation")&&inv&&["declined","revoked"].includes(inv.response))return await drop("superseded","Speaker is no longer taking part");
   if(job.kind==="event_update"&&job.event_revision!==eventRevision(event))return await drop("superseded","The details changed again");
  }
  const to=String(job.kind==="invitation"?inv.recipient_email:person?.email||job.recipient_email||"").toLowerCase();
  if(job.kind==="test"?(!to||to!==testAddress(fromEmail)):!recipientAllowed(to)){
   await client.query("ROLLBACK");return {deferred:job.id};
  }
  // One statement, so workers running at the same moment can never exceed the limit together.
  const quota=await client.query("INSERT INTO email_sender_usage(day,sender,used) SELECT "+TODAY+",$2,1 WHERE $1::int>0 ON CONFLICT(day,sender) DO UPDATE SET used=email_sender_usage.used+1 WHERE email_sender_usage.used<$1::int RETURNING used",[dailyLimit(),sender]);
  if(!quota.rowCount){await client.query("ROLLBACK");return "daily_limit";}
  let link:string|undefined,issued:Job["link"];
  if(job.kind==="invitation"){
   // The secret exists only in this email. A newer email replaces older links.
   const {token,hash}=createInvitationToken();
   await client.query("UPDATE speaker_invitations SET token_hash=$2,expires_at=LEAST($3::timestamptz,now()+interval '30 days') WHERE id=$1",[inv.id,hash,found.starts_at]);
   link=siteUrl()+"/speaker-response#token="+token;issued={hash,oldHash:inv.token_hash,oldExpiry:inv.expires_at};
  }
  const lease=(await client.query("UPDATE speaker_email_jobs SET status='sending',attempts=attempts+1,locked_at=now(),send_started_at=NULL,recipient_email=$2,connection_id=$3,sender=$4 WHERE id=$1 RETURNING locked_at::text AS lease",[job.id,to,from.id,sender])).rows[0].lease as string;
  const organization=found?.organization||"Employee Volunteer System";
  const content=composeEmail({kind:job.kind,name:inv?.speaker_name||person?.full_name||"there",organization,site:siteUrl(),event,topic:inv?.talk_title,speaker:Boolean(inv),link});
  await client.query("COMMIT");
  return {job:{...job,lease,link:issued,attempts:job.attempts+1},message:{to,fromEmail,fromName:senderName(found?.organization),replyTo:event?.contactEmail||undefined,boundaryId:randomUUID(),...content}};
 }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
}
/** `used` is the connection this worker started with: a problem with it says nothing about a newer one. */
async function connectionProblem(error:GmailError,used:Connection,db:Pick<PoolClient,"query">=sqlPool()){
 await db.query("UPDATE google_mail_connection SET last_error=$1,last_error_at=now(),needs_reconnect=needs_reconnect OR $2 WHERE id=$4 AND encrypted_refresh_token=$3",[error.message,error.kind==="auth",used.encrypted_refresh_token,used.id]);
}
/** Sends due emails one at a time. Safe to run from several places at once. */
export async function runEmailWorker({max=10,budgetMs=40_000,jobId=null as string|null,testOnly=false}={}):Promise<WorkerResult>{
 const result:WorkerResult={sent:0,failed:0,uncertain:0,retrying:0,skipped:0,stopped:""},db=sqlPool(),end=Date.now()+budgetMs;
 if(testOnly&&!jobId||!testOnly&&!sendingEnabled())return {...result,stopped:"disabled"};
 await recoverInterrupted();
 // Mailboxes that have waited longest go first, so one busy company can't hold up the others.
 const connections=(await db.query("SELECT id,organization_id,encrypted_refresh_token,account_email,needs_reconnect FROM google_mail_connection ORDER BY last_success_at NULLS FIRST,id")).rows as Connection[];
 if(jobId){
  // One chosen email: only its own mailbox matters, and the caller wants to know what went wrong with it.
  const wanted=(await db.query("SELECT "+JOB_CONNECTION+" AS id FROM speaker_email_jobs j WHERE j.id=$1",[jobId])).rows[0]?.id,own=connections.find(c=>c.id===wanted);
  if(!own)return {...result,stopped:"not_connected"};
  await sendFrom(own,result,{max,end,jobId,testOnly});return result;
 }
 if(!connections.length)return {...result,stopped:"not_connected"};
 for(const c of connections){
  if(Date.now()>=end||result.sent+result.failed+result.uncertain+result.retrying+result.skipped>=max)break;
  await sendFrom(c,result,{max,end,jobId,testOnly});
 }
 return result;
}
/** Sends the due emails that belong to one mailbox. A problem here never affects another mailbox. */
async function sendFrom(connection:Connection,result:WorkerResult,{max,end,jobId,testOnly}:{max:number;end:number;jobId:string|null;testOnly:boolean}){
 const db=sqlPool();
 if(connection.needs_reconnect){result.stopped="reconnect";return;}
 if(!(await db.query("SELECT 1 FROM speaker_email_jobs j WHERE status='queued' AND available_at<=now() AND ($1::text IS NULL OR id=$1) AND (kind='test')=$2 AND ($1::text IS NOT NULL OR $3::boolean OR "+ALLOWED_SQL+"=$4) AND ("+JOB_CONNECTION+")=$5 LIMIT 1",[jobId,testOnly,allRecipientsAllowed(),testRecipient()||"__no_recipient__",connection.id])).rowCount)return;
 let accessToken:string;
 try{
  let refresh:string;try{refresh=decryptToken(connection.encrypted_refresh_token);}catch{throw new GmailError("auth","The saved connection can't be read with the current encryption key");}
  accessToken=await gmailAccessToken(refresh);
 }catch(e){if(!(e instanceof GmailError))throw e;await connectionProblem(e,connection);result.stopped=e.kind==="auth"?"reconnect":"google_unavailable";return;}
 const excluded:string[]=[];
 for(let n=result.sent+result.failed+result.uncertain+result.retrying+result.skipped;n<max&&Date.now()<end;n++){
  const claimed=await claim(jobId,connection,excluded,testOnly);
  if(claimed==="none")break;
  if(claimed==="daily_limit"){result.stopped="daily_limit";break;}
  if(claimed==="skipped"){result.skipped++;continue;}
  if("deferred" in claimed){excluded.push(claimed.deferred);result.skipped++;continue;}
  const {job,message}=claimed,ids={jobId:job.id,invitationId:job.invitation_id,eventId:job.event_id};
  if(!(await db.query("UPDATE speaker_email_jobs SET send_started_at=now() WHERE id=$1 AND status='sending' AND locked_at=$2::timestamptz RETURNING id",[job.id,job.lease])).rowCount)continue;
  let gmailId:string;
  try{gmailId=await sendGmail(accessToken,message);}
  catch(e){
   const failure=e instanceof GmailError?e:new GmailError("uncertain","Unexpected problem while sending");
   await transaction(async client=>{
    if(!(await client.query("SELECT id FROM speaker_email_jobs WHERE id=$1 AND status='sending' AND locked_at=$2::timestamptz FOR UPDATE",[job.id,job.lease])).rowCount)return;
    if(failure.kind==="uncertain"){
     await client.query("UPDATE speaker_email_jobs SET status='uncertain',locked_at=NULL,last_error=$2 WHERE id=$1",[job.id,failure.message]);
     await record(client,"uncertain",ids,failure.message);result.uncertain++;return;
    }
    await refund(client,job.lease,senderKey(connection));
    // The new link never went out, so the one in the previous email keeps working.
    if(job.link)await client.query("UPDATE speaker_invitations SET token_hash=$3,expires_at=$4 WHERE id=$1 AND token_hash=$2",[job.invitation_id,job.link.hash,job.link.oldHash,job.link.oldExpiry]);
    if(failure.kind==="auth"){
     await client.query("UPDATE speaker_email_jobs SET status='queued',attempts=GREATEST(attempts-1,0),locked_at=NULL,send_started_at=NULL,last_error=$2 WHERE id=$1",[job.id,failure.message]);
     await connectionProblem(failure,connection,client);await record(client,"requeued",ids,failure.message);result.stopped="reconnect";return;
    }
    if(failure.kind==="temporary"&&job.attempts<MAX_ATTEMPTS&&job.kind!=="test"){
     const minutes=2**job.attempts;
     await client.query("UPDATE speaker_email_jobs SET status='queued',locked_at=NULL,send_started_at=NULL,last_error=$2,available_at=now()+$3::int*interval '1 minute' WHERE id=$1",[job.id,failure.message,minutes]);
     await record(client,"retry_scheduled",ids,failure.message+". Trying again in "+minutes+" minutes");result.retrying++;return;
    }
    await client.query("UPDATE speaker_email_jobs SET status='failed',locked_at=NULL,last_error=$2 WHERE id=$1",[job.id,failure.message]);
    await record(client,"failed",ids,failure.message);result.failed++;
   });
   if(failure.kind==="auth")break;
   continue;
  }
  await transaction(async client=>{
   if(!(await client.query("UPDATE speaker_email_jobs SET status='sent',sent_at=now(),provider_message_id=$2,locked_at=NULL,last_error='' WHERE id=$1 AND status='sending' AND locked_at=$3::timestamptz RETURNING id",[job.id,gmailId,job.lease])).rowCount)return;
   await client.query("UPDATE google_mail_connection SET last_success_at=now(),last_error='',last_error_at=NULL WHERE id=$1",[connection.id]);
   await record(client,"sent",ids,connection.account_email?"From "+connection.account_email:"Accepted by Gmail");result.sent++;
  });
 }
}
/** For use after a response has been sent: never throws, and stops well before the 60-second request limit. The scheduled run picks up anything left over. */
export async function runEmailWorkerQuietly(){try{await runEmailWorker({budgetMs:25_000});}catch(e){console.error("Email worker error",e);}}
/** The company's mailbox, or no connection while its handler hasn't allowed sending. Without a company there is none. */
export async function mailSummary(organizationId:string|null){
 const db=sqlPool();
 const connection=organizationId?(await db.query("SELECT own.id,own.account_email,own.needs_reconnect,own.last_error,own.last_error_at,own.last_success_at,own.connected_at,own.updated_at FROM google_mail_connection own WHERE own.id=$1 AND "+USABLE,[connectionId(organizationId)])).rows[0]||null:null;
 const [usage,waiting]=await Promise.all([
  db.query("SELECT used FROM email_sender_usage WHERE sender=$1 AND day="+TODAY,[connection?senderKey(connection):""]),
  db.query("SELECT count(*)::int AS n,count(*) FILTER (WHERE available_at<=now() AND ($1::boolean OR  "+ALLOWED_SQL+"=$2))::int AS due FROM speaker_email_jobs j WHERE status='queued' AND kind<>'test' AND EXISTS (SELECT 1 FROM events e WHERE e.id=j.event_id AND e.organization_id=$3)",[allRecipientsAllowed(),testRecipient()||"__no_recipient__",organizationId||""])
 ]);
 return {connection,usedToday:Number(usage.rows[0]?.used||0),limit:dailyLimit(),waiting:waiting.rows[0].n as number,due:waiting.rows[0].due as number,enabled:sendingEnabled()};
}
