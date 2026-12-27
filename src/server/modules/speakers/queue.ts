import "server-only";
import {createHash,randomUUID} from "node:crypto";
import type {PoolClient} from "pg";
import type {PortalEvent,Speaker} from "@/lib/portal-model";
import {sendingEnabled} from "@/server/modules/speakers/config";
import {validWorkEmail} from "@/lib/people/location-validation";
type Db=Pick<PoolClient,"query">;
export class InvitationError extends Error {}
/** undefined email = leave the saved address alone; "" = remove it. */
export type SpeakerInvite={speakerId:string;email?:string;send:boolean;name:string;company:string;talk:string};
export const validEmail=(email:string)=>validWorkEmail(email);
/** `raw` is what the browser sent; `clean` is the same list after sanitizing, in the same order. */
export function parseSpeakerInvites(raw:Speaker[],clean:Speaker[]):SpeakerInvite[]{
 const seen=new Set<string>();
 return clean.map((s,i)=>{
  const given=raw[i]?.invitationEmail;
  if(seen.has(s.id)||given!==undefined&&typeof given!=="string")throw new InvitationError("Invalid speaker list");
  seen.add(s.id);
  const email=given===undefined?undefined:given.trim().toLowerCase();
  if(email&&!validEmail(email))throw new InvitationError("Enter a valid invitation email for "+(s.name||"speaker "+(i+1))+".");
  return {speakerId:s.id,email,send:raw[i]?.sendInvitation!==false,name:s.name,company:s.company,talk:s.talkTitle};
 });
}
/** Identifies the date, time and place an update email talks about. */
export function eventRevision(e:Pick<PortalEvent,"startsAt"|"endsAt"|"format"|"location"|"onlineLink">){
 return createHash("sha256").update(JSON.stringify([Date.parse(e.startsAt),Date.parse(e.endsAt),e.format,e.format==="online"?"":e.location,e.format==="in_person"?"":e.onlineLink])).digest("hex").slice(0,32);
}
export async function record(db:Db,action:string,ids:{invitationId?:string|null;jobId?:string|null;eventId?:string|null;actorId?:string|null},detail=""){
 await db.query("INSERT INTO speaker_email_history(invitation_id,job_id,event_id,actor_user_id,action,detail) VALUES($1,$2,$3,$4,$5,$6)",[ids.invitationId||null,ids.jobId||null,ids.eventId||null,ids.actorId||null,action,detail.slice(0,300)]);
}
/** Emails to an address that has since been replaced don't count for the new one. */
export const CURRENT_ADDRESS="COALESCE(j.recipient_email,i.recipient_email)=i.recipient_email";
const EMAILED="EXISTS (SELECT 1 FROM speaker_email_jobs j WHERE j.invitation_id=i.id AND "+CURRENT_ADDRESS+" AND j.kind='invitation' AND j.status IN ('sending','sent','uncertain'))";
async function supersede(db:Db,where:string,args:unknown[],reason:string){
 const r=await db.query("UPDATE speaker_email_jobs SET status='superseded',last_error=$1 WHERE status='queued' AND "+where+" RETURNING id,invitation_id,event_id",[reason,...args]);
 for(const j of r.rows)await record(db,"superseded",{jobId:j.id,invitationId:j.invitation_id,eventId:j.event_id},reason);
}
/** Queues an invitation's first email. The dedupe key makes a second attempt a no-op. */
export async function queueFirstEmail(db:Db,inv:{id:string;event_id:string;generation:number;recipient_email:string},actorId:string|null){
 const id=randomUUID();
 const r=await db.query("INSERT INTO speaker_email_jobs(id,invitation_id,event_id,recipient_email,dedupe_key,kind,priority) VALUES($1,$2,$3,$4,$5,'invitation',1) ON CONFLICT(dedupe_key) DO NOTHING RETURNING id",[id,inv.id,inv.event_id,inv.recipient_email,"initial:"+inv.id+":"+inv.generation]);
 if(r.rowCount)await record(db,"queued",{jobId:id,invitationId:inv.id,eventId:inv.event_id,actorId});
 return Boolean(r.rowCount);
}
export async function revokeInvitation(db:Db,inv:{id:string;event_id:string;recipient_email:string;emailed:boolean},actorId:string|null){
 await db.query("UPDATE speaker_invitations SET response='revoked',revoked_at=now(),token_hash=NULL WHERE id=$1",[inv.id]);
 await supersede(db,"invitation_id=$2",[inv.id],"Invitation withdrawn");
 await record(db,"revoked",{invitationId:inv.id,eventId:inv.event_id,actorId});
 if(inv.emailed&&sendingEnabled()){
  const id=randomUUID();
  await db.query("INSERT INTO speaker_email_jobs(id,invitation_id,event_id,recipient_email,dedupe_key,kind,priority) VALUES($1,$2,$3,$4,$5,'revoked',2)",[id,inv.id,inv.event_id,inv.recipient_email,"revoked:"+id]);
  await record(db,"queued",{jobId:id,invitationId:inv.id,eventId:inv.event_id,actorId},"Withdrawal notice");
 }
}
/** Runs inside the event save transaction, so an event and its invitations are saved together or not at all. */
export async function syncSpeakerInvitations(db:Db,eventId:string,published:boolean,invites:SpeakerInvite[],actorId:string){
 const rows=(await db.query("SELECT i.*,"+EMAILED+" AS emailed FROM speaker_invitations i WHERE i.event_id=$1 FOR UPDATE OF i",[eventId])).rows;
 const bySpeaker=new Map(rows.map(r=>[r.speaker_id as string,r])),kept=new Set(invites.map(i=>i.speakerId));
 for(const old of rows)if(!kept.has(old.speaker_id)&&!["revoked","declined"].includes(old.response)){
  if(old.emailed)await revokeInvitation(db,old,actorId);else await db.query("DELETE FROM speaker_invitations WHERE id=$1",[old.id]);
 }
 for(const s of invites){
  let inv=bySpeaker.get(s.speakerId);
  if(!inv){
   if(!s.email)continue;
   inv=(await db.query("INSERT INTO speaker_invitations(id,event_id,speaker_id,recipient_email,speaker_name,speaker_company,talk_title,send_on_publish) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",[randomUUID(),eventId,s.speakerId,s.email,s.name,s.company,s.talk,s.send])).rows[0];
  }else{
   if(s.email===""&&!inv.emailed){await db.query("DELETE FROM speaker_invitations WHERE id=$1",[inv.id]);continue;}
   if(s.email===""&&!["revoked","declined"].includes(inv.response))throw new InvitationError(s.name+" has already been emailed. To remove the address, revoke that invitation in Tracking first.");
   const changed=Boolean(s.email)&&s.email!==inv.recipient_email;
   if(changed&&inv.emailed&&inv.response!=="revoked")throw new InvitationError(s.name+" has already been emailed at the old address. Revoke that invitation in Tracking first.");
   if(changed){
    await supersede(db,"invitation_id=$2 AND kind<>'revoked'",[inv.id],"Email address changed");
    await db.query("UPDATE speaker_invitations SET recipient_email=$2,response='pending',responded_at=NULL,revoked_at=NULL,token_hash=NULL,generation=generation+1 WHERE id=$1",[inv.id,s.email]);
   }
   inv=(await db.query("UPDATE speaker_invitations SET speaker_name=$2,speaker_company=$3,talk_title=$4,send_on_publish=CASE WHEN $6::bool THEN $5 ELSE send_on_publish END WHERE id=$1 RETURNING *",[inv.id,s.name,s.company,s.talk,s.send,s.email!==undefined])).rows[0];
  }
  if(published&&sendingEnabled()&&inv.send_on_publish&&inv.response==="pending")await queueFirstEmail(db,inv,actorId);
 }
}
/** Links work until the event starts, or 30 days after the email. Keeps that true when the event moves. */
export async function moveInvitationExpiry(db:Db,eventId:string,startsAt:string){
 await db.query("UPDATE speaker_invitations i SET expires_at=LEAST($2::timestamptz,COALESCE((SELECT max(COALESCE(j.sent_at,j.send_started_at)) FROM speaker_email_jobs j WHERE j.invitation_id=i.id AND j.kind='invitation' AND j.status IN ('sending','sent','uncertain')),now())+interval '30 days') WHERE i.event_id=$1 AND i.token_hash IS NOT NULL",[eventId,startsAt]);
}
/** Tells registered people and invited speakers about a new date or place, or a cancellation. */
export async function queueEventNotices(db:Db,eventId:string,kind:"event_update"|"cancellation",revision:string|null,actorId:string){
 if(!sendingEnabled())return;
 if(kind==="cancellation")await supersede(db,"event_id=$2",[eventId],"Event cancelled");
 else await supersede(db,"event_id=$2 AND kind='event_update'",[eventId],"Replaced by a newer change");
 const batch=randomUUID(),priority=kind==="cancellation"?2:3;
 const r=await db.query(
  "INSERT INTO speaker_email_jobs(id,invitation_id,user_id,event_id,recipient_email,event_revision,dedupe_key,kind,priority) "+
  "SELECT gen_random_uuid()::text,x.invitation_id,x.user_id,$1,x.email,$2,$3||':'||x.email,$4,$5 FROM ("+
  "SELECT DISTINCT ON (email) * FROM (SELECT i.id AS invitation_id,NULL::text AS user_id,i.recipient_email AS email FROM speaker_invitations i WHERE i.event_id=$1 AND i.response IN ('pending','accepted','discussion') AND "+EMAILED+
  " UNION ALL SELECT NULL,u.id,lower(u.email) FROM registrations r JOIN users u ON u.id=r.user_id WHERE r.event_id=$1 AND r.status IN ('going','waitlisted') AND u.status='active' AND u.verified) people ORDER BY email,invitation_id NULLS LAST) x RETURNING id",
  [eventId,revision,kind+":"+batch,kind,priority]);
 if(r.rowCount)await record(db,"queued",{eventId,actorId},(kind==="cancellation"?"Cancellation":"Event change")+" notice for "+r.rowCount+(r.rowCount===1?" person":" people"));
}
