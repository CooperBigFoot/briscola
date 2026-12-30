import type { CardId } from "./cards";
import type { MatchFormat, PlayerCount, PlayerView } from "./rules";

export const AVATAR_IDS = ["moka", "coin", "cup", "club", "sword", "sun"] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

export const EMOTE_IDS = ["coffee", "sweat", "clap", "briscola", "laugh", "gg"] as const;
export type EmoteId = (typeof EMOTE_IDS)[number];

export interface ProfileSummary {
  id: string;
  nickname: string;
  avatar: AvatarId;
  transferCode?: string;
  eloAllTime: number;
  winsAllTime: number;
  drawsAllTime: number;
  lossesAllTime: number;
  matchesAllTime: number;
  eloWeekly: number;
  winsWeekly: number;
  drawsWeekly: number;
  lossesWeekly: number;
  matchesWeekly: number;
}

export interface RoomSeatInfo {
  seatIndex: number;
  profileId: string;
  nickname: string;
  avatar: AvatarId;
  elo: number;
  connected: boolean;
  disconnectedAt: number | null;
  isHost: boolean;
  rematchAccepted: boolean;
}

export interface RoomSettings {
  playerCount: PlayerCount;
  format: MatchFormat;
  obbligoDiBriscola: boolean;
  showLiveScore: boolean;
}

export interface EloChangeReport {
  oldAllTime: number;
  newAllTime: number;
  deltaAllTime: number;
  oldWeekly: number;
  newWeekly: number;
  deltaWeekly: number;
}

export interface RoomSnapshot {
  roomCode: string;
  mode: "private" | "ranked";
  status: "lobby" | "playing" | "finished";
  settings: RoomSettings;
  hostProfileId: string | null;
  seats: Array<RoomSeatInfo | null>;
  turnDeadlineAt: number | null;
  disconnectDeadlineBySeat: Record<number, number>;
  game: PlayerView | null;
  eloChanges: Record<string, EloChangeReport> | null;
}

export interface LeaderboardEntry {
  rank: number;
  profileId: string;
  nickname: string;
  avatar: AvatarId;
  elo: number;
  wins: number;
  draws: number;
  losses: number;
  matches: number;
}

export interface LeaderboardResponse {
  scope: "weekly" | "all-time";
  weekKey: string;
  nextResetUtc: number;
  minMatches: number;
  entries: LeaderboardEntry[];
  me: {
    profileId: string;
    nickname: string;
    avatar: AvatarId;
    elo: number;
    wins: number;
    draws: number;
    losses: number;
    matches: number;
    rank: number | null;
    qualified: boolean;
  } | null;
}

export type MatchmakerClientMessage =
  | { type: "join_queue" }
  | { type: "leave_queue" }
  | { type: "ping" };

export type MatchmakerServerMessage =
  | { type: "queued"; elo: number; tolerance: number; waitMs: number; position: number }
  | { type: "fallback_available"; waitMs: number }
  | { type: "match_found"; roomCode: string; opponentNickname: string; opponentAvatar: AvatarId }
  | { type: "left_queue" }
  | { type: "error"; code: string; message: string }
  | { type: "pong" };

export type RoomClientMessage =
  | { type: "claim_seat"; seatIndex: number }
  | { type: "update_settings"; settings: Partial<RoomSettings> }
  | { type: "start_game" }
  | { type: "play_card"; cardId: CardId }
  | { type: "next_hand" }
  | { type: "request_rematch" }
  | { type: "return_to_lobby" }
  | { type: "leave_table" }
  | { type: "emote"; emoteId: EmoteId }
  | { type: "ping" };

export type RoomServerMessage =
  | { type: "snapshot"; snapshot: RoomSnapshot }
  | { type: "emote"; seatIndex: number; nickname: string; emoteId: EmoteId; sentAt: number }
  | { type: "room_full" }
  | { type: "error"; code: string; message: string }
  | { type: "pong" };

export function sanitizeNickname(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2 || trimmed.length > 20) return null;
  return trimmed;
}

export function isValidAvatar(raw: string): raw is AvatarId {
  return AVATAR_IDS.includes(raw as AvatarId);
}

export function isValidEmote(raw: string): raw is EmoteId {
  return EMOTE_IDS.includes(raw as EmoteId);
}

export function getAvatarPath(avatar: AvatarId): string {
  return `/art/avatars/${avatar}.svg`;
}
