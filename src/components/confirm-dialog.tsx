"use client";
import {createContext,useContext,useRef,useState,useEffect,useId} from "react";
import {AlertCircle,X} from "lucide-react";
type Request={title:string;message:string;confirmLabel:string;danger?:boolean;reason?:boolean};
type Confirm=(request:Request)=>Promise<{confirmed:boolean;reason:string}>;
const ConfirmContext=createContext<Confirm>(async()=>({confirmed:false,reason:""}));
export const useConfirm=()=>useContext(ConfirmContext);
export function ConfirmProvider({children}:{children:React.ReactNode}){
 const [request,setRequest]=useState<Request|null>(null),[reason,setReason]=useState("");
 const resolver=useRef<((result:{confirmed:boolean;reason:string})=>void)|null>(null),modal=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLElement|null>(null);
 const titleId=useId(),messageId=useId();
 const ask:Confirm=request=>{if(resolver.current)return Promise.resolve({confirmed:false,reason:""});trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setReason("");setRequest(request);return new Promise(resolve=>{resolver.current=resolve;});};
 useEffect(()=>{if(request&&!modal.current?.open)modal.current?.showModal();},[request]);
 useEffect(()=>()=>{resolver.current?.({confirmed:false,reason:""});resolver.current=null;},[]);
 function finish(confirmed:boolean){modal.current?.close();const done=resolver.current;resolver.current=null;setRequest(null);done?.({confirmed,reason:reason.trim()});trigger.current?.focus();}
 return <ConfirmContext.Provider value={ask}>{children}{request&&<dialog ref={modal} className="evs-confirm" aria-labelledby={titleId} aria-describedby={messageId} onCancel={e=>{e.preventDefault();finish(false);}}><form onSubmit={e=>{e.preventDefault();finish(true);}}><div className="evs-confirm-head"><AlertCircle size={22}/><h2 id={titleId}>{request.title}</h2><button type="button" aria-label="Close dialog" onClick={()=>finish(false)}><X size={18}/></button></div><p id={messageId}>{request.message}</p>{request.reason&&<label>Cancellation reason (optional)<textarea rows={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>}<div className="evs-confirm-actions"><button type="button" className="ep-button secondary" onClick={()=>finish(false)} autoFocus>Go back</button><button type="submit" className={"ep-button "+(request.danger?"danger":"primary")}>{request.confirmLabel}</button></div></form></dialog>}</ConfirmContext.Provider>;
}
