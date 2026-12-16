import {validWorkEmail,normalizeWorkEmail} from "@/lib/location-validation";
import {makeRecurringDrafts} from "@/lib/recurring-events";
import {requestSource,takeRequestBudget,clearRequestBudget} from "@/lib/db/request-limit";
import {sameOrigin} from "@/lib/http";
import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {databaseEnabled,sqlPool,passwordHash,passwordValid,makeToken,hashToken,getSession,getSessionWithMembership,snapshot,logAudit,toPerson} from "@/lib/db/server";
import {validateEvent,isPersonalDomain} from "@/lib/portal-model";
import {storeEventImages} from "@/lib/media/server";
import type {Person,PortalEvent,Company} from "@/lib/portal-model";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const COOKIE="elixir_session";
type Args=Record<string,unknown>;
function error(message:string,status=400){return NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});}
function ok(data:Record<string,unknown>={}){return NextResponse.json(data,{headers:{"Cache-Control":"no-store"}});}
function text(v:unknown,max=200){return typeof v==="string"?v.trim().slice(0,max):"";}
function denied(){return error("Not authorized for this operation",403);}
function requireAdmin(user:Person){return user.role==="platform_admin";}
function requireCompanyAdmin(user:Person,companyId:string){return user.role==="company_admin"&&user.companyId===companyId;}
function requireOrg(user:Person,companyId:string){return requireAdmin(user)||user.companyId===companyId;}
function hostOriginMatch(req:NextRequest){return sameOrigin(req);}
function jsonPayload(value:unknown){
 const raw=JSON.stringify(value);
 if(!raw||raw.length>3_500_000)throw new Error("Event payload is too large");
 return raw;
}
/** State Admin event changes are restricted to an authenticated state membership. */
async function eventEditorState(user:Person,companyId:string):Promise<string|null>{
 if(process.env.PORTAL_V3_ENABLED!=="true"||user.role!=="employee"||user.companyId!==companyId||!user.verified)return null;
 const r=await sqlPool().query(
  "SELECT m.state_id FROM v3_memberships m JOIN v3_states s ON s.id=m.state_id AND s.organization_id=m.organization_id AND s.country_code=m.country_code WHERE m.user_id=$1 AND m.organization_id=$2 AND m.level='state_admin'",
  [user.id,companyId]);
 return r.rows[0]?.state_id||null;
}
async function eventEditorCountry(user:Person,companyId:string):Promise<string|null>{
 if(process.env.PORTAL_V3_ENABLED!=="true"||user.companyId!==companyId||!user.verified)return null;
 const level=user.role==="company_admin"?"country_admin":user.role==="employee"?"state_admin":null;
 if(!level)return null;
 const q=await sqlPool().query("SELECT country_code FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND level=$3",[user.id,companyId,level]);
 return q.rows[0]?.country_code||null;
}
async function getSnapshot(user:Person,knownMembership?:Record<string,unknown>|null){
 let accessLevel:"root"|"country_admin"|"state_admin"|"employee"=user.role==="platform_admin"?"root":user.role==="company_admin"?"country_admin":"employee";
 let accessStateId:string|null=null;
 let accessCountryCode:string|null=null;
 if(process.env.PORTAL_V3_ENABLED==="true"&&user.role!=="platform_admin"){
  const membership=knownMembership!==undefined?knownMembership:(await sqlPool().query("SELECT level,state_id,country_code FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 LIMIT 1",[user.id,user.companyId])).rows[0]||null;
  const assigned=membership?.level;
  accessLevel=(assigned==="country_admin"&&user.role==="company_admin")?"country_admin":
    (assigned==="state_admin"&&user.role==="employee")?"state_admin":"employee";
  accessStateId=accessLevel==="state_admin"?String(membership?.state_id||"")||null:null;
  accessCountryCode=accessLevel==="state_admin"||accessLevel==="country_admin"?String(membership?.country_code||"")||null:null;
 }
 if(user.mustChangePassword){
  return ok({enabled:true,currentId:user.id,accessLevel,accessStateId,accessCountryCode,data:{companies:[],users:[user],events:[],registrations:[],invitations:[]}});
 }
 return ok({enabled:true,currentId:user.id,accessLevel,accessStateId,accessCountryCode,data:await snapshot(user)});
}
export async function GET(req:NextRequest){
 if(!databaseEnabled())return ok({enabled:false});
 try{
  const token=req.cookies.get(COOKIE)?.value;
  if(process.env.PORTAL_V3_ENABLED==="true"){
   const session=await getSessionWithMembership(token);
   return session?await getSnapshot(session.user,session.membership):ok({enabled:true,currentId:null,data:null});
  }
  const user=await getSession(token);
  return user?await getSnapshot(user):ok({enabled:true,currentId:null,data:null});
 }catch(e){console.error("Portal database GET error",e);return error("Database unavailable",503);}
}
export async function POST(req:NextRequest){
 if(!databaseEnabled())return error("Database mode is not enabled",503);
 if(!hostOriginMatch(req))return error("Invalid request origin",403);
 if(Number(req.headers.get("content-length")||0)>4_000_000)return error("Request too large",413);
 let body:{action?:string;args?:Args};
 try{body=await req.json();}catch{return error("Invalid JSON");}
 if(!body||typeof body!=="object"||Array.isArray(body)||body.args!==undefined&&(!body.args||typeof body.args!=="object"||Array.isArray(body.args)))return error("Invalid request body");
 const action=body.action,args=body.args||{},pool=sqlPool();
 if(!action||typeof action!=="string")return error("Missing action");
 try{
  if(action==="login"){
   const email=text(args.email,255).toLowerCase(),password=typeof args.password==="string"?args.password:"";
   if(!email||!password||password.length>256)return error("Invalid email or password",401);
   const source=requestSource(req),pair="login-account:"+source+":"+email;
   if(!await takeRequestBudget("login-source:"+source,90,600)||!await takeRequestBudget(pair,10,600))return error("Too many sign-in attempts. Try again in 10 minutes.",429);
   const found=await pool.query("SELECT u.*,o.status AS org_status FROM users u LEFT JOIN organizations o ON o.id=u.organization_id WHERE u.email=$1"+(process.env.PORTAL_V3_ENABLED==="true"?" OR (lower(u.id)=$1 AND u.id LIKE 'EMP-%')":""),[email]);
   const u=found.rows[0];
   if(u&&u.status==="active"&&!u.verified&&await passwordValid(password,u.password_hash))return error(u.approval_expires_at&&new Date(u.approval_expires_at)<=new Date()?"Your request expired. Submit a new account request.":"Your account is awaiting platform administrator approval",403);
    if(!u||u.status!=="active"||(u.organization_id&&u.org_status!=="active")||!u.verified||(u.must_change_password&&u.v3_temporary_password_expires_at&&new Date(u.v3_temporary_password_expires_at)<=new Date())||!await passwordValid(password,u.password_hash)){
    // Source-scoped request budgets replace attacker-triggered global account lockouts.
    return error("Invalid credentials, unverified account or account temporarily locked",401);
   }
   await clearRequestBudget(pair);
   const token=makeToken();
   await pool.query("WITH reset AS (UPDATE users SET failed_attempts=0,locked_until=null WHERE id=$2) INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hashToken(token),u.id]);
   // The portal data comes back with the login response, so the browser doesn't need a second request.
   const res=await getSnapshot(toPerson(u));
   res.cookies.set(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:604800});
   return res;
  }
  if(action==="signup")return error("Submit your account request on the signup page",409);
  const user=await getSession(req.cookies.get(COOKIE)?.value);
  if(!user||!user.verified)return error("Sign in required",401);
  if(action==="logout"){
   const token=req.cookies.get(COOKIE)?.value;
   if(token)await pool.query("DELETE FROM sessions WHERE token_hash=$1",[hashToken(token)]);
   const response=ok({success:true});response.cookies.delete(COOKIE);return response;
  }
  if(user.mustChangePassword&&action!=="profile")return error("Change your temporary password before using the portal",403);
  if(action==="refresh")return getSnapshot(user);
  if(action==="profile"){
   if(typeof args.fullName!=="string"||args.fullName.trim().length>100||typeof args.department!=="string"||args.department.trim().length>100||typeof args.jobTitle==="string"&&args.jobTitle.trim().length>100||typeof args.phone==="string"&&args.phone.trim().length>25)return error("Profile fields exceed allowed length or are invalid");
   const name=text(args.fullName,100),department=text(args.department,100),jobTitle=args.jobTitle===undefined?(user.jobTitle||""):text(args.jobTitle,100),phone=args.phone===undefined?(user.phone||""):text(args.phone,25);
   if(phone&&!/^[+0-9()\s-]{7,25}$/.test(phone))return error("Enter a valid contact number");
   if(name.length<2)return error("Name too short");
   const change=typeof args.password==="string"&&args.password.length>0;
   if(user.mustChangePassword&&!change)return error("Set a new password to activate your account",400);
   if(change&&((args.password as string).length<12||(args.password as string).length>128))return error("New password must contain 12–128 characters");
   if(typeof args.currentPassword==="string"&&args.currentPassword.length>256)return error("Invalid current password");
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
      const activeToken=req.cookies.get(COOKIE)?.value;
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
  if(action==="saveCompany"){
   if(!requireAdmin(user))return denied();
   const c=args.company as Company;
   if(!c||typeof c!=="object")return error("Missing organization");
   const name=text(c.name,160),id=text(c.id,120)||randomUUID();
   const domains=Array.isArray(c.domains)?[...new Set(c.domains.map(x=>text(x,255).toLowerCase()))]:[];
   if(name.length<3||!domains.length||domains.some(d=>!validWorkEmail("employee@"+d)))return error("Invalid organization name or domains");
   const personal=domains.find(isPersonalDomain);
   if(personal)return error(personal+" is a public email provider. Anyone can create an address there, so it can't be an organization's work domain.");
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const exists=await client.query("SELECT id FROM organizations WHERE id=$1",[id]);
    if(exists.rowCount)await client.query("UPDATE organizations SET name=$1 WHERE id=$2",[name,id]);
    else await client.query("INSERT INTO organizations(id,name,status) VALUES($1,$2,'active')",[id,name]);
    const stranded=await client.query("SELECT count(*)::int AS total FROM users WHERE organization_id=$1 AND NOT (lower(split_part(email,'@',2))=ANY($2::text[]))",[id,domains]);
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
  if(action==="rootAccountUpdate"){
   if(!requireAdmin(user))return denied();
   const id=text(args.userId,120),name=typeof args.fullName==="string"?args.fullName.trim():"",email=normalizeWorkEmail(args.email),department=typeof args.department==="string"?args.department.trim():"",jobTitle=typeof args.jobTitle==="string"?args.jobTitle.trim():"",phone=typeof args.phone==="string"?args.phone.trim():"";
   if(name.length<2||name.length>100||!validWorkEmail(email)||department.length>100||jobTitle.length>100||phone.length>25||phone&&!/^\+?[0-9 ()-]{7,25}$/.test(phone))return error("Check name, work email, department, job title and phone");
   const client=await pool.connect();try{
    await client.query("BEGIN");
    const target=(await client.query("SELECT id,organization_id,email,role,verified FROM users WHERE id=$1 FOR UPDATE",[id])).rows[0];
    if(!target||!target.verified||target.role==="platform_admin"||!target.organization_id){await client.query("ROLLBACK");return denied();}
    if(!(await client.query("SELECT 1 FROM organization_domains WHERE organization_id=$1 AND domain=$2",[target.organization_id,email.split("@")[1]])).rowCount){await client.query("ROLLBACK");return error("Use an approved company email domain",403);}
    await client.query("UPDATE users SET full_name=$1,email=$2,department=$3,job_title=$4,phone=$5 WHERE id=$6",[name,email,department,jobTitle,phone,id]);
    if(email!==target.email)await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    await logAudit(client,user,"root.account_update",id,target.organization_id);await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");if((e as {code?:string}).code==="23505")return error("Another account already uses this email",409);throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="editEmployee"||action==="changeEmployeeStatus"){
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Manage employee profiles and status through scoped People in V3.",409);
   if(user.role!=="company_admin"||!user.companyId)return denied();
   const id=text(args.userId,120);
   const db=sqlPool(),client=await db.connect();
   try{
    await client.query("BEGIN");
    const found=await client.query("SELECT id,role,email,status FROM users WHERE id=$1 AND organization_id=$2 FOR UPDATE",[id,user.companyId]);
    const target=found.rows[0];
    if(!target||target.role!=="employee"){await client.query("ROLLBACK");return denied();}
    if(action==="changeEmployeeStatus"){
     const next=args.status;if(next!=="active"&&next!=="suspended"){await client.query("ROLLBACK");return error("Choose active or suspended status");}
     await client.query("UPDATE users SET status=$1 WHERE id=$2",[next,id]);
     if(next==="suspended")await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
     await logAudit(client,user,"employee.status",id,user.companyId);
     await client.query("COMMIT");
     return getSnapshot(user);
    }
    const fullName=text(args.fullName,100),department=text(args.department,100),jobTitle=text(args.jobTitle,100),phone=text(args.phone,25);
    const email=text(args.email,255).toLowerCase();
    if(fullName.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||phone&&!/^[+0-9()\s-]{7,25}$/.test(phone)){
     await client.query("ROLLBACK");return error("Check employee name, work email, and contact number");
    }
    if(email!==target.email){
     const valid=await client.query("SELECT 1 FROM organization_domains WHERE organization_id=$1 AND domain=$2",[user.companyId,email.split("@")[1]]);
     if(!valid.rowCount){await client.query("ROLLBACK");return error("Work email must use an approved company domain",403);}
     const duplicate=await client.query("SELECT 1 FROM users WHERE email=$1 AND id<>$2",[email,id]);
     if(duplicate.rowCount){await client.query("ROLLBACK");return error("Another account already uses this email",409);}
    }
    await client.query("UPDATE users SET full_name=$1,email=$2,department=$3,job_title=$4,phone=$5 WHERE id=$6",[fullName,email,department,jobTitle,phone,id]);
    if(email!==target.email)await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    await logAudit(client,user,"employee.details_updated",id,user.companyId);
    await client.query("COMMIT");
    return getSnapshot(user);
   }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
  }
  if(action==="createEmployee"){
   if(user.role!=="company_admin"||!user.companyId)return denied();
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Use scoped People → Create employee after country assignment. Unscoped employee accounts are disabled in V3.",409);
   const name=text(args.name,100),email=text(args.email,255).toLowerCase(),department=text(args.department,100);
   if(name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return error("Enter an employee name and valid company email");
   const domain=email.split("@")[1];
   if(isPersonalDomain(domain))return error("Use the employee's company email address, not a personal mailbox",403);
   const owned=await pool.query("SELECT 1 FROM organization_domains d JOIN organizations o ON o.id=d.organization_id WHERE d.organization_id=$1 AND d.domain=$2 AND o.status='active'",[user.companyId,domain]);
   if(!owned.rowCount)return error("Employee email must use an approved domain of your company",403);
   const id=randomUUID();
   // Generated credentials are shown to the manager once, never logged or emailed.
   // Privileged organization admins may provision employees directly; enforce password rotation at first login.
   const initialPassword=makeToken().slice(0,22);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const inserted=await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,must_change_password) VALUES($1,$2,$3,$4,$5,'employee',$6,true,'active',true) ON CONFLICT(email) DO NOTHING RETURNING id",[id,name,email,await passwordHash(initialPassword),department,user.companyId]);
    if(!inserted.rowCount){await client.query("ROLLBACK");return error("This email already has an employee account",409);}
    await logAudit(client,user,"employee.provisioned",id,user.companyId);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   // Login uses company email and temporary password. The employee must rotate it at first sign-in.
   return ok({success:true,email,employeeId:"EMP-"+id.slice(0,8).toUpperCase(),temporaryPassword:initialPassword,data:await snapshot(user)});
  }
  if(action==="resetPassword"){
   if(process.env.PORTAL_V3_ENABLED==="true"&&user.role!=="platform_admin")return error("Reset employee passwords from scoped People in V3.",409);
   // There is no email service, so "forgot password" is handled by an administrator:
   // company admins reset their own employees, platform admins reset anyone except other platform admins.
   const id=text(args.userId,120);
   const target=(await pool.query("SELECT id,email,role,organization_id,status,verified FROM users WHERE id=$1",[id])).rows[0];
   const allowed=target&&target.id!==user.id&&target.role!=="platform_admin"&&target.verified===true&&target.status==="active"&&
    (requireAdmin(user)||(user.role==="company_admin"&&target.role==="employee"&&target.organization_id===user.companyId));
   if(!allowed)return denied();
   const temporaryPassword=makeToken().slice(0,22);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    await client.query("UPDATE users SET password_hash=$1,must_change_password=true,failed_attempts=0,locked_until=NULL"+(process.env.PORTAL_V3_ENABLED==="true"?",v3_temporary_password_expires_at=now()+interval '24 hours'":"")+" WHERE id=$2",[await passwordHash(temporaryPassword),id]);
    await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);
    await logAudit(client,user,"user.password_reset",id,target.organization_id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   // Shown to the administrator once, never logged or stored in plain text.
   return ok({success:true,email:target.email,temporaryPassword,data:await snapshot(user)});
  }
  if(action==="provisionAccount"){
   if(!requireAdmin(user))return denied();
   const email=normalizeWorkEmail(args.email),name=text(args.name,100),org=text(args.companyId,120),country=text(args.countryCode,2).toUpperCase(),state=text(args.stateId,120)||null,branch=text(args.branchId,120)||null,level=args.level;
   if(!validWorkEmail(email)||name.length<2||!["country_admin","employee"].includes(String(level))||!country||(level==="employee"&&!state)||(level==="country_admin"&&(state||branch)))return error("Enter valid account details and scope");
   if(process.env.PORTAL_V3_ENABLED!=="true")return error("Hierarchy must be enabled",409);
   const id=randomUUID(),temporaryPassword=makeToken().slice(0,24),hash=await passwordHash(temporaryPassword),client=await pool.connect();
   try{
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",[email]);
    const valid=await client.query("SELECT 1 FROM organization_domains d JOIN organizations o ON o.id=d.organization_id JOIN v3_countries c ON c.organization_id=o.id WHERE o.id=$1 AND d.domain=$2 AND o.status='active' AND c.code=$3 FOR SHARE OF d,o,c",[org,email.split("@")[1],country]);
    if(!valid.rowCount){await client.query("ROLLBACK");return error("Select an active company, approved email domain and country",403);}
    if(state&&!(await client.query("SELECT 1 FROM v3_states s WHERE s.id=$1 AND s.organization_id=$2 AND s.country_code=$3 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM v3_branches b WHERE b.id=$4 AND b.state_id=s.id AND b.organization_id=s.organization_id AND b.country_code=s.country_code)) FOR SHARE",[state,org,country,branch])).rowCount){await client.query("ROLLBACK");return error("Invalid state or branch",403);}
    const created=await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,must_change_password,v3_temporary_password_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,true,'active',true,now()+interval '24 hours') ON CONFLICT(email) DO NOTHING RETURNING id",[id,name,email,hash,level==="country_admin"?"Management":text(args.department,100),level==="country_admin"?"company_admin":"employee",org]);
    if(!created.rowCount){await client.query("ROLLBACK");return error("Account or pending request already exists. Review it in Accounts.",409);}
    await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,state_id,branch_id,level) VALUES($1,$2,$3,$4,$5,$6)",[id,org,country,state,branch,level]);
    await client.query("UPDATE invitations SET accepted=true WHERE email=$1 AND organization_id=$2 AND NOT accepted",[email,org]);
    await logAudit(client,user,"account.provisioned",id,org);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
   return ok({success:true,email,temporaryPassword,expiresIn:"24 hours",data:await snapshot(user)});
  }
  if(action==="invite"){
   if(!requireAdmin(user))return denied();
   const email=normalizeWorkEmail(args.email),companyId=text(args.companyId,120),managerName=text(args.name,100)||email.split("@")[0].replace(/[._-]+/g," ");
   if(!validWorkEmail(email)||managerName.length<2)return error("Enter manager name and valid work email");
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
   if(action==="grantCompanyAdmin"){
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Use the V3 country hierarchy to assign managers.",409);
   if(!requireAdmin(user))return denied();
   const id=text(args.userId,120);
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const target=await client.query("SELECT id,email,organization_id,role,verified,status FROM users WHERE id=$1 FOR UPDATE",[id]);
    const person=target.rows[0];
    if(!person||person.role!=="employee"||person.verified!==true||person.status!=="active"||!person.organization_id){await client.query("ROLLBACK");return denied();}
    const invite=await client.query("SELECT id FROM invitations WHERE email=$1 AND organization_id=$2 AND accepted=false FOR UPDATE",[person.email,person.organization_id]);
    if(!invite.rowCount){await client.query("ROLLBACK");return error("An approved pending company-admin invitation is required",409);}
    await client.query("UPDATE users SET role='company_admin' WHERE id=$1",[id]);
    await client.query("UPDATE invitations SET accepted=true WHERE id=$1",[invite.rows[0].id]);
    await logAudit(client,user,"membership.grant_company_admin",id,person.organization_id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  if(action==="role"){
   if(process.env.PORTAL_V3_ENABLED==="true")return error("Role promotions require platform administrator approval and V3 hierarchy assignment.",403);
   const id=text(args.userId,120);
   const person=await pool.query("SELECT id,role,organization_id,status,verified FROM users WHERE id=$1",[id]);
   const target=person.rows[0];
   if(!target||!requireCompanyAdmin(user,target.organization_id)||target.id===user.id||target.status!=="active"||!target.verified||target.role==="platform_admin")return denied();
   await pool.query("UPDATE users SET role=CASE WHEN role='employee' THEN 'company_admin' ELSE 'employee' END WHERE id=$1",[id]);
   await logAudit(pool,user,"membership.role",id,target.organization_id);
   return getSnapshot(user);
  }
  if(action==="approveUser"||action==="rejectUser"){
    if(!requireAdmin(user))return denied();
    const id=text(args.userId,120),reference=text(args.reference,40).toUpperCase();
    const client=await pool.connect();
    try{
     await client.query("BEGIN");
     const target=(await client.query("SELECT id,email,role,organization_id,verified,status,approval_reference_hash,requested_invitation_id,approval_expires_at<=now() AS expired FROM users WHERE id=$1 FOR UPDATE",[id])).rows[0];
     if(!target||target.role!=="employee"||target.verified||!target.organization_id){await client.query("ROLLBACK");return error("No pending account request found",409);}
     if(action==="rejectUser"){
      await client.query("DELETE FROM users WHERE id=$1 AND verified=false",[id]);
      await logAudit(client,user,"user.request_rejected",id,target.organization_id);
     }else{
      if(target.status!=="active"||target.expired||!target.approval_reference_hash||args.identityConfirmed!==true||!/^[0-9A-F]{18}$/.test(reference)||hashToken(reference)!==target.approval_reference_hash){await client.query("ROLLBACK");return error("Confirm the requester’s identity and enter their matching request reference. Old requests must be rejected and resubmitted.",403);}
      const org=(await client.query("SELECT o.id FROM organizations o JOIN organization_domains d ON d.organization_id=o.id WHERE o.id=$1 AND o.status='active' AND d.domain=$2 FOR SHARE OF o,d",[target.organization_id,target.email.split("@")[1]])).rows[0];
      if(!org){await client.query("ROLLBACK");return error("The company or work email domain is no longer active",409);}
      if(target.requested_invitation_id){
       const invite=(await client.query("SELECT id,manager_name,country_code FROM invitations WHERE id=$1 AND email=$2 AND organization_id=$3 AND accepted=false AND manager_name IS NOT NULL FOR UPDATE",[target.requested_invitation_id,target.email,target.organization_id])).rows[0];
       if(!invite){await client.query("ROLLBACK");return error("Manager invitation was revoked or changed. Reject this request and create a new invitation.",409);}
       if(process.env.PORTAL_V3_ENABLED==="true"){
        const country=await client.query("SELECT 1 FROM v3_countries WHERE organization_id=$1 AND code=$2 FOR SHARE",[target.organization_id,invite.country_code]);
        if(!country.rowCount){await client.query("ROLLBACK");return error("The assigned country no longer exists",409);}
        await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,level) VALUES($1,$2,$3,'country_admin')",[id,target.organization_id,invite.country_code]);
       }
       await client.query("UPDATE users SET role='company_admin',full_name=$2,department='Management' WHERE id=$1",[id,invite.manager_name]);
       await client.query("UPDATE invitations SET accepted=true WHERE id=$1",[invite.id]);
      }else if(process.env.PORTAL_V3_ENABLED==="true"){
       const country=text(args.countryCode,2).toUpperCase(),state=text(args.stateId,120),branch=text(args.branchId,120)||null;
       if(!country||!state){await client.query("ROLLBACK");return error("Assign a country and state before approving an employee.",400);}
       const location=await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3 AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM v3_branches b WHERE b.id=$4 AND b.state_id=$1 AND b.organization_id=$2 AND b.country_code=$3)) FOR SHARE",[state,target.organization_id,country,branch]);
       if(!location.rowCount){await client.query("ROLLBACK");return error("Choose a valid state and branch in this employee’s company.",403);}
       await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,state_id,branch_id,level) VALUES($1,$2,$3,$4,$5,'employee')",[id,target.organization_id,country,state,branch]);
      }
      await client.query("UPDATE users SET verified=true,approval_reference_hash=NULL,requested_invitation_id=NULL,approval_expires_at=NULL,failed_attempts=0,locked_until=NULL WHERE id=$1",[id]);
      await logAudit(client,user,"user.request_approved",id,target.organization_id);
     }
     await client.query("COMMIT");
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
    return getSnapshot(user);
   }
   if(action==="userStatus"){
    if(!requireAdmin(user))return denied();
    const id=text(args.userId,120),status=args.status;
    if(status!=="active"&&status!=="suspended")return error("Choose active or suspended status");
    const client=await pool.connect();
    try{await client.query("BEGIN");const target=(await client.query("SELECT id,role,organization_id,verified FROM users WHERE id=$1 FOR UPDATE",[id])).rows[0];
     if(!target||target.role==="platform_admin"||!target.verified){await client.query("ROLLBACK");return denied();}
     await client.query("UPDATE users SET status=$1 WHERE id=$2",[status,id]);if(status==="suspended")await client.query("DELETE FROM sessions WHERE user_id=$1",[id]);await logAudit(client,user,"user.status",id,target.organization_id);await client.query("COMMIT");
    }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
    return getSnapshot(user);
   }
   if(action==="recurringDrafts"){
   const id=text(args.eventId,120),found=(await pool.query("SELECT organization_id,created_by,payload FROM events WHERE id=$1",[id])).rows[0];
   if(!found||found.organization_id!==user.companyId)return denied();
   const source=found.payload as PortalEvent;
   const companyAdmin=requireCompanyAdmin(user,source.companyId),state=companyAdmin?null:await eventEditorState(user,source.companyId),country=await eventEditorCountry(user,source.companyId);
   if(!companyAdmin&&!state||process.env.PORTAL_V3_ENABLED==="true"&&!country||state&&source.stateId!==state||country&&source.countryCode&&source.countryCode!==country||country&&!source.countryCode&&!source.stateId&&found.created_by!==user.id)return denied();
   if(source.stateId&&!(await pool.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND ($3::text IS NULL OR country_code=$3)",[source.stateId,user.companyId,country])).rowCount)return denied();
   let drafts:PortalEvent[];try{drafts=makeRecurringDrafts({...source,countryCode:country||source.countryCode||undefined},{count:Number(args.count),intervalDays:Number(args.intervalDays),firstStart:text(args.firstStart,40),createdBy:user.id,contactEmail:user.email,id:()=>makeToken()});}catch(e){return error(e instanceof Error?e.message:"Invalid recurring event");}
   for(const e of drafts){const issue=validateEvent(e,{companies:[],users:[],events:[],registrations:[],invitations:[]});if(issue)return error(issue);}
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
   const speakers=Array.isArray(e.speakers)?e.speakers.map(s=>({...s,name:text(s.name,120),jobTitle:text(s.jobTitle,120),company:text(s.company,120),
    talkTitle:text(s.talkTitle,200),bio:text(s.bio,2000),agendaSlot:text(s.agendaSlot,120),linkedIn:text(s.linkedIn,300),github:text(s.github,300),website:text(s.website,300)})):e.speakers;
   const event:PortalEvent={...e,speakers,stateId:assignedState||prior?.stateId||e.stateId||undefined,countryCode:editorCountry||prior?.countryCode||undefined,title:text(e.title,160),location:text(e.location,300),contactEmail:text(e.contactEmail,255),createdBy:existing.rows[0]?.created_by||user.id};
   if(prior&&prior.stateId!==event.stateId)return error("An event cannot be moved to another state",409);
   if(event.stateId){const location=await pool.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND ($3::text IS NULL OR country_code=$3)",[event.stateId,user.companyId,editorCountry]);if(!location.rowCount)return error("State must belong to your assigned country",403);}
   // Field validation only: capacity against existing registrations is checked under a row lock below,
   // so the full portal snapshot (with every image) doesn't need to be loaded here.
   const issue=validateEvent(event,{companies:[],users:[],events:[],registrations:[],invitations:[]});
   if(issue)return error(issue);
   const now=Date.now(),startMs=new Date(event.startsAt).getTime();
   // Past events can still be edited (e.g. fixing a typo), but a new or moved start time must be in the future.
   // Compare instants, not strings: older rows store the same time in other ISO formats.
   const sameTime=(a?:string,b?:string)=>Boolean(a)&&Boolean(b)&&new Date(a!).getTime()===new Date(b!).getTime();
   if(prior&&new Date(prior.startsAt).getTime()<=now&&(!sameTime(prior.startsAt,event.startsAt)||!sameTime(prior.endsAt,event.endsAt)))return error("An event that has started cannot change its scheduled dates.",409);
   if(prior&&event.status==="cancelled"&&new Date(prior.endsAt).getTime()<=now){
    const verified=await pool.query("SELECT 1 FROM v3_contributions WHERE event_id=$1 LIMIT 1",[event.id]);
    if(verified.rowCount)return error("Completed events with verified contributions cannot be cancelled.",409);
   }
   if(!sameTime(prior?.startsAt,event.startsAt)&&startMs<=now)return error("The event start time must be in the future.");
   if(event.status==="published"&&prior?.status!=="published"&&startMs<=now)return error("This event has already started, so it can't be published.");
   if(event.deadline&&!sameTime(prior?.deadline,event.deadline)&&new Date(event.deadline).getTime()<=now)return error("The registration deadline must be in the future.");
   if(!prior&&event.status==="cancelled")return error("A new event can be saved as a draft or published.");
   const sanitized=await storeEventImages(event,existing.rows[0]?.payload as PortalEvent|undefined);
   const payload=jsonPayload(sanitized),cap=Number(event.capacity),starts=new Date(event.startsAt),ends=new Date(event.endsAt);
   if(!Number.isInteger(cap)||cap<1||cap>100000||!(starts<ends))return error("Invalid dates or capacity");
   const client=await pool.connect();
   try{
    await client.query("BEGIN");
    const present=await client.query("SELECT * FROM events WHERE id=$1 FOR UPDATE",[event.id]);
    if(present.rowCount){
      if(present.rows[0].status==="cancelled"||present.rows[0].status==="published"&&event.status==="draft"){await client.query("ROLLBACK");return error("Event status changed. Refresh before editing.",409);}
      if(new Date(present.rows[0].starts_at).getTime()<=Date.now()&&(!sameTime(present.rows[0].starts_at,event.startsAt)||!sameTime(present.rows[0].ends_at,event.endsAt))){await client.query("ROLLBACK");return error("Event dates are locked after the start.",409);}
      if(present.rows[0].organization_id!==user.companyId||assignedState&&present.rows[0].payload?.stateId!==assignedState||present.rows[0].payload?.stateId!==event.stateId||editorCountry&&present.rows[0].payload?.countryCode&&present.rows[0].payload.countryCode!==editorCountry){await client.query("ROLLBACK");return denied();}
      if(editorCountry&&!present.rows[0].payload?.countryCode&&!present.rows[0].payload?.stateId&&present.rows[0].created_by!==user.id&&!(await client.query("SELECT 1 FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND country_code=$3 AND level='country_admin'",[present.rows[0].created_by,user.companyId,editorCountry])).rowCount){await client.query("ROLLBACK");return denied();}
      const reserved=await client.query("SELECT count(*)::int AS count FROM registrations WHERE event_id=$1 AND status='going'",[event.id]);
      if(Number(reserved.rows[0].count)>cap){await client.query("ROLLBACK");return error("Capacity cannot be below registered attendees");}
      await client.query("UPDATE events SET title=$1,status=$2,starts_at=$3,ends_at=$4,capacity=$5,waitlist_enabled=$6,payload=$7::jsonb,updated_at=now() WHERE id=$8",
       [event.title,event.status,event.startsAt,event.endsAt,cap,event.waitlistEnabled!==false,payload,event.id]);
      if(event.status==="published"&&new Date(event.startsAt)>new Date()){
       const openSlots=Math.max(0,cap-Number(reserved.rows[0].count));
       if(openSlots>0){
        const waiting=await client.query("SELECT r.id FROM registrations r JOIN users u ON u.id=r.user_id JOIN organizations o ON o.id=u.organization_id WHERE r.event_id=$1 AND r.status='waitlisted' AND u.status='active' AND u.verified=true AND u.must_change_password=false AND o.status='active' ORDER BY r.waitlisted_at,r.id LIMIT $2 FOR UPDATE OF r",[event.id,openSlots]);
        for(const item of waiting.rows)await client.query("UPDATE registrations SET status='going',promoted_at=now() WHERE id=$1",[item.id]);
       }
      }
    }else{
      await client.query("INSERT INTO events(id,organization_id,created_by,title,status,starts_at,ends_at,capacity,waitlist_enabled,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)",
       [event.id,user.companyId,user.id,event.title,event.status,event.startsAt,event.endsAt,cap,event.waitlistEnabled!==false,payload]);
    }
    await logAudit(client,user,"event.save",event.id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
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
   if(new Date(found.rows[0].payload?.endsAt||0).getTime()<=Date.now()){
    const credits=await pool.query("SELECT 1 FROM v3_contributions WHERE event_id=$1 LIMIT 1",[id]);
    if(credits.rowCount)return error("Completed events with verified contributions cannot be cancelled.",409);
   }
   const event={...found.rows[0].payload,status:"cancelled",cancellationReason:text(args.reason,500)};
   const changed=await pool.query(
    "UPDATE events SET status='cancelled',payload=$1::jsonb,updated_at=now() WHERE id=$2 AND organization_id=$3 AND "+
    "(($4::bool=true AND ($5::text IS NULL OR payload->>'countryCode'=$5 OR (payload->>'countryCode' IS NULL AND "+
    "(created_by=$6 OR payload->>'stateId' IN (SELECT id FROM v3_states WHERE organization_id=$3 AND country_code=$5))))) OR "+
    "($4::bool=false AND payload->>'stateId'=$7 AND (payload->>'countryCode' IS NULL OR payload->>'countryCode'=$5))) RETURNING id",
    [jsonPayload(event),id,user.companyId,companyAdmin,editorCountry,user.id,assignedState]);
   if(!changed.rowCount)return denied();
   await logAudit(pool,user,"event.cancel",id);
   return getSnapshot(user);
  }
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
     const editorCountry=await eventEditorCountry(user,event.organization_id);
     if(process.env.PORTAL_V3_ENABLED==="true"&&!editorCountry){await client.query("ROLLBACK");return denied();}
     if(isCountryAdmin&&editorCountry){
      if(event.payload?.countryCode&&event.payload.countryCode!==editorCountry){await client.query("ROLLBACK");return denied();}
      if(!event.payload?.countryCode&&event.payload?.stateId){
       const assigned=await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3",[event.payload.stateId,event.organization_id,editorCountry]);
       if(!assigned.rowCount){await client.query("ROLLBACK");return denied();}
      }else if(!event.payload?.countryCode&&!event.payload?.stateId&&event.created_by!==user.id){await client.query("ROLLBACK");return denied();}
     }else if(!isCountryAdmin){
      const editorState=await eventEditorState(user,event.organization_id);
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
       const assignedCountry=await eventEditorCountry(user,event.organization_id);
       if(!assignedCountry||event.payload?.countryCode&&event.payload.countryCode!==assignedCountry){await client.query("ROLLBACK");return denied();}
       if(event.payload?.stateId){
        const localState=await client.query("SELECT 1 FROM v3_states WHERE id=$1 AND organization_id=$2 AND country_code=$3",[event.payload.stateId,event.organization_id,assignedCountry]);
        if(!localState.rowCount){await client.query("ROLLBACK");return denied();}
       }
      }
      if(user.role==="platform_admin"||user.companyId!==event.organization_id||!user.verified||event.status!=="published"||new Date(event.starts_at)<=new Date()||event.payload.deadline&&new Date(event.payload.deadline)<=new Date()){
       await client.query("ROLLBACK");return error("Registration unavailable",409);
      }
      if(oldStatus==="going"||oldStatus==="waitlisted"){await client.query("COMMIT");return getSnapshot(user);}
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
       const next=await client.query("SELECT r.id FROM registrations r JOIN users u ON u.id=r.user_id JOIN organizations o ON o.id=u.organization_id WHERE r.event_id=$1 AND r.status='waitlisted' AND u.status='active' AND u.verified=true AND u.must_change_password=false AND o.status='active' ORDER BY r.waitlisted_at,r.id LIMIT 1 FOR UPDATE OF r",[eventId]);
       if(next.rowCount)await client.query("UPDATE registrations SET status='going',promoted_at=now() WHERE id=$1",[next.rows[0].id]);
      }
    }
    await logAudit(client,user,action,eventId,event.organization_id);
    await client.query("COMMIT");
   }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
   return getSnapshot(user);
  }
  return error("Unknown action",404);
 }catch(e){console.error("Portal database action error",action,e);return error("Request could not be completed",500);}
}
