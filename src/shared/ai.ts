import {
  createDeck,
  getCardPoints,
  getCardStrength,
  shuffleDeck,
  type Card,
  type CardId,
  type Suit
} from "./cards";
import {
  getLegalCards,
  resolveTrickWinner,
  type PlayedCard,
  type RulesConfig
} from "./rules";

export type BotDifficulty = "easy" | "medium" | "hard";

export interface BotProfile {
  difficulty: BotDifficulty;
  name: string;
  avatarPath: string;
}

export const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  easy: {
    difficulty: "easy",
    name: "Beppe",
    avatarPath: "/art/bot-beppe.svg"
  },
  medium: {
    difficulty: "medium",
    name: "Gino",
    avatarPath: "/art/bot-gino.svg"
  },
  hard: {
    difficulty: "hard",
    name: "Nonna Rosa",
    avatarPath: "/art/bot-nonna-rosa.svg"
  }
};

export interface AiObservation {
  seatIndex: number;
  ownHand: readonly Card[];
  tableCards: readonly PlayedCard[];
  trumpCard: Card;
  trumpSuit: Suit;
  stockRemaining: number;
  playedCardsHistory: readonly Card[];
  ownCapturedPoints: number;
  rulesConfig: RulesConfig;
}

function getUnseenCards(obs: AiObservation): Card[] {
  const seen = new Set<CardId>();
  for (const card of obs.playedCardsHistory) seen.add(card.id);
  for (const card of obs.ownHand) seen.add(card.id);
  if (obs.stockRemaining > 0) seen.add(obs.trumpCard.id);
  return createDeck().filter((card) => !seen.has(card.id));
}

function cardKeepPenalty(card: Card, trumpSuit: Suit): number {
  const pts = getCardPoints(card);
  const strength = getCardStrength(card);
  if (card.suit === trumpSuit) {
    return 18 + pts * 1.4 + strength * 1.1;
  }
  if (pts === 11) return 14;
  if (pts === 10) return 11.5;
  if (pts > 0) return pts * 1.2 + 2;
  return strength * 0.45;
}

function heuristicScore(
  obs: AiObservation,
  candidate: Card,
  trumpSuit: Suit,
  unseenCount: number
): number {
  const isLeading = obs.tableCards.length === 0;
  const pen = cardKeepPenalty(candidate, trumpSuit);
  const nearFinalTrumpDraw = obs.stockRemaining === 2;

  if (isLeading) {
    let score = -pen;
    if (obs.rulesConfig.obbligoDiBriscola && candidate.suit === trumpSuit && getCardPoints(candidate) === 0) {
      score += 4.5;
    }
    if (nearFinalTrumpDraw && getCardPoints(obs.trumpCard) >= 10) {
      score -= candidate.suit === trumpSuit ? 8 : -2;
    }
    if (getCardPoints(candidate) >= 10 && candidate.suit !== trumpSuit) {
      score -= 10;
    }
    if (unseenCount <= 3 && candidate.suit === trumpSuit) {
      score += 3;
    }
    return score;
  }

  const lead = obs.tableCards[0];
  const plays: PlayedCard[] = [lead, { seatIndex: obs.seatIndex, card: candidate }];
  const wins = resolveTrickWinner(plays, trumpSuit) === obs.seatIndex;
  const trickPoints = getCardPoints(lead.card) + getCardPoints(candidate);

  if (wins) {
    let value = trickPoints * 2.1 - pen * 0.65;
    if (candidate.suit === trumpSuit && lead.card.suit !== trumpSuit && trickPoints === 0) {
      value -= 16;
    }
    if (nearFinalTrumpDraw) {
      value += getCardPoints(obs.trumpCard) * 1.3;
    }
    if (trickPoints >= 10) {
      value += 14;
    } else if (trickPoints >= 4 && candidate.suit !== trumpSuit) {
      value += 7;
    }
    if (obs.ownCapturedPoints + trickPoints >= 61) {
      value += 50;
    }
    return value;
  }

  let loseValue = -trickPoints * 2.1 - pen * 1.05;
  if (nearFinalTrumpDraw && getCardPoints(obs.trumpCard) >= 10) {
    loseValue -= 14;
  }
  return loseValue;
}

function chooseEasy(obs: AiObservation, legal: Card[], rng: () => number): Card {
  if (rng() < 0.45) {
    return legal[Math.floor(rng() * legal.length)];
  }
  let best = legal[0];
  let bestScore = -Infinity;
  for (const card of legal) {
    const score = heuristicScore(obs, card, obs.trumpSuit, 10) + (rng() - 0.5) * 16;
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

function chooseMedium(obs: AiObservation, legal: Card[], rng: () => number): Card {
  const unseen = getUnseenCards(obs);
  let best = legal[0];
  let bestScore = -Infinity;
  for (const card of legal) {
    const score = heuristicScore(obs, card, obs.trumpSuit, unseen.length) + (rng() - 0.5) * 1.2;
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

function minimaxEndgame(
  myHand: readonly Card[],
  oppHand: readonly Card[],
  tableCard: Card | null,
  isMyTurn: boolean,
  trumpSuit: Suit,
  obbligo: boolean
): number {
  if (myHand.length === 0 && oppHand.length === 0) {
    return 0;
  }
  const activeHand = isMyTurn ? myHand : oppHand;
  const trick: PlayedCard[] = tableCard ? [{ seatIndex: isMyTurn ? 1 : 0, card: tableCard }] : [];
  const legal = getLegalCards(activeHand, trick, trumpSuit, obbligo);

  if (isMyTurn) {
    let best = -Infinity;
    for (const card of legal) {
      const nextMy = myHand.filter((c) => c.id !== card.id);
      let val: number;
      if (tableCard === null) {
        val = minimaxEndgame(nextMy, oppHand, card, false, trumpSuit, obbligo);
      } else {
        const winner = resolveTrickWinner(
          [
            { seatIndex: 1, card: tableCard },
            { seatIndex: 0, card }
          ],
          trumpSuit
        );
        const pts = getCardPoints(tableCard) + getCardPoints(card);
        if (winner === 0) {
          val = pts + minimaxEndgame(nextMy, oppHand, null, true, trumpSuit, obbligo);
        } else {
          val = -pts + minimaxEndgame(nextMy, oppHand, null, false, trumpSuit, obbligo);
        }
      }
      if (val > best) best = val;
    }
    return best;
  }

  let worst = Infinity;
  for (const card of legal) {
    const nextOpp = oppHand.filter((c) => c.id !== card.id);
    let val: number;
    if (tableCard === null) {
      val = minimaxEndgame(myHand, nextOpp, card, true, trumpSuit, obbligo);
    } else {
      const winner = resolveTrickWinner(
        [
          { seatIndex: 0, card: tableCard },
          { seatIndex: 1, card }
        ],
        trumpSuit
      );
      const pts = getCardPoints(tableCard) + getCardPoints(card);
      if (winner === 0) {
        val = pts + minimaxEndgame(myHand, nextOpp, null, true, trumpSuit, obbligo);
      } else {
        val = -pts + minimaxEndgame(myHand, nextOpp, null, false, trumpSuit, obbligo);
      }
    }
    if (val < worst) worst = val;
  }
  return worst;
}

function chooseHard(obs: AiObservation, legal: Card[], rng: () => number): Card {
  if (legal.length === 1) return legal[0];
  const unseen = getUnseenCards(obs);
  const obbligo = obs.rulesConfig.obbligoDiBriscola;

  if (obs.stockRemaining === 0 && unseen.length <= 3) {
    const tableCard = obs.tableCards.length > 0 ? obs.tableCards[0].card : null;
    let best = legal[0];
    let bestScore = -Infinity;
    for (const card of legal) {
      const nextMy = obs.ownHand.filter((c) => c.id !== card.id);
      let val: number;
      if (tableCard === null) {
        val = minimaxEndgame(nextMy, unseen, card, false, obs.trumpSuit, obbligo);
      } else {
        const winner = resolveTrickWinner(
          [
            { seatIndex: 1, card: tableCard },
            { seatIndex: 0, card }
          ],
          obs.trumpSuit
        );
        const pts = getCardPoints(tableCard) + getCardPoints(card);
        val =
          winner === 0
            ? pts + minimaxEndgame(nextMy, unseen, null, true, obs.trumpSuit, obbligo)
            : -pts + minimaxEndgame(nextMy, unseen, null, false, obs.trumpSuit, obbligo);
      }
      if (val > bestScore) {
        bestScore = val;
        best = card;
      }
    }
    return best;
  }

  const expectedOppHandSize = obs.tableCards.length === 0 ? obs.ownHand.length : obs.ownHand.length - 1;
  const sampleCount = 12;
  const totals = new Map<CardId, number>();
  for (const card of legal) {
    totals.set(card.id, heuristicScore(obs, card, obs.trumpSuit, unseen.length) * 0.45);
  }

  const oppCount = Math.min(expectedOppHandSize, unseen.length);
  for (let s = 0; s < sampleCount; s++) {
    const perm = shuffleDeck(unseen, rng);
    const sampledOpp = perm.slice(0, oppCount);
    for (const card of legal) {
      let sampleScore = 0;
      if (obs.tableCards.length > 0) {
        const lead = obs.tableCards[0];
        const wins =
          resolveTrickWinner([lead, { seatIndex: obs.seatIndex, card }], obs.trumpSuit) ===
          obs.seatIndex;
        const pts = getCardPoints(lead.card) + getCardPoints(card);
        const restHand = obs.ownHand.filter((c) => c.id !== card.id);
        const followBonus = wins
          ? 2.2 - sampledOpp.filter((o) => o.suit === obs.trumpSuit).length * 0.6
          : -1.8;
        sampleScore = (wins ? pts : -pts) * 1.4 + followBonus - cardKeepPenalty(card, obs.trumpSuit) * 0.4;
        if (restHand.length > 0 && sampledOpp.length > 0) {
          const maxOppThreat = Math.max(
            ...sampledOpp.map((o) =>
              o.suit === obs.trumpSuit ? getCardStrength(o) + 12 : getCardPoints(o)
            )
          );
          if (wins && maxOppThreat > 18) sampleScore += 1.5;
        }
      } else {
        const oppReplies = getLegalCards(
          sampledOpp,
          [{ seatIndex: obs.seatIndex, card }],
          obs.trumpSuit,
          obbligo
        );
        if (oppReplies.length === 0) {
          sampleScore = -cardKeepPenalty(card, obs.trumpSuit);
        } else {
          let worstReply = Infinity;
          for (const reply of oppReplies) {
            const oppWins =
              resolveTrickWinner(
                [
                  { seatIndex: obs.seatIndex, card },
                  { seatIndex: 1, card: reply }
                ],
                obs.trumpSuit
              ) === 1;
            const pts = getCardPoints(card) + getCardPoints(reply);
            const outcome = oppWins
              ? -pts * 1.4 + cardKeepPenalty(reply, obs.trumpSuit) * 0.45
              : pts * 1.4 - cardKeepPenalty(card, obs.trumpSuit) * 0.45;
            if (outcome < worstReply) worstReply = outcome;
          }
          sampleScore = worstReply;
        }
      }
      totals.set(card.id, (totals.get(card.id) ?? 0) + sampleScore / sampleCount);
    }
  }

  let best = legal[0];
  let bestScore = -Infinity;
  for (const card of legal) {
    const score = totals.get(card.id) ?? -Infinity;
    if (score > bestScore) {
      bestScore = score;
      best = card;
    }
  }
  return best;
}

export function chooseAiMove(
  obs: AiObservation,
  difficulty: BotDifficulty,
  rng: () => number = Math.random
): CardId {
  const legal = getLegalCards(
    obs.ownHand,
    obs.tableCards,
    obs.trumpSuit,
    obs.rulesConfig.obbligoDiBriscola
  );
  if (legal.length === 0) {
    throw new Error("AI cannot choose a move with no legal cards");
  }
  if (difficulty === "easy") return chooseEasy(obs, legal, rng).id;
  if (difficulty === "medium") return chooseMedium(obs, legal, rng).id;
  return chooseHard(obs, legal, rng).id;
}
