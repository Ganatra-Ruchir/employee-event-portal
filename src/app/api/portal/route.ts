import {NextRequest} from "next/server";
import {databaseEnabled,getSession,getSessionWithMembership} from "@/server/db/server";
import {sameOrigin,hasNullByte} from "@/server/http";
import {SESSION_COOKIE,error,ok} from "@/server/portal/responses";
import {getSnapshot} from "@/server/portal/snapshot-response";
import {login,logout} from "@/server/portal/actions/session";
import {handleProfileAction} from "@/server/portal/actions/profile";
import {handleCompaniesAction} from "@/server/portal/actions/companies";
import {handleAccountsAction} from "@/server/portal/actions/accounts";
import {handleInvitationsAction} from "@/server/portal/actions/invitations";
import {handleApprovalsAction} from "@/server/portal/actions/approvals";
import {handleEventsAction} from "@/server/portal/actions/events";
import {handleRegistrationsAction} from "@/server/portal/actions/registrations";

export const runtime="nodejs";
export const dynamic="force-dynamic";
// Emails queued by a save are sent after the reply, within this limit.
export const maxDuration=60;
const handlers=[handleProfileAction,handleCompaniesAction,handleAccountsAction,handleInvitationsAction,handleApprovalsAction,handleEventsAction,handleRegistrationsAction];
export async function GET(req:NextRequest){
 if(!databaseEnabled())return ok({enabled:false});
 try{
  const token=req.cookies.get(SESSION_COOKIE)?.value;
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
 if(!sameOrigin(req))return error("Invalid request origin",403);
 if(Number(req.headers.get("content-length")||0)>4_000_000)return error("Request too large",413);
 let body:{action?:string;as?:unknown;args?:Record<string,unknown>};
 try{body=await req.json();}catch{return error("Invalid JSON");}
 if(!body||typeof body!=="object"||Array.isArray(body)||body.args!==undefined&&(!body.args||typeof body.args!=="object"||Array.isArray(body.args))||hasNullByte(body))return error("Invalid request body");
 const action=body.action,args=body.args||{};
 if(!action||typeof action!=="string")return error("Missing action");
 try{
  if(action==="login")return await login(req,args);
  if(action==="signup")return error("Submit your account request on the signup page",409);
  if(action==="logout")return await logout(req);
  const user=await getSession(req.cookies.get(SESSION_COOKIE)?.value);
  if(!user||!user.verified)return error("Sign in required",401);
  // The page says who it is showing. Another tab may have signed in as someone else since.
  if(typeof body.as==="string"&&body.as!==user.id)return error("You signed in with a different account in another tab. Nothing was changed.",412);
  if(user.mustChangePassword&&action!=="profile")return error("Change your temporary password before using the portal",403);
  if(action==="refresh")return await getSnapshot(user);
  for(const handle of handlers){
   const response=await handle({action,args,user,req});
   if(response)return response;
  }
  return error("Unknown action",404);
 }catch(e){console.error("Portal database action error",action,e);return error("Request could not be completed",500);}
}
