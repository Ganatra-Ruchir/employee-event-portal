import type { Metadata, Viewport } from "next";
import {Figtree} from "next/font/google";
import "@/styles/base/globals.css";
import "@/styles/base/theme.css";
import "@/styles/base/obsidian.css";
import "@/styles/base/elixir-brand.css";
import "@/styles/features/landing-public-theme.css";
import "@/styles/base/premium-2026.css";
import "@/styles/base/motion-glass.css";
import "@/styles/layout/header-navigation.css";
import "@/styles/layout/contrast-layout-repair.css";
import "@/styles/base/light-editorial.css";
import "@/styles/features/event-layout-polish.css";
import "@/styles/layout/portal-wide-alignment.css";
import "@/styles/layout/workspace-skeleton.css";
import "@/styles/layout/release-polish.css";
import "@/styles/features/volunteer-badges.css";
import "@/styles/theme/tokens.css";
import "@/styles/theme/portal.css";
import "@/styles/theme/public.css";
import "@/styles/theme/color-motion.css";
import "@/styles/theme/tracking.css";
import {PointerEffects} from "@/components/ui/pointer-effects";
const figtree=Figtree({subsets:["latin","latin-ext"],variable:"--font-figtree",display:"swap"});
export const metadata:Metadata={
  title:"Employee Volunteer System",
  description:"Secure organization events, team experiences and employee registration.",
  icons:{icon:"/app-icons/192",apple:"/app-icons/180"}
};
export const viewport:Viewport={themeColor:"#f3e7cb",colorScheme:"light"};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en" className={figtree.variable}><body>{children}<PointerEffects/></body></html>;}