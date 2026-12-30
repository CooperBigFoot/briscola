import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import path from "node:path";

const BASE = "http://127.0.0.1:8787";
const EXEC_PATH =
  "/Users/nicolaslazaro/Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const SCRATCH =
  "/Users/nicolaslazaro/.gemini/antigravity-cli/brain/94fa8db7-a6f9-4d11-86c3-c371934d1d0b/scratch";

const errors = [];

function attachListeners(page, label) {
  page.on("pageerror", (err) => errors.push(`[${label} pageerror] ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!text.includes("favicon")) {
        errors.push(`[${label} console.error] ${text}`);
      }
    }
  });
}

async function assertNoHorizontalOverflow(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  assert.ok(
    scrollWidth <= innerWidth + 1,
    `Horizontal overflow on ${label}: scrollWidth=${scrollWidth} > innerWidth=${innerWidth}`
  );
}

async function readSummaryPoints(page) {
  const vals = await page.locator(".summary-scores .big").allTextContents();
  assert.equal(vals.length, 2, "Expected 2 team score boxes");
  return [Number(vals[0].trim()), Number(vals[1].trim())];
}

async function playHandToEnd(pages, maxLoops = 220) {
  for (let loop = 0; loop < maxLoops; loop++) {
    const dialogVisible = await pages[0].locator('[role="dialog"]').isVisible().catch(() => false);
    if (dialogVisible) return;
    let acted = false;
    for (const p of pages) {
      const btn = p.locator(".card-btn.playable").first();
      if ((await btn.count()) > 0 && (await btn.isEnabled().catch(() => false))) {
        await btn.click({ timeout: 2000 }).catch(() => {});
        acted = true;
        await p.waitForTimeout(150);
        break;
      }
    }
    if (!acted) {
      await pages[0].waitForTimeout(250);
    }
  }
  throw new Error("Hand did not complete within loop budget");
}

async function main() {
  const browser = await chromium.launch({ executablePath: EXEC_PATH });
  try {
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      locale: "en-US"
    });
    const dPage = await desktopCtx.newPage();
    attachListeners(dPage, "desktop-landing");
    const wsConnections = [];
    dPage.on("websocket", (ws) => wsConnections.push(ws.url()));

    await dPage.goto(BASE, { waitUntil: "networkidle" });
    await dPage.getByRole("button", { name: /Quick Match/i }).waitFor({ timeout: 8000 });
    await assertNoHorizontalOverflow(dPage, "landing-desktop");
    await dPage.screenshot({ path: path.join(SCRATCH, "e2e_landing_desktop.png") });

    await dPage.getByRole("button", { name: "IT", exact: true }).click();
    await dPage.getByRole("button", { name: /Partita Rapida/i }).waitFor();
    await dPage.getByRole("button", { name: "EN", exact: true }).click();
    await dPage.getByRole("button", { name: /Quick Match/i }).waitFor();

    await dPage.getByRole("button", { name: /How to Play/i }).click();
    await dPage.getByRole("dialog").waitFor();
    await dPage.getByRole("button", { name: /Close/i }).click();

    await dPage.getByRole("button", { name: /Solo vs\. AI/i }).click();
    const soloDialog = dPage.getByRole("dialog");
    await soloDialog.waitFor();
    await soloDialog.getByRole("checkbox").first().check();
    await soloDialog.getByRole("button", { name: /Start game/i }).click();
    await dPage.locator(".table-screen").waitFor();
    await dPage.waitForTimeout(800);
    await assertNoHorizontalOverflow(dPage, "solo-desktop");
    await dPage.screenshot({ path: path.join(SCRATCH, "e2e_solo_desktop.png") });
    let capturedTrick = false;
    for (let i = 0; i < 40 && !capturedTrick; i++) {
      const btn = dPage.locator(".card-btn.playable").first();
      if ((await btn.count()) > 0 && (await btn.isEnabled().catch(() => false))) {
        await btn.click();
        await dPage.waitForTimeout(1000);
        if ((await dPage.locator(".trick-slots .trick-card").count()) === 2) {
          await dPage.screenshot({ path: path.join(SCRATCH, "e2e_solo_trick_desktop.png") });
          capturedTrick = true;
        }
      } else {
        await dPage.waitForTimeout(300);
      }
    }
    await playHandToEnd([dPage], 520);
    const [soloUs, soloThem] = await readSummaryPoints(dPage);
    assert.equal(soloUs + soloThem, 120, `Solo points must sum to 120, got ${soloUs}+${soloThem}`);
    assert.equal(wsConnections.length, 0, "Solo vs AI must open zero WebSocket connections");
    console.log(`PASS Solo vs AI (120 pts conserved: ${soloUs}-${soloThem}, 0 WS)`);

    await dPage.getByRole("button", { name: /Main menu/i }).click();
    await dPage.getByRole("button", { name: /Quick Match/i }).click();
    await dPage.getByText(/No one at the table yet/i).waitFor({ timeout: 14000 });
    await dPage.getByRole("button", { name: /Keep waiting/i }).waitFor();
    await dPage.screenshot({ path: path.join(SCRATCH, "e2e_queue_fallback_desktop.png") });
    await dPage.getByRole("button", { name: /Play Gino/i }).click();
    await dPage.locator(".table-screen").waitFor();
    await dPage.getByText(/Gino/).first().waitFor();
    console.log("PASS Ranked ~10s transparent fallback prompt -> Play Gino");
    await desktopCtx.close();

    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 667 },
      locale: "it-IT"
    });
    const mPage = await mobileCtx.newPage();
    attachListeners(mPage, "mobile");
    await mPage.goto(BASE, { waitUntil: "networkidle" });
    await mPage.getByRole("button", { name: /Partita Rapida/i }).waitFor();
    await assertNoHorizontalOverflow(mPage, "landing-mobile");
    await mPage.screenshot({ path: path.join(SCRATCH, "e2e_landing_mobile.png") });
    await mPage.getByRole("button", { name: /Come si gioca/i }).click();
    await mPage.getByRole("dialog").waitFor();
    await assertNoHorizontalOverflow(mPage, "rules-mobile");
    await mPage.screenshot({ path: path.join(SCRATCH, "e2e_rules_mobile.png") });
    await mPage.getByRole("button", { name: /Chiudi/i }).click();
    await mPage.getByRole("button", { name: /Sfida l'IA/i }).click();
    await mPage.getByRole("button", { name: /Inizia partita/i }).click();
    await mPage.locator(".table-screen").waitFor();
    await mPage.waitForTimeout(800);
    await assertNoHorizontalOverflow(mPage, "solo-mobile");
    await mPage.screenshot({ path: path.join(SCRATCH, "e2e_solo_mobile.png") });
    await mobileCtx.close();
    console.log("PASS Mobile 375x667 landing, rules, and solo table screenshots");

    const rCtxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    const rCtxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    const rA = await rCtxA.newPage();
    const rB = await rCtxB.newPage();
    attachListeners(rA, "ranked-A");
    attachListeners(rB, "ranked-B");
    await Promise.all([rA.goto(BASE, { waitUntil: "networkidle" }), rB.goto(BASE, { waitUntil: "networkidle" })]);
    await rA.getByRole("button", { name: /Quick Match/i }).click();
    await rB.getByRole("button", { name: /Quick Match/i }).click();
    await Promise.all([
      rA.waitForURL(/\/room\/[A-Z0-9]{6}/, { timeout: 10000 }),
      rB.waitForURL(/\/room\/[A-Z0-9]{6}/, { timeout: 10000 })
    ]);
    assert.equal(rA.url(), rB.url(), "Both ranked players must join the same room");
    await Promise.all([
      rA.locator(".table-screen").waitFor(),
      rB.locator(".table-screen").waitFor()
    ]);
    await playHandToEnd([rA, rB], 520);
    const [rUs, rThem] = await readSummaryPoints(rA);
    assert.equal(rUs + rThem, 120, `Ranked points must sum to 120, got ${rUs}+${rThem}`);
    await rA.getByText(/All-Time Elo/i).waitFor();
    await rA.screenshot({ path: path.join(SCRATCH, "e2e_ranked_summary_desktop.png") });
    await rA.getByRole("button", { name: /Main menu/i }).click();
    await rA.getByRole("button", { name: /Leaderboard/i }).click();
    await rA.getByText("1/3 matches played").waitFor({ timeout: 5000 });
    await rA.screenshot({ path: path.join(SCRATCH, "e2e_leaderboard_desktop.png") });
    await rA.getByRole("button", { name: "All-Time", exact: true }).click();
    await rA.getByText("1/3 matches played").waitFor({ timeout: 5000 });
    await rCtxA.close();
    await rCtxB.close();
    console.log(`PASS 1v1 Ranked pairing, full hand (${rUs}-${rThem}), Elo, Leaderboard 1/3`);

    const pCtxs = [];
    const pPages = [];
    for (let i = 0; i < 5; i++) {
      const vp = i === 1 ? { width: 375, height: 667 } : { width: 1440, height: 900 };
      const ctx = await browser.newContext({ viewport: vp, locale: "en-US" });
      const p = await ctx.newPage();
      attachListeners(p, `priv-${i}`);
      pCtxs.push(ctx);
      pPages.push(p);
    }
    await pPages[0].goto(BASE, { waitUntil: "networkidle" });
    await pPages[0].getByRole("button", { name: /Play with Friends/i }).click();
    await pPages[0].waitForURL(/\/room\/[A-Z0-9]{6}/, { timeout: 10000 });
    const roomUrl = pPages[0].url();
    await pPages[0].getByRole("button", { name: /2v2/i }).click();
    await pPages[0].waitForFunction(() => document.querySelectorAll(".seat-card").length === 4);
    const obbligoBox = pPages[0].locator(".toggle-row").first().locator("input");
    await obbligoBox.click();
    await pPages[0].waitForFunction(
      () => document.querySelector(".toggle-row input")?.checked === true
    );
    for (let i = 1; i < 4; i++) {
      await pPages[i].goto(roomUrl, { waitUntil: "networkidle" });
      await pPages[i].getByText(/Private Room/i).waitFor();
    }
    await pPages[0].waitForTimeout(300);
    await pPages[0].screenshot({ path: path.join(SCRATCH, "e2e_lobby_2v2_desktop.png") });
    await assertNoHorizontalOverflow(pPages[1], "lobby-2v2-mobile");
    await pPages[1].screenshot({ path: path.join(SCRATCH, "e2e_lobby_2v2_mobile.png") });

    await pPages[4].goto(roomUrl, { waitUntil: "networkidle" });
    await pPages[4].getByText(/Room full/i).waitFor({ timeout: 6000 });

    await pPages[0].getByRole("button", { name: /Start match/i }).click();
    await Promise.all(pPages.slice(0, 4).map((p) => p.locator(".table-screen").waitFor()));
    await pPages[0].waitForTimeout(400);
    await pPages[0].screenshot({ path: path.join(SCRATCH, "e2e_table_2v2_desktop.png") });
    await assertNoHorizontalOverflow(pPages[1], "table-2v2-mobile");
    await pPages[1].screenshot({ path: path.join(SCRATCH, "e2e_table_2v2_mobile.png") });
    await playHandToEnd(pPages.slice(0, 4), 520);
    const [tUs, tThem] = await readSummaryPoints(pPages[0]);
    assert.equal(tUs + tThem, 120, `2v2 points must sum to 120, got ${tUs}+${tThem}`);
    await pPages[0].getByRole("button", { name: /Back to lobby/i }).click();
    await pPages[0].getByText(/Private Room/i).waitFor();
    assert.equal(pPages[0].url(), roomUrl, "Return to lobby must keep exact room link");
    for (const ctx of pCtxs) await ctx.close();
    console.log(`PASS 4-player 2v2 private room, 5th Room full, full hand (${tUs}-${tThem}), return to lobby`);

    const tCtxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    const tCtxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US" });
    const tA = await tCtxA.newPage();
    const tB = await tCtxB.newPage();
    attachListeners(tA, "transfer-A");
    attachListeners(tB, "transfer-B");
    await tA.goto(BASE, { waitUntil: "networkidle" });
    await tA.getByRole("button", { name: /Profile/i }).waitFor({ timeout: 5000 });
    const oldToken = await tA.evaluate(() => window.localStorage.getItem("briscola-guest-token"));
    await tA.getByRole("button", { name: /Profile/i }).click();
    await tA.locator("#nickname-input").fill("NonnaChamp");
    await tA.getByRole("button", { name: "Save", exact: true }).click();
    await tA.getByText("Saved!").waitFor();
    const code = (await tA.locator(".code-box span").textContent()).trim();
    assert.match(code, /^BRIS-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    await tB.goto(BASE, { waitUntil: "networkidle" });
    await tB.getByRole("button", { name: /Profile/i }).click();
    await tB.locator("#transfer-import").fill(code);
    await tB.getByRole("button", { name: "Import", exact: true }).click();
    await tB.getByText(/Profile transferred!/i).waitFor();
    await tB.getByRole("button", { name: /Close/i }).click();
    await tB.getByRole("button", { name: /NonnaChamp/i }).waitFor();

    const revokeCheck = await fetch(`${BASE}/api/profile`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${oldToken}`, "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Hacker" })
    });
    assert.equal(revokeCheck.status, 401, "Old token must be revoked after transfer");
    await tCtxA.close();
    await tCtxB.close();
    console.log("PASS Guest transfer code persistence and old-token revocation");

    assert.equal(errors.length, 0, `Encountered runtime errors:\n${errors.join("\n")}`);
    console.log("ALL E2E CHECKS PASSED WITH ZERO ERRORS");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
