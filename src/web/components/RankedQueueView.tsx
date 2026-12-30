import { BOT_PROFILES } from "../../shared/ai";
import { t, type Locale } from "../../shared/i18n";

interface RankedQueueViewProps {
  locale: Locale;
  elo: number;
  tolerance: number;
  waitMs: number;
  fallbackAvailable: boolean;
  onPlayGino: () => void;
  onKeepWaiting: () => void;
  onCancel: () => void;
}

export function RankedQueueView({
  locale,
  elo,
  tolerance,
  waitMs,
  fallbackAvailable,
  onPlayGino,
  onKeepWaiting,
  onCancel
}: RankedQueueViewProps) {
  const seconds = Math.floor(waitMs / 1000);
  const toleranceText = tolerance < 0 ? "∞" : `±${tolerance}`;

  return (
    <main className="panel-body">
      <div className="paper-card" style={{ textAlign: "center" }}>
        <img
          src="/art/moka-mascot.webp"
          alt=""
          style={{ width: 140, height: "auto", margin: "0 auto 8px", display: "block" }}
        />
        <h1>{t(locale, "queue.title")}</h1>
        <p className="muted" style={{ margin: 0 }}>{t(locale, "queue.subtitle")}</p>

        <div className="queue-stats">
          <div className="stat-tile">
            <div className="label">{t(locale, "queue.elo")}</div>
            <div className="val">{elo}</div>
          </div>
          <div className="stat-tile">
            <div className="label">{t(locale, "queue.tolerance")}</div>
            <div className="val">{toleranceText}</div>
          </div>
          <div className="stat-tile">
            <div className="label">{t(locale, "queue.waiting")}</div>
            <div className="val">{seconds}s</div>
          </div>
        </div>

        {fallbackAvailable && (
          <div className="fallback-box" style={{ textAlign: "left" }}>
            <div className="fallback-head">
              <img src={BOT_PROFILES.medium.avatarPath} alt="Gino" />
              <div>
                <strong style={{ display: "block", fontSize: "1rem" }}>
                  {t(locale, "queue.fallbackTitle")}
                </strong>
                <span className="muted" style={{ fontSize: "0.84rem" }}>
                  {t(locale, "queue.fallbackBody")}
                </span>
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="btn primary" style={{ flex: 1 }} onClick={onPlayGino}>
                {t(locale, "queue.playGino")}
              </button>
              <button type="button" className="btn" style={{ flex: 1 }} onClick={onKeepWaiting}>
                {t(locale, "queue.keepWaiting")}
              </button>
            </div>
          </div>
        )}

        <div style={{ marginTop: 16 }}>
          <button type="button" className="btn sm" onClick={onCancel}>
            {t(locale, "queue.cancel")}
          </button>
        </div>
      </div>
    </main>
  );
}
