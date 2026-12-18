"use client";

import { useEffect, useRef, useState } from "react";
import { FlipHorizontal2, Mic, MicOff, Hand, Signal, VideoOff } from "lucide-react";

export function initials(name = "") {
  return (name.trim()[0] || "؟").toUpperCase();
}

export function trackOf(participant, source) {
  const publication = participant.getTrackPublication?.(source);
  return publication && !publication.isMuted && publication.track ? publication.track : null;
}

export function VideoSurface({ track, className = "", mirror = false, zoom = false, fit = "cover" }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return undefined;
    track.attach(el);
    return () => { track.detach(el); };
  }, [track]);
  const transforms = [];
  if (mirror) transforms.push("scaleX(-1)");
  if (zoom) transforms.push("scale(1.06)");
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      style={transforms.length ? { transform: transforms.join(" ") } : undefined}
      className={`absolute inset-0 h-full w-full ${fit === "contain" ? "object-contain" : "object-cover"} ${className}`}
    />
  );
}

function AudioEl({ track, muted = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return undefined;
    track.attach(el);
    el.muted = Boolean(muted);
    el.volume = 1;
    if (!muted) {
      const playPromise = el.play?.();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {});
      }
    }
    return () => { track.detach(el); };
  }, [track]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = Boolean(muted);
    if (!muted) {
      const playPromise = el.play?.();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {});
      }
    }
  }, [muted]);

  return <audio ref={ref} autoPlay playsInline muted={muted} />;
}

// Plays every remote microphone / screen-share audio track. Local tracks are never played back.
export function AudioSink({ participants, muted = false }) {
  return (
    <div hidden>
      {participants.filter((p) => !p.isLocal).flatMap((p) => ["microphone", "screen_share_audio"].map((source) => {
        const track = trackOf(p, source);
        return track ? <AudioEl key={`${p.identity}-${source}-${track.sid || "t"}`} track={track} muted={muted} /> : null;
      }))}
    </div>
  );
}

export function ParticipantTile({ participant, onClick, onCloseCamera, active, compact = false, zoom = false, fill = false }) {
  const [mirrorLocal, setMirrorLocal] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return localStorage.getItem("ul_cam_mirror") === "1"; } catch { return false; }
  });
  const camera = trackOf(participant, "camera");
  const micOn = Boolean(trackOf(participant, "microphone"));
  const hand = participant.attributes?.hand === "1";
  const staff = participant.identity.startsWith("staff:");
  const toggleMirror = (e) => {
    e.stopPropagation();
    setMirrorLocal((cur) => {
      const next = !cur;
      try { localStorage.setItem("ul_cam_mirror", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  };
  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      className={`group relative isolate w-full overflow-hidden rounded-2xl border bg-[var(--s1)] text-right transition ${fill ? "h-full min-h-[160px]" : "aspect-video"} ${participant.isSpeaking ? "border-cyan-300/80 ring-2 ring-cyan-300/40" : "border-[var(--line)] hover:border-white/30"} ${active ? "ring-2 ring-[var(--accent-ink)]" : ""}`}
    >
      {camera ? (
        <VideoSurface track={camera} mirror={participant.isLocal ? mirrorLocal : false} zoom={zoom} />
      ) : (
        <div className="grid h-full w-full place-items-center bg-[var(--s1)]">
          <span className={`grid place-items-center rounded-full bg-[var(--s2)] font-semibold text-[var(--ink)] ring-1 ring-white/15 ${compact ? "size-10 text-base" : "size-16 text-2xl"}`}>{initials(participant.name)}</span>
        </div>
      )}
      {participant.isLocal && camera && (
        <button
          type="button"
          onClick={toggleMirror}
          title={mirrorLocal ? "غیرفعال کردن حالت آینه‌ای دوربین" : "قرینه / آینه‌ای کردن دوربین"}
          aria-label="قرینه کردن دوربین"
          className="absolute left-2 top-2 z-20 flex items-center gap-1 rounded-lg border border-white/20 bg-slate-950/75 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg backdrop-blur-md transition hover:bg-slate-900 group-hover:opacity-100 max-md:opacity-100"
        >
          <FlipHorizontal2 className="size-3.5" />
          {!compact && <span>{mirrorLocal ? "عادی" : "قرینه"}</span>}
        </button>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent taste-skill-ignore px-3 pb-2 pt-6">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-white">
          {micOn ? <Mic className="size-3.5 shrink-0 text-emerald-300" /> : <MicOff className="size-3.5 shrink-0 text-rose-300" />}
          <span className="truncate">{participant.name || participant.identity}{participant.isLocal ? " (شما)" : ""}</span>
        </span>
        {staff && <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] text-[var(--accent-ink)]">مدیر</span>}
      </div>
      {onCloseCamera && camera && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onCloseCamera(); }}
          title="بستن دوربین این فرد"
          aria-label="بستن دوربین این فرد"
          className="absolute left-2 top-2 z-20 flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-600/85 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg backdrop-blur-md transition hover:bg-rose-500 group-hover:opacity-100 max-md:opacity-100"
        >
          <VideoOff className="size-3.5" />
          {!compact && <span>بستن دوربین</span>}
        </button>
      )}
      {hand && !onCloseCamera && <span className="absolute left-2 top-2 grid size-8 place-items-center rounded-full bg-amber-400 text-slate-900"><Hand className="size-4" /></span>}
      {participant.connectionQuality === "poor" && <Signal className="absolute right-2 top-2 size-4 text-amber-300" />}
    </div>
  );
}
