import type {Metadata} from "next";
import {SpeakerResponse} from "@/features/speakers/speaker-response";
export const metadata:Metadata={title:"Speaker invitation",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Page(){return <SpeakerResponse/>;}
