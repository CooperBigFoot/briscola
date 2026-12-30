import { describe, expect, it } from "vitest";
import { createGuestProfile, sha256Hex } from "../../src/worker/db";
import type { Env } from "../../src/worker/env";
import worker from "../../src/worker/index";
import { createTestD1 } from "./test-harness";

interface FeedbackRow {
  id: string;
  category: string;
  message: string;
  contact: string | null;
  profile_id: string | null;
  nickname: string | null;
  ip_hash: string;
  context_json: string;
  created_at: number;
}

function createWorkerEnv(db: D1Database): Env {
  return {
    DB: db,
    MATCHMAKER: {} as DurableObjectNamespace,
    GAME_ROOM: {} as DurableObjectNamespace,
    ASSETS: {
      fetch: async () => new Response("Not Found", { status: 404 })
    } as unknown as Fetcher
  };
}

function postFeedback(
  body: unknown,
  options: { token?: string; ip?: string; userAgent?: string; query?: string } = {}
): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }
  if (options.ip) {
    headers.set("CF-Connecting-IP", options.ip);
  }
  if (options.userAgent) {
    headers.set("User-Agent", options.userAgent);
  }
  const url = `https://briscola.example/api/feedback${options.query ?? ""}`;
  return new Request(url, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body)
  });
}

describe("POST /api/feedback", () => {
  it("persists authenticated feedback with server-resolved profile, hashed IP, and sanitized context", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);
    const guest = await createGuestProfile(db, { nickname: "NonnaRosa" });
    const clientIp = "203.0.113.42";
    const expectedIpHash = await sha256Hex(clientIp);

    const res = await worker.fetch(
      postFeedback(
        {
          category: "bug",
          message: "  Trump card overlapped the trick on mobile.  ",
          contact: "  rosa@example.com  ",
          profileId: "spoofed-id",
          nickname: "SpoofedName",
          context: {
            screen: "room",
            path: "/room/ABC123?token=secret-query-token",
            locale: "it",
            viewport: { width: 390, height: 844 },
            gameMode: "ranked",
            roomCode: "abc123",
            gamePhase: "playing",
            token: guest.token,
            transferCode: guest.profile.transferCode,
            extraSecret: "should-not-persist"
          }
        },
        {
          token: guest.token,
          ip: clientIp,
          userAgent: "Mozilla/5.0 BriscolaTest"
        }
      ),
      env
    );

    expect(res.status).toBe(201);
    const json = (await res.json()) as { ok: boolean; id: string };
    expect(json.ok).toBe(true);
    expect(json.id).toBeTruthy();

    const { results } = await db.prepare("SELECT * FROM feedback").all<FeedbackRow>();
    expect(results).toHaveLength(1);
    const row = results[0];
    expect(row.category).toBe("bug");
    expect(row.message).toBe("Trump card overlapped the trick on mobile.");
    expect(row.contact).toBe("rosa@example.com");
    expect(row.profile_id).toBe(guest.profile.id);
    expect(row.nickname).toBe("NonnaRosa");
    expect(row.ip_hash).toBe(expectedIpHash);

    const storedContext = JSON.parse(row.context_json) as Record<string, unknown>;
    expect(storedContext).toEqual({
      screen: "room",
      path: "/room/ABC123",
      locale: "it",
      viewport: { width: 390, height: 844 },
      userAgent: "Mozilla/5.0 BriscolaTest",
      gameMode: "ranked",
      roomCode: "ABC123",
      gamePhase: "playing"
    });

    const serializedRow = JSON.stringify(row);
    expect(serializedRow).not.toContain(clientIp);
    expect(serializedRow).not.toContain(guest.token);
    expect(serializedRow).not.toContain(guest.profile.transferCode!);
    expect(serializedRow).not.toContain("secret-query-token");
    expect(serializedRow).not.toContain("should-not-persist");
  });

  it("accepts anonymous submissions without a token or with an invalid token", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);

    const resNoToken = await worker.fetch(
      postFeedback(
        {
          category: "suggestion",
          message: "Would love a darker felt option for night games.",
          context: { screen: "landing", locale: "en" }
        },
        { ip: "198.51.100.10" }
      ),
      env
    );
    expect(resNoToken.status).toBe(201);

    const resInvalidToken = await worker.fetch(
      postFeedback(
        {
          category: "other",
          message: "Great classic Neapolitan card art!"
        },
        { token: "not-a-valid-guest-token-value", ip: "198.51.100.11" }
      ),
      env
    );
    expect(resInvalidToken.status).toBe(201);

    const { results } = await db
      .prepare("SELECT * FROM feedback ORDER BY created_at ASC")
      .all<FeedbackRow>();
    expect(results).toHaveLength(2);
    expect(results[0].profile_id).toBeNull();
    expect(results[0].nickname).toBeNull();
    expect(results[0].contact).toBeNull();
    expect(results[1].profile_id).toBeNull();
    expect(results[1].nickname).toBeNull();
  });

  it("rejects invalid payloads with 400", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);

    const cases = [
      "not-json",
      [],
      { category: "complaint", message: "Valid message length here." },
      { category: "bug", message: "   " },
      { category: "bug", message: "1234" },
      { category: "bug", message: "a".repeat(2001) },
      { category: "suggestion", message: "Valid suggestion text", contact: "c".repeat(121) },
      { category: "other", message: "Valid other text", contact: 12345 }
    ];

    for (const payload of cases) {
      const res = await worker.fetch(postFeedback(payload, { ip: "198.51.100.20" }), env);
      expect(res.status).toBe(400);
    }

    const row = await db.prepare("SELECT COUNT(*) AS cnt FROM feedback").first<{ cnt: number }>();
    expect(row?.cnt).toBe(0);
  });

  it("silently accepts honeypot submissions as 2xx without inserting into D1", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);

    const res = await worker.fetch(
      postFeedback(
        {
          category: "bug",
          message: "Buy cheap cards at spam-site.invalid",
          website: "https://spam-site.invalid"
        },
        { ip: "198.51.100.30" }
      ),
      env
    );

    expect(res.status).toBeGreaterThanOrEqual(200);
    expect(res.status).toBeLessThan(300);

    const row = await db.prepare("SELECT COUNT(*) AS cnt FROM feedback").first<{ cnt: number }>();
    expect(row?.cnt).toBe(0);
  });

  it("enforces hourly rate limits per IP hash even across newly minted guest profiles", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);
    const sharedIp = "203.0.113.77";

    for (let i = 0; i < 5; i++) {
      const freshGuest = await createGuestProfile(db);
      const res = await worker.fetch(
        postFeedback(
          {
            category: "suggestion",
            message: `Feedback entry number ${i + 1}`
          },
          { token: freshGuest.token, ip: sharedIp }
        ),
        env
      );
      expect(res.status).toBe(201);
    }

    const sixthGuest = await createGuestProfile(db);
    const blocked = await worker.fetch(
      postFeedback(
        {
          category: "suggestion",
          message: "Sixth submission from same IP with a new profile"
        },
        { token: sixthGuest.token, ip: sharedIp }
      ),
      env
    );
    expect(blocked.status).toBe(429);
  });

  it("enforces hourly rate limits per guest profile even when IP changes and resets after an hour", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);
    const guest = await createGuestProfile(db, { nickname: "GinoFan" });

    for (let i = 0; i < 5; i++) {
      const res = await worker.fetch(
        postFeedback(
          {
            category: "other",
            message: `Profile submission number ${i + 1}`
          },
          { token: guest.token, ip: `198.51.100.${50 + i}` }
        ),
        env
      );
      expect(res.status).toBe(201);
    }

    const blocked = await worker.fetch(
      postFeedback(
        {
          category: "other",
          message: "Sixth submission from same profile on a new IP"
        },
        { token: guest.token, ip: "198.51.100.99" }
      ),
      env
    );
    expect(blocked.status).toBe(429);

    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    await db
      .prepare("UPDATE feedback SET created_at = ? WHERE profile_id = ?")
      .bind(twoHoursAgo, guest.profile.id)
      .run();

    const allowedAgain = await worker.fetch(
      postFeedback(
        {
          category: "other",
          message: "Allowed again once the hourly window expires"
        },
        { token: guest.token, ip: "198.51.100.99" }
      ),
      env
    );
    expect(allowedAgain.status).toBe(201);
  });

  it("caps concurrent burst submissions atomically at the hourly limit", async () => {
    const db = createTestD1();
    const env = createWorkerEnv(db);
    const guest = await createGuestProfile(db, { nickname: "BurstPlayer" });

    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        worker.fetch(
          postFeedback(
            {
              category: "bug",
              message: `Concurrent submission #${idx + 1}`
            },
            { token: guest.token, ip: "203.0.113.88" }
          ),
          env
        )
      )
    );

    const createdCount = responses.filter((r) => r.status === 201).length;
    const rateLimitedCount = responses.filter((r) => r.status === 429).length;
    expect(createdCount).toBe(5);
    expect(rateLimitedCount).toBe(3);

    const row = await db.prepare("SELECT COUNT(*) AS cnt FROM feedback").first<{ cnt: number }>();
    expect(row?.cnt).toBe(5);
  });
});
