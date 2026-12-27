import "server-only";
import {randomUUID} from "node:crypto";
import {passwordHash,sqlPool} from "@/server/db/server";
/**
 * On an empty portal, the first sign-in creates the website administrator with the email and password typed.
 * It works once, only within an hour of being armed in evs_root_signup, and only while there are no accounts at all.
 * allowed_email is one address, or '*' for whoever signs in first.
 */
export async function claimFirstAdmin(email:string,password:string):Promise<{id:string}|{problem:string}|null>{
 const armed="SELECT 1 FROM evs_root_signup WHERE claimed_at IS NULL AND allowed_email IN ($1,'*') AND armed_at>now()-interval '1 hour' AND NOT EXISTS (SELECT 1 FROM users)";
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!(await sqlPool().query(armed,[email])).rowCount)return null;
 if(password.length<12||password.length>128)return {problem:"This will be the website administrator's password. Use at least 12 characters."};
 const hash=await passwordHash(password),client=await sqlPool().connect();
 try{
  await client.query("BEGIN");
  // The same lock as the setup link, so two people can never both become the first administrator.
  await client.query("SELECT pg_advisory_xact_lock(71623901)");
  if(!(await client.query(armed+" FOR UPDATE",[email])).rowCount){await client.query("ROLLBACK");return null;}
  const id=randomUUID();
  await client.query("INSERT INTO users(id,full_name,email,password_hash,role,organization_id,status,verified) VALUES($1,'Website Admin',$2,$3,'platform_admin',NULL,'active',true)",[id,email,hash]);
  await client.query("UPDATE evs_root_signup SET claimed_at=now()");
  await client.query("INSERT INTO audit_logs(actor_user_id,action,subject_id) VALUES($1,'platform.first_admin_activated',$1)",[id]);
  await client.query("COMMIT");
  return {id};
 }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
}
