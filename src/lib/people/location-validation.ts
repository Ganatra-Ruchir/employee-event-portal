// U+200C/U+200D are format characters but are required to write many Indian-language names.
const UNSAFE_TEXT=/[\p{Cc}<>]|(?![\u200c\u200d])\p{Cf}/u;
export function normalizeLocationName(input:unknown){return typeof input==="string"?input.normalize("NFKC").trim().replace(/\s+/g," "):"";}
export function locationKey(input:unknown){return normalizeLocationName(input).toLowerCase();}
export function validLocationName(input:unknown,max=100){const s=normalizeLocationName(input);return s.length>=2&&s.length<=max&&/[\p{L}\p{N}]/u.test(s)&&!UNSAFE_TEXT.test(s);}
/** People's and organizations' names: any script, no markup, line breaks or invisible direction marks. */
export function validDisplayName(input:unknown,min=2,max=100){return typeof input==="string"&&validText(input.trim(),min,max);}
function validText(s:string,min:number,max:number){return s.length>=min&&s.length<=max&&/[\p{L}\p{N}]/u.test(s)&&!UNSAFE_TEXT.test(s);}
/** Optional phone numbers: allowed characters plus a plausible number of digits. */
export function validPhone(input:string){const digits=input.replace(/\D/g,"").length;return /^\+?[0-9 ()-]{7,30}$/.test(input)&&digits>=7&&digits<=15;}
export function normalizeWorkEmail(input:unknown){return typeof input==="string"?input.trim().toLowerCase():"";}
export function validWorkEmail(input:unknown){const s=normalizeWorkEmail(input);if(s.length>254||!s||s.includes(".."))return false;const [local,domain,...extra]=s.split("@");return !extra.length&&!!local&&local.length<=64&&/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+$/.test(local)&&!local.startsWith(".")&&!local.endsWith(".")&&!!domain&&domain.length<=253&&domain.split(".").length>=2&&domain.split(".").every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(p))&&/^[a-z]{2,63}$/.test(domain.split(".").at(-1)||"");}
export function approvedWorkEmail(input:unknown,domains:string[]){return validWorkEmail(input)&&domains.some(d=>d.toLowerCase()===normalizeWorkEmail(input).split("@")[1]);}
/** Quick form hint only; the server applies validWorkEmail. */
export const emailOk=(e:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
