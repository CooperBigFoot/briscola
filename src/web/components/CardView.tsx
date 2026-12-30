import { getCardImagePath, type Card } from "../../shared/cards";

interface CardViewProps {
  card?: Card;
  faceDown?: boolean;
  className?: string;
  alt?: string;
}

export function CardView({ card, faceDown = false, className = "", alt }: CardViewProps) {
  const src = faceDown || !card ? "/cards/back.svg" : getCardImagePath(card);
  const label = alt ?? (faceDown || !card ? "Card back" : `${card.rank} of ${card.suit}`);
  return (
    <img
      src={src}
      alt={label}
      className={`card-img ${className}`.trim()}
      draggable={false}
    />
  );
}
