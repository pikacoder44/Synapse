import React, { useState, useRef } from "react";
import { PageSkeleton } from "@/components/common/Skeleton";
import { Shape } from "@/components/common/Shape";
import { Loader2 } from "lucide-react";
import { PlayerAvatar } from "@/components/common/PlayerAvatar";
import { Tabs } from "@/components/common/Tabs";
import { PasswordSettings } from "@/components/profile/PasswordSettings";
import { HistoryRow, HistorySkeleton, StatRow } from "@/components/profile/Results";
import { getHumanBenchmarkPersonalBest } from "@/lib/humanBenchmarkApi";
import { getMyScores } from "@/lib/scoreApi";
import { useAnswer } from "@/lib/useAnswer";
import { getUserNotColorBlindStats } from "@/lib/notColorBlindApi";
import { hsbToCss } from "@/games/not-color-blind/color";
import { useAuth } from "@/context/AuthContext";
import { prepareAvatar } from "@/lib/avatarImage";
import { saveFailureMessage, swapAvatar } from "@/lib/avatarSwap";

const PRESET_AVATARS = [
  "https://api.dicebear.com/7.x/bottts/svg?seed=Cosmo&backgroundColor=b6e3f4",
  "https://api.dicebear.com/7.x/bottts/svg?seed=Gizmo&backgroundColor=c0aede",
  "https://api.dicebear.com/7.x/bottts/svg?seed=Sparky&backgroundColor=d1d4f9",
  "https://api.dicebear.com/7.x/identicon/svg?seed=Synapse&backgroundColor=ffd5dc",
  "https://api.dicebear.com/7.x/identicon/svg?seed=Pixel&backgroundColor=ffdfbf",
];

const PAGE = "w-full max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12";

// ── Page component ─────────────────────────────────────────────────────────

interface ProfilePageProps {
  onBack: () => void;
  onOpenLogin: () => void;
}

export function ProfilePage({ onBack, onOpenLogin }: ProfilePageProps) {
  const { user, token, updateProfile, isSubmitting, isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <PageSkeleton />;

  if (!isAuthenticated || !user) {
    return (
      <main className={PAGE}>
        <div className="slab notch relative overflow-hidden min-h-[60svh] flex flex-col items-center justify-end gap-5 p-8 text-center">
          <div className="floor opacity-70" aria-hidden="true" />
          <Shape id="human" className="relative w-full h-48 text-primary" />
          <h1 className="relative type-title">Sign in to see your stats</h1>
          <button type="button" onClick={onOpenLogin} className="relative btn btn-primary btn-lg">
            Sign in
          </button>
        </div>
      </main>
    );
  }

  return (
    <ProfilePageContent
      key={user.id}
      user={user}
      token={token}
      onBack={onBack}
      updateProfile={updateProfile}
      isSubmitting={isSubmitting}
    />
  );
}

// ── Inner content (user guaranteed non-null) ───────────────────────────────

interface ContentProps {
  user: NonNullable<ReturnType<typeof useAuth>["user"]>;
  token: string | null;
  onBack: () => void;
  updateProfile: ReturnType<typeof useAuth>["updateProfile"];
  isSubmitting: boolean;
}

function ProfilePageContent({ user, token, onBack, updateProfile, isSubmitting }: ContentProps) {
  const [displayName, setDisplayName] = useState(user.name || "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl || user.profilePicture || null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(user.avatarUrl || user.profilePicture || null);
  const [urlInput, setUrlInput] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [historyTab, setHistoryTab] = useState<"scaleGuess" | "notColorBlind">("scaleGuess");
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const scores = useAnswer(token && `scores:${token}`, getMyScores);
  const colors = useAnswer(`color:${user.id}`, () => getUserNotColorBlindStats(String(user.id)));
  const stats = scores.data?.stats;
  const recentGames = scores.data?.recentGames ?? [];
  const colorStats = colors.data;
  const recentColorGames = colorStats?.recentScores ?? [];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatusMessage({ type: "error", text: "Please select a valid image file (PNG, JPG, WEBP)." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatusMessage({ type: "error", text: "Image file is too large. Please select an image under 5MB." });
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setStatusMessage({ type: "success", text: "Photo selected. Click 'Save changes' to upload and update." });
  };

  const handleApplyUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setStatusMessage({ type: "error", text: "Please enter a valid URL starting with http:// or https://" });
      return;
    }
    setSelectedFile(null);
    setAvatarUrl(trimmed);
    setPreviewUrl(trimmed);
    setUrlInput("");
    setShowUrlInput(false);
    setStatusMessage({ type: "success", text: "Profile image URL applied. Click 'Save changes' to update." });
  };

  const handleRemoveAvatar = () => {
    setSelectedFile(null);
    setAvatarUrl(null);
    setPreviewUrl(null);
    setStatusMessage({ type: "success", text: "Profile picture cleared. Click 'Save changes' to confirm." });
  };

  const handleSelectPreset = (presetUrl: string) => {
    setSelectedFile(null);
    setAvatarUrl(presetUrl);
    setPreviewUrl(presetUrl);
    setStatusMessage({ type: "success", text: "Preset avatar selected. Click 'Save changes' to update." });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setIsUploading(true);

    let failure = saveFailureMessage(undefined, false);
    const { status, url, cleanupFailed } = await swapAvatar({
      file: selectedFile,
      url: avatarUrl,
      previous: user.avatarUrl || user.profilePicture,
      upload: prepareAvatar,
      save: async (next) => {
        const saved = await updateProfile(
          {
            name: displayName.trim() || null,
            ...(next !== undefined && { avatarUrl: next, profilePicture: next, previousAvatarUrl: user.avatarUrl || user.profilePicture || null }),
          },
          (code) => { failure = saveFailureMessage(code, next !== undefined); },
        );
        return saved && { url: saved.user.avatarUrl ?? null, cleanupFailed: saved.avatarCleanup === "failed" };
      },
    });

    setIsUploading(false);
    if (status === "upload-failed") {
      setStatusMessage({ type: "error", text: "Could not read that picture. Try another." });
      return;
    }
    // Also after a failed save: `url` holds the prepared picture, so a retry sends it as is
    setSelectedFile(null);
    setAvatarUrl(url);
    setPreviewUrl(url);
    const ok = status === "saved";
    setStatusMessage(
      cleanupFailed
        ? { type: "error", text: "Profile updated, but an old picture file could not be deleted." }
        : ok
        ? { type: "success", text: "Profile updated successfully!" }
        : { type: "error", text: failure }
    );
  };

  const signInMethod = user.googleId ? "Google" : user.githubId ? "GitHub" : "Username and password";
  const busy = isSubmitting || isUploading;

  return (
    <main className={PAGE}>
      <header className="slab notch relative overflow-hidden flex max-sm:flex-col sm:items-center gap-5 sm:gap-8 p-5 sm:p-8 mb-8">
        <div className="floor opacity-40" aria-hidden="true" />
        <div className="relative">
          <PlayerAvatar name={user.username} src={previewUrl} size={128} />
          {isUploading && (
            <span className="absolute inset-0 rounded-full bg-black/60 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin" />
            </span>
          )}
        </div>
        <div className="relative min-w-0">
          <h1 className="type-hero !text-[clamp(1.6rem,0.6rem+5vw,4rem)] break-words">{user.name || user.username}</h1>
          <p className="type-ui text-soft mt-2">Your profile · @{user.username}</p>
        </div>
      </header>

      {/* Results come first in the document: "My stats" links here */}
      <div className="grid lg:grid-cols-[320px_minmax(0,1fr)] gap-12">
        <section aria-label="Results" className="lg:order-2">
          <h2 className="type-heading mb-3">Best results</h2>
          <StatRow
            stats={[
              { label: "ScaleGuess", value: scores.status === "error" ? null : stats?.bestScore, loading: scores.status === "loading", unit: "/ 500", color: "var(--tangerine)" },
              {
                label: "Not Color Blind",
                color: "var(--foreground)",
                value: colorStats?.bestScore,
                loading: colors.status === "loading",
                unit: "/ 500",
                note: colorStats?.averageAccuracy
                  ? `${colorStats.averageAccuracy} average`
                  : undefined,
              },
              {
                label: "Human Benchmark",
                color: "var(--lime)",
                value: getHumanBenchmarkPersonalBest(),
                unit: "ms",
              },
              {
                label: "Games played",
                value: scores.status === "error" ? null : (stats?.gamesPlayed || 0) + (colorStats?.gamesPlayed || 0),
                loading: scores.status === "loading" || colors.status === "loading",
              },
            ]}
          />

          <h2 className="type-heading mt-10 mb-2">Recent games</h2>
          <Tabs
            label="Recent games"
            panelId="history-panel"
            tabs={[
              { id: "scaleGuess", label: "ScaleGuess" },
              { id: "notColorBlind", label: "Not Color Blind" },
            ]}
            value={historyTab}
            onChange={setHistoryTab}
          />
          <div
            id="history-panel"
            role="tabpanel"
            aria-label={historyTab === "scaleGuess" ? "ScaleGuess" : "Not Color Blind"}
            className="border-b"
          >
            {historyTab === "scaleGuess" ? (
              scores.status === "loading" ? (
                <HistorySkeleton />
              ) : scores.status === "error" ? (
                <div role="alert" className="content-in flex items-center justify-between gap-4 py-4">
                  <p className="type-ui">Your ScaleGuess games did not load.</p>
                  <button type="button" onClick={scores.refresh} aria-busy={scores.refreshing} className="btn btn-secondary min-w-28">
                    {scores.refreshing ? "Loading…" : "Try again"}
                  </button>
                </div>
              ) : recentGames.length > 0 ? (
                <ul key="scaleGuess" className="content-in">
                  {recentGames.slice(0, 10).map((g) => (
                    <HistoryRow
                      key={g.id}
                      score={g.total_score}
                      detail={
                        typeof g.average_error === "number" &&
                        `${g.average_error.toFixed(1)}% error`
                      }
                      completedAt={g.completed_at}
                    />
                  ))}
                </ul>
              ) : (
                <p className="type-caption py-6">No ScaleGuess games yet.</p>
              )
            ) : colors.status === "loading" ? (
              <HistorySkeleton />
            ) : recentColorGames.length > 0 ? (
              <ul key="notColorBlind" className="content-in">
                {recentColorGames.slice(0, 10).map((cg) => (
                  <HistoryRow
                    key={cg.id}
                    lead={
                      <span
                        className="w-9 h-6 rounded-sm overflow-hidden flex shrink-0"
                        title="Predicted vs target"
                      >
                        <span
                          className="flex-1"
                          style={{ backgroundColor: hsbToCss(cg.predicted_hsb) }}
                        />
                        <span
                          className="flex-1"
                          style={{ backgroundColor: hsbToCss(cg.target_hsb) }}
                        />
                      </span>
                    }
                    score={cg.score}
                    detail={`${cg.time_taken_seconds.toFixed(2)} s recall`}
                    completedAt={cg.created_at}
                  />
                ))}
              </ul>
            ) : (
              <p className="type-caption py-6">No Not Color Blind games yet.</p>
            )}
          </div>
        </section>

        <form onSubmit={handleSubmit} aria-label="Settings" className="flex flex-col gap-8">
          <section aria-label="Profile picture">
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-start gap-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                  className="btn btn-secondary"
                >
                  Upload photo
                </button>
                <div className="flex -ml-4">
                  <button
                    type="button"
                    onClick={() => setShowUrlInput((v) => !v)}
                    aria-expanded={showUrlInput}
                    className="btn btn-ghost"
                  >
                    Image URL
                  </button>
                  {previewUrl && (
                    <button type="button" onClick={handleRemoveAvatar} className="btn btn-ghost">
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            {showUrlInput && (
              <div className="content-in flex items-center gap-2 mt-4">
                <input
                  type="url"
                  aria-label="Image URL"
                  placeholder="https://"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="field"
                />
                <button type="button" onClick={handleApplyUrl} className="btn btn-secondary btn-lg">
                  Apply
                </button>
              </div>
            )}

            <p className="type-caption mt-4 mb-2">Or pick a preset</p>
            <div className="flex gap-3">
              {PRESET_AVATARS.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => handleSelectPreset(url)}
                  aria-label={`Preset avatar ${i + 1}`}
                  aria-pressed={previewUrl === url}
                  className="w-11 h-11 rounded-full overflow-hidden bg-secondary aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-offset-2 aria-pressed:ring-offset-background"
                >
                  <img
                    src={url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          </section>

          <div>
            <label htmlFor="profile-display-name" className="type-ui block mb-1.5">
              Display name
            </label>
            <input
              id="profile-display-name"
              type="text"
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              aria-describedby="display-name-hint"
              className="field"
            />
            <p id="display-name-hint" className="type-caption mt-1.5">
              Optional. Other players see it on leaderboards.
            </p>
          </div>

          <dl className="type-ui border-t">
            <AccountRow label="Username">@{user.username}</AccountRow>
            {user.email && (
              <AccountRow label="Email">
                {user.email}
                {user.emailVerified && <span className="text-muted-foreground"> (verified)</span>}
              </AccountRow>
            )}
            <AccountRow label="Sign-in method">{signInMethod}</AccountRow>
          </dl>

          <div>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary min-w-36">
                {busy && <Loader2 className="w-5 h-5 animate-spin" />}
                {busy ? "Saving…" : "Save changes"}
              </button>
              <button type="button" onClick={onBack} disabled={busy} className="btn btn-ghost">
                Cancel
              </button>
            </div>
            {statusMessage && (
              <p
                key={statusMessage.text}
                role={statusMessage.type === "error" ? "alert" : "status"}
                className={`content-in type-ui mt-3 ${
                  statusMessage.type === "error" ? "text-destructive" : "text-soft"
                }`}
              >
                {statusMessage.text}
              </p>
            )}
          </div>
        </form>
      </div>
      <PasswordSettings className="mt-12 max-w-[400px]" />
    </main>
  );
}

function AccountRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-3 border-b">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right">{children}</dd>
    </div>
  );
}
