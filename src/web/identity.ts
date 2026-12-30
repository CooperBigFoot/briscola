import { detectLocale, type Locale } from "../shared/i18n";
import type { AvatarId, LeaderboardResponse, ProfileSummary } from "../shared/protocol";

const TOKEN_KEY = "briscola-guest-token";
const LOCALE_KEY = "briscola-locale";

export function loadStoredLocale(): Locale {
  try {
    const saved = window.localStorage.getItem(LOCALE_KEY);
    if (saved === "it" || saved === "en") return saved;
  } catch {
  }
  return detectLocale(typeof navigator !== "undefined" ? navigator.language : undefined);
}

export function saveStoredLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_KEY, locale);
  } catch {
  }
}

export function loadStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
  }
}

export interface AuthSession {
  token: string;
  profile: ProfileSummary;
}

export async function ensureGuestSession(): Promise<AuthSession> {
  const existing = loadStoredToken();
  const res = await fetch("/api/profile", {
    method: "POST",
    headers: existing ? { Authorization: `Bearer ${existing}` } : {}
  });
  if (!res.ok) {
    throw new Error("Could not initialize guest profile");
  }
  const data = (await res.json()) as AuthSession;
  saveStoredToken(data.token);
  return data;
}

export async function saveProfileChanges(
  token: string,
  patch: { nickname?: string; avatar?: AvatarId }
): Promise<ProfileSummary> {
  const res = await fetch("/api/profile", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(patch)
  });
  if (!res.ok) {
    throw new Error("Profile update failed");
  }
  const data = (await res.json()) as { profile: ProfileSummary };
  return data.profile;
}

export async function importTransferCode(code: string): Promise<AuthSession> {
  const res = await fetch("/api/profile/transfer", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code })
  });
  if (!res.ok) {
    throw new Error("Transfer code invalid");
  }
  const data = (await res.json()) as AuthSession;
  saveStoredToken(data.token);
  return data;
}

export async function fetchLeaderboard(
  scope: "weekly" | "all-time",
  token: string | null
): Promise<LeaderboardResponse> {
  const res = await fetch(`/api/leaderboard?scope=${scope}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}
  });
  if (!res.ok) {
    throw new Error("Could not load leaderboard");
  }
  return (await res.json()) as LeaderboardResponse;
}

export async function createPrivateRoom(token: string): Promise<{ roomCode: string; invitePath: string }> {
  const res = await fetch("/api/rooms", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    throw new Error("Could not create room");
  }
  return (await res.json()) as { roomCode: string; invitePath: string };
}
