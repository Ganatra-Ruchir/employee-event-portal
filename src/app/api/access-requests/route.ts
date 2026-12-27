import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,getSession,logAudit,sqlPool} from "@/server/db/server";
import {hasNullByte,sameOrigin} from "@/server/http";
import {SESSION_COOKIE} from "@/server/portal/responses";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function admin(req:NextRequest){if(!databaseEnabled())return null;const u=await getSession(req.cookies.get(SESSION_COOKIE)?.value);return u?.role==="platform_admin"&&!u.mustChangePassword?u:null;}
export async function GET(req:NextRequest){
 try{
  if(!await admin(req))return reply({error:"Not authorized"},403);
  return reply({requests:(await sqlPool().query("SELECT email,full_name,requested_at FROM access_requests WHERE status='pending' ORDER BY requested_at LIMIT 500")).rows});
 }catch(e){console.error("Access request list error",e);return reply({error:"Access requests could not be loaded"},503);}
}
/** Rejects a request. Approving happens by creating the account, which needs a company and a role. */
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return reply({error:"Invalid request origin"},403);
 try{
  const user=await admin(req);if(!user)return reply({error:"Not authorized"},403);
  const body=await req.json().catch(()=>null) as {email?:unknown}|null;
  if(!body||typeof body.email!=="string"||body.email.length>254||hasNullByte(body))return reply({error:"Invalid request"},400);
  const client=await sqlPool().connect();
  try{
   await client.query("BEGIN");
   const r=await client.query("UPDATE access_requests SET status='rejected',reviewed_by=$2,reviewed_at=now() WHERE email=$1 AND status='pending' RETURNING email",[body.email.toLowerCase(),user.id]);
   if(!r.rowCount){await client.query("ROLLBACK");return reply({error:"This request was already handled"},409);}
   await logAudit(client,user,"access_request.rejected",body.email.toLowerCase());
   await client.query("COMMIT");return reply({ok:true});
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
 }catch(e){console.error("Access request error",e);return reply({error:"The request could not be rejected. Try again."},503);}
}
