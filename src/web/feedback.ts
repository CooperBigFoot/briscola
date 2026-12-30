import type {
  FeedbackCategory,
  FeedbackContext,
  FeedbackSubmissionPayload
} from "../shared/feedback";
import type { Locale } from "../shared/i18n";

export type FeedbackSubmitResult =
  | { ok: true }
  | { ok: false; kind: "rate_limited" | "validation" | "network"; code?: string };

export interface SubmitFeedbackOptions {
  token: string | null;
  locale: Locale;
  category: FeedbackCategory;
  message: string;
  contact: string;
  website: string;
  context: FeedbackContext;
}

export function collectDiagnosticContext(
  locale: Locale,
  base: FeedbackContext
): FeedbackContext {
  const ctx: FeedbackContext = {
    ...base,
    locale
  };

  if (typeof window !== "undefined") {
    ctx.path = window.location.pathname;
    if (window.innerWidth > 0 && window.innerHeight > 0) {
      ctx.viewport = {
        width: window.innerWidth,
        height: window.innerHeight
      };
    }
  }

  if (typeof navigator !== "undefined" && navigator.userAgent) {
    ctx.userAgent = navigator.userAgent;
  }

  return ctx;
}

export async function submitFeedbackRequest(
  options: SubmitFeedbackOptions
): Promise<FeedbackSubmitResult> {
  const payload: FeedbackSubmissionPayload = {
    category: options.category,
    message: options.message,
    contact: options.contact.trim() ? options.contact.trim() : undefined,
    website: options.website || undefined,
    context: collectDiagnosticContext(options.locale, options.context)
  };

  const headers: Record<string, string> = {
    "content-type": "application/json"
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  try {
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      return { ok: true };
    }
    if (res.status === 429) {
      return { ok: false, kind: "rate_limited" };
    }
    if (res.status === 400) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, kind: "validation", code: data?.error };
    }
    return { ok: false, kind: "network" };
  } catch {
    return { ok: false, kind: "network" };
  }
}
