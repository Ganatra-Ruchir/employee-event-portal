import {NextRequest,NextResponse} from "next/server";
import {googleMailAdmin} from "@/server/modules/speakers/google-auth";
import {allRecipientsAllowed,testRecipient} from "@/server/modules/speakers/config";
import {sqlPool} from "@/server/db/server";
import {mailSummary} from "@/server/workers/email-worker";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const admin=await googleMailAdmin(req);
 if(!admin)return NextResponse.json({error:"Only a company or platform administrator can manage the sending account"},{status:403});
 try{
  const {connection:c,...mail}=await mailSummary(admin.organizationId,true);
  const portal=admin.organizationId?await sqlPool().query("SELECT 1 FROM google_mail_connection WHERE id='primary' AND NOT needs_reconnect"):null;
  const configured=Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_REDIRECT_URI&&/^[a-f0-9]{64}$/i.test(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY||""));
  return NextResponse.json({configured,company:Boolean(admin.organizationId),portalSends:Boolean(!c&&portal?.rowCount),connected:Boolean(c),email:c?.account_email??null,needsReconnect:Boolean(c?.needs_reconnect),lastError:c?.last_error||"",lastErrorAt:c?.last_error_at??null,lastSuccessAt:c?.last_success_at??null,connectedAt:c?.updated_at??null,...mail,testMode:Boolean(testRecipient()),testRecipient:admin.organizationId?null:testRecipient()||null,openToEveryone:allRecipientsAllowed()},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("Google status error",e);return NextResponse.json({error:"The Google connection could not be checked"},{status:503});}
}
