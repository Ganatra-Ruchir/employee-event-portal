import type { Metadata } from "next";
import "./globals.css";
import "./theme.css";
import "./obsidian.css";
import "./elixir-brand.css";
import "./landing-public-theme.css";
import "./premium-2026.css";
import "./motion-glass.css";
import "./header-navigation.css";
import "./contrast-layout-repair.css";
import "./light-editorial.css";
import "./event-layout-polish.css";
import "./portal-wide-alignment.css";
import "./workspace-skeleton.css";
import "./release-polish.css";
import "./volunteer-badges.css";
import "./instagram-mobile.css";
export const metadata:Metadata={
  title:"Employee Volunteer System",
  description:"Secure organization events, team experiences and employee registration.",
  icons:{icon:"/app-icons/192",apple:"/app-icons/180"}
};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}