import { after, NextRequest, NextResponse } from "next/server";
import { runEmailWorkerQuietly } from "@/server/workers/email-worker";
import { googleMailAdmin } from "@/server/modules/speakers/google-auth";
import { encryptToken } from "@/server/modules/speakers/token-encryption";
import { googleUrl } from "@/server/modules/speakers/config";
import { googleClaims } from "@/server/modules/speakers/google-auth";
import { completeLogin, LOGIN_STATE } from "@/server/modules/speakers/google-login";
import { logAudit, sqlPool } from "@/server/db/server";

/** Google returns here for both signing in and connecting a mailbox; `state` says which one was started. */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get("state")?.startsWith(LOGIN_STATE)) return completeLogin(req);

  const admin = await googleMailAdmin(req);

  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 403 }
    );
  }

  function finish(status: string) {
    let url: URL;
    try { url = new URL("/tracking", process.env.GOOGLE_REDIRECT_URI); }
    catch { url = new URL("/tracking", req.nextUrl.origin); }
    url.searchParams.set("google", status);

    const response = NextResponse.redirect(url);

    response.cookies.set("google_mail_oauth", "", {
      path: "/api/auth/google",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production"
    });

    // The portal tidies its address bar on load, so the outcome also travels in a
    // one-minute cookie that the Tracking page reads and clears. It holds no secret.
    response.cookies.set("google_mail_result", status, {
      path: "/",
      maxAge: 60,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production"
    });

    response.headers.set("Cache-Control", "no-store");

    return response;
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const cookie = req.cookies.get("google_mail_oauth")?.value;

  if (!code || !state || !cookie) {
    return finish("authorization_failed");
  }

  try {
    const saved = JSON.parse(cookie);

    if (
      saved.state !== state ||
      saved.adminId !== admin.user.id ||
      typeof saved.verifier !== "string"
    ) {
      return finish("invalid_state");
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    const secret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI;

    if (!clientId || !secret || !redirectUri) {
      return finish("configuration_error");
    }

    const result = await fetch(
      googleUrl("token"),
      {
        method: "POST",
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: secret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: saved.verifier
        }),
        signal: AbortSignal.timeout(15000)
      }
    );

    if (!result.ok) {
      return finish("token_exchange_failed");
    }

    const data = await result.json();

    if (
      typeof data.refresh_token !== "string" ||
      typeof data.scope !== "string" ||
      !data.scope.split(" ").includes(
        "https://www.googleapis.com/auth/gmail.send"
      )
    ) {
      return finish("permission_missing");
    }

    // Received directly from Google over HTTPS, so its claims can be trusted once checked.
    const email = googleClaims(data.id_token, clientId)?.email;
    if (!email) return finish("identity_missing");
    if (email !== admin.user.email.toLowerCase()) return finish("wrong_account");

    const encrypted = encryptToken(data.refresh_token);

    const client = await sqlPool().connect();
    try {
      await client.query("BEGIN");
      await client.query(
      `INSERT INTO google_mail_connection
       (id, encrypted_refresh_token, connected_by, account_email, organization_id)
       VALUES ($4, $1, $2, $3, $5)
       ON CONFLICT (id) DO UPDATE SET
       encrypted_refresh_token = EXCLUDED.encrypted_refresh_token,
       connected_by = EXCLUDED.connected_by,
       account_email = EXCLUDED.account_email,
       needs_reconnect = false,
       last_error = '',
       last_error_at = NULL,
       updated_at = now()`,
      [encrypted, admin.user.id, email, admin.connection, admin.organizationId]
    );
      await logAudit(client, admin.user, "google_mail.connect", admin.connection);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
    // Emails that were waiting for a connection can go out now.
    after(runEmailWorkerQuietly);

    return finish("connected");

  } catch (e) {
    console.error("Google connection failed", e instanceof Error ? e.message : "unknown error");
    return finish("connection_failed");
  }
}
