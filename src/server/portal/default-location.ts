import "server-only";
import {randomUUID} from "node:crypto";
type Client={query:(sql:string,args?:unknown[])=>Promise<{rows:Record<string,unknown>[]}>};
type Found={value:string}|{error:string};
/**
 * Every account needs a location, but whoever adds people shouldn't have to set one up first.
 * With a single choice it is used automatically, with none a default is created, and with several the caller must pick.
 * Callers must already hold a lock on the organization row, so two requests can't both create the default.
 */
export async function resolveCountry(client:Client,organizationId:string,requested:string):Promise<Found>{
 const {rows}=await client.query("SELECT code FROM v3_countries WHERE organization_id=$1 ORDER BY code",[organizationId]);
 if(requested)return rows.some(r=>r.code===requested)?{value:requested}:{error:"Choose a country that belongs to this company"};
 if(rows.length>1)return {error:"This company works in several countries. Choose one."};
 if(rows.length===1)return {value:String(rows[0].code)};
 await client.query("INSERT INTO v3_countries(organization_id,code,name) VALUES($1,'IN','India')",[organizationId]);
 return {value:"IN"};
}
export async function resolveState(client:Client,organizationId:string,country:string,requested:string|null):Promise<Found>{
 const {rows}=await client.query("SELECT id FROM v3_states WHERE organization_id=$1 AND country_code=$2 ORDER BY name",[organizationId,country]);
 if(requested)return rows.some(r=>r.id===requested)?{value:requested}:{error:"Choose a state that belongs to this company"};
 if(rows.length>1)return {error:"This company has several states. Choose one."};
 if(rows.length===1)return {value:String(rows[0].id)};
 const id=randomUUID();
 await client.query("INSERT INTO v3_states(id,organization_id,country_code,name) VALUES($1,$2,$3,'Main office')",[id,organizationId,country]);
 return {value:id};
}
/** An administrator may type the first password; otherwise one is generated. It must be replaced at first sign-in. */
export function firstPassword(input:unknown,generate:()=>string):Found{
 if(input===undefined||input===null||input==="")return {value:generate()};
 return typeof input==="string"&&input.length>=8&&input.length<=128&&input.trim()===input?{value:input}:{error:"The temporary password needs at least 8 characters, with no spaces at the start or end"};
}
