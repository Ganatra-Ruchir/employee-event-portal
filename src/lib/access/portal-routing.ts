import type {PortalNavView} from "@/lib/access/v3-navigation";
const paths:Record<PortalNavView,string>={home:"/overview",achievements:"/achievements",events:"/events",calendar:"/calendar",tracking:"/tracking",attendance:"/attendance",people:"/people",companies:"/companies",invitations:"/invitations",hierarchy:"/hierarchy",profile:"/profile"};
export function portalPath(view:PortalNavView){return paths[view];}
export function eventPath(id:string){return "/events?event="+encodeURIComponent(id);}
export type CompanySection="accounts"|"details"|"other";
export function companyPath(id:string,section:"accounts"|"details"="accounts"){return "/companies?company="+encodeURIComponent(id)+(section==="details"?"&tab=details":"");}
export const otherAccountsPath="/companies?accounts=other";
type Location={view:PortalNavView|"event";path:string;eventId:string|null;companyId?:string;companySection?:CompanySection};
export function resolvePortalLocation(pathname:string,search:string,allowed:readonly PortalNavView[],mayOpen:(id:string)=>boolean,mayOpenCompany:(id:string)=>boolean=()=>false):Location{
 const params=new URLSearchParams(search),event=params.get("event");
 if(pathname==="/registrations")return {view:"home" as const,path:paths.home,eventId:null};
 if(pathname==="/events"&&event&&allowed.includes("events")&&mayOpen(event))return {view:"event" as const,path:eventPath(event),eventId:event};
 if((pathname==="/companies"||pathname==="/accounts")&&allowed.includes("companies")){
  const id=params.get("company");
  if(id&&mayOpenCompany(id)){const section=params.get("tab")==="details"?"details":"accounts";return {view:"companies",path:companyPath(id,section),eventId:null,companyId:id,companySection:section};}
  if(!id&&params.get("accounts")==="other")return {view:"companies",path:otherAccountsPath,eventId:null,companySection:"other"};
  return {view:"companies",path:paths.companies,eventId:null};
 }
 const view=(Object.keys(paths) as PortalNavView[]).find(v=>paths[v]===pathname&&(allowed.includes(v)||v==="profile"))||"home";
 return {view,path:paths[view],eventId:null};
}
export function needsPortalLogin(pathname:string,search:string){return pathname!=="/"||new URLSearchParams(search).get("auth")==="login";}
