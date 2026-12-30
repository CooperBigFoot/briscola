import { t, type Locale } from "../../shared/i18n";
import { getAvatarPath, type ProfileSummary } from "../../shared/protocol";

interface TopBarProps {
  locale: Locale;
  muted: boolean;
  profile: ProfileSummary | null;
  hideBrand?: boolean;
  onLocaleChange: (locale: Locale) => void;
  onToggleMute: () => void;
  onOpenProfile: () => void;
  onGoHome: () => void;
}

export function TopBar({
  locale,
  muted,
  profile,
  hideBrand = false,
  onLocaleChange,
  onToggleMute,
  onOpenProfile,
  onGoHome
}: TopBarProps) {
  return (
    <header className="topbar">
      {!hideBrand && (
        <button
          type="button"
          className="topbar-brand"
          onClick={onGoHome}
          aria-label={t(locale, "nav.home")}
        >
          <img src="/art/logo-briscola.webp" alt={t(locale, "brand.name")} />
        </button>
      )}
      <div className="topbar-actions">
        {profile && (
          <button
            type="button"
            className="pill-btn"
            onClick={onOpenProfile}
            aria-label={`${profile.nickname} (${t(locale, "nav.profile")})`}
          >
            <img
              className="profile-chip-avatar"
              src={getAvatarPath(profile.avatar)}
              alt=""
            />
            <span>{profile.nickname}</span>
          </button>
        )}
        <button
          type="button"
          className="pill-btn icon-only"
          onClick={onToggleMute}
          aria-label={t(locale, muted ? "nav.soundOff" : "nav.soundOn")}
          title={t(locale, muted ? "nav.soundOff" : "nav.soundOn")}
        >
          {muted ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>
        <div
          className="lang-toggle"
          role="group"
          aria-label={locale === "it" ? "Lingua" : "Language"}
        >
          <button
            type="button"
            className={locale === "it" ? "active" : ""}
            onClick={() => onLocaleChange("it")}
            aria-pressed={locale === "it"}
          >
            IT
          </button>
          <button
            type="button"
            className={locale === "en" ? "active" : ""}
            onClick={() => onLocaleChange("en")}
            aria-pressed={locale === "en"}
          >
            EN
          </button>
        </div>
      </div>
    </header>
  );
}
