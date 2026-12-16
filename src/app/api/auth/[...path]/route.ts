import {NextResponse} from "next/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function disabled(){return NextResponse.json({error:"Email authentication is disabled. Use the portal signup and administrator approval process."},{status:410,headers:{"Cache-Control":"no-store"}});}
export const GET=disabled;
export const POST=disabled;
export const PUT=disabled;
export const PATCH=disabled;
export const DELETE=disabled;
