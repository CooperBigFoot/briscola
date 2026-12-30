import { useEffect, useRef, useState } from "react";
import { t, type Locale } from "../../shared/i18n";
import type { EloChangeReport, EmoteId } from "../../shared/protocol";
import { getTeamIndex, type PlayerView } from "../../shared/rules";
import { CardView } from "./CardView";
import { EmotePicker, getEmoteDisplay } from "./EmotePicker";

export interface TableSeatDisplay {
  seatIndex: number;
  nickname: string;
  avatarUrl: string;
  connected: boolean;
  rematchAccepted?: boolean;
}

export interface ActiveEmote {
  id: string;
  seatIndex: number;
  emoteId: EmoteId;
}

interface GameTableProps {
  locale: Locale;
  view: PlayerView;
  seats: TableSeatDisplay[];
  muted: boolean;
  online: boolean;
  reconnecting?: boolean;
  turnDeadlineAt?: number | null;
  activeEmotes?: ActiveEmote[];
  eloChange?: EloChangeReport | null;
  onPlayCard: (cardId: PlayerView["ownHand"][number]["id"]) => void;
  onNextHand: () => void;
  onPlayAgain?: () => void;
  onRequestRematch?: () => void;
  onReturnToLobby?: () => void;
  onLeave: () => void;
  onSendEmote?: (emoteId: EmoteId) => void;
  onToggleMute: () => void;
  onLocaleChange: (locale: Locale) => void;
  onOpenRules: () => void;
  onOpenFeedback: () => void;
}

const SUIT_LABEL: Record<PlayerView["trumpSuit"], { it: string; en: string }> = {
  denari: { it: "Denari", en: "Coins" },
  coppe: { it: "Coppe", en: "Cups" },
  bastoni: { it: "Bastoni", en: "Clubs" },
  spade: { it: "Spade", en: "Swords" }
};

function getRelativeSlot(seatIndex: number, mySeat: number, playerCount: 2 | 4): "south" | "north" | "west" | "east" {
  const rel = (seatIndex - mySeat + playerCount) % playerCount;
  if (rel === 0) return "south";
  if (playerCount === 2) return "north";
  if (rel === 1) return "west";
  if (rel === 2) return "north";
  return "east";
}

export function GameTable({
  locale,
  view,
  seats,
  muted,
  online,
  reconnecting = false,
  turnDeadlineAt = null,
  activeEmotes = [],
  eloChange = null,
  onPlayCard,
  onNextHand,
  onPlayAgain,
  onRequestRematch,
  onReturnToLobby,
  onLeave,
  onSendEmote,
  onToggleMute,
  onLocaleChange,
  onOpenRules,
  onOpenFeedback
}: GameTableProps) {
  const [openPopover, setOpenPopover] = useState<"emote" | "menu" | null>(null);
  const [now, setNow] = useState(Date.now());
  const [sweepingTo, setSweepingTo] = useState<"south" | "north" | "west" | "east" | null>(null);
  const emoteAnchorRef = useRef<HTMLDivElement>(null);
  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const emoteTriggerRef = useRef<HTMLButtonElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);

  const canShowEmotes = online && Boolean(onSendEmote);
  const activePopover = openPopover === "emote" && !canShowEmotes ? null : openPopover;
  const emoteOpen = activePopover === "emote";
  const menuOpen = activePopover === "menu";

  useEffect(() => {
    if (!activePopover) return;
    const activeAnchor = activePopover === "emote" ? emoteAnchorRef.current : menuAnchorRef.current;
    const activeTrigger =
      activePopover === "emote" ? emoteTriggerRef.current : menuTriggerRef.current;

    const handleOutside = (event: Event) => {
      if (event.target instanceof Node && activeAnchor?.contains(event.target)) {
        return;
      }
      setOpenPopover((current) => (current === activePopover ? null : current));
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const shouldRestoreFocus =
        document.activeElement instanceof Node && Boolean(activeAnchor?.contains(document.activeElement));
      setOpenPopover((current) => (current === activePopover ? null : current));
      if (shouldRestoreFocus) {
        activeTrigger?.focus();
      }
    };

    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("click", handleOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("click", handleOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [activePopover]);

  useEffect(() => {
    if (!turnDeadlineAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [turnDeadlineAt]);

  const mySeat = view.seatIndex;
  const playerCount = view.config.playerCount;
  const myTeam = view.teamIndex;
  const oppTeam = (myTeam === 0 ? 1 : 0) as 0 | 1;

  useEffect(() => {
    if (view.phase !== "trick_end" || !view.lastTrick) {
      setSweepingTo(null);
      return;
    }
    setSweepingTo(null);
    const target = getRelativeSlot(view.lastTrick.winner, mySeat, playerCount);
    const id = window.setTimeout(() => setSweepingTo(target), 1650);
    return () => window.clearTimeout(id);
  }, [view.phase, view.lastTrick?.number, view.lastTrick?.winner, mySeat, playerCount]);

  const findSeat = (slot: "south" | "north" | "west" | "east"): TableSeatDisplay | null => {
    return seats.find((s) => getRelativeSlot(s.seatIndex, mySeat, playerCount) === slot) ?? null;
  };

  const northSeat = findSeat("north");
  const westSeat = playerCount === 4 ? findSeat("west") : null;
  const eastSeat = playerCount === 4 ? findSeat("east") : null;
  const southSeat = findSeat("south");

  const secondsLeft = turnDeadlineAt ? Math.max(0, Math.ceil((turnDeadlineAt - now) / 1000)) : null;

  const turnText =
    view.phase === "trick_end"
      ? view.lastTrick
        ? (() => {
            const wName =
              seats.find((s) => s.seatIndex === view.lastTrick!.winner)?.nickname ??
              t(locale, "table.disconnected");
            return view.lastTrick.points > 0
              ? t(locale, "table.trickWonPoints", { name: wName, points: view.lastTrick.points })
              : t(locale, "table.trickWon", { name: wName });
          })()
        : t(locale, "turn.resolving")
      : view.currentTurn === mySeat
        ? t(locale, "turn.you")
        : t(locale, "turn.opponent", {
            name:
              seats.find((s) => s.seatIndex === view.currentTurn)?.nickname ??
              t(locale, "table.disconnected")
          });

  const trickToRender =
    view.phase === "trick_end" && view.lastTrick ? view.lastTrick.plays : view.currentTrick;

  const emoteForSeat = (seatIndex: number) => {
    const matches = activeEmotes.filter((e) => e.seatIndex === seatIndex);
    return matches.length > 0 ? matches[matches.length - 1] : null;
  };

  const renderEmote = (seatIndex: number) => {
    const emote = emoteForSeat(seatIndex);
    if (!emote) return null;
    return (
      <span key={emote.id} className="emote-bubble">
        {getEmoteDisplay(locale, emote.emoteId)}
      </span>
    );
  };

  const isMyTurn = view.phase === "playing" && view.currentTurn === mySeat;
  const myRematchAccepted = Boolean(southSeat?.rematchAccepted);
  const summary = view.lastHandSummary;

  const renderSeatRibbon = (seat: TableSeatDisplay, extraLabel?: string) => {
    const team = getTeamIndex(seat.seatIndex, playerCount);
    const active = view.phase === "playing" && view.currentTurn === seat.seatIndex;
    return (
      <div className={`seat-ribbon team-${team} ${active ? "active-turn" : ""}`}>
        {renderEmote(seat.seatIndex)}
        <img src={seat.avatarUrl} alt={seat.nickname} />
        <span>
          {seat.nickname}
          {extraLabel ? ` · ${extraLabel}` : ""}
          {!seat.connected ? ` (${t(locale, "table.disconnected")})` : ""}
        </span>
      </div>
    );
  };

  const outcomeTitle = (() => {
    if (view.phase === "hand_end") {
      return t(locale, "summary.handEnd", { number: view.handNumber });
    }
    if (view.forfeitSeat !== null) {
      return view.winnerTeam === myTeam ? t(locale, "summary.forfeitWin") : t(locale, "summary.forfeitLoss");
    }
    if (view.winnerTeam === null) return t(locale, "summary.draw");
    return view.winnerTeam === myTeam ? t(locale, "summary.win") : t(locale, "summary.loss");
  })();

  return (
    <div className="table-screen">
      <header className="table-topbar">
        <div className="table-brand">
          <img src="/art/logo-briscola-light.webp" alt={t(locale, "brand.name")} />
        </div>

        <div className="table-pills">
          {view.liveTeamPoints ? (
            <span className="hud-pill">
              {t(locale, "summary.pointsUs")} {view.liveTeamPoints[myTeam]}–{view.liveTeamPoints[oppTeam]}
            </span>
          ) : (
            <span className="hud-pill">{t(locale, "table.hiddenScore")}</span>
          )}
          {view.config.format === "bo3" && (
            <span className="hud-pill">
              {t(locale, "table.hand")} {view.teamWins[myTeam]}–{view.teamWins[oppTeam]}
            </span>
          )}
          {secondsLeft !== null && view.phase === "playing" && (
            <span className={`hud-pill ${secondsLeft <= 7 ? "timer-urgent" : ""}`}>
              {secondsLeft}s
            </span>
          )}
          {reconnecting && (
            <span className="hud-pill timer-urgent">{t(locale, "table.reconnecting")}</span>
          )}
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="pill-btn icon-only dark"
            onClick={onToggleMute}
            aria-label={t(locale, muted ? "nav.soundOff" : "nav.soundOn")}
          >
            {muted ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          {canShowEmotes && onSendEmote && (
            <div className="emote-anchor" ref={emoteAnchorRef}>
              <button
                ref={emoteTriggerRef}
                type="button"
                className="pill-btn icon-only dark"
                onClick={() => {
                  setOpenPopover((current) => (current === "emote" ? null : "emote"));
                }}
                aria-label={t(locale, "table.emotes")}
                aria-haspopup="menu"
                aria-expanded={emoteOpen}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0" />
                  <circle cx="9" cy="10" r="1" fill="currentColor" />
                  <circle cx="15" cy="10" r="1" fill="currentColor" />
                </svg>
              </button>
              {emoteOpen && (
                <EmotePicker
                  locale={locale}
                  onSelect={(emoteId) => {
                    onSendEmote(emoteId);
                    setOpenPopover(null);
                  }}
                />
              )}
            </div>
          )}

          <div className="emote-anchor" ref={menuAnchorRef}>
            <button
              ref={menuTriggerRef}
              type="button"
              className="pill-btn icon-only dark"
              onClick={() => {
                setOpenPopover((current) => (current === "menu" ? null : "menu"));
              }}
              aria-label={t(locale, "table.settings")}
              aria-haspopup="true"
              aria-expanded={menuOpen}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="4" y1="6" x2="20" y2="6" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="18" x2="20" y2="18" />
              </svg>
            </button>
            {menuOpen && (
              <div className="table-menu-popover">
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    onLocaleChange(locale === "it" ? "en" : "it");
                    setOpenPopover(null);
                  }}
                >
                  {locale === "it" ? "English" : "Italiano"}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    onOpenRules();
                    setOpenPopover(null);
                  }}
                >
                  {t(locale, "landing.rules")}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => {
                    onOpenFeedback();
                    setOpenPopover(null);
                  }}
                >
                  {t(locale, "landing.feedback")}
                </button>
                <button
                  type="button"
                  className="btn sm primary"
                  onClick={() => {
                    setOpenPopover(null);
                    onLeave();
                  }}
                >
                  {t(locale, "table.leave")}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="opponent-zone">
        {northSeat && (
          <>
            {renderSeatRibbon(
              northSeat,
              playerCount === 4 ? t(locale, "table.partner") : undefined
            )}
            <div className="opponent-cards">
              {Array.from({ length: view.opponentHandCounts[northSeat.seatIndex] ?? 0 }).map((_, i) => (
                <CardView key={i} faceDown className="opp-card" locale={locale} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="table-middle">
        <div className="deck-area">
          {westSeat && (
            <div className="side-seat" style={{ marginBottom: 8 }}>
              {renderSeatRibbon(westSeat)}
              <div className="side-cards">
                {Array.from({ length: view.opponentHandCounts[westSeat.seatIndex] ?? 0 }).map((_, i) => (
                  <CardView key={i} faceDown className="opp-card" locale={locale} />
                ))}
              </div>
            </div>
          )}
          <div className="deck-stack" aria-label={t(locale, "table.trump")}>
            {view.trumpCardOnTable && (
              <CardView card={view.trumpCard} className="deck-trump-peek" locale={locale} />
            )}
            {view.stockRemaining > 1 && <CardView faceDown className="deck-back-top" locale={locale} />}
          </div>
          <span className="deck-meta">
            {SUIT_LABEL[view.trumpSuit][locale]} · {view.stockRemaining}
          </span>
        </div>

        <div className="center-arena">
          <div
            className={`trick-slots ${playerCount === 2 ? "trick-slots--1v1" : "trick-slots--2v2"} ${
              sweepingTo ? `sweeping-${sweepingTo}` : ""
            }`.trim()}
          >
            {trickToRender.map((play) => {
              const slot = getRelativeSlot(play.seatIndex, mySeat, playerCount);
              const isWinner =
                view.phase === "trick_end" && view.lastTrick?.winner === play.seatIndex;
              const actorName =
                play.seatIndex === mySeat
                  ? t(locale, "table.you")
                  : seats.find((s) => s.seatIndex === play.seatIndex)?.nickname ??
                    t(locale, "table.disconnected");
              return (
                <div
                  key={`${play.seatIndex}-${play.card.id}`}
                  className={`trick-card slot-${slot} ${isWinner ? "winning" : ""}`}
                >
                  <CardView card={play.card} locale={locale} />
                  {playerCount === 2 && <span className="trick-label">{actorName}</span>}
                </div>
              );
            })}
          </div>
          <div className="turn-banner">{turnText}</div>
          {view.mustFollowTrump && (
            <span className="obbligo-banner">{t(locale, "table.obbligoHint")}</span>
          )}
        </div>

        <div style={{ minWidth: eastSeat ? 58 : 20, display: "flex", justifyContent: "center" }}>
          {eastSeat && (
            <div className="side-seat">
              {renderSeatRibbon(eastSeat)}
              <div className="side-cards">
                {Array.from({ length: view.opponentHandCounts[eastSeat.seatIndex] ?? 0 }).map((_, i) => (
                  <CardView key={i} faceDown className="opp-card" locale={locale} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="player-zone">
        {southSeat && (
          <div className="emote-anchor" style={{ position: "relative" }}>
            {renderEmote(southSeat.seatIndex)}
          </div>
        )}
        <div className="hand-row">
          {view.ownHand.map((card) => {
            const playable = isMyTurn && view.legalCardIds.includes(card.id);
            const dimmed = isMyTurn && view.mustFollowTrump && !playable;
            return (
              <button
                key={card.id}
                type="button"
                className={`card-btn ${playable ? "playable" : ""} ${dimmed ? "dimmed" : ""}`}
                disabled={!playable}
                onClick={() => onPlayCard(card.id)}
                aria-label={
                  locale === "it"
                    ? `${card.rank} di ${SUIT_LABEL[card.suit].it}`
                    : `${card.rank} of ${SUIT_LABEL[card.suit].en}`
                }
              >
                <CardView card={card} locale={locale} />
              </button>
            );
          })}
        </div>
      </div>

      {(view.phase === "hand_end" || view.phase === "match_end") && summary && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={outcomeTitle}>
          <div className="modal-card">
            <h2 style={{ margin: "0 0 6px", textAlign: "center", fontSize: "1.45rem" }}>
              {outcomeTitle}
            </h2>

            <div className="summary-scores">
              <div className={`score-box ${summary.winningTeam === myTeam ? "winner" : ""}`}>
                <div className="muted" style={{ fontWeight: 700 }}>{t(locale, "summary.pointsUs")}</div>
                <div className="big">{summary.teamPoints[myTeam]}</div>
                {view.config.format === "bo3" && (
                  <div className="muted" style={{ fontSize: "0.78rem" }}>
                    {t(locale, "summary.winsScore")}: {view.teamWins[myTeam]}
                  </div>
                )}
              </div>
              <div className={`score-box ${summary.winningTeam === oppTeam ? "winner" : ""}`}>
                <div className="muted" style={{ fontWeight: 700 }}>{t(locale, "summary.pointsThem")}</div>
                <div className="big">{summary.teamPoints[oppTeam]}</div>
                {view.config.format === "bo3" && (
                  <div className="muted" style={{ fontSize: "0.78rem" }}>
                    {t(locale, "summary.winsScore")}: {view.teamWins[oppTeam]}
                  </div>
                )}
              </div>
            </div>

            {eloChange && (
              <div className="elo-delta-row">
                <span className="hud-pill">
                  {t(locale, "summary.eloAllTime")}: {eloChange.newAllTime} (
                  {eloChange.deltaAllTime >= 0 ? `+${eloChange.deltaAllTime}` : eloChange.deltaAllTime})
                </span>
                <span className="hud-pill">
                  {t(locale, "summary.eloWeekly")}: {eloChange.newWeekly} (
                  {eloChange.deltaWeekly >= 0 ? `+${eloChange.deltaWeekly}` : eloChange.deltaWeekly})
                </span>
              </div>
            )}

            <div>
              <strong style={{ fontSize: "0.82rem" }}>{t(locale, "summary.capturedCards")}</strong>
              <div className="captured-strip">
                {summary.capturedCards[myTeam].map((c) => (
                  <img
                    key={c.id}
                    src={`/cards/${c.id}.webp`}
                    alt={
                      locale === "it"
                        ? `${c.rank} di ${SUIT_LABEL[c.suit].it}`
                        : `${c.rank} of ${SUIT_LABEL[c.suit].en}`
                    }
                  />
                ))}
              </div>
            </div>

            <div className="summary-actions">
              {view.phase === "hand_end" && (
                <button type="button" className="btn primary full" onClick={onNextHand}>
                  {t(locale, "summary.nextHand")}
                </button>
              )}

              {view.phase === "match_end" && view.config.mode === "solo" && onPlayAgain && (
                <button type="button" className="btn primary" style={{ flex: 1 }} onClick={onPlayAgain}>
                  {t(locale, "summary.playAgain")}
                </button>
              )}

              {view.phase === "match_end" && view.config.mode === "ranked" && onRequestRematch && (
                <button
                  type="button"
                  className="btn primary"
                  style={{ flex: 1 }}
                  disabled={myRematchAccepted}
                  onClick={onRequestRematch}
                >
                  {myRematchAccepted ? t(locale, "summary.rematchWaiting") : t(locale, "summary.rematch")}
                </button>
              )}

              {view.phase === "match_end" && view.config.mode === "private" && onReturnToLobby && (
                <button type="button" className="btn primary" style={{ flex: 1 }} onClick={onReturnToLobby}>
                  {t(locale, "summary.backToLobby")}
                </button>
              )}

              <button type="button" className="btn" style={{ flex: 1 }} onClick={onLeave}>
                {t(locale, "summary.backHome")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
