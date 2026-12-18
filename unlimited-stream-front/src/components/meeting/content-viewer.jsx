"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Music, Pause, Play, Volume2 } from "lucide-react";
import { API_URL } from "@/lib/api";

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

/**
 * Renders what the host presents inside its own panel: PDF, image, video or audio.
 * For video/audio:
 * - Only host/presenter (`canControl`) has play/pause/seek controls.
 * - Playback state + timestamp sync live to all participants (plus late joiners via `mediaSync`).
 * - Uses smooth playbackRate drift correction on heartbeats (avoiding hard-seek audio stutters),
 *   and hard-seeks only on explicit host seek/start or large (>2.5s) drift.
 */
export function ContentViewer({ content, canControl = false, mediaSync = null, onMediaControl, speakerMuted = false }) {
  const src = `${API_URL}${content.url}`;
  const mime = content.mime || "";
  const isVideo = mime.startsWith("video/");
  const isAudio = mime.startsWith("audio/");
  const isMedia = isVideo || isAudio;

  const mediaRef = useRef(null);
  const lastSyncRef = useRef(null);
  const rateTimerRef = useRef(null);
  const seekDebounceRef = useRef(null);
  const [viewerPlaying, setViewerPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [viewerTime, setViewerTime] = useState(0);
  const [viewerDuration, setViewerDuration] = useState(0);
  const [needsUnlock, setNeedsUnlock] = useState(false);

  useEffect(() => () => {
    clearTimeout(rateTimerRef.current);
    clearTimeout(seekDebounceRef.current);
  }, []);

  // Sync mute state with the participant's global "بستن صدای کلاس" toggle
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.muted = Boolean(speakerMuted);
  }, [speakerMuted, content.id]);

  // Host: emit gentle drift heartbeat every 8s while playing (lossy, no DB write)
  useEffect(() => {
    if (!canControl || !isMedia || !onMediaControl) return undefined;
    const id = setInterval(() => {
      const el = mediaRef.current;
      if (!el || el.paused) return;
      onMediaControl({ fileId: content.id, playing: true, currentTime: el.currentTime || 0, persist: false, kind: "heartbeat" });
    }, 8000);
    return () => clearInterval(id);
  }, [canControl, isMedia, content.id, onMediaControl]);

  // Viewer: apply authoritative host playback state without causing audio stutters
  useEffect(() => {
    if (canControl || !isMedia || !mediaSync) return;
    if (mediaSync.fileId && String(mediaSync.fileId) !== String(content.id)) return;
    lastSyncRef.current = mediaSync;

    const el = mediaRef.current;
    if (!el) return;

    const isHeartbeat = mediaSync.kind === "heartbeat";
    const elapsedSec = mediaSync.playing && mediaSync.receivedAt
      ? Math.max(0, (Date.now() - mediaSync.receivedAt) / 1000)
      : 0;
    const rawTarget = Math.max(0, (Number(mediaSync.currentTime) || 0) + elapsedSec);

    const applyPlayback = () => {
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
      const targetTime = dur ? Math.min(rawTarget, Math.max(0, dur - 0.1)) : rawTarget;
      const diff = targetTime - (el.currentTime || 0);
      const absDiff = Math.abs(diff);

      clearTimeout(rateTimerRef.current);

      if (mediaSync.playing) {
        if (isHeartbeat && !el.paused) {
          // Smooth drift correction while already playing: never hard-seek for minor network jitter
          if (absDiff > 2.5) {
            el.playbackRate = 1;
            try { el.currentTime = targetTime; } catch { /* ignore */ }
          } else if (absDiff > 0.45) {
            el.playbackRate = diff > 0 ? 1.05 : 0.95;
            rateTimerRef.current = setTimeout(() => {
              if (mediaRef.current) mediaRef.current.playbackRate = 1;
            }, Math.min(3500, Math.round(absDiff * 2000)));
          } else if (el.playbackRate !== 1) {
            el.playbackRate = 1;
          }
          return;
        }

        // Explicit play / seek / late join
        el.playbackRate = 1;
        if (absDiff > 0.85) {
          try { el.currentTime = targetTime; } catch { /* ignore */ }
        }
        el.muted = Boolean(speakerMuted);
        if (el.paused) {
          const p = el.play?.();
          if (p && typeof p.then === "function") {
            p.then(() => {
              setNeedsUnlock(false);
              setViewerPlaying(true);
            }).catch(() => {
              setNeedsUnlock(true);
              setViewerPlaying(false);
            });
          }
        }
      } else {
        el.playbackRate = 1;
        if (!el.paused) el.pause?.();
        if (absDiff > 0.4) {
          try { el.currentTime = targetTime; } catch { /* ignore */ }
        }
        setNeedsUnlock(false);
        setViewerPlaying(false);
        setBuffering(false);
      }
    };

    if (el.readyState >= 1) {
      applyPlayback();
    } else {
      const onMeta = () => applyPlayback();
      el.addEventListener("loadedmetadata", onMeta, { once: true });
      return () => el.removeEventListener("loadedmetadata", onMeta);
    }
  }, [canControl, isMedia, mediaSync, content.id, speakerMuted]);

  const emitHostState = (playing, persist = true, kind = "control") => {
    if (!canControl || !onMediaControl) return;
    const el = mediaRef.current;
    onMediaControl({
      fileId: content.id,
      playing: Boolean(playing),
      currentTime: el ? (el.currentTime || 0) : 0,
      persist,
      kind,
    });
  };

  const emitHostSeek = () => {
    if (!canControl) return;
    clearTimeout(seekDebounceRef.current);
    seekDebounceRef.current = setTimeout(() => {
      emitHostState(!mediaRef.current?.paused, true, "seek");
    }, 120);
  };

  const unlockViewerPlayback = () => {
    const el = mediaRef.current;
    const sync = lastSyncRef.current;
    if (!el) return;
    if (sync) {
      const elapsedSec = sync.playing && sync.receivedAt ? Math.max(0, (Date.now() - sync.receivedAt) / 1000) : 0;
      const targetTime = Math.max(0, (Number(sync.currentTime) || 0) + elapsedSec);
      try { el.currentTime = targetTime; } catch { /* ignore */ }
    }
    el.playbackRate = 1;
    el.muted = Boolean(speakerMuted);
    el.play?.().then(() => {
      setNeedsUnlock(false);
      setViewerPlaying(true);
    }).catch(() => {});
  };

  const pct = viewerDuration > 0 ? Math.min(100, Math.round((viewerTime / viewerDuration) * 100)) : 0;

  return (
    <div className="absolute inset-0 overflow-hidden bg-[var(--pop)]">
      {mime === "application/pdf" && <iframe title={content.name} src={`${src}#view=FitH&toolbar=1`} className="absolute inset-0 h-full w-full border-0 bg-white" />}
      {mime.startsWith("image/") && (
        <div className="absolute inset-0 flex items-center justify-center p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={content.name} className="max-h-full max-w-full rounded-md object-contain" />
        </div>
      )}
      {isVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black p-2">
          <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
            <video
              ref={mediaRef}
              src={src}
              preload="auto"
              controls={canControl}
              controlsList="nofullscreen noremoteplayback nodownload"
              disablePictureInPicture={!canControl}
              playsInline
              onPlay={canControl ? () => emitHostState(true, true, "play") : undefined}
              onPause={canControl ? () => emitHostState(false, true, "pause") : undefined}
              onSeeked={canControl ? emitHostSeek : undefined}
              onEnded={canControl ? () => emitHostState(false, true, "pause") : undefined}
              onWaiting={() => setBuffering(true)}
              onPlaying={() => { setBuffering(false); setViewerPlaying(true); }}
              onCanPlay={() => setBuffering(false)}
              onTimeUpdate={() => setViewerTime(mediaRef.current?.currentTime || 0)}
              onLoadedMetadata={() => setViewerDuration(mediaRef.current?.duration || 0)}
              onContextMenu={!canControl ? (e) => e.preventDefault() : undefined}
              className={`max-h-full max-w-full rounded-md bg-black object-contain ${!canControl ? "pointer-events-none select-none" : ""}`}
            />
            {!canControl && buffering && viewerPlaying && (
              <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-black/35">
                <span className="flex items-center gap-2 rounded-full bg-slate-950/85 px-3.5 py-1.5 text-xs text-white">
                  <Loader2 className="size-3.5 animate-spin text-cyan-300" />
                  در حال بارگذاری...
                </span>
              </div>
            )}
            {!canControl && needsUnlock && (
              <button
                type="button"
                onClick={unlockViewerPlayback}
                className="absolute inset-0 z-20 m-auto flex h-fit w-fit items-center gap-2 rounded-2xl border border-cyan-300/50 bg-slate-950/85 px-5 py-3 text-sm font-medium text-white shadow-2xl backdrop-blur-md transition hover:bg-cyan-500"
              >
                <Volume2 className="size-5" />
                برای همگام‌سازی و پخش ویدیو کلیک کنید
              </button>
            )}
          </div>
          {!canControl && (
            <div className="mt-2 flex w-full max-w-2xl items-center gap-3 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-200">
              <span className="flex shrink-0 items-center gap-1.5 font-medium">
                {viewerPlaying ? <Play className="size-3.5 text-emerald-400" /> : <Pause className="size-3.5 text-amber-300" />}
                {buffering && viewerPlaying ? "در حال بافر..." : viewerPlaying ? "در حال پخش توسط مدرس" : "متوقف شده"}
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full bg-cyan-400 transition-[width] duration-300" style={{ width: `${pct}%` }} />
              </div>
              <span className="shrink-0 tabular-nums text-[11px] text-slate-300" dir="ltr">
                {fmtTime(viewerTime)} / {fmtTime(viewerDuration)}
              </span>
            </div>
          )}
        </div>
      )}
      {isAudio && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--line-strong)] bg-[var(--s1)] p-5 text-center shadow-xl">
            <div className={`mx-auto grid size-14 place-items-center rounded-2xl ${viewerPlaying ? "bg-emerald-500/20 text-emerald-300" : "bg-[var(--accent-soft)] text-[var(--accent-ink)]"}`}>
              {buffering && viewerPlaying ? <Loader2 className="size-7 animate-spin" /> : <Music className={`size-7 ${viewerPlaying ? "animate-pulse" : ""}`} />}
            </div>
            <p className="truncate text-sm font-semibold text-white">{content.name}</p>
            <audio
              ref={mediaRef}
              src={src}
              preload="auto"
              controls={canControl}
              controlsList="nodownload noremoteplayback"
              onPlay={canControl ? () => { setViewerPlaying(true); emitHostState(true, true, "play"); } : undefined}
              onPause={canControl ? () => { setViewerPlaying(false); emitHostState(false, true, "pause"); } : undefined}
              onSeeked={canControl ? emitHostSeek : undefined}
              onEnded={canControl ? () => { setViewerPlaying(false); emitHostState(false, true, "pause"); } : undefined}
              onWaiting={() => setBuffering(true)}
              onPlaying={() => { setBuffering(false); setViewerPlaying(true); }}
              onCanPlay={() => setBuffering(false)}
              onTimeUpdate={() => setViewerTime(mediaRef.current?.currentTime || 0)}
              onLoadedMetadata={() => setViewerDuration(mediaRef.current?.duration || 0)}
              className={canControl ? "w-full" : "hidden"}
            />
            {!canControl && (
              <div className="space-y-2.5">
                {needsUnlock ? (
                  <button
                    type="button"
                    onClick={unlockViewerPlayback}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    <Volume2 className="size-4" />
                    برای پخش صدای همگام کلیک کنید
                  </button>
                ) : (
                  <p className="text-xs text-[var(--ink-2)]">
                    {buffering && viewerPlaying ? "در حال بافر صدا..." : viewerPlaying ? "در حال پخش همگام توسط مدرس..." : "پخش توسط مدرس متوقف شده است"}
                  </p>
                )}
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-cyan-400 transition-[width] duration-300" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-[11px] tabular-nums text-[var(--ink-3)]" dir="ltr">
                  {fmtTime(viewerTime)} / {fmtTime(viewerDuration)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
