"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AudioWaveform, BarChart3, ChevronUp, Clock, Mic, MicOff, ThumbsUp, Video, VideoOff, MonitorUp, MonitorOff, Hand, MessageSquare, Users, FolderOpen, PhoneOff, Maximize2, Loader2, WifiOff, PanelRightClose, PanelRightOpen, Volume2, VolumeX } from "lucide-react";
import { LiveChat } from "@/components/live-chat";
import { NetworkMonitor } from "@/components/network-monitor";
import { collectRtcStats } from "@/lib/livekit-stats";
import { api, API_URL } from "@/lib/api";
import { useClassRoom } from "./use-room";
import { AudioSink, ParticipantTile, VideoSurface, trackOf } from "./tiles";
import { ContentViewer } from "./content-viewer";
import { ParticipantsPanel, RaisedHandsDock, FilesPanel, Quality } from "./panels";
import { ModeSwitch } from "./mode-switch";
import { ContentRail, HeaderActions, ClassSettingsButton, EndSessionButton, Toggle, pollAnchor } from "./rail";
import { Stage } from "./stage";
import { AnnotatedSurface, loadPdf } from "./annotated-surface";
import { createBoardStore } from "./board-store";
import { Tip } from "./tip";
import { PanelBoundary } from "./boundary";
import { ClassPoll } from "./class-poll";
import { ChatMenu } from "./chat-menu";
import { RoomHeader, EndCountdown } from "./room-header";
import { DeviceTestModal, getAudioPrefs } from "./device-test-modal";

function ReactionBubble({ onSend, reactions = [] }) {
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
  return (
    <div className="relative shrink-0" onMouseEnter={openMenu} onMouseLeave={scheduleClose}>
      {reactions.length > 0 && (
        <div className="pointer-events-none absolute bottom-12 left-0 z-30 flex flex-col items-start gap-1">
          {reactions.map((r) => (
            <span
              key={r.id}
              className="reaction-bubble-anim room-float flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-sm text-white shadow-lg"
            >
              <span className="text-base leading-none">{r.emoji}</span>
              {r.name && <span className="max-w-[110px] truncate text-[11px] text-[var(--ink-2)]">{r.name}</span>}
            </span>
          ))}
        </div>
      )}
      {open && (
        <div className="absolute bottom-full left-0 z-40 pb-2" onMouseEnter={openMenu} onMouseLeave={scheduleClose}>
          <div className="room-float flex items-center gap-1 rounded-full px-2 py-1.5 shadow-xl">
            {["👍", "👎", "❤️", "👏", "🔥", "❓"].map((emoji) => (
              <button key={emoji} type="button" onClick={() => { onSend(emoji); setOpen(false); }} className="grid size-8 place-items-center rounded-full text-base transition hover:scale-125 hover:bg-[var(--s2)]">
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="ارسال ری‌اکشن" title="ری‌اکشن سریع" className="grid size-10 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--s2)] text-sky-300 transition hover:scale-105 hover:bg-[var(--s3)]">
        <ThumbsUp className="size-4" />
      </button>
    </div>
  );
}

function MicControlButton({ micOn, onToggle, isStaff, allowAllMicrophones, onToggleAllMics, onMuteAll }) {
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

  if (!isStaff) {
    return <ToolButton icon={micOn ? Mic : MicOff} label={micOn ? "بستن میکروفون" : "میکروفون"} active={micOn} onClick={onToggle} />;
  }

  const shellTone = micOn ? "bg-[var(--accent)] text-white" : "glass-btn text-white";
  return (
    <div className="group relative flex items-center" onMouseEnter={openMenu} onMouseLeave={scheduleClose}>
      {open && (
        <div className="absolute bottom-full right-0 z-50 w-56 pb-2" onMouseEnter={openMenu} onMouseLeave={scheduleClose}>
          <div dir="rtl" className="room-float rounded-2xl p-3 text-white shadow-2xl">
            <p className="mb-2 px-1 text-xs font-semibold text-[var(--ink-2)]">مدیریت میکروفون کلاس</p>
            <Toggle checked={allowAllMicrophones} onChange={(v) => onToggleAllMics(v)} label="دسترسی همگانی میکروفون" />
            <button
              type="button"
              onClick={() => { onMuteAll(); setOpen(false); }}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25"
            >
              <VolumeX className="size-3.5" />
              بی‌صدا کردن همه
            </button>
          </div>
        </div>
      )}
      <div className={`inline-flex h-10 items-stretch overflow-hidden rounded-xl transition ${shellTone}`}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="تنظیمات میکروفون کلاس"
          title="تنظیمات میکروفون کلاس"
          className="flex w-6 items-center justify-center border-l border-white/15 text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronUp className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <Tip label={micOn ? "بستن میکروفون" : "میکروفون"} side="top">
          <button
            type="button"
            onClick={onToggle}
            aria-label={micOn ? "بستن میکروفون" : "میکروفون"}
            className="flex items-center justify-center px-3.5 text-xs font-medium transition hover:bg-white/10"
          >
            {micOn ? <Mic className="size-[18px]" /> : <MicOff className="size-[18px]" />}
          </button>
        </Tip>
      </div>
    </div>
  );
}

function ToolButton({ icon: Icon, label, onClick, active, danger, showLabel }) {
  const tone = danger ? "bg-rose-500/90 text-white hover:bg-rose-400" : active ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]" : "glass-btn text-white";
  const btn = (
    <button onClick={onClick} aria-label={label} className={`flex h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition ${tone}`}>
      <Icon className="size-[18px]" />{showLabel && <span className="whitespace-nowrap">{label}</span>}
    </button>
  );
  return showLabel ? btn : <Tip label={label} side="top">{btn}</Tip>;
}

const TABS = [["chat", "چت", MessageSquare], ["people", "افراد", Users], ["files", "فایل‌ها", FolderOpen]];
const EMPTY_STAGE = { content: null, boardOpen: false, page: 1, boardPage: 1 };

export function MeetingRoom(props) {
  // The LiveKit connection lives here, above the view: if some panel throws while rendering, only the view is
  // rebuilt (with the error shown) — nobody gets disconnected from the class.
  const [bus] = useState(() => new Set());
  const onData = useCallback((message, participant) => bus.forEach((fn) => fn(message, participant)), [bus]);
  const session = useClassRoom({ channel: props.channel, livekitSettings: props.livekitSettings, onData });
  return <PanelBoundary><MeetingView {...props} session={session} bus={bus} /></PanelBoundary>;
}

function MeetingView({ channel, guest, access, title, organization, organizationLogo, appearance, appearanceStyle, mode, studioAllowed: initialStudioAllowed = false, maxConcurrentWebcams: initialMaxWebcams = 4, onModeChange, isStaff, chatEnabled, chatMode: initialChatMode, initialSettings, onLeave, session, bus }) {
  const [settings, setSettings] = useState({ showParticipantsToStudents: initialSettings?.showParticipantsToStudents !== false, studentsMayRaiseHand: initialSettings?.studentsMayRaiseHand !== false, allowAllMicrophones: Boolean(initialSettings?.allowAllMicrophones), roomLocked: Boolean(initialSettings?.roomLocked), reactionsEnabled: initialSettings?.reactionsEnabled !== false, allowGuestRename: initialSettings?.allowGuestRename !== false });
  const [studioAllowed, setStudioAllowed] = useState(Boolean(initialStudioAllowed));
  const [maxWebcams, setMaxWebcams] = useState(initialMaxWebcams || 4);
  const [monitorOpen, setMonitorOpen] = useState(false);
  const [netStats, setNetStats] = useState(null);
  const [stage, setStage] = useState(EMPTY_STAGE);
  const [files, setFiles] = useState([]);
  const [tab, setTab] = useState("chat");
  const [side, setSide] = useState("auto"); // auto | normal | narrow | hidden
  const [notice, setNotice] = useState(null);
  const [request, setRequest] = useState(null);
  const [endsAt, setEndsAt] = useState(null);
  const [ended, setEnded] = useState(false);
  const [sessionActive, setSessionActive] = useState(Boolean(isStaff));
  const [classStartedAt, setClassStartedAt] = useState(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [kicked, setKicked] = useState(null); // null | { banned: boolean }
  const [forcedName, setForcedName] = useState("");
  const [pdfDoc, setPdfDoc] = useState(null);
  const [pdfProgress, setPdfProgress] = useState(0);
  const [boardMax, setBoardMax] = useState(1);
  const [rec, setRec] = useState({ state: "idle", acc: 0, since: 0 }); // idle | recording | paused
  const [recordings, setRecordings] = useState([]);
  const [presenters, setPresenters] = useState([]);
  const [boardWriters, setBoardWriters] = useState([]);
  const [reactions, setReactions] = useState([]);
  const [deviceTestOpen, setDeviceTestOpen] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [chatOn, setChatOn] = useState(chatEnabled !== false);
  const [chatMode, setChatMode] = useState(initialChatMode || "public");
  const [pollOpen, setPollOpen] = useState(false);
  const [pollPos, setPollPos] = useState(null);
  const [camMax, setCamMax] = useState(false);
  const [remoteViews, setRemoteViews] = useState({});
  const [remotePointer, setRemotePointer] = useState(null);
  const [mediaSync, setMediaSync] = useState(null);
  const [pollTick, setPollTick] = useState(0);
  const [identity, setIdentity] = useState(null);
  const [serverMeta, setServerMeta] = useState({});
  const [ink, setInk] = useState({ tool: "pen", color: "#ef4444", width: 3 });
  const inkActions = useRef({ last: null, map: {} });
  const store = useMemo(() => createBoardStore(), []);
  const localRef = useRef(null);
  const roomRef = useRef(null);
  const reactionSeq = useRef(0);

  const flash = useCallback((text, ms = 4000) => { setNotice(text); setTimeout(() => setNotice(null), ms); }, []);
  const applyState = useCallback((state) => {
    setSettings((cur) => ({ ...cur, showParticipantsToStudents: state.settings.showParticipantsToStudents, studentsMayRaiseHand: state.settings.studentsMayRaiseHand, allowAllMicrophones: Boolean(state.settings.allowAllMicrophones), roomLocked: Boolean(state.settings.roomLocked), reactionsEnabled: state.settings.reactionsEnabled !== false, allowGuestRename: state.settings.allowGuestRename !== false }));
    if (typeof state.studioAllowed === "boolean") setStudioAllowed(state.studioAllowed);
    if (typeof state.maxConcurrentWebcams === "number") setMaxWebcams(state.maxConcurrentWebcams);
    setStage({ ...EMPTY_STAGE, ...state.settings.stage });
    if (state.settings.stage?.media) {
      const m = state.settings.stage.media;
      setMediaSync({ fileId: m.fileId, playing: Boolean(m.playing), currentTime: Number(m.currentTime) || 0, receivedAt: m.updatedAt || Date.now() });
    } else {
      setMediaSync(null);
    }
    setBoardMax((m) => Math.max(m, state.settings.stage?.boardPage || 1));
    setFiles(state.files || []);
    setEndsAt(state.endsAt || null);
    if (typeof state.sessionActive === "boolean" && state.sessionActive) setSessionActive(true);
    if (typeof state.classStartedAt === "number" && state.classStartedAt > 0) setClassStartedAt(state.classStartedAt);
    if (typeof state.serverNow === "number" && state.serverNow > 0) setServerOffsetMs(state.serverNow - Date.now());
    setRec(state.recording ? { state: "recording", acc: 0, since: state.recordingSince ? Date.parse(state.recordingSince) : Date.now() } : { state: "idle", acc: 0, since: 0 });
    setPresenters(state.presenters || []);
    setBoardWriters(state.boardWriters || []);
    setIdentity(state.identity || null);
  }, []);
  const refresh = useCallback(() => api.meetingState(channel).then(applyState).catch(() => {}), [channel, applyState]);

  const onData = useCallback((message) => {
    if (message.type === "wb-view") setRemoteViews((cur) => ({ ...cur, [message.key]: { key: message.key, z: message.z, cx: message.cx, cy: message.cy, receivedAt: Date.now() } }));
    else if (message.type === "wb-pointer") setRemotePointer(message.active ? { key: message.key, x: message.x, y: message.y, active: true } : null);
    else if (message.type?.startsWith("wb-")) store.apply(message);
    else if (message.type === "stage") {
      setStage({ ...EMPTY_STAGE, ...message.stage });
      setBoardMax((m) => Math.max(m, message.stage?.boardPage || 1));
      if (message.stage?.media) {
        const m = message.stage.media;
        setMediaSync({ fileId: m.fileId, playing: Boolean(m.playing), currentTime: Number(m.currentTime) || 0, receivedAt: Date.now() });
      }
    }
    else if (message.type === "media-sync") {
      setMediaSync({
        fileId: message.fileId,
        playing: Boolean(message.playing),
        currentTime: Number(message.currentTime) || 0,
        kind: message.kind || "control",
        receivedAt: Date.now(),
      });
    }
    else if (message.type === "settings") setSettings((cur) => ({ ...cur, ...message.settings }));
    else if (message.type === "mode") onModeChange?.(message.mode);
    else if (message.type === "request") setRequest(message.kind);
    else if (message.type === "lower-hand") localRef.current?.setAttributes({ hand: "0" }).catch(() => {});
    else if (message.type === "force-mute" && !isStaff) {
      const pub = localRef.current?.getTrackPublication("microphone");
      if (pub?.track) localRef.current.unpublishTrack(pub.track, true).catch(() => {});
      else localRef.current?.setMicrophoneEnabled(false).catch(() => {});
    }
    else if (message.type === "force-stop-source" && !isStaff && message.source) {
      const src = message.source === "screen" ? "screen_share" : message.source;
      const pub = localRef.current?.getTrackPublication(src);
      if (pub?.track) localRef.current.unpublishTrack(pub.track, true).catch(() => {});
      else if (src === "camera") localRef.current?.setCameraEnabled(false).catch(() => {});
      else if (src === "microphone") localRef.current?.setMicrophoneEnabled(false).catch(() => {});
      else if (src === "screen_share") localRef.current?.setScreenShareEnabled(false).catch(() => {});
      if (src === "screen_share") {
        const audioPub = localRef.current?.getTrackPublication("screen_share_audio");
        if (audioPub?.track) localRef.current.unpublishTrack(audioPub.track, true).catch(() => {});
      }
    }
    else if (message.type === "session-active" && message.active) {
      setSessionActive(true);
      if (typeof message.classStartedAt === "number" && message.classStartedAt > 0) setClassStartedAt(message.classStartedAt);
      if (typeof message.serverNow === "number" && message.serverNow > 0) setServerOffsetMs(message.serverNow - Date.now());
    }
    else if (message.type === "presenters") setPresenters(message.list || []);
    else if (message.type === "board-writers") setBoardWriters(message.list || []);
    else if (message.type === "reaction" && message.emoji) {
      const id = `${Date.now()}-${Math.random()}`;
      setReactions((cur) => [...cur.slice(-12), { id, emoji: message.emoji, name: message.name || "" }]);
      setTimeout(() => setReactions((cur) => cur.filter((r) => r.id !== id)), 3500);
    }
    else if (message.type === "poll") { setPollTick((t) => t + 1); if (!isStaff) { setTab("chat"); setSide((cur) => (cur === "hidden" ? "auto" : cur)); } }
    else if (message.type === "files") refresh();
    else if (message.type === "ending") setEndsAt(message.endsAt || null);
    else if (message.type === "ended") setEnded(true);
    else if (message.type === "renamed" && message.name) setForcedName(message.name);
    else if (message.type === "kicked") {
      setKicked({ banned: Boolean(message.banned), durationMinutes: message.durationMinutes || null });
      roomRef.current?.disconnect();
      api.leaveClassSession(channel).catch(() => {});
    }
  }, [store, onModeChange, isStaff, refresh]);

  const { room, state, error, audioBlocked, unlockAudio } = session;
  useEffect(() => { bus.add(onData); return () => bus.delete(onData); }, [bus, onData]);
  useEffect(() => { roomRef.current = room; });
  useEffect(() => {
    let alive = true;
    api.meetingState(channel).then((s) => { if (alive) applyState(s); }).catch(() => {});
    return () => { alive = false; };
  }, [channel, applyState]);

  useEffect(() => {
    if (!isStaff || tab !== "files") return undefined;
    let alive = true;
    api.meetingRecordings(channel).then((r) => alive && setRecordings(r)).catch(() => {});
    return () => { alive = false; };
  }, [isStaff, tab, channel, rec.state]);

  const local = room?.localParticipant;
  useEffect(() => { localRef.current = local || null; });

  const registerActions = useCallback((key, actions) => { if (actions) inkActions.current.map[key] = actions; else delete inkActions.current.map[key]; }, []);
  const activateSurface = useCallback((key) => { inkActions.current.last = key; }, []);
  const runInk = useCallback((name) => {
    const { last, map } = inkActions.current;
    (map[last] || Object.values(map)[0])?.[name]?.();
  }, []);

  const publish = useCallback((message, opts) => {
    const reliable = opts?.reliable !== false;
    roomRef.current?.localParticipant?.publishData(new TextEncoder().encode(JSON.stringify(message)), { reliable, topic: "class" }).catch(() => {});
  }, []);

  // PDF document for the presented file
  const pdfUrl = stage.content?.mime === "application/pdf" ? stage.content.url : null;
  useEffect(() => {
    let alive = true;
    if (!pdfUrl) { Promise.resolve().then(() => { if (alive) { setPdfDoc(null); setPdfProgress(0); } }); return () => { alive = false; }; }
    loadPdf(pdfUrl, (pct) => { if (alive) setPdfProgress(pct); })
      .then((doc) => { if (alive) { setPdfDoc(doc); setPdfProgress(100); } })
      .catch(() => { if (alive) { setPdfProgress(0); flash("باز کردن PDF انجام نشد."); } });
    return () => { alive = false; };
  }, [pdfUrl, flash]);

  const participants = room ? [room.localParticipant, ...room.remoteParticipants.values()].filter((p) => !p.identity.startsWith("ingress:") && !p.identity.startsWith("monitor:")) : [];
  const canControl = isStaff || (identity !== null && presenters.includes(identity));
  const canDrawBoard = canControl || (identity !== null && boardWriters.includes(identity));
  const perm = local?.permissions;
  const grantedNums = perm?.canPublishSources || [];
  const canUse = (name) => canControl || Boolean(perm?.canPublish && (grantedNums.length === 0 || grantedNums.includes({ camera: 1, microphone: 2, screen: 3 }[name])));
  const canPublish = canUse("microphone") || canUse("camera") || canUse("screen");
  const micOn = Boolean(local && trackOf(local, "microphone"));
  const camOn = Boolean(local && trackOf(local, "camera"));
  const screenOn = Boolean(local && trackOf(local, "screen_share"));
  const handRaised = local?.attributes?.hand === "1";
  const handCount = participants.filter((p) => p.attributes?.hand === "1").length;
  const withCamera = participants.filter((p) => trackOf(p, "camera"));
  const screenSharer = participants.find((p) => trackOf(p, "screen_share"));
  const screenTrack = screenSharer ? trackOf(screenSharer, "screen_share") : null;

  const panels = [];
  if (screenTrack) panels.push({ id: "screen", title: `صفحهٔ ${screenSharer.name || ""}`, node: <div className="relative h-full bg-black"><VideoSurface track={screenTrack} fit="contain" /></div>, onClose: screenSharer.isLocal ? () => toggle("screen") : undefined, closeLabel: "توقف اشتراک صفحه" });
  if (stage.content) {
    const isPdf = stage.content.mime === "application/pdf";
    panels.push({
      id: "content", title: stage.content.name, onClose: canControl ? () => updateStage({ fileId: null }) : undefined, closeLabel: "بستن سند",
      node: isPdf ? (
        <AnnotatedSurface key={stage.content.id} store={store} channel={channel} boardKey={`file:${stage.content.id}:${stage.page}`} pdf={pdfDoc ? { doc: pdfDoc, page: stage.page } : null} pdfProgress={pdfProgress} canDraw={canDrawBoard} remoteView={remoteViews[`file:${stage.content?.id}:${stage.page}`]} remotePointer={remotePointer} publish={publish} ink={ink} registerActions={registerActions} onActivate={activateSurface}
          pager={{ page: stage.page, total: pdfDoc?.numPages || stage.page, canChange: canControl, canAdd: false, set: (n) => { const total = pdfDoc?.numPages || n; const nextPage = Math.min(Math.max(1, n), total); const nextStage = { ...stage, page: nextPage }; setStage(nextStage); publish({ type: "stage", stage: nextStage }); api.meetingStage(channel, { page: nextPage }).catch(() => {}); } }} />
      ) : (
        <ContentViewer
          content={stage.content}
          canControl={canControl}
          mediaSync={mediaSync}
          speakerMuted={speakerMuted}
          onMediaControl={({ fileId, playing, currentTime, persist, kind = "control" }) => {
            publish({ type: "media-sync", fileId, playing, currentTime, kind }, { reliable: kind !== "heartbeat" });
            if (persist) {
              api.meetingStage(channel, { media: { fileId, playing, currentTime } }).catch(() => {});
            }
          }}
        />
      ),
    });
  }
  if (stage.boardOpen) {
    panels.push({
      id: "board", title: "تخته", onClose: canControl ? () => updateStage({ boardOpen: false }) : undefined, closeLabel: "بستن تخته", node: (
        <AnnotatedSurface store={store} channel={channel} boardKey={`board:${stage.boardPage}`} pdf={null} canDraw={canDrawBoard} remoteView={remoteViews[`board:${stage.boardPage}`]} remotePointer={remotePointer} publish={publish} ink={ink} registerActions={registerActions} onActivate={activateSurface}
          pager={{ page: stage.boardPage, total: boardMax, canChange: canControl, canAdd: true, set: (n) => { const next = Math.max(1, Math.min(n, 200)); setBoardMax((m) => Math.max(m, next)); const nextStage = { ...stage, boardPage: next }; setStage(nextStage); publish({ type: "stage", stage: nextStage }); api.meetingStage(channel, { boardPage: next }).catch(() => {}); } }} />
      ),
    });
  }
  const closeParticipantCamera = useCallback(async (targetId) => {
    try {
      await api.meetingParticipantAction(channel, targetId, { action: "revoke-source", source: "camera" });
      flash("دوربین کاربر بسته شد.");
    } catch (e) {
      flash(e.message || "بستن دوربین انجام نشد.");
    }
  }, [channel, flash]);

  const camGridCls =
    withCamera.length <= 1 ? "grid-cols-1 grid-rows-1 h-full"
    : withCamera.length === 2 ? "grid-cols-1 md:grid-cols-2 md:grid-rows-1 h-full"
    : withCamera.length <= 4 ? "grid-cols-1 sm:grid-cols-2 sm:grid-rows-2 h-full"
    : withCamera.length <= 6 ? "grid-cols-2 lg:grid-cols-3 lg:grid-rows-2 h-full"
    : withCamera.length <= 9 ? "grid-cols-2 sm:grid-cols-3 sm:grid-rows-3 h-full"
    : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 auto-rows-[minmax(180px,1fr)]";

  if (camMax && withCamera.length > 0) {
    panels.unshift({
      id: "cameras",
      title: `دوربین‌ها (${withCamera.length})`,
      node: (
        <div className="absolute inset-0 overflow-y-auto p-2">
          <div className={`grid gap-2 ${camGridCls}`}>
            {withCamera.map((p) => (
              <ParticipantTile
                key={p.identity}
                zoom
                fill={withCamera.length <= 9}
                participant={p}
                onCloseCamera={isStaff && !p.isLocal && !p.identity.startsWith("staff:") ? () => closeParticipantCamera(p.identity) : undefined}
              />
            ))}
          </div>
        </div>
      ),
      onClose: () => setCamMax(false),
      closeLabel: "برگرداندن به کنار",
    });
  }
  const presenting = panels.some((p) => p.id !== "cameras");
  const drawable = canDrawBoard && (stage.boardOpen || Boolean(stage.content && stage.content.mime === "application/pdf"));


  useEffect(() => {
    if (!isStaff || tab !== "people") return undefined;
    let alive = true;
    const loadMeta = () => api.meetingParticipants(channel).then((list) => {
      if (!alive || !Array.isArray(list)) return;
      setServerMeta(Object.fromEntries(list.map((item) => [item.identity, item])));
    }).catch(() => {});
    loadMeta();
    const id = setInterval(loadMeta, 12000);
    return () => { alive = false; clearInterval(id); };
  }, [isStaff, tab, channel, participants.length]);

  const rows = participants.map((p) => {
    const meta = serverMeta[p.identity] || {};
    return {
      identity: p.identity, name: p.name, isLocal: p.isLocal, isStaff: p.identity.startsWith("staff:"), isSpeaking: Boolean(p.isSpeaking), quality: p.connectionQuality,
      isGuest: Boolean(meta.isGuest), ip: meta.ip || "", phone: meta.phone || "", username: meta.username || "", joinedAt: meta.joinedAt || 0,
      handRaised: p.attributes?.hand === "1", handAt: Number(p.attributes?.handAt || meta.handAt || 0), canPublish: Boolean(p.permissions?.canPublish), presenter: presenters.includes(p.identity), boardWriter: boardWriters.includes(p.identity),
      sources: p.permissions?.canPublish ? (p.permissions.canPublishSources?.length ? p.permissions.canPublishSources : [1, 2, 3]).map((n) => ({ 1: "camera", 2: "microphone", 3: "screen" }[n])).filter(Boolean) : [],
    };
  });

  async function toggle(kind) {
    if (!local) return;
    const name = kind === "mic" ? "microphone" : kind === "cam" ? "camera" : "screen";
    // A device that is momentarily busy (previous stream still being released) gets one retry.
    const acquire = async (fn) => {
      try { await fn(); } catch (err) {
        if (!["NotReadableError", "AbortError", "TrackStartError"].includes(err?.name)) throw err;
        await new Promise((r) => setTimeout(r, 600));
        await fn();
      }
    };
    try {
      if (kind === "mic" || kind === "cam") {
        const src = kind === "mic" ? "microphone" : "camera";
        const other = kind === "mic" ? "camera" : "microphone";
        // Closing releases the device completely (track stopped + unpublished) so the browser's "recording"
        // indicator goes off and the next open starts from a clean state. A merely muted track keeps the device
        // busy, and re-requesting it then fails ("in use by another app").
        const release = async (source) => { const pub = local.getTrackPublication(source); if (pub?.track) await local.unpublishTrack(pub.track, true); };
        const turningOn = kind === "mic" ? !micOn : !camOn;
        if (kind === "cam" && turningOn && withCamera.length >= maxWebcams) {
          flash(`سقف وبکم‌های همزمان این سازمان (${maxWebcams} وبکم) تکمیل شده است.`);
          return;
        }
        if (!turningOn) await release(src);
        else if (kind === "mic") await acquire(() => local.setMicrophoneEnabled(true, getAudioPrefs()));
        else await acquire(() => local.setCameraEnabled(true));
      } else {
        if (screenOn) {
          // Stop both screen video and screen audio tracks cleanly without affecting microphone
          const screenPub = local.getTrackPublication("screen_share");
          const screenAudioPub = local.getTrackPublication("screen_share_audio");
          if (screenAudioPub?.track) await local.unpublishTrack(screenAudioPub.track, true).catch(() => {});
          if (screenPub?.track) await local.unpublishTrack(screenPub.track, true).catch(() => {});
          await local.setScreenShareEnabled(false).catch(() => {});
        } else {
          const publishOpts = {
            degradationPreference: "maintain-resolution",
            screenShareEncoding: { maxBitrate: 3_000_000, maxFramerate: 15 },
            simulcast: false,
            audioPreset: { maxBitrate: 64_000 },
          };
          const baseCapture = {
            contentHint: "detail",
            resolution: { width: 1920, height: 1080, frameRate: 15 },
            selfBrowserSurface: "exclude",
            surfaceSwitching: "include",
          };
          let audioSupported = true;
          try {
            await local.setScreenShareEnabled(
              true,
              {
                ...baseCapture,
                audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
                systemAudio: "include",
                suppressLocalAudioPlayback: true,
              },
              publishOpts
            );
          } catch (screenErr) {
            // If browser rejects audio constraints (Firefox/Safari/OS limitation), fall back to video-only
            if (["NotAllowedError", "AbortError"].includes(screenErr?.name)) throw screenErr;
            audioSupported = false;
            await local.setScreenShareEnabled(true, { ...baseCapture, audio: false }, publishOpts);
          }
          const hasScreenAudio = Boolean(local.getTrackPublication("screen_share_audio")?.track);
          if (!audioSupported) {
            flash("مرورگر شما اشتراک صدای سیستم را پشتیبانی نمی‌کند؛ فقط تصویر صفحه به اشتراک گذاشته شد.", 5000);
          } else if (!hasScreenAudio) {
            flash("صفحه بدون صدا به اشتراک گذاشته شد (برای انتقال صدا، تیک Share audio را در پنجرهٔ مرورگر فعال کنید).", 5000);
          }
        }
      }
    } catch (err) {
      const busy = ["NotReadableError", "TrackStartError"].includes(err?.name);
      flash(err?.name === "NotAllowedError" ? "مرورگر اجازهٔ دسترسی را نداد (اجازهٔ سایت را در تنظیمات مرورگر فعال کنید)."
        : busy ? "میکروفون یا دوربین توسط برنامهٔ دیگری استفاده می‌شود؛ برنامه‌های دیگر (تماس، ضبط صفحه، مرورگر دیگر) را ببندید و دوباره امتحان کنید."
        : "فعال‌سازی انجام نشد.");
    }
  }
  const toggleHand = () => local?.setAttributes(handRaised ? { hand: "0", handAt: "0" } : { hand: "1", handAt: String(Date.now()) }).catch(() => {});
  const sendReaction = useCallback((emoji) => {
    const name = localRef.current?.name || "";
    publish({ type: "reaction", emoji, name });
    reactionSeq.current += 1;
    const id = `local-${reactionSeq.current}`;
    setReactions((cur) => [...cur.slice(-12), { id, emoji, name }]);
    setTimeout(() => setReactions((cur) => cur.filter((r) => r.id !== id)), 3500);
  }, [publish]);
  async function answerRequest() { const kind = request; setRequest(null); await toggle(kind === "microphone" ? "mic" : kind === "camera" ? "cam" : "screen"); }

  async function recAction(action) {
    try {
      const t = Date.now();
      if (action === "start" || action === "resume") {
        await api.meetingRecording(channel, "start");
        setRec((r) => ({ state: "recording", acc: action === "start" ? 0 : r.acc, since: t }));
        flash(action === "start" ? "ضبط کلاس شروع شد." : "ضبط ادامه یافت (فایل جدید).");
      } else if (action === "pause") {
        await api.meetingRecording(channel, "stop");
        setRec((r) => ({ state: "paused", acc: r.acc + Math.round((t - r.since) / 1000), since: 0 }));
        flash("ضبط موقتاً متوقف شد؛ فایل این بخش ذخیره می‌شود.");
      } else {
        if (rec.state === "recording") await api.meetingRecording(channel, "stop");
        setRec({ state: "idle", acc: 0, since: 0 });
        flash("ضبط پایان یافت؛ فایل‌ها در تب «فایل‌ها» ظاهر می‌شوند.");
      }
    } catch (e) { flash(e.message, 10000); }
  }

  const updateStage = (patch) => api.meetingStage(channel, patch).then(({ stage: next }) => setStage({ ...EMPTY_STAGE, ...next })).catch((e) => flash(e.message));
  const updateSettings = (patch) => { setSettings((c) => ({ ...c, ...patch })); api.meetingSettings(channel, patch).catch(() => {}); };

  useEffect(() => {
    if (!room || !monitorOpen) return undefined;
    let alive = true;
    const poll = async () => {
      const stats = await collectRtcStats({ room });
      if (alive) setNetStats(stats);
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => { alive = false; clearInterval(id); };
  }, [room, monitorOpen]);

  const hasStaffInRoom = participants.some((p) => p.identity.startsWith("staff:"));
  useEffect(() => {
    if (!room || sessionActive) return undefined;
    const onJoin = (p) => {
      if (p?.identity?.startsWith("staff:")) setSessionActive(true);
    };
    room.on("participantConnected", onJoin);
    return () => { room.off("participantConnected", onJoin); };
  }, [room, sessionActive]);

  if (state === "failed") {
    return <div className="grid h-full place-items-center p-8 text-center text-white"><div><WifiOff className="mx-auto mb-3 size-8 text-rose-300" /><p className="font-medium">اتصال به کلاس برقرار نشد</p><p className="mt-1 text-sm text-[var(--ink-3)]">{error}</p><div className="mt-4 flex flex-wrap items-center justify-center gap-3"><button onClick={() => window.location.reload()} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm">تلاش دوباره</button>{isStaff && <ModeSwitch channel={channel} mode={mode} studioAllowed={studioAllowed} onChange={onModeChange} />}</div></div></div>;
  }
  if (kicked) {
    return (
      <div dir="rtl" data-appearance={appearance || "aurora"} style={appearanceStyle} className="spatial-shell grid h-dvh place-items-center px-4 text-center text-white">
        <div className="room-float w-full max-w-sm space-y-4 rounded-2xl p-6">
          <PhoneOff className="mx-auto size-10 text-rose-400" />
          <h2 className="text-lg font-semibold">
            {kicked.banned
              ? kicked.durationMinutes
                ? `شما به مدت ${kicked.durationMinutes} دقیقه مسدود شدید`
                : "شما از این کلاس مسدود شدید"
              : "شما از کلاس اخراج شدید"}
          </h2>
          <p className="text-sm text-[var(--ink-2)]">
            {kicked.banned
              ? kicked.durationMinutes
                ? `مدیر کلاس دسترسی شما را به مدت ${kicked.durationMinutes} دقیقه مسدود کرده است.`
                : "مدیر کلاس دسترسی شما به این کلاس را مسدود کرده است."
              : "توسط مدیر کلاس از اتاق خارج شدید."}
          </p>
          <button onClick={onLeave} className="w-full rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]">بازگشت به صفحهٔ ورود</button>
        </div>
      </div>
    );
  }
  if (ended) {
    return <div dir="rtl" data-appearance={appearance || "aurora"} style={appearanceStyle} className="spatial-shell grid h-dvh place-items-center text-center text-white"><div><PhoneOff className="mx-auto mb-4 size-10 text-[var(--accent-ink)]" /><h2 className="text-lg font-semibold">کلاس به پایان رسید</h2><p className="mt-1 text-sm text-[var(--ink-2)]">از حضور شما سپاسگزاریم.</p><button onClick={onLeave} className="mt-5 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-medium">خروج</button></div></div>;
  }

  if (!isStaff && state === "connected" && !sessionActive && !hasStaffInRoom) {
    return (
      <div dir="rtl" data-appearance={appearance || "aurora"} style={appearanceStyle} className="spatial-shell grid h-dvh place-items-center px-4 text-center text-white">
        <div className="room-float w-full max-w-md space-y-4 rounded-2xl p-6">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <Clock className="size-7 animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-white">اپراتور هنوز وارد کلاس نشده است</h2>
            <p className="text-sm leading-6 text-[var(--ink-2)]">کلاس «{title}» هنوز توسط اپراتور یا مدرس شروع نشده است. لطفاً منتظر بمانید؛ به محض ورود اپراتور به‌صورت خودکار وارد کلاس می‌شوید.</p>
          </div>
          <button type="button" onClick={() => { room?.disconnect(); onLeave?.(); }} className="rounded-xl bg-[var(--s2)] px-5 py-2.5 text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--s3)]">
            خروج از صفحهٔ انتظار
          </button>
        </div>
      </div>
    );
  }

  const sideMode = side === "auto" ? "normal" : side;
  const sideWidth = "md:w-[360px] md:min-w-[360px] md:max-w-[360px]";
  const hidePeople = !isStaff && !settings.showParticipantsToStudents;
  const tabs = TABS.filter(([id]) => id !== "people" || !hidePeople);

  const qualityNode = (
    <span className="relative">
      <button onClick={() => setMonitorOpen((o) => !o)} aria-expanded={monitorOpen} aria-label="پینگ و کیفیت اتصال" title="بررسی پینگ، جیتر و پایداری اتصال" className="flex items-center gap-1.5 rounded-full bg-[var(--s2)] px-2.5 py-1.5 transition hover:bg-[var(--s3)]">
        <Quality value={local?.connectionQuality} />
      </button>
      {monitorOpen && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setMonitorOpen(false)} aria-hidden />
          <div className="absolute left-0 top-10 z-30"><NetworkMonitor stats={netStats || { connectionQuality: local?.connectionQuality }} /></div>
        </>
      )}
    </span>
  );

  const effectiveGuest = guest
    ? {
        ...guest,
        name: forcedName || local?.name || guest.name,
        canRename: settings.allowGuestRename !== false,
        onRename: async (next) => {
          await guest.onRename?.(next);
          setForcedName(next);
        },
      }
    : null;

  return (
    <div dir="rtl" data-appearance={appearance || "aurora"} style={appearanceStyle} className="spatial-shell relative flex h-dvh w-full max-w-full flex-col overflow-hidden text-white">
      <RoomHeader guest={effectiveGuest} title={title} organization={organization} organizationLogo={organizationLogo ? (organizationLogo.startsWith("http") ? organizationLogo : `${API_URL}${organizationLogo}`) : ""} endsAt={endsAt} classStartedAt={classStartedAt} serverOffsetMs={serverOffsetMs} roomLocked={Boolean(settings.roomLocked)} qualityNode={qualityNode} onLeave={() => { room?.disconnect(); onLeave?.(); }}>
        {audioBlocked && (
          <button
            type="button"
            onClick={unlockAudio}
            className="flex items-center gap-1.5 rounded-lg bg-amber-400/90 px-2.5 py-1.5 text-xs font-semibold text-slate-950 shadow transition hover:bg-amber-300"
          >
            <VolumeX className="size-3.5" />
            فعال‌سازی صدای کلاس
          </button>
        )}
        <Tip label="عیب‌یابی صدا، تصویر و نویزکنسلینگ">
          <button type="button" onClick={() => setDeviceTestOpen(true)} aria-label="عیب‌یابی صدا و تصویر" className="glass-btn grid size-8 place-items-center rounded-lg text-white transition">
            <AudioWaveform className="size-4" />
          </button>
        </Tip>
        {isStaff && <HeaderActions channel={channel} settings={settings} mode={mode} studioAllowed={studioAllowed} onMode={onModeChange} onSettings={updateSettings} flash={flash} endsAt={endsAt} rec={rec} onRec={recAction} hideSettings />}
      </RoomHeader>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pb-24 md:flex-row md:overflow-hidden md:pb-2">
        {sideMode === "hidden" ? (
          <button onClick={() => setSide("auto")} title="باز کردن چت و افراد" aria-label="باز کردن چت و افراد" className="flex h-10 w-full shrink-0 items-center justify-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--s1)] text-[var(--ink-2)] transition hover:bg-[var(--s2)] hover:text-white md:h-auto md:w-10 md:flex-col md:py-4"><PanelRightOpen className="size-4" /><MessageSquare className="size-4" /><Users className="size-4" /></button>
        ) : (
          <div className={`contents md:flex md:min-h-0 md:shrink-0 md:flex-col md:gap-2 ${sideWidth}`}>
            {withCamera.length > 0 && !camMax && (
              <section className="order-1 shrink-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--s1)] md:order-none">
                <header className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] text-[var(--ink-2)]">
                  <span className="flex items-center gap-1.5"><Video className="size-3.5 text-[var(--accent-ink)]" />دوربین‌ها ({withCamera.length})</span>
                  <Tip label="بزرگ کردن"><button onClick={() => setCamMax(true)} aria-label="بزرگ کردن دوربین‌ها" className="grid size-6 place-items-center rounded-md text-[var(--ink-2)] transition hover:bg-[var(--s2)] hover:text-white"><Maximize2 className="size-3.5" /></button></Tip>
                </header>
                <div className={`grid max-h-[36vh] gap-1.5 overflow-y-auto p-1.5 pt-0 ${withCamera.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                  {withCamera.map((p) => (
                    <ParticipantTile
                      key={p.identity}
                      compact
                      zoom
                      participant={p}
                      onCloseCamera={isStaff && !p.isLocal && !p.identity.startsWith("staff:") ? () => closeParticipantCamera(p.identity) : undefined}
                    />
                  ))}
                </div>
              </section>
            )}
          <aside className="order-3 flex min-h-[420px] min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--s1)] md:order-none md:min-h-0">
            <div className="flex shrink-0 items-center gap-1 border-b border-[var(--line)] p-1">
              <nav className="flex flex-1 gap-0.5">
                {tabs.map(([id, label, Icon]) => (
                  <button key={id} onClick={() => setTab(id)} title={label} className={`relative flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] transition ${tab === id ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]" : "text-[var(--ink-3)] hover:bg-[var(--s2)]"}`}>
                    <Icon className="size-3.5" /><span>{label}</span>
                    {id === "people" && isStaff && handCount > 0 && <span className="absolute left-1.5 top-1 size-2 rounded-full bg-amber-400" />}
                  </button>
                ))}
              </nav>
              <button title="بستن پنل" aria-label="بستن پنل" onClick={() => setSide("hidden")} className="grid size-7 place-items-center rounded-lg text-[var(--ink-2)] hover:bg-[var(--s2)]"><PanelRightClose className="size-3.5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto"><PanelBoundary>
              <div className={tab === "chat" ? "flex h-full min-h-[260px] flex-col gap-2 p-1.5" : "hidden"}>
                <ClassPoll variant="top-dock" channel={channel} isStaff={isStaff} audience={Math.max(0, participants.filter((p) => !p.identity.startsWith("staff:")).length)} tick={pollTick} forceOpen={pollOpen} onChange={() => publish({ type: "poll" })} />
                <RaisedHandsDock channel={channel} rows={rows} isStaff={isStaff} onLowerAllHands={() => flash("دست همهٔ شرکت‌کنندگان پایین آورده شد.")} />
                <div className="min-h-0 flex-1"><LiveChat key={channel} compact channel={channel} initialEnabled={chatEnabled}
                    headerExtra={isStaff ? <ChatMenu channel={channel} chatEnabled={chatOn} chatMode={chatMode} reactionsEnabled={settings.reactionsEnabled !== false} onEnabled={setChatOn} onMode={setChatMode} onReactions={(v) => updateSettings({ reactionsEnabled: v })} flash={flash} /> : null}
                    reactionSlot={(isStaff || settings.reactionsEnabled !== false) ? <ReactionBubble onSend={sendReaction} reactions={reactions} /> : null} /></div>
              </div>
              <div className={tab === "people" ? "block" : "hidden"}>
                <ParticipantsPanel channel={channel} rows={rows} isStaff={isStaff} hiddenForStudents={hidePeople} onChanged={() => {}} onLowerAllHands={() => flash("دست همهٔ شرکت‌کنندگان پایین آورده شد.")} />
              </div>
              <div className={tab === "files" ? "block" : "hidden"}>
                <FilesPanel channel={channel} files={files} sharedId={stage.content?.id} isStaff={canControl} onChanged={refresh} onShare={(fileId) => updateStage({ fileId })} recordings={recordings} />
              </div>
            </PanelBoundary></div>
          </aside>
          </div>
        )}

        <main className="order-2 flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden max-md:min-h-[58vh] md:order-none">
          {state !== "connected" && !room ? (
            <div className="grid flex-1 place-items-center text-[var(--ink-2)]"><div className="text-center"><Loader2 className="mx-auto mb-3 size-7 animate-spin text-[var(--accent-ink)]" />در حال اتصال به کلاس...</div></div>
          ) : panels.length > 0 ? (
            <PanelBoundary><Stage panels={panels} /></PanelBoundary>
          ) : (
            <div className="grid min-h-0 flex-1 place-items-center text-center text-[var(--ink-3)]"><div><BarChart3 className="mx-auto mb-2 size-7 opacity-40" /><p className="text-sm">ارائه شروع نشده است</p></div></div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 pb-0.5 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:bg-[var(--ground)]/90 max-md:px-2 max-md:pb-[max(0.5rem,env(safe-area-inset-bottom))] max-md:pt-2 max-md:">
            {canUse("microphone") && (
              <MicControlButton
                micOn={micOn}
                onToggle={() => toggle("mic")}
                isStaff={isStaff}
                allowAllMicrophones={Boolean(settings.allowAllMicrophones)}
                onToggleAllMics={(v) => updateSettings({ allowAllMicrophones: v })}
                onMuteAll={async () => {
                  try {
                    await api.meetingMuteAll(channel);
                    flash("میکروفون همه بی‌صدا شد.");
                  } catch (e) {
                    flash(e.message || "بی‌صدا کردن انجام نشد.");
                  }
                }}
              />
            )}
            {canUse("camera") && <ToolButton icon={camOn ? Video : VideoOff} label={camOn ? "بستن دوربین" : "دوربین"} active={camOn} onClick={() => toggle("cam")} />}
            {canUse("screen") && <ToolButton icon={screenOn ? MonitorOff : MonitorUp} label={screenOn ? "توقف اشتراک" : "اشتراک صفحه"} active={screenOn} onClick={() => toggle("screen")} />}
            <ToolButton icon={speakerMuted ? VolumeX : Volume2} label={speakerMuted ? "باز کردن صدای کلاس" : "بستن صدای کلاس"} danger={speakerMuted} onClick={() => setSpeakerMuted((m) => !m)} />
            {!isStaff && settings.studentsMayRaiseHand && <ToolButton showLabel icon={Hand} label={handRaised ? "پایین آوردن دست" : "بالا بردن دست"} active={handRaised} onClick={toggleHand} />}
            {isStaff && <ClassSettingsButton channel={channel} settings={settings} mode={mode} studioAllowed={studioAllowed} onMode={onModeChange} onSettings={updateSettings} flash={flash} endsAt={endsAt} direction="up" variant="toolbar" />}
            {isStaff && <EndSessionButton channel={channel} endsAt={endsAt} flash={flash} />}
          </div>
        </main>

        {(canControl || drawable) && (
          <div className="order-first shrink-0 md:order-last max-md:overflow-x-auto">
            <ContentRail channel={channel} canManageStage={canControl} access={isStaff ? access : null} roomLocked={Boolean(settings.roomLocked)} onRoomLocked={(v) => updateSettings({ roomLocked: v })} flash={flash} stage={stage} files={files} onStage={updateStage} onFilesChanged={refresh} drawable={drawable} ink={ink} onInk={(patch) => setInk((cur) => ({ ...cur, ...patch }))} onInkAction={runInk} pollOpen={pollOpen} onPoll={(e) => { setPollPos(pollAnchor(e)); setPollOpen((o) => !o); setSide((cur) => (cur === "hidden" ? "auto" : cur)); setTab("chat"); }} />
          </div>
        )}
      </div>

      <AudioSink participants={participants} muted={speakerMuted} />
      <DeviceTestModal open={deviceTestOpen} onClose={() => setDeviceTestOpen(false)} />
      {state === "reconnecting" && <div className="pointer-events-none absolute inset-x-0 top-14 z-40 mx-auto flex w-fit items-center gap-2 rounded-full bg-amber-500/90 px-4 py-1.5 text-xs font-medium text-slate-900"><Loader2 className="size-3.5 animate-spin" />اتصال قطع شد؛ در حال اتصال دوباره...</div>}
      {notice && <div className="pointer-events-none absolute inset-x-0 top-16 z-30 mx-auto w-fit max-w-[90vw] room-float rounded-2xl px-5 py-3 text-sm">{notice}</div>}
      {endsAt && !isStaff && <EndCountdown endsAt={endsAt} floating />}
      {request && (
        <div className="absolute inset-x-0 bottom-24 z-30 mx-auto flex w-fit max-w-[92vw] items-center gap-4 room-float rounded-2xl !border-[var(--accent)] px-5 py-3.5">
          <p className="text-sm">مدیر کلاس از شما {request === "screen" ? "اشتراک صفحه" : request === "camera" ? "روشن کردن دوربین" : "روشن کردن میکروفون"} را درخواست کرده است.</p>
          <button onClick={answerRequest} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium hover:bg-[var(--accent-hover)]">قبول</button>
          <button onClick={() => setRequest(null)} className="rounded-lg bg-[var(--s2)] px-4 py-2 text-sm hover:bg-[var(--s3)]">رد</button>
        </div>
      )}
    </div>
  );
}
