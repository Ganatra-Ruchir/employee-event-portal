"use client";
import {useEffect,useState} from "react";
const PROBLEMS:Record<string,string>={
 unavailable:"Google sign-in is not available right now. Use your password instead.",
 expired:"That Google sign-in expired. Please try again.",
 cancelled:"Google sign-in was cancelled.",
 too_many:"Too many sign-in attempts. Try again in 10 minutes.",
 not_google_hosted:"Google can't confirm that this address belongs to your company. Use your password instead.",
 no_account:"This account is not active. Ask your administrator for help.",
 rejected:"Your request for access was not approved. Contact the website admin if you think that's a mistake.",
 different_account:"This portal account is linked to a different Google account. Use your password, or ask your administrator for help.",
 failed:"Google sign-in didn't work. Please try again, or use your password."
};
export const googleSignIn=process.env.NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED==="true";
export function GoogleSignIn(){
 const [problem,setProblem]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const result=/(?:^|; )google_login_result=([a-z_]+)/.exec(document.cookie)?.[1];
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the one-time result the Google redirect left behind
  if(result){setProblem(result==="requested"?result:PROBLEMS[result]||PROBLEMS.failed);document.cookie="google_login_result=; path=/; max-age=0";}
  // Coming back with the browser's Back button restores the page as it was left.
  const shown=()=>setBusy(false);window.addEventListener("pageshow",shown);return ()=>window.removeEventListener("pageshow",shown);
 },[]);
 return <div className="ep-google">
  {problem==="requested"?<div role="status" className="ep-success">Your request was sent to the website admin. Once they approve it, continue with Google again to sign in.</div>:problem&&<div role="alert" className="ep-error">{problem}</div>}
  {/* A full page visit, because the next step is Google's own sign-in page. */}
  <button type="button" disabled={busy} onClick={()=>{setBusy(true);window.location.assign("/api/auth/google/login");}}>
   <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
   {busy?"Opening Google…":"Continue with Google"}</button>
  <p className="ep-hint">Not added yet? Your request goes to the website admin for approval.</p><p className="ep-google-or"><span>or use your password</span></p></div>;
}
