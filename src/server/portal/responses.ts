/** Shared JSON replies and input helpers for the portal API. */
import {NextResponse} from "next/server";

export const SESSION_COOKIE="elixir_session";
export function error(message:string,status=400){return NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}});}
export function ok(data:Record<string,unknown>={}){return NextResponse.json(data,{headers:{"Cache-Control":"no-store"}});}
export function text(v:unknown,max=200){return typeof v==="string"?v.trim().slice(0,max).replace(/[\uD800-\uDBFF]$/,""):"";}
export function denied(){return error("Not authorized for this operation",403);}
