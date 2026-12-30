import { t, type Locale } from "../../shared/i18n";

interface LandingViewProps {
  locale: Locale;
  creatingRoom: boolean;
  onQuickMatch: () => void;
  onCreateFriendsRoom: () => void;
  onOpenSolo: () => void;
  onOpenLeaderboard: () => void;
  onOpenRules: () => void;
}

export function LandingView({
  locale,
  creatingRoom,
  onQuickMatch,
  onCreateFriendsRoom,
  onOpenSolo,
  onOpenLeaderboard,
  onOpenRules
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
