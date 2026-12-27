/** Partner organizations (platform administrators only). */
import {randomUUID} from "node:crypto";
import {validWorkEmail, validDisplayName} from "@/lib/people/location-validation";
import {sqlPool, logAudit} from "@/server/db/server";
import {isPersonalDomain} from "@/lib/portal-model";
import type {Company} from "@/lib/portal-model";
import {error, text, denied} from "@/server/portal/responses";
import {requireAdmin} from "@/server/portal/access";
import {getSnapshot} from "@/server/portal/snapshot-response";
import type {ActionContext} from "@/server/portal/action-context";

export async function handleCompaniesAction({action,args,user}:ActionContext){
  const pool=sqlPool();
  if(action==="saveCompany"){
   if(!requireAdmin(user))return denied();
   const c=args.company as Company;
   if(!c||typeof c!=="object")return error("Missing organization");
   const name=text(c.name,160).replace(/\s+/g," "),requestedId=text(c.id,120),id=/^[A-Za-z0-9_-]+$/.test(requestedId)?requestedId:randomUUID();
   const domains=Array.isArray(c.domains)?[...new Set(c.domains.map(x=>text(x,255).toLowerCase()))]:[];
   if(!validDisplayName(name,3,160)||!domains.length||domains.some(d=>!validWorkEmail("employee@"+d)))return error("Invalid organization name or domains");
   const personal=domains.find(isPersonalDomain);
   if(personal)return error(personal+" is a public email provider. Anyone can create an address there, so it can't be an organization's work domain.");
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const exists=await client.query("SELECT id FROM organizations WHERE id=$1",[id]);
    if((await client.query("SELECT 1 FROM organizations WHERE id<>$1 AND lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=lower($2) AND NOT EXISTS (SELECT 1 FROM organizations same WHERE same.id=$1 AND same.name=$2)",[id,name])).rowCount){await client.query("ROLLBACK");return error("Another organization already uses this name",409);}
    if(exists.rowCount)await client.query("UPDATE organizations SET name=$1 WHERE id=$2",[name,id]);
    else await client.query("INSERT INTO organizations(id,name,status) VALUES($1,$2,'active')",[id,name]);
    // People added with their own Google address were never on a company domain, so only domains being removed matter.
    const stranded=await client.query("SELECT count(*)::int AS total FROM users u JOIN organization_domains d ON d.organization_id=u.organization_id AND d.domain=lower(split_part(u.email,'@',2)) WHERE u.organization_id=$1 AND NOT (d.domain=ANY($2::text[]))",[id,domains]);
    if(stranded.rows[0].total>0){await client.query("ROLLBACK");return error("One or more employee accounts use a domain you are removing. Reassign their work emails first.",409);}
    await client.query("DELETE FROM organization_domains WHERE organization_id=$1",[id]);
    for(const domain of domains)await client.query("INSERT INTO organization_domains(domain,organization_id) VALUES($1,$2)",[domain,id]);
    await logAudit(client,user,"organization.save",id,id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");if((e as {code?:string}).code==="23505")return error("Domain already belongs to another organization");throw e;}
   finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="companyStatus"){
   if(!requireAdmin(user))return denied();
   const id=text(args.companyId,120),status=args.status;
   if(status!=="active"&&status!=="suspended")return error("Choose active or suspended status");
   const client=await pool.connect();try{await client.query("BEGIN");const changed=await client.query("UPDATE organizations SET status=$1 WHERE id=$2 RETURNING id",[status,id]);if(!changed.rowCount){await client.query("ROLLBACK");return error("Organization not found",404);}if(status==="suspended")await client.query("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE organization_id=$1)",[id]);await logAudit(client,user,"organization.status",id,id);await client.query("COMMIT");}catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="deleteCompany"){
   if(!requireAdmin(user))return denied();
   const id=text(args.companyId,120),client=await pool.connect();
   try{
    await client.query("BEGIN");
    const org=(await client.query("SELECT id,name,status FROM organizations WHERE id=$1 FOR UPDATE",[id])).rows[0];
    const refuse=async(message:string,status=409)=>{await client.query("ROLLBACK");return error(message,status);};
    if(!org)return await refuse("Organization not found",404);
    if(org.status!=="suspended")return await refuse("Suspend the company before deleting it");
    if(args.name!==org.name)return await refuse("Type the company name exactly to confirm",400);
    const people="(SELECT id FROM users WHERE organization_id=$1)";
    // The activity log stays, without the people and company it can no longer point to.
    await client.query("UPDATE audit_logs SET actor_user_id=NULL WHERE actor_user_id IN "+people,[id]);
    await client.query("UPDATE audit_logs SET organization_id=NULL WHERE organization_id=$1",[id]);
    await client.query("DELETE FROM speaker_email_history WHERE event_id IN (SELECT id FROM events WHERE organization_id=$1)",[id]);
    await client.query("DELETE FROM access_requests WHERE email IN (SELECT email FROM users WHERE organization_id=$1)",[id]);
    await client.query("DELETE FROM v3_contributions WHERE user_id IN "+people+" OR event_id IN (SELECT id FROM events WHERE organization_id=$1)",[id]);
    // Everything belonging to an event or a person goes with it. The rest is removed from the bottom up.
    for(const table of ["evs_certificate_templates","events","invitations","v3_memberships","v3_branches","v3_states","v3_countries","users"])await client.query("DELETE FROM "+table+" WHERE organization_id=$1",[id]);
    await client.query("DELETE FROM organizations WHERE id=$1",[id]);
    await logAudit(client,user,"organization.deleted",org.name+" ("+id+")");
    await client.query("COMMIT");
   }catch(e){
    await client.query("ROLLBACK").catch(()=>{});
    if((e as {code?:string}).code==="23503")return error("Someone from this company has records in another company's events, so it can't be deleted. Keep it suspended.",409);
    throw e;
   }finally{client.release();}
   return getSnapshot(user);
  }
  return null;
}
