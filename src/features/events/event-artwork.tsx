/** Flat illustrations shown when an event has no banner. The subject sits in the middle so small square crops still read. */
import type {ReactNode} from "react";
const scenes:Record<string,{sky:string;art:ReactNode}>={
 Environment:{sky:"#e3f3da",art:<>
  <g className="a-pulse"><circle cx="232" cy="48" r="20" fill="#ffd166"/></g><g className="a-drift"><path d="M52 50a11 11 0 0 1 20-6 13 13 0 0 1 24 6z" fill="#fff"/></g>
  <path d="M0 138c50-34 104-34 160-10s112 18 160-8v60H0z" fill="#9fd58a"/><path d="M0 156c70-22 130-14 190 0s90 8 130-4v28H0z" fill="#5daa4c"/>
  <g className="a-sway"><path d="M156 146V96h8v50z" fill="#7a5236"/><circle cx="160" cy="76" r="31" fill="#2f7d3b"/><circle cx="138" cy="92" r="19" fill="#3f9449"/><circle cx="183" cy="92" r="20" fill="#3f9449"/></g>
  <path d="M74 150v-22m0 8c-11 0-15-7-15-14 10 0 15 6 15 14zm0-4c0-9 5-15 14-15 0 9-5 15-14 15z" stroke="#2f7d3b" strokeWidth="3" fill="#6cc05a"/><path d="M252 154v-20m0 8c-10 0-14-6-14-13 10 0 14 6 14 13zm0-4c0-8 5-14 13-14 0 9-5 14-13 14z" stroke="#2f7d3b" strokeWidth="3" fill="#6cc05a"/></>},
 Education:{sky:"#ffeac4",art:<>
  <rect y="146" width="320" height="34" fill="#f0c98a"/>
  <path d="M160 74c-20-14-44-15-66-9v66c22-6 46-5 66 9 20-14 44-15 66-9V65c-22-6-46-5-66 9z" fill="#fff"/><path d="M160 74v66" stroke="#e3b36a" strokeWidth="3"/>
  <path d="M108 82c13-3 26-2 38 4m-38 10c13-3 26-2 38 4m-38 10c13-3 26-2 38 4m66-32c-13-3-26-2-38 4m38 10c-13-3-26-2-38 4m38 10c-13-3-26-2-38 4" stroke="#d9c6a3" strokeWidth="3" fill="none" strokeLinecap="round"/>
  <path d="M94 65v66c22-6 46-5 66 9 20-14 44-15 66-9V65l8 4v72c-28-7-52-5-74 8-22-13-46-15-74-8V69z" fill="#ec1e82"/>
  <g className="a-float"><circle cx="160" cy="34" r="13" fill="#ffc94d"/><path d="M155 48h10v6h-10z" fill="#8a7a5c"/><g className="a-twinkle"><path d="M136 34h-9m66 0h-9M143 17l-6-6m46 0-6 6" stroke="#ffc94d" strokeWidth="4" strokeLinecap="round"/></g></g></>},
 Health:{sky:"#fde4ec",art:<>
  <circle cx="160" cy="88" r="62" fill="#fbcfdf"/>
  <g className="a-beat"><path d="M160 138c-34-22-52-41-52-63 0-17 13-29 28-29 11 0 19 6 24 15 5-9 13-15 24-15 15 0 28 12 28 29 0 22-18 41-52 63z" fill="#ec1e82"/>
  <path d="M108 88h28l9-17 14 33 11-22 5 6h37" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></g>
  <g className="a-twinkle"><path d="M58 52v18m-9-9h18M258 112v14m-7-7h14" stroke="#ec1e82" strokeWidth="5" strokeLinecap="round" opacity=".45"/></g></>},
 Community:{sky:"#d5f2ec",art:<>
  <g className="a-pulse"><circle cx="70" cy="44" r="14" fill="#ffd166"/></g><g className="a-drift"><path d="M226 46a11 11 0 0 1 20-6 13 13 0 0 1 24 6z" fill="#fff"/></g><path d="M0 150h320v30H0z" fill="#8cc97a"/>
  <path d="M74 98h52v52H74z" fill="#fff"/><path d="m66 100 34-28 34 28z" fill="#ec1e82"/><path d="M93 124h15v26H93z" fill="#b9d8c9"/>
  <path d="M132 78h58v72h-58z" fill="#f9f3e4"/><path d="m122 80 39-32 39 32z" fill="#23702f"/><path d="M153 118h17v32h-17z" fill="#23702f"/><g className="a-twinkle"><path d="M142 90h12v12h-12zm26 0h12v12h-12z" fill="#ffd166"/></g>
  <path d="M196 104h52v46h-52z" fill="#fff"/><path d="m188 106 34-26 34 26z" fill="#f29b4b"/><path d="M214 124h15v26h-15z" fill="#f4dcc3"/><circle cx="272" cy="126" r="15" fill="#3f9449"/><path d="M270 136h5v15h-5z" fill="#7a5236"/></>},
 Workshop:{sky:"#ebe3fb",art:<>
  <rect y="146" width="320" height="34" fill="#cdbcf0"/><rect x="104" y="58" width="112" height="76" rx="8" fill="#383536"/><rect x="111" y="65" width="98" height="62" rx="3" fill="#fff"/><path d="M88 134h144l8 12H80z" fill="#5a5657"/>
  <path className="a-type" pathLength={1} d="M121 78h34m-34 12h52m-52 12h26" stroke="#51c220" strokeWidth="5" strokeLinecap="round"/><path d="M178 104h21v14h-21z" fill="#ec1e82"/><path d="M162 78h32" stroke="#e4dfd0" strokeWidth="5" strokeLinecap="round"/>
  <path d="M250 146v-26h22v26z" fill="#ec1e82"/><path d="M256 120V96m6 24V88m6 32v-20" stroke="#f0a92b" strokeWidth="4" strokeLinecap="round"/><circle cx="62" cy="126" r="19" fill="#23702f"/><path d="M57 138h10v10H57z" fill="#7a5236"/></>},
 Social:{sky:"#fbdcf0",art:<>
  <g className="a-sway"><path d="M130 92c0 26 26 28 28 58m32-68c0 28-28 34-30 68m-2-90v90" stroke="#a89aa1" strokeWidth="2" fill="none"/>
  <ellipse cx="128" cy="66" rx="23" ry="28" fill="#51c220"/><ellipse cx="192" cy="62" rx="23" ry="28" fill="#f0a92b"/><ellipse cx="160" cy="46" rx="25" ry="30" fill="#ec1e82"/>
  <path d="M148 36c2-5 6-8 11-9" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".7"/></g>
  <g className="a-twinkle"><path d="M70 60l8 8m164 46 8-8M84 116h10m134-70h10" stroke="#ec1e82" strokeWidth="5" strokeLinecap="round"/><circle cx="66" cy="96" r="4" fill="#51c220"/><circle cx="252" cy="78" r="5" fill="#51c220"/><circle cx="100" cy="34" r="4" fill="#f0a92b"/></g><path d="M146 148h28l-4 18h-20z" fill="#23702f"/></>},
 "Town Hall":{sky:"#e2e8fb",art:<>
  <path d="M0 152h320v28H0z" fill="#bccaf3"/><path d="M92 40h96a12 12 0 0 1 12 12v36a12 12 0 0 1-12 12h-62l-18 16v-16H92a12 12 0 0 1-12-12V52a12 12 0 0 1 12-12z" fill="#4453b8"/><path d="M98 60h82m-82 17h54" stroke="#fff" strokeWidth="6" strokeLinecap="round"/>
  <path d="M176 84h54a11 11 0 0 1 11 11v28a11 11 0 0 1-11 11h-8v14l-16-14h-30a11 11 0 0 1-11-11V95a11 11 0 0 1 11-11z" fill="#ec1e82"/><circle className="a-dot" cx="186" cy="109" r="5" fill="#fff"/><circle className="a-dot" cx="203" cy="109" r="5" fill="#fff"/><circle className="a-dot" cx="220" cy="109" r="5" fill="#fff"/></>},
 Volunteering:{sky:"#e9f6e1",art:<>
  <circle cx="160" cy="84" r="66" fill="#d3edc4"/>
  <g className="a-float"><g className="a-beat"><path d="M160 92c-19-13-29-23-29-36 0-10 7-16 15-16 6 0 11 3 14 9 3-6 8-9 14-9 8 0 15 6 15 16 0 13-10 23-29 36z" fill="#ec1e82"/></g></g><g className="a-twinkle"><circle cx="84" cy="52" r="5" fill="#ffc94d"/><circle cx="238" cy="46" r="6" fill="#51c220"/><circle cx="246" cy="92" r="4" fill="#ec1e82"/><circle cx="72" cy="92" r="4" fill="#7c4ddb"/></g>
  <path d="M94 122c14-12 27-14 40-6l18 9c8 4 5 14-4 13l-20-3" stroke="#a86a43" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none"/><path d="M226 122c-14-12-27-14-40-6l-18 9c-8 4-5 14 4 13l20-3" stroke="#e2ad83" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  <path d="M66 112h28v36H66z" fill="#23702f" transform="rotate(14 80 130)"/><path d="M226 112h28v36h-28z" fill="#51c220" transform="rotate(-14 240 130)"/></>}
};
export function EventArtwork({category}:{category:string}){
 const scene=scenes[category]||scenes.Volunteering;
 return <svg className="evs-artwork" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><rect width="320" height="180" fill={scene.sky}/>{scene.art}</svg>;
}
