import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,getSessionWithMembership,sqlPool} from "@/server/db/server";
import {mediaOwner,readMedia} from "@/server/media/storage";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const notFound=()=>new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
export async function GET(req:NextRequest){
 if(!databaseEnabled())return notFound();
 const key=req.nextUrl.searchParams.get("key")||"";
 try{
  const owner=mediaOwner(key);if(!owner)return notFound();
  const session=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
  if(!session)return new NextResponse(null,{status:401,headers:{"Cache-Control":"no-store"}});
  const {user,membership:m}=session,admin=user.role==="platform_admin",v3=process.env.PORTAL_V3_ENABLED==="true",db=sqlPool();
  if(user.mustChangePassword)return notFound();
  if(owner.kind==="organization"){
   if(!admin&&owner.organizationId!==user.companyId)return notFound();
   const e=(await db.query("SELECT e.status,e.created_by,e.payload,COALESCE(e.payload->>'countryCode',st.country_code,(SELECT country_code FROM v3_memberships WHERE user_id=e.created_by AND organization_id=e.organization_id)) AS country_code FROM events e LEFT JOIN v3_states st ON st.id=e.payload->>'stateId' AND st.organization_id=e.organization_id WHERE e.id=$1 AND e.organization_id=$2",[owner.eventId,owner.organizationId])).rows[0];
   if(!e||!(e.payload?.bannerStorageKey===key||Array.isArray(e.payload?.speakers)&&e.payload.speakers.some((s:{photoStorageKey?:string})=>s.photoStorageKey===key)))return notFound();
   if(!admin){
    if(v3){
     if(!m||m.organization_id!==user.companyId||!e.country_code||m.country_code!==e.country_code)return notFound();
     if(m.level!=="country_admin"&&e.payload.stateId&&m.state_id!==e.payload.stateId)return notFound();
     // People who signed up can still see a cancelled event, so they can see its pictures too.
     const joined=e.status==="cancelled"&&Boolean((await db.query("SELECT 1 FROM registrations WHERE event_id=$1 AND user_id=$2 AND status IN ('going','waitlisted')",[owner.eventId,user.id])).rowCount);
     if(e.status!=="published"&&!joined&&m.level!=="country_admin"&&!(m.level==="state_admin"&&m.state_id===e.payload.stateId))return notFound();
    }else if(user.role!=="company_admin"&&e.status!=="published")return notFound();
   }
  }else{
   const target=(await db.query("SELECT u.organization_id,u.avatar_storage_key,u.show_in_attendee_lists,u.verified,m.country_code,m.state_id FROM users u LEFT JOIN v3_memberships m ON m.user_id=u.id AND m.organization_id=u.organization_id WHERE u.id=$1",[owner.userId])).rows[0];
   if(!target||target.avatar_storage_key!==key)return notFound();
   if(!admin&&owner.userId!==user.id){
    if(target.organization_id!==user.companyId||!target.verified)return notFound();
    if(v3&&(!m||m.country_code!==target.country_code||m.level!=="country_admin"&&m.state_id!==target.state_id))return notFound();
    if((v3?m?.level==="employee":user.role==="employee")&&!target.show_in_attendee_lists)return notFound();
   }
  }
  const {bytes,type}=await readMedia(key);
  return new NextResponse(Buffer.from(bytes),{headers:{"Content-Type":type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){console.error("Media read failed",e instanceof Error?e.name:"unknown");return notFound();}
}
