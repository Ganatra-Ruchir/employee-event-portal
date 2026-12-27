import {after,NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {sqlPool,logAudit} from "@/server/db/server";
import {hasNullByte,sameOrigin} from "@/server/http";
import {SCOPE_SQL,trackingScope} from "@/server/modules/speakers/scope";
import {recipientAllowed,testRecipient} from "@/server/modules/speakers/config";
import {CURRENT_ADDRESS,queueFirstEmail,record,revokeInvitation} from "@/server/modules/speakers/queue";
import {USABLE} from "@/server/modules/speakers/connections";
import {mailSummary,runEmailWorker,runEmailWorkerQuietly} from "@/server/workers/email-worker";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const LIMIT=1000;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
// The latest invitation email decides the status shown; notices about changes are in the history.
const FROM=`FROM speaker_invitations i JOIN events e ON e.id=i.event_id JOIN organizations o ON o.id=e.organization_id
 LEFT JOIN v3_states st ON st.id=e.payload->>'stateId' AND st.organization_id=e.organization_id
 LEFT JOIN LATERAL (SELECT status,sent_at,last_error,available_at FROM speaker_email_jobs j WHERE invitation_id=i.id AND kind='invitation' AND ${CURRENT_ADDRESS} ORDER BY (status='superseded'),created_at DESC,id LIMIT 1) j ON true
 LEFT JOIN LATERAL (SELECT max(sent_at) AS sent_at FROM speaker_email_jobs j WHERE invitation_id=i.id AND kind='invitation' AND status='sent' AND ${CURRENT_ADDRESS}) s ON true
 LEFT JOIN google_mail_connection own ON own.organization_id=e.organization_id AND ${USABLE}
 WHERE ${SCOPE_SQL}`;
export async function GET(req:NextRequest){
 const scope=await trackingScope(req);
 if("error" in scope)return reply({error:scope.error},scope.status);
 try{
  const db=sqlPool();
  const [rows,totals,mail,handler]=await Promise.all([
   db.query(`SELECT i.id,i.recipient_email AS email,i.response,i.responded_at,i.speaker_name,i.speaker_company,i.created_at,e.id AS event_id,e.title AS event_title,e.status AS event_status,e.starts_at,o.name AS organization,COALESCE(st.name,'') AS state,COALESCE(j.status,'not_sent') AS email_status,COALESCE(j.last_error,'') AS last_error,CASE WHEN j.status='queued' THEN j.available_at END AS next_try,s.sent_at,COALESCE(NOT own.needs_reconnect,false) AS sender_ready ${FROM} ORDER BY i.created_at DESC,i.id LIMIT ${LIMIT}`,scope.args),
   db.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE s.sent_at IS NOT NULL)::int AS sent,count(*) FILTER (WHERE j.status IN ('queued','sending'))::int AS pending,count(*) FILTER (WHERE j.status='failed')::int AS failed,count(*) FILTER (WHERE i.response='accepted')::int AS accepted,count(*) FILTER (WHERE i.response='declined')::int AS declined,count(*) FILTER (WHERE i.response='pending' AND s.sent_at IS NOT NULL)::int AS awaiting,count(*) FILTER (WHERE i.response='discussion')::int AS discussion ${FROM}`,scope.args),
   mailSummary(scope.root?null:scope.user.companyId),
   scope.root?null:db.query("SELECT u.id,u.full_name FROM organizations o JOIN users u ON u.id=o.mail_handler_id WHERE o.id=$1",[scope.user.companyId]).then(r=>r.rows[0]||null)
  ]);
  // Opening Tracking also moves along anything still waiting.
  if(mail.enabled&&mail.due>0&&mail.connection&&!mail.connection.needs_reconnect&&mail.usedToday<mail.limit)after(runEmailWorkerQuietly);
  return reply({rows:rows.rows,totals:totals.rows[0],truncated:totals.rows[0].total>LIMIT,mail:{root:scope.root,canConnect:!scope.root&&handler?.id===scope.user.id,handler:handler?.full_name||null,enabled:mail.enabled,connected:Boolean(mail.connection),needsReconnect:Boolean(mail.connection?.needs_reconnect),usedToday:mail.usedToday,limit:mail.limit,testMode:Boolean(testRecipient())}});
 }catch(e){console.error("Tracking load error",e);return reply({error:"Tracking could not be loaded"},503);}
}
class Refused extends Error {constructor(message:string,public status=409){super(message);}}
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return reply({error:"Invalid request origin"},403);
 const scope=await trackingScope(req);
 if("error" in scope)return reply({error:scope.error},scope.status);
 const body=await req.json().catch(()=>null) as {action?:unknown;id?:unknown}|null;
 if(!body||typeof body.id!=="string"||body.id.length>120||hasNullByte(body)||!["send","retry","resend","revoke"].includes(String(body.action)))return reply({error:"Invalid request"},400);
 const action=String(body.action);
 // Read before taking a connection: needing a second one while holding the first can stall every request.
 const company=(await sqlPool().query("SELECT e.organization_id AS id FROM speaker_invitations i JOIN events e ON e.id=i.event_id WHERE i.id=$5 AND "+SCOPE_SQL,[...scope.args,body.id])).rows[0]?.id;
 if(!company)return reply({error:"Invitation not found"},404);
 const mail=await mailSummary(company),client=await sqlPool().connect();
 let jobId:string|null=null;
 try{
  await client.query("BEGIN");
  const inv=(await client.query("SELECT i.*,e.status AS event_status,e.starts_at FROM speaker_invitations i JOIN events e ON e.id=i.event_id WHERE i.id=$5 AND "+SCOPE_SQL+" FOR UPDATE OF i",[...scope.args,body.id])).rows[0];
  if(!inv)throw new Refused("Invitation not found",404);
  const jobs=(await client.query("SELECT id,status,created_at FROM speaker_email_jobs WHERE invitation_id=$1 AND kind='invitation' AND COALESCE(recipient_email,$2)=$2 ORDER BY (status='superseded'),created_at DESC,id",[inv.id,inv.recipient_email])).rows,last=jobs[0];
  if(action==="revoke"){
   if(inv.response==="revoked")throw new Refused("This invitation is already revoked.");
   await revokeInvitation(client,{...inv,emailed:jobs.some(j=>["sending","sent","uncertain"].includes(j.status))&&inv.event_status==="published"&&new Date(inv.starts_at)>new Date()&&inv.response!=="declined"},scope.user.id);
  }else{
   if(!mail.enabled)throw new Refused("Email sending is switched off for this portal.");
   if(!mail.connection||mail.connection.needs_reconnect)throw new Refused("The company handler needs to sign in with Google and allow sending first.");
   if(inv.event_status!=="published")throw new Refused("Publish the event before sending invitations.");
   if(new Date(inv.starts_at)<=new Date())throw new Refused("This event has already started.");
   if(inv.response==="revoked")throw new Refused("This invitation was revoked. To invite the speaker again, change their email in the event.");
   if(last&&["queued","sending"].includes(last.status)&&action!=="send")throw new Refused("An email to this speaker is already on its way.");
   if(action==="send"){
    if(last&&last.status==="queued"){await client.query("UPDATE speaker_email_jobs SET available_at=now() WHERE id=$1 AND status='queued'",[last.id]);jobId=last.id;}
    else if(last&&last.status!=="superseded")throw new Refused("This invitation was already emailed. Use Resend to send it again.");
    else{
     if(inv.response!=="pending")throw new Refused("This speaker has already answered.");
     if(!await queueFirstEmail(client,inv,scope.user.id))throw new Refused("This invitation was already emailed. Use Resend to send it again.");
     jobId=(await client.query("SELECT id FROM speaker_email_jobs WHERE invitation_id=$1 AND kind='invitation' AND status='queued'",[inv.id])).rows[0]?.id||null;
    }
   }else if(action==="retry"){
    if(last?.status!=="failed")throw new Refused("Only failed emails can be retried.");
    await client.query("UPDATE speaker_email_jobs SET status='queued',attempts=0,available_at=now(),locked_at=NULL,send_started_at=NULL WHERE id=$1",[last.id]);
    await record(client,"retry_requested",{jobId:last.id,invitationId:inv.id,eventId:inv.event_id,actorId:scope.user.id});jobId=last.id;
   }else{
    if(!last)throw new Refused("This invitation hasn't been sent yet.");
    if(["accepted","declined"].includes(inv.response))throw new Refused("This speaker has already answered.");
    if(Date.now()-new Date(last.created_at).getTime()<60_000)throw new Refused("This invitation was sent less than a minute ago. Please wait a moment.");
    jobId=randomUUID();
    // A fresh link, so the speaker can answer again after asking for a discussion.
    await client.query("UPDATE speaker_invitations SET response='pending',responded_at=NULL WHERE id=$1",[inv.id]);
    await client.query("INSERT INTO speaker_email_jobs(id,invitation_id,event_id,recipient_email,dedupe_key,kind,priority) VALUES($1,$2,$3,$4,$5,'invitation',1)",[jobId,inv.id,inv.event_id,inv.recipient_email,"resend:"+jobId]);
    await record(client,"resend_requested",{jobId,invitationId:inv.id,eventId:inv.event_id,actorId:scope.user.id});
   }
  }
  await logAudit(client,scope.user,"speaker_invitation."+action,inv.id);
  await client.query("COMMIT");
 }catch(e){
  await client.query("ROLLBACK").catch(()=>{});
  if(e instanceof Refused)return reply({error:e.message},e.status);
  console.error("Tracking action error",action,e);return reply({error:"The action could not be completed"},500);
 }finally{client.release();}
 if(action==="revoke"){after(runEmailWorkerQuietly);return reply({ok:true,message:"Invitation revoked. Its link no longer works."});}
 // Manual sends run now, so the person gets the real result rather than a guess.
 try{
  const result=await runEmailWorker({jobId,max:1}),job=(await sqlPool().query("SELECT status,last_error,available_at FROM speaker_email_jobs WHERE id=$1",[jobId])).rows[0];
  if(job?.status==="queued"&&result.skipped>0){
   const pending=(await sqlPool().query("SELECT i.recipient_email FROM speaker_invitations i JOIN speaker_email_jobs j ON j.invitation_id=i.id WHERE j.id=$1",[jobId])).rows[0];
   if(pending&&!recipientAllowed(pending.recipient_email))return reply({ok:true,message:"Email queued. It will not send until this recipient is allowed by the portal email settings."});
  }
  if(job?.status==="sent")return reply({ok:true,message:"Gmail accepted the email for sending."});
  if(job?.status==="uncertain")return reply({ok:false,message:"Gmail didn't confirm the email. It may have gone out, so check with the speaker before resending."});
  if(job?.status==="failed"||job?.status==="superseded")return reply({ok:false,message:"The email was not sent. "+job.last_error+"."});
  if(result.stopped==="daily_limit")return reply({ok:true,message:"Today's email limit is used up. This email will go out tomorrow."});
  if(result.stopped==="reconnect")return reply({ok:false,message:"The Google account needs to be reconnected. The email is waiting and will be sent after that."});
  return reply({ok:true,message:"The email is waiting and will be sent shortly."+(job?.last_error?" Last problem: "+job.last_error+".":"")});
 }catch(e){console.error("Manual send error",e);return reply({ok:true,message:"The email is waiting and will be sent shortly."});}
}
