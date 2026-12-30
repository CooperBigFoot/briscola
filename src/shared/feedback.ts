import type { Locale } from "./i18n";

export const FEEDBACK_CATEGORIES = ["bug", "suggestion", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_GAME_MODES = ["solo", "private", "ranked"] as const;
export type FeedbackGameMode = (typeof FEEDBACK_GAME_MODES)[number];

export const FEEDBACK_MESSAGE_MIN_LENGTH = 5;
export const FEEDBACK_MESSAGE_MAX_LENGTH = 2000;
export const FEEDBACK_CONTACT_MAX_LENGTH = 120;
export const FEEDBACK_RATE_LIMIT_PER_HOUR = 5;
export const FEEDBACK_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

export const GITHUB_REPO_URL = "https://github.com/CooperBigFoot/briscola";
export const GITHUB_NEW_ISSUE_URL = "https://github.com/CooperBigFoot/briscola/issues/new";

export interface FeedbackViewport {
  width: number;
  height: number;
}

export interface FeedbackContext {
  screen?: string;
  path?: string;
  locale?: Locale;
  viewport?: FeedbackViewport;
  userAgent?: string;
  gameMode?: FeedbackGameMode;
  roomCode?: string;
  gamePhase?: string;
}

export interface FeedbackSubmissionPayload {
  category: FeedbackCategory;
  message: string;
  contact?: string;
  website?: string;
  context?: FeedbackContext;
}

export function isValidFeedbackCategory(raw: unknown): raw is FeedbackCategory {
  return typeof raw === "string" && FEEDBACK_CATEGORIES.includes(raw as FeedbackCategory);
}

export function isValidFeedbackGameMode(raw: unknown): raw is FeedbackGameMode {
  return typeof raw === "string" && FEEDBACK_GAME_MODES.includes(raw as FeedbackGameMode);
}
