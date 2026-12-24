import {NextRequest,NextResponse} from "next/server";
import {databaseEnabled,getSessionWithMembership,sqlPool} from "@/server/db/server";
import {certificateEligibilitySql} from "@/server/db/certificate-eligibility";
import {renderCertificate} from "@/server/certificates/engine";
import {validateNameField} from "@/lib/certificates/certificate-config";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const fail=(error:string,status:number)=>NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
 try{
  const {id}=await params;
  if(process.env.PORTAL_V3_ENABLED!=="true"||!databaseEnabled()||!id||id.length>200)return fail("Certificate unavailable",404);
  const s=await getSessionWithMembership(req.cookies.get("elixir_session")?.value);
  if(!s)return fail("Sign in to view your certificate",401);
  if(s.user.role!=="employee"||s.membership?.level!=="employee"||s.user.mustChangePassword||!s.user.verified)return fail("Certificate unavailable",404);
  const r=await sqlPool().query(`SELECT t.background,t.mime,t.config FROM evs_certificate_templates t JOIN events e ON e.id=t.event_id AND e.organization_id=t.organization_id JOIN v3_contributions c ON c.event_id=e.id WHERE e.id=$1 AND c.user_id=$2 AND e.organization_id=$3 AND ${certificateEligibilitySql}`,[id,s.user.id,s.user.companyId]);
  const row=r.rows[0];if(!row)return fail("Certificate unavailable",404);
  const pdf=await renderCertificate({bytes:row.background,mime:row.mime},validateNameField(row.config),s.user.fullName);
  return new Response(Buffer.from(pdf),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="EVS-participation-certificate.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){const message=e instanceof Error?e.message:"";return fail(message.startsWith("This first release")||message.startsWith("Name does not fit")?message:"Certificate could not be generated.",422);}
}
