"use client";
import {RefreshCw} from "lucide-react";
const letters="abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** 14 random characters without look-alikes such as 0/O and 1/l, so it can be read out or typed from paper. */
export function newTemporaryPassword(){
 let out="";
 while(out.length<14)for(const byte of crypto.getRandomValues(new Uint8Array(24)))if(byte<letters.length*4&&out.length<14)out+=letters[byte%letters.length];
 return out;
}
export function TemporaryPasswordField({value,onChange,disabled}:{value:string;onChange:(value:string)=>void;disabled:boolean}){
 return <div className="evs-temp-password"><label>Temporary password<input required minLength={8} maxLength={128} autoComplete="off" spellCheck={false} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/><small>Works for 24 hours. They choose their own password when they first sign in.</small></label><button type="button" className="ep-button secondary" disabled={disabled} onClick={()=>onChange(newTemporaryPassword())}><RefreshCw size={15}/> New</button></div>;
}
