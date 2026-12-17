"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Crown, Hand, Mic, ShieldBan, Video, MonitorUp, UserX, Upload, FileText, Trash2, Presentation, Eye, X, Download, Image as ImageIcon, Film, Music, MoreVertical, Copy, Pencil, PenTool } from "lucide-react";
import { api, API_URL } from "@/lib/api";
import { initials } from "./tiles";
import { Tip } from "./tip";

const QUALITY = { excellent: [3, "text-emerald-400", "عالی"], good: [2, "text-emerald-300", "خوب"], poor: [1, "text-amber-400", "ضعیف"], lost: [0, "text-rose-400", "قطع‌شدگی"] };

// Three-bar signal indicator fed by LiveKit's per-participant connectionQuality.
export function Quality({ value }) {
  const [level, tone, label] = QUALITY[value] || [-1, "text-[var(--ink-3)]", "نامشخص"];
  return (
    <span title={`کیفیت اتصال: ${label}`} className={`flex items-end gap-px ${tone}`} aria-label={label}>
      {[1, 2, 3].map((i) => <span key={i} className={`w-[3px] rounded-sm bg-current ${i <= level ? "opacity-100" : "opacity-25"}`} style={{ height: 4 + i * 3 }} />)}
    </span>
  );
}

function Tag({ children, tone = "slate" }) {
  const tones = { slate: "bg-[var(--s2)] text-[var(--ink-2)]", amber: "bg-amber-400/20 text-amber-200", sky: "bg-[var(--accent-soft)] text-[var(--accent-ink)]", emerald: "bg-emerald-400/20 text-emerald-200" };
  return <span className={`rounded px-1.5 py-px text-[11px] leading-4 ${tones[tone]}`}>{children}</span>;
}

function SpeakingBars() {
  return (
    <span className="inline-flex h-3 items-end gap-[2px] px-0.5" title="در حال صحبت" aria-label="در حال صحبت">
      <span className="speak-bar h-full w-[2px] rounded-full bg-emerald-400" style={{ animationDelay: "0ms" }} />
      <span className="speak-bar h-full w-[2px] rounded-full bg-emerald-300" style={{ animationDelay: "180ms" }} />
      <span className="speak-bar h-full w-[2px] rounded-full bg-emerald-400" style={{ animationDelay: "360ms" }} />
    </span>
  );
}

const mini = "grid size-6 place-items-center rounded-md bg-[var(--s2)] text-[var(--ink-2)] transition hover:bg-[var(--s3)] disabled:opacity-40";

// Compact participant row; host controls & 3-dot info menu (IP, guest phone, rename) only appear for staff.
export function ParticipantRow({ channel, data, isStaff, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [kickMenuOpen, setKickMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(data.name || "");
  const [copiedIp, setCopiedIp] = useState(false);

  const act = async (payload) => {
    setBusy(true);
    try { await api.meetingParticipantAction(channel, data.identity, payload); onChanged?.(); } catch { /* next refresh shows state */ } finally { setBusy(false); }
  };

  const saveRename = async (e) => {
    e.preventDefault();
    if (nameDraft.trim().length < 2) return;
    setBusy(true);
    try {
      await api.meetingRenameParticipant(channel, data.identity, nameDraft.trim());
      setRenaming(false);
      setMenuOpen(false);
      onChanged?.();
    } catch { /* ignore */ } finally { setBusy(false); }
  };

  const copyIp = () => {
    if (!data.ip) return;
    navigator.clipboard?.writeText(data.ip).then(() => { setCopiedIp(true); setTimeout(() => setCopiedIp(false), 1500); }).catch(() => {});
  };

  const controls = isStaff && !data.isStaff && !data.isLocal;
  return (
    <div className={`relative rounded-lg border px-2 py-1.5 transition-colors ${data.isSpeaking ? "border-emerald-400/50 bg-emerald-500/[0.08]" : data.handRaised ? "border-amber-300/40 bg-amber-400/10" : "border-[var(--line)] bg-[var(--s1)]"}`}>
      <div className="flex items-center gap-2">
        <span className={`grid size-6 shrink-0 place-items-center rounded-full bg-[var(--s3)] text-[11px] font-semibold text-white transition ${data.isSpeaking ? "ring-2 ring-emerald-400/85" : ""}`}>{initials(data.name)}</span>
        <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs font-medium text-[var(--ink)]">
          <span className="truncate">{data.name || data.identity}</span>
          {data.isSpeaking && <SpeakingBars />}
        </p>
        <span className="flex shrink-0 items-center gap-1">
          {data.isStaff && <Tag tone="sky">مدیر</Tag>}
          {!data.isStaff && data.isGuest && isStaff && <Tag tone="slate">مهمان</Tag>}
          {data.handRaised && (
            isStaff ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act({ action: "lower-hand" })}
                title="کلیک برای پایین آوردن دست"
                aria-label="پایین آوردن دست"
                className="group flex items-center gap-1 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 transition hover:bg-rose-500/25 hover:text-rose-100 disabled:opacity-40"
              >
                <Hand className="size-3 text-amber-300 group-hover:text-rose-200" />
                {data.handRank ? `#${data.handRank}` : ""}
                <X className="size-2.5 opacity-75 group-hover:opacity-100" />
              </button>
            ) : (
              <span className="flex items-center gap-0.5 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200" title="نوبت در صف بالا بردن دست">
                <Hand className="size-3 text-amber-300" />
                {data.handRank ? `#${data.handRank}` : ""}
              </span>
            )
          )}
          {data.presenter && (
            isStaff && !data.isStaff ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => act({ action: "presenter", value: false })}
                title="کلیک برای لغو نقش ارائه‌دهنده"
                aria-label="لغو نقش ارائه‌دهنده"
                className="group flex items-center gap-1 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 transition hover:bg-rose-500/25 hover:text-rose-100 disabled:opacity-40"
              >
                <Crown className="size-3 text-amber-300 group-hover:text-rose-200" />
                <span>ارائه‌دهنده</span>
                <X className="size-2.5 opacity-75 group-hover:opacity-100" />
              </button>
            ) : (
              <span className="flex items-center gap-0.5 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200" title="ارائه‌دهنده">
                <Crown className="size-3 text-amber-300" />
              </span>
            )
          )}
          {data.boardWriter && !data.presenter && <PenTool className="size-3 text-sky-300" title="اجازهٔ نوشتن روی تخته" />}
          {data.canPublish && !data.isStaff && !data.presenter && <Mic className="size-3 text-emerald-300" />}
          {isStaff && <Quality value={data.quality} />}
          {isStaff && !data.isLocal && (
            <button type="button" onClick={() => setMenuOpen((o) => !o)} aria-label="اطلاعات و تنظیمات فرد" title="مشخصات و آی‌پی" className="grid size-6 place-items-center rounded-md text-[var(--ink-2)] hover:bg-[var(--s2)] hover:text-white">
              <MoreVertical className="size-3.5" />
            </button>
          )}
        </span>
      </div>

      {menuOpen && isStaff && (
        <div className="mt-1.5 space-y-1.5 rounded-xl border border-[var(--line-strong)] bg-[var(--ground)] p-2 text-[11px] text-[var(--ink)]">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-1">
            <span className="font-semibold text-[var(--ink-2)]">مشخصات اتصال</span>
            <button type="button" onClick={() => setMenuOpen(false)} className="text-[var(--ink-3)] hover:text-white"><X className="size-3.5" /></button>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-[var(--ink-2)]">
            <div className="flex items-center justify-between gap-1 rounded-md bg-[var(--s1)] px-1.5 py-1">
              <span className="text-[var(--ink-3)]">نوع:</span>
              <span className="font-medium text-white">{data.isStaff ? "مدیر" : data.isGuest ? "مهمان" : "عضو"}</span>
            </div>
            <div className="flex items-center justify-between gap-1 rounded-md bg-[var(--s1)] px-1.5 py-1">
              <span className="text-[var(--ink-3)]">آی‌پی:</span>
              <span className="flex items-center gap-1 font-mono text-[10px] text-white" dir="ltr">
                {data.ip || "—"}
                {data.ip && <button type="button" onClick={copyIp} className="text-[var(--accent-ink)]" title="کپی آی‌پی">{copiedIp ? "✓" : <Copy className="size-2.5" />}</button>}
              </span>
            </div>
            {data.phone && (
              <div className="flex items-center justify-between gap-1 rounded-md bg-[var(--s1)] px-1.5 py-1">
                <span className="text-[var(--ink-3)]">موبایل:</span>
                <span className="font-mono text-[10px] text-white" dir="ltr">{data.phone}</span>
              </div>
            )}
            {data.username && (
              <div className="flex items-center justify-between gap-1 rounded-md bg-[var(--s1)] px-1.5 py-1">
                <span className="text-[var(--ink-3)]">شناسه:</span>
                <span className="truncate font-mono text-[10px] text-white" dir="ltr">{data.username}</span>
              </div>
            )}
            {data.joinedAt > 0 && (
              <div className="flex items-center justify-between gap-1 rounded-md bg-[var(--s1)] px-1.5 py-1">
                <span className="text-[var(--ink-3)]">ورود:</span>
                <span className="text-[10px] text-white">{new Date(data.joinedAt).toLocaleTimeString("fa-IR")}</span>
              </div>
            )}
          </div>
          {!data.isStaff && (
            <div className="border-t border-[var(--line)] pt-1.5">
              {renaming ? (
                <form onSubmit={saveRename} className="flex gap-1">
                  <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={40} placeholder="نام جدید" className="h-7 min-w-0 flex-1 rounded-lg bg-[var(--s2)] px-2 text-xs text-white outline-none" />
                  <button disabled={busy || nameDraft.trim().length < 2} className="rounded-lg bg-[var(--accent)] px-2.5 text-xs font-medium text-white">ذخیره</button>
                </form>
              ) : (
                <button type="button" onClick={() => { setNameDraft(data.name || ""); setRenaming(true); }} className="flex w-full items-center justify-center gap-1 rounded-lg bg-[var(--s2)] py-1.5 text-[11px] text-white transition hover:bg-[var(--s3)]">
                  <Pencil className="size-3" />تغییر نام نمایشی
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {controls && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {[["microphone", Mic, "میکروفون"], ["camera", Video, "دوربین"]].map(([src, Icon, label]) => {
            const on = (data.sources || []).includes(src);
            return <button key={src} disabled={busy} title={on ? `لغو دسترسی ${label}` : `اجازهٔ ${label}`} aria-label={label} onClick={() => act({ action: on ? "revoke-source" : "grant", source: src })} className={`grid size-6 place-items-center rounded-md transition disabled:opacity-40 ${on ? "bg-emerald-500/80 text-white" : "bg-[var(--s2)] text-[var(--ink-2)] hover:bg-[var(--s3)]"}`}><Icon className="size-3.5" /></button>;
          })}
          <button
            type="button"
            disabled={busy}
            title={data.presenter ? "لغو نقش ارائه‌دهنده" : "ارتقا به ارائه‌دهنده (دسترسی کامل تخته، فایل و اشتراک صفحه)"}
            aria-label="ارائه‌دهنده"
            onClick={() => act({ action: "presenter", value: !data.presenter })}
            className={`flex h-6 items-center gap-1 rounded-md px-2 text-[10px] font-medium transition disabled:opacity-40 ${
              data.presenter
                ? "bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/25 ring-1 ring-amber-300"
                : "bg-amber-400/15 text-amber-200 ring-1 ring-amber-400/30 hover:bg-amber-400/25"
            }`}
          >
            <Crown className="size-3" />
            <span>ارائه‌دهنده</span>
          </button>
          <div className="relative ms-auto">
            <button
              type="button"
              disabled={busy}
              title="اخراج یا مسدودسازی کاربر"
              aria-label="اخراج یا مسدودسازی کاربر"
              onClick={() => setKickMenuOpen((o) => !o)}
              className={`grid size-6 place-items-center rounded-md transition disabled:opacity-40 ${kickMenuOpen ? "bg-rose-500 text-white" : "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"}`}
            >
              <UserX className="size-3.5" />
            </button>
            {kickMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setKickMenuOpen(false)} aria-hidden />
                <div className="room-float absolute left-0 top-7 z-40 w-44 divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-rose-500/30 p-1 text-right shadow-xl">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setKickMenuOpen(false); void act({ action: "kick" }); }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition hover:bg-amber-400/20"
                  >
                    <UserX className="size-3 shrink-0" />
                    <span>بیرون انداختن</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setKickMenuOpen(false); void act({ action: "ban", scope: "timed", minutes: 10 }); }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-rose-200 transition hover:bg-rose-500/25 hover:text-rose-100"
                  >
                    <ShieldBan className="size-3 shrink-0" />
                    <span>مسدود ۱۰ دقیقه</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { setKickMenuOpen(false); void act({ action: "ban", scope: "permanent" }); }}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/30 hover:text-white"
                  >
                    <X className="size-3 shrink-0" />
                    <span>مسدود دائم</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const PAGE = 60;

// Compact, collapsible FIFO raised-hands queue dock above Chat (staff-only, auto-hides when empty).
export function RaisedHandsDock({ channel, rows, isStaff, onLowerAllHands }) {
  const [collapsed, setCollapsed] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [loweringAll, setLoweringAll] = useState(false);

  if (!isStaff) return null;
  const raised = rows
    .filter((r) => r.handRaised && !r.isStaff && !r.isLocal)
    .sort((a, b) => (a.handAt || 0) - (b.handAt || 0));
  if (raised.length === 0) return null;

  const act = async (identity, payload) => {
    setBusyId(identity);
    try { await api.meetingParticipantAction(channel, identity, payload); } catch { /* ignore */ } finally { setBusyId(""); }
  };

  const lowerAll = async () => {
    setLoweringAll(true);
    try {
      await api.meetingLowerAllHands(channel);
      onLowerAllHands?.();
    } catch { /* ignore */ } finally {
      setLoweringAll(false);
    }
  };

  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-2xl border border-amber-300/25 backdrop-blur-2xl"
      style={{
        background:
          "linear-gradient(155deg, rgba(251,191,36,0.16) 0%, rgba(17,24,39,0.78) 42%, rgba(15,23,42,0.88) 100%)",
        boxShadow:
          "inset 0 1px 0 rgba(255,255,255,0.2), inset 0 -1px 0 rgba(251,191,36,0.12), 0 10px 28px -8px rgba(0,0,0,0.45)",
      }}
    >
      <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-amber-200/50 to-transparent" aria-hidden />
      <div className="flex items-center justify-between gap-2 px-2.5 py-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-amber-100 transition hover:text-white"
        >
          <span className="grid size-5 shrink-0 place-items-center rounded-lg bg-amber-400/20 text-amber-300 ring-1 ring-inset ring-amber-300/30">
            <Hand className="size-3" />
          </span>
          <span className="truncate">دست‌های بالا ({raised.length})</span>
          {collapsed ? <ChevronDown className="size-3.5 shrink-0 opacity-75" /> : <ChevronUp className="size-3.5 shrink-0 opacity-75" />}
        </button>
        <button
          type="button"
          disabled={loweringAll}
          onClick={lowerAll}
          className="shrink-0 rounded-lg border border-amber-300/25 bg-amber-400/15 px-2 py-1 text-[11px] font-medium text-amber-100 backdrop-blur-md transition hover:bg-amber-400/25 hover:text-white disabled:opacity-40"
        >
          پایین آوردن همه
        </button>
      </div>
      {!collapsed && (
        <div className="max-h-[112px] space-y-1 overflow-y-auto px-2 pb-2">
          {raised.map((row, idx) => {
            const micOn = (row.sources || []).includes("microphone");
            const camOn = (row.sources || []).includes("camera");
            const disabled = busyId === row.identity;
            return (
              <div
                key={row.identity}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/55 px-2 py-1 backdrop-blur-md transition hover:border-amber-300/30 hover:bg-slate-900/75"
                style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)" }}
              >
                <span className="shrink-0 rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-200 ring-1 ring-inset ring-amber-300/25" dir="ltr">#{idx + 1}</span>
                <p className="min-w-0 flex-1 truncate text-xs font-medium text-white">{row.name || row.identity}</p>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={disabled}
                    title={micOn ? "لغو میکروفون" : "اجازهٔ میکروفون"}
                    aria-label="میکروفون"
                    onClick={() => act(row.identity, { action: micOn ? "revoke-source" : "grant", source: "microphone" })}
                    className={`grid size-6 place-items-center rounded-lg transition disabled:opacity-40 ${micOn ? "bg-emerald-500/85 text-white shadow-sm shadow-emerald-500/30" : "bg-white/[0.08] text-slate-200 hover:bg-white/[0.16] hover:text-white"}`}
                  >
                    <Mic className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    title={camOn ? "لغو دوربین" : "اجازهٔ دوربین"}
                    aria-label="دوربین"
                    onClick={() => act(row.identity, { action: camOn ? "revoke-source" : "grant", source: "camera" })}
                    className={`grid size-6 place-items-center rounded-lg transition disabled:opacity-40 ${camOn ? "bg-emerald-500/85 text-white shadow-sm shadow-emerald-500/30" : "bg-white/[0.08] text-slate-200 hover:bg-white/[0.16] hover:text-white"}`}
                  >
                    <Video className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    title="پایین آوردن دست"
                    aria-label="پایین آوردن دست"
                    onClick={() => act(row.identity, { action: "lower-hand" })}
                    className="grid size-6 place-items-center rounded-lg bg-white/[0.08] text-slate-300 transition hover:bg-rose-500/30 hover:text-rose-100 disabled:opacity-40"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ParticipantsPanel({ channel, rows, isStaff, hiddenForStudents, onChanged, onLowerAllHands }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [loweringAll, setLoweringAll] = useState(false);
  const [modOpen, setModOpen] = useState(false);
  const [modList, setModList] = useState([]);
  const [modNow, setModNow] = useState(0);
  const [modLoading, setModLoading] = useState(false);

  const loadModeration = () => {
    if (!isStaff) return;
    setModLoading(true);
    api.listModeration(channel)
      .then((list) => { setModList(Array.isArray(list) ? list : []); setModNow(Date.now()); })
      .catch(() => {})
      .finally(() => setModLoading(false));
  };

  useEffect(() => {
    if (!isStaff || !modOpen) return undefined;
    let alive = true;
    api.listModeration(channel)
      .then((list) => { if (alive) { setModList(Array.isArray(list) ? list : []); setModNow(Date.now()); } })
      .catch(() => {});
    return () => { alive = false; };
  }, [isStaff, modOpen, channel]);

  if (hiddenForStudents) {
    return <p className="m-3 rounded-lg border border-[var(--line)] bg-[var(--s1)] p-3 text-center text-xs leading-6 text-[var(--ink-2)]"><Eye className="mx-auto mb-1.5 size-4 opacity-60" />مدیر کلاس نمایش فهرست شرکت‌کنندگان را غیرفعال کرده است.</p>;
  }
  const handOrder = rows
    .filter((r) => r.handRaised)
    .sort((a, b) => (a.handAt || 0) - (b.handAt || 0));
  const rankMap = Object.fromEntries(handOrder.map((r, i) => [r.identity, i + 1]));
  const enriched = rows.map((r) => ({ ...r, handRank: rankMap[r.identity] || 0 }));
  const sorted = [...enriched].sort((a, b) => {
    if (a.handRaised !== b.handRaised) return Number(b.handRaised) - Number(a.handRaised);
    if (a.handRaised && b.handRaised) return (a.handRank || 999) - (b.handRank || 999);
    return Number(b.isStaff) - Number(a.isStaff) || String(a.name).localeCompare(String(b.name), "fa");
  });
  const q = query.trim().toLowerCase();
  const filtered = q ? sorted.filter((r) => String(r.name || r.identity).toLowerCase().includes(q)) : sorted;
  const weak = isStaff ? rows.filter((r) => !r.isLocal && (r.quality === "poor" || r.quality === "lost")).length : 0;
  const lowerAll = async () => {
    setLoweringAll(true);
    try {
      await api.meetingLowerAllHands(channel);
      onLowerAllHands?.();
    } catch { /* ignore */ } finally {
      setLoweringAll(false);
    }
  };
  const removeRestriction = async (doc) => {
    try {
      await api.removeModeration(doc._id || doc.id);
      setModList((cur) => cur.filter((item) => (item._id || item.id) !== (doc._id || doc.id)));
    } catch { /* ignore */ }
  };
  return (
    <div className="space-y-1.5 p-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-1 text-[11px] text-[var(--ink-3)]">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-strong)] bg-[var(--s2)] px-2.5 py-1 text-xs font-medium text-white shadow-sm tabular-nums">
          <span className="size-1.5 rounded-full bg-emerald-400" />
          <span>{rows.length} نفر در کلاس</span>
        </span>
        <div className="flex items-center gap-1.5">
          {weak > 0 && <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-amber-200">{weak} اتصال ضعیف</span>}
          {isStaff && handOrder.length > 0 && (
            <button
              type="button"
              disabled={loweringAll}
              onClick={lowerAll}
              title="پایین آوردن دست همهٔ شرکت‌کنندگان"
              className="flex items-center gap-1 rounded-lg bg-amber-400/15 px-2 py-1 text-[11px] font-medium text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-40"
            >
              <Hand className="size-3" />
              <span>پایین آوردن همه ({handOrder.length})</span>
            </button>
          )}
          {isStaff && (
            <button
              type="button"
              onClick={() => { const next = !modOpen; setModOpen(next); if (next) loadModeration(); }}
              title="فهرست افراد مسدود و در سکوت چت"
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${modOpen ? "bg-rose-500/25 text-rose-100 ring-1 ring-rose-400/40" : "bg-[var(--s2)] text-[var(--ink-2)] hover:bg-[var(--s3)] hover:text-white"}`}
            >
              <ShieldBan className="size-3" />
              <span>مسدود / سکوت{modList.length > 0 ? ` (${modList.length})` : ""}</span>
            </button>
          )}
        </div>
      </div>
      {isStaff && modOpen && (
        <div className="space-y-1.5 rounded-xl border border-rose-400/25 bg-slate-950/75 p-2 backdrop-blur-md">
          <div className="flex items-center justify-between px-1 text-[11px]">
            <span className="font-semibold text-rose-200">فهرست مسدود و سکوت‌های فعال</span>
            <button type="button" onClick={loadModeration} className="text-[10px] text-sky-300 hover:underline">به‌روزرسانی</button>
          </div>
          {modLoading && modList.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-[var(--ink-3)]">در حال دریافت...</p>
          ) : modList.length === 0 ? (
            <p className="py-2 text-center text-[11px] text-[var(--ink-3)]">هیچ کاربر مسدود یا در سکوتی ثبت نشده است.</p>
          ) : (
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {modList.map((item) => {
                const isBan = item.type === "ban";
                const name = item.displayName || item.studentId?.name || item.externalUserId || "کاربر";
                const remMin = item.scope === "timed" && item.expiresAt && modNow ? Math.max(1, Math.ceil((new Date(item.expiresAt).getTime() - modNow) / 60000)) : null;
                return (
                  <div key={item._id || item.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--s1)] px-2 py-1.5 text-[11px]">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-white">{name}</span>
                        <span className={`shrink-0 rounded px-1.5 py-px text-[10px] font-medium ${isBan ? "bg-rose-500/20 text-rose-200" : "bg-amber-400/20 text-amber-200"}`}>
                          {isBan ? "مسدود" : "سکوت چت"}{remMin ? ` (${remMin} د)` : " (دائم)"}
                        </span>
                      </div>
                      {item.ip && <p className="mt-0.5 font-mono text-[10px] text-[var(--ink-3)]" dir="ltr">{item.ip}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeRestriction(item)}
                      className="shrink-0 rounded-lg bg-emerald-500/20 px-2 py-1 text-[10px] font-medium text-emerald-200 transition hover:bg-emerald-500/35 hover:text-white"
                    >
                      {isBan ? "رفع مسدودیت" : "رفع سکوت"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {rows.length > 12 && <input value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} placeholder="جست‌وجوی نام..." className="h-8 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--ground)] px-2.5 text-xs text-white outline-none placeholder:text-[var(--ink-3)] focus:border-[var(--accent)]" />}
      {filtered.slice(0, limit).map((row) => <ParticipantRow key={row.identity} channel={channel} data={row} isStaff={isStaff} onChanged={onChanged} />)}
      {filtered.length > limit && <button onClick={() => setLimit((l) => l + PAGE)} className="w-full rounded-lg bg-[var(--s2)] py-2 text-xs text-[var(--ink)] hover:bg-[var(--s3)]">نمایش {Math.min(PAGE, filtered.length - limit)} نفر دیگر ({filtered.length - limit} باقی‌مانده)</button>}
      {filtered.length === 0 && <p className="py-4 text-center text-xs text-[var(--ink-3)]">موردی پیدا نشد.</p>}
    </div>
  );
}

function fmtSize(bytes) {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function FileIcon({ mime }) {
  const cls = "size-4 shrink-0 text-[var(--accent-ink)]";
  if (mime?.startsWith("image/")) return <ImageIcon className={cls} />;
  if (mime?.startsWith("video/")) return <Film className={cls} />;
  if (mime?.startsWith("audio/")) return <Music className={cls} />;
  return <FileText className={cls} />;
}

const act = "glass-btn grid size-7 shrink-0 place-items-center rounded-lg text-[var(--ink)] transition";

// Compact file list. The host decides per file whether students can see/download it (slider);
// whatever the host puts on stage is shown to everybody regardless.
export function FilesPanel({ channel, files, sharedId, isStaff, onChanged, onShare, recordings = [], canShare = true }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = async (list) => {
    setBusy(true); setError("");
    try { for (const file of list) await api.meetingUpload(channel, file); onChanged?.(); } catch (err) { setError(err.message); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  const setVisible = async (file, value) => { try { await api.meetingFileVisibility(channel, file.id, value); onChanged?.(); } catch (err) { setError(err.message); } };
  return (
    <div className="space-y-1.5 p-2">
      {isStaff && (
        <>
          <input ref={input} type="file" hidden multiple accept="application/pdf,image/*,video/*,audio/*,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.txt,.zip" onChange={(e) => upload([...e.target.files])} />
          <button onClick={() => input.current?.click()} disabled={busy} className="glass-btn flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-[11px] text-[var(--ink)] disabled:opacity-50"><Upload className="size-3.5" />{busy ? "در حال بارگذاری..." : "بارگذاری فایل"}</button>
        </>
      )}
      {error && <p className="rounded-lg bg-rose-500/15 p-2 text-[11px] text-rose-200">{error}</p>}
      {files.length === 0 && <p className="py-6 text-center text-xs text-[var(--ink-3)]">{isStaff ? "فایلی بارگذاری نشده است." : "هنوز فایلی برای شما ارسال نشده است."}</p>}
      {files.map((file) => {
        const live = sharedId === file.id;
        return (
          <div key={file.id} className={`rounded-lg border px-2 py-1.5 ${live ? "border-emerald-300/50 bg-emerald-400/10" : "border-[var(--line)] bg-[var(--s1)]"}`}>
            <div className="flex items-center gap-2">
              <FileIcon mime={file.mime} />
              <p className="min-w-0 flex-1 truncate text-xs text-[var(--ink)]" title={file.name}>{file.name}</p>
              <span className="shrink-0 text-[11px] text-[var(--ink-3)]" dir="ltr">{fmtSize(file.size)}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-1">
              {isStaff && (
                <button type="button" role="switch" aria-checked={file.studentVisible} onClick={() => setVisible(file, !file.studentVisible)} className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px] text-[var(--ink-2)]">
                  <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition ring-1 ring-inset ring-[var(--line-strong)] ${file.studentVisible ? "bg-[var(--accent)]" : "bg-[var(--s3)]"}`}><span className={`absolute top-[2px] size-[14px] rounded-full bg-white shadow transition-[right] ${file.studentVisible ? "right-[2px]" : "right-[16px]"}`} /></span>
                  <span className="truncate">برای دانش‌آموزان</span>
                </button>
              )}
              {!isStaff && <span className="flex-1" />}
              {isStaff && canShare && file.inline && <Tip label={live ? "توقف نمایش" : "نمایش برای همه"}><button onClick={() => onShare(live ? null : file.id)} aria-label="نمایش برای همه" data-active={live} className={`${act} data-[active=true]:!bg-emerald-500/70`}>{live ? <X className="size-3.5" /> : <Presentation className="size-3.5" />}</button></Tip>}
              <Tip label="دریافت"><a href={`${API_URL}${file.url}`} target="_blank" rel="noopener noreferrer" aria-label="دریافت" className={act}><Download className="size-3.5" /></a></Tip>
              {isStaff && <Tip label="حذف"><button aria-label="حذف" onClick={async () => { await api.meetingDeleteFile(channel, file.id); onChanged?.(); }} className={`${act} !text-rose-300`}><Trash2 className="size-3.5" /></button></Tip>}
            </div>
          </div>
        );
      })}
      {isStaff && recordings.length > 0 && (
        <div className="space-y-1.5 border-t border-[var(--line)] pt-2.5">
          <p className="px-1 text-[11px] text-[var(--ink-3)]">ضبط‌های کلاس</p>
          {recordings.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--s1)] px-2 py-1.5 text-[11px] text-[var(--ink)]">
              <span>{new Date(r.startedAt).toLocaleString("fa-IR")} {r.durationSeconds ? `· ${Math.round(r.durationSeconds / 60)} دقیقه` : ""}</span>
              {r.url ? <a href={r.url.startsWith("/") ? `${API_URL}${r.url}` : r.url} className="glass-btn rounded-md px-2 py-0.5 text-white">دانلود</a> : <span className="text-[var(--ink-3)]">{r.status === "failed" ? "ناموفق" : "در حال پردازش"}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
