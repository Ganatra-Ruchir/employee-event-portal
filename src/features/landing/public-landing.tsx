"use client";
import {ArrowRight,Building2,CalendarCheck,Search,Award} from "lucide-react";
import Link from "next/link";
import {MotionToggle} from "@/components/ui/motion-toggle";
import {EventArtwork} from "@/features/events/event-artwork";

const causes=[
 {name:"Environment",detail:"Plant trees, restore parks, clean up shared spaces."},
 {name:"Education",detail:"Mentor students and help people learn new skills."},
 {name:"Health",detail:"Support health camps and first-aid awareness."},
 {name:"Community",detail:"Pack kits, serve neighbours, bring people together."}
];
const ribbon=["Plant a tree","Mentor a student","Pack a kit","Run a health camp","Clean a park","Teach a skill","Serve a meal","Cheer a team"];
const steps=[
 {icon:Search,title:"Find an event",text:"See what your company is running and pick what suits your week."},
 {icon:CalendarCheck,title:"Show up together",text:"Save your place, add it to your calendar and check in with a QR code."},
 {icon:Award,title:"See your impact",text:"Verified hours, badges and certificates build up as you volunteer."}
];
export default function PublicLanding({onEnter}:{onEnter:()=>void}){
 return <div className="landing landing-editorial landing-public-theme evs-landing">
  <header className="landing-header" aria-label="Site navigation">
   <div className="landing-brand"><span className="landing-mark">E</span><span>Employee <span className="landing-brand-light">Volunteer System</span></span></div>
   <nav className="landing-nav"><Link href="/apply" className="landing-login">For companies</Link><button onClick={onEnter} className="landing-login evs-landing-signin">Log in</button></nav>
  </header>
  <main>
   <section className="evs-hero" aria-labelledby="landing-hero-title">
    <div className="landing-hero-main">
     <h1 id="landing-hero-title">Do some good, <em>with your team.<svg viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true"><path pathLength={1} d="M3 11c30-10 46 6 74-1s44 7 74-1 46 6 74-1 44 5 72-1"/></svg></em></h1>
     <p>Find volunteering events at your company, save your place in a click, and watch the hours you give add up.</p>
     <div className="evs-hero-actions"><Link href="/signup" className="landing-signup">Join your team <ArrowRight size={18}/></Link><button type="button" className="evs-hero-link" onClick={()=>document.getElementById("causes")?.scrollIntoView({behavior:"smooth"})}>See what you can join</button></div>
    </div>
    <div className="evs-hero-art" aria-hidden="true"><i/><i/><i/><i/><i/>
     <figure><EventArtwork category="Environment"/><figcaption>Environment</figcaption></figure>
     <figure><EventArtwork category="Volunteering"/><figcaption>Volunteering</figcaption></figure>
     <figure><EventArtwork category="Education"/><figcaption>Education</figcaption></figure>
    </div>
   </section>
   <div className="evs-ribbon" aria-hidden="true"><div>{[...ribbon,...ribbon].map((text,i)=><span key={i}>{text}</span>)}</div></div>
   <section className="evs-causes" id="causes"><h2>Pick a cause you care about</h2>
    <div>{causes.map(cause=><article key={cause.name} className="evs-tilt" data-category={cause.name}><EventArtwork category={cause.name}/><h3>{cause.name}</h3><p>{cause.detail}</p></article>)}</div>
   </section>
   <section className="evs-steps"><h2>How it works</h2><ol>{steps.map(step=><li key={step.title}><span><step.icon size={22}/></span><h3>{step.title}</h3><p>{step.text}</p></li>)}</ol></section>
   <section className="evs-company"><Building2 size={30} aria-hidden="true"/><div><h2>Bring your company on board</h2><p>Give your employees one place to find events, and your managers one place to run them.</p></div><Link href="/apply">Apply as a company <ArrowRight size={17}/></Link></section>
  </main>
  <footer className="evs-landing-footer"><span>© {new Date().getFullYear()} Elixir Foundation</span><MotionToggle/></footer>
 </div>;
}
