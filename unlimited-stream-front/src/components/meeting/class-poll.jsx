"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, Check, ChevronDown, ChevronUp, X, Plus, Timer, Lock, Eye, RotateCcw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";

const COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#22d3ee"]; // taste-skill-ignore (chart data hues)
const TIMERS = [["", "بدون زمان"], ["30", "۳۰ ثانیه"], ["60", "۱ دقیقه"], ["120", "۲ دقیقه"], ["300", "۵ دقیقه"]];
const blank = () => ({ question: "", mode: "poll", options: [{ text: "", isCorrect: false }, { text: "", isCorrect: false }], timerSeconds: "", showResults: true });

const LIQUID_GLASS_STYLE = {
  background: "linear-gradient(155deg, rgba(56,189,248,0.15) 0%, rgba(15,23,42,0.82) 42%, rgba(10,16,30,0.92) 100%)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.2), inset 0 -1px 0 rgba(56,189,248,0.12), 0 10px 28px -8px rgba(0,0,0,0.45)",
};

// Staff docs (_id / isOpen) and the student view (id / votingOpen) are folded into one shape.
function normalize(raw, results) {
  if (!raw) return null;
  const id = String(raw.id || raw._id);
  const counts = Object.fromEntries((results?.results || raw.results || []).map((r) => [String(r.optionId || r.id), r.count]));
  const closesAt = raw.closesAt ? new Date(raw.closesAt).getTime() : null;
  return {
    id, question: raw.question, mode: raw.mode, showResults: Boolean(raw.showResults), revealed: Boolean(raw.revealed),
    voted: results?.votedOptionId ? String(results.votedOptionId) : raw.votedOptionId ? String(raw.votedOptionId) : null,
    closesAt, isOpen: raw.votingOpen ?? (Boolean(raw.isOpen) && (!closesAt || closesAt > Date.now())),
    hasResults: Boolean(results || raw.results),
    options: raw.options.map((o) => ({ id: String(o.id || o._id), text: o.text, isCorrect: o.isCorrect, count: counts[String(o.id || o._id)] || 0 })),
  };
}

function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex items-center gap-1.5 text-[11px] text-slate-200">
      <span className={`relative h-[18px] w-8 shrink-0 rounded-full transition ring-1 ring-inset ring-white/20 ${checked ? "bg-emerald-500" : "bg-white/15"}`}><span className={`absolute top-[2px] size-[14px] rounded-full bg-white shadow transition-[right] ${checked ? "right-[2px]" : "right-[16px]"}`} /></span>
      {label}
    </button>
  );
}

function Left({ closesAt, onExpired }) {
  const [now, setNow] = useState(0);
  const fired = useRef(false);
  useEffect(() => {
    fired.current = false;
    if (!closesAt) return undefined;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= closesAt && !fired.current) {
        fired.current = true;
        setTimeout(() => onExpired?.(), 400);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [closesAt, onExpired]);
  if (!closesAt) return null;
  const s = Math.max(0, Math.round((closesAt - (now || closesAt - 1000)) / 1000));
  return <span className="flex items-center gap-1 rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-amber-200 ring-1 ring-inset ring-amber-300/25" dir="ltr"><Timer className="size-3" />{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

function Bars({ poll, audience, isStaff, canVote = false, pick = null, onPick, onVote }) {
  const total = poll.options.reduce((a, o) => a + o.count, 0);
  const showCorrect = poll.mode === "quiz" && (poll.revealed || isStaff);
  const denom = Math.max(audience, total);
  let cursor = 0;
  const donut = poll.options.map((o, i) => { const from = total ? (cursor / total) * 360 : 0; cursor += o.count; return `${COLORS[i % COLORS.length]} ${from}deg ${total ? (cursor / total) * 360 : 360}deg`; }).join(",");
  return (
    <div className="space-y-1">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="size-8 shrink-0 rounded-full taste-skill-ignore" style={{ background: total ? `conic-gradient(${donut})` : "rgba(255,255,255,.14)" }}>
          <span className="m-[6px] grid size-[20px] place-items-center rounded-full bg-slate-950 text-[10px] font-semibold tabular-nums text-white">{total}</span>
        </span>
        <p className="text-[11px] leading-4 text-slate-300">{total} رأی{isStaff && denom > 0 ? ` از ${denom} نفر (${Math.min(100, Math.round((total / denom) * 100))}٪)` : ""}</p>
      </div>
      {poll.options.map((o, i) => {
        const pct = total ? Math.round((o.count / total) * 100) : 0;
        const isRight = showCorrect && o.isCorrect;
        const picked = canVote && pick === o.id;
        const rowCls = `relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-xl border px-2.5 py-1.5 text-start text-xs backdrop-blur-sm transition ${
          picked
            ? "border-sky-400/75 bg-sky-400/20"
            : isRight
              ? "border-emerald-400/40 bg-emerald-500/15"
              : "border-white/10 bg-slate-900/55"
        } ${canVote ? "cursor-pointer hover:border-sky-300/50 hover:bg-slate-900/75" : ""}`;
        const inner = (
          <>
            <span className="pointer-events-none absolute inset-y-0 right-0 opacity-30 transition-[width] duration-300" style={{ width: `${pct}%`, background: isRight ? "#10b981" : COLORS[i % COLORS.length] }} />
            <span className="relative flex min-w-0 items-center gap-1.5 truncate text-white">
              {canVote && <span className={`size-3 shrink-0 rounded-full border ${picked ? "border-sky-300 bg-sky-400" : "border-white/35"}`} />}
              {isRight && <Check className="size-3.5 shrink-0 text-emerald-300" />}
              <span className="truncate">{o.text}</span>
              {poll.voted === o.id && <span className="shrink-0 text-[10px] text-sky-300">(شما)</span>}
            </span>
            <span className="relative shrink-0 font-mono text-[11px] tabular-nums text-slate-200" dir="ltr">{o.count} · {pct}%</span>
          </>
        );
        return canVote ? (
          <button key={o.id} type="button" onClick={() => onPick?.(o.id)} className={rowCls}>{inner}</button>
        ) : (
          <div key={o.id} className={rowCls}>{inner}</div>
        );
      })}
      {canVote && pick && (
        <button type="button" onClick={onVote} className="mt-1 w-full rounded-xl bg-sky-500 py-1.5 text-xs font-medium text-white transition hover:bg-sky-400">
          ثبت پاسخ
        </button>
      )}
    </div>
  );
}

function Creator({ channel, onDone, onCancel }) {
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setOpt = (i, patch) => setForm((f) => ({ ...f, options: f.options.map((o, j) => (j === i ? { ...o, ...patch } : patch.isCorrect ? { ...o, isCorrect: false } : o)) }));
  const field = "w-full rounded-lg border border-white/15 bg-slate-950/70 px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-slate-400 focus:border-sky-400";
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await api.createPoll(channel, { question: form.question.trim(), mode: form.mode, timerSeconds: form.timerSeconds || undefined, showResults: form.showResults, options: form.options.filter((o) => o.text.trim()).map((o) => ({ text: o.text.trim(), isCorrect: form.mode === "quiz" && o.isCorrect })) });
      onDone();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-1.5">
      <div className="flex gap-1">{[["poll", "نظرسنجی"], ["quiz", "آزمون"]].map(([v, l]) => <button key={v} type="button" onClick={() => set({ mode: v })} className={`flex-1 rounded-lg py-1 text-xs font-medium transition ${form.mode === v ? "bg-sky-500 text-white" : "bg-white/10 text-slate-300 hover:bg-white/15"}`}>{l}</button>)}</div>
      <input className={field} placeholder="سؤال..." value={form.question} onChange={(e) => set({ question: e.target.value })} maxLength={500} required />
      {form.options.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          {form.mode === "quiz" && <button type="button" title="پاسخ صحیح" onClick={() => setOpt(i, { isCorrect: !o.isCorrect })} className={`grid size-5 shrink-0 place-items-center rounded-full border ${o.isCorrect ? "border-emerald-400 bg-emerald-400/30 text-emerald-200" : "border-white/25 text-transparent taste-skill-ignore"}`}><Check className="size-3" /></button>}
          <input className={field} placeholder={`گزینهٔ ${i + 1}`} value={o.text} onChange={(e) => setOpt(i, { text: e.target.value })} maxLength={120} />
          {form.options.length > 2 && <button type="button" onClick={() => set({ options: form.options.filter((_, j) => j !== i) })} className="text-slate-400 hover:text-rose-300" aria-label="حذف گزینه"><Trash2 className="size-3.5" /></button>}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {form.options.length < 8 && <button type="button" onClick={() => set({ options: [...form.options, { text: "", isCorrect: false }] })} className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/15"><Plus className="size-3" />گزینه</button>}
        <select value={form.timerSeconds} onChange={(e) => set({ timerSeconds: e.target.value })} className="rounded-lg border border-white/15 bg-slate-950/80 px-2 py-1 text-[11px] text-white outline-none">{TIMERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <Switch checked={form.showResults} onChange={(v) => set({ showResults: v })} label="نمایش پاسخ پس از پایان" />
      </div>
      {error && <p className="text-[11px] text-rose-300">{error}</p>}
      <div className="flex gap-1.5 pt-0.5"><button disabled={busy} className="flex-1 rounded-lg bg-sky-500 py-1.5 text-xs font-medium text-white transition hover:bg-sky-400 disabled:opacity-50">{busy ? "..." : "انتشار"}</button><button type="button" onClick={onCancel} className="rounded-lg bg-white/10 px-3 text-xs text-slate-200 hover:bg-white/15">انصراف</button></div>
    </form>
  );
}

/**
 * Compact Liquid Glass poll / quiz dock shown right above the chat.
 * Live automatic vote aggregation, color-coded host controls on one row, and automatic reveal on timer end.
 */
export function ClassPoll({ channel, isStaff, audience = 0, tick = 0, onChange, variant = "top-dock", forceOpen = false }) {
  const [poll, setPoll] = useState(null);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [creating, setCreating] = useState(false);
  const [dismissed, setDismissed] = useState(null);
  const [collapsed, setCollapsed] = useState(false);
  const [pick, setPick] = useState(null);
  const [error, setError] = useState("");
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      if (isStaff) {
        const list = await api.listPolls(channel);
        const latest = list.find((p) => Array.isArray(p.options)) || null;
        const results = latest ? await api.pollResults(latest._id).catch(() => null) : null;
        if (alive.current) setPoll(normalize(latest, results));
      } else {
        const active = await api.activePoll(channel);
        if (alive.current) setPoll(normalize(active, null));
      }
      if (alive.current) setLoadedOnce(true);
    } catch { /* keep the last known poll on a network blip */ }
  }, [channel, isStaff]);

  useEffect(() => {
    alive.current = true;
    const kick = setTimeout(load, 0);
    // LiveKit `tick` triggers immediate reloads on every vote/action; keep background polling light.
    const id = setInterval(load, isStaff ? 7000 : 15000);
    return () => { alive.current = false; clearTimeout(kick); clearInterval(id); };
  }, [load, isStaff, tick]);

  const act = async (fn) => { setError(""); try { await fn(); await load(); onChange?.(); } catch (e) { setError(e.message); } };
  const vote = () => act(() => api.votePoll(channel, poll.id, pick));

  const shellCls = variant === "top-dock"
    ? "poll-in relative shrink-0 overflow-hidden rounded-2xl border border-sky-300/25 p-2.5 text-white backdrop-blur-2xl"
    : variant === "dock"
      ? "poll-in relative mx-2 mb-1.5 overflow-hidden rounded-2xl border border-sky-300/25 p-2.5 text-white backdrop-blur-2xl"
      : "room-float poll-in relative w-[304px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl p-3 text-white";

  if (isStaff && creating) {
    return (
      <div className={shellCls} style={LIQUID_GLASS_STYLE}>
        <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-sky-200/50 to-transparent" aria-hidden />
        <Creator channel={channel} onCancel={() => setCreating(false)} onDone={() => { setCreating(false); load(); onChange?.(); }} />
      </div>
    );
  }

  if (!poll) {
    if (!loadedOnce || !isStaff || (variant === "top-dock" && !forceOpen)) return null;
    return (
      <div className={`${shellCls} flex items-center justify-between gap-2`} style={LIQUID_GLASS_STYLE}>
        <span className="flex items-center gap-1.5 text-xs text-slate-200"><BarChart3 className="size-3.5 text-sky-300" />نظرسنجی فعالی نیست</span>
        <button onClick={() => setCreating(true)} className="rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-400">ساخت نظرسنجی</button>
      </div>
    );
  }
  if (!isStaff && dismissed === poll.id) return null;

  const finished = !poll.isOpen;
  const isCollapsed = collapsed && !forceOpen;
  const isRevealed = Boolean(poll.revealed || (finished && poll.showResults));
  const resultsVisible = isStaff || (isRevealed && poll.hasResults);

  async function toggleReveal() {
    if (isRevealed) {
      await act(() => api.updatePoll(poll.id, { showResults: false, revealed: false }));
    } else {
      await act(async () => {
        await api.updatePoll(poll.id, { showResults: true });
        await api.revealPoll(poll.id).catch(() => {});
      });
    }
  }

  return (
    <div className={shellCls} style={LIQUID_GLASS_STYLE}>
      <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-sky-200/50 to-transparent" aria-hidden />
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <button type="button" onClick={() => setCollapsed((c) => !c)} className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-sky-100 transition hover:text-white">
          <span className="grid size-5 shrink-0 place-items-center rounded-lg bg-sky-400/20 text-sky-300 ring-1 ring-inset ring-sky-300/30">
            <BarChart3 className="size-3" />
          </span>
          <span className="truncate">{poll.mode === "quiz" ? "آزمون" : "نظرسنجی"}{finished ? " · پایان‌یافته" : ""}</span>
          {isCollapsed ? <ChevronDown className="size-3.5 shrink-0 opacity-75" /> : <ChevronUp className="size-3.5 shrink-0 opacity-75" />}
        </button>
        <span className="flex shrink-0 items-center gap-1.5">
          {!finished && <Left closesAt={poll.closesAt} onExpired={load} />}
          {isStaff && (
            <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-1 rounded-lg bg-sky-500/85 px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-sky-400">
              <Plus className="size-3" />جدید
            </button>
          )}
          {!isStaff && <button onClick={() => setDismissed(poll.id)} aria-label="بستن" className="text-slate-400 hover:text-white"><X className="size-3.5" /></button>}
        </span>
      </div>

      {!isCollapsed && (
        <>
          <p className="mb-2 text-[13px] font-medium leading-5 text-white">{poll.question}</p>

          {resultsVisible && poll.hasResults ? (
            <Bars
              poll={poll}
              audience={audience}
              isStaff={isStaff}
              canVote={!finished && !poll.voted}
              pick={pick}
              onPick={setPick}
              onVote={vote}
            />
          ) : !finished && !poll.voted ? (
            <div className="mb-1 space-y-1">
              {poll.options.map((o) => (
                <button key={o.id} onClick={() => setPick(o.id)} className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-start text-xs transition ${pick === o.id ? "border-sky-400/60 bg-sky-400/20 text-white" : "border-white/10 bg-slate-900/55 text-slate-100 hover:bg-slate-900/80"}`}>
                  <span className={`size-3 shrink-0 rounded-full border ${pick === o.id ? "border-sky-400 bg-sky-400" : "border-white/35"}`} />{o.text}
                </button>
              ))}
              <button disabled={!pick} onClick={vote} className="w-full rounded-xl bg-sky-500 py-1.5 text-xs font-medium text-white transition hover:bg-sky-400 disabled:opacity-40">ثبت پاسخ</button>
            </div>
          ) : (poll.voted || finished) && !isStaff ? (
            <p className="rounded-lg bg-slate-900/50 px-2.5 py-1.5 text-[11px] text-slate-300">{finished ? "رأی‌گیری به پایان رسید." : "پاسخ شما ثبت شد؛ نتیجه پس از پایان نمایش داده می‌شود."}</p>
          ) : null}

          {isStaff && (
            <div className="mt-2 flex items-center gap-1 border-t border-white/10 pt-2">
              {!finished && (
                <button
                  type="button"
                  onClick={() => act(() => api.closePoll(poll.id))}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/20 px-2 py-1 text-[11px] font-medium text-rose-100 transition hover:bg-rose-500/35"
                >
                  <Lock className="size-3 shrink-0" />
                  <span>بستن</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleReveal}
                title={isRevealed ? "مخفی کردن پاسخ و نتیجه از دانش‌آموز" : "نمایش پاسخ و نتیجه برای دانش‌آموز"}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                  isRevealed
                    ? "border-emerald-300 bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/30"
                    : "border-emerald-400/35 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/35"
                }`}
              >
                <Eye className="size-3 shrink-0" />
                <span>{isRevealed ? "نمایش فعال" : "نمایش پاسخ"}</span>
              </button>
              <button
                type="button"
                onClick={() => act(() => api.resetPoll(poll.id))}
                className="flex items-center justify-center gap-1 rounded-lg border border-amber-300/35 bg-amber-400/20 px-2 py-1 text-[11px] font-medium text-amber-100 transition hover:bg-amber-400/35"
              >
                <RotateCcw className="size-3 shrink-0" />
                <span>ریست</span>
              </button>
              <button
                type="button"
                onClick={() => { if (window.confirm("این نظرسنجی و رأی‌هایش حذف شود؟")) act(() => api.deletePoll(poll.id).then(() => setPoll(null))); }}
                title="حذف نظرسنجی"
                aria-label="حذف نظرسنجی"
                className="grid size-7 shrink-0 place-items-center rounded-lg border border-rose-400/25 bg-rose-500/15 text-rose-200 transition hover:bg-rose-500/30"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          )}
          {error && <p className="mt-1 text-[11px] text-rose-300">{error}</p>}
        </>
      )}
    </div>
  );
}
