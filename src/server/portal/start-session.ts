import "server-only";
import type {NextResponse} from "next/server";
import type {PoolClient} from "pg";
import {hashToken,makeToken} from "@/server/db/server";
import {SESSION_COOKIE} from "@/server/portal/responses";
/** The same seven-day session, however the person proved who they are. */
export async function startSession(db:Pick<PoolClient,"query">,userId:string,res:NextResponse){
 const token=makeToken();
 await db.query("WITH reset AS (UPDATE users SET failed_attempts=0,locked_until=null WHERE id=$2) INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hashToken(token),userId]);
 res.cookies.set(SESSION_COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:604800});
}
