import {NextRequest,NextResponse} from "next/server";
import {googleMailAdmin} from "@/server/modules/speakers/google-auth";
import {allRecipientsAllowed,testRecipient} from "@/server/modules/speakers/config";
import {mailSummary} from "@/server/workers/email-worker";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const admin=await googleMailAdmin(req);
 if(!admin)return NextResponse.json({error:"Only the company's handler can manage its sending account"},{status:403});
 try{
  const {connection:c,...mail}=await mailSummary(admin.organizationId);
  const configured=Boolean(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_REDIRECT_URI&&/^[a-f0-9]{64}$/i.test(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY||""));
  return NextResponse.json({configured,address:admin.user.email,connected:Boolean(c),email:c?.account_email??null,needsReconnect:Boolean(c?.needs_reconnect),lastError:c?.last_error||"",lastErrorAt:c?.last_error_at??null,lastSuccessAt:c?.last_success_at??null,connectedAt:c?.updated_at??null,...mail,testMode:Boolean(testRecipient()),openToEveryone:allRecipientsAllowed()},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("Google status error",e);return NextResponse.json({error:"The Google connection could not be checked"},{status:503});}
}
