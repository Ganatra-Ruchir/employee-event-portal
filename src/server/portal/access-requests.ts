import "server-only";
import type {PoolClient} from "pg";
import {validDisplayName} from "@/lib/people/location-validation";
const MAX_PENDING=500;
/** Records a request from someone Google has identified. A rejected person stays rejected until the admin adds them. */
export async function requestAccess(db:Pick<PoolClient,"query">,who:{email:string;sub:string;name:string}):Promise<"requested"|"rejected"|"too_many">{
 const old=(await db.query("SELECT status FROM access_requests WHERE email=$1 FOR UPDATE",[who.email])).rows[0];
 if(old?.status==="rejected")return "rejected";
 if(!old&&(await db.query("SELECT count(*)::int AS n FROM access_requests WHERE status='pending'")).rows[0].n>=MAX_PENDING)return "too_many";
 const name=validDisplayName(who.name)?who.name.trim():who.email.split("@")[0];
 // Asking again keeps the original date. Someone whose account was since deleted has to be approved again.
 await db.query("INSERT INTO access_requests(email,full_name,google_sub) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name,google_sub=EXCLUDED.google_sub,requested_at=CASE WHEN access_requests.status='pending' THEN access_requests.requested_at ELSE now() END,status='pending',reviewed_by=NULL,reviewed_at=NULL",[who.email,name,who.sub]);
 return "requested";
}
