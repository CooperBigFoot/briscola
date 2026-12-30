import { describe, expect, it, vi } from "vitest";
import { MatchmakerDO } from "../../src/worker/matchmaker";
import type { Env } from "../../src/worker/env";
import { FakeDoState, FakeSocket } from "./test-harness";

function makeMatchmaker(initCalls: Array<{ path: string; body: unknown }>) {
  const state = new FakeDoState();
  const env = {
    GAME_ROOM: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (input: string | Request, init?: RequestInit) => {
          const url = typeof input === "string" ? input : input.url;
          const body = init?.body ? JSON.parse(String(init.body)) : null;
          initCalls.push({ path: url, body });
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
      })
    }
  } as unknown as Env;
  const doInstance = new MatchmakerDO(state as unknown as DurableObjectState, env);
  return { state, doInstance };
}

function connectPlayer(
  mm: MatchmakerDO,
  profileId: string,
  nickname: string,
  elo: number,
  now: number
): FakeSocket {
  const socket = new FakeSocket();
  mm.connectSocket(
    socket as unknown as WebSocket,
    { profileId, nickname, avatar: "coin", elo },
    now
  );
  return socket;
}

describe("MatchmakerDO pairing, widening, fallback, and single-profile guard", () => {
  it("pairs close-Elo players immediately and prevents a profile from matching itself", async () => {
    const initCalls: Array<{ path: string; body: unknown }> = [];
    const { doInstance } = makeMatchmaker(initCalls);
    const now = 1_000_000;

    const a1 = connectPlayer(doInstance, "p1", "Anna", 1000, now);
    await doInstance.handleMessage(a1 as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), now);
    expect(a1.last<{ type: string }>()?.type).toBe("queued");

    const a2 = connectPlayer(doInstance, "p1", "Anna", 1000, now + 100);
    await doInstance.handleMessage(a2 as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), now + 100);
    expect(initCalls).toHaveLength(0);
    expect(a1.closed).toBe(true);

    const b = connectPlayer(doInstance, "p2", "Luca", 1040, now + 200);
    await doInstance.handleMessage(b as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), now + 200);
    expect(initCalls).toHaveLength(1);
    const matchA = a2.parsed<{ type: string; roomCode?: string }>().find((m) => m.type === "match_found");
    const matchB = b.parsed<{ type: string; roomCode?: string }>().find((m) => m.type === "match_found");
    expect(matchA?.roomCode).toBeTruthy();
    expect(matchA?.roomCode).toBe(matchB?.roomCode);
  });

  it("widens tolerance over time and emits fallback_available at 10s", async () => {
    vi.useFakeTimers();
    const initCalls: Array<{ path: string; body: unknown }> = [];
    const { doInstance } = makeMatchmaker(initCalls);
    const t0 = 5_000_000;

    const a = connectPlayer(doInstance, "p1", "Anna", 1000, t0);
    const b = connectPlayer(doInstance, "p2", "Marco", 1320, t0);
    await doInstance.handleMessage(a as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0);
    await doInstance.handleMessage(b as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0);
    expect(initCalls).toHaveLength(0);

    await doInstance.runTick(t0 + 7_000);
    expect(initCalls).toHaveLength(1);

    const c = connectPlayer(doInstance, "p3", "Sofia", 1500, t0 + 10_000);
    await doInstance.handleMessage(c as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0 + 10_000);
    await doInstance.runTick(t0 + 20_500);
    expect(c.parsed<{ type: string }>().some((m) => m.type === "fallback_available")).toBe(true);

    await doInstance.handleMessage(c as unknown as WebSocket, JSON.stringify({ type: "leave_queue" }), t0 + 21_000);
    expect(c.last<{ type: string }>()?.type).toBe("left_queue");
    vi.useRealTimers();
  });

  it("prevents double-pairing across overlapping runTick calls and prunes disconnected entries", async () => {
    let releaseInit: (() => void) = () => {};
    const initStarted = new Promise<void>((resolve) => {
      releaseInit = resolve;
    });
    let allowFinish: (() => void) = () => {};
    const finishGate = new Promise<void>((resolve) => {
      allowFinish = resolve;
    });
    const initCalls: Array<{ path: string; body: unknown }> = [];
    const state = new FakeDoState();
    const env = {
      GAME_ROOM: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async (input: string | Request, init?: RequestInit) => {
            const url = typeof input === "string" ? input : input.url;
            const body = init?.body ? JSON.parse(String(init.body)) : null;
            initCalls.push({ path: url, body });
            if (initCalls.length === 1) {
              releaseInit();
              await finishGate;
            }
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          }
        })
      }
    } as unknown as Env;
    const doInstance = new MatchmakerDO(state as unknown as DurableObjectState, env);
    const t0 = 10_000;
    const a = connectPlayer(doInstance, "p1", "Anna", 1000, t0);
    const b = connectPlayer(doInstance, "p2", "Luca", 1000, t0);
    await doInstance.handleMessage(a as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0);

    const tick1 = doInstance.handleMessage(b as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0 + 10);
    await initStarted;
    const tick2 = doInstance.runTick(t0 + 20);
    allowFinish();
    await Promise.all([tick1, tick2]);
    expect(initCalls).toHaveLength(1);

    const orphan = connectPlayer(doInstance, "p9", "Ghost", 1000, t0 + 100);
    await doInstance.handleMessage(orphan as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0 + 100);
    const live = connectPlayer(doInstance, "p10", "Real", 1000, t0 + 150);
    orphan.close();
    await doInstance.handleMessage(live as unknown as WebSocket, JSON.stringify({ type: "join_queue" }), t0 + 200);
    expect(initCalls).toHaveLength(1);
  });

  it("handles malformed JSON payloads and reserves active_ranked locks on rematch", async () => {
    const initCalls: Array<{ path: string; body: unknown }> = [];
    const { doInstance } = makeMatchmaker(initCalls);
    const a = connectPlayer(doInstance, "p1", "Anna", 1000, 1000);
    await doInstance.handleMessage(a as unknown as WebSocket, "null", 1000);
    expect(a.last<{ type: string; code?: string }>()?.code).toBe("BAD_MESSAGE");

    const okRematch = await doInstance.fetch(
      new Request("https://matchmaker.internal/internal/start-rematch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomCode: "REM123", profileIds: ["p1", "p2"], now: 1000 })
      })
    );
    expect(okRematch.status).toBe(200);

    const conflictRematch = await doInstance.fetch(
      new Request("https://matchmaker.internal/internal/start-rematch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomCode: "OTHER1", profileIds: ["p1", "p3"], now: 1000 })
      })
    );
    expect(conflictRematch.status).toBe(409);
  });
});
