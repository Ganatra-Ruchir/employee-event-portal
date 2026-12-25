import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,sqlPool} from "@/server/db/server";
import {validInvitationToken,hashInvitationToken} from "@/server/modules/speakers/invitation-token";
export async function POST(req:NextRequest){
 if(!databaseEnabled()||process.env.SPEAKER_INVITATIONS_ENABLED!=="true")return NextResponse.json({error:"Invitations unavailable"},{status:503});
 if(!req.headers.get("content-type")?.startsWith("application/json"))return NextResponse.json({error:"Invalid request"},{status:415});
 let body;try{body=await req.json();}catch{return NextResponse.json({error:"Invalid request"},{status:400});}
 if(!validInvitationToken(body?.token)||!["accepted","declined","discussion"].includes(body?.response))return NextResponse.json({error:"Invalid invitation response"},{status:400});
 const r=await sqlPool().query("UPDATE speaker_invitations i SET response=$1,responded_at=now(),token_hash=NULL FROM events e WHERE i.event_id=e.id AND e.status='published' AND i.token_hash=$2 AND i.expires_at>now() AND i.response='pending' RETURNING i.id",[body.response,hashInvitationToken(body.token)]);
 return r.rowCount?NextResponse.json({ok:true}):NextResponse.json({error:"Invitation invalid, expired or already used"},{status:410});
}
