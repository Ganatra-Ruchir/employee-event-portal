/** Signing in and out. */
import {NextRequest} from "next/server";
import {requestSource, takeRequestBudget, clearRequestBudget} from "@/server/db/request-limit";
import {sqlPool, passwordValid, makeToken, hashToken, passwordDecoy, toPerson} from "@/server/db/server";
import {SESSION_COOKIE, error, ok, text} from "@/server/portal/responses";
import {claimFirstAdmin} from "@/server/portal/first-admin";
import {getSnapshot} from "@/server/portal/snapshot-response";

export async function login(req:NextRequest,args:Record<string,unknown>){
  const pool=sqlPool();
   const email=text(args.email,255).toLowerCase(),password=typeof args.password==="string"?args.password:"";
   if(!email||!password||password.length>256)return error("Invalid email or password",401);
   const source=requestSource(req),pair="login-account:"+source+":"+email;
   if(!await takeRequestBudget("login-source:"+source,90,600)||!await takeRequestBudget(pair,10,600))return error("Too many sign-in attempts. Try again in 10 minutes.",429);
   const lookup=()=>pool.query("SELECT u.*,o.status AS org_status FROM users u LEFT JOIN organizations o ON o.id=u.organization_id WHERE u.email=$1"+(process.env.PORTAL_V3_ENABLED==="true"?" OR (lower(u.id)=$1 AND u.id LIKE 'EMP-%')":""),[email]);
   let u=(await lookup()).rows[0];
   if(!u){
    const first=await claimFirstAdmin(email,password);
    if(first&&"problem" in first)return error(first.problem);
    if(first)u=(await lookup()).rows[0];
   }
   if(!u)await passwordDecoy(password);
   if(u&&u.status==="active"&&!u.verified&&await passwordValid(password,u.password_hash))return error(u.approval_expires_at&&new Date(u.approval_expires_at)<=new Date()?"Your request expired. Submit a new account request.":"Your account is awaiting platform administrator approval",403);
    if(!u||u.status!=="active"||(u.organization_id&&u.org_status!=="active")||!u.verified||(u.must_change_password&&u.v3_temporary_password_expires_at&&new Date(u.v3_temporary_password_expires_at)<=new Date())||!await passwordValid(password,u.password_hash)){
    // Source-scoped request budgets replace attacker-triggered global account lockouts.
    return error("Invalid credentials, unverified account or account temporarily locked",401);
   }
   await clearRequestBudget(pair);
   await pool.query("DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at<now() ORDER BY expires_at LIMIT 100)");
   const token=makeToken();
   await pool.query("WITH reset AS (UPDATE users SET failed_attempts=0,locked_until=null WHERE id=$2) INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hashToken(token),u.id]);
   // The portal data comes back with the login response, so the browser doesn't need a second request.
   const res=await getSnapshot(toPerson(u));
   res.cookies.set(SESSION_COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:604800});
   return res;
}
/** Signing out must work even if the session already expired, or the person is stuck in the app. */
export async function logout(req:NextRequest){
  const token=req.cookies.get(SESSION_COOKIE)?.value;
  if(token)await sqlPool().query("DELETE FROM sessions WHERE token_hash=$1",[hashToken(token)]);
  const response=ok({success:true});response.cookies.delete(SESSION_COOKIE);return response;
}
