"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mic, Video, X, CheckCircle2, AlertCircle } from "lucide-react";

/**
 * Optional, on-demand in-class Microphone & Camera test modal.
 * Never blocks joining; cleans up all local preview tracks immediately on close.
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

  async function testMic(selectedId = micId) {
    setError("");
    stopAll();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedId ? { deviceId: { exact: selectedId } } : true,
        video: false,
      });
      streamRef.current = stream;
      setMicActive(true);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setLevel(Math.min(100, Math.round(rms * 350)));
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
      <div className="room-float w-full max-w-md space-y-4 rounded-2xl p-5 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2.5">
          <h2 className="text-sm font-semibold">تست اختیاری میکروفون و دوربین</h2>
          <button type="button" onClick={handleClose} aria-label="بستن" className="grid size-7 place-items-center rounded-lg hover:bg-[var(--s2)]"><X className="size-4" /></button>
        </div>

        <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--s1)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium"><Mic className="size-3.5 text-[var(--accent-ink)]" />تست میکروفون</span>
            <button type="button" onClick={() => (micActive ? stopAll() : void testMic())} className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
              {micActive ? "توقف تست" : "شروع تست صدا"}
            </button>
          </div>
          {mics.length > 0 && (
            <select value={micId} onChange={(e) => { setMicId(e.target.value); if (micActive) void testMic(e.target.value); }} className="h-8 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--ground)] px-2 text-xs text-white">
              <option value="">میکروفون پیش‌فرض سیستم</option>
              {mics.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `میکروفون ${i + 1}`}</option>)}
            </select>
          )}
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--s2)]">
            <div className="h-full rounded-full bg-emerald-400 transition-[width] duration-75" style={{ width: `${level}%` }} />
          </div>
          {micActive && <p className="flex items-center gap-1 text-[11px] text-emerald-300"><CheckCircle2 className="size-3.5" />میکروفون فعال است؛ صحبت کنید تا نوار صدا حرکت کند.</p>}
        </div>

        <div className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--s1)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium"><Video className="size-3.5 text-[var(--accent-ink)]" />تست دوربین</span>
            <button type="button" onClick={() => (camActive ? stopAll() : void testCam())} className="rounded-lg bg-[var(--accent)] px-3 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
              {camActive ? "توقف دوربین" : "پیش‌نمایش دوربین"}
            </button>
          </div>
          {cams.length > 0 && (
            <select value={camId} onChange={(e) => { setCamId(e.target.value); if (camActive) void testCam(e.target.value); }} className="h-8 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--ground)] px-2 text-xs text-white">
              <option value="">دوربین پیش‌فرض سیستم</option>
              {cams.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `دوربین ${i + 1}`}</option>)}
            </select>
          )}
          <div className={`relative overflow-hidden rounded-lg bg-black ${camActive ? "aspect-video" : "grid h-24 place-items-center text-xs text-[var(--ink-3)]"}`}>
            <video ref={videoRef} muted playsInline className={camActive ? "size-full object-cover" : "hidden"} />
            {!camActive && <span>برای بررسی تصویر، روی «پیش‌نمایش دوربین» بزنید</span>}
          </div>
        </div>

        {error && <p className="flex items-center gap-1.5 rounded-lg bg-rose-500/15 p-2.5 text-xs text-rose-200"><AlertCircle className="size-4 shrink-0" />{error}</p>}

        <p className="text-[11px] text-[var(--ink-3)]">این تست کاملاً محلی است و صدا یا تصویر شما برای دیگران ارسال نمی‌شود.</p>
      </div>
    </div>,
    document.body
  );
}
