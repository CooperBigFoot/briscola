# Vision: **Briscola!** — Free Online Briscola Web App

## 1. Desired Outcome and Why It Matters

Build **Briscola!**, a free, ad-free, ultra-clean online Briscola web app with unmistakable 1930s rubber-hose Italian visual charm (sibling aesthetic to [`CooperBigFoot/spell-ceck`](https://github.com/CooperBigFoot/spell-ceck)).

Existing Briscola apps and web portals suffer from dated UI, aggressive video ads, virtual-coin paywalls, toxic public chat, and high friction when friends just want to play a quick hand together. **Briscola!** addresses that gap directly: anyone on mobile or desktop opens the site with zero login wall and can immediately jump into a ranked 1v1 match, invite 1 or 3 friends via a single shareable link (optimized for WhatsApp/mobile), or practice against fair AI characters—hosted at **$0/month** on Cloudflare's free tier.

This is a standalone vision with no associated GitHub discussion issue.

---

## 2. Repository Facts and Transition Plan

* **Target repository:** `CooperBigFoot/briscola` (public, default branch `main`, pre-vision HEAD `9e4f87e3b3300e0057ddcf87a1475be630f39749`).
* **Existing contents on `main`:** An August 2024 prototype consisting of a Python `backend/` and SvelteKit `frontend/`, plus a committed `.DS_Store` and `.gitignore` (which currently ignores `frontend/static/cards/`).
* **Required repository transition at implementation start:** Preserve the August 2024 prototype intact by creating and pushing an `archive/2024-prototype` branch from the pre-vision commit (`9e4f87e3b3300e0057ddcf87a1475be630f39749`) before removing the old prototype directories (`backend/`, `frontend/`) on `main`. Retain `planning/visions/` on `main`, remove `.DS_Store`, and update `.gitignore` so the new harmonized card assets are tracked properly.
* **Local visual references available on the developer's machine:**
  * Aesthetic sibling repository: `/Users/nicolaslazaro/work/spell-ceck/` (warm paper/ivory palette, soft near-black ink lines and hard offset shadows, alpine teal and terracotta accents, 1930s rubber-hose mascot sensibility).
  * Five AI-generated Neapolitan rubber-hose reference PNGs in `/Users/nicolaslazaro/Downloads/`:
    * `Ten vintage Neapolitan denari cards.png` (`1555×1012`)
    * `Ten Vintage Neapolitan Coppe Cards.png` (`1555×1012`)
    * `Vintage Neapolitan Bastoni card sheet.png` (`1555×1012`)
    * `Ten vintage Neapolitan spade cards.png` (`1524×1032`)
    * `Cartoon horse card with four visible hooves.png` (corrected 4-hoof *Cavallo di Denari* replacing the 3-legged horse on the Denari sheet)
* **Deployment tooling:** The user has an active Cloudflare account and `wrangler` installed locally (`/opt/homebrew/bin/wrangler`).

---

## 3. Scope Boundaries and Explicit Exclusions

### In scope (v1)
1. **Harmonized Rubber-Hose Art & 40-Card Neapolitan Deck:** Corrected, visually uniform 40-card deck derived from the reference sheets, matching ornate card back, **Moka pot** landing hero mascot, 3 named rubber-hose AI characters (including **Gino** the Denari coin), vintage brush-script **`Briscola!`** logo, and clean UI icons.
2. **Core Briscola Rules Engine + Toggleable *Obbligo di briscola*:** Deterministic, shared TypeScript rules engine supporting classic 1v1 and 2v2 Briscola plus the toggleable *Obbligo di briscola* (*Must follow trump*) house rule.
3. **Three Play Modes:**
   * **1v1 Ranked Quick Match:** Elo-paired single-hand matches with instant Rematch and a transparent ~10s queue fallback prompt.
   * **Private Friend Rooms (1v1 & 4-player 2v2, human-only):** One-click shareable link, effortless 4-friend seating and team selection, host-selectable Single Hand or Best-of-3, *Obbligo di briscola* toggle, and *Show live score* toggle.
   * **Solo vs. AI (1v1, client-side):** Instant zero-latency play (using the shared TypeScript rules engine locally at $0 Worker quota) against 3 named rubber-hose bots (Easy / Medium / Hard) using strictly fair, non-peeking AI, with Single Hand vs. Best-of-3, *Obbligo di briscola*, and *Show live score* toggles.
4. **Server-Authoritative Online Play, Guest Identity & Leaderboards:** Authoritative realtime rooms, zero-auth guest identity (nickname + persistent browser token + optional transfer code), and Weekly + All-Time Elo leaderboards.
5. **Bilingual UI (Italian + English):** Auto-detected from browser locale with an instant toggle, backed by a lightweight i18n dictionary structured for easy Spanish (*Brisca*) and Croatian (*Briškula*) expansion later.
6. **Zero-Cost Cloudflare Deployment:** Full configuration and deployment on Cloudflare Workers with Static Assets (or Cloudflare Pages + Workers), SQLite-backed Durable Objects (with WebSocket Hibernation), and D1.

### Explicit exclusions (deferred past v1)
* **No 5-player *Briscola Chiamata*, 3-player mode, 2v2 AI, bot backfill in Private Rooms, or spectators** in v1.
* **No free-text chat** in v1 (quick rubber-hose emotes/expressions only, keeping tables cozy and moderation-free).
* **No ads, virtual-coin paywalls, or paid tiers.**
* **No mandatory sign-in or OAuth in v1** (though the profile schema must leave a clean path for optional OAuth linking later without breaking existing guest profiles).
* **No multi-deck regional selector in v1** (ship one signature harmonized rubber-hose Neapolitan deck while keeping the card rendering layer swappable for future decks).

---

## 4. Visual Identity, Layout, and Asset Harmonization

### Brand Aesthetic and Palette
Unify 1930s rubber-hose cartoon charm with crisp, flat, modern legibility (no glossy 3D effects, no dashboard clutter):

* **Landing / Lobby surface:** Warm vintage cream/paper (`#FAF4E6` / `#FBE8A6` / `#FAF9F2`) with thin near-black framing (`#191915`).
* **Game table surface:** Deep alpine teal felt (`#185653` / `#194946`) providing high contrast behind cream cards.
* **Card stock & highlights:** Warm ivory (`#FFF9EC`) with bold soft-black outlines (`#191915`) and crisp hard offset shadows.
* **Accents:** Terracotta (`#D97550` / vintage vermilion) for primary CTAs, emphasis underlines, and card-back motifs; warm gold/mustard for coins, crowns, and active turn highlights.
* **Branding & Mascot:**
  * **Landing hero:** Vintage brush-script **`Briscola!`** wordmark paired with the **rubber-hose Moka pot** mascot (wearing cartoon gloves and red shoes, fanning three Italian cards, with a puff of steam).
  * **Landing controls:** Clean, above-the-fold actions for **Quick Match (1v1)**, **Play with Friends (1v1 / 2v2)**, **Solo vs. AI**, **Leaderboard**, and **How to Play (`Come si gioca` / `Regole`)**, plus top-right **Sound** toggle and **IT / EN** language switcher.
  * **Game table layout:** Top-left cream `Briscola!` logo; top-right sound, settings, and emote controls; opponent hand(s) with rubber-hose character avatar and name ribbon (e.g., **Gino** the smiling Denari coin) across the top (and clean N/S/E/W seating with clear partner color/badge cues in 2v2); left-side stacked ornate red-and-cream facedown deck with the revealed trump (*briscola*) card peeking horizontally underneath; center played trick area with an italic serif turn prompt (`— Tocca a te —` / `— Your turn —`); and bottom player's 3-card hand sized for effortless mobile portrait tapping.
  * **Share previews:** Matching favicon and OpenGraph preview card featuring the Moka pot mascot and `Briscola!` branding so WhatsApp and social invite links look inviting.

### Harmonizing the 40-Card Deck (Critical Quality Bar)
The 5 PNG reference files in `~/Downloads` are AI-generated inspiration sheets and are **not visually uniform as-is** (paper tint, corner rounding, ink thickness, and pip faces vary slightly across cards, and the Denari sheet's *Cavallo* has a 3-legged anatomy glitch). The implementing agent must **correct and harmonize** them into a single cohesive deck:

* **Uniform framing:** Every card shares identical aspect ratio, corner radius, warm ivory card face, subtle border/margin alignment, and crisp ink contrast.
* **Asset reuse for pip consistency:** Extract/reconstruct canonical suit pip symbols (smiling Denari coin, smiling Coppe chalice, smiling Bastoni club, clean Spade sword) and reuse them consistently across pip cards `2–7` where appropriate, while preserving iconic Neapolitan card features (winged Ace of Denari, coat of arms on 4 of Denari, large center coin on 5 of Denari, covered Ace of Coppe, sun/mask emblem on 3 of Bastoni, coiled snake on Ace of Spade, red ribbons on 2 & 3 of Spade, floral emblem on 4 of Spade, and hillside village on 5 of Spade).
* **Court card cleanup:** Harmonize all 12 court cards (`Fante`, `Cavallo`, `Re` across all 4 suits), replacing the Denari sheet's horse with the corrected 4-hoof `Cartoon horse card with four visible hooves.png` and verifying clean hands, faces, hooves, and suit emblems across every court card. If inspection reveals any minor defect on another court card, cleanly retouch/vector-patch it directly (and flag any severe unfixable defect rather than shipping a broken card).
* **Supporting art kit (authored by the implementing agent):** Because the `~/Downloads` PNGs cover only the 40 card fronts, author matching rubber-hose assets (e.g., clean hand-crafted SVGs consistent with `spell-ceck/assets/mascot.svg` and the palette above) for the **ornate red-and-cream card back**, **Moka pot landing mascot**, **3 rubber-hose AI bot portraits** (including **Gino**), selectable guest avatars, 4–6 quick emotes, `Briscola!` logo, UI icons, favicon, and OpenGraph preview card.
* **Delivery budget:** Keep total deck weight lean and fast-loading on mobile (e.g., harmonized WebP or hybrid SVG/WebP) with crisp rendering on retina displays.

---

## 5. Briscola Rules Engine and *Obbligo di Briscola*

### Classic Italian Briscola (Canonical Rules)
* **Deck:** 40 cards — 4 suits (`denari`, `coppe`, `bastoni`, `spade`) × 10 ranks (`1` Asso, `2`, `3`, `4`, `5`, `6`, `7`, `8` Fante, `9` Cavallo, `10` Re).
* **Point values:** `Asso = 11`, `3 = 10`, `Re (10) = 4`, `Cavallo (9) = 3`, `Fante (8) = 2`, `2/4/5/6/7 = 0`. Total points in deck = **120**.
* **Suit strength ranking (high to low):** `Asso > 3 > Re > Cavallo > Fante > 7 > 6 > 5 > 4 > 2`.
* **Setup:** Shuffle 40 cards, deal 3 cards to each player (6 cards in 1v1, 12 cards in 2v2), then place the next card face-up sideways underneath the remaining face-down stock as the **trump (*briscola*) card**.
* **Play & trick resolution:**
  * Leading player plays any card from hand; remaining player(s) play in clockwise order.
  * Classic rule: no obligation to follow suit or trump.
  * Winning card: highest card of the **trump suit** if at least one trump was played; otherwise highest card of the **led suit**.
  * Winner collects the trick's cards (scored for their side/team in 2v2) and leads the next trick.
* **Drawing:** After each trick while cards remain in stock (including the face-up trump card at the bottom), each player draws 1 card in clockwise order starting with the trick winner. The very last card drawn is the revealed trump card.
* **Hand end & scoring:** After all cards are played (20 tricks in 1v1, 10 tricks in 2v2), the side with **≥61 points** wins; **60–60** is a draw.
* **Best-of-3 (Private Rooms & Solo option):** First side to **2 hand wins** wins the match; starting leader rotates clockwise seat-by-seat each hand (alternating sides in both 1v1 and 2v2, including after a 60–60 draw hand); a 60–60 draw adds 0 wins and deals another hand.

### Toggleable House Rule: *Obbligo di briscola* (*Must Follow Trump*)
* **Availability:** **Disabled** in Ranked 1v1 Quick Match (preserving a single standard ranked ruleset); **toggleable** by the player in Solo vs. AI and by the host in Private Rooms (supported cleanly in both 1v1 and 2v2).
* **Mechanic:** When enabled, if the **leading card** of a trick is of the **trump (*briscola*) suit**, every subsequent player in that trick who holds at least one card of the trump suit **must** play a trump card (any trump card of their choice—there is no obligation to beat the led trump). When a non-trump suit is led, any card in hand remains legal.
* **Enforcement & UX clarity:**
  * Strictly enforced by the authoritative rules engine (server rejects illegal non-trump plays).
  * On the client, when the rule is active and triggered for a player holding trump, non-trump cards in hand are visually dimmed/non-playable and a concise localized hint appears (*"Devi rispondere a briscola"* / *"Must follow trump"*).

---

## 6. Fair AI Opponents (1v1, Zero Peeking)

Solo vs. AI (and the optional Quick Match fallback) is **1v1-only** in v1 and runs **client-side** using the shared rules engine (consuming zero Cloudflare Worker/DO quota):

* **Strict fair-information boundary:** AI decision logic must **never** receive the hidden stock order or the opponent's unplayed hand. It operates solely on a redacted legal player view (`ownHand`, `tableCards`, `trumpCard`, `trumpSuit`, `stockRemaining`, `playedCardsHistory`, `ownCapturedPoints`, `rulesConfig`, `seatIndex`)—enforced both structurally in types and via automated tests.
* **Rule compliance:** AI always chooses strictly from the rules engine's legal move list (honoring *Obbligo di briscola* when toggled on).
* **Three named rubber-hose bot difficulties** (for Solo play and the optional Quick Match fallback), e.g.:
  * **Easy** (e.g., *Beppe*): Casual, readable play with intentional light imprecision so newcomers can win comfortably.
  * **Medium** (e.g., *Gino*): Sound Briscola tactics (protecting *carichi* and trumps, throwing *lisci*, seizing high-value tricks, respecting the last-trick draw timing).
  * **Hard** (e.g., *Nonna Rosa*): Fair lookahead—simple minimax / expectiminimax over unseen-card beliefs during the stock phase, transitioning to exact minimax/alpha-beta once the stock is empty (when remaining unseen cards are deducible purely from played-card memory).
* **Pacing:** Brief natural turn delay (~400–800 ms) so cards animate smoothly and feel human-paced rather than jarring.

---

## 7. Multiplayer, Pairing, Identity, and Leaderboards

### Server-Authoritative Realtime Architecture
* All online matches execute the shared Briscola rules engine authoritatively on the server.
* Clients only ever receive redacted per-seat state snapshots (their own hand, public played cards, trump card, remaining stock count, and card-back counts for other seats). Opponent hands and remaining stock order are never transmitted over the wire.

### 1v1 Ranked Quick Match (Pairing)
* Players join a matchmaking queue seeded with their current **All-Time Elo** (`1000` default); matching tolerance widens progressively every few seconds so queues resolve quickly.
* Single-hand classic rules; post-game screen offers a one-tap **Rematch** (if both accept, immediately deals a fresh hand with swapped first leader).
* **Transparent queue fallback (mutually exclusive choice):** If no human opponent matches within **~10 seconds**, show an explicit, friendly prompt (*"Nessuno al tavolo — vuoi sfidare Gino?"* / *"No one at the table yet — play Gino instead?"*) with two clear actions: **Play Gino (unranked)** (leaves the matchmaking queue and immediately starts a client-side Solo match against Gino) or **Keep waiting** (stays in queue). Bots are never disguised as humans, and bot matches never affect Elo.

### Private Friend Rooms (1v1 & 4-Player 2v2, Human-Only)
* One-click **Create Room** generates a short shareable invite URL with **Copy Link** and mobile-friendly **WhatsApp / Web Share** actions.
* **Effortless 4-friend seating:** Room lobby displays 2 seats (1v1) or 4 seats paired into Team A vs. Team B (partners seated opposite each other). Friends click the link, pick a nickname, tap to claim or swap seats/teams, and the host starts once seats are filled. Extra visitors opening a full room link see a clear *"Room full"* message (no spectators in v1).
* **Room persistence & host handoff:** After a match finishes, the room returns to its **lobby** so friends can immediately start another match or swap teams without generating a new link. If the host leaves the lobby before start, host privileges transfer automatically to the next seated player; empty rooms clean up after an idle timeout.
* Host controls before starting: **1v1 vs. 2v2**, **Single Hand vs. Best-of-3**, **Obbligo di briscola**, and **Show live score**.

### Table Best Practices
* **Turn timer & disconnects (Ranked vs. Private):**
  * **Ranked 1v1:** Strict ~25s turn timer (auto-plays a legal card, preferring lowest-value legal play, so matches never stall) and ~45s reconnect grace preserving seat and hand across mobile tab switches; after grace expires, the disconnected player forfeits and Elo updates accordingly.
  * **Private Rooms (1v1 & 2v2):** Casual friend-friendly tolerance—keep disconnected seats reserved for reconnection rather than abruptly forfeiting a 4-friend match (using turn auto-play on timeout or a generous reconnect window, plus an explicit *"Leave table"* action).
* **Quick emotes only:** Compact picker of 4–6 rubber-hose reactions (e.g., coffee sip, sweat drop, applause, *"Che briscola!"*) with rate-limiting; zero free-text chat.
* **Score visibility:** Live running score is **hidden during play** in Ranked matches (authentic Briscola counting, with full point/captured-card breakdown at hand end) and **toggleable** (*Show live score*) in Solo and Private Rooms.
* **Audio:** Lightweight toggleable sound effects (deal, play, trick win/loss, turn chime) controlled by the top-right speaker icon.

### Zero-Auth Guest Identity & Leaderboards
* **Guest-first identity:** No signup wall. First visit issues a persistent browser token and editable display nickname (plus selectable rubber-hose avatar). An optional copyable **transfer code** lets a player move their profile and rating to another device: importing a code switches that device to the transferred profile (discarding any unlinked local guest on that device without merging) and rotates/revokes prior tokens—or enforces at most one active ranked queue/match per profile server-side—so a single profile cannot queue against itself across devices. Store identity cleanly so optional OAuth linking can be added in a future release without schema migration breakage.
* **Elo & Leaderboards:**
  * Two separate ratings tracked per profile:
    * **All-Time Elo:** Starts at `1000`, never resets, seeds Quick Match pairing, and requires ≥**3 completed ranked matches** to appear on the All-Time leaderboard.
    * **Weekly Elo:** Independent weekly rating starting at `1000` (with weekly W/D/L), resetting every **Monday `00:00 UTC`**, and requiring ≥**3 completed ranked matches in the current week** to appear on the Weekly leaderboard.
  * Include simple anti-farming safeguards (e.g., rate limits and diminishing Elo gain when repeatedly rematching the exact same opponent within a short window).
  * Show rank, nickname, avatar, Elo, W/D/L record, and always surface the current player's own rank/progress even if outside the top N.

---

## 8. Hosting, Architecture Constraints, and Cost Budget

* **Platform:** **All-in on Cloudflare ($0/month free tier)** using default Cloudflare URLs (no custom domain required for v1; easy to attach later):
  * **Frontend + Realtime Backend:** Cloudflare Workers with **Static Assets** (preferred for single-origin HTTPS/WSS and canonical OpenGraph URLs) or Cloudflare Pages + Workers.
  * **Stateful Rooms & Pairing:** **SQLite-backed Durable Objects** with the **WebSocket Hibernation API** (one DO per active game table so idle connected tables consume $0 active duration, plus a Matchmaker DO for the 1v1 pairing queue).
  * **Persistence:** **Cloudflare D1** for guest profiles, transfer codes, ranked match records, and Weekly / All-Time leaderboards.
* **Free-tier discipline:** Stay comfortably within Cloudflare's free limits (100k requests/day, 13k GB-s/day, 5 GB SQLite/D1) via hibernating WebSockets, compact JSON messages, and zero unnecessary polling.
* **Mobile-first responsiveness:** Portrait phone screens (down to ~375px wide) are a primary target—cards, trump indicator, turn prompt, and tap targets must fit cleanly without horizontal scrolling or cramped overlaps.

---

## 9. Externally Observable Evidence of Success

Implementation is complete when all of the following are verified:

1. **Repository transition verified:** `archive/2024-prototype` preserves the prior August 2024 prototype on `origin`, and `main` contains the clean new application with no `.DS_Store` or stray prototype artifacts.
2. **Rules & *Obbligo di briscola* verified:** Automated tests pass covering 40-card deck integrity, 120-point conservation, all trick-resolution cases, draw order (including the final revealed trump card), 1v1 & 2v2 scoring, Best-of-3 match progression (including 60–60 draw handling), and strict legal-move enforcement when *Obbligo di briscola* is enabled vs. disabled.
3. **Fair AI verified:** Automated tests prove AI functions only accept redacted player-view inputs (no access to hidden deck or opponent hands), always play legal moves under both Classic and *Obbligo di briscola*, and Hard achieves a clear win-rate advantage over Easy across simulated hands.
4. **Server-authoritative multiplayer & security verified:** Automated tests confirm clients never receive hidden cards in WebSocket payloads, illegal/out-of-turn/forged plays are rejected, turn timeout auto-plays legally, disconnects within grace restore full state, and expired disconnects trigger clean forfeit resolution.
5. **Pairing, private rooms & leaderboards verified:** End-to-end verification covers 1v1 ranked pairing, the ~10s transparent AI-fallback prompt, full 4-player 2v2 private room creation/link-join/team-swap/match completion, guest token + transfer code persistence, Elo updates, 3-match leaderboard placement threshold, and Weekly vs. All-Time views.
6. **Harmonized visual assets & mobile/desktop UX verified:** All 40 harmonized cards, ornate card back, Moka pot landing mascot, and 3 rubber-hose bot portraits render crisply with no anatomy glitches or inconsistent borders; IT/EN toggle translates all UI copy and rules; layout renders cleanly on mobile portrait (`375×667`) and desktop (`1440×900`) with zero console errors.
7. **Cloudflare deployment verified:** App builds cleanly and deploys to Cloudflare (Workers Static Assets or Pages + Worker, Durable Objects, and D1) via `wrangler`, with live end-to-end gameplay working over HTTPS/WSS.

---

## 10. Material Risks and Open Implementation Discretion

### Material risks to manage carefully
* **Visual consistency of harmonized cards:** Automated slicing alone will leave slight border/color/pip drift across the 4 AI-generated sheets. Visually inspect all 40 final cards (especially court cards and pip centering) before finalizing the deck.
* **Guest leaderboard abuse:** Zero-auth profiles lower friction at the cost of easy cookie resets or self-farming; mitigate with server-side validation, 3-match placement floor, and diminishing Elo gain on rapid repeat opponents.
* **Viral free-tier spike:** A high-traffic launch post (e.g., `r/italy` or TikTok) could approach Cloudflare's 100k/day free request cap; hibernating WebSockets and lean payloads maximize headroom, with Workers Paid ($5/mo) available as an instant fallback if traffic demands it.

### Left open to the implementing agent
* Exact frontend framework (e.g., React + Vite + TypeScript mirroring `spell-ceck/`, or SvelteKit), animation approach, and Web Audio synthesis implementation.
* Exact asset-pipeline format per asset (e.g., harmonized WebP sprites vs. hybrid SVG/WebP) provided visual uniformity, retina crispness, and lean mobile load size are achieved.
* Exact Elo K-factor, repeat-opponent dampening curve, D1/Durable Object SQL schemas, and WebSocket message framing.
