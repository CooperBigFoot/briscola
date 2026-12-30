# Vision: In-App Player Feedback & GitHub Repository Link

## 1. Desired Outcome and Why It Matters

**Briscola!** is live and deployed for casual, zero-auth play. Because most live players do not have (or do not want to log into) a GitHub account just to report a bug or suggest an improvement, add a lightweight, bilingual (IT/EN) in-app feedback modal backed privately by the existing Cloudflare D1 database (`briscola-db`). Alongside it, surface a direct link to the public GitHub repository (`https://github.com/CooperBigFoot/briscola`) so curious or technical players can inspect the source or open a GitHub issue directly.

This is a standalone vision with no associated GitHub discussion issue.

---

## 2. Repository Facts

- **Repository:** `https://github.com/CooperBigFoot/briscola` (public, default branch `main`, GitHub Issues enabled).
- **Backend stack:** Cloudflare Worker (`src/worker/index.ts`, `src/worker/db.ts`, `src/worker/env.ts`) + D1 database `briscola-db` (`wrangler.jsonc`, `migrations/0001_initial.sql`). `wrangler.jsonc` routes `/api/*` through the Worker via `run_worker_first`.
- **Existing Worker utilities:** `src/worker/db.ts` already provides `sha256Hex()`. `src/worker/index.ts` authenticates guest sessions via `extractBearerToken()` + `getProfileByToken()`, and `src/web/App.tsx` auto-provisions guest sessions on startup via `ensureGuestSession()`.
- **Existing UI surfaces:**
  - `src/web/components/LandingView.tsx` renders a `.secondary-links` row (currently `Leaderboard` and `Rules`, styled with `.poster-link`, wrapping and centering on mobile in `src/web/styles.css`).
  - `src/web/components/GameTable.tsx` renders a compact top-right hamburger menu popover (`.table-menu-popover`) currently containing the language toggle, `Rules`, and `Leave`.
  - Existing modals (`RulesModal.tsx`, `ProfileModal.tsx`, `SoloSetupModal.tsx`) use `.modal-backdrop` / `.modal-card` and overlay the active screen without leaving a room or disconnecting active WebSockets.
- **Localization:** Bilingual Italian (`src/shared/i18n/it.ts`) and English (`src/shared/i18n/en.ts`), with key parity enforced by `tests/shared/i18n.test.ts`.
- **Scripts in `package.json`:** `typecheck`, `test`, `build`, `db:migrate:local`, `db:migrate:remote`, and `deploy`.
- **Worker test harness:** `tests/worker/test-harness.ts` (`createTestD1`) currently loads only `migrations/0001_initial.sql`; adding a second migration will require updating the harness to apply all SQL migrations in `migrations/` in order.

---

## 3. Settled Decisions

### Storage, API, and Maintainer Access
- **Private D1 storage:** Add a new SQL migration in `migrations/` (following `0001_initial.sql`) that creates a private `feedback` table in `briscola-db`.
- **Worker endpoint (`POST /api/feedback`):** Validate the payload, enforce spam/rate-limit guards, and persist submissions into D1.
- **CLI inspection helper:** Add an `npm run feedback:list` script in `package.json` wrapping `wrangler d1 execute briscola-db --remote` so the maintainer can review recent submissions from the terminal with zero external secrets or services.

### UI Placement
- **Landing page (`LandingView.tsx`):** Add **Feedback** (opens the feedback modal) and **GitHub** (external link to `https://github.com/CooperBigFoot/briscola`, opening in a new tab with `target="_blank" rel="noopener noreferrer"`) to `.secondary-links` alongside `Leaderboard` and `Rules`.
- **In-game menu (`GameTable.tsx`):** Add **Feedback** inside `.table-menu-popover` so players can report a bug mid-match without leaving the table or disconnecting their WebSocket. Turn timers in online matches continue running normally while the modal is open (matching `RulesModal` behavior).
- **Inside the Feedback modal:** Include a subtle secondary link for developers/technical players pointing to `https://github.com/CooperBigFoot/briscola/issues/new` (`target="_blank" rel="noopener noreferrer"`).

### Form Fields and Automatic Context
- **Category:** Selectable category (`Bug` / `Suggestion` / `Other`, localized in IT and EN).
- **Message (required):** Free-text field, trimmed, bounded to a sensible range (e.g., 5–2,000 characters).
- **Contact (optional):** Short free-text field (e.g., handle or email if the player wants a reply, max 120 characters).
- **Automatic non-sensitive diagnostic context:** Captured automatically on submit without requiring user input:
  - Current screen/route and active locale (`it` / `en`).
  - Guest `profileId` and `nickname` (resolved authoritatively on the server via `getProfileByToken()` when a valid bearer token is present — never trusted from the client payload).
  - Viewport dimensions and browser user agent.
  - When submitted from an active game table: game mode (`solo`, `private`, or `ranked`), room code (if online), and current game phase.

### Built-In Spam and Abuse Protection
- **Hidden honeypot field:** Submissions that populate the hidden field are silently accepted as a 2xx no-op without inserting a row into D1.
- **Strict server-side validation:** Enforce allowed categories, required trimmed message length bounds, optional contact length cap, and bounded/sanitized diagnostic metadata.
- **D1-backed rate limiting:** Always enforce an hourly submission limit by hashed client IP (e.g., max 5 submissions per hour), and also enforce the limit by guest `profileId` when authenticated — returning HTTP `429` with a clear localized error message in the modal if either limit is exceeded (preventing bypass via minting fresh guest profiles).
- **Resilient identity handling:** Associate the submission with the guest profile when a valid bearer token is present, but do not block legitimate players if guest session bootstrap has not finished yet — fall back cleanly to hashed-IP rate limiting.

---

## 4. Scope Boundaries and Explicit Exclusions

- **No public feedback viewer or admin web UI** — submissions stay private in D1.
- **No GitHub API integration** — the Worker does not open GitHub issues and requires no GitHub PAT secret.
- **No external push notifications or webhooks** (Discord, Slack, email, ntfy) in this change.
- **No Cloudflare Turnstile** or third-party CAPTCHA/bot widgets.
- **No screenshot uploads** or full game-state / hand-history dumps.
- **No additions to `TopBar.tsx`** — keep the global top bar focused on Profile, Sound, and IT/EN.

---

## 5. Constraints and Privacy Boundaries

- **Never capture auth secrets:** Bearer tokens and profile transfer codes must never be included in feedback payloads, diagnostic context, or D1 rows.
- **Never store raw client IPs:** Hash client IP addresses (e.g., `CF-Connecting-IP` via SHA-256) before storing or querying for rate limiting.
- **Bilingual parity:** Every new user-facing string (link labels, modal headings, categories, placeholders, validation/rate-limit/network errors, confirmation state, ARIA labels) must be added to both `src/shared/i18n/it.ts` and `src/shared/i18n/en.ts` and pass `tests/shared/i18n.test.ts`.
- **Visual consistency:** Match the existing 1930s rubber-hose / vintage paper styling in `src/web/styles.css` (`.poster-link`, `.modal-backdrop`, `.modal-card`) and ensure `.secondary-links` wraps cleanly on narrow mobile viewports.
- **Production rollout note:** Deploying this change requires applying the new D1 migration (`npm run db:migrate:remote`) before or alongside `npm run deploy`.

---

## 6. Externally Observable Evidence of Success

1. **Database migration & CLI helper:** `npm run db:migrate:local` applies cleanly on top of `0001_initial.sql`; `npm run feedback:list` is configured to query recent feedback submissions from `briscola-db`.
2. **Backend behavior verified by automated tests:**
   - Valid `POST /api/feedback` stores category, message, optional contact, profile link (when authenticated), hashed IP, and sanitized context in D1.
   - Anonymous submissions (missing/invalid bearer token) still succeed using hashed-IP rate limiting rather than failing with `401`.
   - Invalid categories, empty/too-short/too-long messages, and overly long contact strings return `400`.
   - Populated honeypot field does not write to D1.
   - Exceeding the hourly submission limit per profile or per IP hash returns `429`.
   - No auth token, transfer code, or raw IP is persisted.
3. **Frontend & i18n behavior verified:**
   - Landing page displays `Feedback` and `GitHub` links in `.secondary-links`; `GitHub` opens `https://github.com/CooperBigFoot/briscola` in a new tab (`rel="noopener noreferrer"`).
   - Active game table hamburger menu includes `Feedback`, opening the modal over the table without leaving the match or closing the room socket.
   - Feedback modal lets the player choose a category, enter a message (and optional contact), submit to `/api/feedback`, see a localized confirmation or error state, and optionally jump to `https://github.com/CooperBigFoot/briscola/issues/new`.
   - Both Italian and English locales have full parity and zero missing keys.
4. **Repository checks pass:** `npm run typecheck`, `npm test`, and `npm run build` succeed cleanly.

---

## 7. Open to Implementation

The implementing agent has full discretion over reversible technical details, including:
- Exact SQL column names, indexes, and JSON structure for the `context` column in the new D1 migration.
- Exact modal micro-interactions (character counter, post-submit confirmation layout, subtle GitHub icon treatment on `.poster-link`).
- Exact SQL query formatting and row limit used by `npm run feedback:list`.
- Exact IP-hashing fallback when `CF-Connecting-IP` is absent in local dev/tests, and exact rate-limit query/index structure.
