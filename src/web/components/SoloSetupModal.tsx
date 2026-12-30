import { useState } from "react";
import { BOT_PROFILES, type BotDifficulty } from "../../shared/ai";
import { t, type Locale } from "../../shared/i18n";
import type { MatchFormat } from "../../shared/rules";
import type { SoloConfig } from "../solo-session";

interface SoloSetupModalProps {
  locale: Locale;
  onClose: () => void;
  onStart: (config: SoloConfig) => void;
}

export function SoloSetupModal({ locale, onClose, onStart }: SoloSetupModalProps) {
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [format, setFormat] = useState<MatchFormat>("single");
  const [obbligo, setObbligo] = useState(false);
  const [showLiveScore, setShowLiveScore] = useState(true);

  const difficulties: BotDifficulty[] = ["easy", "medium", "hard"];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t(locale, "solo.title")}>
      <div className="modal-card">
        <div className="modal-head">
          <h2>{t(locale, "solo.title")}</h2>
          <button type="button" className="btn sm" onClick={onClose}>
            {t(locale, "common.close")}
          </button>
        </div>

        <label className="muted" style={{ fontWeight: 700 }}>{t(locale, "solo.opponent")}</label>
        <div className="bot-grid">
          {difficulties.map((diff) => {
            const bot = BOT_PROFILES[diff];
            return (
              <button
                key={diff}
                type="button"
                className={`bot-option ${difficulty === diff ? "selected" : ""}`}
                onClick={() => setDifficulty(diff)}
              >
                <img src={bot.avatarPath} alt={bot.name} />
                <span className="bot-name">{bot.name}</span>
                <span className="bot-diff">{t(locale, `solo.${diff}`)}</span>
              </button>
            );
          })}
        </div>

        <label className="muted" style={{ fontWeight: 700 }}>{t(locale, "solo.format")}</label>
        <div className="seg-row">
          <button
            type="button"
            className={`seg-btn ${format === "single" ? "active" : ""}`}
            onClick={() => setFormat("single")}
          >
            {t(locale, "solo.single")}
          </button>
          <button
            type="button"
            className={`seg-btn ${format === "bo3" ? "active" : ""}`}
            onClick={() => setFormat("bo3")}
          >
            {t(locale, "solo.bo3")}
          </button>
        </div>

        <label className="toggle-row">
          <span className="toggle-label">
            <strong>{t(locale, "solo.obbligo")}</strong>
            <span>{t(locale, "solo.obbligoHint")}</span>
          </span>
          <input
            type="checkbox"
            className="switch-input"
            checked={obbligo}
            onChange={(e) => setObbligo(e.target.checked)}
          />
        </label>

        <label className="toggle-row">
          <span className="toggle-label">
            <strong>{t(locale, "solo.liveScore")}</strong>
          </span>
          <input
            type="checkbox"
            className="switch-input"
            checked={showLiveScore}
            onChange={(e) => setShowLiveScore(e.target.checked)}
          />
        </label>

        <button
          type="button"
          className="btn primary full"
          onClick={() => onStart({ difficulty, format, obbligoDiBriscola: obbligo, showLiveScore })}
        >
          {t(locale, "solo.start")}
        </button>
      </div>
    </div>
  );
}
