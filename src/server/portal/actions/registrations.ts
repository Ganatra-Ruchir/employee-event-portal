/** Registering, withdrawing and the waitlist. */
import {randomUUID} from "node:crypto";
import {sqlPool, logAudit} from "@/server/db/server";
import {error, text, denied} from "@/server/portal/responses";
import {requireCompanyAdmin, requireOrg, eventEditorState, eventEditorCountry, managesLegacyEvent} from "@/server/portal/access";
import {getSnapshot} from "@/server/portal/snapshot-response";
import type {ActionContext} from "@/server/portal/action-context";
import type {PoolClient} from "pg";

/** Gives free places to the waitlist in order. The caller must hold a lock on the event row. */
export async function fillFreePlaces(client:PoolClient,eventId:string,capacity:number){
 const going=Number((await client.query("SELECT count(*)::int AS count FROM registrations WHERE event_id=$1 AND status='going'",[eventId])).rows[0].count),free=Math.max(0,capacity-going);
 if(!free)return;
 const next=await client.query("SELECT r.id FROM registrations r JOIN users u ON u.id=r.user_id JOIN organizations o ON o.id=u.organization_id WHERE r.event_id=$1 AND r.status='waitlisted' AND u.status='active' AND u.verified=true AND u.must_change_password=false AND o.status='active' ORDER BY r.waitlisted_at,r.id LIMIT $2 FOR UPDATE OF r",[eventId,free]);
 if(next.rowCount)await client.query("UPDATE registrations SET status='going',promoted_at=now() WHERE id=ANY($1::text[])",[next.rows.map(r=>r.id)]);
}

export async function handleRegistrationsAction({action,args,user}:ActionContext){
  const pool=sqlPool();
  if(action==="register"||action==="cancelRegistration"||action==="removeParticipant"){
   const eventId=text(args.eventId,120),client=await pool.connect();
   try{
    await client.query("BEGIN");
    const locked=await client.query("SELECT * FROM events WHERE id=$1 FOR UPDATE",[eventId]);
    const event=locked.rows[0];
    if(!event||!requireOrg(user,event.organization_id)||!event.starts_at){await client.query("ROLLBACK");return denied();}
    const employeeId=action==="removeParticipant"?text(args.userId,120):user.id;
    if(action==="removeParticipant"){
     const isCountryAdmin=requireCompanyAdmin(user,event.organization_id);
     const editorCountry=await eventEditorCountry(user,event.organization_id,client);
     if(process.env.PORTAL_V3_ENABLED==="true"&&!editorCountry){await client.query("ROLLBACK");return denied();}
     if(isCountryAdmin&&editorCountry){
      if(event.payload?.countryCode&&event.payload.countryCode!==editorCountry){await client.query("ROLLBACK");return denied();}
      if(!event.payload?.countryCode&&event.payload?.stateId){
       const assigned=await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3",[event.payload.stateId,event.organization_id,editorCountry]);
       if(!assigned.rowCount){await client.query("ROLLBACK");return denied();}
      }else if(!event.payload?.countryCode&&!event.payload?.stateId&&!await managesLegacyEvent(user,event.organization_id,event.created_by,editorCountry,client)){await client.query("ROLLBACK");return denied();}
     }else if(!isCountryAdmin){
      const editorState=await eventEditorState(user,event.organization_id,client);
      if(!editorState||event.payload?.stateId!==editorState){await client.query("ROLLBACK");return denied();}
     }
    }
    if(action==="removeParticipant"){
      if(new Date(event.starts_at)<=new Date()){await client.query("ROLLBACK");return error("The event has started. Correct attendance instead of removing registrations.",409);}
      const member=await client.query("SELECT 1 FROM users WHERE id=$1 AND organization_id=$2",[employeeId,event.organization_id]);
      if(!member.rowCount){await client.query("ROLLBACK");return denied();}
    }
    const previous=await client.query("SELECT * FROM registrations WHERE event_id=$1 AND user_id=$2",[eventId,employeeId]);
    const oldStatus=previous.rows[0]?.status;
    if(action==="register"){
      if(process.env.PORTAL_V3_ENABLED==="true"&&user.role==="employee"&&(event.payload?.stateId||event.payload?.countryCode)){
       const eligible=await client.query("SELECT 1 FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND ($3::text IS NULL OR state_id=$3) AND ($4::text IS NULL OR country_code=$4) AND level IN ('state_admin','employee')",[user.id,event.organization_id,event.payload.stateId||null,event.payload.countryCode||null]);
       if(!eligible.rowCount){await client.query("ROLLBACK");return error("This event is outside your assigned location",403);}
      }
      if(process.env.PORTAL_V3_ENABLED==="true"&&user.role==="company_admin"){
       const assignedCountry=await eventEditorCountry(user,event.organization_id,client);
       if(!assignedCountry||event.payload?.countryCode&&event.payload.countryCode!==assignedCountry){await client.query("ROLLBACK");return denied();}
       if(event.payload?.stateId){
        const localState=await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3",[event.payload.stateId,event.organization_id,assignedCountry]);
        if(!localState.rowCount){await client.query("ROLLBACK");return denied();}
       }
      }
      if(user.role==="platform_admin"||user.companyId!==event.organization_id||!user.verified||event.status!=="published"||new Date(event.starts_at)<=new Date()||event.payload.deadline&&new Date(event.payload.deadline)<=new Date()){
       await client.query("ROLLBACK");return error("Registration unavailable",409);
      }
      if(oldStatus==="going"){await client.query("COMMIT");return getSnapshot(user);}
      // Someone skipped earlier (suspended, or with a temporary password) keeps their turn ahead of new people.
      await fillFreePlaces(client,eventId,event.capacity);
      if(oldStatus==="waitlisted"){await client.query("COMMIT");return getSnapshot(user);}
      const result=await client.query("SELECT count(*)::int AS count FROM registrations WHERE event_id=$1 AND status='going'",[eventId]);
      const status=Number(result.rows[0].count)<event.capacity?"going":event.waitlist_enabled?"waitlisted":null;
      if(!status){await client.query("ROLLBACK");return error("Event is full",409);}
      await client.query("INSERT INTO registrations(id,event_id,user_id,status,waitlisted_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_id,user_id) DO UPDATE SET status=excluded.status,created_at=now(),waitlisted_at=excluded.waitlisted_at,promoted_at=null,cancelled_at=null",
       [randomUUID(),eventId,user.id,status,status==="waitlisted"?new Date():null]);
    }else{
      if(action==="cancelRegistration"&&new Date(event.starts_at)<=new Date()){await client.query("ROLLBACK");return error("Event has started",409);}
      if(oldStatus!=="going"&&oldStatus!=="waitlisted"){await client.query("ROLLBACK");return error("No active RSVP",409);}
      await client.query("UPDATE registrations SET status='cancelled',cancelled_at=now() WHERE event_id=$1 AND user_id=$2",[eventId,employeeId]);
      if(oldStatus==="going"&&event.status==="published"&&new Date(event.starts_at)>new Date()){
       await fillFreePlaces(client,eventId,event.capacity);
      }
    }
    await logAudit(client,user,action,eventId,event.organization_id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  return null;
}
