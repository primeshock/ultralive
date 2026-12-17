"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pencil, Highlighter, Eraser, Minus, Square, Circle, MoveUpRight, Type, Hand, MousePointer2, Crosshair, ChevronRight, ChevronLeft, Plus, ZoomIn, ZoomOut, RotateCcw, Link2, Expand, Shrink } from "lucide-react";
import { api, API_URL } from "@/lib/api";
import { useBoardVersion } from "./board-store";
import { StagePanelContext } from "./stage";

const BASE_W = 1600;
const MAX_Z = 5;
const COLORS = ["#111827", "#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ffffff"]; // taste-skill-ignore (pen colours are user data)
const WIDTHS = [3, 6, 12];
const TOOLS = [
  ["pointer", Crosshair, "پوینتر لیزری"], ["select", MousePointer2, "انتخاب و جابه‌جایی"], ["pan", Hand, "جابه‌جایی صفحه"], ["pen", Pencil, "قلم"], ["hl", Highlighter, "هایلایت"], ["eraser", Eraser, "پاک‌کن"],
  ["line", Minus, "خط"], ["rect", Square, "مستطیل"], ["ellipse", Circle, "بیضی"], ["arrow", MoveUpRight, "فلش"], ["text", Type, "متن"],
];

// Fetch PDF with credentials as Uint8Array + streaming progress so it loads fast and reliably
// behind any proxy/TLS/HTTP2 setup without stalling on broken range headers.
const pdfCache = new Map();
export async function loadPdf(url, onProgress) {
  if (!pdfCache.has(url)) {
    const promise = (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const res = await fetch(`${API_URL}${url}`, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get("content-length") || 0);
      let data;
      if (res.body && typeof res.body.getReader === "function" && total > 0) {
        const reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          onProgress?.(Math.min(99, Math.round((loaded / total) * 100)));
        }
        data = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          data.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        data = new Uint8Array(await res.arrayBuffer());
      }
      onProgress?.(100);
      return pdfjs.getDocument({ data, isEvalSupported: false }).promise;
    })().catch((err) => {
      pdfCache.delete(url);
      throw err;
    });
    pdfCache.set(url, promise);
  }
  return pdfCache.get(url);
}

function drawStroke(ctx, s, W, H) {
  const pts = s.p.map(([x, y]) => [x * W, y * H]);
  if (!pts.length) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
  ctx.lineWidth = s.t === "hl" ? s.w * 3.5 : s.w;
  if (s.t === "hl") ctx.globalAlpha = 0.35;
  if (s.t === "text") {
    ctx.font = `${Math.round(s.w * 6 + 14)}px Vazirmatn, Tahoma, sans-serif`;
    ctx.textBaseline = "top"; ctx.direction = "rtl"; ctx.textAlign = "right";
    s.s.split("\n").forEach((line, i) => ctx.fillText(line, pts[0][0], pts[0][1] + i * (s.w * 6 + 20)));
  } else if (s.t === "pen" || s.t === "hl") {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
    ctx.stroke();
  } else if (pts.length > 1) {
    const [[x1, y1], [x2, y2]] = [pts[0], pts[pts.length - 1]];
    ctx.beginPath();
    if (s.t === "line" || s.t === "arrow") {
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      if (s.t === "arrow") {
        const a = Math.atan2(y2 - y1, x2 - x1), h = 16 + s.w * 2;
        ctx.moveTo(x2, y2); ctx.lineTo(x2 - h * Math.cos(a - 0.45), y2 - h * Math.sin(a - 0.45));
        ctx.moveTo(x2, y2); ctx.lineTo(x2 - h * Math.cos(a + 0.45), y2 - h * Math.sin(a + 0.45));
      }
    } else if (s.t === "rect") ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    else ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function strokeBounds(s, ratio) {
  if (!s?.p?.length) return null;
  if (s.t === "text") {
    const [x, y] = s.p[0];
    const fontPx = Math.round((s.w || 3) * 6 + 14);
    const lines = String(s.s || "").split("\n");
    const maxChars = Math.max(2, ...lines.map((l) => l.length));
    const estW = Math.min(0.65, Math.max(0.06, (maxChars * fontPx * 0.58) / BASE_W));
    const estH = Math.max(0.035, (lines.length * (fontPx + 6)) / (BASE_W * ratio));
    // Text is drawn RTL with textAlign='right', so anchor x is the right edge
    return { minX: Math.max(0, x - estW), maxX: x, minY: y, maxY: Math.min(1, y + estH) };
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of s.p) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, maxX, minY, maxY };
}

function drawSelectionBox(ctx, s, W, H, ratio) {
  const b = strokeBounds(s, ratio);
  if (!b) return;
  const pad = 8;
  const x = b.minX * W - pad;
  const y = b.minY * H - pad;
  const w = Math.max(18, (b.maxX - b.minX) * W + pad * 2);
  const h = Math.max(18, (b.maxY - b.minY) * H + pad * 2);
  ctx.save();
  ctx.strokeStyle = "#0ea5e9";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 5]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff";
  for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    ctx.beginPath();
    ctx.rect(cx - 5, cy - 5, 10, 10);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function hitHandle(s, [px, py], ratio) {
  const b = strokeBounds(s, ratio);
  if (!b) return null;
  const padX = 8 / BASE_W;
  const padY = 8 / (BASE_W * ratio);
  const corners = [
    ["nw", b.minX - padX, b.minY - padY],
    ["ne", b.maxX + padX, b.minY - padY],
    ["sw", b.minX - padX, b.maxY + padY],
    ["se", b.maxX + padX, b.maxY + padY],
  ];
  const r = 0.024;
  for (const [name, cx, cy] of corners) {
    if (Math.hypot(px - cx, py - cy) <= r) return name;
  }
  return null;
}

function pointInBounds(s, [px, py], ratio, margin = 0.015) {
  const b = strokeBounds(s, ratio);
  if (!b) return false;
  return px >= b.minX - margin && px <= b.maxX + margin && py >= b.minY - margin && py <= b.maxY + margin;
}

function resizeStroke(orig, handle, [px, py], ratio) {
  const b = strokeBounds(orig, ratio);
  if (!b) return orig;
  const clamp01 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;

  if (orig.t === "text") {
    const oldH = Math.max(0.03, b.maxY - b.minY);
    const anchorY = handle.startsWith("n") ? b.maxY : b.minY;
    const nextH = Math.max(0.02, Math.abs(py - anchorY));
    const scale = nextH / oldH;
    const nextW = Math.max(1, Math.min(20, Math.round((orig.w || 3) * scale * 10) / 10));
    const nextX = handle.endsWith("e") ? clamp01(px) : orig.p[0][0];
    const nextY = handle.startsWith("n") ? clamp01(py) : orig.p[0][1];
    return { ...orig, w: nextW, p: [[nextX, nextY]] };
  }

  const minSize = 0.015;
  let newMinX = b.minX;
  let newMaxX = b.maxX;
  let newMinY = b.minY;
  let newMaxY = b.maxY;

  if (handle.includes("w")) newMinX = Math.min(b.maxX - minSize, Math.max(0, px));
  if (handle.includes("e")) newMaxX = Math.max(b.minX + minSize, Math.min(1, px));
  if (handle.includes("n")) newMinY = Math.min(b.maxY - minSize, Math.max(0, py));
  if (handle.includes("s")) newMaxY = Math.max(b.minY + minSize, Math.min(1, py));

  const oldW = b.maxX - b.minX;
  const oldH = b.maxY - b.minY;
  const newW = newMaxX - newMinX;
  const newH = newMaxY - newMinY;

  return {
    ...orig,
    p: orig.p.map(([x, y]) => [
      clamp01(oldW > 1e-5 ? newMinX + ((x - b.minX) / oldW) * newW : newMinX),
      clamp01(oldH > 1e-5 ? newMinY + ((y - b.minY) / oldH) * newH : newMinY),
    ]),
  };
}

function translateStroke(s, dx, dy) {
  return {
    ...s,
    p: s.p.map(([x, y]) => [
      Math.round(Math.min(1, Math.max(0, x + dx)) * 10000) / 10000,
      Math.round(Math.min(1, Math.max(0, y + dy)) * 10000) / 10000,
    ]),
  };
}

function hit(s, [px, py], r, ratio = 9 / 16) {
  if (s.t === "text") {
    const b = strokeBounds(s, ratio);
    if (!b) return false;
    return px >= b.minX - r && px <= b.maxX + r && py >= b.minY - r && py <= b.maxY + r;
  }
  if (s.t === "rect" || s.t === "ellipse") {
    const xs = s.p.map((p) => p[0]), ys = s.p.map((p) => p[1]);
    return px >= Math.min(...xs) - r && px <= Math.max(...xs) + r && py >= Math.min(...ys) - r && py <= Math.max(...ys) + r;
  }
  return s.p.some(([x, y], i) => {
    const near = Math.hypot(x - px, y - py) < r;
    if (near || i === 0) return near;
    const [ax, ay] = s.p[i - 1], dx = x - ax, dy = y - ay, len = dx * dx + dy * dy || 1e-9;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
    return Math.hypot(ax + t * dx - px, ay + t * dy - py) < r;
  });
}

const clampZ = (z) => Math.min(MAX_Z, Math.max(1, z));

/**
 * One drawing surface: blank board or a single PDF page, with live shared annotations,
 * zoom + drag-to-pan (mouse, touch, pinch) for everybody, and an optional "follow presenter" view.
 */
export function AnnotatedSurface({ store, channel, boardKey, pdf, pdfProgress = 0, canDraw, publish, pager, ink, registerActions, onActivate, remoteView, remotePointer }) {
  const box = useRef(null), baseRef = useRef(null), inkRef = useRef(null), saveTimer = useRef(null), mine = useRef([]);
  const pointers = useRef(new Map()), gesture = useRef(null), lastSent = useRef(0), pointerSent = useRef(0), liveSent = useRef(0);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const [pdfRatio, setRatio] = useState(9 / 16);
  const ratio = pdf ? pdfRatio : 9 / 16;
  const [draft, setDraft] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [dragStroke, setDragStroke] = useState(null);
  const [hoverCursor, setHoverCursor] = useState("cursor-default");
  const [textEditor, setTextEditor] = useState(null); // { id: string | null, x, y, value, color, width }
  const textInputRef = useRef(null);
  const textOpenedAt = useRef(0);
  const lastTap = useRef({ id: null, at: 0 });
  const [localPointer, setLocalPointer] = useState(null);
  const [own, setOwn] = useState({ z: 1, cx: 0.5, cy: 0.5, ts: 0 }); // own view: zoom + centre + timestamp
  const stagePanel = useContext(StagePanelContext);
  const version = useBoardVersion(store);
  const { tool, color, width } = ink || { tool: "pen", color: "#ef4444", width: WIDTHS[0] };

  // Soft-sync zoom/pan: presenter's latest zoom automatically applies, while each viewer can still
  // freely zoom/pan afterwards on their own device (until the presenter changes zoom again).
  const fit = vp.w ? (() => { const w = Math.min(vp.w, vp.h / ratio); return { w: Math.floor(w), h: Math.floor(w * ratio) }; })() : { w: 0, h: 0 };
  const useRemoteView = !canDraw && Boolean(remoteView && remoteView.key === boardKey && (remoteView.receivedAt || 0) > own.ts);
  const view = useRemoteView ? { z: remoteView.z, cx: remoteView.cx, cy: remoteView.cy } : own;
  const z = clampZ(view.z);
  const W = fit.w * z, H = fit.h * z;
  // translate so that (cx, cy) sits at the viewport centre, never letting the page leave the box
  const place = (len, vlen, c) => (len <= vlen ? (vlen - len) / 2 : Math.min(0, Math.max(vlen - len, vlen / 2 - c * len)));
  const tx = place(W, vp.w, view.cx), ty = place(H, vp.h, view.cy);

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setVp({ w: Math.max(0, el.clientWidth), h: Math.max(0, el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // pixel size of the canvases: cap DPR at 1.5 for crisp + 2x faster PDF rendering on phones/high-DPI screens
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
  const renderZ = Math.ceil(z * 4) / 4;
  const pxW = Math.max(1, Math.min(Math.round(fit.w * renderZ * dpr), 4096));
  const pxH = Math.max(1, Math.round(pxW * ratio));

  // base layer: PDF page or paper
  useEffect(() => {
    let cancelled = false;
    let renderTask = null;
    const base = baseRef.current;
    if (!base || !fit.w) return undefined;
    base.width = pxW; base.height = pxH;
    const ctx = base.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pxW, pxH);
    if (!pdf?.doc) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, pxW, pxH);
      return undefined;
    }
    pdf.doc.getPage(pdf.page).then((page) => {
      if (cancelled) return;
      const vpt = page.getViewport({ scale: 1 });
      const nextRatio = vpt.height / vpt.width;
      if (Math.abs(nextRatio - ratio) > 0.001) { setRatio(nextRatio); return; }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, pxW, pxH);
      renderTask = page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: pxW / vpt.width }), canvas: base });
      renderTask.promise.then(() => {
        // Prefetch next PDF page in background so page turns feel instant
        if (!cancelled && pdf.page < pdf.doc.numPages) {
          pdf.doc.getPage(pdf.page + 1).catch(() => {});
        }
      }).catch(() => {});
    }).catch(() => {});
    return () => {
      cancelled = true;
      try { renderTask?.cancel(); } catch { /* ignore */ }
    };
  }, [pdf?.doc, pdf?.page, pxW, pxH, ratio, fit.w]); // eslint-disable-line react-hooks/exhaustive-deps

  // load persisted strokes once per key
  useEffect(() => {
    if (store.isLoaded(boardKey)) return;
    api.meetingBoardGet(channel, boardKey).then((r) => store.markLoaded(boardKey, r.strokes || [])).catch(() => store.markLoaded(boardKey, []));
  }, [store, channel, boardKey]);

  // ink layer
  useEffect(() => {
    const el = inkRef.current;
    if (!el || !fit.w) return;
    el.width = pxW; el.height = pxH;
    const ctx = el.getContext("2d");
    ctx.setTransform(pxW / BASE_W, 0, 0, pxW / BASE_W, 0, 0);
    const Hh = BASE_W * ratio;
    const strokes = store.get(boardKey);
    for (const s of strokes) {
      if (dragStroke && s.id === dragStroke.id) continue;
      if (textEditor?.id && s.id === textEditor.id) continue;
      drawStroke(ctx, s, BASE_W, Hh);
    }
    for (const s of store.getLive(boardKey)) drawStroke(ctx, s, BASE_W, Hh);
    if (dragStroke) drawStroke(ctx, dragStroke, BASE_W, Hh);
    if (draft) drawStroke(ctx, draft, BASE_W, Hh);
    const activeSelected = tool === "select" ? selectedId : null;
    if (canDraw && activeSelected) {
      const targetStroke = (dragStroke && dragStroke.id === activeSelected)
        ? dragStroke
        : strokes.find((s) => s.id === activeSelected);
      if (targetStroke) drawSelectionBox(ctx, targetStroke, BASE_W, Hh, ratio);
    }
  }, [store, boardKey, pxW, pxH, ratio, draft, dragStroke, textEditor, selectedId, tool, canDraw, version, fit.w]);

  useEffect(() => {
    if (!textEditor) return undefined;
    const raf = requestAnimationFrame(() => {
      if (textInputRef.current) {
        textInputRef.current.focus();
        const len = textInputRef.current.value.length;
        textInputRef.current.setSelectionRange(len, len);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [textEditor?.id, textEditor?.x, textEditor?.y]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(() => {
    if (!canDraw) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => api.meetingBoardSave(channel, boardKey, store.get(boardKey)).catch(() => {}), 1200);
  }, [canDraw, channel, boardKey, store]);
  useEffect(() => () => clearTimeout(saveTimer.current), [boardKey]);

  const norm = (e) => { const r = inkRef.current.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const fire = useCallback((message, opts) => { publish?.({ ...message, key: boardKey }, opts); }, [publish, boardKey]);

  useEffect(() => {
    if (!canDraw || tool !== "select" || !selectedId || textEditor) return undefined;
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        store.remove(boardKey, [selectedId]);
        fire({ type: "wb-del", ids: [selectedId] });
        setSelectedId(null);
        save();
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canDraw, tool, selectedId, textEditor, store, boardKey, fire, save]);

  // ---- view changes (zoom / pan). Presenter's changes soft-sync to viewers; viewers can adjust freely anytime.
  const commitView = useCallback((next) => {
    const nz = clampZ(next.z);
    const nextView = { z: nz, cx: Math.min(1, Math.max(0, next.cx)), cy: Math.min(1, Math.max(0, next.cy)) };
    setOwn({ ...nextView, ts: Date.now() });
    if (canDraw && Date.now() - lastSent.current > 50) {
      lastSent.current = Date.now();
      publish?.({ type: "wb-view", key: boardKey, ...nextView }, { reliable: false });
    }
  }, [canDraw, publish, boardKey]);
  const zoomAt = (factor, px, py) => {
    const nz = clampZ(z * factor);
    if (nz === z) return;
    // keep the point under the cursor fixed
    const ax = px === undefined ? 0.5 : (px - tx) / W, ay = py === undefined ? 0.5 : (py - ty) / H;
    const sx = px === undefined ? vp.w / 2 : px, sy = py === undefined ? vp.h / 2 : py;
    const nW = fit.w * nz, nH = fit.h * nz;
    commitView({ z: nz, cx: ax + (nW > vp.w ? (vp.w / 2 - sx) / nW : 0), cy: ay + (nH > vp.h ? (vp.h / 2 - sy) / nH : 0) });
  };

  useEffect(() => { // ctrl/cmd + wheel zooms at the cursor; plain wheel pans a zoomed page
    const el = box.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey) && z <= 1) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
      else commitView({ z, cx: view.cx + e.deltaX / W, cy: view.cy + e.deltaY / H });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function erase(p) {
    const ids = store.get(boardKey).filter((s) => hit(s, p, 0.02, ratio)).map((s) => s.id);
    if (!ids.length) return;
    store.remove(boardKey, ids); fire({ type: "wb-del", ids }); save();
  }

  function commitTextEditor(editor) {
    if (!editor) return;
    const trimmed = String(editor.value || "").trim().slice(0, 300);
    setTextEditor(null);
    if (!trimmed) {
      if (editor.id) {
        store.remove(boardKey, [editor.id]);
        fire({ type: "wb-del", ids: [editor.id] });
        setSelectedId((cur) => (cur === editor.id ? null : cur));
        save();
      }
      return;
    }
    const stroke = {
      id: editor.id || crypto.randomUUID(),
      t: "text",
      c: editor.color,
      w: editor.width,
      p: [[Math.round(editor.x * 10000) / 10000, Math.round(editor.y * 10000) / 10000]],
      s: trimmed,
    };
    if (editor.id) {
      store.update(boardKey, stroke);
      fire({ type: "wb-update", stroke });
      save();
    } else {
      commit(stroke);
    }
  }

  function findTopStrokeAt(p) {
    const list = store.get(boardKey);
    for (let i = list.length - 1; i >= 0; i--) {
      if (hit(list[i], p, 0.022, ratio)) return list[i];
    }
    return null;
  }

  function openTextEditorAt(editorState) {
    textOpenedAt.current = typeof performance !== "undefined" ? performance.now() : 0;
    setTextEditor(editorState);
  }

  function down(e) {
    if (textEditor) {
      commitTextEditor(textEditor);
      if (tool === "text") return;
    }
    const panning = !canDraw || tool === "pan";
    if (!panning && tool === "text") {
      // Do NOT call setPointerCapture on canvas for text tool — otherwise the pointer cycle
      // steals focus from the newly mounted <textarea> and immediately triggers onBlur.
      e.preventDefault();
      onActivate?.(boardKey);
      const p = norm(e);
      const existing = findTopStrokeAt(p);
      if (existing && existing.t === "text") {
        openTextEditorAt({ id: existing.id, x: existing.p[0][0], y: existing.p[0][1], value: existing.s || "", color: existing.c, width: existing.w });
      } else {
        openTextEditorAt({ id: null, x: Math.max(0.14, Math.min(0.97, p[0])), y: Math.max(0.02, Math.min(0.92, p[1])), value: "", color, width });
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { // pinch
      const [a, b] = [...pointers.current.values()];
      gesture.current = { type: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), z };
      setDraft(null);
      return;
    }
    if (panning) { gesture.current = { type: "pan", x: e.clientX, y: e.clientY, cx: view.cx, cy: view.cy }; return; }
    onActivate?.(boardKey);
    const p = norm(e);
    if (tool === "pointer") {
      setLocalPointer({ x: p[0], y: p[1] });
      fire({ type: "wb-pointer", x: Math.round(p[0] * 1000) / 1000, y: Math.round(p[1] * 1000) / 1000, active: true }, { reliable: false });
      return;
    }
    if (tool === "select") {
      // 1. Check if grabbing a corner resize handle of the currently selected object
      const currentSelected = selectedId ? store.get(boardKey).find((s) => s.id === selectedId) : null;
      if (currentSelected) {
        const handle = hitHandle(currentSelected, p, ratio);
        if (handle) {
          gesture.current = { type: "resize", handle, orig: currentSelected, moved: false };
          setDragStroke(currentSelected);
          return;
        }
      }
      // 2. Check if clicking an object directly OR anywhere inside the currently selected bounding box
      let found = findTopStrokeAt(p);
      if (!found && currentSelected && pointInBounds(currentSelected, p, ratio)) {
        found = currentSelected;
      }
      if (!found) {
        setSelectedId(null);
        gesture.current = null;
        return;
      }
      const tapTime = e.timeStamp || 0;
      // Double-click / double-tap an existing text element to edit it inline
      if (found.t === "text" && lastTap.current.id === found.id && tapTime - lastTap.current.at < 350) {
        lastTap.current = { id: null, at: 0 };
        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        setSelectedId(found.id);
        openTextEditorAt({ id: found.id, x: found.p[0][0], y: found.p[0][1], value: found.s || "", color: found.c, width: found.w });
        gesture.current = null;
        return;
      }
      lastTap.current = { id: found.id, at: tapTime };
      setSelectedId(found.id);
      gesture.current = { type: "move", orig: found, start: p, moved: false };
      setDragStroke(found);
      return;
    }
    if (tool === "eraser") { erase(p); setDraft({ t: "eraser-active", p: [], c: "#000", w: 1 }); return; }
    gesture.current = { type: "draw" };
    setDraft({ id: crypto.randomUUID(), t: tool, c: color, w: width, p: [p] });
  }
  function move(e) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (g?.type === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      commitView({ z: g.z * (d / (g.d || 1)), cx: view.cx, cy: view.cy });
      return;
    }
    if (g?.type === "pan") {
      commitView({ z, cx: g.cx - (e.clientX - g.x) / W, cy: g.cy - (e.clientY - g.y) / H });
      return;
    }
    if (g?.type === "resize" && canDraw) {
      const p = norm(e);
      g.moved = true;
      const resized = resizeStroke(g.orig, g.handle, p, ratio);
      setDragStroke(resized);
      const now = Date.now();
      if (now - liveSent.current > 55) {
        liveSent.current = now;
        fire({ type: "wb-live", stroke: resized }, { reliable: false });
      }
      return;
    }
    if (g?.type === "move" && canDraw) {
      const p = norm(e);
      const dx = p[0] - g.start[0];
      const dy = p[1] - g.start[1];
      if (!g.moved && Math.hypot(dx, dy) < 0.003) return;
      g.moved = true;
      const movedStroke = translateStroke(g.orig, dx, dy);
      setDragStroke(movedStroke);
      const now = Date.now();
      if (now - liveSent.current > 55) {
        liveSent.current = now;
        fire({ type: "wb-live", stroke: movedStroke }, { reliable: false });
      }
      return;
    }
    if (canDraw && tool === "select" && !g) {
      const p = norm(e);
      const currentSelected = selectedId ? store.get(boardKey).find((s) => s.id === selectedId) : null;
      if (currentSelected) {
        const handle = hitHandle(currentSelected, p, ratio);
        if (handle === "nw" || handle === "se") { setHoverCursor("cursor-nwse-resize"); return; }
        if (handle === "ne" || handle === "sw") { setHoverCursor("cursor-nesw-resize"); return; }
        if (pointInBounds(currentSelected, p, ratio)) { setHoverCursor("cursor-move"); return; }
      }
      setHoverCursor(findTopStrokeAt(p) ? "cursor-pointer" : "cursor-default");
      return;
    }
    if (canDraw && tool === "pointer") {
      const p = norm(e);
      setLocalPointer({ x: p[0], y: p[1] });
      const now = Date.now();
      if (now - pointerSent.current > 30) {
        pointerSent.current = now;
        fire({ type: "wb-pointer", x: Math.round(p[0] * 1000) / 1000, y: Math.round(p[1] * 1000) / 1000, active: true }, { reliable: false });
      }
      return;
    }
    if (!draft || !canDraw) return;
    const p = norm(e);
    if (tool === "eraser") { erase(p); return; }
    setDraft((d) => {
      if (!d) return d;
      let nextDraft;
      if (d.t === "pen" || d.t === "hl") {
        const last = d.p[d.p.length - 1];
        if (Math.hypot(last[0] - p[0], last[1] - p[1]) < 0.002) return d;
        nextDraft = { ...d, p: [...d.p, p] };
      } else {
        nextDraft = { ...d, p: [d.p[0], p] };
      }
      // Stream lightweight live stroke preview (~18fps, lossy UDP-like) so students see writing in real time
      const now = Date.now();
      if (now - liveSent.current > 55) {
        liveSent.current = now;
        const step = nextDraft.p.length > 80 ? Math.ceil(nextDraft.p.length / 80) : 1;
        const pts = nextDraft.p
          .filter((_, i) => i % step === 0 || i === nextDraft.p.length - 1)
          .map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
        fire({ type: "wb-live", stroke: { ...nextDraft, p: pts } }, { reliable: false });
      }
      return nextDraft;
    });
  }
  function up(e) {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g?.type === "pinch" || g?.type === "pan") { if (pointers.current.size === 0) gesture.current = null; return; }
    if (g?.type === "move" || g?.type === "resize") {
      gesture.current = null;
      const finalStroke = dragStroke;
      setDragStroke(null);
      if (g.moved && finalStroke) {
        store.update(boardKey, finalStroke);
        fire({ type: "wb-update", stroke: finalStroke });
        save();
      }
      return;
    }
    gesture.current = null;
    if (!draft) return;
    setDraft(null);
    if (tool === "eraser" || draft.t === "eraser-active") return;
    const step = (draft.t === "pen" || draft.t === "hl") && draft.p.length > 300 ? Math.ceil(draft.p.length / 300) : 1;
    const points = draft.p.filter((_, i) => i % step === 0 || i === draft.p.length - 1)
      .map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]);
    commit({ ...draft, p: points });
  }
  function commit(stroke) {
    store.add(boardKey, stroke); mine.current.push({ key: boardKey, id: stroke.id });
    fire({ type: "wb-add", stroke }); save();
  }
  function undo() {
    while (mine.current.length) {
      const last = mine.current.pop();
      if (last.key !== boardKey) continue;
      store.remove(boardKey, [last.id]); fire({ type: "wb-del", ids: [last.id] }); save(); return;
    }
  }
  function clearAll() { if (window.confirm("همهٔ نوشته‌های این صفحه پاک شود؟")) { store.clear(boardKey); fire({ type: "wb-clear" }); save(); } }

  useEffect(() => {
    registerActions?.(boardKey, { undo, clear: clearAll });
    return () => registerActions?.(boardKey, null);
  });

  function leavePointer() {
    if (canDraw && tool === "pointer") {
      setLocalPointer(null);
      fire({ type: "wb-pointer", active: false }, { reliable: false });
    }
  }
  const activeLaser = (tool === "pointer" && localPointer) || (remotePointer?.active && remotePointer.key === boardKey ? remotePointer : null);
  const btn = "grid size-8 shrink-0 place-items-center rounded-lg transition";
  const gbtn = "grid size-7 place-items-center rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] text-white transition hover:bg-[var(--s3)] disabled:opacity-40";
  const panCursor = !canDraw || tool === "pan" ? (z > 1 ? "cursor-grab" : "") : tool === "pointer" ? "cursor-none" : tool === "select" ? (dragStroke ? "cursor-grabbing" : hoverCursor) : tool === "text" ? "cursor-text" : "cursor-crosshair";
  return (
    <div className="relative flex h-full w-full flex-col">
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden bg-[var(--ground)]">
        {fit.w > 0 && (
          <div className="absolute left-0 top-0 will-change-transform" style={{ width: W, height: H, transform: `translate(${tx}px, ${ty}px)` }}>
            <canvas ref={baseRef} className="absolute inset-0 h-full w-full" />
            <canvas ref={inkRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leavePointer} className={`absolute inset-0 h-full w-full ${panCursor}`} style={{ touchAction: "none" }} />
            {boardKey.startsWith("file:") && !pdf?.doc && (
              <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-slate-950/35 text-xs font-medium text-white backdrop-blur-[2px]">
                {pdfProgress > 0 && pdfProgress < 100 ? `در حال دریافت فایل PDF... ${pdfProgress}٪` : "در حال بارگذاری فایل PDF..."}
              </div>
            )}
            {textEditor && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute z-30 flex flex-col items-end gap-1"
                style={{
                  left: `${textEditor.x * 100}%`,
                  top: `${textEditor.y * 100}%`,
                  transform: "translateX(-100%)",
                }}
              >
                <textarea
                  ref={textInputRef}
                  autoFocus
                  dir="rtl"
                  rows={Math.max(1, textEditor.value.split("\n").length)}
                  value={textEditor.value}
                  onChange={(e) => setTextEditor((cur) => (cur ? { ...cur, value: e.target.value.slice(0, 300) } : cur))}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setTextEditor(null);
                    } else if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      commitTextEditor(textEditor);
                    }
                  }}
                  onBlur={() => {
                    const elapsed = (typeof performance !== "undefined" ? performance.now() : 999) - textOpenedAt.current;
                    if (elapsed < 180) {
                      requestAnimationFrame(() => textInputRef.current?.focus());
                      return;
                    }
                    commitTextEditor(textEditor);
                  }}
                  placeholder="متن را بنویسید..."
                  className="min-w-[140px] max-w-[320px] resize-none overflow-hidden rounded-lg border-2 border-sky-400 bg-white/95 px-2.5 py-1.5 text-right shadow-xl outline-none"
                  style={{
                    color: textEditor.color === "#ffffff" ? "#111827" : textEditor.color,
                    fontSize: `${Math.max(13, Math.round((textEditor.width * 6 + 14) * (W / BASE_W)))}px`,
                    lineHeight: 1.25,
                    fontFamily: "Vazirmatn, Tahoma, sans-serif",
                  }}
                />
                <div className="flex items-center gap-1 rounded-md bg-slate-900/90 px-1.5 py-0.5 text-[11px] text-white shadow">
                  <button type="button" onMouseDown={(e) => { e.preventDefault(); commitTextEditor(textEditor); }} className="rounded bg-sky-500 px-2 py-0.5 font-medium hover:bg-sky-400">ثبت</button>
                  <button type="button" onMouseDown={(e) => { e.preventDefault(); setTextEditor(null); }} className="rounded px-1.5 py-0.5 text-slate-300 hover:bg-white/10">لغو</button>
                </div>
              </div>
            )}
            {activeLaser && (
              <span
                aria-hidden
                className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${activeLaser.x * 100}%`, top: `${activeLaser.y * 100}%` }}
              >
                <span className="block size-3.5 rounded-full bg-rose-500 shadow-[0_0_16px_5px_rgba(244,63,94,0.85)] ring-2 ring-white/90" />
              </span>
            )}
          </div>
        )}
        <div className="absolute bottom-2 left-2 z-10 flex items-center gap-1" dir="ltr">
          <button aria-label="کوچک‌نمایی" title="کوچک‌نمایی" onClick={() => zoomAt(1 / 1.25)} disabled={z <= 1} className={gbtn}><ZoomOut className="size-3.5" /></button>
          <span className="min-w-[38px] rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] px-1.5 py-1 text-center text-[11px] tabular-nums text-white">{Math.round(z * 100)}%</span>
          <button aria-label="بزرگ‌نمایی" title="بزرگ‌نمایی" onClick={() => zoomAt(1.25)} disabled={z >= MAX_Z} className={gbtn}><ZoomIn className="size-3.5" /></button>
          <button aria-label="اندازهٔ اصلی" title="اندازهٔ اصلی" onClick={() => commitView({ z: 1, cx: 0.5, cy: 0.5 })} disabled={z === 1} className={gbtn}><RotateCcw className="size-3.5" /></button>
          {stagePanel && (
            <button aria-label={stagePanel.full ? "خروج از تمام‌صفحه" : "تمام‌صفحه"} title={stagePanel.full ? "خروج از تمام‌صفحه" : "تمام‌صفحه"} onClick={stagePanel.toggleFull} className={gbtn}>
              {stagePanel.full ? <Shrink className="size-3.5" /> : <Expand className="size-3.5" />}
            </button>
          )}
        </div>
        {!canDraw && remoteView && remoteView.key === boardKey && !useRemoteView && (
          <button onClick={() => setOwn((cur) => ({ ...cur, ts: 0 }))} className="absolute bottom-2 right-2 z-10 flex items-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--pop)] px-2.5 py-1 text-[11px] text-[var(--accent-ink)] hover:bg-[var(--s3)]"><Link2 className="size-3" />همگام با ارائه‌دهنده</button>
        )}
      </div>
      {pager && <div className="flex shrink-0 items-center justify-center gap-2 border-t border-[var(--line)] bg-[var(--pop)] px-2 py-1 text-xs text-[var(--ink)]">{pager.canChange ? (<>
        <button onClick={() => pager.set(pager.page + 1)} disabled={pager.page >= pager.total && !pager.canAdd} className={`${btn} hover:bg-[var(--s2)] disabled:opacity-30`} aria-label="بعدی">{pager.page >= pager.total && pager.canAdd ? <Plus className="size-4" /> : <ChevronRight className="size-4" />}</button>
        <span className="tabular-nums" dir="ltr">{pager.page} / {Math.max(pager.total, pager.page)}</span>
        <button onClick={() => pager.set(pager.page - 1)} disabled={pager.page <= 1} className={`${btn} hover:bg-[var(--s2)] disabled:opacity-30`} aria-label="قبلی"><ChevronLeft className="size-4" /></button>
      </>) : <span className="tabular-nums" dir="ltr">{pager.page} / {Math.max(pager.total, pager.page)}</span>}</div>}
    </div>
  );
}

export { TOOLS as INK_TOOLS, COLORS as INK_COLORS, WIDTHS as INK_WIDTHS };
