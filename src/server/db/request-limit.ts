import "server-only";
import type {NextRequest} from "next/server";
import {isIP} from "node:net";
import {sqlPool,hashToken} from "@/server/db/server";
export function requestSource(req:NextRequest){
 // Vercel sets this header at its edge. Do not trust arbitrary client-supplied X-Forwarded-For.
 const forwarded=process.env.VERCEL==="1"?(req.headers.get("x-vercel-forwarded-for")||"").split(",")[0].trim():"";
 return isIP(forwarded)?forwarded:"unknown";
}
export async function takeRequestBudget(bucket:string,limit:number,seconds:number){
 const db=sqlPool(),key=hashToken(bucket);
 const r=await db.query("INSERT INTO evs_request_limits(bucket,attempts,expires_at) VALUES($1,1,now()+$3::int*interval '1 second') ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN evs_request_limits.expires_at<=now() THEN 1 ELSE evs_request_limits.attempts+1 END,expires_at=CASE WHEN evs_request_limits.expires_at<=now() THEN excluded.expires_at ELSE evs_request_limits.expires_at END WHERE evs_request_limits.expires_at<=now() OR evs_request_limits.attempts<$2 RETURNING attempts",[key,limit,seconds]);
 // Bounded cleanup; only expired buckets, never active limits.
 await db.query("DELETE FROM evs_request_limits WHERE bucket IN (SELECT bucket FROM evs_request_limits WHERE expires_at<now()-interval '1 day' ORDER BY expires_at LIMIT 25)");
 return !!r.rowCount;
}
export async function clearRequestBudget(bucket:string){await sqlPool().query("DELETE FROM evs_request_limits WHERE bucket=$1",[hashToken(bucket)]);}
