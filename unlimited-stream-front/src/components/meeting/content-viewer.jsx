"use client";

import { useEffect, useRef, useState } from "react";
import { Music, Pause, Play, Volume2 } from "lucide-react";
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
 * - Viewers cannot play/pause/seek; they see a clean read-only synced player.
 */
export function ContentViewer({ content, canControl = false, mediaSync = null, onMediaControl, speakerMuted = false }) {
  const src = `${API_URL}${content.url}`;
  const mime = content.mime || "";
  const isVideo = mime.startsWith("video/");
  const isAudio = mime.startsWith("audio/");
  const isMedia = isVideo || isAudio;

  const mediaRef = useRef(null);
  const lastSyncRef = useRef(null);
  const [viewerPlaying, setViewerPlaying] = useState(false);
  const [viewerTime, setViewerTime] = useState(0);
  const [viewerDuration, setViewerDuration] = useState(0);
  const [needsUnlock, setNeedsUnlock] = useState(false);

  // Sync mute state with the participant's global "بستن صدای کلاس" toggle
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    el.muted = Boolean(speakerMuted);
  }, [speakerMuted, content.id]);

  // Host: emit periodic lightweight heartbeat while playing so late joiners and drifting clients stay aligned
  useEffect(() => {
    if (!canControl || !isMedia || !onMediaControl) return undefined;
    const id = setInterval(() => {
      const el = mediaRef.current;
      if (!el || el.paused) return;
      onMediaControl({ fileId: content.id, playing: true, currentTime: el.currentTime || 0, persist: false });
    }, 3000);
    return () => clearInterval(id);
  }, [canControl, isMedia, content.id, onMediaControl]);

  // Viewer: apply authoritative host playback state (play / pause / seek / drift correction)
  useEffect(() => {
    if (canControl || !isMedia || !mediaSync) return;
    if (mediaSync.fileId && String(mediaSync.fileId) !== String(content.id)) return;
    lastSyncRef.current = mediaSync;

    const el = mediaRef.current;
    if (!el) return;

    const elapsedSec = mediaSync.playing && mediaSync.receivedAt
      ? Math.max(0, (Date.now() - mediaSync.receivedAt) / 1000)
      : 0;
    const targetTime = Math.max(0, (Number(mediaSync.currentTime) || 0) + elapsedSec);

    const applyPlayback = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        const clamped = Math.min(targetTime, Math.max(0, el.duration - 0.1));
        if (Math.abs((el.currentTime || 0) - clamped) > 0.65) {
          try { el.currentTime = clamped; } catch { /* ignore */ }
        }
      } else if (Math.abs((el.currentTime || 0) - targetTime) > 0.65) {
        try { el.currentTime = targetTime; } catch { /* ignore */ }
      }

      if (mediaSync.playing) {
        el.muted = Boolean(speakerMuted);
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
      } else {
        el.pause?.();
        setNeedsUnlock(false);
        setViewerPlaying(false);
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

  const emitHostState = (playing, persist = true) => {
    if (!canControl || !onMediaControl) return;
    const el = mediaRef.current;
    onMediaControl({
      fileId: content.id,
      playing: Boolean(playing),
      currentTime: el ? (el.currentTime || 0) : 0,
      persist,
    });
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
              controls={canControl}
              controlsList="nofullscreen noremoteplayback nodownload"
              disablePictureInPicture={!canControl}
              playsInline
              onPlay={canControl ? () => emitHostState(true, true) : undefined}
              onPause={canControl ? () => emitHostState(false, true) : undefined}
              onSeeked={canControl ? () => emitHostState(!mediaRef.current?.paused, true) : undefined}
              onEnded={canControl ? () => emitHostState(false, true) : undefined}
              onTimeUpdate={() => setViewerTime(mediaRef.current?.currentTime || 0)}
              onLoadedMetadata={() => setViewerDuration(mediaRef.current?.duration || 0)}
              onContextMenu={!canControl ? (e) => e.preventDefault() : undefined}
              className={`max-h-full max-w-full rounded-md bg-black object-contain ${!canControl ? "pointer-events-none select-none" : ""}`}
            />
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
                {viewerPlaying ? "در حال پخش توسط مدرس" : "متوقف شده"}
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
              <Music className={`size-7 ${viewerPlaying ? "animate-pulse" : ""}`} />
            </div>
            <p className="truncate text-sm font-semibold text-white">{content.name}</p>
            <audio
              ref={mediaRef}
              src={src}
              controls={canControl}
              controlsList="nodownload noremoteplayback"
              onPlay={canControl ? () => { setViewerPlaying(true); emitHostState(true, true); } : undefined}
              onPause={canControl ? () => { setViewerPlaying(false); emitHostState(false, true); } : undefined}
              onSeeked={canControl ? () => emitHostState(!mediaRef.current?.paused, true) : undefined}
              onEnded={canControl ? () => { setViewerPlaying(false); emitHostState(false, true); } : undefined}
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
                    {viewerPlaying ? "در حال پخش همگام توسط مدرس..." : "پخش توسط مدرس متوقف شده است"}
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
