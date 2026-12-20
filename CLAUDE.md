# Wedding Website — Project Context for Claude

## What this project is
A bilingual (PT default / EN secondary), guest-personalized wedding website for an outdoor celebration in Brasília, Brasil. Every section is fully customizable through `src/content.config.ts` — never hardcode wedding details elsewhere.

## Stack
- **Frontend**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS + custom wildflower SVG decorations
- **i18n**: i18next + react-i18next (PT/EN)
- **Data/API**: Google Sheets (5 tabs; Cards added for gift cards) + Google Apps Script Web App
- **Email**: Apps Script → Gmail (500/day free)
- **PIX QR**: custom EMV payload builder (`src/utils/pix.ts`) + react-qrcode-logo
- **Linting/Formatting**: ESLint 9 (flat config) + Prettier
- **Hosting**: GitHub Pages + custom domain (GitHub Actions CI/CD)

## Architecture decisions
- **No server**: All persistence via Google Sheets + Apps Script. The frontend calls the Apps Script URL directly.
- **Guest personalization**: URL param `?g=GUESTID` auto-loads guest profile. Each invitation also has its own address, its groupName or displayName with only letters and digits (`/tiaitala`, `/luanaeleo`, `/luanaleo`); it opens straight on that invitation (`slugFromPath` in `useGuest.ts`). The deploy gives each address its own copy of the page (`scripts/guest-pages.mjs`, so links answer 200 with a preview); one added since opens through `404.html`. Fallback: name entry screen, exact match on the invitation's name, the group name only (case, accents, "&"/"e"/"and" and name order ignored; no partial matches, no single guest's name).
- **PIX payments**: Client-side QR generation from the PIX EMV spec. One PIX key for all gifts, per-cota amounts.
- **How guests pay follows the language**: Portuguese → PIX (prices in R$); English → euros (prices in €, from the fixed `CONFIG.euro.eurPerBrl` rate, each cota rounded to whole euros, `src/utils/euro.ts`), with a PayPal.Me link (amount filled in) or the couple's Revolut.Me page. No switching midway; English falls back to PIX when no euro way is set up. All are paid outside the site: "Já paguei" (asked twice) → e-mail → card. No bank account details are shown. The usernames are env vars (the repo is public): `VITE_PAYPAL_ME`, `VITE_REVOLUT_ME`.
- **Gift model**: Gift catalog (gifts + cotas + prices) lives in `src/content.config.ts` and is baked into the bundle. The Sheet only stores state. Cota availability is derived from the Orders tab — a cotaId appearing in any Orders row marks that cota as sold. A guest can buy multiple cotas at once.
- **No credit card / no cloud costs**: Firebase rejected in favor of Google Sheets + Apps Script (100% free, no account needed beyond Google).

## Google Sheets tabs
1. **Guests** — guestId, groupName, language, attendees (comma-sep), displayName (optional, how the site greets them and names them on the invitation; blank → groupName), padrinhos (the invitation's padrinhos by name, comma-separated, e.g. "Alice, Laura": they get the padrinhos' manual, made out to them; TRUE = all attendees), genero (optional F/M: the Portuguese "convidado/a" for one guest, "convidados/as" for a group, F only when all women; blank → "convidado(a)" / "convidados")
2. **RSVPs** — timestamp, guestId, groupName, attendeesJson, menuChoicesJson, songRequest, message
3. **Orders** — timestamp, guestId, groupName, guestEmail, giftId, giftName, selectedCotas, totalPrice (always BRL), cardMessage, paymentMethod (pix/paypalme/revolut), currency (BRL, or EUR for the euro ways), amountPaid, paymentRef (unused; held PayPal capture IDs), mailedAt (when the gift's mails went; never twice)
4. **Cards** — timestamp, guestId, groupName, giftName, theme, from, message (the card a guest writes after buying a gift)

The gift catalog is NOT in the Sheet — it lives in `src/content.config.ts`. Availability is derived from which cotaIds appear in the `selectedCotas` column of the Orders tab.

## Apps Script endpoints

The Web App is open to the internet, so `Code.gs` trusts nothing in a request: every write needs a `guestId` on the Guests tab and is rate-limited per guest (CacheService); texts are cut to size; anything written to a sheet that would read as a formula (`= + - @`) is stored as text; e-mail addresses must be one plain address; a card or `finishPurchase` needs the guest's own order whose mails haven't gone; an RSVP answers only for the invitation's people; errors returned are generic (details go to the log). Writes answer `{ success, code? }` (`sold`, `limit`, `email`, `guest`, `order`, `mailed`, `invalid`), and the site shows each in its own words.

- `GET ?action=getGuest&id=X` or `?action=getGuest&name=X` (exact normalized match, see `nameKey` in Code.gs)
- `GET ?action=getGuest&slug=X` — the invitation's address (`slugKey` in Code.gs: lower case, no accents, letters and digits of groupName or displayName)
- `GET ?action=guestLinks&token=` — every address, for the deploy (`PHOTO_SYNC_TOKEN`)
- `GET ?action=getSoldCotas` — returns `{ sold: string[] }` of cotaIds present in Orders
- `POST {action:'purchaseGift', guestId, giftId, giftName, selectedCotaIds, selectedCotaLabels, totalPrice, guestEmail, cardMessage, paymentMethod?, amountEur?, deferEmail?}` — `paymentMethod` is `pix` (default), `paypalme` or `revolut` (the last two need `amountEur`); `deferEmail` holds the mails until `submitCard` (with `completePurchase`) or `finishPurchase`
- `POST {action:'submitCard', guestId, giftName, theme, from, message, completePurchase?, selectedCotaLabels?, cardImage?}` — stores the card (Cards tab, its image archived in Drive); with `completePurchase` sends the gift's held mails with the card in them
- `POST {action:'finishPurchase', guestId, giftName, selectedCotaLabels}` — the guest left the card step without a card: sends the held mails as they are
- `POST {action:'submitRSVP', guestId, attendeesJson, menuChoicesJson, songRequest, message}`

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start local dev server on :5173 |
| `npm test` | Unit tests (Vitest), incl. `apps-script/Code.gs` run in a sandbox, plus two read-only calls to the live Web App when `VITE_APPSCRIPT_URL` is set |
| `npm run test:e2e` | Only the live Web App checks; run after `backend:deploy` |
| `npm run typecheck` | TypeScript type check (no emit) |
| `npm run lint` | ESLint — TypeScript + React hooks rules |
| `npm run format` | Prettier — auto-format `src/**/*.{ts,tsx,css}` |
| `npm run format:check` | Prettier — check formatting (used in CI) |
| `npm run release` | Full quality gate: typecheck + lint + format:check + build |
| `npm run build` | Production build to `dist/` |
| `npm run generate-qr` | Generate per-guest invitation QR PNGs (requires `qrcode` package) |
| `npm run photos:sync` | Copy guest photos from Drive into `public/guest-photos/` (gitignored) for local dev |
| `npm run backend:pull` | Diff the live Apps Script project against `apps-script/` (never writes to the repo) |
| `npm run backend:push` | Push `apps-script/Code.gs` + manifest to the Apps Script project with clasp |
| `npm run backend:deploy` | Push and publish a new version on the existing Web App deployment (same URL) |

## CI / CD

- **`.github/workflows/ci.yml`** — Runs `typecheck`, `lint`, `format:check` and `npm test` on every push and every PR.
- **`.github/workflows/deploy.yml`** — Runs `npm run release` (full quality gate) then deploys to GitHub Pages on push to `main`. Injects `VITE_APPSCRIPT_URL` from GitHub Actions secrets so the Apps Script URL stays out of source.

## Environment variables

- `VITE_APPSCRIPT_URL` — the deployed Apps Script `/exec` URL. Required for the backend to work.
  - **Local dev**: copy `.env.example` → `.env.local` (gitignored) and fill it in.
  - **Prod**: set as a GitHub Actions repository secret with the same name.
  - If missing, `CONFIG.appScriptUrl` falls back to a placeholder and `getGifts()` serves `CONFIG.gifts` directly (useful for offline UI preview).
- `VITE_PIX_KEY` — the PIX key (kept out of the public repo like the ones below; without it the PIX QR can't be paid).
- `VITE_PAYPAL_ME`, `VITE_REVOLUT_ME` — the PayPal.Me and Revolut.Me usernames for paying in euros. Kept out of the public repo: `.env.local` locally, GitHub Actions secrets for the live site. An empty one hides its way.

## Security notes

- The built page carries a Content-Security-Policy, a referrer policy and `noindex` (added in `vite.config.ts`, build only). A new external source (an embed, a CDN, an API) must be added to the CSP there, or it is blocked.
- Account details and keys are never in the repo (it is public): env vars / GitHub secrets for the site, Script Properties for the Apps Script.
- Guest IDs in the invitation links should be random and long (not `r01`, `r02`…): anyone who guesses one sees that invitation.

## Git workflow

**Never push directly to `main`.** All changes go through a PR.

1. Create a feature branch: `git checkout -b feat/short-description`
2. Make commits on that branch
3. Run `npm run release` locally to verify everything passes
4. Push the branch: `git push -u origin feat/short-description`
5. Open a PR: `gh pr create ...`
6. CI runs automatically — merge once it passes
7. The deploy workflow triggers on merge to `main`

Group related changes in the same PR. Unrelated changes (e.g. content updates vs. new features) go in separate branches and PRs.

## Code style

- No semicolons, single quotes, 2-space indent, 100-char print width (enforced by Prettier).
- ESLint enforces TypeScript strict rules + React hooks rules.
- TypeScript `noUnusedLocals` / `noUnusedParameters` enforced via `tsconfig.app.json`.

## Key files
| File | Purpose |
|---|---|
| `src/content.config.ts` | ALL wedding content — edit this to customize |
| `src/api/sheets.ts` | All fetch calls to Apps Script |
| `src/hooks/useGuest.ts` | Guest lookup, URL param, localStorage cache |
| `src/hooks/useGifts.ts` | Gift list + availability polling |
| `src/utils/pix.ts` | PIX QR payload builder |
| `src/i18n/pt.json` | Portuguese translations |
| `src/i18n/en.json` | English translations |
| `apps-script/Code.gs` | Google Apps Script source, pushed with clasp — see `apps-script/README.md`. `SHEET_ID` and couple emails are Script Properties, never in code |
| `scripts/generate-qr-codes.ts` | Generates per-guest invitation QR PNGs |

## Color palette
| Hex | Name | Usage |
|---|---|---|
| `#F5D1B2` | Warm Peach | Page backgrounds, cards |
| `#AA9DA9` | Muted Mauve | Secondary text, subtle borders |
| `#ADB897` | Sage Green | Section backgrounds, nature accents |
| `#4E784F` | Forest Green | Primary headings, CTA buttons |
| `#DC8000` | Amber | Gift prices, PIX button, highlights |
| `#DFB100` | Gold | Countdown numbers, accent stars |

## Theme
Outdoor celebration, wildflowers, delicate and natural. Use SVG wildflower illustrations (in `src/components/ui/WildflowerDecor.tsx`) as section dividers and hero overlays.

## Content to fill in (all in content.config.ts)
- Couple's names, wedding date, time, venue, address, dress code
- PIX key (CPF / phone / email / random key): the `VITE_PIX_KEY` env var, not the config
- Apps Script Web App URL (after deploying Code.gs)
- Gift list with cotas
- City guide: hotels, transport, restaurants
- Dinner menu options
- RSVP deadline
- Padrinhos' manual (`padrinhos`): the three panels' copy, then `published: true` (until then it shows only in `npm run dev`)

## Guest photos
Guest photos are NOT in the repo (it's public). They live in Google Drive: a folder whose ID is the `GUEST_PHOTOS_FOLDER_ID` Script Property, shared "anyone with the link", with one subfolder per guest named by `guestId`. `getGuest` lists that subfolder and returns `photos` (Drive image URLs, file-name order); they open the welcome carousel. The deploy (`scripts/sync-guest-photos.mjs`, daily + on merge) copies every photo into `dist/guest-photos/<driveFileId>.jpg` via `?action=photoManifest&token=` (`PHOTO_SYNC_TOKEN`, Script Property + GitHub secret); the site shows that copy and falls back to Drive for newer photos. Drive alone rate-limits (429). `public/photos/` is only for the couple's own photos.
