import "server-only";
import {Pool} from "pg";
import {randomBytes,scrypt as scryptCallback,timingSafeEqual,createHash} from "node:crypto";
import {promisify} from "node:util";
import type {PortalData,Person,PortalEvent,Company,Registration,Invitation} from "@/lib/portal-model";
import {hydrateEventImages,avatarSignedUrl} from "@/server/media/storage";

const scrypt=promisify(scryptCallback);
let pool:Pool|undefined;
export function databaseEnabled(){return process.env.PORTAL_BACKEND_MODE==="database" && Boolean(process.env.DATABASE_URL);}
export function sqlPool(){
 if(!databaseEnabled())throw new Error("Database mode is not configured");
 if(!pool){
  const url=new URL(process.env.DATABASE_URL!);
  const localTest=process.env.CI==="true"&&process.env.CI_TEST_DATABASE_URL===process.env.DATABASE_URL&&["localhost","127.0.0.1","::1"].includes(url.hostname)&&url.pathname==="/portal_test";
  if(!localTest)url.searchParams.set("sslmode","verify-full");
  pool=new Pool({connectionString:localTest?process.env.DATABASE_URL:url.toString(),max:6,idleTimeoutMillis:10000,connectionTimeoutMillis:8000,ssl:localTest?false:{rejectUnauthorized:true}});
  // Neon closes idle connections. Without a listener that would crash the whole process.
  pool.on("error",e=>console.error("Idle database connection closed",e.message));
 }
 return pool;
}
export const makeToken=()=>randomBytes(32).toString("base64url");
export const hashToken=(s:string)=>createHash("sha256").update(s).digest("hex");
export async function passwordHash(password:string){
 const salt=randomBytes(16).toString("hex");
 const dk=await scrypt(password,salt,64) as Buffer;
 return "scrypt:"+salt+":"+dk.toString("hex");
}
export async function passwordValid(password:string,stored:string){
 if(!stored.startsWith("scrypt:"))return false;
 const [,salt,hex]=stored.split(":");
 if(!salt||!hex||!/^[0-9a-f]{128}$/i.test(hex))return false;
 const candidate=await scrypt(password,salt,64) as Buffer;
 return timingSafeEqual(candidate,Buffer.from(hex,"hex"));
}
export function toPerson(u:Record<string,unknown>):Person{
 return {id:String(u.id),fullName:String(u.full_name),email:String(u.email),department:String(u.department||""),
 role:u.role as Person["role"],companyId:u.organization_id===null?null:String(u.organization_id),status:u.status as Person["status"],
 verified:Boolean(u.verified),pendingManager:Boolean(u.requested_invitation_id),requestExpiresAt:u.approval_expires_at?new Date(String(u.approval_expires_at)).toISOString():undefined,pendingCountry:typeof u.pending_country==="string"?u.pending_country:undefined,password:"",mustChangePassword:Boolean(u.must_change_password),showInAttendeeLists:Boolean(u.show_in_attendee_lists),jobTitle:String(u.job_title||""),phone:String(u.phone||"")};
}
let decoyHash:Promise<string>|undefined;
/** Spends the same time as a real check, so response time doesn't reveal which emails have accounts. */
export async function passwordDecoy(password:string){
 decoyHash??=passwordHash(randomBytes(16).toString("hex"));
 await passwordValid(password,await decoyHash);
 return false;
}
export async function getSession(token?:string){
 if(!token)return null;
 // One query instead of two: this runs on every API request, so each database round trip counts.
 const r=await sqlPool().query(
  "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN organizations o ON o.id=u.organization_id "+
  "WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' AND u.verified=true AND (u.organization_id IS NULL OR o.status='active')",
  [hashToken(token)]);
 return r.rowCount?toPerson(r.rows[0]):null;
}
/**
 * V3 requests need both an authenticated user and their hierarchy membership.
 * A single joined query avoids a second database round trip on every V3 page.
 * Membership is nullable for the root administrator.
 */
export async function getSessionWithMembership(token?:string):Promise<{user:Person;membership:Record<string,unknown>|null}|null>{
 if(!token)return null;
 const r=await sqlPool().query(
  "SELECT u.*,row_to_json(m) AS membership FROM sessions s JOIN users u ON u.id=s.user_id "+
  "LEFT JOIN organizations o ON o.id=u.organization_id "+
  "LEFT JOIN v3_memberships m ON m.user_id=u.id AND m.organization_id=u.organization_id "+
  "WHERE s.token_hash=$1 AND s.expires_at>now() AND u.status='active' AND u.verified=true AND (u.organization_id IS NULL OR o.status='active') LIMIT 1",
  [hashToken(token)]
 );
 if(!r.rowCount)return null;
 return {user:toPerson(r.rows[0]),membership:r.rows[0].membership||null};
}
export async function snapshot(current:Person):Promise<PortalData>{
 const p=sqlPool(),admin=current.role==="platform_admin";
 const v3=process.env.PORTAL_V3_ENABLED==="true";
 const stateAdmin=v3&&current.role==="employee"&&!!(await p.query("SELECT 1 FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND level='state_admin'",[current.id,current.companyId])).rowCount;
 const ordinaryEmployee=current.role==="employee"&&!stateAdmin;
 const args=[current.companyId,current.role==="company_admin",current.id,v3];
 const eventScope="($4::bool=false OR ((e.payload->>'countryCode' IS NULL OR EXISTS (SELECT 1 FROM v3_memberships m WHERE m.user_id=$3 AND m.organization_id=e.organization_id AND m.country_code=e.payload->>'countryCode')) AND "+
  "(e.payload->>'stateId' IS NULL OR EXISTS (SELECT 1 FROM v3_memberships m LEFT JOIN v3_states st ON st.id=e.payload->>'stateId' AND st.organization_id=e.organization_id WHERE m.user_id=$3 AND m.organization_id=e.organization_id AND (m.state_id=e.payload->>'stateId' OR ($2::bool=true AND m.country_code=st.country_code)) ))))";
 const staffScope="($4::bool=false OR u.id=$3 OR ($2::bool=true AND EXISTS (SELECT 1 FROM v3_memberships self JOIN v3_memberships target ON target.organization_id=self.organization_id AND target.country_code=self.country_code WHERE self.user_id=$3 AND target.user_id=u.id)) OR ($2::bool=false AND (u.id=$3 OR EXISTS (SELECT 1 FROM v3_memberships self JOIN v3_memberships target ON target.organization_id=self.organization_id AND target.state_id=self.state_id AND target.state_id IS NOT NULL WHERE self.user_id=$3 AND target.user_id=u.id))))";
 // People who signed up must still be able to see that an event was cancelled, and why.
 const joinedCancelled="(e.status='cancelled' AND EXISTS (SELECT 1 FROM registrations mine WHERE mine.event_id=e.id AND mine.user_id=$3 AND mine.status IN ('going','waitlisted')))";
 const [companies,users,events,registrations,invitations,domains]=await Promise.all([
  p.query(admin?"SELECT * FROM organizations ORDER BY name":"SELECT * FROM organizations WHERE id=$1 ORDER BY name",admin?[]:[current.companyId]),
  p.query(admin?"SELECT u.id,u.full_name,u.email,u.department,u.role,u.organization_id,u.status,u.verified,u.must_change_password,u.show_in_attendee_lists,u.job_title,u.phone,u.avatar_storage_key,u.requested_invitation_id,u.approval_expires_at,(SELECT i.country_code FROM invitations i WHERE i.id=u.requested_invitation_id) AS pending_country FROM users u ORDER BY u.verified,u.full_name":"SELECT u.id,u.full_name,u.email,u.department,u.role,u.organization_id,u.status,u.verified,u.must_change_password,u.show_in_attendee_lists,u.job_title,u.phone,u.avatar_storage_key FROM users u WHERE u.organization_id=$1 AND "+staffScope+" ORDER BY u.full_name",admin?[]:args),
  p.query(admin?"SELECT payload,updated_at::text AS version FROM events ORDER BY starts_at":"SELECT e.payload,e.updated_at::text AS version,CASE WHEN $2::bool AND $4::bool AND e.payload->>'countryCode' IS NULL AND e.payload->>'stateId' IS NULL THEN (SELECT owner.country_code FROM v3_memberships owner JOIN v3_memberships self ON self.organization_id=owner.organization_id AND self.country_code=owner.country_code WHERE owner.user_id=e.created_by AND owner.organization_id=e.organization_id AND owner.level='country_admin' AND self.user_id=$3 AND self.level='country_admin' LIMIT 1) ELSE NULL END AS legacy_country FROM events e WHERE e.organization_id=$1 AND "+eventScope+" AND (e.status='published' OR "+joinedCancelled+" OR $2::bool=true OR EXISTS (SELECT 1 FROM v3_memberships m WHERE m.user_id=$3 AND m.organization_id=e.organization_id AND m.level='state_admin' AND m.state_id=e.payload->>'stateId')) AND ($4::bool=false OR e.status='published' OR "+joinedCancelled+" OR e.payload->>'countryCode' IS NOT NULL OR e.payload->>'stateId' IS NOT NULL OR e.created_by=$3 OR ($2::bool AND EXISTS (SELECT 1 FROM v3_memberships owner JOIN v3_memberships self ON self.organization_id=owner.organization_id AND self.country_code=owner.country_code WHERE owner.user_id=e.created_by AND owner.organization_id=e.organization_id AND owner.level='country_admin' AND self.user_id=$3 AND self.level='country_admin'))) ORDER BY e.starts_at",admin?[]:args),
  p.query(admin?"SELECT r.* FROM registrations r":"SELECT r.* FROM registrations r JOIN events e ON e.id=r.event_id WHERE e.organization_id=$1 AND "+eventScope,admin?[]:args),
  admin?p.query("SELECT id,email,organization_id,accepted FROM invitations"):Promise.resolve({rows:[]}),
  p.query(admin?"SELECT * FROM organization_domains":"SELECT * FROM organization_domains WHERE organization_id=$1",admin?[]:[current.companyId])
 ]);
 const domainMap=new Map<string,string[]>();
 for(const d of domains.rows){domainMap.set(d.organization_id,[...(domainMap.get(d.organization_id)||[]),d.domain]);}
 const mappedCompanies:Company[]=companies.rows.map(c=>({id:c.id,name:c.name,status:c.status,createdAt:new Date(c.created_at).toISOString(),domains:domainMap.get(c.id)||[]}));
 const mappedUsers:Person[]=await Promise.all(users.rows.map(async u=>({...toPerson(u),avatarUrl:await avatarSignedUrl(u.avatar_storage_key)})));
 // Do not disclose all employees' private contact information to ordinary employees.
 const visibleUsers=ordinaryEmployee?mappedUsers.filter(u=>u.id===current.id||u.showInAttendeeLists!==false).map(u=>u.id===current.id?u:{...u,email:"",phone:"",mustChangePassword:false,requestExpiresAt:undefined}):mappedUsers;
 const privateUsers=new Set(mappedUsers.filter(u=>u.showInAttendeeLists===false).map(u=>u.id));
 // A colleague's withdrawn registration is not other employees' business.
 const mappedRegs:Registration[]=registrations.rows.filter(r=>!ordinaryEmployee||r.user_id===current.id||r.status!=="cancelled").map(r=>({
  id:r.id,eventId:r.event_id,
  userId:ordinaryEmployee&&r.user_id!==current.id&&(privateUsers.has(r.user_id)||!mappedUsers.some(u=>u.id===r.user_id))?"private:"+r.id:r.user_id,
  status:r.status,createdAt:new Date(r.created_at).toISOString(),
  waitlistedAt:r.waitlisted_at?new Date(r.waitlisted_at).toISOString():null,
  promotedAt:r.promoted_at?new Date(r.promoted_at).toISOString():null
 }));
 const mappedInvites:Invitation[]=current.role==="platform_admin"?invitations.rows.map(i=>({id:i.id,email:i.email,companyId:i.organization_id,role:"company_admin",code:"",accepted:i.accepted})):[];
 // Employees see an invited speaker only once that speaker has accepted. Managers see the full line-up.
 const unconfirmed=new Set(ordinaryEmployee&&events.rows.some(e=>e.payload?.speakers?.length)?(await p.query("SELECT i.event_id,i.speaker_id FROM speaker_invitations i JOIN events e ON e.id=i.event_id WHERE e.organization_id=$1 AND i.response<>'accepted'",[current.companyId])).rows.map(r=>r.event_id+" "+r.speaker_id):[]);
 const joined=new Set(registrations.rows.filter(r=>r.user_id===current.id&&r.status==="going").map(r=>r.event_id));
 return {companies:mappedCompanies,users:visibleUsers,events:await Promise.all(events.rows.map(e=>{const event=(e.legacy_country?{...e.payload,countryCode:e.legacy_country}:{...e.payload}) as PortalEvent;event.updatedAt=e.version;if(unconfirmed.size&&event.speakers)event.speakers=event.speakers.filter(s=>!unconfirmed.has(event.id+" "+s.id));return hydrateEventImages(ordinaryEmployee&&!joined.has(event.id)?{...event,onlineLink:""}:event);})),registrations:mappedRegs,invitations:mappedInvites};
}
export async function logAudit(client:{query:(sql:string,args?:unknown[])=>Promise<unknown>},current:Person,action:string,subject?:string,org?:string|null){
 await client.query("INSERT INTO audit_logs(actor_user_id,organization_id,action,subject_id) VALUES($1,$2,$3,$4)",[current.id,org??current.companyId,action,subject||null]);
}
