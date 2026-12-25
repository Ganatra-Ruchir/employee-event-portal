import {NextRequest,NextResponse} from "next/server";
import {sqlPool} from "@/server/db/server";
import {SCOPE_SQL,trackingScope} from "@/server/modules/speakers/scope";
export const dynamic="force-dynamic";
/** Private speaker addresses for one event, for the managers who may edit it. */
export async function GET(req:NextRequest){
 const scope=await trackingScope(req);
 if("error" in scope)return NextResponse.json({error:scope.error},{status:scope.status});
 const r=await sqlPool().query("SELECT i.speaker_id AS \"speakerId\",i.recipient_email AS email,i.send_on_publish AS send FROM speaker_invitations i JOIN events e ON e.id=i.event_id WHERE i.event_id=$5 AND "+SCOPE_SQL,[...scope.args,(req.nextUrl.searchParams.get("eventId")||"").slice(0,120)]);
 return NextResponse.json({rows:r.rows},{headers:{"Cache-Control":"no-store"}});
}
