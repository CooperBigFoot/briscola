import { GITHUB_REPO_URL } from "../../shared/feedback";
import { t, type Locale } from "../../shared/i18n";

interface LandingViewProps {
  locale: Locale;
  creatingRoom: boolean;
  onQuickMatch: () => void;
  onCreateFriendsRoom: () => void;
  onOpenSolo: () => void;
  onOpenLeaderboard: () => void;
  onOpenRules: () => void;
  onOpenFeedback: () => void;
}

export function LandingView({
  locale,
  creatingRoom,
  onQuickMatch,
  onCreateFriendsRoom,
  onOpenSolo,
  onOpenLeaderboard,
  onOpenRules,
  onOpenFeedback
}: LandingViewProps) {
  return (
    <main className="landing-main">
      <div className="landing-poster">
        <section className="hero-copy">
          <span className="hero-badge">{t(locale, "landing.badge")}</span>
          <img
            className="hero-logo"
            src="/art/logo-briscola.webp"
            alt={t(locale, "brand.name")}
          />
          <p className="hero-tagline">{t(locale, "brand.tagline")}</p>

          <div className="action-stack">
            <button type="button" className="cta-card primary" onClick={onQuickMatch}>
              <span className="cta-title">{t(locale, "landing.quickMatch")}</span>
              <span className="cta-sub">{t(locale, "landing.quickMatchSub")}</span>
            </button>

            <button
              type="button"
              className="cta-card secondary"
              onClick={onCreateFriendsRoom}
              disabled={creatingRoom}
            >
              <span className="cta-title">{t(locale, "landing.friends")}</span>
              <span className="cta-sub">{t(locale, "landing.friendsSub")}</span>
            </button>

            <button type="button" className="cta-card" onClick={onOpenSolo}>
              <span className="cta-title">{t(locale, "landing.solo")}</span>
              <span className="cta-sub">{t(locale, "landing.soloSub")}</span>
            </button>
          </div>

          <div className="secondary-links">
            <button type="button" className="poster-link" onClick={onOpenLeaderboard}>
              {t(locale, "landing.leaderboard")}
            </button>
            <button type="button" className="poster-link" onClick={onOpenRules}>
              {t(locale, "landing.rules")}
            </button>
            <button type="button" className="poster-link" onClick={onOpenFeedback}>
              {t(locale, "landing.feedback")}
            </button>
            <a
              className="poster-link poster-link--external"
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t(locale, "landing.githubAria")}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              <span>{t(locale, "landing.github")}</span>
            </a>
          </div>
        </section>

        <section className="hero-visual">
          <img
            className="hero-mascot"
            src="/art/moka-mascot.webp"
            alt={t(locale, "landing.heroAlt")}
          />
        </section>
      </div>
    </main>
  );
}
