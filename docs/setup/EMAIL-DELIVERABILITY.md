# Keeping invitations out of Spam

## What is known (27 December 2026)
An invitation sent through the Gmail API from a personal Gmail address landed in Spam at an organisational address. SPF, DKIM, DMARC and ARC passed. DARA failed, which alone does not explain it. Gmail does not say why it filed a message as spam, so everything below is a likely cause, not a proven one.

## Fixed in the code
- Sender name, subject and body are readable text. They used to be Base64, even in plain English.
- No invented Message-ID. Gmail adds a genuine one.
- The sender name says which organisation is writing and through which system.
- A personal subject and opening, one button instead of three, a way to ask questions, and the reason for the email.
- Links go straight to the portal, with no redirects or link shorteners. There are no images.

## Not fixable in the code
- A personal Gmail address writes on behalf of an organisation.
- Links use `vercel.app`, a domain shared with many unrelated sites.
- "DEMO" in a company name, or a meaningless event title, makes a genuine invitation look like a test or a scam.

## Moving to the organisation's domain (needs DNS access)
1. Vercel: add `events.elixirindia.org` to the project. DNS: `CNAME events` pointing to the value Vercel shows. Keep the `vercel.app` address working for links already sent.
2. Google Cloud: add `https://events.elixirindia.org/api/auth/google/callback` as a redirect address.
3. Vercel variables: set `PORTAL_SITE_URL` and `GOOGLE_REDIRECT_URI` to the new address, then redeploy.
4. Google Admin: create a mailbox such as `events@elixirindia.org`. Under Gmail, "Authenticate email", generate a DKIM key, add the `google._domainkey` TXT record it shows, then start authentication.
5. Connect that mailbox in Tracking. SPF already allows Google. Leave DMARC at `p=none` until its reports are clean.

## Measuring
Use a real-looking event and company, and send the same invitation to at least three Gmail and three organisational mailboxes that have never marked these emails. Record Inbox, Promotions or Spam for each. Repeat on three days. Change one thing at a time. Do not mark messages "Not spam" during the test, because that changes the result for that mailbox.

Open tracking (a pixel) is added only after this is stable, and the same test is repeated with it on.
