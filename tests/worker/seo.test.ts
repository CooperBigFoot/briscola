import { describe, expect, it } from "vitest";
import worker from "../../src/worker/index";
import type { Env } from "../../src/worker/env";

function makeEnv(): Env {
  return {
    ASSETS: {
      fetch: async () =>
        new Response("<!doctype html><html><body>ok</body></html>", {
          headers: { "content-type": "text/html; charset=utf-8" }
        })
    } as unknown as Fetcher,
    DB: {} as D1Database,
    MATCHMAKER: {} as DurableObjectNamespace,
    GAME_ROOM: {} as DurableObjectNamespace
  };
}

describe("worker canonical domain redirect", () => {
  it("redirects www.briscolaonline.app root to apex with 301", async () => {
    const res = await worker.fetch(new Request("https://www.briscolaonline.app/"), makeEnv());
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://briscolaonline.app/");
  });

  it("preserves path and query when redirecting www room links", async () => {
    const res = await worker.fetch(
      new Request("https://www.briscolaonline.app/room/ABC123?lang=en"),
      makeEnv()
    );
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://briscolaonline.app/room/ABC123?lang=en");
  });
});
