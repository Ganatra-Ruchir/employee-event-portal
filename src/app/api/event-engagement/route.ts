import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,getSessionWithMembership,sqlPool,makeToken,hashToken,logAudit} from "@/server/db/server";
import {sameOrigin,hasNullByte} from "@/server/http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const fail=(error:string,status=400)=>reply({error},status);
async function actor(req:NextRequest){
 if(!databaseEnabled()||process.env.PORTAL_V3_ENABLED!=="true")return null;
 const s=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
 if(!s?.user.verified||s.user.mustChangePassword||!s.membership||!s.user.companyId)return null;
 const m=s.membership,level=String(m.level),country=String(m.country_code||""),state=String(m.state_id||"");
 if(m.organization_id!==s.user.companyId||!["employee","country_admin","state_admin"].includes(level)||!country)return null;
 if((level==="country_admin"&&s.user.role!=="company_admin")||(level!=="country_admin"&&s.user.role!=="employee"))return null;
 return {user:s.user,level,country,state,org:s.user.companyId};
}
type Actor=NonNullable<Awaited<ReturnType<typeof actor>>>;
const eventSql="SELECT e.id,e.title,e.status,e.starts_at,e.ends_at,e.organization_id,e.payload->>'stateId' AS state_id,COALESCE(e.payload->>'countryCode',st.country_code,(SELECT m.country_code FROM v3_memberships m WHERE m.user_id=e.created_by AND m.organization_id=e.organization_id AND m.level='country_admin' LIMIT 1)) AS country_code FROM events e LEFT JOIN v3_states st ON st.id=e.payload->>'stateId' AND st.organization_id=e.organization_id WHERE e.id=$1 AND e.organization_id=$2";
type EventRow={id:string;title:string;status:string;starts_at:Date;ends_at:Date;organization_id:string;state_id:string|null;country_code:string|null};
function scoped(a:Actor,e:EventRow){return e.organization_id===a.org&&e.country_code===a.country&&(a.level==="country_admin"||!e.state_id&&a.level==="employee"||e.state_id===a.state);}
const text=(v:unknown)=>typeof v==="string"?v.trim().slice(0,120):"";
const db=()=>sqlPool();
async function eligibleFeedback(a:Actor,e:EventRow){
 if(a.level!=="employee"||e.status!=="published"||new Date(e.ends_at).getTime()>Date.now())return false;
 return !!(await db().query("SELECT 1 FROM registrations r JOIN v3_attendance_marks m ON m.event_id=r.event_id AND m.user_id=r.user_id WHERE r.event_id=$1 AND r.user_id=$2 AND r.status='going' AND m.status='present'",[e.id,a.user.id])).rowCount;
}
export async function GET(req:NextRequest){
 try{const a=await actor(req);if(!a)return fail("Sign in to continue",401);
  const event=(await db().query<EventRow>(eventSql,[text(req.nextUrl.searchParams.get("event")),a.org])).rows[0];if(!event||!scoped(a,event)||event.status!=="published")return fail("Event unavailable",404);
  if(a.level==="employee"){
   const eligible=await eligibleFeedback(a,event),feedback=eligible?(await db().query("SELECT rating,comment FROM v3_event_feedback WHERE event_id=$1 AND user_id=$2",[event.id,a.user.id])).rows[0]||null:null;
   return reply({eligible,feedback});
  }
  const params=[event.id,a.org,a.country,a.level==="state_admin"?a.state:null];
  const memberFilter="m.organization_id=$2 AND m.country_code=$3 AND ($4::text IS NULL OR m.state_id=$4) AND m.level='employee'";
  const feedback=(await db().query("SELECT count(*)::int AS responses,round(avg(f.rating),1)::float AS average FROM v3_event_feedback f JOIN v3_memberships m ON m.user_id=f.user_id JOIN registrations r ON r.event_id=f.event_id AND r.user_id=f.user_id JOIN v3_attendance_marks a ON a.event_id=f.event_id AND a.user_id=f.user_id WHERE f.event_id=$1 AND r.status='going' AND a.status='present' AND "+memberFilter,params)).rows[0];
  const checkins=(await db().query("SELECT c.user_id,c.checked_at FROM v3_event_checkins c JOIN v3_memberships m ON m.user_id=c.user_id JOIN registrations r ON r.event_id=c.event_id AND r.user_id=c.user_id WHERE c.event_id=$1 AND r.status='going' AND "+memberFilter,params)).rows;
  const comments=Number(feedback.responses)>=3?(await db().query("SELECT f.comment FROM v3_event_feedback f JOIN v3_memberships m ON m.user_id=f.user_id JOIN registrations r ON r.event_id=f.event_id AND r.user_id=f.user_id JOIN v3_attendance_marks a ON a.event_id=f.event_id AND a.user_id=f.user_id WHERE f.event_id=$1 AND f.comment<>'' AND r.status='going' AND a.status='present' AND "+memberFilter+" ORDER BY f.updated_at DESC LIMIT 100",params)).rows.map(r=>r.comment):[];
  return reply({responses:feedback.responses,average:Number(feedback.responses)>=3?feedback.average:null,comments,checkins});
 }catch(e){console.error("Event engagement read failed",e instanceof Error?e.message:"Unknown");return fail("Event engagement unavailable",503);}
}
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return fail("Invalid origin",403);
 try{
  const a=await actor(req);if(!a)return fail("Sign in to continue",401);
  const body=await req.text();if(body.length>4096)return fail("Request too large",413);
  let j;try{j=JSON.parse(body);}catch{return fail("Invalid request");}if(!j||typeof j!=="object"||Array.isArray(j)||hasNullByte(j))return fail("Invalid request");
  if(j.action==="checkin"){
   if(a.level!=="employee")return fail("Employee account required",403);
   const token=text(j.token);if(!/^[A-Za-z0-9_-]{43}$/.test(token))return fail("Invalid check-in code");
   const c=await db().connect();
   try{await c.query("BEGIN");
    const tokenRow=(await c.query("SELECT event_id,country_code FROM v3_event_checkin_tokens WHERE token_hash=$1 AND expires_at>now() FOR UPDATE",[hashToken(token)])).rows[0];
    if(!tokenRow||tokenRow.country_code!==a.country)return fail("Check-in code expired or unavailable",409);
    const event=(await c.query<EventRow>(eventSql+" FOR SHARE OF e",[tokenRow.event_id,a.org])).rows[0];
    if(!event||!scoped(a,event)||event.status!=="published"||Date.now()<new Date(event.starts_at).getTime()||Date.now()>new Date(event.ends_at).getTime()+900000)return fail("Check-in is not available",403);
    const reg=(await c.query("SELECT 1 FROM registrations WHERE event_id=$1 AND user_id=$2 AND status='going' FOR UPDATE",[event.id,a.user.id])).rowCount;
    if(!reg)return fail("A confirmed registration is required",403);
    await c.query("INSERT INTO v3_event_checkins(event_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[event.id,a.user.id]);
    await c.query("COMMIT");return reply({success:true,eventTitle:event.title});
   }finally{await c.query("ROLLBACK").catch(()=>{});c.release();}
  }
  const event=(await db().query<EventRow>(eventSql,[text(j.eventId),a.org])).rows[0];
  if(!event||!scoped(a,event)||event.status!=="published")return fail("Event unavailable",404);
  if(j.action==="issue"){
   if(a.level==="employee")return fail("Manager access required",403);
   const now=Date.now(),end=new Date(event.ends_at).getTime()+900000;
   if(now<new Date(event.starts_at).getTime()||now>=end)return fail("Check-in is available only during the event and for 15 minutes after",409);
   const token=makeToken(),expiresAt=new Date(Math.min(now+600000,end)).toISOString();
   const c=await db().connect();
   try{await c.query("BEGIN");
    const current=(await c.query<EventRow>(eventSql+" FOR UPDATE OF e",[event.id,a.org])).rows[0];
    if(!current||!scoped(a,current)||current.status!=="published"||Date.now()<new Date(current.starts_at).getTime()||Date.now()>=new Date(current.ends_at).getTime()+900000)return fail("Check-in window is closed",409);
    await c.query("DELETE FROM v3_event_checkin_tokens WHERE event_id=$1 AND country_code=$2 AND expires_at<=now()",[event.id,a.country]);
    const n=(await c.query("SELECT count(*)::int AS n FROM v3_event_checkin_tokens WHERE event_id=$1 AND country_code=$2",[event.id,a.country])).rows[0].n;
    if(n>=30)return fail("Too many active check-in codes. Use an existing QR or try after expiry.",429);
    await c.query("INSERT INTO v3_event_checkin_tokens(event_id,country_code,token_hash,created_by,expires_at) VALUES($1,$2,$3,$4,$5)",[event.id,a.country,hashToken(token),a.user.id,expiresAt]);
    await logAudit(c,a.user,"event.checkin_code_issued",event.id,a.org);
    await c.query("COMMIT");
   }finally{await c.query("ROLLBACK").catch(()=>{});c.release();}
   return reply({token,expiresAt});
  }
  if(j.action==="feedback"){
   if(!await eligibleFeedback(a,event))return fail("Feedback requires verified attendance at a completed event",403);
   const rating=typeof j.rating==="number"?j.rating:NaN,comment=typeof j.comment==="string"?j.comment.trim():"";
   if(!Number.isInteger(rating)||rating<1||rating>5||comment.length>500)return fail("Choose a rating from 1 to 5 and up to 500 characters");
   await db().query("INSERT INTO v3_event_feedback(event_id,user_id,rating,comment) VALUES($1,$2,$3,$4) ON CONFLICT(event_id,user_id) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,updated_at=now()",[event.id,a.user.id,rating,comment]);return reply({success:true});
  }
  return fail("Unsupported action");
 }catch(e){console.error("Event engagement write failed",e instanceof Error?e.message:"Unknown");return fail("Event engagement unavailable",503);}
}
