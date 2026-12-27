import "server-only";
import {createHash,randomBytes} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {hashToken,passwordHash,makeToken,sqlPool,logAudit,toPerson} from "@/server/db/server";
import {requestSource,takeRequestBudget} from "@/server/db/request-limit";
import {SESSION_COOKIE} from "@/server/portal/responses";
import {requestAccess} from "@/server/portal/access-requests";
import {startSession} from "@/server/portal/start-session";
import {USABLE} from "@/server/modules/speakers/connections";
import {googleUrl,sendingEnabled} from "@/server/modules/speakers/config";
import {googleClaims} from "@/server/modules/speakers/google-auth";
export const LOGIN_COOKIE="google_login_oauth",LOGIN_STATE="login.";
export const googleLoginEnabled=()=>process.env.NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED==="true"&&Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_REDIRECT_URI);
const secure=process.env.NODE_ENV==="production";
/** Ends the attempt. The reason travels in a one-minute cookie that the sign-in page reads and clears. */
export function finishLogin(req:NextRequest,problem:string|null,next="/"){
 let origin=req.nextUrl.origin;try{origin=new URL(process.env.GOOGLE_REDIRECT_URI!).origin;}catch{}
 const res=NextResponse.redirect(new URL(problem?"/?auth=login":next,origin));
 res.cookies.set(LOGIN_COOKIE,"",{path:"/api/auth/google",maxAge:0,httpOnly:true,sameSite:"lax",secure});
 if(problem)res.cookies.set("google_login_result",problem,{path:"/",maxAge:60,sameSite:"lax",secure});
 res.headers.set("Cache-Control","no-store");
 return res;
}
export function startLogin(){
 const state=LOGIN_STATE+randomBytes(32).toString("base64url"),verifier=randomBytes(32).toString("base64url"),nonce=randomBytes(32).toString("base64url");
 const url=new URL(googleUrl("auth"));
 // Only identity is asked for here. Permission to send email belongs to the mailbox connection.
 url.search=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID!,redirect_uri:process.env.GOOGLE_REDIRECT_URI!,response_type:"code",scope:"openid email profile",prompt:"select_account",state,nonce,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}).toString();
 const res=NextResponse.redirect(url);
 res.cookies.set(LOGIN_COOKIE,JSON.stringify({state,verifier,nonce}),{httpOnly:true,secure,sameSite:"lax",maxAge:600,path:"/api/auth/google"});
 res.headers.set("Cache-Control","no-store");
 return res;
}
/** Signs in a person an administrator already added. Anyone else only gets a request that waits for approval. */
export async function completeLogin(req:NextRequest){
 if(!googleLoginEnabled())return finishLogin(req,"unavailable");
 const code=req.nextUrl.searchParams.get("code"),state=req.nextUrl.searchParams.get("state");
 let saved:{state?:unknown;verifier?:unknown;nonce?:unknown}|null=null;
 try{saved=JSON.parse(req.cookies.get(LOGIN_COOKIE)?.value||"null");}catch{}
 if(!saved||typeof saved.state!=="string"||saved.state!==state||typeof saved.verifier!=="string"||typeof saved.nonce!=="string")return finishLogin(req,"expired");
 if(!code)return finishLogin(req,"cancelled");
 try{
  if(!await takeRequestBudget("google-login:"+requestSource(req),90,600))return finishLogin(req,"too_many");
  const clientId=process.env.GOOGLE_CLIENT_ID!;
  const r=await fetch(googleUrl("token"),{method:"POST",body:new URLSearchParams({code,client_id:clientId,client_secret:process.env.GOOGLE_CLIENT_SECRET!,redirect_uri:process.env.GOOGLE_REDIRECT_URI!,grant_type:"authorization_code",code_verifier:saved.verifier}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)return finishLogin(req,"failed");
  const claims=googleClaims((await r.json()).id_token,clientId);
  if(!claims||claims.nonce!==saved.nonce)return finishLogin(req,"failed");
  // Google only vouches for addresses it hosts. Others could belong to someone who has since left the company.
  if(!claims.hosted&&!claims.email.endsWith("@gmail.com"))return finishLogin(req,"not_google_hosted");
  const client=await sqlPool().connect();
  try{
   await client.query("BEGIN");
   const u=(await client.query("SELECT u.*,o.status AS org_status FROM users u LEFT JOIN organizations o ON o.id=u.organization_id WHERE u.email=$1 FOR UPDATE OF u",[claims.email])).rows[0];
   const refuse=async(why:string)=>{await client.query("ROLLBACK");return finishLogin(req,why);};
   if(!u){
    // Nobody can be approved before there is a website admin.
    if(!(await client.query("SELECT 1 FROM users WHERE role='platform_admin' AND status='active'")).rowCount)return await refuse("no_account");
    const outcome=await requestAccess(client,claims);
    await client.query("COMMIT");return finishLogin(req,outcome);
   }
   // Google has shown this person owns the address, so it is fine to tell them about their own account.
   if(!u.verified)return await refuse("requested");
   if(u.status!=="active"||u.organization_id&&u.org_status!=="active")return await refuse("no_account");
   if(u.google_sub&&u.google_email===claims.email&&u.google_sub!==claims.sub)return await refuse("different_account");
   if(u.google_sub!==claims.sub||u.google_email!==claims.email){
    await client.query("UPDATE users SET google_sub=$2,google_email=$3 WHERE id=$1",[u.id,claims.sub,claims.email]);
    await logAudit(client,toPerson(u),"user.google_linked",u.id);
   }
   // The administrator has seen the temporary password, so it stops working instead of becoming permanent.
   if(u.must_change_password)await client.query("UPDATE users SET password_hash=$2,must_change_password=false,v3_temporary_password_expires_at=NULL WHERE id=$1",[u.id,await passwordHash(makeToken())]);
   const old=req.cookies.get(SESSION_COOKIE)?.value;
   if(old)await client.query("DELETE FROM sessions WHERE token_hash=$1",[hashToken(old)]);
   // A handler whose company can't send yet goes straight on to Google's permission screen. Saying no still leaves them signed in.
   const connect=sendingEnabled()&&(await client.query("SELECT 1 FROM organizations o WHERE o.mail_handler_id=$1 AND o.id=$2 AND NOT EXISTS (SELECT 1 FROM google_mail_connection own WHERE own.organization_id=o.id AND NOT own.needs_reconnect AND "+USABLE+")",[u.id,u.organization_id])).rowCount;
   const res=finishLogin(req,null,connect?"/api/auth/google/connect":"/");
   await startSession(client,u.id,res);
   await client.query("COMMIT");
   return res;
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
 }catch(e){console.error("Google sign-in failed",e instanceof Error?e.message:"unknown error");return finishLogin(req,"failed");}
}
