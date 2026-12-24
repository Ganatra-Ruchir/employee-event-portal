import {NextRequest} from "next/server";
import {databaseEnabled,getSessionWithMembership,sqlPool} from "@/server/db/server";
export async function certificateManager(req:NextRequest,id:string){
 if(process.env.PORTAL_V3_ENABLED!=="true"||!databaseEnabled()||!id||id.length>200)return null;
 const s=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
 if(!s||!s.user.verified||s.user.mustChangePassword||s.user.status!=="active")return null;
 const m=s.membership,u=s.user;
 const country=m?.level==="country_admin"&&u.role==="company_admin",state=m?.level==="state_admin"&&u.role==="employee";
 if(!m||(!country&&!state)||m.organization_id!==u.companyId)return null;
 const db=sqlPool(),r=await db.query("SELECT id,organization_id,status,payload FROM events WHERE id=$1 AND organization_id=$2",[id,u.companyId]);
 const e=r.rows[0];
 // Do not infer scope from the client or assign legacy events to a country.
 if(!e||e.status==="cancelled"||!m.country_code||e.payload?.countryCode!==m.country_code||(state&&(!m.state_id||e.payload?.stateId!==m.state_id)))return null;
 return {db,user:u,event:e};
}
