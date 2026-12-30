import { useState } from "react";
import { t, type Locale } from "../../shared/i18n";
import {
  AVATAR_IDS,
  getAvatarPath,
  sanitizeNickname,
  type AvatarId,
  type ProfileSummary
} from "../../shared/protocol";

interface ProfileModalProps {
  locale: Locale;
  profile: ProfileSummary;
  onSave: (patch: { nickname: string; avatar: AvatarId }) => Promise<void>;
  onImportCode: (code: string) => Promise<void>;
  onClose: () => void;
}

export function ProfileModal({
  locale,
  profile,
  onSave,
  onImportCode,
  onClose
}: ProfileModalProps) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatar, setAvatar] = useState<AvatarId>(profile.avatar);
  const [saveMsg, setSaveMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [importCode, setImportCode] = useState("");
  const [importMsg, setImportMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSave = async () => {
    const clean = sanitizeNickname(nickname);
    if (!clean) {
      setSaveMsg({ type: "err", text: t(locale, "profile.nicknameError") });
      return;
    }
    try {
      await onSave({ nickname: clean, avatar });
      setSaveMsg({ type: "ok", text: t(locale, "profile.saved") });
    } catch {
      setSaveMsg({ type: "err", text: t(locale, "common.error") });
    }
  };

  const handleCopyCode = async () => {
    if (!profile.transferCode) return;
    try {
      await navigator.clipboard.writeText(profile.transferCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
    }
  };

  const handleImport = async () => {
    try {
      await onImportCode(importCode);
      setImportCode("");
      setImportMsg({ type: "ok", text: t(locale, "profile.importSuccess") });
    } catch {
      setImportMsg({ type: "err", text: t(locale, "profile.importError") });
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={t(locale, "profile.title")}>
      <div className="modal-card">
        <div className="modal-head">
          <h2>{t(locale, "profile.title")}</h2>
          <button type="button" className="btn sm" onClick={onClose}>
            {t(locale, "common.close")}
          </button>
        </div>

        <label className="muted" style={{ fontWeight: 700 }} htmlFor="nickname-input">
          {t(locale, "profile.nickname")}
        </label>
        <input
          id="nickname-input"
          className="text-input"
          value={nickname}
          maxLength={20}
          onChange={(e) => setNickname(e.target.value)}
          style={{ marginTop: 6, marginBottom: 12 }}
        />

        <label className="muted" style={{ fontWeight: 700 }}>
          {t(locale, "profile.avatar")}
        </label>
        <div className="avatar-grid">
          {AVATAR_IDS.map((id) => (
            <button
              key={id}
              type="button"
              className={`avatar-pick ${avatar === id ? "active" : ""}`}
              onClick={() => setAvatar(id)}
              aria-label={id}
              aria-pressed={avatar === id}
            >
              <img src={getAvatarPath(id)} alt={id} />
            </button>
          ))}
        </div>

        <button type="button" className="btn teal full" onClick={handleSave}>
          {t(locale, "profile.save")}
        </button>
        {saveMsg && (
          <p className={saveMsg.type === "ok" ? "form-ok" : "form-error"}>{saveMsg.text}</p>
        )}

        <hr style={{ border: "none", borderTop: "2px dashed rgba(25,25,21,0.2)", margin: "18px 0" }} />

        <div className="queue-stats" style={{ gridTemplateColumns: "1fr 1fr", margin: "0 0 14px" }}>
          <div className="stat-tile">
            <div className="label">{t(locale, "summary.eloAllTime")}</div>
            <div className="val">{profile.eloAllTime}</div>
          </div>
          <div className="stat-tile">
            <div className="label">{t(locale, "summary.eloWeekly")}</div>
            <div className="val">{profile.eloWeekly}</div>
          </div>
        </div>

        <strong style={{ display: "block", fontSize: "0.9rem" }}>
          {t(locale, "profile.transferTitle")}
        </strong>
        <p className="muted" style={{ margin: "4px 0 8px", fontSize: "0.8rem" }}>
          {t(locale, "profile.transferHint")}
        </p>
        {profile.transferCode && (
          <div className="code-box">
            <span>{profile.transferCode}</span>
            <button type="button" className="btn sm" onClick={handleCopyCode}>
              {copied ? t(locale, "lobby.copied") : t(locale, "profile.copyCode")}
            </button>
          </div>
        )}

        <label
          htmlFor="transfer-import"
          className="muted"
          style={{ display: "block", fontWeight: 700, marginTop: 12, marginBottom: 6 }}
        >
          {t(locale, "profile.importLabel")}
        </label>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            id="transfer-import"
            className="text-input"
            placeholder={t(locale, "profile.importPlaceholder")}
            value={importCode}
            onChange={(e) => setImportCode(e.target.value)}
          />
          <button type="button" className="btn gold" onClick={handleImport}>
            {t(locale, "profile.importBtn")}
          </button>
        </div>
        {importMsg && (
          <p className={importMsg.type === "ok" ? "form-ok" : "form-error"}>{importMsg.text}</p>
        )}
      </div>
    </div>
  );
}
