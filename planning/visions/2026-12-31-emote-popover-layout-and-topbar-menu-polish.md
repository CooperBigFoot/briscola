# Emote Popover Layout and Topbar Menu Polish

## Outcome

Fix the in-game emote picker overflow bug and polish both table topbar popovers (the emote picker and the settings/menu popover) so they fit cleanly in English and Italian across desktop and mobile viewports, dismiss predictably, and feel consistent with the rest of the Briscola UI.

Currently, opening the emote popover in an online game causes the right-column buttons (`💦 Phew!`, `🔥 What a trump!`, `🤝 Good game!` in English; `💦 Uff!`, `🔥 Che briscola!`, `🤝 Bella partita!` in Italian) to spill past the right border of the ivory popover card, while the left and right columns render at visibly different widths. In addition, neither topbar popover closes on outside click or `Escape`, and neither icon trigger indicates when its popover is open.

## Repository Context

Verified against `main` (`74e8779`):

- **Emote picker component:** `src/web/components/EmotePicker.tsx` renders `.emote-popover` (`role="menu"`) containing 6 `.emote-choice` (`role="menuitem"`) buttons for `EMOTE_IDS` (`coffee`, `sweat`, `clap`, `briscola`, `laugh`, `gg`).
- **Table topbar & popovers:** `src/web/components/GameTable.tsx` manages `emoteOpen` and `menuOpen` state. Inside `.table-topbar > .topbar-actions`, the mute button sits first, followed by the smiley emote button (`.emote-anchor`, rendered when `online && onSendEmote`) and the hamburger settings button (`.emote-anchor`, opening `.table-menu-popover` with plain `<button className="btn sm">` items for language toggle, rules, feedback, and leave). Note that `.emote-anchor` is also reused inside `.player-zone` for South's floating `.emote-bubble`, so topbar-specific rules or DOM queries should not assume `.emote-anchor` only wraps topbar controls.
- **Styles & root cause (`src/web/styles.css`):**
  - `.emote-popover` has a hard-coded `width: 210px`, `display: grid`, `grid-template-columns: repeat(2, 1fr)`, `gap: 6px`, `padding: 8px`, `right: 0`, `top: 44px`.
  - `.emote-choice` has `white-space: nowrap`, `padding: 7px 8px`, `border: 2px solid var(--ink)`, `background: var(--cream)`, and only swaps background to `var(--gold-soft)` on `:hover` (no transition or active press feedback).
  - Because `repeat(2, 1fr)` defaults to `minmax(auto, 1fr)` and labels cannot wrap, each column refuses to shrink below its widest `min-content` label. The combined track widths plus gap, padding, and border (~255–265px) exceed the fixed `210px` container, overflowing the right edge and leaving column 1 narrower than column 2.
  - `.table-screen` has `overflow: hidden`. Because the smiley button sits to the left of the hamburger button (~60–64px inward from the viewport's right edge, given `18px` topbar padding, `34px`/`38px` icon button width, and `8px` gap), widening `.emote-popover` to ~290–330px while keeping `right: 0` can push its left edge flush against or past the left viewport edge on ~360px mobile screens.
  - Both `.emote-popover` and `.table-menu-popover` use fixed `top: 44px`, even though `.pill-btn.icon-only` shrinks from `38px` on desktop to `34px` at or below `780px` (`@media (max-width: 780px)`).
  - Note on specificity & cascade: both icon triggers use `.pill-btn.icon-only.dark`, and `.pill-btn.dark` comes after `.pill-btn:hover` at equal specificity, setting `background: var(--ivory)`. Any open/active trigger styling needs enough specificity or cascade order to override `.pill-btn.dark`.
  - `@media (prefers-reduced-motion: reduce)` already exists at the bottom of `src/web/styles.css` and disables `animation` and `transition` for listed selectors.
- **Emote copy:** Defined in `src/shared/i18n/en.ts` (`emote.*`) and `src/shared/i18n/it.ts` (`emote.*`).
- **Existing UI test pattern & contract:** `tests/web/feedback-ui.test.tsx` demonstrates jsdom + `@testing-library/react` component testing of `GameTable` via `createMatch` and `redactStateForSeat`, and asserts `screen.getByRole("button", { name: "Feedback" })` inside `.table-menu-popover`.

## Settled Decisions

1. **Equal-width 2-column grid sized to content:**
   - Remove the fixed `210px` width bottleneck on `.emote-popover` so the container sizes to its content and renders two equal-width columns.
   - All 6 `.emote-choice` pills remain single-line (`white-space: nowrap`), match in width across both columns, and sit cleanly inside the popover border and padding in both English and Italian.
2. **Desktop trigger alignment + narrow-viewport mobile safety:**
   - Keep `.emote-popover` right-aligned (`right: 0`) to the smiley button on desktop viewports where horizontal room is ample.
   - On narrow mobile viewports (down to ~360px wide), shift the popover horizontally toward the topbar's right edge—and, if font metrics still crowd `360px`, slightly tighten `.emote-choice` padding or font size at narrow widths—so it stays fully inside the viewport without clipping against `.table-screen`'s `overflow: hidden` and without re-introducing pill overflow.
3. **Shared dismissal, ARIA state, active trigger feedback, and vertical offset for both topbar popovers:**
   - Apply consistently to both `.emote-popover` and `.table-menu-popover` in `GameTable.tsx`:
     - Close whichever popover is open when clicking/tapping outside the popover/trigger or pressing `Escape`.
     - Preserve existing behavior: opening one popover closes the other, and selecting an item closes the popover.
     - Add `aria-expanded` on both trigger buttons and `aria-haspopup` matching each popover's semantics (`aria-haspopup="menu"` on the emote trigger, whose popover uses `role="menu"`; keep `.table-menu-popover`'s items as standard `<button>` elements so existing tests like `tests/web/feedback-ui.test.tsx` remain valid, with `aria-haspopup="true"` or `aria-expanded` disclosure semantics as appropriate).
     - Show a clear active/open visual state on the trigger button while its popover is open (consistent with the existing neo-brutalist palette, e.g., `--gold-soft`/`--gold` tint or pressed state).
     - Position both popovers using `top: calc(100% + 6px)` instead of fixed `44px` so the trigger-to-popover gap stays consistent across desktop (`38px`) and mobile (`34px`) button heights.
4. **Flat pill styling & popover entrance motion:**
   - Keep `.emote-choice` pills flat inside the shadowed `.emote-popover` card (do not add extra drop shadows to each pill).
   - Give `.emote-choice` slightly roomier padding (around `8px 10px`) and smooth hover + active press feedback consistent with the app's tactile feel.
   - Add a quick, subtle entrance animation for opening the topbar popovers, and disable it under `@media (prefers-reduced-motion: reduce)`.

## Scope & Exclusions

In scope:
- Layout, sizing, mobile positioning, styling, and entrance motion of `.emote-popover` and `.emote-choice`.
- Dismissal (`outside pointer/click`, `Escape`), ARIA attributes, active trigger styling, and consistent vertical offset (`calc(100% + 6px)`) for both `.emote-popover` and `.table-menu-popover`.
- Automated UI tests and visual/layout verification across locales and viewport widths.

Explicitly out of scope:
- Changing emote copy, icons, or translations in `src/shared/i18n/`.
- Adding client-side cooldown UI or changing server-side `EMOTE_COOLDOWN_MS` / `RATE_LIMITED` handling in `src/worker/game-room.ts` or `src/web/App.tsx`.
- Modifying floating `.emote-bubble` animations or seat ribbon placement.

## Observable Evidence of Success

- **Layout containment & symmetry (EN and IT):** In a real browser render, every `.emote-choice` bounding box stays strictly within `.emote-popover`'s content box (no horizontal overflow), stays on a single line, and all 6 buttons share equal column width in both English and Italian.
- **Responsive fit:** On desktop (e.g., 1280px), `.emote-popover`'s right edge aligns with the smiley trigger button. On narrow mobile viewports (e.g., 360px and 390px wide), the entire `.emote-popover` bounding box (including border/shadow) remains within the viewport with no left- or right-edge clipping.
- **Consistent popover interactions:** Automated component tests verify for both the emote popover and settings menu popover:
  - Opening sets `aria-expanded="true"` on the trigger and shows the popover; clicking the trigger again closes it.
  - Opening one popover closes the other.
  - Clicking outside the popover and its trigger closes it.
  - Pressing `Escape` closes it.
  - Selecting an emote or menu action triggers the callback and closes the popover.
- **Reduced motion & style integrity:** `@media (prefers-reduced-motion: reduce)` disables the new popover entrance animation, and existing typecheck (`npm run typecheck`) and test suite (`npm test`) pass.

## Implementation Discretion

Reversible details intentionally left to the implementing agent:
- Exact CSS mechanics for equal-width content-fitted grid tracks (e.g., `width: max-content` with `grid-template-columns: repeat(2, minmax(max-content, 1fr))` or verified equivalent that equalizes column widths across Chromium/WebKit/Gecko) and the narrow-viewport mobile offset/spacing adjustments (avoiding any hard `max-width` narrower than the single-line equal-column width, which would re-introduce overflow).
- Exact active trigger style, `.emote-choice` press transition, and popover entrance keyframe timing.
- Whether outside-click dismissal listens on `pointerdown` or `mousedown`, and whether the shared listener lives directly in `GameTable.tsx` or a small helper hook.
