import { useCallback, useEffect, useRef, useState } from "react";
import { chooseAiMove, type BotDifficulty } from "../shared/ai";
import { sumCardPoints, type CardId } from "../shared/cards";
import {
  advanceTrick,
  createMatch,
  playCard,
  redactStateForSeat,
  startNextHand,
  type MatchFormat,
  type MatchState,
  type PlayerView
} from "../shared/rules";
import { playSound } from "./audio";

export interface SoloConfig {
  difficulty: BotDifficulty;
  format: MatchFormat;
  obbligoDiBriscola: boolean;
  showLiveScore: boolean;
}

export function useSoloSession(muted: boolean) {
  const [config, setConfig] = useState<SoloConfig | null>(null);
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const timerRef = useRef<number | null>(null);
  const mutedRef = useRef(muted);
  const stateRef = useRef<MatchState | null>(null);
  stateRef.current = matchState;

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const start = useCallback(
    (nextConfig: SoloConfig) => {
      clearTimer();
      setConfig(nextConfig);
      const firstLeader = Math.random() < 0.5 ? 0 : 1;
      const next = createMatch(
        {
          playerCount: 2,
          format: nextConfig.format,
          obbligoDiBriscola: nextConfig.obbligoDiBriscola,
          showLiveScore: nextConfig.showLiveScore,
          mode: "solo"
        },
        Math.random,
        firstLeader
      );
      stateRef.current = next;
      setMatchState(next);
      playSound("deal", mutedRef.current);
    },
    [clearTimer]
  );

  const stop = useCallback(() => {
    clearTimer();
    stateRef.current = null;
    setMatchState(null);
    setConfig(null);
  }, [clearTimer]);

  const humanPlay = useCallback((cardId: CardId) => {
    const prev = stateRef.current;
    if (!prev || prev.phase !== "playing" || prev.currentTurn !== 0) return;
    try {
      const next = playCard(prev, 0, cardId);
      stateRef.current = next;
      setMatchState(next);
      playSound("play", mutedRef.current);
    } catch {
    }
  }, []);

  const nextHand = useCallback(() => {
    clearTimer();
    const prev = stateRef.current;
    if (!prev || prev.phase !== "hand_end") return;
    const next = startNextHand(prev, Math.random);
    stateRef.current = next;
    setMatchState(next);
    playSound("deal", mutedRef.current);
  }, [clearTimer]);

  const playAgain = useCallback(() => {
    if (!config) return;
    start(config);
  }, [config, start]);

  useEffect(() => {
    clearTimer();
    if (!matchState || !config) return;

    if (matchState.phase === "trick_end") {
      const winner = matchState.lastTrick?.winner;
      if (winner === 0) playSound("trickWin", mutedRef.current);
      else if (winner === 1) playSound("trickLoss", mutedRef.current);

      timerRef.current = window.setTimeout(() => {
        const prev = stateRef.current;
        if (!prev || prev.phase !== "trick_end") return;
        const advanced = advanceTrick(prev);
        stateRef.current = advanced;
        setMatchState(advanced);
        if (advanced.phase === "match_end") {
          playSound(advanced.winnerTeam === 0 ? "matchWin" : "matchLoss", mutedRef.current);
        } else if (advanced.phase === "playing" && advanced.currentTurn === 0) {
          playSound("turn", mutedRef.current);
        }
      }, 2100);
      return clearTimer;
    }

    if (matchState.phase === "playing" && matchState.currentTurn === 1) {
      const delay = 700 + Math.floor(Math.random() * 250);
      timerRef.current = window.setTimeout(() => {
        const prev = stateRef.current;
        if (!prev || prev.phase !== "playing" || prev.currentTurn !== 1) return;
        const botView = redactStateForSeat(prev, 1);
        const cardId = chooseAiMove(
          {
            seatIndex: 1,
            ownHand: botView.ownHand,
            tableCards: botView.currentTrick,
            trumpCard: botView.trumpCard,
            trumpSuit: botView.trumpSuit,
            stockRemaining: botView.stockRemaining,
            playedCardsHistory: botView.playedCardsHistory,
            ownCapturedPoints: sumCardPoints(prev.teamCaptures[1]),
            rulesConfig: botView.config
          },
          config.difficulty,
          Math.random
        );
        const next = playCard(prev, 1, cardId);
        stateRef.current = next;
        setMatchState(next);
        playSound("play", mutedRef.current);
      }, delay);
      return clearTimer;
    }

    return clearTimer;
  }, [matchState, config, clearTimer]);

  const view: PlayerView | null = matchState ? redactStateForSeat(matchState, 0) : null;

  return { config, view, start, stop, humanPlay, nextHand, playAgain };
}
