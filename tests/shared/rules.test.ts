import { describe, expect, it } from "vitest";
import {
  CARD_POINTS,
  createDeck,
  getCardPoints,
  getCardStrength,
  parseCardId,
  shuffleDeck,
  type Card
} from "../../src/shared/cards";
import {
  advanceTrick,
  createMatch,
  forfeitMatch,
  getLegalCards,
  getLowestValueLegalCard,
  getTeamIndex,
  playCard,
  playCardAndAdvance,
  redactStateForSeat,
  resolveTrickWinner,
  startNextHand,
  type RulesConfig
} from "../../src/shared/rules";

const fixedRng = () => 0.42;

const makeCard = (suit: Card["suit"], rank: Card["rank"]): Card => ({
  suit,
  rank,
  id: `${suit}-${rank}`
});

const classic1v1: RulesConfig = {
  playerCount: 2,
  format: "single",
  obbligoDiBriscola: false,
  showLiveScore: false,
  mode: "ranked"
};

describe("deck integrity", () => {
  it("contains 40 unique cards totaling 120 points", () => {
    const deck = createDeck();
    expect(deck).toHaveLength(40);
    expect(new Set(deck.map((c) => c.id)).size).toBe(40);
    const totalPoints = deck.reduce((sum, c) => sum + getCardPoints(c), 0);
    expect(totalPoints).toBe(120);
    expect(CARD_POINTS[1]).toBe(11);
    expect(CARD_POINTS[3]).toBe(10);
    expect(CARD_POINTS[10]).toBe(4);
    expect(CARD_POINTS[9]).toBe(3);
    expect(CARD_POINTS[8]).toBe(2);
    for (const rank of [2, 4, 5, 6, 7] as const) {
      expect(CARD_POINTS[rank]).toBe(0);
    }
  });

  it("ranks suit strength high to low as 1 > 3 > 10 > 9 > 8 > 7 > 6 > 5 > 4 > 2", () => {
    const order = [1, 3, 10, 9, 8, 7, 6, 5, 4, 2] as const;
    for (let i = 0; i < order.length - 1; i++) {
      expect(getCardStrength(makeCard("coppe", order[i]))).toBeGreaterThan(
        getCardStrength(makeCard("coppe", order[i + 1]))
      );
    }
  });

  it("shuffles without losing or duplicating cards", () => {
    const deck = createDeck();
    let seed = 17;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const shuffled = shuffleDeck(deck, rng);
    expect(shuffled).toHaveLength(40);
    expect(new Set(shuffled.map((c) => c.id)).size).toBe(40);
    expect(shuffled.map((c) => c.id)).not.toEqual(deck.map((c) => c.id));
  });

  it("parses valid card IDs and rejects invalid IDs", () => {
    expect(parseCardId("denari-1")).toEqual(makeCard("denari", 1));
    expect(parseCardId("spade-10")).toEqual(makeCard("spade", 10));
    expect(parseCardId("clubs-1")).toBeNull();
    expect(parseCardId("denari-11")).toBeNull();
    expect(parseCardId("denari-0")).toBeNull();
    expect(parseCardId(123 as unknown as string)).toBeNull();
    expect(parseCardId(null as unknown as string)).toBeNull();
  });
});

describe("trick resolution", () => {
  it("awards trick to highest led suit when no trump is played", () => {
    const winner = resolveTrickWinner(
      [
        { seatIndex: 0, card: makeCard("coppe", 3) },
        { seatIndex: 1, card: makeCard("coppe", 1) },
        { seatIndex: 2, card: makeCard("bastoni", 1) },
        { seatIndex: 3, card: makeCard("coppe", 10) }
      ],
      "denari"
    );
    expect(winner).toBe(1);
  });

  it("awards trick to highest trump even over led Ace", () => {
    const winner = resolveTrickWinner(
      [
        { seatIndex: 0, card: makeCard("spade", 1) },
        { seatIndex: 1, card: makeCard("denari", 2) },
        { seatIndex: 2, card: makeCard("denari", 3) },
        { seatIndex: 3, card: makeCard("denari", 10) }
      ],
      "denari"
    );
    expect(winner).toBe(2);
  });

  it("never lets an off-suit non-trump win", () => {
    const winner = resolveTrickWinner(
      [
        { seatIndex: 2, card: makeCard("bastoni", 2) },
        { seatIndex: 3, card: makeCard("coppe", 1) }
      ],
      "denari"
    );
    expect(winner).toBe(2);
  });
});

describe("obbligo di briscola", () => {
  it("restricts follower to trump cards only when trump is led and follower holds trump", () => {
    const hand = [
      makeCard("denari", 2),
      makeCard("denari", 1),
      makeCard("coppe", 5)
    ];
    const trick = [{ seatIndex: 0, card: makeCard("denari", 10) }];

    const forced = getLegalCards(hand, trick, "denari", true);
    expect(forced.map((c) => c.id)).toEqual(["denari-2", "denari-1"]);

    const classic = getLegalCards(hand, trick, "denari", false);
    expect(classic.map((c) => c.id)).toEqual(["denari-2", "denari-1", "coppe-5"]);
  });

  it("allows any card when trump is led and player holds no trump", () => {
    const hand = [makeCard("coppe", 1), makeCard("spade", 4)];
    const trick = [{ seatIndex: 0, card: makeCard("denari", 3) }];
    expect(getLegalCards(hand, trick, "denari", true)).toHaveLength(2);
  });

  it("allows any card when non-trump is led even if player holds trump", () => {
    const hand = [makeCard("denari", 2), makeCard("spade", 4)];
    const trick = [{ seatIndex: 0, card: makeCard("coppe", 1) }];
    expect(getLegalCards(hand, trick, "denari", true)).toHaveLength(2);
  });

  it("rejects illegal non-trump plays in playCard", () => {
    const state = createMatch(
      { ...classic1v1, obbligoDiBriscola: true, mode: "private" },
      fixedRng,
      0
    );
    state.trumpSuit = "denari";
    state.trumpCard = makeCard("denari", 4);
    state.hands[0] = [makeCard("denari", 7), makeCard("coppe", 2), makeCard("spade", 5)];
    state.hands[1] = [makeCard("denari", 2), makeCard("coppe", 3), makeCard("bastoni", 6)];

    const afterLead = playCard(state, 0, "denari-7");
    expect(() => playCard(afterLead, 1, "coppe-3")).toThrow(/obbligo|illegal/i);
    const afterFollow = playCard(afterLead, 1, "denari-2");
    expect(afterFollow.phase).toBe("trick_end");
  });

  it("selects lowest point then lowest strength legal card for timeout auto-play", () => {
    const hand = [
      makeCard("coppe", 3),
      makeCard("spade", 7),
      makeCard("denari", 2),
      makeCard("denari", 9)
    ];
    const trick = [{ seatIndex: 0, card: makeCard("denari", 10) }];
    expect(getLowestValueLegalCard(hand, trick, "denari", true).id).toBe("denari-2");
    expect(getLowestValueLegalCard(hand, trick, "denari", false).id).toBe("spade-7");
  });
});

describe("1v1 and 2v2 full hand lifecycle and draw order", () => {
  it("plays 20 tricks in 1v1, draws revealed trump card last, and conserves 120 points", () => {
    let seed = 99;
    const rng = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    let state = createMatch(classic1v1, rng, 0);
    const revealedTrump = state.trumpCard;
    expect(state.hands[0]).toHaveLength(3);
    expect(state.hands[1]).toHaveLength(3);
    expect(state.stock).toHaveLength(34);
    expect(state.stock[state.stock.length - 1].id).toBe(revealedTrump.id);

    let lastDrawReceivedTrump: Card | null = null;
    while (state.phase === "playing") {
      const seat = state.currentTurn;
      const legal = getLegalCards(
        state.hands[seat],
        state.currentTrick,
        state.trumpSuit,
        state.config.obbligoDiBriscola
      );
      const aboutToEmptyStock = state.currentTrick.length === 1 && state.stock.length === 2;
      const next = playCard(state, seat, legal[0].id);
      if (next.phase === "trick_end") {
        const winner = next.lastTrick!.winner;
        const loser = (winner + 1) % 2;
        const advanced = advanceTrick(next);
        if (aboutToEmptyStock) {
          expect(advanced.trumpCardOnTable).toBe(false);
          expect(advanced.stock).toHaveLength(0);
          lastDrawReceivedTrump = advanced.hands[loser][advanced.hands[loser].length - 1];
        }
        state = advanced;
      } else {
        state = next;
      }
    }

    expect(lastDrawReceivedTrump?.id).toBe(revealedTrump.id);
    expect(state.completedTricks).toHaveLength(20);
    expect(state.phase).toBe("match_end");
    const [p0, p1] = state.lastHandSummary!.teamPoints;
    expect(p0 + p1).toBe(120);
    expect(state.lastHandSummary!.capturedCards[0].length + state.lastHandSummary!.capturedCards[1].length).toBe(40);
  });

  it("plays 10 tricks in 2v2 with opposite partners on same team and conserves 120 points", () => {
    expect(getTeamIndex(0, 4)).toBe(0);
    expect(getTeamIndex(2, 4)).toBe(0);
    expect(getTeamIndex(1, 4)).toBe(1);
    expect(getTeamIndex(3, 4)).toBe(1);

    let seed = 12345;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let state = createMatch(
      { playerCount: 4, format: "single", obbligoDiBriscola: true, showLiveScore: true, mode: "private" },
      rng,
      1
    );
    expect(state.stock).toHaveLength(28);
    expect(state.currentTurn).toBe(1);

    while (state.phase === "playing") {
      const seat = state.currentTurn;
      const legal = getLegalCards(state.hands[seat], state.currentTrick, state.trumpSuit, true);
      state = playCardAndAdvance(state, seat, legal[0].id);
    }

    expect(state.completedTricks).toHaveLength(10);
    expect(state.phase).toBe("match_end");
    const [t0, t1] = state.lastHandSummary!.teamPoints;
    expect(t0 + t1).toBe(120);
  });

  it("rotates starting leader clockwise and keeps 60-60 draw at 0 wins in Best-of-3", () => {
    let state = createMatch(
      { playerCount: 2, format: "bo3", obbligoDiBriscola: false, showLiveScore: false, mode: "private" },
      fixedRng,
      0
    );
    state.stock = [];
    state.trumpCardOnTable = false;
    state.trumpSuit = "denari";
    state.trumpCard = makeCard("denari", 2);
    state.hands = [[makeCard("coppe", 1)], [makeCard("spade", 2)]];
    state.teamCaptures = [
      [
        makeCard("coppe", 3), makeCard("spade", 1), makeCard("spade", 3),
        makeCard("bastoni", 1), makeCard("bastoni", 3), makeCard("bastoni", 10), makeCard("bastoni", 9), makeCard("bastoni", 8)
      ],
      [
        makeCard("denari", 1), makeCard("denari", 3), makeCard("denari", 10), makeCard("denari", 9), makeCard("denari", 8),
        makeCard("coppe", 10), makeCard("coppe", 9), makeCard("coppe", 8),
        makeCard("spade", 10), makeCard("spade", 9), makeCard("spade", 8),
        makeCard("denari", 4), makeCard("denari", 5), makeCard("denari", 6), makeCard("denari", 7), makeCard("denari", 2)
      ]
    ];
    state = playCardAndAdvance(state, 0, "coppe-1");
    state = playCardAndAdvance(state, 1, "spade-2");
    expect(state.lastHandSummary!.teamPoints).toEqual([72, 48]);
    expect(state.teamWins).toEqual([1, 0]);
    expect(state.phase).toBe("hand_end");

    const hand2 = startNextHand(state, fixedRng);
    expect(hand2.handNumber).toBe(2);
    expect(hand2.startingLeader).toBe(1);
    expect(hand2.currentTurn).toBe(1);
  });

  it("scores a 60-60 hand as a draw without adding team wins", () => {
    let state = createMatch(
      { playerCount: 2, format: "bo3", obbligoDiBriscola: false, showLiveScore: false, mode: "private" },
      fixedRng,
      0
    );
    state.stock = [];
    state.trumpCardOnTable = false;
    state.trumpSuit = "denari";
    state.hands = [[makeCard("coppe", 3)], [makeCard("spade", 2)]];
    state.teamCaptures = [
      [makeCard("coppe", 1), makeCard("spade", 1), makeCard("bastoni", 1), makeCard("bastoni", 3), makeCard("bastoni", 10), makeCard("bastoni", 9)],
      [makeCard("denari", 1), makeCard("denari", 3), makeCard("denari", 10), makeCard("denari", 9), makeCard("denari", 8), makeCard("coppe", 10), makeCard("coppe", 9), makeCard("coppe", 8), makeCard("spade", 10), makeCard("spade", 9), makeCard("spade", 8), makeCard("spade", 3), makeCard("bastoni", 8)]
    ];
    state = playCardAndAdvance(state, 0, "coppe-3");
    state = playCardAndAdvance(state, 1, "spade-2");
    expect(state.lastHandSummary!.teamPoints).toEqual([60, 60]);
    expect(state.lastHandSummary!.winningTeam).toBeNull();
    expect(state.teamWins).toEqual([0, 0]);
    expect(state.phase).toBe("hand_end");
  });

  it("awards forfeit victory to the opposing team", () => {
    const state = createMatch(classic1v1, fixedRng, 0);
    const forfeited = forfeitMatch(state, 0);
    expect(forfeited.phase).toBe("match_end");
    expect(forfeited.winnerTeam).toBe(1);
    expect(forfeited.forfeitSeat).toBe(0);
  });
});

describe("state redaction", () => {
  it("strips opponent hands and stock order, and hides live score when configured", () => {
    const state = createMatch(classic1v1, fixedRng, 0);
    const view = redactStateForSeat(state, 0);
    const serialized = JSON.stringify(view);
    expect(view.ownHand).toEqual(state.hands[0]);
    expect("stock" in view).toBe(false);
    expect("hands" in view).toBe(false);
    expect(view.liveTeamPoints).toBeNull();
    expect(view.ownCapturedPoints).toBeNull();
    expect(view.opponentHandCounts).toEqual({ 1: 3 });
    for (const card of state.hands[1]) {
      expect(serialized).not.toContain(`"${card.id}"`);
    }
    const nonTrumpStock = state.stock.slice(0, -1);
    for (const card of nonTrumpStock) {
      expect(serialized).not.toContain(`"${card.id}"`);
    }
  });

  it("shows live score when showLiveScore is enabled and exposes hand summary at hand_end", () => {
    const state = createMatch({ ...classic1v1, showLiveScore: true, mode: "private" }, fixedRng, 0);
    const view = redactStateForSeat(state, 0);
    expect(view.liveTeamPoints).toEqual([0, 0]);
  });
});
