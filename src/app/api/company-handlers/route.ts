import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,getSession,logAudit,sqlPool} from "@/server/db/server";
import {hasNullByte,sameOrigin} from "@/server/http";
import {SESSION_COOKIE} from "@/server/portal/responses";
import {USABLE} from "@/server/modules/speakers/connections";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function admin(req:NextRequest){if(!databaseEnabled())return null;const u=await getSession(req.cookies.get(SESSION_COOKIE)?.value);return u?.role==="platform_admin"&&!u.mustChangePassword?u:null;}
/** Every active company with its managers, its handler and whether its email can be sent. */
export async function GET(req:NextRequest){
 try{
  if(!await admin(req))return reply({error:"Not authorized"},403);
  const r=await sqlPool().query("SELECT o.id,o.name,o.mail_handler_id AS handler_id,COALESCE((SELECT json_agg(json_build_object('id',u.id,'name',u.full_name,'email',u.email) ORDER BY u.full_name,u.id) FROM users u WHERE u.organization_id=o.id AND u.role='company_admin' AND u.status='active' AND u.verified),'[]') AS managers,CASE WHEN own.id IS NULL OR NOT "+USABLE+" THEN 'not_connected' WHEN own.needs_reconnect THEN 'reconnect' ELSE 'connected' END AS mail,(SELECT count(*)::int FROM speaker_email_jobs j JOIN events e ON e.id=j.event_id WHERE e.organization_id=o.id AND j.status='queued') AS waiting FROM organizations o LEFT JOIN google_mail_connection own ON own.organization_id=o.id WHERE o.status='active' ORDER BY o.name,o.id");
  return reply({companies:r.rows});
 }catch(e){console.error("Company handler list error",e);return reply({error:"Company handlers could not be loaded"},503);}
}
/** Chooses the handler. The previous handler's mailbox is forgotten, so it can never send for this company again. */
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return reply({error:"Invalid request origin"},403);
 try{
  const user=await admin(req);if(!user)return reply({error:"Not authorized"},403);
  const body=await req.json().catch(()=>null) as {companyId?:unknown;userId?:unknown}|null;
  if(!body||typeof body.companyId!=="string"||typeof body.userId!=="string"||body.companyId.length>120||body.userId.length>120||hasNullByte(body))return reply({error:"Invalid request"},400);
  const client=await sqlPool().connect();
  try{
   await client.query("BEGIN");
   const org=(await client.query("SELECT id,mail_handler_id FROM organizations WHERE id=$1 AND status='active' FOR UPDATE",[body.companyId])).rows[0];
   const person=(await client.query("SELECT id,email FROM users WHERE id=$1 AND organization_id=$2 AND role='company_admin' AND status='active' AND verified",[body.userId,body.companyId])).rows[0];
   if(!org||!person){await client.query("ROLLBACK");return reply({error:"Choose an active manager of this company"},409);}
   if(org.mail_handler_id!==person.id){
    await client.query("UPDATE organizations SET mail_handler_id=$2 WHERE id=$1",[org.id,person.id]);
    await client.query("DELETE FROM google_mail_connection WHERE organization_id=$1 AND account_email IS DISTINCT FROM $2",[org.id,person.email]);
    await logAudit(client,user,"company.handler_changed",person.id,org.id);
   }
   await client.query("COMMIT");return reply({ok:true});
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
 }catch(e){console.error("Company handler error",e);return reply({error:"The handler could not be changed. Try again."},503);}
}
