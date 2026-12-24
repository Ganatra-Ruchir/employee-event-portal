import {NextResponse} from "next/server";
import {databaseEnabled} from "@/server/db/server";
import {checkMediaStorage} from "@/server/media/storage";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(){
 const ready=databaseEnabled()&&await checkMediaStorage();
 return NextResponse.json({storage:"neon-private",ready},{status:ready?200:503,headers:{"Cache-Control":"no-store"}});
}
