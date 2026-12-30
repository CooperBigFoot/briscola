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
      setMatchState(
        createMatch(
          {
            playerCount: 2,
            format: nextConfig.format,
            obbligoDiBriscola: nextConfig.obbligoDiBriscola,
            showLiveScore: nextConfig.showLiveScore,
            mode: "solo"
          },
          Math.random,
          firstLeader
        )
      );
      playSound("deal", muted);
    },
    [clearTimer, muted]
  );

  const stop = useCallback(() => {
    clearTimer();
    setMatchState(null);
    setConfig(null);
  }, [clearTimer]);

  const humanPlay = useCallback(
    (cardId: CardId) => {
      setMatchState((prev) => {
        if (!prev || prev.phase !== "playing" || prev.currentTurn !== 0) return prev;
        try {
          const next = playCard(prev, 0, cardId);
          playSound("play", muted);
          return next;
        } catch {
          return prev;
        }
      });
    },
    [muted]
  );

  const nextHand = useCallback(() => {
    clearTimer();
    setMatchState((prev) => {
      if (!prev || prev.phase !== "hand_end") return prev;
      playSound("deal", muted);
      return startNextHand(prev, Math.random);
    });
  }, [clearTimer, muted]);

  const playAgain = useCallback(() => {
    if (!config) return;
    start(config);
  }, [config, start]);

  useEffect(() => {
    clearTimer();
    if (!matchState || !config) return;

    if (matchState.phase === "trick_end") {
      const winner = matchState.lastTrick?.winner;
      if (winner === 0) playSound("trickWin", muted);
      else if (winner === 1) playSound("trickLoss", muted);

      timerRef.current = window.setTimeout(() => {
        setMatchState((prev) => {
          if (!prev || prev.phase !== "trick_end") return prev;
          const advanced = advanceTrick(prev);
          if (advanced.phase === "match_end") {
            playSound(advanced.winnerTeam === 0 ? "matchWin" : "matchLoss", muted);
          } else if (advanced.phase === "playing" && advanced.currentTurn === 0) {
            playSound("turn", muted);
          }
          return advanced;
        });
      }, 2100);
      return clearTimer;
    }

    if (matchState.phase === "playing" && matchState.currentTurn === 1) {
      const delay = 700 + Math.floor(Math.random() * 250);
      timerRef.current = window.setTimeout(() => {
        setMatchState((prev) => {
          if (!prev || prev.phase !== "playing" || prev.currentTurn !== 1) return prev;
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
          playSound("play", muted);
          return playCard(prev, 1, cardId);
        });
      }, delay);
      return clearTimer;
    }

    return clearTimer;
  }, [matchState, config, muted, clearTimer]);

  const view: PlayerView | null = matchState ? redactStateForSeat(matchState, 0) : null;

  return { config, view, start, stop, humanPlay, nextHand, playAgain };
}
