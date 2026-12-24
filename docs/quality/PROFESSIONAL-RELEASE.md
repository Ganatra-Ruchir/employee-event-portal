# Professional release — first batch
- Branded native HTML dialog for employee RSVP and event cancellation; keyboard/Escape, focus return, destructive confirmation.
- Prevent overlapping portal mutations and show a save status; disable RSVP/cancellation while a request is active.
- Verified participation certificates: printable PDF through browser print, only the eligible authenticated employee can open; attendance must be present, registered, event completed/published, contribution verified. Not digitally signed or publicly verifiable.
- Branded 404/error recovery and a baseline response-header policy. Full script CSP and MFA are separate security reviews. Explicit PostgreSQL verify-full SSL mode.
- Installable web app manifest and generated local PNG icons; profile installation instructions. Online-only, no service worker or private offline caching. Browser installation acceptance still required.
- No CSR reports or production pilot. No email-provider configuration or DB schema changes in this batch.
References: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html ; https://nextjs.org/docs/app/guides/progressive-web-apps .
