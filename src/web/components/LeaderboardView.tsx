import { useEffect, useState } from "react";
import { t, type Locale } from "../../shared/i18n";
import { getAvatarPath, type LeaderboardResponse } from "../../shared/protocol";
import { fetchLeaderboard } from "../identity";

interface LeaderboardViewProps {
  locale: Locale;
  token: string | null;
  onBack: () => void;
}

export function LeaderboardView({ locale, token, onBack }: LeaderboardViewProps) {
  const [scope, setScope] = useState<"weekly" | "all-time">("weekly");
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    fetchLeaderboard(scope, token)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [scope, token]);

  return (
    <main className="panel-body">
      <div className="paper-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <h1 style={{ margin: 0 }}>{t(locale, "leaderboard.title")}</h1>
          <button type="button" className="btn sm" onClick={onBack}>
            {t(locale, "nav.home")}
          </button>
        </div>

        <div className="seg-row" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`seg-btn ${scope === "weekly" ? "active" : ""}`}
            onClick={() => setScope("weekly")}
          >
            {t(locale, "leaderboard.weekly")}
          </button>
          <button
            type="button"
            className={`seg-btn ${scope === "all-time" ? "active" : ""}`}
            onClick={() => setScope("all-time")}
          >
            {t(locale, "leaderboard.allTime")}
          </button>
        </div>

        {scope === "weekly" && (
          <p className="muted" style={{ margin: "0 0 8px", fontSize: "0.8rem" }}>
            {t(locale, "leaderboard.resetLabel")}
          </p>
        )}

        {loading && <p className="muted">{t(locale, "common.loading")}</p>}
        {error && <p className="form-error">{t(locale, "common.error")}</p>}

        {!loading && !error && data && (
          <>
            {data.entries.length === 0 ? (
              <p className="muted" style={{ textAlign: "center", padding: "20px 0" }}>
                {t(locale, "leaderboard.empty")}
              </p>
            ) : (
              <div className="leaderboard-list">
                {data.entries.map((entry) => (
                  <div
                    key={entry.profileId}
                    className={`lb-row ${data.me?.profileId === entry.profileId ? "me" : ""}`}
                  >
                    <span className="lb-rank">#{entry.rank}</span>
                    <img className="lb-avatar" src={getAvatarPath(entry.avatar)} alt="" />
                    <span className="lb-name">{entry.nickname}</span>
                    <span className="lb-elo">{entry.elo}</span>
                    <span className="lb-record">
                      {entry.wins}-{entry.draws}-{entry.losses}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {data.me && (
              <div className="me-banner">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <img className="lb-avatar" src={getAvatarPath(data.me.avatar)} alt="" />
                  <div>
                    <strong style={{ display: "block" }}>
                      {t(locale, "leaderboard.yourRank")}: {data.me.rank ? `#${data.me.rank}` : "—"}
                    </strong>
                    <span className="muted" style={{ fontSize: "0.8rem" }}>
                      {data.me.qualified
                        ? `${data.me.wins}-${data.me.draws}-${data.me.losses}`
                        : t(locale, "leaderboard.progress", {
                            done: data.me.matches,
                            total: data.minMatches
                          })}
                    </span>
                  </div>
                </div>
                <span className="lb-elo">{data.me.elo} Elo</span>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
