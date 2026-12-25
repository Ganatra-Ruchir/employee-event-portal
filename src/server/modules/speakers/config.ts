import "server-only";
/** Settings for outgoing email. Anything unclear means "do not send". */
export const sendingEnabled=()=>process.env.SPEAKER_INVITATIONS_ENABLED==="true";
/** Never above 100 a day, whatever the environment says. */
export function dailyLimit(){const n=Number(process.env.EMAIL_DAILY_LIMIT||100);return Number.isInteger(n)&&n>=0?Math.min(n,100):100;}
export const testRecipient=()=>(process.env.EMAIL_TEST_RECIPIENT||"").trim().toLowerCase();
/** Real recipients need an explicit opt-in as well as no test recipient. */
export function recipientAllowed(email:string){
 const only=testRecipient();
 return only?email===only:process.env.EMAIL_ALLOW_ALL_RECIPIENTS==="true";
}
export function siteUrl(){
 const own=process.env.PORTAL_SITE_URL;if(own)return own.replace(/\/+$/,"");
 if(process.env.VERCEL_ENV==="production"&&process.env.VERCEL_PROJECT_PRODUCTION_URL)return "https://"+process.env.VERCEL_PROJECT_PRODUCTION_URL;
 const preview=process.env.VERCEL_BRANCH_URL||process.env.VERCEL_URL;if(preview)return "https://"+preview;
 try{return new URL(process.env.GOOGLE_REDIRECT_URI||"").origin;}catch{return "http://localhost:3000";}
}
/** Google's addresses. Automated tests may use a stand-in, only against a local test database. */
export function googleUrl(kind:"auth"|"token"|"send"|"revoke"){
 const real={auth:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",send:"https://gmail.googleapis.com/gmail/v1/users/me/messages/send",revoke:"https://oauth2.googleapis.com/revoke"}[kind];
 const fake=process.env.CI_FAKE_GOOGLE_URL;
 if(fake&&process.env.CI==="true"&&process.env.CI_TEST_DATABASE_URL&&process.env.CI_TEST_DATABASE_URL===process.env.DATABASE_URL&&/^http:\/\/127\.0\.0\.1:\d+$/.test(fake))return fake+"/"+kind;
 return real;
}
