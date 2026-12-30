import { useEffect, useState, type FormEvent } from "react";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CONTACT_MAX_LENGTH,
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_MESSAGE_MIN_LENGTH,
  GITHUB_NEW_ISSUE_URL,
  type FeedbackCategory,
  type FeedbackContext
} from "../../shared/feedback";
import { t, type Locale, type TranslationKey } from "../../shared/i18n";
import { submitFeedbackRequest } from "../feedback";

interface FeedbackModalProps {
  locale: Locale;
  token: string | null;
  context: FeedbackContext;
  onClose: () => void;
}

const CATEGORY_LABEL_KEY: Record<FeedbackCategory, TranslationKey> = {
  bug: "feedback.categoryBug",
  suggestion: "feedback.categorySuggestion",
  other: "feedback.categoryOther"
};

export function FeedbackModal({
  locale,
  token,
  context,
  onClose
}: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedMessage = message.trim();
    if (trimmedMessage.length < FEEDBACK_MESSAGE_MIN_LENGTH) {
      setErrorText(
        t(locale, "feedback.errorTooShort", { min: FEEDBACK_MESSAGE_MIN_LENGTH })
      );
      return;
    }
    if (trimmedMessage.length > FEEDBACK_MESSAGE_MAX_LENGTH) {
      setErrorText(
        t(locale, "feedback.errorTooLong", { max: FEEDBACK_MESSAGE_MAX_LENGTH })
      );
      return;
    }
    if (contact.trim().length > FEEDBACK_CONTACT_MAX_LENGTH) {
      setErrorText(
        t(locale, "feedback.errorContactTooLong", { max: FEEDBACK_CONTACT_MAX_LENGTH })
      );
      return;
    }

    setErrorText(null);
    setSubmitting(true);
    try {
      const result = await submitFeedbackRequest({
        token,
        locale,
        category,
        message: trimmedMessage,
        contact,
        website,
        context
      });

      if (result.ok) {
        setSubmitted(true);
        return;
      }

      if (result.kind === "rate_limited") {
        setErrorText(t(locale, "feedback.errorRateLimit"));
        return;
      }

      if (result.kind === "validation" && result.code === "INVALID_CONTACT") {
        setErrorText(
          t(locale, "feedback.errorContactTooLong", { max: FEEDBACK_CONTACT_MAX_LENGTH })
        );
        return;
      }

      if (result.kind === "validation" && result.code === "INVALID_MESSAGE") {
        setErrorText(
          t(locale, "feedback.errorTooShort", { min: FEEDBACK_MESSAGE_MIN_LENGTH })
        );
        return;
      }

      setErrorText(t(locale, "feedback.errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, "feedback.title")}
    >
      <div className="modal-card">
        <div className="modal-head">
          <h2>{t(locale, "feedback.title")}</h2>
          <button type="button" className="btn sm" onClick={onClose}>
            {t(locale, "common.close")}
          </button>
        </div>

        {submitted ? (
          <div className="feedback-success">
            <h3>{t(locale, "feedback.successTitle")}</h3>
            <p className="muted">{t(locale, "feedback.successBody")}</p>
            <button type="button" className="btn teal full" onClick={onClose}>
              {t(locale, "common.close")}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <p className="muted feedback-subtitle">{t(locale, "feedback.subtitle")}</p>

            <label className="muted feedback-label">{t(locale, "feedback.category")}</label>
            <div className="seg-row">
              {FEEDBACK_CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`seg-btn ${category === item ? "active" : ""}`}
                  aria-pressed={category === item}
                  onClick={() => setCategory(item)}
                >
                  {t(locale, CATEGORY_LABEL_KEY[item])}
                </button>
              ))}
            </div>

            <div className="feedback-label-row">
              <label className="muted feedback-label" htmlFor="feedback-message">
                {t(locale, "feedback.messageLabel")}
              </label>
              <span className="feedback-counter">
                {message.trim().length}/{FEEDBACK_MESSAGE_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="feedback-message"
              className="text-input feedback-textarea"
              rows={4}
              maxLength={FEEDBACK_MESSAGE_MAX_LENGTH}
              placeholder={t(locale, "feedback.messagePlaceholder")}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errorText) setErrorText(null);
              }}
              required
            />

            <label className="muted feedback-label" htmlFor="feedback-contact">
              {t(locale, "feedback.contactLabel")}
            </label>
            <input
              id="feedback-contact"
              type="text"
              className="text-input feedback-contact-input"
              maxLength={FEEDBACK_CONTACT_MAX_LENGTH}
              placeholder={t(locale, "feedback.contactPlaceholder")}
              value={contact}
              onChange={(e) => {
                setContact(e.target.value);
                if (errorText) setErrorText(null);
              }}
            />

            <input
              type="text"
              name="website"
              className="hp-field"
              tabIndex={-1}
              autoComplete="nope"
              data-1p-ignore="true"
              data-lpignore="true"
              aria-hidden="true"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />

            {errorText && (
              <p className="form-error" role="alert">
                {errorText}
              </p>
            )}

            <button
              type="submit"
              className="btn teal full feedback-submit"
              disabled={submitting}
            >
              {submitting ? t(locale, "feedback.submitting") : t(locale, "feedback.submit")}
            </button>
          </form>
        )}

        <div className="feedback-footer">
          <span className="muted">{t(locale, "feedback.githubPrompt")}</span>{" "}
          <a
            className="feedback-github-link"
            href={GITHUB_NEW_ISSUE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t(locale, "feedback.githubIssueLink")}
          </a>
        </div>
      </div>
    </div>
  );
}
