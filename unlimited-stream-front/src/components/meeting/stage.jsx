"use client";

import { createContext, useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, Minus, X, ScreenShare, FileText, PenTool, Expand, Shrink, Video } from "lucide-react";
import { Tip } from "./tip";

export const StagePanelContext = createContext(null);

const ICONS = { screen: ScreenShare, content: FileText, board: PenTool, cameras: Video };
const iconBtn = "grid size-7 sm:size-6 place-items-center rounded-md bg-[color-mix(in_oklab,var(--s2)_55%,transparent)] text-[var(--ink-2)] transition hover:bg-[var(--s3)] hover:text-white";

function PanelFrame({ p, isMain, sideCount, canGroup, soloId, onToggleSolo, onToggleMini }) {
  const ref = useRef(null);
  const [fs, setFs] = useState(false);
  const [fake, setFake] = useState(false);
  const Icon = ICONS[p.id] || FileText;
  useEffect(() => {
    const on = () => {
      const activeEl = document.fullscreenElement || document.webkitFullscreenElement;
      setFs(activeEl === ref.current);
    };
    on();
    document.addEventListener("fullscreenchange", on);
    document.addEventListener("webkitfullscreenchange", on);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      document.removeEventListener("webkitfullscreenchange", on);
    };
  }, []);
  useEffect(() => {
    if (!fake) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setFake(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fake]);
  const full = fs || fake;
  const toggleFull = () => {
    if (full) {
      if (fs) {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
      setFake(false);
      return;
    }
    if (ref.current?.requestFullscreen) ref.current.requestFullscreen().catch(() => setFake(true));
    else if (ref.current?.webkitRequestFullscreen) ref.current.webkitRequestFullscreen();
    else setFake(true);
  };
  return (
    <section
      ref={ref}
      className={`flex min-h-[240px] min-w-0 flex-1 flex-col overflow-hidden border border-[var(--line)] md:min-h-0 ${full ? "rounded-none bg-[var(--ground)]" : "rounded-2xl bg-[var(--ground)]"} ${fake ? "fixed inset-0 z-[60]" : ""} ${isMain ? `order-first ${sideCount > 1 ? "md:row-span-2" : ""}` : ""}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--s1)] px-3 py-1.5">
        <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--ink)]"><Icon className="size-3.5 shrink-0 text-[var(--accent-ink)]" /><span className="truncate">{p.title}</span></span>
        <span className="flex shrink-0 items-center gap-1">
          {p.actions}
          {!full && canGroup && (
            <Tip label="کوچک کردن">
              <button aria-label="کوچک کردن" onClick={() => onToggleMini(p.id)} className={iconBtn}><Minus className="size-3.5" /></button>
            </Tip>
          )}
          {!full && canGroup && (
            <Tip label={soloId === p.id ? "بازگشت به حالت چندپنلی" : "بزرگ کردن این پنل"}>
              <button aria-label="بزرگ کردن" onClick={() => onToggleSolo(p.id)} className={iconBtn}>{soloId === p.id ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button>
            </Tip>
          )}
          {p.onClose && (
            <Tip label={p.closeLabel || "بستن"}>
              <button aria-label="بستن" onClick={p.onClose} className={`${iconBtn} hover:!bg-rose-500/80`}><X className="size-3.5" /></button>
            </Tip>
          )}
        </span>
      </header>
      <div className="relative min-h-0 flex-1">
        <StagePanelContext.Provider value={{ full, toggleFull }}>
          {p.node}
        </StagePanelContext.Provider>
        {p.id !== "board" && p.id !== "content" && (
          <div className="absolute bottom-2 left-2 z-20">
            <Tip label={full ? "خروج از تمام‌صفحه" : "تمام‌صفحه"} side="top">
              <button aria-label={full ? "خروج از تمام‌صفحه" : "تمام‌صفحه"} onClick={toggleFull} className="grid size-7 place-items-center rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] text-white transition hover:bg-[var(--s3)]">
                {full ? <Shrink className="size-3.5" /> : <Expand className="size-3.5" />}
              </button>
            </Tip>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Responsive, resizable Stage for teaching surfaces (screen share / PDF / whiteboard / cameras).
 * - Desktop: drag-to-resize split between main & secondary panels, bug-free minimize/maximize/fullscreen.
 * - Mobile: clean tab switcher bar when 2+ panels are open so the active surface uses 100% of the viewport.
 */
export function Stage({ panels }) {
  const [solo, setSolo] = useState(null);
  const [mini, setMini] = useState(() => new Set());
  const [mobileId, setMobileId] = useState(null);
  const [splitPct, setSplitPct] = useState(64);
  const containerRef = useRef(null);

  const ids = panels.map((p) => p.id);
  const soloId = ids.includes(solo) ? solo : null;
  const hidden = (id) => (soloId ? id !== soloId : mini.has(id));
  const shown = panels.filter((p) => !hidden(p.id));
  const sideCount = Math.max(0, shown.length - 1);
  const activeMobileId = ids.includes(mobileId) ? mobileId : (shown[0]?.id || panels[0]?.id || null);

  const handleToggleMini = (id) => {
    if (soloId === id) setSolo(null);
    setMini((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSolo = (id) => {
    setMini((cur) => {
      if (!cur.has(id)) return cur;
      const next = new Set(cur);
      next.delete(id);
      return next;
    });
    setSolo((cur) => (cur === id ? null : id));
  };

  const reveal = (id) => {
    setSolo(null);
    setMini((cur) => { const n = new Set(cur); n.delete(id); return n; });
    setMobileId(id);
  };

  const startResize = (e) => {
    e.preventDefault();
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || box.width < 200) return;
    const onMove = (ev) => {
      const clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
      // RTL: main panel is on the right side
      const pct = ((box.right - clientX) / box.width) * 100;
      setSplitPct(Math.max(35, Math.min(78, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Mobile panel switcher when 2+ surfaces are open */}
      {panels.length > 1 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto pb-0.5 md:hidden">
          {panels.map((p) => {
            const Icon = ICONS[p.id] || FileText;
            const active = activeMobileId === p.id;
            return (
              <button key={p.id} type="button" onClick={() => setMobileId(p.id)} className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${active ? "bg-[var(--accent)] text-white" : "border border-[var(--line)] bg-[var(--s1)] text-[var(--ink-2)]"}`}>
                <Icon className="size-3.5" /><span className="max-w-[120px] truncate">{p.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Mobile single-surface view */}
      <div className="flex min-h-0 flex-1 flex-col md:hidden">
        {panels.filter((p) => p.id === activeMobileId).map((p) => (
          <PanelFrame key={p.id} p={p} isMain sideCount={0} canGroup={false} soloId={null} onToggleSolo={handleToggleSolo} onToggleMini={handleToggleMini} />
        ))}
      </div>

      {/* Minimized chips bar (desktop — placed prominently above presented content) */}
      {panels.some((p) => hidden(p.id)) && (
        <div className="hidden shrink-0 flex-wrap items-center gap-1.5 md:flex">
          {panels.filter((p) => hidden(p.id)).map((p) => {
            const Icon = ICONS[p.id] || FileText;
            return (
              <button key={p.id} onClick={() => reveal(p.id)} title="بازگرداندن پنل" className="glass-btn flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--ink)]">
                <Icon className="size-3.5 text-[var(--accent-ink)]" /><span className="max-w-[160px] truncate">{p.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop multi-panel resizable view */}
      <div ref={containerRef} className="hidden min-h-0 flex-1 gap-0 md:flex">
        {shown.length === 0 ? (
          <div className="grid flex-1 place-items-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--s1)] p-6 text-center text-xs text-[var(--ink-2)]">
            <div className="space-y-2">
              <p>همهٔ پنل‌ها کوچک شده‌اند.</p>
              <button type="button" onClick={() => { setSolo(null); setMini(new Set()); }} className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">بازگرداندن همه</button>
            </div>
          </div>
        ) : sideCount === 0 ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <PanelFrame key={shown[0].id} p={shown[0]} isMain sideCount={0} canGroup={panels.length > 1} soloId={soloId} onToggleSolo={handleToggleSolo} onToggleMini={handleToggleMini} />
          </div>
        ) : (
          <>
            <div style={{ width: `${splitPct}%` }} className="flex min-h-0 min-w-0 shrink-0 flex-col">
              <PanelFrame key={shown[0].id} p={shown[0]} isMain sideCount={sideCount} canGroup={panels.length > 1} soloId={soloId} onToggleSolo={handleToggleSolo} onToggleMini={handleToggleMini} />
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              title="برای تغییر اندازه بکشید"
              onPointerDown={startResize}
              className="group flex w-2.5 shrink-0 cursor-col-resize items-center justify-center"
            >
              <span className="h-10 w-1 rounded-full bg-[var(--line-strong)] transition group-hover:h-16 group-hover:bg-[var(--accent)]" />
            </div>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
              {shown.slice(1).map((p) => (
                <PanelFrame key={p.id} p={p} isMain={false} sideCount={sideCount} canGroup={panels.length > 1} soloId={soloId} onToggleSolo={handleToggleSolo} onToggleMini={handleToggleMini} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
