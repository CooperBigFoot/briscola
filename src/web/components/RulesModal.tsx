import { t, type Locale } from "../../shared/i18n";

interface RulesModalProps {
  locale: Locale;
  onClose: () => void;
}

const VALUE_SAMPLES = [
  { id: "denari-1", label: "A · 11" },
  { id: "coppe-3", label: "3 · 10" },
  { id: "bastoni-10", label: "Re · 4" },
  { id: "denari-9", label: "Cav · 3" },
  { id: "spade-8", label: "Fan · 2" }
];

export function RulesModal({ locale, onClose }: RulesModalProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t(locale, "rules.title")}>
      <div className="modal-card">
        <div className="modal-head">
          <h2>{t(locale, "rules.title")}</h2>
          <button type="button" className="btn sm" onClick={onClose}>
            {t(locale, "common.close")}
          </button>
        </div>

        <div className="rules-sample-row">
          {VALUE_SAMPLES.map((sample) => (
            <div key={sample.id} className="rules-sample">
              <img src={`/cards/${sample.id}.webp`} alt={sample.label} />
              <span>{sample.label}</span>
            </div>
          ))}
        </div>

        <div className="rules-section">
          <h3>{t(locale, "rules.goalTitle")}</h3>
          <p>{t(locale, "rules.goalBody")}</p>
        </div>

        <div className="rules-section">
          <h3>{t(locale, "rules.valuesTitle")}</h3>
          <p>{t(locale, "rules.valuesBody")}</p>
        </div>

        <div className="rules-section">
          <h3>{t(locale, "rules.playTitle")}</h3>
          <p>{t(locale, "rules.playBody")}</p>
        </div>

        <div className="rules-section">
          <h3>{t(locale, "rules.obbligoTitle")}</h3>
          <p>{t(locale, "rules.obbligoBody")}</p>
        </div>
      </div>
    </div>
  );
}
