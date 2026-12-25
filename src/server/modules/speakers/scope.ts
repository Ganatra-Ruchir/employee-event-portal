import "server-only";
import type {NextRequest} from "next/server";
import {databaseEnabled,getSessionWithMembership} from "@/server/db/server";
import type {Person} from "@/lib/portal-model";
/** Which events' invitations a manager may see and act on. Mirrors who may edit those events. */
export type TrackingScope={user:Person;root:boolean;args:[boolean,string|null,string|null,string|null]};
export const SCOPE_SQL="($1::boolean OR (e.organization_id=$2 AND (e.payload->>'countryCode'=$3 OR (e.payload->>'countryCode' IS NULL AND EXISTS (SELECT 1 FROM v3_memberships owner WHERE owner.user_id=e.created_by AND owner.organization_id=e.organization_id AND owner.country_code=$3))) AND ($4::text IS NULL OR e.payload->>'stateId'=$4)))";
export async function trackingScope(req:NextRequest):Promise<TrackingScope|{error:string;status:number}>{
 if(!databaseEnabled())return {error:"Tracking needs the portal database",status:503};
 const session=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
 if(!session)return {error:"Sign in required",status:401};
 const {user,membership:m}=session;
 if(user.mustChangePassword)return {error:"Change your temporary password first",status:403};
 if(user.role==="platform_admin")return {user,root:true,args:[true,null,null,null]};
 if(!m||m.organization_id!==user.companyId||!m.country_code)return {error:"Not authorized",status:403};
 if(user.role==="company_admin"&&m.level==="country_admin")return {user,root:false,args:[false,user.companyId,String(m.country_code),null]};
 if(user.role==="employee"&&m.level==="state_admin"&&m.state_id)return {user,root:false,args:[false,user.companyId,String(m.country_code),String(m.state_id)]};
 return {error:"Not authorized",status:403};
}
