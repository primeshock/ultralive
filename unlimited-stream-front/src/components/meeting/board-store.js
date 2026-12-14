"use client";

import { useSyncExternalStore } from "react";

const EMPTY = Object.freeze([]);

// Tiny external store holding committed + live in-progress annotation strokes per board/PDF page,
// kept in sync through LiveKit data messages (wb-live / wb-add / wb-del / wb-clear).
export function createBoardStore() {
  const data = new Map();
  const live = new Map(); // key -> Map<strokeId, stroke>
  const loaded = new Set();
  const subs = new Set();
  let version = 0;
  const bump = () => { version += 1; subs.forEach((fn) => fn()); };
  const dropLive = (key, id) => {
    const bucket = live.get(key);
    if (bucket && bucket.delete(id) && bucket.size === 0) live.delete(key);
  };
  return {
    get: (key) => data.get(key) || EMPTY,
    getLive: (key) => {
      const bucket = live.get(key);
      return bucket && bucket.size ? [...bucket.values()] : EMPTY;
    },
    isLoaded: (key) => loaded.has(key),
    markLoaded(key, strokes) { if (!loaded.has(key)) { loaded.add(key); if (!data.has(key)) data.set(key, strokes); bump(); } },
    add(key, stroke) {
      dropLive(key, stroke.id);
      const list = data.get(key) || [];
      if (list.some((s) => s.id === stroke.id)) { bump(); return; }
      data.set(key, [...list, stroke]);
      loaded.add(key);
      bump();
    },
    update(key, stroke) {
      if (!stroke?.id) return;
      dropLive(key, stroke.id);
      const list = data.get(key) || [];
      const exists = list.some((s) => s.id === stroke.id);
      data.set(key, exists ? list.map((s) => (s.id === stroke.id ? stroke : s)) : [...list, stroke]);
      loaded.add(key);
      bump();
    },
    setLive(key, stroke) {
      if (!stroke?.id) return;
      let bucket = live.get(key);
      if (!bucket) { bucket = new Map(); live.set(key, bucket); }
      bucket.set(stroke.id, stroke);
      bump();
    },
    remove(key, ids) { const drop = new Set(ids); data.set(key, (data.get(key) || []).filter((s) => !drop.has(s.id))); bump(); },
    clear(key) { data.set(key, []); live.delete(key); loaded.add(key); bump(); },
    apply(message) {
      if (message.type === "wb-live") this.setLive(message.key, message.stroke);
      else if (message.type === "wb-live-end") { dropLive(message.key, message.id); bump(); }
      else if (message.type === "wb-add") this.add(message.key, message.stroke);
      else if (message.type === "wb-update") this.update(message.key, message.stroke);
      else if (message.type === "wb-del") this.remove(message.key, message.ids || []);
      else if (message.type === "wb-clear") this.clear(message.key);
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    getVersion: () => version,
  };
}

export function useBoardVersion(store) {
  return useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
}
