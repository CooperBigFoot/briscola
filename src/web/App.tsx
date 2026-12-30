import { useCallback, useEffect, useRef, useState } from "react";
import { BOT_PROFILES } from "../shared/ai";
import type { FeedbackContext } from "../shared/feedback";
import { t, type Locale } from "../shared/i18n";
import {
  getAvatarPath,
  type AvatarId,
  type EmoteId,
  type MatchmakerServerMessage,
  type ProfileSummary,
  type RoomServerMessage,
  type RoomSettings,
  type RoomSnapshot
} from "../shared/protocol";
import { loadMutedPreference, playSound, saveMutedPreference } from "./audio";
import { FeedbackModal } from "./components/FeedbackModal";
import { GameTable, type ActiveEmote, type TableSeatDisplay } from "./components/GameTable";
import { LandingView } from "./components/LandingView";
import { LeaderboardView } from "./components/LeaderboardView";
import { PrivateLobbyView } from "./components/PrivateLobbyView";
import { ProfileModal } from "./components/ProfileModal";
import { RankedQueueView } from "./components/RankedQueueView";
import { RulesModal } from "./components/RulesModal";
import { SoloSetupModal } from "./components/SoloSetupModal";
import { TopBar } from "./components/TopBar";
import {
  createPrivateRoom,
  ensureGuestSession,
  importTransferCode,
  loadStoredLocale,
  saveProfileChanges,
  saveStoredLocale
} from "./identity";
import { buildWsUrl, openReconnectingSocket, type ManagedSocket } from "./room-client";
import { useSoloSession, type SoloConfig } from "./solo-session";

type RouteScreen =
  | { name: "landing" }
  | { name: "leaderboard" }
  | { name: "queue" }
  | { name: "room"; roomCode: string }
  | { name: "solo" };

function parseInitialRoute(): RouteScreen {
  const match = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{6})\/?$/);
  if (match) {
    return { name: "room", roomCode: match[1].toUpperCase() };
  }
  return { name: "landing" };
}

export function App() {
  const [locale, setLocale] = useState<Locale>(loadStoredLocale);
  const [muted, setMuted] = useState<boolean>(loadMutedPreference);
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [screen, setScreen] = useState<RouteScreen>(parseInitialRoute);
  const [showSoloModal, setShowSoloModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [queueElo, setQueueElo] = useState(1000);
  const [queueTolerance, setQueueTolerance] = useState(100);
  const [queueWaitMs, setQueueWaitMs] = useState(0);
  const [fallbackAvailable, setFallbackAvailable] = useState(false);
  const queueSocketRef = useRef<ManagedSocket | null>(null);

  const [roomSnapshot, setRoomSnapshot] = useState<RoomSnapshot | null>(null);
  const [roomFull, setRoomFull] = useState(false);
  const [roomConnected, setRoomConnected] = useState(true);
  const [activeEmotes, setActiveEmotes] = useState<ActiveEmote[]>([]);
  const roomSocketRef = useRef<ManagedSocket | null>(null);
  const prevRoomSnapshotRef = useRef<RoomSnapshot | null>(null);

  const solo = useSoloSession(muted);
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    ensureGuestSession()
      .then((session) => {
        setToken(session.token);
        setProfile(session.profile);
        setQueueElo(session.profile.eloAllTime);
      })
      .catch(() => {
      });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setScreen(parseInitialRoute());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((next: RouteScreen, path: string) => {
    setScreen(next);
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
  }, []);

  const handleLocaleChange = useCallback((next: Locale) => {
    setLocale(next);
    saveStoredLocale(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      saveMutedPreference(next);
      return next;
    });
  }, []);

  const closeQueueSocket = useCallback((sendLeave: boolean) => {
    if (queueSocketRef.current) {
      if (sendLeave) {
        queueSocketRef.current.send({ type: "leave_queue" });
      }
      queueSocketRef.current.close();
      queueSocketRef.current = null;
    }
  }, []);

  const closeRoomSocket = useCallback(() => {
    if (roomSocketRef.current) {
      roomSocketRef.current.close();
      roomSocketRef.current = null;
    }
    prevRoomSnapshotRef.current = null;
    setRoomSnapshot(null);
    setRoomFull(false);
    setActiveEmotes([]);
  }, []);

  const goHome = useCallback(() => {
    closeQueueSocket(true);
    closeRoomSocket();
    solo.stop();
    navigate({ name: "landing" }, "/");
  }, [closeQueueSocket, closeRoomSocket, solo, navigate]);

  const startSolo = useCallback(
    (config: SoloConfig) => {
      closeQueueSocket(true);
      closeRoomSocket();
      setShowSoloModal(false);
      solo.start(config);
      navigate({ name: "solo" }, "/");
    },
    [closeQueueSocket, closeRoomSocket, solo, navigate]
  );

  const ensureAuth = useCallback(async (): Promise<{ token: string; profile: ProfileSummary }> => {
    if (token && profile) return { token, profile };
    const session = await ensureGuestSession();
    setToken(session.token);
    setProfile(session.profile);
    return session;
  }, [token, profile]);

  const handleQuickMatch = useCallback(async () => {
    const auth = await ensureAuth();
    closeRoomSocket();
    solo.stop();
    setQueueElo(auth.profile.eloAllTime);
    setQueueTolerance(100);
    setQueueWaitMs(0);
    setFallbackAvailable(false);
    navigate({ name: "queue" }, "/");

    closeQueueSocket(false);
    const sock = openReconnectingSocket({
      url: buildWsUrl("/ws/matchmaker", auth.token),
      onOpen: () => sock.send({ type: "join_queue" }),
      onMessage: (raw) => {
        const msg = JSON.parse(raw) as MatchmakerServerMessage;
        if (msg.type === "queued") {
          setQueueElo(msg.elo);
          setQueueTolerance(msg.tolerance);
          setQueueWaitMs(msg.waitMs);
        } else if (msg.type === "fallback_available") {
          setQueueWaitMs(msg.waitMs);
          setFallbackAvailable(true);
        } else if (msg.type === "match_found") {
          closeQueueSocket(false);
          navigate({ name: "room", roomCode: msg.roomCode }, `/room/${msg.roomCode}`);
        }
      },
      shouldReconnect: () => false
    });
    queueSocketRef.current = sock;
  }, [ensureAuth, closeRoomSocket, closeQueueSocket, solo, navigate]);

  const handleCreateRoom = useCallback(async () => {
    setCreatingRoom(true);
    try {
      const auth = await ensureAuth();
      const created = await createPrivateRoom(auth.token);
      closeQueueSocket(true);
      solo.stop();
      navigate({ name: "room", roomCode: created.roomCode }, created.invitePath);
    } finally {
      setCreatingRoom(false);
    }
  }, [ensureAuth, closeQueueSocket, solo, navigate]);

  const activeRoomCode = screen.name === "room" ? screen.roomCode : null;

  useEffect(() => {
    if (!activeRoomCode || !token) return;
    let active = true;
    setRoomFull(false);
    prevRoomSnapshotRef.current = null;
    setRoomSnapshot(null);

    const sock = openReconnectingSocket({
      url: buildWsUrl(`/ws/room/${activeRoomCode}`, token),
      onStatus: (connected) => {
        if (active) setRoomConnected(connected);
      },
      onMessage: (raw) => {
        if (!active) return;
        const msg = JSON.parse(raw) as RoomServerMessage;
        if (msg.type === "room_full") {
          setRoomFull(true);
        } else if (msg.type === "snapshot") {
          const prev = prevRoomSnapshotRef.current;
          prevRoomSnapshotRef.current = msg.snapshot;
          setRoomSnapshot(msg.snapshot);
          if (prev?.status === "playing" && msg.snapshot.status === "finished") {
            const mySeat = msg.snapshot.game?.seatIndex;
            if (mySeat !== undefined && msg.snapshot.game) {
              playSound(
                msg.snapshot.game.winnerTeam === msg.snapshot.game.teamIndex
                  ? "matchWin"
                  : "matchLoss",
                mutedRef.current
              );
            }
            ensureGuestSession()
              .then((s) => {
                if (!active) return;
                setToken(s.token);
                setProfile(s.profile);
                setQueueElo(s.profile.eloAllTime);
              })
              .catch(() => {});
          } else if (
            prev?.game?.phase !== "trick_end" &&
            msg.snapshot.game?.phase === "trick_end"
          ) {
            const winner = msg.snapshot.game.lastTrick?.winner;
            playSound(
              winner === msg.snapshot.game.seatIndex ? "trickWin" : "trickLoss",
              mutedRef.current
            );
          }
        } else if (msg.type === "emote") {
          const item: ActiveEmote = {
            id: `${msg.sentAt}-${msg.seatIndex}-${Math.random()}`,
            seatIndex: msg.seatIndex,
            emoteId: msg.emoteId
          };
          setActiveEmotes((prev) => [...prev, item]);
          window.setTimeout(() => {
            setActiveEmotes((prev) => prev.filter((e) => e.id !== item.id));
          }, 2400);
        }
      },
      shouldReconnect: () => active
    });
    roomSocketRef.current = sock;

    return () => {
      active = false;
      sock.close();
      roomSocketRef.current = null;
    };
  }, [activeRoomCode, token]);

  const handleSaveProfile = useCallback(
    async (patch: { nickname: string; avatar: AvatarId }) => {
      const auth = await ensureAuth();
      const updated = await saveProfileChanges(auth.token, patch);
      setProfile(updated);
    },
    [ensureAuth]
  );

  const handleImportTransfer = useCallback(async (code: string) => {
    const session = await importTransferCode(code);
    setToken(session.token);
    setProfile(session.profile);
    setQueueElo(session.profile.eloAllTime);
  }, []);

  const handleRoomLeave = useCallback(() => {
    roomSocketRef.current?.send({ type: "leave_table" });
    closeRoomSocket();
    navigate({ name: "landing" }, "/");
  }, [closeRoomSocket, navigate]);

  const renderSoloTable = () => {
    if (!solo.view || !solo.config) return null;
    const bot = BOT_PROFILES[solo.config.difficulty];
    const seats: TableSeatDisplay[] = [
      {
        seatIndex: 0,
        nickname: profile?.nickname ?? t(locale, "table.you"),
        avatarUrl: getAvatarPath(profile?.avatar ?? "moka"),
        connected: true
      },
      {
        seatIndex: 1,
        nickname: bot.name,
        avatarUrl: bot.avatarPath,
        connected: true
      }
    ];
    return (
      <GameTable
        locale={locale}
        view={solo.view}
        seats={seats}
        muted={muted}
        online={false}
        onPlayCard={solo.humanPlay}
        onNextHand={solo.nextHand}
        onPlayAgain={solo.playAgain}
        onLeave={goHome}
        onToggleMute={handleToggleMute}
        onLocaleChange={handleLocaleChange}
        onOpenRules={() => setShowRulesModal(true)}
        onOpenFeedback={() => setShowFeedbackModal(true)}
      />
    );
  };

  const renderRoomScreen = () => {
    if (roomFull) {
      return (
        <div className="panel-page">
          <TopBar
            locale={locale}
            muted={muted}
            profile={profile}
            onLocaleChange={handleLocaleChange}
            onToggleMute={handleToggleMute}
            onOpenProfile={() => setShowProfileModal(true)}
            onGoHome={goHome}
          />
          <main className="panel-body">
            <div className="paper-card" style={{ textAlign: "center" }}>
              <h1>{t(locale, "lobby.roomFullTitle")}</h1>
              <p className="muted">{t(locale, "lobby.roomFullBody")}</p>
              <button type="button" className="btn primary" onClick={goHome}>
                {t(locale, "summary.backHome")}
              </button>
            </div>
          </main>
        </div>
      );
    }

    if (!roomSnapshot || !profile) {
      return (
        <div className="panel-page">
          <TopBar
            locale={locale}
            muted={muted}
            profile={profile}
            onLocaleChange={handleLocaleChange}
            onToggleMute={handleToggleMute}
            onOpenProfile={() => setShowProfileModal(true)}
            onGoHome={goHome}
          />
          <main className="panel-body">
            <div className="paper-card" style={{ textAlign: "center" }}>
              <p className="muted">{t(locale, "common.loading")}</p>
            </div>
          </main>
        </div>
      );
    }

    if (roomSnapshot.status === "lobby") {
      return (
        <div className="panel-page">
          <TopBar
            locale={locale}
            muted={muted}
            profile={profile}
            onLocaleChange={handleLocaleChange}
            onToggleMute={handleToggleMute}
            onOpenProfile={() => setShowProfileModal(true)}
            onGoHome={handleRoomLeave}
          />
          <PrivateLobbyView
            locale={locale}
            snapshot={roomSnapshot}
            myProfileId={profile.id}
            onClaimSeat={(seatIndex) => roomSocketRef.current?.send({ type: "claim_seat", seatIndex })}
            onUpdateSettings={(settings: Partial<RoomSettings>) =>
              roomSocketRef.current?.send({ type: "update_settings", settings })
            }
            onStartGame={() => roomSocketRef.current?.send({ type: "start_game" })}
            onLeave={handleRoomLeave}
          />
        </div>
      );
    }

    if (!roomSnapshot.game) return null;
    const seats: TableSeatDisplay[] = roomSnapshot.seats
      .filter((s): s is NonNullable<typeof s> => s !== null)
      .map((s) => ({
        seatIndex: s.seatIndex,
        nickname: s.nickname,
        avatarUrl: getAvatarPath(s.avatar),
        connected: s.connected,
        rematchAccepted: s.rematchAccepted
      }));

    return (
      <GameTable
        locale={locale}
        view={roomSnapshot.game}
        seats={seats}
        muted={muted}
        online={true}
        reconnecting={!roomConnected}
        turnDeadlineAt={roomSnapshot.turnDeadlineAt}
        activeEmotes={activeEmotes}
        eloChange={roomSnapshot.eloChanges?.[profile.id] ?? null}
        onPlayCard={(cardId) => roomSocketRef.current?.send({ type: "play_card", cardId })}
        onNextHand={() => roomSocketRef.current?.send({ type: "next_hand" })}
        onRequestRematch={() => roomSocketRef.current?.send({ type: "request_rematch" })}
        onReturnToLobby={() => roomSocketRef.current?.send({ type: "return_to_lobby" })}
        onLeave={handleRoomLeave}
        onSendEmote={(emoteId: EmoteId) => roomSocketRef.current?.send({ type: "emote", emoteId })}
        onToggleMute={handleToggleMute}
        onLocaleChange={handleLocaleChange}
        onOpenRules={() => setShowRulesModal(true)}
        onOpenFeedback={() => setShowFeedbackModal(true)}
      />
    );
  };

  return (
    <>
      {screen.name === "landing" && (
        <div className="landing-shell">
          <TopBar
            locale={locale}
            muted={muted}
            profile={profile}
            hideBrand
            onLocaleChange={handleLocaleChange}
            onToggleMute={handleToggleMute}
            onOpenProfile={() => setShowProfileModal(true)}
            onGoHome={goHome}
          />
          <LandingView
            locale={locale}
            creatingRoom={creatingRoom}
            onQuickMatch={handleQuickMatch}
            onCreateFriendsRoom={handleCreateRoom}
            onOpenSolo={() => setShowSoloModal(true)}
            onOpenLeaderboard={() => navigate({ name: "leaderboard" }, "/")}
            onOpenRules={() => setShowRulesModal(true)}
            onOpenFeedback={() => setShowFeedbackModal(true)}
          />
        </div>
      )}

      {screen.name === "leaderboard" && (
        <div className="panel-page">
          <TopBar
            locale={locale}
            muted={muted}
            profile={profile}
            onLocaleChange={handleLocaleChange}
            onToggleMute={handleToggleMute}
            onOpenProfile={() => setShowProfileModal(true)}
            onGoHome={goHome}
          />
          <LeaderboardView locale={locale} token={token} onBack={goHome} />
        </div>
      )}

      {screen.name === "queue" && (
        <div className="panel-page">
          <TopBar
            locale={locale}
            muted={muted}
            profile={profile}
            onLocaleChange={handleLocaleChange}
            onToggleMute={handleToggleMute}
            onOpenProfile={() => setShowProfileModal(true)}
            onGoHome={goHome}
          />
          <RankedQueueView
            locale={locale}
            elo={queueElo}
            tolerance={queueTolerance}
            waitMs={queueWaitMs}
            fallbackAvailable={fallbackAvailable}
            onPlayGino={() =>
              startSolo({
                difficulty: "medium",
                format: "single",
                obbligoDiBriscola: false,
                showLiveScore: true
              })
            }
            onKeepWaiting={() => setFallbackAvailable(false)}
            onCancel={goHome}
          />
        </div>
      )}

      {screen.name === "solo" && renderSoloTable()}
      {screen.name === "room" && renderRoomScreen()}

      {showSoloModal && (
        <SoloSetupModal
          locale={locale}
          onClose={() => setShowSoloModal(false)}
          onStart={startSolo}
        />
      )}

      {showRulesModal && (
        <RulesModal locale={locale} onClose={() => setShowRulesModal(false)} />
      )}

      {showProfileModal && profile && (
        <ProfileModal
          locale={locale}
          profile={profile}
          onSave={handleSaveProfile}
          onImportCode={handleImportTransfer}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showFeedbackModal && (
        <FeedbackModal
          locale={locale}
          token={token}
          context={buildFeedbackContext(screen, solo.view?.phase, roomSnapshot)}
          onClose={() => setShowFeedbackModal(false)}
        />
      )}
    </>
  );
}

function buildFeedbackContext(
  screen: RouteScreen,
  soloPhase: string | undefined,
  roomSnapshot: RoomSnapshot | null
): FeedbackContext {
  if (screen.name === "solo") {
    return {
      screen: "solo",
      gameMode: "solo",
      gamePhase: soloPhase
    };
  }
  if (screen.name === "room") {
    return {
      screen: "room",
      gameMode: roomSnapshot?.mode,
      roomCode: roomSnapshot?.roomCode ?? screen.roomCode,
      gamePhase: roomSnapshot?.game?.phase ?? roomSnapshot?.status
    };
  }
  return {
    screen: screen.name
  };
}
