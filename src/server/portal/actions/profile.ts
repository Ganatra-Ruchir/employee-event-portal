/** The signed-in person's own profile, password and privacy. */
import {validDisplayName, validPhone} from "@/lib/people/location-validation";
import {takeRequestBudget} from "@/server/db/request-limit";
import {sqlPool, passwordHash, passwordValid, hashToken} from "@/server/db/server";
import {SESSION_COOKIE, error, text} from "@/server/portal/responses";
import {getSnapshot} from "@/server/portal/snapshot-response";
import type {ActionContext} from "@/server/portal/action-context";

export async function handleProfileAction({action,args,user,req}:ActionContext){
  const pool=sqlPool();
  if(action==="profile"){
   if(typeof args.fullName!=="string"||args.fullName.trim().length>100||typeof args.department!=="string"||args.department.trim().length>100||typeof args.jobTitle==="string"&&args.jobTitle.trim().length>100||typeof args.phone==="string"&&args.phone.trim().length>25)return error("Profile fields exceed allowed length or are invalid");
   const name=text(args.fullName,100),department=text(args.department,100),jobTitle=args.jobTitle===undefined?(user.jobTitle||""):text(args.jobTitle,100),phone=args.phone===undefined?(user.phone||""):text(args.phone,25);
   // Values saved under older rules must not block an unrelated change, such as a required new password.
   if(phone&&phone!==user.phone&&!validPhone(phone))return error("Enter a valid contact number");
   if(name.length<2)return error("Name too short");
   if(name!==user.fullName&&!validDisplayName(name))return error("Enter your name without symbols such as < > or line breaks");
   const change=typeof args.password==="string"&&args.password.length>0;
   if(user.mustChangePassword&&!change)return error("Set a new password to activate your account",400);
   if(change&&((args.password as string).length<12||(args.password as string).length>128))return error("New password must contain 12–128 characters");
   if(typeof args.currentPassword==="string"&&args.currentPassword.length>256)return error("Invalid current password");
   if(change&&!user.mustChangePassword&&!await takeRequestBudget("password-change:"+user.id,10,900))return error("Too many attempts. Try again in 15 minutes.",429);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    if(change){
      const previous=await client.query("SELECT password_hash FROM users WHERE id=$1 FOR UPDATE",[user.id]);
      const stored=previous.rows[0]?.password_hash as string|undefined;
      // A stolen or unattended session must not be enough to lock the owner out.
      if(!user.mustChangePassword&&(!stored||typeof args.currentPassword!=="string"||!await passwordValid(args.currentPassword,stored))){
       await client.query("ROLLBACK");return error("Enter your current password to set a new one",403);
      }
      if(stored&&await passwordValid(String(args.password),stored)){
       await client.query("ROLLBACK");return error(user.mustChangePassword?"Choose a new password different from your temporary password":"Choose a password different from your current one",400);
      }
    }
    await client.query("UPDATE users SET full_name=$1,department=$2,password_hash=COALESCE($3::text,password_hash),must_change_password=CASE WHEN $3::text IS NOT NULL THEN false ELSE must_change_password END,job_title=$5,phone=$6 WHERE id=$4",
     [name,department,change?await passwordHash(String(args.password)):null,user.id,jobTitle,phone]);
    if(change){
      const activeToken=req.cookies.get(SESSION_COOKIE)?.value;
      await client.query("DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2",[user.id,activeToken?hashToken(activeToken):""]);
    }
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot({...user,mustChangePassword:change?false:user.mustChangePassword});
  }
  if(action==="privacy"){
   if(typeof args.visible!=="boolean")return error("Privacy preference must be true or false");
   await pool.query("UPDATE users SET show_in_attendee_lists=$1 WHERE id=$2",[args.visible===true,user.id]);
   return getSnapshot(user);
  }
  return null;
}
