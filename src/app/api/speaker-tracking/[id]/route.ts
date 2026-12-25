import {NextRequest,NextResponse} from "next/server";
import {sqlPool} from "@/server/db/server";
import {SCOPE_SQL,trackingScope} from "@/server/modules/speakers/scope";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const scope=await trackingScope(req);
 if("error" in scope)return NextResponse.json({error:scope.error},{status:scope.status});
 const id=(await params).id.slice(0,120);
 if(!(await sqlPool().query("SELECT 1 FROM speaker_invitations i JOIN events e ON e.id=i.event_id WHERE i.id=$5 AND "+SCOPE_SQL,[...scope.args,id])).rowCount)return NextResponse.json({error:"Invitation not found"},{status:404});
 const r=await sqlPool().query("SELECT h.id,h.action,h.detail,h.created_at,j.kind,COALESCE(u.full_name,'') AS actor FROM speaker_email_history h LEFT JOIN speaker_email_jobs j ON j.id=h.job_id LEFT JOIN users u ON u.id=h.actor_user_id WHERE h.invitation_id=$1 ORDER BY h.created_at DESC,h.id DESC LIMIT 200",[id]);
 return NextResponse.json({rows:r.rows},{headers:{"Cache-Control":"no-store"}});
}
