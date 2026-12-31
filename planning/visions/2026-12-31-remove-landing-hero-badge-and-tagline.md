# Remove Landing Hero Badge and Tagline

## Outcome

Remove the self-promotional hero badge and tagline from the **Briscola!** landing page in both Italian and English, and deploy the updated app to production (`briscolaonline.app`).

The landing screen should follow *"show, not tell"*: instead of announcing that the game is free, ad-free, requires no signup, and uses classic cards, the clean poster, logo, Moka mascot holding cards, and immediate zero-friction Play buttons should speak for themselves.

## Repository Context

Verified against `main` (`72e5429`):

- **Landing component (`src/web/components/LandingView.tsx`):** Inside `.landing-poster > .hero-copy`, the hero currently renders:
  - `<span className="hero-badge">{t(locale, "landing.badge")}</span>`
  - `<img className="hero-logo" src="/art/logo-briscola.webp" alt={t(locale, "brand.name")} />`
  - `<p className="hero-tagline">{t(locale, "brand.tagline")}</p>`
  - Followed by `.action-stack` (Quick Match, Play with Friends, Solo vs. AI) and `.secondary-links` (Leaderboard, Rules, Feedback, GitHub).
- **Translations (`src/shared/i18n/it.ts`, `src/shared/i18n/en.ts`):**
  - `brand.tagline`: `"Gratis, senza pubblicità, con le carte di una volta."` (IT) / `"Free, ad-free, with classic rubber-hose Italian cards."` (EN)
  - `landing.badge`: `"Zero pubblicità · Zero account obbligatorio"` (IT) / `"Zero ads · No signup required"` (EN)
  - Neither key is referenced anywhere else in `src/` or `tests/`.
- **Styles (`src/web/styles.css`):**
  - Desktop rules for `.hero-badge` (lines 219–232) and `.hero-tagline` (lines 241–250) flank `.hero-logo` (lines 234–239) in the landing section, with matching mobile overrides under `@media (max-width: 780px)` (`.hero-badge` lines 1740–1744, `.hero-logo` lines 1746–1749, `.hero-tagline` lines 1751–1753).
  - `.hero-copy` uses a vertical flex stack (`gap: 14px` on desktop, centered `gap: 8px` on mobile) and `.action-stack` adds `margin-top: 4px`.
- **Tests:**
  - `tests/shared/i18n.test.ts` asserts identical translation keys between `it` and `en`.
  - Existing jsdom + `@testing-library/react` component tests live in `tests/web/` (`feedback-ui.test.tsx`, `topbar-popovers.test.tsx`).
  - `tests/e2e/verify-app.mjs` does not assert on `landing.badge` or `brand.tagline`.
- **Deployment (`package.json`, `wrangler.jsonc`):**
  - `npm run deploy` runs `npm run build && wrangler deploy`.
  - `wrangler.jsonc` deploys the `briscola` Worker with `./dist/client` assets on `briscolaonline.app` and `www.briscolaonline.app`. No D1 migrations are needed.

## Settled Decisions

1. **Pure removal on the landing page:** Remove both `<span className="hero-badge">` (`landing.badge`) and `<p className="hero-tagline">` (`brand.tagline`) in both Italian and English. Do not add replacement copy or new visual elements; the logo leads directly into `.action-stack` and `.secondary-links`, paired with the existing Moka illustration.
2. **Remove dead keys and CSS:** Delete the now-unused `landing.badge` and `brand.tagline` entries from both `src/shared/i18n/it.ts` and `src/shared/i18n/en.ts` (preserving key parity), and remove the unused `.hero-badge` and `.hero-tagline` rules (both desktop and mobile) from `src/web/styles.css`.
3. **Maintain poster visual balance:** Inspect desktop and mobile (`<= 780px`) layouts after removal and fine-tune hero spacing/alignment if needed so the poster remains balanced with no awkward gaps or horizontal overflow.
4. **Landing UI only for copy changes:** Leave off-page discovery surfaces untouched—specifically `index.html` (`<title>`, SEO/Open Graph/Twitter meta descriptions, JSON-LD, `<noscript>`), `public/og-card.png`, `README.md`, and `package.json`. Search snippets and link previews still benefit from factual cues before a visitor opens the app.
5. **Production deployment is in scope:** Deploy the merged change to Cloudflare Workers (`npm run deploy`) and verify the live site at `https://briscolaonline.app/`.

## Scope & Exclusions

In scope:
- Removing the hero badge and tagline from `src/web/components/LandingView.tsx`.
- Removing `landing.badge` and `brand.tagline` from `src/shared/i18n/it.ts` and `src/shared/i18n/en.ts`.
- Removing unused `.hero-badge` and `.hero-tagline` CSS rules and adjusting landing hero spacing if needed in `src/web/styles.css`.
- Adding/updating automated UI test coverage and verifying desktop and mobile layouts.
- Deploying the updated app to production (`briscolaonline.app`) and confirming the live deployment.

Explicitly out of scope:
- Rewriting `index.html` metadata, JSON-LD, or `<noscript>` copy.
- Editing or regenerating `public/og-card.png`.
- Editing `README.md` or `package.json` descriptions.
- Adding new hero artwork, interactive card previews, or replacement taglines.
- Changing any other landing CTA labels, subtitles, or bottom links.

## Observable Evidence of Success

- **Landing UI (IT and EN):** Rendering `LandingView` in Italian and English shows the **Briscola!** logo, all three CTA cards, secondary links, and the Moka illustration, with neither the badge nor tagline elements/copy present.
- **Automated verification:** `npm run typecheck`, `npm test` (including `tests/shared/i18n.test.ts` key parity and landing view test coverage), and `npm run build` all pass cleanly.
- **Responsive layout:** Desktop and mobile (`<= 780px`, e.g., 375×667) renders of the landing poster look balanced with zero horizontal overflow.
- **Live production verification:** `npm run deploy` succeeds and the live app at `https://briscolaonline.app/` serves the updated landing page without the removed badge or tagline.

## Implementation Discretion

Reversible details left to the implementing agent:
- Exact spacing or gap tweaks between `.hero-logo`, `.action-stack`, and `.hero-visual` (if any are needed for desktop/mobile visual balance).
- Whether landing view tests live in a new `tests/web/` test file or alongside existing web component tests.
- Exact method used to verify the live deployed site at `https://briscolaonline.app/` (e.g., headless browser check or verifying the live rendered landing page/bundle).
