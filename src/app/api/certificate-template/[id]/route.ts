import {NextRequest,NextResponse} from "next/server";
import {certificateManager} from "@/server/certificates/auth";
import {prepareBackground,renderCertificate} from "@/server/certificates/engine";
import {validateNameField} from "@/lib/certificates/certificate-config";
import {sameOrigin} from "@/server/http";
import {logAudit} from "@/server/db/server";
import {certificateEligibilitySql} from "@/server/db/certificate-eligibility";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
type Context={params:Promise<{id:string}>};
export async function GET(req:NextRequest,{params}:Context){
 try{const {id}=await params,c=await certificateManager(req,id);if(!c)return reply({error:"Event certificate management is unavailable for your scope."},403);
 const r=await c.db.query("SELECT config,created_at FROM evs_certificate_templates WHERE event_id=$1 AND organization_id=$2",[id,c.user.companyId]);
 const count=await c.db.query(`SELECT count(*)::int AS eligible FROM v3_contributions c JOIN events e ON e.id=c.event_id WHERE e.id=$1 AND e.organization_id=$2 AND ${certificateEligibilitySql}`,[id,c.user.companyId]);
 return reply({active:!!r.rows[0],createdAt:r.rows[0]?.created_at??null,eligible:count.rows[0]?.eligible??0});
 }catch{return reply({error:"Certificate settings could not be loaded."},503);}
}
export async function POST(req:NextRequest,{params}:Context){
 if(!sameOrigin(req))return reply({error:"Invalid request origin."},403);
 const {id}=await params;
 try{
  const c=await certificateManager(req,id);if(!c)return reply({error:"Event certificate management is unavailable for your scope."},403);
  const length=Number(req.headers.get("content-length")||0);if(length>3100000)return reply({error:"Template is too large."},413);
  const form=await req.formData(),file=form.get("template"),action=form.get("action");
  if(!(file instanceof File)||file.size>2800000||!["preview","activate"].includes(String(action)))return reply({error:"Select a PNG, JPG or single-page PDF up to 2.8 MB."},400);
  const field=validateNameField(JSON.parse(String(form.get("field")||"{}")));
  const background=await prepareBackground(new Uint8Array(await file.arrayBuffer()));
  // Always validate a sample before saving. No employee records are needed for previews.
  const sample=await renderCertificate(background,field,"Priya Rajeshbhai Shah");
  if(action==="preview")return new Response(Buffer.from(sample),{headers:{"Content-Type":"application/pdf","Cache-Control":"no-store","Content-Disposition":"inline; filename=certificate-preview.pdf"}});
  const client=await c.db.connect();
  try{
   await client.query("BEGIN");
   const saved=await client.query("INSERT INTO evs_certificate_templates(event_id,organization_id,created_by,background,mime,config) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(event_id) DO NOTHING RETURNING event_id",[id,c.user.companyId,c.user.id,Buffer.from(background.bytes),background.mime,JSON.stringify(field)]);
   if(!saved.rowCount){await client.query("ROLLBACK");return reply({error:"A template is already active. It is locked to preserve issued certificates."},409);}
   await logAudit(client,c.user,"certificate.template.activate",id,c.user.companyId);
   await client.query("COMMIT");return reply({active:true},201);
  }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
 }catch(e){const message=e instanceof Error?e.message:"Template could not be processed.";return reply({error:/^(Invalid|Missing|Name|The name|Upload|Only|Use one|PDF page|Processed|This first|Select)/.test(message)?message:"Unable to process this template. Use a valid single-page PDF or PNG/JPG."},400);}
}
