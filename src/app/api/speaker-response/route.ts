import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,sqlPool} from "@/server/db/server";
import {requestSource,takeRequestBudget} from "@/server/db/request-limit";
import {sameOrigin} from "@/server/http";
import {validInvitationToken,hashInvitationToken} from "@/server/modules/speakers/invitation-token";
import {eventTime} from "@/server/modules/speakers/email-content";
import {record} from "@/server/modules/speakers/queue";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
const GONE="This invitation link has expired, was already used, or was replaced by a newer email.";
/** Without a response this only shows the invitation. Nothing is answered until the person confirms. */
export async function POST(req:NextRequest){
 if(!databaseEnabled())return reply({error:"Invitations are unavailable"},503);
 if(!sameOrigin(req)||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Invalid request"},400);
 const body=await req.json().catch(()=>null) as {token?:unknown;response?:unknown}|null;
 if(!validInvitationToken(body?.token)||body.response!==undefined&&!["accepted","declined","discussion"].includes(String(body.response)))return reply({error:GONE},410);
 try{
  if(!await takeRequestBudget("speaker-response:"+requestSource(req),120,600))return reply({error:"Too many requests. Try again in a few minutes."},429);
  const db=sqlPool(),hash=hashInvitationToken(body.token),live="i.event_id=e.id AND e.status='published' AND e.starts_at>now() AND i.token_hash=$1 AND i.expires_at>now() AND i.response='pending'";
  if(body.response===undefined){
   const r=(await db.query("SELECT i.id,i.event_id,i.speaker_name,i.talk_title,e.payload,o.name AS organization FROM speaker_invitations i,events e JOIN organizations o ON o.id=e.organization_id WHERE "+live,[hash])).rows[0];
   if(!r)return reply({error:GONE},410);
   if(!(await db.query("SELECT 1 FROM speaker_email_history WHERE invitation_id=$1 AND action='page_opened' AND created_at>now()-interval '30 minutes' LIMIT 1",[r.id])).rowCount)await record(db,"page_opened",{invitationId:r.id,eventId:r.event_id});
   const e=r.payload;
   return reply({invitation:{speaker:r.speaker_name,topic:r.talk_title,organization:r.organization,title:e.title,description:e.description,when:eventTime(e.startsAt,e.endsAt),venue:e.format==="online"?"":e.location,online:e.format==="in_person"?"":e.onlineLink,contact:e.contactEmail}});
  }
  const client=await db.connect();
  try{
   await client.query("BEGIN");
   const r=await client.query("UPDATE speaker_invitations i SET response=$2,responded_at=now(),token_hash=NULL FROM events e WHERE "+live+" RETURNING i.id,i.event_id",[hash,body.response]);
   if(!r.rowCount){await client.query("ROLLBACK");return reply({error:GONE},410);}
   await record(client,"answered",{invitationId:r.rows[0].id,eventId:r.rows[0].event_id},String(body.response));
   await client.query("COMMIT");
   return reply({ok:true});
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
 }catch(e){console.error("Speaker response error",e);return reply({error:"Your answer could not be saved. Please try again."},500);}
}
