"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Mail,
  Pencil,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  ApiError,
  checkPortalAccessReply,
  createPortalAccess,
  deletePortalAccess,
  fetchGoogleOAuthStatus,
  fetchPortalAccessList,
  sendPortalAccessEmail,
  updatePortalAccess,
} from "@/lib/api";
import {
  PORTAL_REQUEST_STATUSES,
  PORTAL_SOURCES,
  RECEIVED_VIA_OPTIONS,
  SUBMITTED_DOCUMENT_OPTIONS,
  UAE_EMIRATES,
  type BuyerPortalAccessRecord,
  type GoogleOAuthStatus,
  type PortalAccessMode,
  type PortalEmirate,
  type PortalRequestStatus,
  type PortalSourceType,
} from "@/types/api";

interface PortalAccessPanelProps {
  onOpenTendersForPortal?: (portalId: number) => void;
  onOpenSettings?: () => void;
  onAuthExpired: () => void;
}

function isUaeCountry(val: string): boolean {
  const cleaned = val.trim().toUpperCase();
  return (
    cleaned === "UAE" ||
    cleaned === "AE" ||
    cleaned === "UNITED ARAB EMIRATES"
  );
}

function statusBadgeTone(status: PortalRequestStatus): string {
  switch (status) {
    case "APPROVED":
      return "border-forest/30 bg-forest-soft text-forest";
    case "REJECTED":
      return "border-burgundy/30 bg-burgundy-soft text-burgundy";
    case "DOCS_VERIFICATION":
      return "border-gold/40 bg-gold-soft text-gold-dark";
    default:
      return "border-line bg-parchment text-ink-soft";
  }
}

export function PortalAccessPanel({
  onOpenTendersForPortal,
  onOpenSettings,
  onAuthExpired,
}: PortalAccessPanelProps) {
  // Lightweight Google Gmail OAuth status check (management lives in Settings)
  const [oauth, setOauth] = useState<GoogleOAuthStatus | null>(null);
  const [oauthLoading, setOauthLoading] = useState(true);

  // List & filters
  const [records, setRecords] = useState<BuyerPortalAccessRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [recordsRefreshKey, setRecordsRefreshKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterSource, setFilterSource] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  // Feedback banners
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Action loading states per row
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Create form toggle & fields (Request Access vs Direct Access)
  const [showCreate, setShowCreate] = useState(false);
  const [accessMode, setAccessMode] =
    useState<PortalAccessMode>("EMAIL_REQUEST");
  const [country, setCountry] = useState("UAE");
  const [emirate, setEmirate] = useState<PortalEmirate>("DUBAI");
  const [stateName, setStateName] = useState("");
  const [buyerCompany, setBuyerCompany] = useState("");
  const [sourcePortal, setSourcePortal] =
    useState<PortalSourceType>("SAP_ARIBA");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [selectedDocList, setSelectedDocList] = useState<string[]>([
    "Trade License",
    "TRN Certificate",
    "ISO 9001",
    "Company Profile",
  ]);
  const [requestStatus, setRequestStatus] =
    useState<PortalRequestStatus>("REQUEST_SENT");
  const [receivedVia, setReceivedVia] = useState("Email");
  const [directPortalUrl, setDirectPortalUrl] = useState("");
  const [directPortalUsername, setDirectPortalUsername] = useState("");
  const [directCredentialsNotes, setDirectCredentialsNotes] = useState("");
  const [creating, setCreating] = useState(false);

  // Inline Edit Modal for credentials & status
  const [editingRecord, setEditingRecord] =
    useState<BuyerPortalAccessRecord | null>(null);
  const [editStatus, setEditStatus] =
    useState<PortalRequestStatus>("REQUEST_SENT");
  const [editPortalUrl, setEditPortalUrl] = useState("");
  const [editPortalUser, setEditPortalUser] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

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
  }, [onAuthExpired]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let cancelled = false;
    async function loadList() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchPortalAccessList({
          sourcePortal: filterSource,
          requestStatus: filterStatus,
          search: searchTerm,
          page: 1,
          pageSize: 50,
        });
        if (!cancelled) {
          setRecords(res.results);
          setTotalCount(res.count);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          onAuthExpired();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load buyer portal access records."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadList();
    return () => {
      cancelled = true;
    };
  }, [
    filterSource,
    filterStatus,
    searchTerm,
    recordsRefreshKey,
    onAuthExpired,
  ]);

  function toggleSubmittedDoc(docName: string) {
    setSelectedDocList((prev) =>
      prev.includes(docName)
        ? prev.filter((item) => item !== docName)
        : [...prev, docName]
    );
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNotice(null);
    try {
      const uae = isUaeCountry(country);
      const isDirect = accessMode === "DIRECT_ACCESS";
      const created = await createPortalAccess({
        mode: accessMode,
        country: uae ? "UAE" : country.trim(),
        emirate: uae ? emirate : "",
        state: uae ? emirate : stateName.trim(),
        buyer_company: buyerCompany.trim(),
        source_portal: sourcePortal,
        buyer_email: buyerEmail.trim(),
        submitted_documents: isDirect ? "" : selectedDocList,
        request_status: isDirect ? "APPROVED" : requestStatus,
        received_via: isDirect ? receivedVia : "",
        portal_url: isDirect ? directPortalUrl.trim() : "",
        portal_username: isDirect ? directPortalUsername.trim() : "",
        portal_credentials_notes: isDirect ? directCredentialsNotes.trim() : "",
        send_email: !isDirect,
      });

      if (isDirect) {
        setNotice(
          `Direct portal access #${created.id} saved as Approved (Access Active).`
        );
      } else if (created.email_error) {
        setError(
          `Portal record created (#${created.id}), but email was not sent: ${created.email_error}`
        );
      } else if (created.email_sent) {
        setNotice(
          `Portal request #${created.id} created and email sent to ${created.buyer_email}.`
        );
      } else {
        setNotice(`Portal request #${created.id} created.`);
      }

      setBuyerCompany("");
      setBuyerEmail("");
      setDirectPortalUrl("");
      setDirectPortalUsername("");
      setDirectCredentialsNotes("");
      setShowCreate(false);
      setRecordsRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create portal access request."
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleSendEmail(record: BuyerPortalAccessRecord) {
    setBusyAction(`send-${record.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await sendPortalAccessEmail(record.id);
      setNotice(res.message);
      setRecords((prev) =>
        prev.map((r) => (r.id === record.id ? res.portal : r))
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to send Gmail message."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCheckReply(record: BuyerPortalAccessRecord) {
    setBusyAction(`reply-${record.id}`);
    setError(null);
    setNotice(null);
    try {
      const res = await checkPortalAccessReply(record.id);
      setRecords((prev) =>
        prev.map((r) => (r.id === record.id ? res.portal : r))
      );
      setNotice(
        res.reply_found
          ? `New reply received from ${res.portal.reply_from || record.buyer_email}!`
          : `Checked Gmail — no new replies from ${record.buyer_email} yet.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to check Gmail replies."
      );
    } finally {
      setBusyAction(null);
    }
  }

  function openEditModal(record: BuyerPortalAccessRecord) {
    setEditingRecord(record);
    setEditStatus(record.request_status);
    setEditPortalUrl(record.portal_url || "");
    setEditPortalUser(record.portal_username || "");
    setEditNotes(record.portal_credentials_notes || "");
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingEdit(true);
    setError(null);
    try {
      const updated = await updatePortalAccess(editingRecord.id, {
        country: editingRecord.country,
        state: editingRecord.state || editingRecord.emirate,
        emirate: editingRecord.emirate,
        request_status: editStatus,
        portal_url: editPortalUrl.trim(),
        portal_username: editPortalUser.trim(),
        portal_credentials_notes: editNotes.trim(),
      });
      setRecords((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r))
      );
      setEditingRecord(null);
      setNotice(`Updated portal access #${updated.id}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update record.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(id: number) {
    setBusyAction(`del-${id}`);
    setError(null);
    try {
      await deletePortalAccess(id);
      setRecords((prev) => prev.filter((r) => r.id !== id));
      setTotalCount((c) => Math.max(0, c - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete record.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">E-Procurement</p>
          <h1 className="page-title mt-1.5 sm:mt-2">Buyer Portal Access</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft">
            Register with government &amp; utility buyer portals (SAP Ariba,
            Oracle, Tejari), dispatch onboarding requests, and track live buyer
            replies.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          {showCreate ? "Close Form" : "New Portal Request"}
        </button>
      </div>

      {/* Compact Gmail Notice ONLY when Gmail is not connected */}
      {!oauthLoading && (!oauth?.connected || !oauth.has_send_scope) && (
        <div className="flex flex-col gap-3 rounded-sm border border-gold/40 bg-gold-soft/60 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-ink-soft">
            <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-dark" />
            <span>
              <strong className="text-gold-dark">
                Google Gmail is not connected.
              </strong>{" "}
              Connect your Gmail account in Settings to dispatch registration
              emails and check live replies.
            </span>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="btn-outline shrink-0 !py-1.5"
            >
              <Settings className="h-3.5 w-3.5" />
              Connect in Settings
            </button>
          )}
        </div>
      )}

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

      {/* Create Portal Access Form (2-Mode: Request Access vs Direct Access) */}
      {showCreate && (
        <form
          onSubmit={handleCreateSubmit}
          className="card border-gold/40 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="section-title">
                {accessMode === "DIRECT_ACCESS"
                  ? "Direct Buyer Portal Access"
                  : "Request Buyer Portal Access"}
              </h2>
              <p className="mt-1 text-xs text-ink-soft">
                {accessMode === "DIRECT_ACCESS"
                  ? "Add portal credentials received via email, phone, or external source."
                  : "Send seller interest & documents to the buyer authority."}
              </p>
            </div>

            {/* Mode Switcher (Mail = Request Access, Key = Direct Access) */}
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <div className="inline-flex rounded-sm border border-line bg-parchment/60 p-0.5">
                <button
                  type="button"
                  onClick={() => setAccessMode("EMAIL_REQUEST")}
                  title="Request Buyer Portal Access (Email)"
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition ${
                    accessMode === "EMAIL_REQUEST"
                      ? "bg-navy text-ivory"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Request
                </button>
                <button
                  type="button"
                  onClick={() => setAccessMode("DIRECT_ACCESS")}
                  title="Direct Buyer Portal Access (Credentials)"
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition ${
                    accessMode === "DIRECT_ACCESS"
                      ? "bg-navy text-ivory"
                      : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Direct Access
                </button>
              </div>
              <button
                type="button"
                aria-label="Close form"
                onClick={() => setShowCreate(false)}
                className="cursor-pointer p-1.5 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label">Country *</label>
              <input
                type="text"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="UAE"
                className="input"
              />
            </div>

            {isUaeCountry(country) ? (
              <div>
                <label className="field-label">Emirate *</label>
                <select
                  value={emirate}
                  onChange={(e) => setEmirate(e.target.value as PortalEmirate)}
                  className="input"
                >
                  {UAE_EMIRATES.map((em) => (
                    <option key={em.value} value={em.value}>
                      {em.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="field-label">State / Region *</label>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  placeholder="Enter state or province"
                  className="input"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="field-label">Source Portal *</label>
              <select
                value={sourcePortal}
                onChange={(e) =>
                  setSourcePortal(e.target.value as PortalSourceType)
                }
                className="input"
              >
                {PORTAL_SOURCES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="field-label">Buyer Authority *</label>
              <input
                type="text"
                required
                value={buyerCompany}
                onChange={(e) => setBuyerCompany(e.target.value)}
                placeholder="Buyer authority name (e.g. DEWA, ADDC / TAQA, ADNOC)"
                className="input"
              />
            </div>

            {accessMode === "EMAIL_REQUEST" ? (
              <>
                <div className="sm:col-span-2">
                  <label className="field-label">
                    Buyer Procurement Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="procurement@buyer.ae"
                    className="input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="field-label">Submitted Documents</label>
                  <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-line bg-parchment/30 p-3.5 sm:grid-cols-2">
                    {SUBMITTED_DOCUMENT_OPTIONS.map((doc) => (
                      <label
                        key={doc}
                        className="flex cursor-pointer items-center gap-2.5 text-xs sm:text-sm text-ink-soft"
                      >
                        <input
                          type="checkbox"
                          checked={selectedDocList.includes(doc)}
                          onChange={() => toggleSubmittedDoc(doc)}
                          className="h-4 w-4 accent-navy"
                        />
                        {doc}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="field-label">Request Status</label>
                  <select
                    value={requestStatus}
                    onChange={(e) =>
                      setRequestStatus(e.target.value as PortalRequestStatus)
                    }
                    className="input"
                  >
                    {PORTAL_REQUEST_STATUSES.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="field-label">Buyer Contact Email *</label>
                  <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="contact@dewa.gov.ae"
                    className="input"
                  />
                </div>

                <div>
                  <label className="field-label">Received Via</label>
                  <select
                    value={receivedVia}
                    onChange={(e) => setReceivedVia(e.target.value)}
                    className="input"
                  >
                    {RECEIVED_VIA_OPTIONS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="field-label">Portal Access URL *</label>
                  <input
                    type="url"
                    required
                    value={directPortalUrl}
                    onChange={(e) => setDirectPortalUrl(e.target.value)}
                    placeholder="https://ariba.buyer-portal.ae"
                    className="input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="field-label">
                    Vendor Username / Account ID
                  </label>
                  <input
                    type="text"
                    value={directPortalUsername}
                    onChange={(e) => setDirectPortalUsername(e.target.value)}
                    placeholder="e.g. VORTEXEN_UAE_001"
                    className="input font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="field-label">
                    Credentials &amp; External Notes
                  </label>
                  <textarea
                    rows={3}
                    value={directCredentialsNotes}
                    onChange={(e) => setDirectCredentialsNotes(e.target.value)}
                    placeholder="Credentials or source notes"
                    className="input resize-none"
                  />
                </div>
              </>
            )}
          </div>

          {accessMode === "DIRECT_ACCESS" ? (
            <div className="flex items-center gap-2 rounded-sm border border-forest/30 bg-forest-soft px-4 py-2.5 text-xs text-forest">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                Saved directly as{" "}
                <strong>Approved (Access Active)</strong> — no request email
                will be sent.
              </span>
            </div>
          ) : (
            !oauthLoading &&
            (!oauth?.connected || !oauth.has_send_scope) && (
              <div className="flex flex-col gap-2.5 rounded-sm border border-gold/40 bg-gold-soft/70 px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <span className="inline-flex items-center gap-2 text-gold-dark">
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  Connect Google Gmail first to send this email automatically.
                </span>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="btn-primary !py-1.5 shrink-0"
                  >
                    Open Settings
                  </button>
                )}
              </div>
            )
          )}

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="btn-outline"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="btn-primary"
            >
              {accessMode === "DIRECT_ACCESS" ? (
                <>
                  <KeyRound className="h-3.5 w-3.5" />
                  {creating ? "Saving…" : "Save Direct Access"}
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  {creating ? "Sending…" : "Send Access Request"}
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Edit Credentials / Status Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
          <form
            onSubmit={handleSaveEdit}
            className="card w-full max-w-lg p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow !text-gold-dark">Update Portal Record</p>
                <h3 className="section-title mt-1">
                  {editingRecord.buyer_company} ({editingRecord.location_display}
                  )
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="cursor-pointer p-1 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="field-label">Request Status</label>
              <select
                value={editStatus}
                onChange={(e) =>
                  setEditStatus(e.target.value as PortalRequestStatus)
                }
                className="input"
              >
                {PORTAL_REQUEST_STATUSES.map((st) => (
                  <option key={st.value} value={st.value}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">Portal Login URL</label>
              <input
                type="url"
                value={editPortalUrl}
                onChange={(e) => setEditPortalUrl(e.target.value)}
                placeholder="https://supplier.ariba.com/..."
                className="input"
              />
            </div>

            <div>
              <label className="field-label">Portal Username / Vendor ID</label>
              <input
                type="text"
                value={editPortalUser}
                onChange={(e) => setEditPortalUser(e.target.value)}
                placeholder="VTX-UAE-1042"
                className="input font-mono"
              />
            </div>

            <div>
              <label className="field-label">Onboarding Notes</label>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="input resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="btn-outline"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingEdit} className="btn-primary">
                {savingEdit ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 border-y border-line py-4 sm:grid-cols-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search buyer, email, location…"
            className="input !pl-9"
          />
        </div>

        <select
          value={filterSource}
          onChange={(e) => setFilterSource(e.target.value)}
          className="input"
        >
          <option value="">All e-procurement portals</option>
          {PORTAL_SOURCES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="input"
        >
          <option value="">All request statuses</option>
          {PORTAL_REQUEST_STATUSES.map((st) => (
            <option key={st.value} value={st.value}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      {/* Portal Access Records */}
      {loading ? (
        <div className="card p-14 text-center">
          <div className="mx-auto mb-4 h-7 w-7 animate-spin rounded-full border border-gold border-t-transparent" />
          <p className="text-sm text-muted">Loading portal access records…</p>
        </div>
      ) : records.length === 0 ? (
        <div className="card px-6 py-16 text-center">
          <span className="gold-rule mx-auto block" />
          <h3 className="section-title mt-6">No portal access requests yet</h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
            Click &ldquo;New Portal Request&rdquo; above to register with a
            government or utility buyer portal and dispatch an onboarding email
            via Gmail.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-muted">
            Showing {records.length} of {totalCount} portal request
            {totalCount === 1 ? "" : "s"}
          </p>

          {records.map((rec) => {
            const sending = busyAction === `send-${rec.id}`;
            const checking = busyAction === `reply-${rec.id}`;
            const deleting = busyAction === `del-${rec.id}`;

            return (
              <div key={rec.id} className="card p-5 sm:p-6 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted">
                        #{rec.id}
                      </span>
                      <span className="tag">{rec.source_portal_display}</span>
                      <span
                        className={`inline-flex items-center rounded-sm border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] ${statusBadgeTone(
                          rec.request_status
                        )}`}
                      >
                        {rec.request_status_display}
                      </span>
                      {typeof rec.tenders_count === "number" && (
                        <span className="tag">
                          {rec.tenders_count} Tender
                          {rec.tenders_count === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 font-serif text-xl text-ink">
                      {rec.buyer_company}
                    </h3>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      {rec.location_display} ·{" "}
                      <span className="font-mono">{rec.buyer_email}</span>
                    </p>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleSendEmail(rec)}
                      className="btn-primary flex-1 sm:flex-initial"
                    >
                      <Send className="h-3 w-3" />
                      {sending
                        ? "Sending…"
                        : rec.email_sent_at
                          ? "Resend Email"
                          : "Send Email"}
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleCheckReply(rec)}
                      className="btn-outline flex-1 sm:flex-initial"
                    >
                      <Mail className="h-3 w-3" />
                      {checking ? "Checking…" : "Check Reply"}
                    </button>

                    {onOpenTendersForPortal && (
                      <button
                        type="button"
                        onClick={() => onOpenTendersForPortal(rec.id)}
                        className="btn-gold flex-1 sm:flex-initial"
                      >
                        Tenders ({rec.tenders_count ?? 0})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditModal(rec)}
                      className="btn-outline !px-3"
                      title="Update status & portal credentials"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => handleDelete(rec.id)}
                      className="btn-outline !px-3 hover:!border-burgundy hover:!text-burgundy"
                      title="Delete record"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 gap-3 border-t border-line pt-3.5 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-muted">Submitted Documents:</span>
                    <p className="mt-0.5 text-ink-soft">
                      {rec.submitted_documents || "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">Gmail Dispatch:</span>
                    <p className="mt-0.5 text-ink-soft">
                      {rec.email_sent_at
                        ? `Sent from ${rec.email_sent_from} (${new Date(
                            rec.email_sent_at
                          ).toLocaleString()})`
                        : "Not sent yet"}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">Portal Credentials:</span>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-ink-soft">
                      {rec.portal_username ? (
                        <span className="font-mono">{rec.portal_username}</span>
                      ) : (
                        <span>No username saved</span>
                      )}
                      {rec.portal_url && (
                        <a
                          href={rec.portal_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-gold-dark hover:underline"
                        >
                          Open Portal
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Buyer Reply Box */}
                {rec.reply_received && (
                  <div className="rounded-sm border-l-2 border-forest bg-forest-soft/70 p-4 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold uppercase tracking-[0.1em] text-forest">
                        Buyer Reply Received · {rec.reply_from}
                      </span>
                      {rec.reply_received_at && (
                        <span className="text-muted">
                          {new Date(rec.reply_received_at).toLocaleString()}
                        </span>
                      )}
                    </div>
                    {rec.reply_subject && (
                      <p className="font-medium text-ink">
                        Subject: {rec.reply_subject}
                      </p>
                    )}
                    <p className="whitespace-pre-line text-ink-soft leading-relaxed">
                      {rec.reply_body || rec.reply_snippet}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

