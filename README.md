# NOVA website and shop

The novaporto.eu website with its shop. Static pages are built from templates; the API runs on a Cloudflare Worker on the same domain. Design rules are in [DESIGN.md](./DESIGN.md).

**State: phase 1 ("Sell") and phase 2 ("Accounts and fulfilment") are built and tested locally. Nothing is deployed, and the shop is closed (`SHOP_LIVE=false`).**

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the tools. On npm 11 also run `npm install-scripts approve sharp esbuild workerd @embedded-postgres/windows-x64` once. |
| `npm run build` | Builds every page, in English and Italian, into `dist/`. Lists any untranslated string. |
| `npm run dev` | Site and API on http://localhost:8787 with local stand-ins for the database, Stripe, sign-in, file storage and email. No keys needed. |
| `npm test` | 41 automated tests against a real local Postgres. |
| `npm run check` | Design check: values outside `tokens.css`, shadows, gradients, radii, typed logo, orange buttons per view. |
| `npm run walk` | Walks the shop, the account area and the admin in a browser; screenshots in `screenshots/`. |
| `npm run email:preview` | Writes the order emails as HTML and text into `email-previews/`. |
| `npm run seed` | Loads `data/products.seed.json` into Supabase. Keeps live stock unless `-- --reset-stock`. |
| `npm run assets` | Re-exports fonts, logo PNGs and favicons from `brand/nova-logo.svg`. |
| `npm run bundle:check` | Checks that the Worker bundles, without deploying. |

## Where things are

| Path | Content |
|---|---|
| `config/site.mjs` | Company details (TODO), languages, regions, shipping rates, email addresses |
| `data/products.seed.json` | The catalogue, in English and Italian. **Placeholder products and prices.** |
| `locales/en.json`, `locales/it.json` | Every piece of interface, page and email text. Italian is a first draft. |
| `src/pages.mjs`, `src/pages-account.mjs`, `src/lib/layout.mjs` | Page templates and the shared header, footer, cookie banner |
| `src/static/css/tokens.css` | The only file with colours, sizes and spacing values |
| `src/static/js/` | Small browser modules: cart, product, checkout, account, set-up, admin |
| `worker/api.js` | Prices, checkout, the Stripe webhook, sign-in |
| `worker/account.js` | Sign-up, one-time links, Google sign-in, account area, tracking, newsletter |
| `worker/fulfilment.js` | Admin tools, website set-up and review, plans, scheduled emails |
| `supabase/migrations/` | Database schema, row-level security and the `api_*` functions (run in order) |
| `tests/`, `scripts/` | Tests, build, local services, design check, browser walk |
| `index.html`, `2index.html`, `about.html`, `staging-worker.js` | The old site, kept untouched. `index.html` is still what GitHub Pages serves in production. |

To change a product: edit `data/products.seed.json`, run `npm run seed`, then `npm run build`. Prices shown at checkout always come from the database.

## What phase 2 added

- **Accounts:** sign-up with email confirmation, password sign-in, one-time sign-in link, password reset, **Sign in with Google**. Apple sign-in is built but switched off (`APPLE_SIGN_IN`), because it needs the paid Apple Developer Program.
- **Account area:** orders with status and tracking, order detail with invoice and "Reorder", addresses, company details, email preferences, change email or password, download my data, delete my account. Guest orders attach to the account once the same email is verified. The browser cart is merged into the account on sign-in.
- **Track my order** (`/track/`): order number plus email, rate-limited, no address shown.
- **Website orders:** after payment the buyer gets a signed link to a set-up form (texts, domain, logo and photo uploads into a private bucket). You move the order to "in set-up" and "ready for review" with a preview link; the buyer approves or asks for changes.
- **Plans:** monthly or yearly subscriptions through Stripe for the personalised NFC tag and website management. They need a verified account. "Manage plan" opens Stripe's customer portal. Renewals, failed payments and cancellations are emailed.
- **Emails:** shipped, delivered and review request, refund, payment pending or failed, set-up request and reminder, ready for review, back in stock, invoice, plan emails, account emails, newsletter confirmation, abandoned cart. All in English and Italian.
- **Newsletter:** footer sign-up and an opt-in at sign-up; double opt-in; one-click unsubscribe. Confirmed subscribers sync to Brevo once `BREVO_API_KEY` is set.
- **Abandoned cart:** two emails (after 1 hour and 24 hours) only to buyers who ticked the news box, using Stripe's recovery link; signed-in customers who allowed cart reminders get the same.
- **Admin:** order detail with addresses, VAT ID, Stripe link, set-up answers and files, status change, tracking, internal notes, status history and email log with "Resend"; stock page; CSV export for the accountant; two-step sign-in (authenticator app) for the admin.
- **Italian** under `/it/`, with a language switcher that keeps you on the same page and a small dismissible suggestion (never a redirect). **Russian** is a placeholder in the switcher only; MIR, Yandex Pay and SBP are shown as "coming soon" in the cart.

## Setting up Supabase (steps for you)

Project: `https://vpjjnmzqijxqcfkcrcmz.supabase.co` (EU region assumed; check it is Frankfurt).

1. **SQL editor:** run `supabase/migrations/0001_init.sql`, then `0002_accounts_fulfilment.sql`.
2. **Storage:** create a **private** bucket named `setup`.
3. **Authentication > URL Configuration:** Site URL `https://staging.novaporto.eu`; Redirect URLs `https://staging.novaporto.eu/api/auth/callback` and `http://localhost:8787/api/auth/callback`.
4. **Google:** in Google Cloud, the OAuth client's authorised redirect URI must be `https://vpjjnmzqijxqcfkcrcmz.supabase.co/auth/v1/callback`. Enter the client ID and secret under Authentication > Providers > Google (it already shows as on).
5. **Admin:** sign up on the site, then in the SQL editor: `insert into public.profiles (id, role) values ('<your user id>', 'admin') on conflict (id) do update set role = 'admin';` After your first sign-in, set `ADMIN_REQUIRE_MFA = "true"` in `wrangler.toml`; the next admin sign-in asks you to add the key to an authenticator app.
6. **Emails:** the site sends sign-up, sign-in-link and reset emails itself through Resend, so Supabase's own emails are not used. Until there is a Resend key, nobody can confirm an email address; Google sign-in works without it.
7. **Seed:** `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed`. Keep the service role key out of chats and committed files.

## Setting up staging (steps for you)

Nothing below has been done. Do not change MX, SPF, DKIM, DMARC or autodiscover records at any step.

1. **Stripe (test mode).**
   - Copy the test secret key.
   - Add a webhook endpoint `https://staging.novaporto.eu/api/stripe/webhook` with these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`. Copy its signing secret.
   - Settings > Public details: set the Terms of service URL (`/legal/terms-of-sale/`). Checkout refuses to start without it.
   - Settings > Billing > Customer portal: switch it on, allow card updates, invoice downloads and cancellation at the end of the period.
   - Switch on Stripe Tax and add your tax registrations. I have not guessed any.
   - Payment methods are not listed in code. Switch on cards, Apple Pay, Google Pay, Link, and later SEPA Debit, Klarna or PayPal. With hosted Checkout, Apple Pay and Google Pay need no domain registration; they would if we later embed Stripe Elements.
   - Branding: upload `src/static/brand/nova-logo-ink@2x.png`, brand colour `#101418`, accent `#f2500f`, button radius 4px, a sans-serif font.
2. **Resend.** Add the domain `mail.novaporto.eu`; add its DNS records by hand in Cloudflare (that subdomain only). Create `hello@`, `orders@`, `invoices@` in Microsoft 365, because replies go there.
3. **Turnstile.** Create a widget for `staging.novaporto.eu` and `novaporto.eu`.
4. **Secrets.** For each name in `.env.example`: `npx wrangler secret put NAME --env staging`. `LINK_SIGNING_SECRET` is any long random string.
5. **Deploy:** `npm run deploy:staging`. This replaces what staging shows now.

## Adding a language

1. Add one line to `languages` in `config/site.mjs` (code, prefix, locale, flag).
2. Add `locales/<code>.json`. Missing strings fall back to English and are listed by the build.
3. Add the translated product text under `translations` in the seed file.
4. Import the locale in `worker/email.js` so emails use it.

Russian is prepared as a placeholder (`languageSoon` in `config/site.mjs`). When it is added, prices are shown in roubles from a separate RUB price list (`currency: "RUB"` price breaks), and Barlow and Barlow Condensed need a companion font with Cyrillic letters.

## What was tested, and what was not

**Passed locally:** build (81 pages), design check, Worker bundle, 41 automated tests, and the browser walk at four widths plus keyboard-only use. The tests cover price breaks, cart validation, order numbers, webhook signature and replay, duplicate webhooks, stock under concurrent checkouts, refunds, refused regions, a tampered price, row-level security, sign-up and one-time links, Google sign-in with PKCE, order visibility between accounts, tracking, addresses and deletion, admin status rules, stock and back-in-stock emails, CSV export, the website set-up flow with signed links and uploads, plans and their webhook events, newsletter double opt-in, and the scheduled emails.

**Not tested yet, because it needs your accounts:** anything against real Stripe (cards, 3D Secure, subscriptions with test clocks, Stripe Tax, invoices, the customer portal), real Supabase Auth and Storage, real Google sign-in, real email delivery and rendering in Outlook, Gmail and Apple Mail, Turnstile with real keys, the Brevo sync. Apple Pay needs a real device.

## Values you must confirm (`TODO`)

- Company legal name, address, VAT number (`config/site.mjs`)
- Every product, price, stock level, tax code, HS code and origin (`data/products.seed.json`), including the prices I chose: personalised NFC tag EUR 29 one-off, EUR 4.90 a month or EUR 49 a year; website management EUR 190 one-off, EUR 39 a month or EUR 390 a year
- Shipping rate (EUR 9.00) and delivery time, 3 to 7 working days (`config/site.mjs`)
- Returns, withdrawal, terms and privacy text, with a lawyer (`locales/*.json`, under `docs`)
- The Italian text, by a native speaker
- Demo links for the website products

## Known gaps

- Apple sign-in is off until you join the Apple Developer Program.
- The Russia region (RUB prices, MIR, Yandex Pay, SBP through a Russian acquirer) is not built; only placeholders exist.
- Three sample photos are from Wikimedia Commons (`src/static/img/samples/CREDITS.md`). Replace them.
- The social share image is still the old dark one.

## Go-live checklist (draft)

1. Register the company; fill in the company details.
2. Stripe: activate the account, switch on payment methods, Tax, Radar and the customer portal; add the live webhook.
3. Supabase project in the EU region, migrations run, `setup` bucket created, admin user with two-step sign-in.
4. Set production secrets.
5. Add the email provider's DNS records without touching the existing mail records.
6. Move production hosting from GitHub Pages to the Worker (add the route in `wrangler.toml`).
7. Make one real payment and refund it.
8. Set `SHOP_LIVE=true`.
