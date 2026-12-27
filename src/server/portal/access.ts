/** Who may manage which organization, country or state. */
import {sqlPool} from "@/server/db/server";
import type {PoolClient} from "pg";
import type {Person} from "@/lib/portal-model";

export function requireAdmin(user:Person){return user.role==="platform_admin";}
export function requireCompanyAdmin(user:Person,companyId:string){return user.role==="company_admin"&&user.companyId===companyId;}
export function requireOrg(user:Person,companyId:string){return requireAdmin(user)||user.companyId===companyId;}
export function jsonPayload(value:unknown){
 // Half an emoji (from cutting text at a length limit) is valid in JavaScript but refused by PostgreSQL.
 const raw=JSON.stringify(value,(_,v)=>typeof v==="string"?v.toWellFormed():v);
 if(!raw||raw.length>3_500_000)throw new Error("Event payload is too large");
 return raw;
}
type Db=Pick<PoolClient,"query">;
/**
 * Inside a transaction, pass its client as `db`: asking the pool for a second connection while holding one can stall every request.
 * State Admin event changes are restricted to an authenticated state membership. */
export async function eventEditorState(user:Person,companyId:string,db:Db=sqlPool()):Promise<string|null>{
 if(process.env.PORTAL_V3_ENABLED!=="true"||user.role!=="employee"||user.companyId!==companyId||!user.verified)return null;
 const r=await db.query(
  "SELECT m.state_id FROM v3_memberships m JOIN v3_states s ON s.id=m.state_id AND s.organization_id=m.organization_id AND s.country_code=m.country_code WHERE m.user_id=$1 AND m.organization_id=$2 AND m.level='state_admin'",
  [user.id,companyId]);
 return r.rows[0]?.state_id||null;
}
export async function eventEditorCountry(user:Person,companyId:string,db:Db=sqlPool()):Promise<string|null>{
 if(process.env.PORTAL_V3_ENABLED!=="true"||user.companyId!==companyId||!user.verified)return null;
 const level=user.role==="company_admin"?"country_admin":user.role==="employee"?"state_admin":null;
 if(!level)return null;
 const q=await db.query("SELECT country_code FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND level=$3",[user.id,companyId,level]);
 return q.rows[0]?.country_code||null;
}
/** Older events have no country. They belong to the country of the manager who created them, so any manager there may run them. */
export async function managesLegacyEvent(user:Person,companyId:string,createdBy:string,country:string,db:Db=sqlPool()):Promise<boolean>{
 if(createdBy===user.id)return true;
 return Boolean((await db.query("SELECT 1 FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 AND country_code=$3 AND level='country_admin'",[createdBy,companyId,country])).rowCount);
}
