import {validWorkEmail,validDisplayName} from "@/lib/people/location-validation";
import {sameOrigin,hasNullByte} from "@/server/http";
import {NextRequest,NextResponse} from "next/server";
import {randomUUID,randomBytes} from "node:crypto";
import {databaseEnabled,passwordHash,sqlPool,hashToken} from "@/server/db/server";
import {requestSource,takeRequestBudget} from "@/server/db/request-limit";
import {isPersonalDomain} from "@/lib/portal-model";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error:string,status=400)=>reply({error},status);
async function activeRoot(){return !!(await sqlPool().query("SELECT 1 FROM users WHERE role='platform_admin' AND verified=true AND status='active' LIMIT 1")).rowCount;}
export async function GET(req:NextRequest){
 if(!databaseEnabled())return fail("Database registration not enabled",503);
 const email=(req.nextUrl.searchParams.get("email")||"").trim().toLowerCase();
 if(!validWorkEmail(email)||isPersonalDomain(email.split("@")[1]||""))return fail("Enter a valid work email");
 try{
  if(!await takeRequestBudget("signup-check:"+requestSource(req),30,600))return fail("Too many checks. Try again in 10 minutes.",429);
  if(!await activeRoot())return fail("Platform registration is closed until an administrator is configured",403);
  const company=(await sqlPool().query("SELECT o.id,o.name FROM organizations o JOIN organization_domains d ON d.organization_id=o.id WHERE d.domain=$1 AND o.status='active'",[email.split("@")[1]])).rows[0];
  if(!company)return fail("This work email domain is not registered with an active organization",403);
  const existing=(await sqlPool().query("SELECT verified,approval_reference_hash,approval_expires_at<=now() AS expired FROM users WHERE email=$1",[email])).rows[0];
  if(existing&&(existing.verified||!existing.approval_reference_hash||!existing.expired))return fail(existing.verified?"An account already exists. Sign in or contact your administrator.":"An account request is already pending. Contact the platform administrator.",409);
  const invite=await sqlPool().query("SELECT 1 FROM invitations WHERE email=$1 AND organization_id=$2 AND accepted=false AND manager_name IS NOT NULL",[email,company.id]);
  return reply({eligible:true,managerSetup:!!invite.rowCount,organization:company.name,approvalRequired:true});
 }catch{return fail("Unable to check this organization",503);}
}
export async function POST(req:NextRequest){
 if(!databaseEnabled())return fail("Database registration not enabled",503);
 if(!sameOrigin(req))return fail("Invalid origin",403);
 if(Number(req.headers.get("content-length")||0)>4000)return fail("Request too large",413);
 let body:{email?:unknown;name?:unknown;department?:unknown;password?:unknown};
 try{const raw=await req.text();if(Buffer.byteLength(raw,"utf8")>4000)return fail("Request too large",413);body=JSON.parse(raw);}catch{return fail("Invalid submission");}
 if(!body||typeof body!=="object"||Array.isArray(body)||hasNullByte(body))return fail("Invalid submission");
 const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
 const name=typeof body.name==="string"?body.name.trim():"";
 const department=typeof body.department==="string"?body.department.trim():"";
 const password=typeof body.password==="string"?body.password:"";
 if(!validWorkEmail(email)||isPersonalDomain(email.split("@")[1]||"")||!validDisplayName(name)||department.length>100||password.length<12||password.length>128)return fail("Invalid registration details");
 try{
  if(!await activeRoot())return fail("Platform registration is closed until an administrator is configured",403);
  if(!await takeRequestBudget("signup:"+requestSource(req),12,3600))return fail("Too many account requests. Try again later.",429);
  const reference=randomBytes(9).toString("hex").toUpperCase(),id=randomUUID(),hash=await passwordHash(password);
  const client=await sqlPool().connect();
  try{
   await client.query("BEGIN");
   await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)",[email]);
   const org=(await client.query("SELECT o.id,o.name FROM organizations o JOIN organization_domains d ON d.organization_id=o.id WHERE d.domain=$1 AND o.status='active' FOR SHARE OF o,d",[email.split("@")[1]])).rows[0];
   if(!org){await client.query("ROLLBACK");return fail("Your company is not registered",403);}
   const existing=(await client.query("SELECT id,verified,role,status,organization_id,approval_reference_hash,approval_expires_at<=now() AS expired FROM users WHERE email=$1 FOR UPDATE",[email])).rows[0];
   if(existing&&(existing.verified||existing.role!=="employee"||existing.status!=="active"||existing.organization_id!==org.id||!existing.approval_reference_hash||!existing.expired)){await client.query("ROLLBACK");return fail("An account or request already exists. Contact the platform administrator.",409);}
   const invite=(await client.query("SELECT id FROM invitations WHERE email=$1 AND organization_id=$2 AND accepted=false AND manager_name IS NOT NULL FOR UPDATE",[email,org.id])).rows[0];
   const created=existing?await client.query("UPDATE users SET full_name=$1,password_hash=$2,department=$3,approval_reference_hash=$4,requested_invitation_id=$5,approval_expires_at=now()+interval '48 hours',failed_attempts=0,locked_until=NULL WHERE id=$6 AND NOT verified RETURNING id",[name,hash,department,hashToken(reference),invite?.id||null,existing.id]):await client.query("INSERT INTO users(id,full_name,email,password_hash,department,role,organization_id,verified,status,approval_reference_hash,requested_invitation_id,approval_expires_at) VALUES($1,$2,$3,$4,$5,'employee',$6,false,'active',$7,$8,now()+interval '48 hours') ON CONFLICT(email) DO NOTHING RETURNING id",[id,name,email,hash,department,org.id,hashToken(reference),invite?.id||null]);
   if(!created.rowCount){await client.query("ROLLBACK");return fail("An account or request already exists.",409);}
   await client.query("COMMIT");
   return reply({success:true,pendingApproval:true,managerSetup:!!invite,organization:org.name,requestReference:reference,message:"Request submitted. Contact the platform administrator to approve your account."},201);
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
 }catch(e){console.error("Account request failed",e instanceof Error?e.name:"unknown");return fail("Unable to submit your account request",503);}
}
