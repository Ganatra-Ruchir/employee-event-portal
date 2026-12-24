import {validWorkEmail,validDisplayName} from "@/lib/people/location-validation";
export type BulkEmployee={name:string;email:string;department:string};
export function validateBulkEmployees(input:unknown):{rows:BulkEmployee[];error:string}{
 if(!Array.isArray(input)||input.length<1||input.length>25)return {rows:[],error:"Enter 1–25 employees per batch."};
 const rows:BulkEmployee[]=[],seen=new Set<string>();
 for(let i=0;i<input.length;i++){
  const x=input[i];if(!x||typeof x!=="object")return {rows:[],error:"Invalid row "+(i+1)};
  const name=typeof x.name==="string"?x.name.trim():"",email=typeof x.email==="string"?x.email.trim().toLowerCase():"",department=typeof x.department==="string"?x.department.trim():"";
  if(!validDisplayName(name)||email.length>255||!validWorkEmail(email)||department.length>100)return {rows:[],error:"Row "+(i+1)+": enter a valid name, company email and department."};
  if(seen.has(email))return {rows:[],error:"Duplicate email at row "+(i+1)+"."};
  seen.add(email);rows.push({name,email,department});
 }
 return {rows,error:""};
}
/** Excel/Sheets clipboard TSV; deliberately no silent CSV guessing. */
export function parseEmployeeTsv(input:string){
 const rows=input.replace(/^\uFEFF/,"").trim().split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split("\t"));
 if(rows[0]?.map(v=>v.trim().toLowerCase()).join("\t")==="name\temail\tdepartment")rows.shift();
 if(rows.some(r=>r.length<2||r.length>3))return {rows:[],error:"Paste two or three tab-separated columns: Name, Email, Department."};
 return validateBulkEmployees(rows.map(r=>({name:r[0],email:r[1],department:r[2]||""})));
}
