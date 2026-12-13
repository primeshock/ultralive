"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AudioWaveform, Mic, Video, X, CheckCircle2, AlertCircle, Sparkles } from "lucide-react";
import { Toggle } from "./rail";

const PREFS_KEY = "ultra-live-audio-prefs";
const DEFAULT_AUDIO_PREFS = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
};

export function getAudioPrefs() {
  if (typeof window === "undefined") return { ...DEFAULT_AUDIO_PREFS };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    return {
      noiseSuppression: raw?.noiseSuppression !== false,
      echoCancellation: raw?.echoCancellation !== false,
      autoGainControl: raw?.autoGainControl !== false,
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

function saveAudioPrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}

/**
 * In-class Audio/Video Diagnostics & Voice Enhancement modal.
 * Unified with the Class Settings popover design language (`room-float`, `Toggle`, clean `rounded-xl` rows).
 */
export function DeviceTestModal({ open, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(0);
  const audioCtxRef = useRef(null);

  const [mics, setMics] = useState([]);
  const [cams, setCams] = useState([]);
  const [micId, setMicId] = useState("");
  const [camId, setCamId] = useState("");
  const [micActive, setMicActive] = useState(false);
  const [camActive, setCamActive] = useState(false);
  const [level, setLevel] = useState(0);
  const [prefs, setPrefs] = useState(getAudioPrefs);
  const [error, setError] = useState("");

  function stopStreamsOnly() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function stopAll() {
    stopStreamsOnly();
    setMicActive(false);
    setCamActive(false);
    setLevel(0);
  }

  function handleClose() {
    stopAll();
    onClose?.();
  }

  function updatePref(key, value) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    saveAudioPrefs(next);
    if (micActive) void testMic(micId, next);
  }

  useEffect(() => {
    if (!open) {
      stopStreamsOnly();
      return undefined;
    }
    navigator.mediaDevices?.enumerateDevices?.().then((list) => {
      setMics(list.filter((d) => d.kind === "audioinput"));
      setCams(list.filter((d) => d.kind === "videoinput"));
    }).catch(() => {});
    return () => stopStreamsOnly();
  }, [open]);

  async function testMic(selectedId = micId, activePrefs = prefs) {
    setError("");
    stopAll();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedId ? { deviceId: { exact: selectedId } } : {}),
          noiseSuppression: activePrefs.noiseSuppression,
          echoCancellation: activePrefs.echoCancellation,
          autoGainControl: activePrefs.autoGainControl,
        },
        video: false,
      });
      streamRef.current = stream;
      setMicActive(true);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.45;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const timeData = new Uint8Array(analyser.fftSize);
      let smooth = 0;
      const loop = () => {
        analyser.getByteTimeDomainData(timeData);
        let sum = 0;
        let peak = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const v = Math.abs((timeData[i] - 128) / 128);
          sum += v * v;
          if (v > peak) peak = v;
        }
        const rms = Math.sqrt(sum / timeData.length);
        // High-sensitivity non-linear curve so normal speech moves the meter vividly
        const raw = Math.max(rms * 16, peak * 4.5);
        const pct = Math.min(100, Math.round(Math.pow(Math.min(1, raw), 0.58) * 100));
        smooth = pct > smooth ? pct : Math.round(smooth * 0.82 + pct * 0.18);
        setLevel(smooth);
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();
      navigator.mediaDevices.enumerateDevices().then((list) => setMics(list.filter((d) => d.kind === "audioinput"))).catch(() => {});
    } catch (err) {
      setError(err?.name === "NotAllowedError" ? "دسترسی به میکروفون در مرورگر مسدود شده است." : "تست میکروفون انجام نشد؛ اتصال میکروفون را بررسی کنید.");
    }
  }

  async function testCam(selectedId = camId) {
    setError("");
    stopAll();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: selectedId ? { deviceId: { exact: selectedId } } : true,
        audio: false,
      });
      streamRef.current = stream;
      setCamActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      navigator.mediaDevices.enumerateDevices().then((list) => setCams(list.filter((d) => d.kind === "videoinput"))).catch(() => {});
    } catch (err) {
      setError(err?.name === "NotAllowedError" ? "دسترسی به دوربین در مرورگر مسدود شده است." : "تست دوربین انجام نشد؛ ممکن است دوربین متصل نباشد یا در برنامه دیگری باز باشد.");
    }
  }

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div dir="rtl" className="fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={handleClose}>
      <div className="room-float max-h-[88dvh] w-full max-w-[420px] overflow-y-auto rounded-2xl p-4 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between px-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <AudioWaveform className="size-4 text-[var(--accent-ink)]" />
            عیب‌یابی صدا، تصویر و بهبود صوت
          </h2>
          <button type="button" onClick={handleClose} aria-label="بستن" className="grid size-7 place-items-center rounded-lg text-[var(--ink-2)] transition hover:bg-[var(--s2)] hover:text-white"><X className="size-4" /></button>
        </div>

        {/* Built-in Noise Cancellation & Voice Enhancement */}
        <div className="mb-3">
          <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-semibold text-[var(--accent-ink)]">
            <Sparkles className="size-3.5" />بهبود کیفیت صدا
          </p>
          <Toggle checked={prefs.noiseSuppression} onChange={(v) => updatePref("noiseSuppression", v)} label="نویزکنسلینگ هوشمند" hint="حذف صدای محیط، فن و نویز پس‌زمینه" />
          <Toggle checked={prefs.echoCancellation} onChange={(v) => updatePref("echoCancellation", v)} label="حذف اکو" hint="جلوگیری از برگشت صدای کلاس به میکروفون" />
          <Toggle checked={prefs.autoGainControl} onChange={(v) => updatePref("autoGainControl", v)} label="تقویت و یکنواخت‌سازی صدا" hint="تنظیم خودکار بلندی صدا برای وضوح بیشتر" />
        </div>

        {/* Microphone Test */}
        <div className="mb-3 rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] p-3">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[13px] font-medium text-white"><Mic className="size-4 text-[var(--accent-ink)]" />تست میکروفون</span>
            <button type="button" onClick={() => (micActive ? stopAll() : void testMic())} className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${micActive ? "bg-rose-600/85 text-white hover:bg-rose-500" : "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"}`}>
              {micActive ? "توقف تست" : "شروع تست صدا"}
            </button>
          </div>
          {mics.length > 0 && (
            <select value={micId} onChange={(e) => { setMicId(e.target.value); if (micActive) void testMic(e.target.value); }} className="mb-2.5 h-9 w-full rounded-xl border border-[var(--line-strong)] bg-[var(--s1)] px-3 text-xs text-white outline-none focus:border-[var(--accent)]">
              <option value="">میکروفون پیش‌فرض سیستم</option>
              {mics.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `میکروفون ${i + 1}`}</option>)}
            </select>
          )}
          <div className="flex items-center gap-2.5">
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--s1)]">
              <div className={`h-full rounded-full transition-[width] duration-75 ${level > 75 ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${level}%` }} />
            </div>
            <span className="w-9 text-left font-mono text-xs tabular-nums text-[var(--ink-2)]" dir="ltr">{level}%</span>
          </div>
          {micActive && <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-300"><CheckCircle2 className="size-3.5 shrink-0" />صدای شما به‌صورت محلی دریافت می‌شود.</p>}
        </div>

        {/* Camera Test */}
        <div className="rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] p-3">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[13px] font-medium text-white"><Video className="size-4 text-[var(--accent-ink)]" />تست دوربین</span>
            <button type="button" onClick={() => (camActive ? stopAll() : void testCam())} className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${camActive ? "bg-rose-600/85 text-white hover:bg-rose-500" : "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"}`}>
              {camActive ? "توقف دوربین" : "پیش‌نمایش دوربین"}
            </button>
          </div>
          {cams.length > 0 && (
            <select value={camId} onChange={(e) => { setCamId(e.target.value); if (camActive) void testCam(e.target.value); }} className="mb-2.5 h-9 w-full rounded-xl border border-[var(--line-strong)] bg-[var(--s1)] px-3 text-xs text-white outline-none focus:border-[var(--accent)]">
              <option value="">دوربین پیش‌فرض سیستم</option>
              {cams.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `دوربین ${i + 1}`}</option>)}
            </select>
          )}
          <div className={`relative overflow-hidden rounded-xl bg-black/75 ${camActive ? "aspect-video" : "grid h-24 place-items-center text-xs text-[var(--ink-3)]"}`}>
            <video ref={videoRef} muted playsInline className={camActive ? "size-full object-cover" : "hidden"} />
            {!camActive && <span>پیش‌نمایش دوربین فقط برای شما نمایش داده می‌شود</span>}
          </div>
        </div>

        {error && <p className="mt-3 flex items-center gap-2 rounded-xl bg-rose-500/15 px-3 py-2.5 text-xs text-rose-200"><AlertCircle className="size-4 shrink-0" />{error}</p>}
      </div>
    </div>,
    document.body
  );
}
