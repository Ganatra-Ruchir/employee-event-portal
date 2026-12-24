/** Who may manage which organization, country or state. */
import {sqlPool} from "@/server/db/server";
import type {Person} from "@/lib/portal-model";

export function requireAdmin(user:Person){return user.role==="platform_admin";}
export function requireCompanyAdmin(user:Person,companyId:string){return user.role==="company_admin"&&user.companyId===companyId;}
export function requireOrg(user:Person,companyId:string){return requireAdmin(user)||user.companyId===companyId;}
export function jsonPayload(value:unknown){
 const raw=JSON.stringify(value);
 if(!raw||raw.length>3_500_000)throw new Error("Event payload is too large");
 return raw;
}
/** State Admin event changes are restricted to an authenticated state membership. */
export async function eventEditorState(user:Person,companyId:string):Promise<string|null>{
 if(process.env.PORTAL_V3_ENABLED!=="true"||user.role!=="employee"||user.companyId!==companyId||!user.verified)return null;
 const r=await sqlPool().query(
  "SELECT m.state_id FROM v3_memberships m JOIN v3_states s ON s.id=m.state_id AND s.organization_id=m.organization_id AND s.country_code=m.country_code WHERE m.user_id=$1 AND m.organization_id=$2 AND m.level='state_admin'",
  [user.id,companyId]);
 return r.rows[0]?.state_id||null;
}
export async function eventEditorCountry(user:Person,companyId:string):Promise<string|null>{
 if(process.env.PORTAL_V3_ENABLED!=="true"||user.companyId!==companyId||!user.verified)return null;
 const level=user.role==="company_admin"?"country_admin":user.role==="employee"?"state_admin":null;
 if(!level)return null;
 const q=await sqlPool().query("SELECT country_code FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND level=$3",[user.id,companyId,level]);
 return q.rows[0]?.country_code||null;
}
