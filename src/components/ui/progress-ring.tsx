/** Circular progress. Pass label text for the middle. */
export function ProgressRing({percent,label,detail}:{percent:number;label:string;detail:string}){
 const value=Math.min(100,Math.max(0,percent)),length=2*Math.PI*52;
 return <div className="evs-ring" role="progressbar" aria-label={detail} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
  <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle className="evs-ring-value" cx="60" cy="60" r="52" strokeDasharray={length} strokeDashoffset={length*(1-value/100)} style={{"--ring":length} as React.CSSProperties}/></svg>
  <div><strong>{label}</strong><small>{detail}</small></div>
 </div>;
}
