import "server-only";
import {randomUUID} from "node:crypto";
import {sqlPool} from "@/server/db/server";
import type {PortalEvent} from "@/lib/portal-model";
import {dailyLimit,recipientAllowed,sendingEnabled,siteUrl} from "@/server/modules/speakers/config";
import {GmailError,gmailAccessToken,sendGmail} from "@/server/modules/speakers/gmail";
import type {OutgoingEmail} from "@/server/modules/speakers/gmail";
import {composeEmail} from "@/server/modules/speakers/email-content";
import type {EmailKind} from "@/server/modules/speakers/email-content";
import {createInvitationToken} from "@/server/modules/speakers/invitation-token";
import {decryptToken} from "@/server/modules/speakers/token-encryption";
import {eventRevision,record} from "@/server/modules/speakers/queue";

const MAX_ATTEMPTS=5,TODAY="(now() AT TIME ZONE 'Asia/Kolkata')::date";
export type WorkerResult={sent:number;failed:number;uncertain:number;retrying:number;skipped:number;stopped:""|"disabled"|"not_connected"|"reconnect"|"google_unavailable"|"daily_limit"};
type Job={id:string;kind:EmailKind;invitation_id:string|null;user_id:string|null;event_id:string|null;recipient_email:string|null;event_revision:string|null;attempts:number};
type Claim={job:Job;message:OutgoingEmail}|"none"|"skipped"|"daily_limit";

/** A worker that died mid-job: safe to redo if Gmail was never called, otherwise the outcome is unknown. */
async function recoverInterrupted(){
 const db=sqlPool();
 const r=await db.query("UPDATE speaker_email_jobs SET status=CASE WHEN send_started_at IS NULL THEN 'queued' ELSE 'uncertain' END,locked_at=NULL,last_error=CASE WHEN send_started_at IS NULL THEN last_error ELSE 'Sending was interrupted, so the email may or may not have gone out' END WHERE status='sending' AND locked_at<now()-interval '5 minutes' RETURNING id,invitation_id,event_id,status");
 for(const j of r.rows)await record(db,j.status==="queued"?"requeued":"uncertain",{jobId:j.id,invitationId:j.invitation_id,eventId:j.event_id},"The worker was interrupted");
}
/** Locks one job, checks it is still wanted, takes one unit of the daily quota and prepares the email. */
async function claim(jobId:string|null,fromEmail:string|null):Promise<Claim>{
 const client=await sqlPool().connect();
 try{
  await client.query("BEGIN");
  const job=(await client.query("SELECT * FROM speaker_email_jobs WHERE status='queued' AND available_at<=now() AND ($1::text IS NULL OR id=$1) ORDER BY priority,available_at,created_at LIMIT 1 FOR UPDATE SKIP LOCKED",[jobId])).rows[0] as Job|undefined;
  if(!job){await client.query("ROLLBACK");return "none";}
  const ids={jobId:job.id,invitationId:job.invitation_id,eventId:job.event_id};
  const drop=async(status:"superseded"|"failed",reason:string)=>{await client.query("UPDATE speaker_email_jobs SET status=$2,last_error=$3 WHERE id=$1",[job.id,status,reason]);await record(client,status,ids,reason);await client.query("COMMIT");return "skipped" as const;};
  // An event save locks the invitation first. Skipping, rather than waiting, makes a deadlock impossible.
  const inv=job.invitation_id?(await client.query("SELECT * FROM speaker_invitations WHERE id=$1 FOR UPDATE SKIP LOCKED",[job.invitation_id])).rows[0]:null;
  if(job.invitation_id&&!inv){await client.query("ROLLBACK");return "none";}
  const eventId=job.event_id||inv?.event_id;
  const found=eventId?(await client.query("SELECT e.status,e.starts_at,e.payload,o.name AS organization FROM events e JOIN organizations o ON o.id=e.organization_id WHERE e.id=$1",[eventId])).rows[0]:null;
  const event=found?.payload as PortalEvent|undefined;
  const person=job.user_id?(await client.query("SELECT u.full_name,u.email FROM users u JOIN registrations r ON r.user_id=u.id AND r.event_id=$2 WHERE u.id=$1 AND u.status='active' AND r.status IN ('going','waitlisted')",[job.user_id,eventId])).rows[0]:null;
  if(job.kind!=="test"){
   if(!event)return await drop("superseded","The event no longer exists");
   if(job.user_id&&!person)return await drop("superseded","No longer registered");
   if(new Date(found.starts_at)<=new Date())return await drop("superseded","The event has started");
   if(job.kind==="cancellation"?found.status!=="cancelled":job.kind!=="revoked"&&found.status!=="published")return await drop("superseded","The event is no longer published");
   if(job.kind==="invitation"&&inv?.response!=="pending")return await drop("superseded","Already answered or withdrawn");
   if(job.kind==="revoked"&&inv?.response!=="revoked")return await drop("superseded","The invitation is active again");
   if((job.kind==="event_update"||job.kind==="cancellation")&&inv&&["declined","revoked"].includes(inv.response))return await drop("superseded","Speaker is no longer taking part");
   if(job.kind==="event_update"&&job.event_revision!==eventRevision(event))return await drop("superseded","The details changed again");
  }
  const to=String(job.kind==="invitation"?inv.recipient_email:person?.email||job.recipient_email||"").toLowerCase();
  if(!recipientAllowed(to))return await drop("failed","Blocked: only the approved test address may receive email for now");
  // One statement, so workers running at the same moment can never exceed the limit together.
  const quota=await client.query("INSERT INTO email_daily_usage(day,used) SELECT "+TODAY+",1 WHERE $1::int>0 ON CONFLICT(day) DO UPDATE SET used=email_daily_usage.used+1 WHERE email_daily_usage.used<$1::int RETURNING used",[dailyLimit()]);
  if(!quota.rowCount){await client.query("ROLLBACK");return "daily_limit";}
  let link:string|undefined;
  if(job.kind==="invitation"){
   // The secret exists only in this email. A newer email replaces older links.
   const {token,hash}=createInvitationToken();
   await client.query("UPDATE speaker_invitations SET token_hash=$2,expires_at=LEAST($3::timestamptz,now()+interval '30 days') WHERE id=$1",[inv.id,hash,found.starts_at]);
   link=siteUrl()+"/speaker-response#token="+token;
  }
  await client.query("UPDATE speaker_email_jobs SET status='sending',attempts=attempts+1,locked_at=now(),send_started_at=NULL,recipient_email=$2 WHERE id=$1",[job.id,to]);
  await client.query("COMMIT");
  const organization=found?.organization||"Employee Volunteer System";
  const content=composeEmail({kind:job.kind,name:inv?.speaker_name||person?.full_name||"there",organization,site:siteUrl(),event,topic:inv?.talk_title,speaker:Boolean(inv),link});
  return {job:{...job,attempts:job.attempts+1},message:{to,fromEmail,fromName:organization,replyTo:event?.contactEmail||undefined,messageId:randomUUID(),...content}};
 }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
}
async function connectionProblem(error:GmailError){
 await sqlPool().query("UPDATE google_mail_connection SET last_error=$1,last_error_at=now(),needs_reconnect=needs_reconnect OR $2 WHERE id='primary'",[error.message,error.kind==="auth"]);
}
/** Sends due emails one at a time. Safe to run from several places at once. */
export async function runEmailWorker({max=10,budgetMs=40_000,jobId=null as string|null}={}):Promise<WorkerResult>{
 const result:WorkerResult={sent:0,failed:0,uncertain:0,retrying:0,skipped:0,stopped:""},db=sqlPool(),end=Date.now()+budgetMs;
 if(!sendingEnabled())return {...result,stopped:"disabled"};
 await recoverInterrupted();
 const connection=(await db.query("SELECT encrypted_refresh_token,account_email,needs_reconnect FROM google_mail_connection WHERE id='primary'")).rows[0];
 if(!connection)return {...result,stopped:"not_connected"};
 if(connection.needs_reconnect)return {...result,stopped:"reconnect"};
 if(!(await db.query("SELECT 1 FROM speaker_email_jobs WHERE status='queued' AND available_at<=now() AND ($1::text IS NULL OR id=$1) LIMIT 1",[jobId])).rowCount)return result;
 let accessToken:string;
 try{
  let refresh:string;try{refresh=decryptToken(connection.encrypted_refresh_token);}catch{throw new GmailError("auth","The saved connection can't be read with the current encryption key");}
  accessToken=await gmailAccessToken(refresh);
 }catch(e){if(!(e instanceof GmailError))throw e;await connectionProblem(e);return {...result,stopped:e.kind==="auth"?"reconnect":"google_unavailable"};}
 for(let n=0;n<max&&Date.now()<end;n++){
  const claimed=await claim(jobId,connection.account_email);
  if(claimed==="none")break;
  if(claimed==="daily_limit"){result.stopped="daily_limit";break;}
  if(claimed==="skipped"){result.skipped++;continue;}
  const {job,message}=claimed,ids={jobId:job.id,invitationId:job.invitation_id,eventId:job.event_id};
  await db.query("UPDATE speaker_email_jobs SET send_started_at=now() WHERE id=$1",[job.id]);
  let gmailId:string;
  try{gmailId=await sendGmail(accessToken,message);}
  catch(e){
   const failure=e instanceof GmailError?e:new GmailError("uncertain","Unexpected problem while sending");
   if(failure.kind==="uncertain"){
    await db.query("UPDATE speaker_email_jobs SET status='uncertain',locked_at=NULL,last_error=$2 WHERE id=$1",[job.id,failure.message]);
    await record(db,"uncertain",ids,failure.message);result.uncertain++;continue;
   }
   // Gmail definitely refused it, so today's allowance is given back.
   await db.query("UPDATE email_daily_usage SET used=GREATEST(used-1,0) WHERE day="+TODAY);
   if(failure.kind==="auth"){
    await db.query("UPDATE speaker_email_jobs SET status='queued',attempts=attempts-1,locked_at=NULL,send_started_at=NULL,last_error=$2 WHERE id=$1",[job.id,failure.message]);
    await connectionProblem(failure);await record(db,"requeued",ids,failure.message);result.stopped="reconnect";break;
   }
   if(failure.kind==="temporary"&&job.attempts<MAX_ATTEMPTS){
    const minutes=2**job.attempts;
    await db.query("UPDATE speaker_email_jobs SET status='queued',locked_at=NULL,send_started_at=NULL,last_error=$2,available_at=now()+$3::int*interval '1 minute' WHERE id=$1",[job.id,failure.message,minutes]);
    await record(db,"retry_scheduled",ids,failure.message+". Trying again in "+minutes+" minutes");result.retrying++;continue;
   }
   await db.query("UPDATE speaker_email_jobs SET status='failed',locked_at=NULL,last_error=$2 WHERE id=$1",[job.id,failure.message]);
   await record(db,"failed",ids,failure.message);result.failed++;continue;
  }
  await db.query("UPDATE speaker_email_jobs SET status='sent',sent_at=now(),provider_message_id=$2,locked_at=NULL,last_error='' WHERE id=$1",[job.id,gmailId]);
  await db.query("UPDATE google_mail_connection SET last_success_at=now(),last_error='',last_error_at=NULL WHERE id='primary'");
  await record(db,"sent",ids,"Accepted by Gmail");result.sent++;
 }
 return result;
}
/** For use after a response has been sent: never throws. The scheduled run picks up anything left over. */
export async function runEmailWorkerQuietly(){try{await runEmailWorker();}catch(e){console.error("Email worker error",e);}}
export async function mailSummary(){
 const db=sqlPool();
 const [connection,usage,waiting]=await Promise.all([
  db.query("SELECT account_email,needs_reconnect,last_error,last_error_at,last_success_at,connected_at,updated_at FROM google_mail_connection WHERE id='primary'"),
  db.query("SELECT used FROM email_daily_usage WHERE day="+TODAY),
  db.query("SELECT count(*)::int AS n,count(*) FILTER (WHERE available_at<=now())::int AS due FROM speaker_email_jobs WHERE status='queued'")
 ]);
 return {connection:connection.rows[0]||null,usedToday:Number(usage.rows[0]?.used||0),limit:dailyLimit(),waiting:waiting.rows[0].n as number,due:waiting.rows[0].due as number,enabled:sendingEnabled()};
}
