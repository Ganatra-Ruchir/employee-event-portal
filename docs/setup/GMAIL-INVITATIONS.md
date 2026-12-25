# Gmail speaker invitations

## Going live, in this order
1. **Back up.** In Neon, create a branch or note the restore time.
2. **Database.** Run `db/migrations/101`, `102` and `103` (in that order) on the production branch. They only add tables and columns and are safe to repeat. Do this **before** deploying: saving an event uses the new columns.
3. **Google Cloud.** Enable the Gmail API. Add `https://YOUR-SITE/api/auth/google/callback` as a redirect address. Create a new client secret and delete the old one. While the consent screen is in "Testing", Google ends the connection after 7 days, so publish it before relying on it.
4. **Vercel variables (Production).** Everything in the Gmail section of `.env.example`. Keep `EMAIL_TEST_RECIPIENT` set at first.
5. **Deploy**, connect the account in Tracking, send a test email, then one invitation.
6. **Open to everyone** only after approval: empty `EMAIL_TEST_RECIPIENT` and set `EMAIL_ALLOW_ALL_RECIPIENTS=true`.
7. **Retries.** In GitHub set the variable `PORTAL_URL` and secret `CRON_SECRET`.

## Rolling back
Set `SPEAKER_INVITATIONS_ENABLED=false` to stop all email at once. To undo the release, promote the previous Vercel deployment. The added tables can stay.

## How sending works
- Saving an event queues emails in the same transaction and replies at once. The worker runs after the reply, when Tracking is opened, on manual send, and on a schedule.
- The limit is 100 emails per India-time day for the whole portal, taken in one database statement. Refused emails give their unit back.
- Refused for now: retried after 2, 4, 8 and 16 minutes. Refused for good: "Failed". No clear reply, or a worker that stopped mid-send: "Not confirmed", never retried automatically.
- "Accepted by Gmail" is not proof of delivery or reading.
- Links are random, stored only as a hash, work once and expire at the event start or after 30 days. Whoever holds the link can answer, so it does not prove identity.

## Tests
`scripts/verify-email.mjs` runs the whole flow against a disposable local database and a stand-in for Google.
