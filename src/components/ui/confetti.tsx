const colors=["#51c220","#ec1e82","#ffc94d","#23702f"];
/** One short burst. Decorative only; hidden for people who prefer reduced motion. */
export function Confetti(){
 return <div className="evs-confetti" aria-hidden="true">{Array.from({length:36},(_,i)=>{
  const angle=(i*137.5)%360*Math.PI/180,distance=140+(i*53)%220;
  return <i key={i} style={{background:colors[i%4],"--x":Math.round(Math.cos(angle)*distance)+"px","--y":Math.round(Math.sin(angle)*distance-120)+"px","--r":(i*71)%720+"deg",animationDelay:(i%6)*18+"ms"} as React.CSSProperties}/>;})}</div>;
}
