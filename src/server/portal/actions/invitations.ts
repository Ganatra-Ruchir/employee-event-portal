/** Manager invitations. */
import {randomUUID} from "node:crypto";
import {validWorkEmail, normalizeWorkEmail, validDisplayName} from "@/lib/people/location-validation";
import {sqlPool, snapshot, logAudit} from "@/server/db/server";
import {error, ok, text, denied} from "@/server/portal/responses";
import {requireAdmin} from "@/server/portal/access";
import {getSnapshot} from "@/server/portal/snapshot-response";
import type {ActionContext} from "@/server/portal/action-context";

export async function handleInvitationsAction({action,args,user}:ActionContext){
  const pool=sqlPool();
  if(action==="invite"){
   if(!requireAdmin(user))return denied();
   const email=normalizeWorkEmail(args.email),companyId=text(args.companyId,120),managerName=text(args.name,100)||email.split("@")[0].replace(/[._-]+/g," ");
   if(!validWorkEmail(email)||!validDisplayName(managerName))return error("Enter manager name and valid work email");
   const domain=email.split("@")[1];
   const org=await pool.query("SELECT o.name FROM organization_domains d JOIN organizations o ON o.id=d.organization_id WHERE d.domain=$1 AND d.organization_id=$2 AND o.status='active'",[domain,companyId]);
   if(!org.rowCount)return error("Email domain does not belong to the active organization");
   if((await pool.query("SELECT 1 FROM users WHERE email=$1",[email])).rowCount)return error("Account already exists");
   let countryCode="";
   if(process.env.PORTAL_V3_ENABLED==="true"){
    countryCode=text(args.countryCode,20).toUpperCase();
    const countries=await pool.query("SELECT code FROM v3_countries WHERE organization_id=$1 ORDER BY code",[companyId]);
    if(!countries.rowCount)return error("Add a country under Global hierarchy before inviting its manager.",409);
    if(!countryCode&&countries.rows.length===1)countryCode=countries.rows[0].code;
    if(!countries.rows.some((row:{code:string})=>row.code===countryCode))return error("Select the manager's assigned country before creating access.",400);
   }
   const id=randomUUID();
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",[email]);
    if((await client.query("SELECT 1 FROM users WHERE email=$1",[email])).rowCount){await client.query("ROLLBACK");return error("Account already exists",409);}
    const created=await client.query("INSERT INTO invitations(id,email,organization_id,manager_name,country_code) VALUES($1,$2,$3,$4,$5) ON CONFLICT(email) WHERE NOT accepted DO NOTHING RETURNING id",[id,email,companyId,managerName,countryCode||null]);
    if(!created.rowCount){await client.query("ROLLBACK");return error("An invitation already exists for this email. Copy or revoke it in invitation history.",409);}
    await logAudit(client,user,"manager.invited",id,companyId);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return ok({success:true,emailed:false,email,data:await snapshot(user)});
  }
  if(action==="revokeInvitation"){
    if(!requireAdmin(user))return denied();
    const invitationId=text(args.invitationId,120);
    if(!invitationId)return error("Invitation ID is required");
    const client=await pool.connect();
    try{
     await client.query("BEGIN");
     const removed=await client.query("DELETE FROM invitations WHERE id=$1 AND accepted=false RETURNING email,organization_id",[invitationId]);
     if(!removed.rowCount){await client.query("ROLLBACK");return error("Invitation not found or already accepted",409);}
     await logAudit(client,user,"invitation.revoke",removed.rows[0].email,removed.rows[0].organization_id);
     await client.query("COMMIT");
    }catch(err){await client.query("ROLLBACK");throw err;}finally{client.release();}
    return getSnapshot(user);
   }
  return null;
}
