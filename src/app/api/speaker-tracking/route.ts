import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,getSessionWithMembership,sqlPool} from "@/server/db/server";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 if(!databaseEnabled())return NextResponse.json({error:"Tracking requires database mode"},{status:503});
 const session=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
 if(!session||session.user.mustChangePassword)return NextResponse.json({error:"Unauthorized"},{status:401});
 const {user,membership:m}=session;
 const root=user.role==="platform_admin";
 const country=user.role==="company_admin"&&m?.level==="country_admin"&&m.organization_id===user.companyId&&!!m.country_code;
 const state=user.role==="employee"&&m?.level==="state_admin"&&m.organization_id===user.companyId&&!!m.country_code&&!!m.state_id;
 if(!root&&!country&&!state)return NextResponse.json({error:"Forbidden"},{status:403});
 if(process.env.SPEAKER_INVITATIONS_ENABLED!=="true")return NextResponse.json({error:"Email integration is not enabled yet"},{status:503});
 const r=await sqlPool().query(`SELECT i.id,i.recipient_email AS email,i.response,e.title AS event_title,
 COALESCE(s->>'name','Speaker') AS speaker_name,COALESCE(j.status,'not_sent') AS status,j.sent_at
 FROM speaker_invitations i JOIN events e ON e.id=i.event_id
 LEFT JOIN LATERAL (SELECT value AS s FROM jsonb_array_elements(COALESCE(e.payload->'speakers','[]'::jsonb)) WHERE value->>'id'=i.speaker_id LIMIT 1) sp ON true
 LEFT JOIN LATERAL (SELECT status,sent_at FROM speaker_email_jobs WHERE invitation_id=i.id ORDER BY created_at DESC LIMIT 1) j ON true
 WHERE ($1::boolean OR (e.organization_id=$2 AND e.payload->>'countryCode'=$3 AND ($4::text IS NULL OR e.payload->>'stateId'=$4)))
 ORDER BY i.created_at DESC LIMIT 500`,[root,user.companyId,m?.country_code??null,state?m?.state_id:null]);
 return NextResponse.json({rows:r.rows},{headers:{"Cache-Control":"no-store"}});
}
