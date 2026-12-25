import {timingSafeEqual,createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled} from "@/server/db/server";
import {runEmailWorker} from "@/server/workers/email-worker";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const digest=(s:string)=>createHash("sha256").update(s).digest();
/** Called on a schedule. Vercel sends CRON_SECRET as a bearer token. */
export async function GET(req:NextRequest){
 const secret=process.env.CRON_SECRET||"";
 if(secret.length<16||!timingSafeEqual(digest(req.headers.get("authorization")||""),digest("Bearer "+secret)))return NextResponse.json({error:"Unauthorized"},{status:401});
 if(!databaseEnabled())return NextResponse.json({error:"Database unavailable"},{status:503});
 try{return NextResponse.json(await runEmailWorker({max:40,budgetMs:35_000}),{headers:{"Cache-Control":"no-store"}});}
 catch(e){console.error("Scheduled email worker error",e);return NextResponse.json({error:"Worker failed"},{status:500});}
}
