import type { NextConfig } from "next";
const nextConfig:NextConfig={
  reactStrictMode:true,
  poweredByHeader:false,
  // The demo must be asked for by name, and never runs on Vercel.
  env:{PORTAL_BROWSER_DEMO:process.env.NEXT_PUBLIC_PORTAL_DATABASE_ENABLED==="false"&&!process.env.VERCEL?"1":"0"},
  async headers(){return [{source:"/:path*",headers:[{key:"X-Content-Type-Options",value:"nosniff"},{key:"X-Frame-Options",value:"DENY"},{key:"Content-Security-Policy",value:"frame-ancestors \'none\'; object-src \'none\'; base-uri \'self\'"},{key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},{key:"Permissions-Policy",value:"microphone=(), geolocation=(), camera=(self)"}]}];},
  async redirects(){
    return [
      {source:"/auth",destination:"/",permanent:false},
      {source:"/demo",destination:"/",permanent:false},
      {source:"/welcome",destination:"/",permanent:false},
      {source:"/dashboard",destination:"/",permanent:false},
      {source:"/my-registrations",destination:"/",permanent:false},
      {source:"/join",destination:"/",permanent:false},
      {source:"/settings",destination:"/",permanent:false},
      {source:"/organizations/:path*",destination:"/",permanent:false},

    ];
  }
};
export default nextConfig;