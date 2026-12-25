import {randomUUID} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {googleMailAdmin} from "@/server/modules/speakers/google-auth";
import {sendingEnabled,testRecipient} from "@/server/modules/speakers/config";
import {record} from "@/server/modules/speakers/queue";
import {sqlPool} from "@/server/db/server";
import {takeRequestBudget} from "@/server/db/request-limit";
import {sameOrigin} from "@/server/http";
import {runEmailWorker} from "@/server/workers/email-worker";
export const maxDuration=60;
const fail=(error:string,status=409)=>NextResponse.json({error},{status});
/** Sends one real email through the same worker as every other email. */
export async function POST(req:NextRequest){
 if(!sameOrigin(req))return fail("Invalid request origin",403);
 const admin=await googleMailAdmin(req);
 if(!admin)return fail("Unauthorized",403);
 if(!sendingEnabled())return fail("Email sending is switched off for this portal.");
 const db=sqlPool(),c=(await db.query("SELECT account_email FROM google_mail_connection WHERE id='primary'")).rows[0];
 if(!c)return fail("Connect a Google account first.");
 const to=testRecipient()||c.account_email;
 if(!to)return fail("Reconnect the Google account so the portal knows its address.");
 if(!await takeRequestBudget("google-test:"+admin.id,5,600))return fail("You've sent several tests. Try again in 10 minutes.",429);
 const id=randomUUID();
 await db.query("INSERT INTO speaker_email_jobs(id,recipient_email,dedupe_key,kind,priority) VALUES($1,$2,$3,'test',0)",[id,to,"test:"+id]);
 await record(db,"queued",{jobId:id,actorId:admin.id},"Test email");
 const result=await runEmailWorker({jobId:id,max:1}),job=(await db.query("SELECT status,last_error FROM speaker_email_jobs WHERE id=$1",[id])).rows[0];
 if(job.status==="sent")return NextResponse.json({ok:true,message:"Gmail accepted a test email to "+to+". Check that inbox."});
 // A test is only useful now, so don't let it arrive later.
 await db.query("UPDATE speaker_email_jobs SET status='superseded' WHERE id=$1 AND status='queued'",[id]);
 return fail(result.stopped==="daily_limit"?"Today's email limit is used up.":job.last_error||(result.stopped==="reconnect"?"Google access expired or was removed. Reconnect the account.":"Google could not be reached. Try again shortly."));
}
