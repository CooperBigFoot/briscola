export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  MATCHMAKER: DurableObjectNamespace;
  GAME_ROOM: DurableObjectNamespace;
}

export interface AuthenticatedPlayer {
  profileId: string;
  nickname: string;
  avatar: "moka" | "coin" | "cup" | "club" | "sword" | "sun";
  elo: number;
}
