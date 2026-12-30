import {
  createGuestProfile,
  generateRoomCode,
  getLeaderboard,
  getProfileByToken,
  transferProfileByCode,
  updateProfile
} from "./db";
import type { Env } from "./env";
import { GameRoomDO } from "./game-room";
import { MatchmakerDO } from "./matchmaker";

export { MatchmakerDO, GameRoomDO };

function extractBearerToken(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (header?.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("token");
  return queryToken ? queryToken.trim() : null;
}

function jsonError(status: number, code: string, message: string): Response {
  return Response.json({ error: code, message }, { status });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rewriteSocialMeta(response: Response, origin: string, pageUrl: string): Response {
  const ogImageUrl = `${origin}/og-card.png`;
  return new HTMLRewriter()
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute("content", ogImageUrl);
      }
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute("content", ogImageUrl);
      }
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", pageUrl);
      }
    })
    .transform(response);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/api/profile" && request.method === "POST") {
      const existingToken = extractBearerToken(request);
      if (existingToken) {
        const existing = await getProfileByToken(env.DB, existingToken);
        if (existing) {
          return Response.json({ token: existingToken, profile: existing });
        }
      }
      const created = await createGuestProfile(env.DB);
      return Response.json(created, { status: 201 });
    }

    if (pathname === "/api/profile" && request.method === "PATCH") {
      const token = extractBearerToken(request);
      const profile = await getProfileByToken(env.DB, token);
      if (!profile) return jsonError(401, "UNAUTHORIZED", "Invalid profile token");
      const rawBody: unknown = await request.json().catch(() => null);
      if (!isPlainObject(rawBody)) {
        return jsonError(400, "INVALID_PROFILE", "Invalid request body");
      }
      const body = {
        nickname: typeof rawBody.nickname === "string" ? rawBody.nickname : undefined,
        avatar: typeof rawBody.avatar === "string" ? rawBody.avatar : undefined
      };
      const updated = await updateProfile(env.DB, profile.id, body);
      if (!updated) return jsonError(400, "INVALID_PROFILE", "Invalid nickname or avatar");
      return Response.json({ profile: updated });
    }

    if (pathname === "/api/profile/transfer" && request.method === "POST") {
      const rawBody: unknown = await request.json().catch(() => null);
      if (!isPlainObject(rawBody) || typeof rawBody.code !== "string" || !rawBody.code) {
        return jsonError(400, "INVALID_CODE", "Transfer code is required");
      }
      const transferred = await transferProfileByCode(env.DB, rawBody.code);
      if (!transferred) return jsonError(404, "CODE_NOT_FOUND", "Transfer code not found");
      return Response.json(transferred);
    }

    if (pathname === "/api/leaderboard" && request.method === "GET") {
      const scopeParam = url.searchParams.get("scope");
      const scope: "weekly" | "all-time" = scopeParam === "all-time" ? "all-time" : "weekly";
      const token = extractBearerToken(request);
      const profile = await getProfileByToken(env.DB, token);
      const board = await getLeaderboard(env.DB, scope, profile?.id ?? null);
      return Response.json(board);
    }

    if (pathname === "/api/rooms" && request.method === "POST") {
      const token = extractBearerToken(request);
      const profile = await getProfileByToken(env.DB, token);
      if (!profile) return jsonError(401, "UNAUTHORIZED", "Valid profile token required");
      const roomCode = generateRoomCode();
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomCode));
      const res = await stub.fetch("https://room.internal/internal/init-private", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          roomCode,
          host: {
            profileId: profile.id,
            nickname: profile.nickname,
            avatar: profile.avatar,
            elo: profile.eloAllTime
          }
        })
      });
      if (!res.ok) return jsonError(500, "ROOM_CREATE_FAILED", "Could not create room");
      return Response.json({ roomCode, invitePath: `/room/${roomCode}` }, { status: 201 });
    }

    if (pathname.startsWith("/api/rooms/") && request.method === "GET") {
      const roomCode = pathname.slice("/api/rooms/".length).trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(roomCode)) {
        return jsonError(400, "INVALID_ROOM_CODE", "Invalid room code");
      }
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomCode));
      return stub.fetch("https://room.internal/internal/info");
    }

    if (pathname === "/ws/matchmaker") {
      const token = extractBearerToken(request);
      const profile = await getProfileByToken(env.DB, token);
      if (!profile) return jsonError(401, "UNAUTHORIZED", "Valid profile token required");
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName("global"));
      const headers = new Headers(request.headers);
      headers.set("x-profile-id", profile.id);
      headers.set("x-nickname", encodeURIComponent(profile.nickname));
      headers.set("x-avatar", profile.avatar);
      headers.set("x-elo", String(profile.eloAllTime));
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    if (pathname.startsWith("/ws/room/")) {
      const roomCode = pathname.slice("/ws/room/".length).trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(roomCode)) {
        return jsonError(400, "INVALID_ROOM_CODE", "Invalid room code");
      }
      const token = extractBearerToken(request);
      const profile = await getProfileByToken(env.DB, token);
      if (!profile) return jsonError(401, "UNAUTHORIZED", "Valid profile token required");
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomCode));
      const headers = new Headers(request.headers);
      headers.set("x-profile-id", profile.id);
      headers.set("x-nickname", encodeURIComponent(profile.nickname));
      headers.set("x-avatar", profile.avatar);
      headers.set("x-elo", String(profile.eloAllTime));
      return stub.fetch(new Request(request.url, { method: request.method, headers }));
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get("content-type") ?? "";
    if (request.method === "GET" && contentType.includes("text/html")) {
      return rewriteSocialMeta(assetResponse, url.origin, url.href);
    }
    return assetResponse;
  }
};
