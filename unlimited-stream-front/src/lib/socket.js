"use client";

import { io } from "socket.io-client";
import { API_URL } from "./api";

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(API_URL, {
      withCredentials: true,
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.3,
      timeout: 20000,
    });
  }
  return socket;
}

export function resetSocket() {
  if (socket) {
    try { socket.disconnect(); } catch { /* ignore */ }
    socket = null;
  }
}
