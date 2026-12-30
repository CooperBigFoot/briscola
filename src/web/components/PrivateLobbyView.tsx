import { useState } from "react";
import { t, type Locale } from "../../shared/i18n";
import { getAvatarPath, type RoomSettings, type RoomSnapshot } from "../../shared/protocol";
import { getTeamIndex } from "../../shared/rules";

interface PrivateLobbyViewProps {
  locale: Locale;
  snapshot: RoomSnapshot;
  myProfileId: string;
  onClaimSeat: (seatIndex: number) => void;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onStartGame: () => void;
  onLeave: () => void;
}

export function PrivateLobbyView({
  locale,
  snapshot,
  myProfileId,
  onClaimSeat,
  onUpdateSettings,
  onStartGame,
  onLeave
}: PrivateLobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const inviteUrl = `${window.location.origin}/room/${snapshot.roomCode}`;
  const isHost = snapshot.hostProfileId === myProfileId;
  const allFilled = snapshot.seats.every((s) => s !== null);
  const seatedCount = snapshot.seats.filter(Boolean).length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Briscola!", url: inviteUrl });
        return;
      } catch {
      }
    }
    await handleCopy();
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`Briscola! ${inviteUrl}`)}`;

  return (
    <main className="panel-body">
      <div className="paper-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0 }}>{t(locale, "lobby.title")}</h1>
            <span className="muted" style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>
              {t(locale, "lobby.code")}: {snapshot.roomCode}
            </span>
          </div>
          <button type="button" className="btn sm" onClick={onLeave}>
            {t(locale, "lobby.leave")}
          </button>
        </div>

        <div className="code-box" style={{ marginTop: 12 }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.84rem" }}>
            {inviteUrl}
          </span>
        </div>

        <div className="lobby-share-row">
          <button type="button" className="btn teal sm" onClick={handleCopy}>
            {copied ? t(locale, "lobby.copied") : t(locale, "lobby.copyLink")}
          </button>
          <a className="btn gold sm" href={whatsappUrl} target="_blank" rel="noreferrer">
            {t(locale, "lobby.whatsapp")}
          </a>
          <button type="button" className="btn sm" onClick={handleNativeShare}>
            {t(locale, "lobby.share")}
          </button>
        </div>

        <div className="seats-grid">
          {snapshot.seats.map((seat, idx) => {
            const team = getTeamIndex(idx, snapshot.settings.playerCount);
            const teamBadgeClass = team === 0 ? "badge team-a" : "badge team-b";
            const teamLabel = t(locale, team === 0 ? "lobby.teamA" : "lobby.teamB");
            return (
              <div key={idx} className={`seat-card team-${team}`}>
                <div className="seat-head">
                  <span>#{idx + 1}</span>
                  <span className={teamBadgeClass}>{teamLabel}</span>
                </div>
                {seat ? (
                  <div className="seat-player">
                    <img src={getAvatarPath(seat.avatar)} alt={seat.nickname} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block" }}>{seat.nickname}</strong>
                      <div style={{ display: "flex", gap: 4, marginTop: 2, flexWrap: "wrap" }}>
                        {seat.isHost && (
                          <span className="badge host">{t(locale, "lobby.hostBadge")}</span>
                        )}
                        {seat.profileId === myProfileId && (
                          <span className="badge">{t(locale, "lobby.youBadge")}</span>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: "auto" }}>
                    <span className="muted" style={{ fontSize: "0.82rem" }}>
                      {t(locale, "lobby.emptySeat")}
                    </span>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => onClaimSeat(idx)}
                    >
                      {t(locale, "lobby.takeSeat")}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <h3 style={{ margin: "16px 0 8px", fontSize: "0.95rem" }}>
          {t(locale, "lobby.settings")}
        </h3>

        <div className="seg-row">
          <button
            type="button"
            className={`seg-btn ${snapshot.settings.playerCount === 2 ? "active" : ""}`}
            disabled={!isHost || seatedCount > 2}
            onClick={() => onUpdateSettings({ playerCount: 2 })}
          >
            {t(locale, "lobby.mode1v1")}
          </button>
          <button
            type="button"
            className={`seg-btn ${snapshot.settings.playerCount === 4 ? "active" : ""}`}
            disabled={!isHost}
            onClick={() => onUpdateSettings({ playerCount: 4 })}
          >
            {t(locale, "lobby.mode2v2")}
          </button>
        </div>

        <div className="seg-row">
          <button
            type="button"
            className={`seg-btn ${snapshot.settings.format === "single" ? "active" : ""}`}
            disabled={!isHost}
            onClick={() => onUpdateSettings({ format: "single" })}
          >
            {t(locale, "lobby.single")}
          </button>
          <button
            type="button"
            className={`seg-btn ${snapshot.settings.format === "bo3" ? "active" : ""}`}
            disabled={!isHost}
            onClick={() => onUpdateSettings({ format: "bo3" })}
          >
            {t(locale, "lobby.bo3")}
          </button>
        </div>

        <label className="toggle-row">
          <span className="toggle-label">
            <strong>{t(locale, "lobby.obbligo")}</strong>
          </span>
          <input
            type="checkbox"
            className="switch-input"
            checked={snapshot.settings.obbligoDiBriscola}
            disabled={!isHost}
            onChange={(e) => onUpdateSettings({ obbligoDiBriscola: e.target.checked })}
          />
        </label>

        <label className="toggle-row">
          <span className="toggle-label">
            <strong>{t(locale, "lobby.liveScore")}</strong>
          </span>
          <input
            type="checkbox"
            className="switch-input"
            checked={snapshot.settings.showLiveScore}
            disabled={!isHost}
            onChange={(e) => onUpdateSettings({ showLiveScore: e.target.checked })}
          />
        </label>

        {isHost ? (
          <button
            type="button"
            className="btn primary full"
            disabled={!allFilled}
            onClick={onStartGame}
          >
            {allFilled ? t(locale, "lobby.start") : t(locale, "lobby.needPlayers")}
          </button>
        ) : (
          <p className="muted" style={{ textAlign: "center", fontWeight: 700, marginBottom: 0 }}>
            {t(locale, "lobby.waitingHost")}
          </p>
        )}
      </div>
    </main>
  );
}
