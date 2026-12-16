import {validWorkEmail} from "@/lib/location-validation";
import {sameOrigin} from "@/lib/http";
import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {getEmailAuth} from "@/lib/auth/email-server";
import {databaseEnabled,passwordHash,sqlPool} from "@/lib/db/server";
import {isPersonalDomain} from "@/lib/portal-model";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const fail=(message:string,status=400)=>NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});
const validEmail=validWorkEmail;
type Setup={allowed_email:string;claimed_at:Date|null;empty:boolean};
async function setupStatus():Promise<Setup|undefined>{
 const r=await sqlPool().query("SELECT allowed_email,claimed_at,NOT EXISTS(SELECT 1 FROM users) AND NOT EXISTS(SELECT 1 FROM organizations) AS empty FROM evs_root_signup WHERE singleton=true");
 return r.rows[0];
}
async function companyFor(email:string){
 // Even if a public provider was once added as a company domain, it must not let strangers join that company.
 if(isPersonalDomain(email.split("@")[1]||""))return {rows:[] as {id:string;name:string}[]};
 return sqlPool().query("SELECT o.id,o.name FROM organizations o JOIN organization_domains d ON d.organization_id=o.id WHERE d.domain=$1 AND o.status='active'",[email.split("@")[1]]);
}
export async function GET(req:NextRequest){
 if(!databaseEnabled())return fail("Database registration not enabled",503);
 const email=(req.nextUrl.searchParams.get("email")||"").toLowerCase().trim();
 if(!validEmail(email))return fail("Enter a valid company email address");
 try{
  const setup=await setupStatus();
  if(setup&&!setup.claimed_at){
   if(!setup.empty)return fail("Platform setup is not ready",409);
   if(email!==setup.allowed_email)return fail("Initial setup is restricted to the authorized platform owner",403);
   return NextResponse.json({eligible:true,rootSetup:true,organization:"Platform administration",minimumPasswordLength:14},{headers:{"Cache-Control":"no-store"}});
  }
  const company=await companyFor(email);
  if(!company.rows.length)return fail("This work email domain is not registered with an organization",403);
  const existing=await sqlPool().query("SELECT role,verified,status FROM users WHERE email=$1",[email]);
  if(existing.rows.length&&(existing.rows[0].role!=="employee"||existing.rows[0].verified||existing.rows[0].status!=="active"))
   return fail("This email already has an account. Sign in or contact your administrator.",409);
  const invited=await sqlPool().query("SELECT 1 FROM invitations WHERE email=$1 AND organization_id=$2 AND accepted=false AND manager_name IS NOT NULL",[email,company.rows[0].id]);
  return NextResponse.json({eligible:true,managerSetup:!!invited.rowCount,organization:company.rows[0].name},{headers:{"Cache-Control":"no-store"}});
 }catch{return fail("Unable to check this organization",503);}
}
export async function POST(req:NextRequest){
 if(!databaseEnabled())return fail("Database registration not enabled",503);
 if(!sameOrigin(req))return fail("Invalid origin",403);
 if(Number(req.headers.get("content-length")||0)>4000)return fail("Request too large",413);
 let body:{email?:unknown;name?:unknown;department?:unknown;password?:unknown};
 try{body=await req.json();}catch{return fail("Invalid submission");}
 if(!body||typeof body!=="object"||Array.isArray(body))return fail("Invalid submission");
 const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
 const name=typeof body.name==="string"?body.name.trim():"";
 const department=typeof body.department==="string"?body.department.trim():"";
 const password=typeof body.password==="string"?body.password:"";
 if(!validEmail(email)||name.length<2||name.length>100||department.length>100||password.length<12||password.length>128)return fail("Invalid registration details");
 try{
  const setup=await setupStatus();
  if(setup&&!setup.claimed_at){
   if(!setup.empty)return fail("Platform setup is not ready",409);
   if(email!==setup.allowed_email)return fail("Initial setup is restricted to the authorized platform owner",403);
   if(password.length<14)return fail("Use a password of at least 14 characters for platform administration");
  }
  const {data:identity,error:sessionError}=await getEmailAuth().getSession();
  const verifiedIdentity=identity?.user;
  if(sessionError||!verifiedIdentity||verifiedIdentity.email?.trim().toLowerCase()!==email||verifiedIdentity.emailVerified!==true){
   return fail("Verify the emailed OTP before completing registration",403);
  }
  if(setup&&!setup.claimed_at){
   const hash=await passwordHash(password);
   const client=await sqlPool().connect();
   try{
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(71623901)");
    const locked=(await client.query("SELECT allowed_email,claimed_at FROM evs_root_signup WHERE singleton=true FOR UPDATE")).rows[0];
    if(!locked||locked.claimed_at||locked.allowed_email!==email){await client.query("ROLLBACK");return fail("Initial administrator signup is closed",409);}
    const empty=(await client.query("SELECT NOT EXISTS(SELECT 1 FROM users) AND NOT EXISTS(SELECT 1 FROM organizations) AS empty")).rows[0].empty;
    if(!empty){await client.query("ROLLBACK");return fail("Platform setup is not ready",409);}
    const id=randomUUID();
    await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status) VALUES($1,$2,$3,$4,'','platform_admin',NULL,true,'active')",[id,name,email,hash]);
    await client.query("UPDATE evs_root_signup SET claimed_at=now() WHERE singleton=true");
    await client.query("INSERT INTO audit_logs(actor_user_id,action,subject_id) VALUES($1,'platform.first_admin_activated',$1)",[id]);
    await client.query("COMMIT");
    return NextResponse.json({success:true,rootSetup:true,organization:"Platform administration",message:"Your verified platform administrator account is active. Sign in to create companies."},{headers:{"Cache-Control":"no-store"}});
   }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
  }
  const id=randomUUID(),hash=await passwordHash(password);
  const client=await sqlPool().connect();
  try{
   await client.query("BEGIN");
   await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",[email]);
   const company=await client.query("SELECT o.id,o.name FROM organizations o JOIN organization_domains d ON d.organization_id=o.id WHERE d.domain=$1 AND o.status='active' FOR SHARE OF o,d",[email.split("@")[1]]);
   if(isPersonalDomain(email.split("@")[1]||"")||!company.rows.length){await client.query("ROLLBACK");return fail("Your company is not registered",403);}
   const org=company.rows[0];
   const invite=(await client.query("SELECT id,manager_name,country_code FROM invitations WHERE email=$1 AND organization_id=$2 AND accepted=false AND manager_name IS NOT NULL FOR UPDATE",[email,org.id])).rows[0];
   if(invite){
    if(process.env.PORTAL_V3_ENABLED==="true"){
     const country=await client.query("SELECT 1 FROM v3_countries WHERE organization_id=$1 AND code=$2 FOR SHARE",[org.id,invite.country_code]);
     if(!country.rowCount){await client.query("ROLLBACK");return fail("Your assigned country is no longer available. Contact the platform administrator.",409);}
    }
    const created=await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status) VALUES($1,$2,$3,$4,'Management','company_admin',$5,true,'active') ON CONFLICT(email) DO NOTHING RETURNING id",[id,invite.manager_name,email,hash,org.id]);
    if(!created.rowCount){await client.query("ROLLBACK");return fail("This account already exists. Contact your administrator.",409);}
    if(process.env.PORTAL_V3_ENABLED==="true")await client.query("INSERT INTO v3_memberships(user_id,organization_id,country_code,level) VALUES($1,$2,$3,'country_admin')",[id,org.id,invite.country_code]);
    await client.query("UPDATE invitations SET accepted=true WHERE id=$1",[invite.id]);
    await client.query("INSERT INTO audit_logs(actor_user_id,organization_id,action,subject_id) VALUES($1,$2,'manager.invitation_accepted',$3)",[id,org.id,invite.id]);
    await client.query("COMMIT");
    return NextResponse.json({success:true,managerSetup:true,organization:org.name,message:"Your verified manager account is active. Sign in to manage your assigned country."},{headers:{"Cache-Control":"no-store"}});
   }
   const result=await client.query(
    "INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status) VALUES($1,$2,$3,$4,$5,'employee',$6,true,'active') ON CONFLICT(email) DO NOTHING RETURNING id",
    [id,name,email,hash,department,org.id]
   );
   if(!result.rows.length){
    const changed=await client.query(
     "UPDATE users SET verified=true,password_hash=$1,full_name=$2,department=$3,failed_attempts=0,locked_until=NULL WHERE email=$4 AND role='employee' AND verified=false AND status='active' AND organization_id=$5 RETURNING id",
     [hash,name,department,email,org.id]
    );
    if(!changed.rowCount){await client.query("ROLLBACK");return fail("This account cannot be activated automatically. Contact your administrator.",409);}
   }
   await client.query("COMMIT");
   return NextResponse.json({success:true,organization:org.name,message:"Email verified. Your employee account is active. You can sign in now."},{headers:{"Cache-Control":"no-store"}});
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
 }catch(error){
  console.error("Verified employee registration failed",error instanceof Error?error.name:"unknown");
  return fail("Unable to finish registration",503);
 }
}
