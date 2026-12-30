import {
  createDeck,
  getCardPoints,
  getCardStrength,
  shuffleDeck,
  sumCardPoints,
  type Card,
  type CardId,
  type Suit
} from "./cards";

export type PlayerCount = 2 | 4;
export type MatchFormat = "single" | "bo3";
export type GameMode = "solo" | "private" | "ranked";
export type MatchPhase = "playing" | "trick_end" | "hand_end" | "match_end";

export interface RulesConfig {
  playerCount: PlayerCount;
  format: MatchFormat;
  obbligoDiBriscola: boolean;
  showLiveScore: boolean;
  mode: GameMode;
}

export interface PlayedCard {
  seatIndex: number;
  card: Card;
}

export interface TrickRecord {
  number: number;
  leader: number;
  plays: PlayedCard[];
  winner: number;
  points: number;
}

export interface HandSummary {
  handNumber: number;
  startingLeader: number;
  trumpCard: Card;
  teamPoints: [number, number];
  winningTeam: 0 | 1 | null;
  capturedCards: [Card[], Card[]];
}

export interface MatchState {
  phase: MatchPhase;
  config: RulesConfig;
  hands: Card[][];
  stock: Card[];
  trumpCard: Card;
  trumpSuit: Suit;
  trumpCardOnTable: boolean;
  currentTrick: PlayedCard[];
  currentLeader: number;
  currentTurn: number;
  startingLeader: number;
  handNumber: number;
  trickNumber: number;
  teamCaptures: [Card[], Card[]];
  teamWins: [number, number];
  playedCardsHistory: Card[];
  completedTricks: TrickRecord[];
  lastTrick: TrickRecord | null;
  lastHandSummary: HandSummary | null;
  winnerTeam: 0 | 1 | null;
  forfeitSeat: number | null;
}

export interface PlayerView {
  phase: MatchPhase;
  config: RulesConfig;
  seatIndex: number;
  teamIndex: 0 | 1;
  ownHand: Card[];
  opponentHandCounts: Record<number, number>;
  trumpCard: Card;
  trumpSuit: Suit;
  trumpCardOnTable: boolean;
  stockRemaining: number;
  currentTrick: PlayedCard[];
  currentLeader: number;
  currentTurn: number;
  startingLeader: number;
  handNumber: number;
  trickNumber: number;
  ownCapturedPoints: number | null;
  liveTeamPoints: [number, number] | null;
  teamWins: [number, number];
  playedCardsHistory: Card[];
  lastTrick: TrickRecord | null;
  lastHandSummary: HandSummary | null;
  winnerTeam: 0 | 1 | null;
  forfeitSeat: number | null;
  legalCardIds: CardId[];
  mustFollowTrump: boolean;
}

export function getTeamIndex(seatIndex: number, playerCount: PlayerCount): 0 | 1 {
  if (playerCount === 2) {
    return (seatIndex === 0 ? 0 : 1) as 0 | 1;
  }
  return (seatIndex % 2 === 0 ? 0 : 1) as 0 | 1;
}

function dealHand(
  config: RulesConfig,
  startingLeader: number,
  handNumber: number,
  teamWins: [number, number],
  rng: () => number
): MatchState {
  const deck = shuffleDeck(createDeck(), rng);
  const hands: Card[][] = Array.from({ length: config.playerCount }, () => []);
  let cursor = 0;
  for (let round = 0; round < 3; round++) {
    for (let offset = 0; offset < config.playerCount; offset++) {
      const seat = (startingLeader + offset) % config.playerCount;
      hands[seat].push(deck[cursor]);
      cursor++;
    }
  }
  const trumpCard = deck[cursor];
  cursor++;
  const hiddenStock = deck.slice(cursor);
  const stock = [...hiddenStock, trumpCard];

  return {
    phase: "playing",
    config: { ...config },
    hands,
    stock,
    trumpCard,
    trumpSuit: trumpCard.suit,
    trumpCardOnTable: true,
    currentTrick: [],
    currentLeader: startingLeader,
    currentTurn: startingLeader,
    startingLeader,
    handNumber,
    trickNumber: 1,
    teamCaptures: [[], []],
    teamWins: [teamWins[0], teamWins[1]],
    playedCardsHistory: [],
    completedTricks: [],
    lastTrick: null,
    lastHandSummary: null,
    winnerTeam: null,
    forfeitSeat: null
  };
}

export function createMatch(
  config: RulesConfig,
  rng: () => number = Math.random,
  initialLeader = 0
): MatchState {
  const normalizedLeader = ((initialLeader % config.playerCount) + config.playerCount) % config.playerCount;
  return dealHand(config, normalizedLeader, 1, [0, 0], rng);
}

export function startNextHand(state: MatchState, rng: () => number = Math.random): MatchState {
  if (state.phase !== "hand_end") {
    throw new Error("Cannot start next hand unless phase is hand_end");
  }
  const nextLeader = (state.startingLeader + 1) % state.config.playerCount;
  return dealHand(state.config, nextLeader, state.handNumber + 1, state.teamWins, rng);
}

export function mustFollowTrumpInTrick(
  hand: readonly Card[],
  currentTrick: readonly PlayedCard[],
  trumpSuit: Suit,
  obbligoDiBriscola: boolean
): boolean {
  if (!obbligoDiBriscola) return false;
  if (currentTrick.length === 0) return false;
  if (currentTrick[0].card.suit !== trumpSuit) return false;
  return hand.some((card) => card.suit === trumpSuit);
}

export function getLegalCards(
  hand: readonly Card[],
  currentTrick: readonly PlayedCard[],
  trumpSuit: Suit,
  obbligoDiBriscola: boolean
): Card[] {
  if (mustFollowTrumpInTrick(hand, currentTrick, trumpSuit, obbligoDiBriscola)) {
    return hand.filter((card) => card.suit === trumpSuit);
  }
  return hand.slice();
}

export function isLegalMove(
  hand: readonly Card[],
  cardId: CardId,
  currentTrick: readonly PlayedCard[],
  trumpSuit: Suit,
  obbligoDiBriscola: boolean
): boolean {
  return getLegalCards(hand, currentTrick, trumpSuit, obbligoDiBriscola).some(
    (card) => card.id === cardId
  );
}

export function getLowestValueLegalCard(
  hand: readonly Card[],
  currentTrick: readonly PlayedCard[],
  trumpSuit: Suit,
  obbligoDiBriscola: boolean
): Card {
  const legal = getLegalCards(hand, currentTrick, trumpSuit, obbligoDiBriscola);
  if (legal.length === 0) {
    throw new Error("Cannot pick a legal card from an empty hand");
  }
  let best = legal[0];
  for (let i = 1; i < legal.length; i++) {
    const candidate = legal[i];
    const bestPts = getCardPoints(best);
    const candPts = getCardPoints(candidate);
    const bestIsTrump = best.suit === trumpSuit;
    const candIsTrump = candidate.suit === trumpSuit;
    if (candPts < bestPts) {
      best = candidate;
    } else if (candPts === bestPts && !candIsTrump && bestIsTrump) {
      best = candidate;
    } else if (
      candPts === bestPts &&
      candIsTrump === bestIsTrump &&
      getCardStrength(candidate) < getCardStrength(best)
    ) {
      best = candidate;
    }
  }
  return best;
}

export function resolveTrickWinner(plays: readonly PlayedCard[], trumpSuit: Suit): number {
  if (plays.length === 0) {
    throw new Error("Cannot resolve an empty trick");
  }
  const ledSuit = plays[0].card.suit;
  let winningPlay = plays[0];

  for (let i = 1; i < plays.length; i++) {
    const candidate = plays[i];
    const winningIsTrump = winningPlay.card.suit === trumpSuit;
    const candidateIsTrump = candidate.card.suit === trumpSuit;

    if (candidateIsTrump && !winningIsTrump) {
      winningPlay = candidate;
    } else if (candidateIsTrump && winningIsTrump) {
      if (getCardStrength(candidate.card) > getCardStrength(winningPlay.card)) {
        winningPlay = candidate;
      }
    } else if (!winningIsTrump && candidate.card.suit === ledSuit) {
      if (getCardStrength(candidate.card) > getCardStrength(winningPlay.card)) {
        winningPlay = candidate;
      }
    }
  }

  return winningPlay.seatIndex;
}

function cloneState(state: MatchState): MatchState {
  return {
    ...state,
    config: { ...state.config },
    hands: state.hands.map((hand) => hand.slice()),
    stock: state.stock.slice(),
    currentTrick: state.currentTrick.slice(),
    teamCaptures: [state.teamCaptures[0].slice(), state.teamCaptures[1].slice()],
    teamWins: [state.teamWins[0], state.teamWins[1]],
    playedCardsHistory: state.playedCardsHistory.slice(),
    completedTricks: state.completedTricks.slice()
  };
}

export function playCard(state: MatchState, seatIndex: number, cardId: CardId): MatchState {
  if (state.phase !== "playing") {
    throw new Error(`Illegal move during phase ${state.phase}`);
  }
  if (seatIndex !== state.currentTurn) {
    throw new Error(`Not your turn: seat ${seatIndex} attempted to play on seat ${state.currentTurn}'s turn`);
  }
  const hand = state.hands[seatIndex];
  const cardIndex = hand.findIndex((card) => card.id === cardId);
  if (cardIndex === -1) {
    throw new Error(`Illegal card: ${cardId} is not in seat ${seatIndex}'s hand`);
  }
  if (
    !isLegalMove(
      hand,
      cardId,
      state.currentTrick,
      state.trumpSuit,
      state.config.obbligoDiBriscola
    )
  ) {
    throw new Error(`Illegal move under obbligo di briscola: must follow trump ${state.trumpSuit}`);
  }

  const next = cloneState(state);
  const [card] = next.hands[seatIndex].splice(cardIndex, 1);
  next.currentTrick.push({ seatIndex, card });
  next.playedCardsHistory.push(card);

  if (next.currentTrick.length < next.config.playerCount) {
    next.currentTurn = (seatIndex + 1) % next.config.playerCount;
    return next;
  }

  const winner = resolveTrickWinner(next.currentTrick, next.trumpSuit);
  const trickCards = next.currentTrick.map((play) => play.card);
  const points = sumCardPoints(trickCards);
  const winningTeam = getTeamIndex(winner, next.config.playerCount);
  next.teamCaptures[winningTeam].push(...trickCards);

  const trickRecord: TrickRecord = {
    number: next.trickNumber,
    leader: next.currentLeader,
    plays: next.currentTrick.slice(),
    winner,
    points
  };
  next.completedTricks.push(trickRecord);
  next.lastTrick = trickRecord;
  next.phase = "trick_end";
  return next;
}

export function advanceTrick(state: MatchState): MatchState {
  if (state.phase !== "trick_end" || !state.lastTrick) {
    return state;
  }
  const next = cloneState(state);
  const winner = state.lastTrick.winner;

  if (next.stock.length >= next.config.playerCount) {
    for (let offset = 0; offset < next.config.playerCount; offset++) {
      const seat = (winner + offset) % next.config.playerCount;
      const drawn = next.stock.shift();
      if (drawn) {
        next.hands[seat].push(drawn);
      }
    }
    if (next.stock.length === 0) {
      next.trumpCardOnTable = false;
    }
  }

  next.currentTrick = [];
  const allEmpty = next.hands.every((hand) => hand.length === 0);
  if (!allEmpty) {
    next.trickNumber++;
    next.currentLeader = winner;
    next.currentTurn = winner;
    next.phase = "playing";
    return next;
  }

  const p0 = sumCardPoints(next.teamCaptures[0]);
  const p1 = sumCardPoints(next.teamCaptures[1]);
  const winningTeam: 0 | 1 | null = p0 > p1 ? 0 : p1 > p0 ? 1 : null;
  if (winningTeam !== null) {
    next.teamWins[winningTeam]++;
  }
  next.lastHandSummary = {
    handNumber: next.handNumber,
    startingLeader: next.startingLeader,
    trumpCard: next.trumpCard,
    teamPoints: [p0, p1],
    winningTeam,
    capturedCards: [next.teamCaptures[0].slice(), next.teamCaptures[1].slice()]
  };

  if (next.config.format === "single") {
    next.winnerTeam = winningTeam;
    next.phase = "match_end";
  } else if (next.teamWins[0] >= 2) {
    next.winnerTeam = 0;
    next.phase = "match_end";
  } else if (next.teamWins[1] >= 2) {
    next.winnerTeam = 1;
    next.phase = "match_end";
  } else {
    next.phase = "hand_end";
  }
  return next;
}

export function playCardAndAdvance(state: MatchState, seatIndex: number, cardId: CardId): MatchState {
  const afterPlay = playCard(state, seatIndex, cardId);
  return afterPlay.phase === "trick_end" ? advanceTrick(afterPlay) : afterPlay;
}

export function forfeitMatch(state: MatchState, forfeitingSeat: number): MatchState {
  const next = cloneState(state);
  const forfeitingTeam = getTeamIndex(forfeitingSeat, next.config.playerCount);
  const winningTeam = (forfeitingTeam === 0 ? 1 : 0) as 0 | 1;
  next.forfeitSeat = forfeitingSeat;
  next.winnerTeam = winningTeam;
  next.phase = "match_end";
  if (!next.lastHandSummary) {
    const p0 = sumCardPoints(next.teamCaptures[0]);
    const p1 = sumCardPoints(next.teamCaptures[1]);
    next.lastHandSummary = {
      handNumber: next.handNumber,
      startingLeader: next.startingLeader,
      trumpCard: next.trumpCard,
      teamPoints: [p0, p1],
      winningTeam,
      capturedCards: [next.teamCaptures[0].slice(), next.teamCaptures[1].slice()]
    };
  }
  return next;
}

export function redactStateForSeat(state: MatchState, seatIndex: number): PlayerView {
  const teamIndex = getTeamIndex(seatIndex, state.config.playerCount);
  const ownHand = state.hands[seatIndex].slice();
  const opponentHandCounts: Record<number, number> = {};
  for (let i = 0; i < state.config.playerCount; i++) {
    if (i !== seatIndex) {
      opponentHandCounts[i] = state.hands[i].length;
    }
  }
  const showPoints =
    state.config.showLiveScore || state.phase === "hand_end" || state.phase === "match_end";
  const p0 = sumCardPoints(state.teamCaptures[0]);
  const p1 = sumCardPoints(state.teamCaptures[1]);
  const isTurn = state.phase === "playing" && state.currentTurn === seatIndex;
  const mustFollow = isTurn
    ? mustFollowTrumpInTrick(
        ownHand,
        state.currentTrick,
        state.trumpSuit,
        state.config.obbligoDiBriscola
      )
    : false;
  const legalCardIds = isTurn
    ? getLegalCards(
        ownHand,
        state.currentTrick,
        state.trumpSuit,
        state.config.obbligoDiBriscola
      ).map((card) => card.id)
    : [];

  return {
    phase: state.phase,
    config: { ...state.config },
    seatIndex,
    teamIndex,
    ownHand,
    opponentHandCounts,
    trumpCard: state.trumpCard,
    trumpSuit: state.trumpSuit,
    trumpCardOnTable: state.trumpCardOnTable,
    stockRemaining: state.stock.length,
    currentTrick: state.currentTrick.slice(),
    currentLeader: state.currentLeader,
    currentTurn: state.currentTurn,
    startingLeader: state.startingLeader,
    handNumber: state.handNumber,
    trickNumber: state.trickNumber,
    ownCapturedPoints: showPoints ? (teamIndex === 0 ? p0 : p1) : null,
    liveTeamPoints: showPoints ? [p0, p1] : null,
    teamWins: [state.teamWins[0], state.teamWins[1]],
    playedCardsHistory: state.playedCardsHistory.slice(),
    lastTrick: state.lastTrick,
    lastHandSummary: state.lastHandSummary,
    winnerTeam: state.winnerTeam,
    forfeitSeat: state.forfeitSeat,
    legalCardIds,
    mustFollowTrump: mustFollow
  };
}
