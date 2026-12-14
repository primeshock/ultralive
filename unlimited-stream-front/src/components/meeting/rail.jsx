"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PenTool, FileText, BarChart3, Settings2, Presentation, X, Timer, Pause, Play, Square, Undo2, Trash2, Ban, Shapes, Palette, Link2, Users, Copy, PhoneOff, Upload, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { ModeSwitch } from "./mode-switch";
import { Tip } from "./tip";
import { INK_TOOLS, INK_COLORS, INK_WIDTHS } from "./annotated-surface";

const PRIMARY = ["pointer", "select", "pan", "pen", "hl", "eraser", "text"];
const SHAPES = ["line", "rect", "ellipse", "arrow"];
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

// macOS-dock style magnification: icons near the pointer grow slightly, the selected one stays a bit larger.
// Works by writing transforms straight to the DOM from one pointer listener — no React re-renders.
export function useDock() {
  const ref = useRef(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav || !window.matchMedia("(hover: hover)").matches) return;
    const items = () => nav.querySelectorAll("[data-dock]");
    const apply = (x, y) => items().forEach((el) => {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      const k = Math.max(0, 1 - d / 56);
      el.style.transform = k ? `scale(${1 + 0.08 * k})` : "";
    });
    const move = (e) => apply(e.clientX, e.clientY);
    const leave = () => items().forEach((el) => { el.style.transform = ""; });
    nav.addEventListener("pointermove", move);
    nav.addEventListener("pointerleave", leave);
    return () => { nav.removeEventListener("pointermove", move); nav.removeEventListener("pointerleave", leave); };
  }, []);
  return ref;
}

export function Toggle({ checked, onChange, label, hint }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="mb-1.5 flex w-full items-center justify-between gap-3 rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] px-3 py-2.5 text-right text-[13px] text-[var(--ink)] transition hover:bg-[var(--s3)]">
      <span className="min-w-0">
        <span className="block font-medium leading-snug">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] leading-snug text-[var(--ink-3)]">{hint}</span>}
      </span>
      <span className={`relative h-5 w-9 shrink-0 rounded-full transition ring-1 ring-inset ring-[var(--line-strong)] ${checked ? "bg-[var(--accent)]" : "bg-[var(--s3)]"}`}><span className={`absolute top-0.5 size-4 rounded-full bg-white transition-[right] ${checked ? "right-0.5" : "right-[18px]"}`} /></span>
    </button>
  );
}

// One open popover at a time. The anchor rect is captured on click so the panel can be rendered in a
// portal (position: fixed) — it can never be clipped by, or hidden under, the stage / rail containers.
export function usePop() {
  const [open, setOpen] = useState(null);
  const toggle = (id, e) => { const b = e.currentTarget.getBoundingClientRect(); const nav = e.currentTarget.closest("nav"); const n = nav ? nav.getBoundingClientRect() : b; const rect = { top: b.top, bottom: b.bottom, left: b.left, right: b.right, railLeft: n.left, railRight: n.right }; setOpen((cur) => (cur?.id === id ? null : { id, rect })); };
  return [open, toggle, () => setOpen(null)];
}

// Where the poll card floats: right beside the rail button that opened it (never in a far corner).
export function pollAnchor(e) {
  const b = e.currentTarget.getBoundingClientRect();
  const n = e.currentTarget.closest("nav")?.getBoundingClientRect() || b;
  const vw = window.innerWidth; const vh = window.innerHeight;
  const left = n.right + 14 + 304 > vw - 8 ? Math.max(8, n.left - 14 - 304) : n.right + 14;
  return { left, top: Math.max(8, Math.min(b.top, vh - 200)), maxHeight: vh - Math.max(8, Math.min(b.top, vh - 200)) - 12 };
}

export function Pop({ anchor, title, onClose, children, wide, direction = "side" }) {
  const w = wide ? 340 : 288;
  const vw = typeof window === "undefined" ? 1200 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  let left; let top; let bottom;
  if (direction === "down") {
    top = anchor.bottom + 8;
    left = Math.min(Math.max(8, anchor.left), vw - w - 8);
  } else if (direction === "up") {
    bottom = vh - anchor.top + 10;
    left = Math.min(Math.max(8, anchor.left + (anchor.right - anchor.left) / 2 - w / 2), vw - w - 8);
  } else {
    const r = anchor.railRight ?? anchor.right;
    const l = anchor.railLeft ?? anchor.left;
    left = r + 14 + w > vw - 8 ? Math.max(8, l - w - 14) : r + 14;
    top = Math.max(8, Math.min(anchor.top, vh - 200));
  }
  const posStyle = direction === "up"
    ? { left, bottom, width: Math.min(w, vw - 16), maxHeight: Math.max(220, anchor.top - 20) }
    : { left, top, width: Math.min(w, vw - 16), maxHeight: vh - top - 12 };
  return createPortal(
    <>
      <div className="fixed inset-0 z-[70]" onClick={onClose} aria-hidden />
      <div dir="rtl" style={posStyle} className="room-float fixed z-[80] overflow-y-auto rounded-2xl p-3">
        <div className="mb-2 flex items-center justify-between px-1.5 pt-0.5 text-sm font-semibold text-white"><span>{title}</span><button onClick={onClose} aria-label="بستن" className="grid size-7 place-items-center rounded-lg text-[var(--ink-2)] transition hover:bg-[var(--s2)] hover:text-white"><X className="size-4" /></button></div>
        {children}
      </div>
    </>,
    document.body
  );
}

export const tile = "rounded-lg bg-[color-mix(in_oklab,var(--s2)_55%,transparent)] px-2.5 py-2 text-xs text-[var(--ink)] transition hover:bg-[var(--s3)]";

export function CopyField({ label, value }) {
  const [done, setDone] = useState(false);
  const copy = () => { navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => {}); };
  return (
    <div className="mt-1.5">
      <p className="mb-0.5 px-1 text-[11px] text-[var(--ink-3)]">{label}</p>
      <button type="button" onClick={copy} className={`flex w-full items-center justify-between gap-2 text-left ${tile}`}>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px]" dir="ltr">{value}</span>
        <span className="flex shrink-0 items-center gap-1 text-[11px] text-[var(--accent-ink)]"><Copy className="size-3" />{done ? "کپی شد" : "کپی"}</span>
      </button>
    </div>
  );
}


// Unified class access panel (synced with Main Admin Panel):
// 2 clean modes — Members Only vs Guest Open (+ optional mandatory guest phone + guest self-rename toggle) + Class Link.
export function AccessPanel({ channel, showViewerCount, viewerCount, onViewerCount, roomLocked = false, onRoomLocked, flash }) {
  const [state, setState] = useState({ guestAccess: false, requireGuestPhone: false, allowGuestRename: true, showViewerCount: Boolean(showViewerCount), classUrl: "" });
  const [studentLink, setStudentLink] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.getClassAccess(channel).then((data) => { if (alive) setState(data); }).catch(() => {});
    return () => { alive = false; };
  }, [channel]);

  const update = async (patch, msg) => {
    setBusy(true);
    try {
      const next = await api.updateClassAccess(channel, patch);
      setState(next);
      if (typeof patch.showViewerCount === "boolean") onViewerCount?.(patch.showViewerCount);
      if (msg) flash(msg);
    } catch (e) {
      flash(e.message || "ذخیره تنظیمات دسترسی انجام نشد.");
    } finally {
      setBusy(false);
    }
  };

  const classUrl = state.classUrl || (typeof window !== "undefined" ? `${window.location.origin}/channel/${channel}` : `/channel/${channel}`);

  return (
    <div className="space-y-1.5 p-1">
      <div className="grid grid-cols-2 gap-1.5 pb-1">
        <button disabled={busy} onClick={() => update({ guestAccess: false }, "ورود مهمان بسته شد (فقط کاربران عضو).")} className={`rounded-lg px-2 py-2 text-center text-xs font-medium transition ${!state.guestAccess ? "bg-[var(--accent)] text-white" : tile}`}>فقط کاربران عضو</button>
        <button disabled={busy} onClick={() => update({ guestAccess: true }, "ورود مهمان باز شد.")} className={`rounded-lg px-2 py-2 text-center text-xs font-medium transition ${state.guestAccess ? "bg-[var(--accent)] text-white" : tile}`}>ورود مهمان باز</button>
      </div>

      {state.guestAccess && (
        <div className="space-y-1 rounded-xl border border-[var(--line)] bg-[color-mix(in_oklab,var(--s2)_35%,transparent)] p-1.5">
          <Toggle checked={state.requireGuestPhone} onChange={(v) => update({ requireGuestPhone: v }, v ? "ثبت شماره موبایل برای مهمان اجباری شد." : "شماره موبایل مهمان اختیاری شد.")} label="الزام ثبت شماره موبایل مهمان" />
          <Toggle checked={state.allowGuestRename} onChange={(v) => update({ allowGuestRename: v }, v ? "تغییر نام توسط مهمان فعال شد." : "تغییر نام توسط مهمان غیرفعال شد.")} label="اجازهٔ تغییر نام توسط مهمان" />
          <CopyField label="لینک ورود مهمان / کلاس" value={classUrl} />
        </div>
      )}

      {!state.guestAccess && <CopyField label="لینک کلاس (کاربران عضو)" value={classUrl} />}

      {onRoomLocked && (
        <Toggle
          checked={Boolean(roomLocked)}
          onChange={(v) => { onRoomLocked(v); flash?.(v ? "کلاس قفل شد (ورود جدید بسته است)." : "قفل کلاس باز شد."); }}
          label="قفل کردن کلاس (بستن ورود جدید)"
        />
      )}
      <Toggle checked={state.showViewerCount} onChange={(v) => update({ showViewerCount: v })} label="نمایش تعداد حاضرین" />
      <p className="flex items-center justify-between px-2 pb-1 text-[11px] text-[var(--ink-3)]">
        <span className="flex items-center gap-1.5"><Users className="size-3.5" />حاضرین فعلی: {viewerCount || 0}</span>
        <button disabled={busy} onClick={async () => { setBusy(true); try { const r = await api.createTestLink(channel, "کاربر موقت"); setStudentLink(r.url); flash("لینک موقت ساخته شد."); } catch (e) { flash(e.message || "ساخت لینک انجام نشد."); } finally { setBusy(false); } }} className="text-[var(--accent-ink)] hover:underline">لینک موقت API</button>
      </p>
      {studentLink && <CopyField label="لینک موقت API" value={studentLink} />}
    </div>
  );
}

export function RailButton({ icon: Icon, label, active, onClick }) {
  return (
    <button data-dock onClick={onClick} aria-label={label} data-active={Boolean(active)} className="glass-btn flex size-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[var(--ink)] transition data-[active=true]:text-white">
      <Icon className="size-[18px]" /><span className="text-[9px] font-medium leading-4 tracking-tighter">{label}</span>
    </button>
  );
}

function Tool({ icon: Icon, label, active, onClick, danger }) {
  return (
    <Tip label={label} side="right"><button data-dock onClick={onClick} aria-label={label} data-active={Boolean(active)} className={`glass-btn grid size-8 place-items-center rounded-lg transition ${danger ? "!text-rose-300" : "text-[var(--ink)]"}`}><Icon className="size-4" /></button></Tip>
  );
}

/**
 * Side rail = content controls ONLY. What it shows follows what is on stage:
 * always: whiteboard / document / poll. While a PDF or whiteboard is open: the annotation toolkit.
 */
export function ContentRail({ channel, access, roomLocked = false, onRoomLocked, canManageStage = true, flash, stage, files, onStage, onFilesChanged, drawable, ink, onInk, onInkAction, pollOpen, onPoll }) {
  const [open, toggle, close] = usePop();
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const docFileInput = useRef(null);
  const hasDoc = Boolean(stage.content);
  const dock = useDock();

  async function uploadDirectFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingDoc(true);
    try {
      const uploaded = await api.meetingUploadFile(channel, file);
      onFilesChanged?.();
      if (uploaded?.inline && uploaded?.id) {
        onStage({ fileId: uploaded.id });
        close();
      }
      flash?.("فایل با موفقیت آپلود و به فهرست فایل‌ها اضافه شد.");
    } catch (err) {
      flash?.(err.message || "آپلود فایل انجام نشد.");
    } finally {
      setUploadingDoc(false);
    }
  }
  return (
    <nav ref={dock} aria-label="کنترل محتوا" className="flex flex-row flex-wrap items-center gap-1 rounded-2xl border border-[var(--line)] bg-[var(--s1)] p-0.5 md:max-h-full md:gap-1 md:py-3 md:w-[52px] md:flex-col md:flex-nowrap md:overflow-y-auto md:overflow-x-hidden">
      {canManageStage && <RailButton icon={PenTool} label="تخته" active={stage.boardOpen} onClick={() => onStage({ boardOpen: !stage.boardOpen })} />}
      {canManageStage && <RailButton icon={FileText} label="سند" active={hasDoc || open?.id === "doc"} onClick={(e) => toggle("doc", e)} />}
      {canManageStage && <RailButton icon={BarChart3} label="نظرسنجی" active={pollOpen} onClick={onPoll} />}
      {canManageStage && access && <RailButton icon={Link2} label="دسترسی" active={open?.id === "access"} onClick={(e) => toggle("access", e)} />}

      {drawable && (
        <>
          {canManageStage && <span className="my-1 h-px w-8 shrink-0 bg-[var(--s2)] max-md:hidden" />}
          <div className="flex flex-wrap gap-1 md:flex-col md:flex-nowrap">
            {PRIMARY.map((id) => { const [, Icon, label] = INK_TOOLS.find((t) => t[0] === id); return <Tool key={id} icon={Icon} label={label} active={ink.tool === id} onClick={() => onInk({ tool: id })} />; })}
            <Tip label="شکل‌ها" side="right"><button data-dock onClick={(e) => toggle("shapes", e)} data-active={SHAPES.includes(ink.tool)} aria-label="شکل‌ها" className="glass-btn grid size-8 place-items-center rounded-lg text-[var(--ink)] transition data-[active=true]:text-white"><Shapes className="size-4" /></button></Tip>
            <Tip label="رنگ و ضخامت" side="right"><button data-dock onClick={(e) => toggle("style", e)} aria-label="رنگ و ضخامت" className="glass-btn relative grid size-8 place-items-center rounded-lg transition"><span className="size-4 rounded-full border border-white/50" style={{ background: ink.color }} /><Palette className="absolute -bottom-1 -right-1 size-2.5 text-[var(--ink-2)]" /></button></Tip>
          </div>
          <span className="my-1 h-px w-8 shrink-0 bg-[var(--s2)] max-md:hidden" />
          <Tool icon={Undo2} label="برگشت" onClick={() => onInkAction("undo")} />
          <Tool icon={Trash2} label="پاک کردن صفحه" danger onClick={() => onInkAction("clear")} />
        </>
      )}

      {open?.id === "shapes" && (
        <Pop anchor={open.rect} title="شکل‌ها" onClose={close}>
          <div className="grid grid-cols-4 gap-1.5 p-1">{SHAPES.map((id) => { const [, Icon, label] = INK_TOOLS.find((t) => t[0] === id); return <Tip key={id} label={label}><button onClick={() => { onInk({ tool: id }); close(); }} data-active={ink.tool === id} aria-label={label} className="glass-btn grid size-10 place-items-center rounded-lg text-[var(--ink)] data-[active=true]:text-white"><Icon className="size-4" /></button></Tip>; })}</div>
        </Pop>
      )}
      {open?.id === "style" && (
        <Pop anchor={open.rect} title="رنگ و ضخامت" onClose={close}>
          <div className="grid grid-cols-7 gap-1.5 p-1.5">{INK_COLORS.map((c) => <button key={c} aria-label={c} onClick={() => onInk({ color: c })} style={{ background: c }} className={`size-7 rounded-full border transition ${ink.color === c ? "scale-110 border-white ring-2 ring-[var(--accent-ink)]" : "border-white/30"}`} />)}</div>
          <div className="flex items-center justify-around px-1 pb-1.5 pt-1">{INK_WIDTHS.map((w) => <button key={w} aria-label="ضخامت" onClick={() => onInk({ width: w })} data-active={ink.width === w} className="glass-btn grid size-10 place-items-center rounded-lg"><span className="rounded-full bg-white" style={{ width: w + 4, height: w + 4 }} /></button>)}</div>
        </Pop>
      )}

      {access && open?.id === "access" && (
        <Pop anchor={open.rect} wide title="دسترسی و نمایش" onClose={close}>
          <AccessPanel channel={channel} showViewerCount={access.showViewerCount} viewerCount={access.viewerCount} roomLocked={roomLocked} onRoomLocked={onRoomLocked} flash={flash} />
        </Pop>
      )}

      {open?.id === "doc" && (
        <Pop anchor={open.rect} title="نمایش محتوای بارگذاری‌شده" onClose={close}>
          <input ref={docFileInput} type="file" onChange={uploadDirectFile} className="hidden" />
          <button
            type="button"
            disabled={uploadingDoc}
            onClick={() => docFileInput.current?.click()}
            className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {uploadingDoc ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
            {uploadingDoc ? "در حال آپلود فایل..." : "آپلود مستقیم فایل جدید"}
          </button>
          {files.length === 0 && <p className="p-3 text-center text-xs leading-6 text-[var(--ink-3)]">هنوز فایلی بارگذاری نشده است. می‌توانید همین‌جا مستقیماً PDF، تصویر، ویدیو یا صوت آپلود کنید.</p>}
          {files.map((f) => (
            <button key={f.id} disabled={!f.inline} onClick={() => { onStage({ fileId: f.id }); close(); }} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-right text-xs transition hover:bg-[var(--s2)] disabled:opacity-40 ${stage.content?.id === f.id ? "bg-emerald-500/15 text-emerald-200" : "text-[var(--ink)]"}`}>
              <Presentation className="size-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{f.name}</span>
              {stage.content?.id === f.id ? <span className="text-[11px]">در حال نمایش</span> : !f.inline && <span className="text-[11px]">فقط دانلود</span>}
            </button>
          ))}
          {hasDoc && <button onClick={() => { onStage({ fileId: null }); close(); }} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-500/20 px-2 py-2 text-xs text-rose-100 hover:bg-rose-500/30"><Ban className="size-3.5" />بستن سند</button>}
        </Pop>
      )}
    </nav>
  );
}

function HeadButton({ icon: Icon, label, active, onClick, tone = "neutral", children }) {
  const cls = tone === "danger" ? "bg-rose-500/85 text-white hover:bg-rose-400" : "glass-btn text-white";
  return (
    <Tip label={label}>
      <button onClick={onClick} data-active={Boolean(active)} aria-label={label} className={`grid size-8 place-items-center rounded-lg transition ${cls}`}>{children || <Icon className="size-4" />}</button>
    </Tip>
  );
}

/**
 * Recording control: a clear red record button when idle; while recording a compact pill with a pulsing
 * dot, elapsed time, pause/resume and stop. (Pause ends the current file; resume starts the next one.)
 */
export function RecordControl({ rec, onAction }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (rec.state !== "recording") return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [rec.state]);
  const seconds = rec.acc + (rec.state === "recording" && now ? Math.max(0, Math.round((now - rec.since) / 1000)) : 0);
  if (rec.state === "idle") {
    return (
      <Tip label="شروع ضبط کلاس">
        <button onClick={() => onAction("start")} aria-label="شروع ضبط کلاس" className="grid size-8 place-items-center rounded-lg bg-[var(--s2)] transition hover:bg-[var(--s3)]">
          <span className="grid size-[18px] place-items-center rounded-full border-2 border-rose-400"><span className="size-2 rounded-full bg-rose-500" /></span>
        </button>
      </Tip>
    );
  }
  const live = rec.state === "recording";
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-rose-500/12 py-0.5 pe-1 ps-2.5 ring-1 ring-rose-400/40">
      <span className={`size-2 rounded-full ${live ? "bg-rose-500 ring-2 ring-rose-500/30" : "bg-amber-400"}`} />
      <span className="text-[11px] tabular-nums text-rose-50" dir="ltr">{fmt(seconds)}</span>
      <Tip label={live ? "توقف موقت (فایل فعلی ذخیره می‌شود)" : "ادامه ضبط (فایل جدید)"}>
        <button onClick={() => onAction(live ? "pause" : "resume")} aria-label={live ? "توقف موقت" : "ادامه ضبط"} className="grid size-6 place-items-center rounded-full bg-[var(--s2)] text-white hover:bg-[var(--s3)]">{live ? <Pause className="size-3" /> : <Play className="size-3" />}</button>
      </Tip>
      <Tip label="پایان ضبط">
        <button onClick={() => onAction("stop")} aria-label="پایان ضبط" className="grid size-6 place-items-center rounded-full bg-rose-500 text-white hover:bg-rose-400"><Square className="size-2.5 fill-current" /></button>
      </Tip>
    </div>
  );
}

/** Reusable Class Settings trigger + popover (direction="up" in bottom toolbar, "down" in top header). */
export function ClassSettingsButton({ channel, settings, mode, studioAllowed = true, onMode, onSettings, flash, endsAt, direction = "up", variant = "toolbar", includeEndSession = false }) {
  const [open, toggle, close] = usePop();
  const end = async (minutes) => { try { await api.meetingEnd(channel, minutes); if (minutes) flash(`کلاس ${minutes} دقیقهٔ دیگر بسته می‌شود.`); } catch (e) { flash(e.message); } close(); };
  const active = open?.id === "set";
  return (
    <>
      {variant === "header" ? (
        <HeadButton icon={Settings2} label="تنظیمات کلاس" active={active} onClick={(e) => toggle("set", e)} />
      ) : (
        <Tip label="تنظیمات کلاس" side="top">
          <button type="button" onClick={(e) => toggle("set", e)} aria-label="تنظیمات کلاس" className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium transition ${active ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]" : "glass-btn text-white"}`}>
            <Settings2 className="size-[18px]" />
          </button>
        </Tip>
      )}
      {active && (
        <Pop anchor={open.rect} direction={direction} title="تنظیمات کلاس" onClose={close}>
          {studioAllowed && <div className="pb-2.5"><ModeSwitch className="flex w-full" channel={channel} mode={mode} studioAllowed={studioAllowed} onChange={onMode} /></div>}
          <Toggle checked={settings.showParticipantsToStudents} onChange={(v) => onSettings({ showParticipantsToStudents: v })} label="نمایش فهرست افراد به دانش‌آموز" />
          <Toggle checked={settings.studentsMayRaiseHand} onChange={(v) => onSettings({ studentsMayRaiseHand: v })} label="اجازهٔ بالا بردن دست" />
          <Toggle checked={settings.allowGuestRename !== false} onChange={(v) => onSettings({ allowGuestRename: v })} label="اجازهٔ تغییر نام توسط مهمان" />
          {includeEndSession && (
            <div className="mt-3 px-0.5">
              <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold text-rose-200"><Timer className="size-3.5" />پایان جلسه</p>
              <button onClick={() => end(0)} className="w-full rounded-xl bg-rose-700/80 px-3 py-2.5 text-[13px] font-medium text-rose-50 transition hover:bg-rose-500">پایان جلسه</button>
              <p className="px-1 pb-1.5 pt-3 text-xs text-[var(--ink-3)]">یا بعد از مدتی (شمارش معکوس برای همه):</p>
              <div className="grid grid-cols-4 gap-1.5">{[5, 10, 15, 30].map((m) => <button key={m} onClick={() => end(m)} className="rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] py-2 text-xs font-medium text-white transition hover:bg-[var(--s3)]">{m} د</button>)}</div>
              {endsAt && <button onClick={() => { api.meetingCancelEnd(channel).catch(() => {}); close(); }} className="mt-2 w-full rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] px-3 py-2 text-xs text-[var(--ink)] transition hover:bg-[var(--s3)]">لغو پایان زمان‌دار</button>}
            </div>
          )}
        </Pop>
      )}
    </>
  );
}

/** Dedicated red End-Session PhoneOff button at the left end of the bottom toolbar with hover/click timing popover. */
export function EndSessionButton({ channel, endsAt, flash }) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef(null);
  const openMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  };
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  const end = async (minutes) => {
    try {
      await api.meetingEnd(channel, minutes);
      if (minutes) flash(`کلاس ${minutes} دقیقهٔ دیگر بسته می‌شود.`);
    } catch (e) {
      flash(e.message || "پایان جلسه انجام نشد.");
    }
    setOpen(false);
  };

  return (
    <div className="relative" onMouseEnter={openMenu} onMouseLeave={scheduleClose}>
      {open && (
        <div className="absolute bottom-full left-0 z-50 w-64 pb-2" onMouseEnter={openMenu} onMouseLeave={scheduleClose}>
          <div dir="rtl" className="room-float rounded-2xl p-3 text-white shadow-2xl">
            <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold text-rose-200"><Timer className="size-3.5" />پایان جلسه</p>
            <button type="button" onClick={() => end(0)} className="w-full rounded-xl bg-rose-600 px-3 py-2.5 text-[13px] font-medium text-white transition hover:bg-rose-500">پایان فوری جلسه</button>
            <p className="px-1 pb-1.5 pt-3 text-[11px] text-[var(--ink-3)]">یا بعد از مدتی (شمارش معکوس برای همه):</p>
            <div className="grid grid-cols-4 gap-1.5">
              {[5, 10, 15, 30].map((m) => (
                <button key={m} type="button" onClick={() => end(m)} className="rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] py-2 text-xs font-medium text-white transition hover:bg-[var(--s3)]">{m} د</button>
              ))}
            </div>
            {endsAt && (
              <button type="button" onClick={() => { api.meetingCancelEnd(channel).catch(() => {}); setOpen(false); }} className="mt-2 w-full rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] px-3 py-2 text-xs text-[var(--ink)] transition hover:bg-[var(--s3)]">
                لغو پایان زمان‌دار
              </button>
            )}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="پایان جلسه"
        title="پایان جلسه"
        className="flex h-10 items-center justify-center rounded-xl bg-rose-600 px-3.5 text-white shadow-sm shadow-rose-600/30 transition hover:bg-rose-500"
      >
        <PhoneOff className="size-[18px]" />
      </button>
    </div>
  );
}

/** Host actions in the top bar: recording (and optional class settings in Studio mode). */
export function HeaderActions({ channel, settings, mode, studioAllowed = true, onMode, onSettings, flash, endsAt, rec, onRec, hideSettings = false }) {
  return (
    <>
      {!hideSettings && <ClassSettingsButton channel={channel} settings={settings} mode={mode} studioAllowed={studioAllowed} onMode={onMode} onSettings={onSettings} flash={flash} endsAt={endsAt} direction="down" variant="header" includeEndSession />}
      <RecordControl rec={rec} onAction={onRec} />
    </>
  );
}
