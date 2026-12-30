import { getCardImagePath, type Card } from "../../shared/cards";
import type { Locale } from "../../shared/i18n";

const SUIT_NAMES: Record<Card["suit"], Record<Locale, string>> = {
  denari: { it: "Denari", en: "Coins" },
  coppe: { it: "Coppe", en: "Cups" },
  bastoni: { it: "Bastoni", en: "Clubs" },
  spade: { it: "Spade", en: "Swords" }
};

interface CardViewProps {
  card?: Card;
  faceDown?: boolean;
  className?: string;
  alt?: string;
  locale?: Locale;
}

export function CardView({ card, faceDown = false, className = "", alt, locale = "it" }: CardViewProps) {
  const src = faceDown || !card ? "/cards/back.svg" : getCardImagePath(card);
  const label =
    alt ??
    (faceDown || !card
      ? locale === "it"
        ? "Retro carta"
        : "Card back"
      : locale === "it"
        ? `${card.rank} di ${SUIT_NAMES[card.suit].it}`
        : `${card.rank} of ${SUIT_NAMES[card.suit].en}`);
  return (
    <img
      src={src}
      alt={label}
      className={`card-img ${className}`.trim()}
      draggable={false}
    />
  );
}
