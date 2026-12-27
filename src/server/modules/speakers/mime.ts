/** Builds the raw email. Readable wherever possible: needless Base64 makes ordinary mail look like spam. */
/** Typographic dashes and quotes become plain ones, so they do not force the whole header to be encoded. */
const oneLine=(s:string)=>s.replace(/[\r\n]+/g," ").replace(/[\u0000-\u001f\u007f]/g,"").replace(/[\u2013\u2014]/g,"-").replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,"\"").trim();
const word=(s:string)=>"=?UTF-8?B?"+Buffer.from(s,"utf8").toString("base64")+"?=";
/** Long headers must be split into encoded words of at most 75 characters. */
const encoded=(s:string)=>{const out:string[]=[];let part="";for(const c of s){if(Buffer.byteLength(part+c)>42){out.push(word(part));part="";}part+=c;}out.push(word(part));return out.join("\r\n ");};
const plain=(s:string)=>/^[\x20-\x7e]*$/.test(s)&&!s.includes("=?")&&s.length<=200;
export const header=(value:string)=>{const s=oneLine(value);return plain(s)?s:encoded(s);};
export const displayName=(value:string)=>{const s=oneLine(value);return plain(s)?'"'+s.replace(/["\\]/g,"\\$&")+'"':encoded(s);};
const address=(s:string)=>{if(!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(s))throw Error("The email address is not valid");return s;};
/** Quoted-printable (RFC 2045): plain text stays readable and no line is longer than 76 characters. */
export function quotedPrintable(value:string){
 return value.replace(/\r\n?/g,"\n").split("\n").map(line=>{
  const bytes=Buffer.from(line,"utf8"),out:string[]=[];let current="";
  bytes.forEach((b,i)=>{
   const safe=b>=33&&b<=126&&b!==61||(b===32||b===9)&&i<bytes.length-1,piece=safe?String.fromCharCode(b):"="+b.toString(16).toUpperCase().padStart(2,"0");
   if(current.length+piece.length>75){out.push(current+"=");current="";}
   current+=piece;
  });
  return [...out,current].join("\r\n");
 }).join("\r\n");
}
export type OutgoingEmail={to:string;fromName:string;fromEmail?:string|null;replyTo?:string;subject:string;text:string;html:string;boundaryId:string};
/** There is no Message-ID on purpose: Gmail adds a genuine one, and an invented domain looks forged. */
export function buildMime(m:OutgoingEmail){
 const boundary="evs-"+m.boundaryId;
 return [
  ...(m.fromEmail?["From: "+displayName(m.fromName)+" <"+address(m.fromEmail)+">"]:[]),
  "To: "+address(m.to),...(m.replyTo?["Reply-To: "+address(m.replyTo)]:[]),"Subject: "+header(m.subject),
  "MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
  "--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: quoted-printable","",quotedPrintable(m.text),
  "--"+boundary,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: quoted-printable","",quotedPrintable(m.html),"--"+boundary+"--",""
 ].join("\r\n");
}
