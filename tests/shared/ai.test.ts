import { describe, expect, it } from "vitest";
import { chooseAiMove, type AiObservation } from "../../src/shared/ai";
import { createDeck, sumCardPoints, type Card } from "../../src/shared/cards";
import {
  createMatch,
  getLegalCards,
  getTeamIndex,
  playCardAndAdvance,
  redactStateForSeat
} from "../../src/shared/rules";

function makeRng(seedStart: number): () => number {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function toObservation(state: ReturnType<typeof createMatch>, seat: number): AiObservation {
  const view = redactStateForSeat(state, seat);
  const team = getTeamIndex(seat, state.config.playerCount);
  return {
    seatIndex: seat,
    ownHand: view.ownHand,
    tableCards: view.currentTrick,
    trumpCard: view.trumpCard,
    trumpSuit: view.trumpSuit,
    stockRemaining: view.stockRemaining,
    playedCardsHistory: view.playedCardsHistory,
    ownCapturedPoints: sumCardPoints(state.teamCaptures[team]),
    rulesConfig: view.config
  };
}

describe("fair AI invariants", () => {
  it("produces identical moves regardless of hidden opponent hand or stock order", () => {
    const rng = makeRng(42);
    const stateA = createMatch(
      { playerCount: 2, format: "single", obbligoDiBriscola: false, showLiveScore: false, mode: "solo" },
      rng,
      0
    );
    const stateB = structuredClone(stateA);
    const pool = [...stateB.hands[1], ...stateB.stock.slice(0, -1)].reverse();
    stateB.hands[1] = pool.slice(0, 3);
    stateB.stock = [...pool.slice(3), stateB.trumpCard];

    for (const diff of ["easy", "medium", "hard"] as const) {
      const moveA = chooseAiMove(toObservation(stateA, 0), diff, makeRng(7));
      const moveB = chooseAiMove(toObservation(stateB, 0), diff, makeRng(7));
      expect(moveA).toBe(moveB);
    }
  });

  it("always selects legal moves under both classic and obbligo di briscola", () => {
    const rng = makeRng(314);
    for (const obbligo of [false, true]) {
      for (const diff of ["easy", "medium", "hard"] as const) {
        for (let hand = 0; hand < 12; hand++) {
          let state = createMatch(
            { playerCount: 2, format: "single", obbligoDiBriscola: obbligo, showLiveScore: true, mode: "solo" },
            rng,
            hand % 2
          );
          while (state.phase === "playing") {
            const seat = state.currentTurn;
            const obs = toObservation(state, seat);
            const chosen = chooseAiMove(obs, diff, rng);
            const legal = getLegalCards(state.hands[seat], state.currentTrick, state.trumpSuit, obbligo);
            expect(legal.some((c) => c.id === chosen)).toBe(true);
            state = playCardAndAdvance(state, seat, chosen);
          }
          expect(state.lastHandSummary!.teamPoints[0] + state.lastHandSummary!.teamPoints[1]).toBe(120);
        }
      }
    }
  });

  it("deduces optimal exact play in the empty-stock endgame from played history", () => {
    const full = createDeck();
    const trumpCard: Card = { suit: "denari", rank: 2, id: "denari-2" };
    const ownHand: Card[] = [
      { suit: "coppe", rank: 1, id: "coppe-1" },
      { suit: "denari", rank: 2, id: "denari-2" }
    ];
    const oppCards: Card[] = [
      { suit: "denari", rank: 3, id: "denari-3" }
    ];
    const leadCard: Card = { suit: "coppe", rank: 3, id: "coppe-3" };
    const history = full.filter(
      (c) => ![...ownHand, ...oppCards].some((x) => x.id === c.id)
    );
    const obs: AiObservation = {
      seatIndex: 0,
      ownHand,
      tableCards: [{ seatIndex: 1, card: leadCard }],
      trumpCard,
      trumpSuit: "denari",
      stockRemaining: 0,
      playedCardsHistory: history,
      ownCapturedPoints: 45,
      rulesConfig: { playerCount: 2, format: "single", obbligoDiBriscola: false, showLiveScore: false, mode: "solo" }
    };
    const chosen = chooseAiMove(obs, "hard", makeRng(11));
    expect(chosen).toBe("coppe-1");
  });

  it("gives hard (Nonna Rosa) a clear win-rate advantage over easy (Beppe)", () => {
    const rng = makeRng(2026);
    let hardWins = 0;
    let easyWins = 0;
    const totalHands = 120;
    for (let i = 0; i < totalHands; i++) {
      let state = createMatch(
        { playerCount: 2, format: "single", obbligoDiBriscola: false, showLiveScore: false, mode: "solo" },
        rng,
        i % 2
      );
      const hardSeat = i % 2;
      while (state.phase === "playing") {
        const seat = state.currentTurn;
        const diff = seat === hardSeat ? "hard" : "easy";
        const move = chooseAiMove(toObservation(state, seat), diff, rng);
        state = playCardAndAdvance(state, seat, move);
      }
      const winner = state.lastHandSummary!.winningTeam;
      if (winner === hardSeat) hardWins++;
      else if (winner !== null) easyWins++;
    }
    expect(hardWins / Math.max(1, hardWins + easyWins)).toBeGreaterThanOrEqual(0.62);
  });
});
