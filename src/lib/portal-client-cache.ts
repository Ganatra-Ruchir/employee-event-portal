/** Coalesce only concurrent GETs. Never persist authenticated snapshots. */
import type {PortalData} from "@/lib/portal-model";
type Snapshot={enabled?:boolean;error?:string;currentId?:string|null;data?:PortalData|null;accessLevel?:"root"|"country_admin"|"state_admin"|"employee";accessStateId?:string|null;accessCountryCode?:string|null};
type Result={ok:boolean;payload:Snapshot};
let pending:Promise<Result>|null=null;
export function invalidatePortalSnapshot(){pending=null;}
export function fetchPortalSnapshot():Promise<Result>{
 if(pending)return pending;
 const request=fetch("/api/portal",{cache:"no-store",signal:AbortSignal.timeout(20000)}).then(async r=>({ok:r.ok,payload:await r.json() as Snapshot})).finally(()=>{if(pending===request)pending=null;});
 pending=request;
 return request;
}
