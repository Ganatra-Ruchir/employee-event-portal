import type {PortalNavView} from "./v3-navigation";
const paths:Record<PortalNavView,string>={home:"/overview",achievements:"/achievements",events:"/events",users:"/accounts",attendance:"/attendance",people:"/people",companies:"/companies",invitations:"/invitations",hierarchy:"/hierarchy",profile:"/profile",impact:"/impact",certificates:"/certificates"};
export function portalPath(view:PortalNavView){return paths[view];}
export function eventPath(id:string){return "/events?event="+encodeURIComponent(id);}
export function resolvePortalLocation(pathname:string,search:string,allowed:readonly PortalNavView[],mayOpen:(id:string)=>boolean){
 const params=new URLSearchParams(search),event=params.get("event");
 if(pathname==="/registrations")return {view:"home" as const,path:paths.home,eventId:null};
 if(pathname==="/attendance"&&event&&allowed.includes("attendance")&&mayOpen(event))return {view:"attendance" as const,path:paths.attendance+"?event="+encodeURIComponent(event),eventId:event};
 if(pathname==="/events"&&event&&allowed.includes("events")&&mayOpen(event))return {view:"event" as const,path:eventPath(event),eventId:event};
 const view=(Object.keys(paths) as PortalNavView[]).find(v=>paths[v]===pathname&&(allowed.includes(v)||v==="profile"))||"home";
 return {view,path:paths[view],eventId:null};
}
export function needsPortalLogin(pathname:string,search:string){return pathname!=="/"||new URLSearchParams(search).get("auth")==="login";}
