# Briscola!

Free, ad-free online Briscola web app with harmonized 1930s rubber-hose Neapolitan cards.

## Features

- **1v1 Ranked Quick Match** with Elo pairing, instant Rematch, and a transparent ~10s Solo fallback prompt.
- **Private Friend Rooms** for 1v1 and 4-player 2v2 with shareable invite links, seat/team selection, Single Hand or Best-of-3, *Obbligo di briscola*, and *Show live score* toggles.
- **Solo vs. AI** running client-side against Beppe (Easy), Gino (Medium), and Nonna Rosa (Hard) using strictly fair, non-peeking views.
- **Bilingual UI** (Italian & English) with auto-detection and instant switching.
- **Zero-auth Guest Identity** with optional transfer codes and Weekly + All-Time Elo leaderboards.

## Local Development

```bash
npm install
npm run db:migrate:local
npm run build
npm run dev:worker
```

For Vite hot-reload alongside the Worker API/WebSockets, run `npm run dev` in a second terminal.

## Verification

```bash
npm run typecheck
npm test
npm run build
```

See [planning/visions/2026-12-30-briscola-online-web-app.md](planning/visions/2026-12-30-briscola-online-web-app.md) for the product vision.
