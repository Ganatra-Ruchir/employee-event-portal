/** Browser-only demo accounts. Real accounts are hashed on the server. */
export async function encodePassword(password:string,salt=crypto.randomUUID()){
  const raw=new TextEncoder().encode(salt+":"+password);
  const digest=await crypto.subtle.digest("SHA-256",raw);
  return "sha256:"+salt+":"+Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
}
export async function passwordMatches(saved:string,provided:string){
  if(!saved.startsWith("sha256:"))return saved===provided;
  const parts=saved.split(":");
  return await encodePassword(provided,parts[1])===saved;
}
