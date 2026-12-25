import "server-only";
import {randomUUID} from "node:crypto";
import type {PoolClient} from "pg";
import type {Speaker} from "@/lib/portal-model";
export function parseSpeakerRecipients(speakers:Speaker[]){
 const seen=new Set<string>(),out:{speakerId:string;email:string}[]=[];
 for(const s of speakers){
  if(s.invitationEmail===undefined||s.invitationEmail==="")continue;
  if(typeof s.invitationEmail!=="string"||typeof s.id!=="string"||!/^[A-Za-z0-9_-]{1,120}$/.test(s.id)||seen.has(s.id))throw Error("Invalid invitation");
  const email=s.invitationEmail.trim().toLowerCase();
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||/[\r\n]/.test(email))throw Error("Invalid email");
  seen.add(s.id);out.push({speakerId:s.id,email});
 }
 return out;
}
// Called inside the event save transaction. Repeated saves do not create another job.
// Existing invitations are immutable here; changing recipients requires a dedicated revoke/resend flow.
export async function queueSpeakerInvitations(client:PoolClient,eventId:string,recipients:ReturnType<typeof parseSpeakerRecipients>){
 for(const r of recipients){
  const id=randomUUID();
  const inserted=await client.query("INSERT INTO speaker_invitations(id,event_id,speaker_id,recipient_email) VALUES($1,$2,$3,$4) ON CONFLICT(event_id,speaker_id) DO NOTHING RETURNING id",[id,eventId,r.speakerId,r.email]);
  if(inserted.rowCount)await client.query("INSERT INTO speaker_email_jobs(id,invitation_id,dedupe_key) VALUES($1,$2,$3)",[randomUUID(),id,"initial:"+id]);
 }
}
