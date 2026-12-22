"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Link2,
  Link2Off,
  Mail,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  ApiError,
  disconnectGoogleOAuth,
  fetchGoogleOAuthStatus,
} from "@/lib/api";
import { USD_TO_AED_RATE } from "@/lib/currency";
import type { GoogleOAuthStatus } from "@/types/api";

interface SettingsPanelProps {
  username: string;
  onGoToPortals: () => void;
  onAuthExpired: () => void;
}

export function SettingsPanel({
  username,
  onGoToPortals,
  onAuthExpired,
}: SettingsPanelProps) {
  const [oauth, setOauth] = useState<GoogleOAuthStatus | null>(null);
  const [oauthLoading, setOauthLoading] = useState(true);
  const [oauthRefreshKey, setOauthRefreshKey] = useState(0);
  const [disconnecting, setDisconnecting] = useState(false);
  const [initialOAuthFeedback] = useState<{
    notice: string | null;
    error: string | null;
  }>(() => {
    if (typeof window === "undefined") {
      return { notice: null, error: null };
    }
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("google_oauth");
    if (!outcome) return { notice: null, error: null };
    if (outcome === "connected") {
      return {
        notice: "Google Gmail connected successfully.",
        error: null,
      };
    }
    if (outcome === "cancelled") {
      return {
        notice: null,
        error:
          "Google authorization was cancelled. Click Connect Google Gmail to try again.",
      };
    }
    if (outcome === "missing_scope") {
      return {
        notice: null,
        error:
          'Gmail Send permission was not granted. Click Connect Google Gmail and tick "Select all" on Google\'s permission screen.',
      };
    }
    const oauthErr = params.get("oauth_error");
    return {
      notice: null,
      error: oauthErr
        ? `Google authorization failed (${oauthErr}). Please try connecting again.`
        : "Google authorization failed. Please try connecting again.",
    };
  });

  const [error, setError] = useState<string | null>(initialOAuthFeedback.error);
  const [notice, setNotice] = useState<string | null>(
    initialOAuthFeedback.notice
  );

  // Refresh OAuth status when returning to this tab/window
  useEffect(() => {
    function handleWindowFocus() {
      setOauthRefreshKey((k) => k + 1);
    }
    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadOAuth() {
      setOauthLoading(true);
      try {
        const status = await fetchGoogleOAuthStatus();
        if (!cancelled) setOauth(status);
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          onAuthExpired();
        }
      } finally {
        if (!cancelled) setOauthLoading(false);
      }
    }
    loadOAuth();
    return () => {
      cancelled = true;
    };
  }, [oauthRefreshKey, onAuthExpired]);

  const connectHref = (() => {
    const baseConnect =
      oauth?.connect_url || "http://127.0.0.1:8000/api/auth/google/connect/";
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000";
    const returnTo = `${origin}/?tab=settings`;
    const sep = baseConnect.includes("?") ? "&" : "?";
    return `${baseConnect}${sep}next=${encodeURIComponent(returnTo)}`;
  })();

  async function handleDisconnectGoogle() {
    setDisconnecting(true);
    setError(null);
    setNotice(null);
    try {
      await disconnectGoogleOAuth();
      setOauthRefreshKey((k) => k + 1);
      setNotice("Disconnected Google Gmail session.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to disconnect Google."
      );
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div>
        <p className="eyebrow">Account & Integrations</p>
        <h1 className="page-title mt-1.5 sm:mt-2">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-soft">
          Manage your profile, connected Google Gmail sender account for buyer
          portal onboarding, and workspace defaults.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-sm border border-burgundy/30 bg-burgundy-soft p-4 text-sm text-burgundy">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-sm border border-forest/30 bg-forest-soft p-4 text-sm text-forest">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Account Profile Summary */}
      <div className="card p-5 sm:p-6">
        <p className="eyebrow">Workspace Profile</p>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-navy font-serif text-lg uppercase text-gold">
              {username.charAt(0)}
            </span>
            <div>
              <h2 className="font-serif text-lg text-ink">{username}</h2>
              <p className="text-xs text-ink-soft">
                Authenticated Workspace Administrator · Procurement Suite
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="tag">Base Rate: 1 USD = {USD_TO_AED_RATE} AED</span>
          </div>
        </div>
      </div>

      {/* Google Gmail OAuth 2.0 Integration */}
      <div className="card overflow-hidden">
        <div className="border-b border-line bg-parchment/55 px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 text-gold-dark" />
              <span className="eyebrow !text-gold-dark">
                Google Gmail Integration (OAuth 2.0)
              </span>
            </div>

            {oauthLoading ? (
              <span className="tag">Checking…</span>
            ) : oauth?.connected && oauth.has_send_scope ? (
              <span className="inline-flex items-center gap-1 rounded-sm border border-forest/30 bg-forest-soft px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-forest">
                <CheckCircle2 className="h-3 w-3" />
                Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-sm border border-burgundy/30 bg-burgundy-soft px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-burgundy">
                Not Connected
              </span>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              {oauth?.connected ? (
                <>
                  <p className="text-sm text-ink">
                    Active sender:{" "}
                    <span className="font-mono font-medium">
                      {oauth.google_email}
                    </span>
                  </p>
                  <p className="text-xs text-ink-soft">
                    Gmail Send:{" "}
                    <strong
                      className={
                        oauth.has_send_scope ? "text-forest" : "text-burgundy"
                      }
                    >
                      {oauth.has_send_scope ? "Granted" : "Missing"}
                    </strong>{" "}
                    · Gmail Read (Reply Tracking):{" "}
                    <strong
                      className={
                        oauth.has_read_scope ? "text-forest" : "text-muted"
                      }
                    >
                      {oauth.has_read_scope ? "Granted" : "Missing"}
                    </strong>
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-ink">
                    Connect your Google Gmail account
                  </p>
                  <p className="max-w-xl text-xs sm:text-sm text-ink-soft leading-relaxed">
                    {oauth?.configured === false
                      ? "GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET are not configured on the backend."
                      : 'Used to send vendor registration interest emails to buyer portals (SAP Ariba, Oracle, Tejari) and check live buyer replies. Tick "Select all" (Gmail Send & Read) on Google\'s permission screen.'}
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOauthRefreshKey((k) => k + 1)}
                className="btn-outline !px-3"
                title="Refresh Google status"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>

              {oauth?.connected ? (
                <>
                  {!oauth.has_send_scope && (
                    <a
                      href={connectHref}
                      className="btn-gold flex-1 sm:flex-initial"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Grant Gmail Scope
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={disconnecting}
                    onClick={handleDisconnectGoogle}
                    className="btn-outline flex-1 sm:flex-initial"
                  >
                    <Link2Off className="h-3.5 w-3.5" />
                    {disconnecting ? "Disconnecting…" : "Disconnect"}
                  </button>
                </>
              ) : oauth?.configured === false ? (
                <button
                  type="button"
                  disabled
                  className="btn-gold flex-1 sm:flex-initial"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Connect Google Gmail
                </button>
              ) : (
                <a
                  href={connectHref}
                  className="btn-gold flex-1 sm:flex-initial"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Connect Google Gmail
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-forest" />
              OAuth tokens are stored in ephemeral server cache (never saved in
              the database).
            </span>
            <button
              type="button"
              onClick={onGoToPortals}
              className="inline-flex cursor-pointer items-center gap-1.5 font-semibold uppercase tracking-[0.12em] text-gold-dark hover:text-ink"
            >
              Open Buyer Portals
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

