export const SUITS = ["denari", "coppe", "bastoni", "spade"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type Rank = (typeof RANKS)[number];

export type CardId = `${Suit}-${Rank}`;

export interface Card {
  suit: Suit;
  rank: Rank;
  id: CardId;
}

export const CARD_POINTS: Record<Rank, number> = {
  1: 11,
  2: 0,
  3: 10,
  4: 0,
  5: 0,
  6: 0,
  7: 0,
  8: 2,
  9: 3,
  10: 4
};

export const CARD_STRENGTH: Record<Rank, number> = {
  1: 10,
  3: 9,
  10: 8,
  9: 7,
  8: 6,
  7: 5,
  6: 4,
  5: 3,
  4: 2,
  2: 1
};

export function makeCard(suit: Suit, rank: Rank): Card {
  return { suit, rank, id: `${suit}-${rank}` };
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(makeCard(suit, rank));
    }
  }
  return deck;
}

export function shuffleDeck(deck: readonly Card[], rng: () => number = Math.random): Card[] {
  const copy = deck.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function parseCardId(raw: string): Card | null {
  if (typeof raw !== "string") return null;
  const parts = raw.split("-");
  if (parts.length !== 2) return null;
  const [suitRaw, rankRaw] = parts;
  if (!SUITS.includes(suitRaw as Suit)) return null;
  const rankNum = Number(rankRaw);
  if (!Number.isInteger(rankNum) || rankNum < 1 || rankNum > 10) return null;
  if (String(rankNum) !== rankRaw) return null;
  return makeCard(suitRaw as Suit, rankNum as Rank);
}

export function getCardPoints(card: Card): number {
  return CARD_POINTS[card.rank];
}

export function getCardStrength(card: Card): number {
  return CARD_STRENGTH[card.rank];
}

export function sumCardPoints(cards: readonly Card[]): number {
  let total = 0;
  for (const card of cards) {
    total += CARD_POINTS[card.rank];
  }
  return total;
}

export function getCardImagePath(card: Card | CardId): string {
  const id = typeof card === "string" ? card : card.id;
  return `/cards/${id}.webp`;
}
