import { t, type Locale, type TranslationKey } from "../../shared/i18n";
import { EMOTE_IDS, type EmoteId } from "../../shared/protocol";

const EMOTE_ICONS: Record<EmoteId, string> = {
  coffee: "☕",
  sweat: "💦",
  clap: "👏",
  briscola: "🔥",
  laugh: "😄",
  gg: "🤝"
};

export function getEmoteDisplay(locale: Locale, emoteId: EmoteId): string {
  return `${EMOTE_ICONS[emoteId]} ${t(locale, `emote.${emoteId}` as TranslationKey)}`;
}

interface EmotePickerProps {
  locale: Locale;
  onSelect: (emoteId: EmoteId) => void;
}

export function EmotePicker({ locale, onSelect }: EmotePickerProps) {
  return (
    <div className="emote-popover" role="menu" aria-label={t(locale, "table.emotes")}>
      {EMOTE_IDS.map((emoteId) => (
        <button
          key={emoteId}
          type="button"
          className="emote-choice"
          onClick={() => onSelect(emoteId)}
          role="menuitem"
        >
          {getEmoteDisplay(locale, emoteId)}
        </button>
      ))}
    </div>
  );
}
