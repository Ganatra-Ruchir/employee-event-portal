"use client";
import {useEffect,useState} from "react";
type Item={id:string;email:string;response:string;event_title:string;speaker_name:string;status:string;sent_at:string|null};
export default function TrackingPage(){
 const [rows,setRows]=useState<Item[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(true),[filter,setFilter]=useState("all");
 async function refresh(){setLoading(true);setError("");try{const r=await fetch("/api/speaker-tracking",{cache:"no-store"});const data=await r.json();if(!r.ok)throw Error(data.error||"Unable to load tracking");setRows(data.rows);}catch(e){setRows([]);setError(e instanceof Error?e.message:"Unable to load tracking");}finally{setLoading(false);}}
 useEffect(()=>{void refresh();},[]);
 const visible=rows.filter(r=>filter==="all"||r.status===filter);
 return <section className="ep-panel" style={{padding:24}}><div className="ard-heading"><div><h2>Tracking</h2><p>Monitor speaker invitations and email status.</p></div><button className="ep-button secondary" onClick={()=>void refresh()}>Refresh</button></div>
 <div style={{display:"flex",gap:20,flexWrap:"wrap",margin:"20px 0"}}>{["sent","queued","failed","not_sent"].map(s=><div key={s}><strong>{rows.filter(r=>r.status===s).length}</strong><p>{s.replace("_"," ")}</p></div>)}</div>
 <label className="ep-field">Email status<select value={filter} onChange={e=>setFilter(e.target.value)}>{["all","sent","queued","sending","failed","uncertain","superseded","not_sent"].map(s=><option key={s} value={s}>{s.replace("_"," ")}</option>)}</select></label>
 {loading?<p role="status">Loading tracking…</p>:error?<p className="ep-hint" role="status">{error}</p>:!visible.length?<p>No invitations found.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",textAlign:"left",borderSpacing:"0 12px"}}><thead><tr>{["Speaker","Email","Event","Email status","Response","Sent at","Action"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}><td>{r.speaker_name}</td><td>{r.email}</td><td>{r.event_title}</td><td>{r.status}</td><td>{r.response}</td><td>{r.sent_at?new Date(r.sent_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"—"}</td><td><button className="ep-button secondary" disabled title="Sending worker is not connected yet">{r.status==="failed"?"Retry":r.status==="sent"?"Sent":"Send email"}</button></td></tr>)}</tbody></table></div>}
 <p className="ep-hint">Manual sending will be available once Gmail and the email worker are connected.</p></section>;
}
