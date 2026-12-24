import {sqlPool, snapshot} from "@/server/db/server";
import type {Person} from "@/lib/portal-model";
import {ok} from "@/server/portal/responses";

export async function getSnapshot(user:Person,knownMembership?:Record<string,unknown>|null){
 let accessLevel:"root"|"country_admin"|"state_admin"|"employee"=user.role==="platform_admin"?"root":user.role==="company_admin"?"country_admin":"employee";
 let accessStateId:string|null=null;
 let accessCountryCode:string|null=null;
 if(process.env.PORTAL_V3_ENABLED==="true"&&user.role!=="platform_admin"){
  const membership=knownMembership!==undefined?knownMembership:(await sqlPool().query("SELECT level,state_id,country_code FROM v3_memberships WHERE user_id=$1 AND organization_id=$2 LIMIT 1",[user.id,user.companyId])).rows[0]||null;
  const assigned=membership?.level;
  accessLevel=(assigned==="country_admin"&&user.role==="company_admin")?"country_admin":
    (assigned==="state_admin"&&user.role==="employee")?"state_admin":"employee";
  accessStateId=accessLevel==="state_admin"?String(membership?.state_id||"")||null:null;
  accessCountryCode=accessLevel==="state_admin"||accessLevel==="country_admin"?String(membership?.country_code||"")||null:null;
 }
 if(user.mustChangePassword){
  return ok({enabled:true,currentId:user.id,accessLevel,accessStateId,accessCountryCode,data:{companies:[],users:[user],events:[],registrations:[],invitations:[]}});
 }
 return ok({enabled:true,currentId:user.id,accessLevel,accessStateId,accessCountryCode,data:await snapshot(user)});
}
