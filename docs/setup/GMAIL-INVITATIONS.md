# Gmail speaker invitations

## Going live, in this order
1. **Back up.** In Neon, create a branch or note the restore time.
2. **Database.** Run `db/migrations/101`, `102`, `103`, `104` and `105` (in that order) on the production branch. They only add tables and columns and are safe to repeat. Do this **before** deploying: saving an event uses the new columns.
3. **Google Cloud.** Enable the Gmail API. Add `https://YOUR-SITE/api/auth/google/callback` as a redirect address. Create a new client secret and delete the old one. While the consent screen is in "Testing", Google ends the connection after 7 days, so publish it before relying on it.
4. **Vercel variables (Production).** Everything in the Gmail section of `.env.example`. Keep `EMAIL_TEST_RECIPIENT` set at first.
5. **Deploy**, connect the account in Tracking, send a test email, then one invitation.
6. **Open to everyone** only after approval: empty `EMAIL_TEST_RECIPIENT` and set `EMAIL_ALLOW_ALL_RECIPIENTS=true`.
7. **Retries.** In GitHub set the variable `PORTAL_URL` and secret `CRON_SECRET`.

## Rolling back
Set `SPEAKER_INVITATIONS_ENABLED=false` to stop all email at once. To undo the release, promote the previous Vercel deployment. The added tables can stay.

## How sending works
- Saving an event queues emails in the same transaction and replies at once. The worker runs after the reply, when Tracking is opened, on manual send, and on a schedule.
- The limit is 100 emails per India-time day for each mailbox, taken in one database statement. Refused emails give their unit back.
- Refused for now: retried after 2, 4, 8 and 16 minutes. Refused for good: "Failed". No clear reply, or a worker that stopped mid-send: "Not confirmed", never retried automatically.
- "Accepted by Gmail" is not proof of delivery or reading.
- Links are random, stored only as a hash, work once and expire at the event start or after 30 days. Whoever holds the link can answer, so it does not prove identity.

## Whose mailbox sends
- A country admin connects one official mailbox for their company in Tracking. State admins never connect anything: their invitations use the company mailbox, and History shows who sent them.
- All country admins of a company share that mailbox, and any of them can reconnect it.
- A company without its own mailbox uses the portal mailbox, connected by the platform administrator. A company mailbox that needs reconnecting makes its emails wait; they never switch to another address.

## Signing in with Google
- Set `NEXT_PUBLIC_GOOGLE_LOGIN_ENABLED=true` and redeploy. It uses the same redirect address as the mailboxes.
- The website admin adds a person with a name and email. That person signs in with the Google account of exactly that email, on any domain. No password is involved.
- Anyone else who signs in gets nothing, and appears under **Companies → Access requests**. The website admin approves them with a company and role, or rejects them. A rejected person can't ask again, but can still be added by hand.
- Needs `db/migrations/105`.
- Google must host the address (Google Workspace or gmail.com). Other companies use passwords.
- The first sign-in links that Google account, and a different one with the same address is refused. It also ends a temporary password.
- While the consent screen is in "Testing", only listed test users can sign in or connect, and mailboxes disconnect after 7 days. Companies on other domains need "External", published, and probably reviewed by Google because the app sends email.

## Tests
`scripts/verify-email.mjs` runs the whole flow against a disposable local database and a stand-in for Google.
