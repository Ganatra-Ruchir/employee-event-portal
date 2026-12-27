/** Creating, editing, repeating and cancelling events. */
import {after} from "next/server";
import {InvitationError,eventRevision,parseSpeakerInvites,moveInvitationExpiry,queueEventNotices,syncSpeakerInvitations} from "@/server/modules/speakers/queue";
import type {SpeakerInvite} from "@/server/modules/speakers/queue";
import {runEmailWorkerQuietly} from "@/server/workers/email-worker";
import {randomUUID} from "node:crypto";
import {makeRecurringDrafts} from "@/lib/events/recurring-events";
import {sqlPool, makeToken, logAudit} from "@/server/db/server";
import {validateEvent, scheduleIssue} from "@/lib/portal-model";
import {storeEventImages, MediaInputError} from "@/server/media/storage";
import type {PortalEvent, Speaker} from "@/lib/portal-model";
import {error, text, denied} from "@/server/portal/responses";
import {requireCompanyAdmin, eventEditorState, eventEditorCountry, managesLegacyEvent, jsonPayload} from "@/server/portal/access";
import {getSnapshot} from "@/server/portal/snapshot-response";
import {fillFreePlaces} from "@/server/portal/actions/registrations";
import type {ActionContext} from "@/server/portal/action-context";

export async function handleEventsAction({action,args,user}:ActionContext){
  const pool=sqlPool();
   if(action==="recurringDrafts"){
   const id=text(args.eventId,120),found=(await pool.query("SELECT organization_id,created_by,payload FROM events WHERE id=$1",[id])).rows[0];
   if(!found||found.organization_id!==user.companyId)return denied();
   const source=found.payload as PortalEvent;
   const companyAdmin=requireCompanyAdmin(user,source.companyId),state=companyAdmin?null:await eventEditorState(user,source.companyId),country=await eventEditorCountry(user,source.companyId);
   if(!companyAdmin&&!state||process.env.PORTAL_V3_ENABLED==="true"&&!country||state&&source.stateId!==state||country&&source.countryCode&&source.countryCode!==country||country&&!source.countryCode&&!source.stateId&&!await managesLegacyEvent(user,user.companyId!,found.created_by,country))return denied();
   if(source.stateId&&!(await pool.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND ($3::text IS NULL OR country_code=$3)",[source.stateId,user.companyId,country])).rowCount)return denied();
   let drafts:PortalEvent[];try{drafts=makeRecurringDrafts({...source,countryCode:country||source.countryCode||undefined},{count:Number(args.count),intervalDays:Number(args.intervalDays),firstStart:text(args.firstStart,40),createdBy:user.id,contactEmail:user.email,id:()=>makeToken()});}catch(e){return error(e instanceof Error?e.message:"Invalid recurring event");}
   for(const e of drafts){const issue=scheduleIssue(e.startsAt,e.endsAt)||validateEvent(e,{companies:[],users:[],events:[],registrations:[],invitations:[]});if(issue)return error(issue);}
   const client=await pool.connect();try{await client.query("BEGIN");
    for(const e of drafts){await client.query("INSERT INTO events(id,organization_id,created_by,title,status,starts_at,ends_at,capacity,waitlist_enabled,payload) VALUES($1,$2,$3,$4,'draft',$5,$6,$7,$8,$9::jsonb)",[e.id,user.companyId,user.id,e.title,e.startsAt,e.endsAt,e.capacity,e.waitlistEnabled!==false,jsonPayload(e)]);await logAudit(client,user,"event.recurring_draft",e.id);}
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="saveEvent"){
   const e=args.event as PortalEvent;
   if(!e||typeof e!=="object"||Array.isArray(e)||typeof e.id!=="string"||!e.id.trim()||e.id.length>120||!["draft","published","cancelled"].includes(e.status)||user.companyId!==text(e.companyId,120))return denied();
   const companyAdmin=requireCompanyAdmin(user,e.companyId);
   const assignedState=companyAdmin?null:await eventEditorState(user,e.companyId);
   const editorCountry=await eventEditorCountry(user,e.companyId);
   if(!companyAdmin&&!assignedState||process.env.PORTAL_V3_ENABLED==="true"&&!editorCountry)return denied();
   const existing=await pool.query("SELECT id,organization_id,created_by,payload FROM events WHERE id=$1",[text(e.id,120)]);
   if(existing.rowCount&&existing.rows[0].organization_id!==user.companyId)return denied();
   const prior=existing.rows[0]?.payload as PortalEvent|undefined;
   if(!prior&&!/^[A-Za-z0-9_-]{1,120}$/.test(e.id))return error("Invalid event ID");
   if(prior?.status==="cancelled")return error("Cancelled events cannot be edited. Duplicate the event instead.",409);
   if(prior?.status==="published"&&e.status==="draft")return error("Published events cannot be moved back to draft.",409);
   if(assignedState&&prior?.stateId!==undefined&&prior.stateId!==assignedState)return denied();
   if(assignedState&&existing.rowCount&&!prior?.stateId)return denied();
   if(assignedState&&e.stateId&&e.stateId!==assignedState)return denied();
   if(prior&&e.stateId!==undefined&&e.stateId!==prior.stateId)return error("An existing event cannot change its assigned state",409);
   if(editorCountry&&prior?.countryCode&&prior.countryCode!==editorCountry)return denied();
   if(editorCountry&&prior&&!prior.countryCode&&!prior.stateId&&existing.rows[0]?.created_by!==user.id){const legacyOwner=await pool.query("SELECT 1 FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND country_code=$3 AND level='country_admin'",[existing.rows[0].created_by,user.companyId,editorCountry]);if(!companyAdmin||!legacyOwner.rowCount)return denied();}
   if(editorCountry&&e.countryCode&&e.countryCode!==editorCountry)return denied();
   // Trim speaker text so names don't carry stray spaces into cards, labels and screen-reader text.
   if(e.speakers!==undefined&&(!Array.isArray(e.speakers)||e.speakers.some(s=>!s||typeof s!=="object")))return error("Invalid speaker list");
   const speakers:Speaker[]|undefined=Array.isArray(e.speakers)?e.speakers.map(s=>({id:/^[A-Za-z0-9_-]{1,120}$/.test(String(s.id??""))?String(s.id):randomUUID(),photoAlt:text(s.photoAlt,200)||undefined,photoDataUrl:typeof s.photoDataUrl==="string"?s.photoDataUrl:undefined,
    photoAspectRatio:typeof s.photoAspectRatio==="number"&&s.photoAspectRatio>0&&s.photoAspectRatio<20?s.photoAspectRatio:undefined,name:text(s.name,120),jobTitle:text(s.jobTitle,120),company:text(s.company,120),
    talkTitle:text(s.talkTitle,200),bio:text(s.bio,2000),agendaSlot:text(s.agendaSlot,120),linkedIn:text(s.linkedIn,300),github:text(s.github,300),website:text(s.website,300)})):undefined;
   // Addresses go to a private table, never into the event itself.
   let invites:SpeakerInvite[];
   try{invites=parseSpeakerInvites(e.speakers||[],speakers||[]);}catch(x){if(x instanceof InvitationError)return error(x.message);throw x;}
   // Copy only known fields: anything else a client sends is dropped, never stored.
   const event:PortalEvent={id:e.id.trim(),companyId:e.companyId.trim(),status:e.status,summary:text(e.summary,500),description:typeof e.description==="string"?e.description.trim():"",
    category:e.category,format:e.format,startsAt:e.startsAt,endsAt:e.endsAt,deadline:e.deadline,capacity:e.capacity,primarySdg:e.primarySdg,waitlistEnabled:e.waitlistEnabled,
    onlineLink:e.format==="in_person"?"":typeof e.onlineLink==="string"?e.onlineLink.trim():"",cancellationReason:e.status==="cancelled"?text(e.cancellationReason,500):"",
    bannerDataUrl:typeof e.bannerDataUrl==="string"?e.bannerDataUrl:undefined,bannerAlt:text(e.bannerAlt,200)||undefined,speakers,stateId:assignedState||prior?.stateId||e.stateId||undefined,countryCode:editorCountry||prior?.countryCode||undefined,title:text(e.title,160),location:text(e.location,300),contactEmail:text(e.contactEmail,255),createdBy:existing.rows[0]?.created_by||user.id};
   if(prior&&prior.stateId!==event.stateId)return error("An event cannot be moved to another state",409);
   if(event.stateId){const location=await pool.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND ($3::text IS NULL OR country_code=$3)",[event.stateId,user.companyId,editorCountry]);if(!location.rowCount)return error("State must belong to your assigned country",403);}
   // Field validation only: capacity against existing registrations is checked under a row lock below,
   // so the full portal snapshot (with every image) doesn't need to be loaded here.
   const issue=validateEvent(event,{companies:[],users:[],events:[],registrations:[],invitations:[]});
   if(issue)return error(issue);
   // One format for every stored time, whatever the caller sent.
   event.startsAt=new Date(event.startsAt).toISOString();event.endsAt=new Date(event.endsAt).toISOString();if(event.deadline)event.deadline=new Date(event.deadline).toISOString();
   const now=Date.now(),startMs=new Date(event.startsAt).getTime();
   // Past events can still be edited (e.g. fixing a typo), but a new or moved start time must be in the future.
   // Compare instants, not strings: older rows store the same time in other ISO formats.
   const sameTime=(a?:string,b?:string)=>Boolean(a)&&Boolean(b)&&new Date(a!).getTime()===new Date(b!).getTime();
   // Only a published event can have "started"; a draft whose date slipped past must stay reschedulable.
   if(prior?.status==="published"&&new Date(prior.startsAt).getTime()<=now&&(!sameTime(prior.startsAt,event.startsAt)||!sameTime(prior.endsAt,event.endsAt)))return error("An event that has started cannot change its scheduled dates.",409);
   if(prior&&event.status==="cancelled"&&new Date(prior.endsAt).getTime()<=now){
    const verified=await pool.query("SELECT 1 FROM v3_contributions WHERE event_id=$1 LIMIT 1",[event.id]);
    if(verified.rowCount)return error("Completed events with verified contributions cannot be cancelled.",409);
   }
   if(!sameTime(prior?.startsAt,event.startsAt)&&startMs<=now)return error("The event start time must be in the future.");
   if(!sameTime(prior?.startsAt,event.startsAt)||!sameTime(prior?.endsAt,event.endsAt)){const range=scheduleIssue(event.startsAt,event.endsAt,now);if(range)return error(range);}
   if(event.status==="published"&&prior?.status!=="published"&&startMs<=now)return error("This event has already started, so it can't be published.");
   if(event.deadline&&(!sameTime(prior?.deadline,event.deadline)||event.status==="published"&&prior?.status!=="published")&&new Date(event.deadline).getTime()<=now)return error("The registration deadline must be in the future.");
   if(!prior&&event.status==="cancelled")return error("A new event can be saved as a draft or published.");
   let sanitized:PortalEvent;
   try{sanitized=await storeEventImages(event,prior);}catch(e){if(e instanceof MediaInputError)return error(e.message);throw e;}
   const payload=jsonPayload(sanitized),cap=Number(event.capacity),starts=new Date(event.startsAt),ends=new Date(event.endsAt);
   if(!Number.isInteger(cap)||cap<1||cap>100000||!(starts<ends))return error("Invalid dates or capacity");
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const present=await client.query("SELECT * FROM events WHERE id=$1 FOR UPDATE",[event.id]);
    // The editor sends back the version it opened, so two people can't silently undo each other's changes.
    const openedVersion=(e as {updatedAt?:unknown}).updatedAt;
    if(present.rowCount&&typeof openedVersion==="string"&&openedVersion!==(await client.query("SELECT updated_at::text AS v FROM events WHERE id=$1",[event.id])).rows[0].v){await client.query("ROLLBACK");return error("Someone else changed this event after you opened it. Copy anything you need, then reopen it and make your changes again.",409);}
    if(present.rowCount){
      if(present.rows[0].status==="cancelled"||present.rows[0].status==="published"&&event.status==="draft"){await client.query("ROLLBACK");return error("Event status changed. Refresh before editing.",409);}
      if(present.rows[0].status==="published"&&new Date(present.rows[0].starts_at).getTime()<=Date.now()&&(!sameTime(present.rows[0].starts_at,event.startsAt)||!sameTime(present.rows[0].ends_at,event.endsAt))){await client.query("ROLLBACK");return error("Event dates are locked after the start.",409);}
      if(present.rows[0].organization_id!==user.companyId||assignedState&&present.rows[0].payload?.stateId!==assignedState||present.rows[0].payload?.stateId!==event.stateId||editorCountry&&present.rows[0].payload?.countryCode&&present.rows[0].payload.countryCode!==editorCountry){await client.query("ROLLBACK");return denied();}
      if(editorCountry&&!present.rows[0].payload?.countryCode&&!present.rows[0].payload?.stateId&&present.rows[0].created_by!==user.id&&!(await client.query("SELECT 1 FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND country_code=$3 AND level='country_admin'",[present.rows[0].created_by,user.companyId,editorCountry])).rowCount){await client.query("ROLLBACK");return denied();}
      const reserved=await client.query("SELECT count(*)::int AS count FROM registrations WHERE event_id=$1 AND status='going'",[event.id]);
      if(Number(reserved.rows[0].count)>cap){await client.query("ROLLBACK");return error("Capacity cannot be below registered attendees");}
      await client.query("UPDATE events SET title=$1,status=$2,starts_at=$3,ends_at=$4,capacity=$5,waitlist_enabled=$6,payload=$7::jsonb,updated_at=now() WHERE id=$8",
       [event.title,event.status,event.startsAt,event.endsAt,cap,event.waitlistEnabled!==false,payload,event.id]);
      if(event.status==="published"&&new Date(event.startsAt)>new Date()){
       await fillFreePlaces(client,event.id,cap);
      }
    }else{
      await client.query("INSERT INTO events(id,organization_id,created_by,title,status,starts_at,ends_at,capacity,waitlist_enabled,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)",
       [event.id,user.companyId,user.id,event.title,event.status,event.startsAt,event.endsAt,cap,event.waitlistEnabled!==false,payload]);
    }
    const before=present.rows[0],future=starts>new Date();
    if(event.status!=="cancelled")await syncSpeakerInvitations(client,event.id,event.status==="published"&&future,invites,user.id);
    if(before&&!sameTime(new Date(before.starts_at).toISOString(),event.startsAt))await moveInvitationExpiry(client,event.id,event.startsAt);
    // Nobody needs to hear that an event which already took place is off.
    if(before?.status==="published"&&event.status==="cancelled"&&ends>new Date())await queueEventNotices(client,event.id,"cancellation",null,user.id);
    else if(before?.status==="published"&&event.status==="published"&&future&&eventRevision(before.payload)!==eventRevision(sanitized))await queueEventNotices(client,event.id,"event_update",eventRevision(sanitized),user.id);
    await logAudit(client,user,"event.save",event.id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");if(e instanceof InvitationError)return error(e.message,409);throw e;}finally{client.release();}
   // Emails go out after the reply, so saving never waits for Gmail.
   after(runEmailWorkerQuietly);
   return getSnapshot(user);
  }
  if(action==="cancelEvent"){
   const id=text(args.eventId,120);
   const found=await pool.query("SELECT organization_id,created_by,payload FROM events WHERE id=$1",[id]);
   if(!found.rowCount||user.companyId!==found.rows[0].organization_id)return denied();
   const companyAdmin=requireCompanyAdmin(user,found.rows[0].organization_id);
   const assignedState=companyAdmin?null:await eventEditorState(user,found.rows[0].organization_id);
   const editorCountry=await eventEditorCountry(user,found.rows[0].organization_id);
   if(process.env.PORTAL_V3_ENABLED==="true"&&!editorCountry)return denied();
   if(!companyAdmin&&(!assignedState||found.rows[0].payload?.stateId!==assignedState))return denied();
   if(editorCountry&&found.rows[0].payload?.countryCode&&found.rows[0].payload.countryCode!==editorCountry)return denied();
   if(found.rows[0].payload?.status==="cancelled")return error("This event is already cancelled.",409);
   const client=await pool.connect();
   try{
   await client.query("BEGIN");
   const over=(await client.query("SELECT ends_at<=now() AS over FROM events WHERE id=$1 FOR UPDATE",[id])).rows[0]?.over===true;
   // Checked while the event is locked, so attendance saved at the same moment is seen.
   if(over&&(await client.query("SELECT 1 FROM v3_contributions WHERE event_id=$1 LIMIT 1",[id])).rowCount){await client.query("ROLLBACK");return error("Completed events with verified contributions cannot be cancelled.",409);}
   const changed=await client.query(
    // Merge into the current row so an edit saved at the same moment isn't overwritten.
    "UPDATE events SET status='cancelled',payload=payload||jsonb_build_object('status','cancelled','cancellationReason',$1::text),updated_at=now() WHERE id=$2 AND organization_id=$3 AND status<>'cancelled' AND "+
    "(($4::bool=true AND ($5::text IS NULL OR payload->>'countryCode'=$5 OR (payload->>'countryCode' IS NULL AND "+
    "(created_by=$6 OR (payload->>'stateId' IS NULL AND created_by IN (SELECT user_id FROM v3_memberships WHERE organization_id=$3 AND country_code=$5 AND level='country_admin')) OR payload->>'stateId' IN (SELECT id FROM v3_states WHERE organization_id=$3 AND country_code=$5))))) OR "+
    "($4::bool=false AND payload->>'stateId'=$7 AND (payload->>'countryCode' IS NULL OR payload->>'countryCode'=$5))) RETURNING id,starts_at",
    [text(args.reason,500),id,user.companyId,companyAdmin,editorCountry,user.id,assignedState]);
   if(!changed.rowCount){await client.query("ROLLBACK");return denied();}
   await logAudit(client,user,"event.cancel",id);
   if(found.rows[0].payload?.status==="published"&&!over)await queueEventNotices(client,id,"cancellation",null,user.id);
   await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   after(runEmailWorkerQuietly);
   return getSnapshot(user);
  }
  return null;
}
