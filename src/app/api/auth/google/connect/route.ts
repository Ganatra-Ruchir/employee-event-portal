import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { googleMailAdmin } from "@/server/modules/speakers/google-auth";
import { googleUrl } from "@/server/modules/speakers/config";

export async function GET(req: NextRequest) {
  const admin = await googleMailAdmin(req);

  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 403 }
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;

  if (!clientId || !redirectUri) {
    return NextResponse.json(
      { error: "Google OAuth is not configured" },
      { status: 503 }
    );
  }

  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");

  const challenge = createHash("sha256")
    .update(verifier)
    .digest("base64url");

  const url = new URL(googleUrl("auth"));

  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    // "openid email" only identifies which account is sending.
    scope: "openid email https://www.googleapis.com/auth/gmail.send",
    access_type: "offline",
    // The handler sends from the address they sign in with, so Google is told which account to use.
    login_hint: admin.user.email,
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256"
  }).toString();

  const response = NextResponse.redirect(url);

  response.cookies.set(
    "google_mail_oauth",
    JSON.stringify({
      state,
      verifier,
      adminId: admin.user.id
    }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 600,
      path: "/api/auth/google"
    }
  );

  response.headers.set("Cache-Control", "no-store");

  return response;
}
