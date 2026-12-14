"use client";

import { useEffect, useState } from "react";
import { use as usePromise } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Radio, Users, Sparkles, Activity } from "lucide-react";
import { LiveKitPlayer } from "@/components/livekit-player";
import { LiveChat } from "@/components/live-chat";
import { NetworkMonitor } from "@/components/network-monitor";
import { Quality } from "@/components/meeting/panels";
import { MeetingRoom } from "@/components/meeting/meeting-room";
import { StudentCallOverlay } from "@/components/meeting/student-call";
import { StudioRoom } from "@/components/meeting/studio-room";
import { api, API_URL } from "@/lib/api";
import { resetSocket } from "@/lib/socket";
import { useAuth } from "@/lib/auth-context";

export default function ChannelPage({ params }) {
  const { username } = usePromise(params);
  const searchParams = useSearchParams();
  const previewOnly = searchParams.get("preview") === "1";
  const joinedByLink = searchParams.get("joined") === "1";
  const { user, loading: authLoading, setUser } = useAuth();
  const [channel, setChannel] = useState(null);
  const [accessAllowed, setAccessAllowed] = useState(null);
  const [enteredClass, setEnteredClass] = useState(false);
  const [accessOptions, setAccessOptions] = useState({ loginAllowed: true, guestAllowed: false, guestAccess: false, requireGuestPhone: false, allowGuestRename: true });
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [guestNameInput, setGuestNameInput] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessLoadError, setAccessLoadError] = useState("");
  const [channelLoadError, setChannelLoadError] = useState("");
  const [retrySeq, setRetrySeq] = useState(0);
  const [accessBusy, setAccessBusy] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [playback, setPlayback] = useState({ enabled: false, mode: "auto" });
  const [chatMode, setChatMode] = useState("public");
  const [livekitStatus, setLivekitStatus] = useState(null);
  const [networkStats, setNetworkStats] = useState(null);
  const [networkOpen, setNetworkOpen] = useState(false);
  const [appearance, setAppearance] = useState(null);
  const [studioRoom, setStudioRoom] = useState(null);
  const [guestInfo, setGuestInfo] = useState(null); // { guest: bool, name } — public-link visitors pick a name
  const [guestName, setGuestName] = useState("");
  const [guestError, setGuestError] = useState("");

  const canEnterRoom = accessAllowed === true && enteredClass;

  useEffect(() => {
    let cancelled = false;
    setAccessLoadError("");

    const fetchAccess = async (attempt = 0) => {
      try {
        const result = await api.sessionAccess(username);
        if (cancelled) return;
        setAccessLoadError("");
        setAccessOptions(result);
        setAccessAllowed(result.allowed);
        const alreadyEntered =
          previewOnly ||
          joinedByLink ||
          (typeof window !== "undefined" && window.sessionStorage.getItem(`ul_class_entered_${username}`) === "1");
        if (result.allowed && alreadyEntered) {
          setEnteredClass(true);
          if (joinedByLink && typeof window !== "undefined") {
            window.sessionStorage.setItem(`ul_class_entered_${username}`, "1");
          }
        }
      } catch (err) {
        if (cancelled) return;
        if (err?.status === 404) {
          setNotFound(true);
          return;
        }
        if (err?.status === 403) {
          setAccessLoadError(err.message || "دسترسی به این کلاس امکان‌پذیر نیست.");
          return;
        }
        // Retry transient network errors once before surfacing a retry UI
        if (attempt < 1) {
          setTimeout(() => { if (!cancelled) fetchAccess(attempt + 1); }, 800);
          return;
        }
        // A network blip must never kick someone out of a running class, and on initial load
        // must NEVER silently fall back to members-only (guestAllowed: false).
        setAccessAllowed((current) => {
          if (current === true) return true;
          setAccessLoadError(err?.message || "ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.");
          return current;
        });
      }
    };

    fetchAccess(0);
    return () => { cancelled = true; };
  }, [username, user, previewOnly, joinedByLink, retrySeq]);

  useEffect(() => {
    if (!canEnterRoom) return;
    api.publicGuest(username).then(setGuestInfo).catch(() => setGuestInfo({ guest: false, name: "" }));
  }, [canEnterRoom, username, user]);

  useEffect(() => {
    api.site().then((site) => setAppearance((current) => current || site.appearance || null)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!canEnterRoom) return;
    // Checked once — if LiveKit isn't configured on the server this stays
    // false forever and the player below behaves exactly as before.
    api.livekitStatus().then((s) => {
      setPlayback({ enabled: Boolean(s?.enabled), mode: s?.playbackMode || "auto" });
      setLivekitStatus(s || null);
    }).catch(() => {});
  }, [canEnterRoom]);

  useEffect(() => {
    if (!canEnterRoom) return;
    let cancelled = false;
    let timer;
    let pollMs = 3000;
    let consecutiveErrors = 0;

    async function load() {
      try {
        const { channel } = await api.channel(username);
        if (!cancelled) {
          consecutiveErrors = 0;
          setChannelLoadError("");
          setChannel(channel);
          setChatMode(channel.chatMode || "public");
          setAppearance(channel.appearance || null);
          // interactive rooms learn about mode/stage changes over the realtime channel; poll rarely
          pollMs = channel.mode === "desktop" ? 20000 : 3000;
        }
      } catch (err) {
        if (cancelled) return;
        // only a real 404 means the class is gone; timeouts / 5xx / offline keep the room alive
        if (err.status === 404) {
          setNotFound(true);
          return;
        }
        consecutiveErrors += 1;
        // If we still haven't loaded the initial channel after 2 attempts, surface a retry state instead of spinning forever
        setChannel((current) => {
          if (!current && consecutiveErrors >= 2) {
            setChannelLoadError(err?.message || "بارگذاری اطلاعات کلاس با خطا مواجه شد.");
          }
          return current;
        });
      }
    }

    const tick = async () => {
      await load();
      if (!cancelled) timer = setTimeout(tick, pollMs + Math.random() * 2000); // jitter: no thundering herd
    };
    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, canEnterRoom, retrySeq]);

  useEffect(() => {
    if (!canEnterRoom || !guestInfo?.guest) return undefined;
    const onHide = () => {
      try {
        navigator.sendBeacon?.(`${API_URL}/api/session/leave/${username}`);
      } catch { /* ignore */ }
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [canEnterRoom, guestInfo?.guest, username]);

  async function refreshAccess() {
    const result = await api.sessionAccess(username);
    setAccessOptions(result);
    setAccessAllowed(result.allowed);
    return result;
  }

  async function handleStudentLogin(event) {
    event.preventDefault();
    setAccessBusy(true);
    setAccessError("");
    try {
      // Clear any previous guest/room session for this class before logging in as an account.
      resetSocket();
      await api.leaveClassSession(username).catch(() => {});
      const result = await api.login(loginForm.username, loginForm.password);
      setUser(result.user);
      const access = await refreshAccess();
      if (!access.allowed) {
        setAccessError("این کاربر به این کلاس دسترسی ندارد.");
      } else {
        if (typeof window !== "undefined") window.sessionStorage.setItem(`ul_class_entered_${username}`, "1");
        setEnteredClass(true);
      }
    } catch (error) {
      setAccessError(error.message || "ورود انجام نشد.");
    } finally {
      setAccessBusy(false);
    }
  }

  async function handleGuestJoin(event) {
    event.preventDefault();
    setAccessBusy(true);
    setAccessError("");
    try {
      resetSocket();
      await api.guestJoin(username, { displayName: guestNameInput.trim(), phone: guestPhone.trim() });
      const access = await refreshAccess();
      if (access.allowed) {
        if (typeof window !== "undefined") window.sessionStorage.setItem(`ul_class_entered_${username}`, "1");
        setEnteredClass(true);
      }
    } catch (error) {
      setAccessError(error.message || "ورود مهمان انجام نشد.");
    } finally {
      setAccessBusy(false);
    }
  }

  async function handleLeaveClass() {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(`ul_class_entered_${username}`);
      if (window.location.search.includes("joined=1")) {
        window.history.replaceState({}, "", `/channel/${username}`);
      }
    }
    resetSocket();
    await api.leaveClassSession(username).catch(() => {});
    setEnteredClass(false);
    setChannel(null);
    setGuestInfo(null);
    setLoginForm({ username: "", password: "" });
    setAccessError("");
    await refreshAccess().catch(() => {});
  }

  if (notFound) {
    return (
      <div dir="rtl" className="spatial-shell fixed inset-0 z-50 flex items-center justify-center px-4 text-white">
        <div className="glass-float w-full max-w-md rounded-2xl p-6 text-center">
          <p className="text-base font-semibold">این کلاس وجود ندارد.</p>
          <p className="mt-2 text-xs text-slate-300">لطفاً لینک کلاس را بررسی کنید.</p>
        </div>
      </div>
    );
  }

  if (accessLoadError && accessAllowed !== true) {
    return (
      <div dir="rtl" className="spatial-shell fixed inset-0 z-50 flex items-center justify-center px-4 text-white">
        <div className="glass-float w-full max-w-md space-y-4 rounded-2xl p-6 text-center">
          <p className="text-base font-semibold">خطا در اتصال به کلاس</p>
          <p className="text-sm text-rose-200">{accessLoadError}</p>
          <Button type="button" onClick={() => setRetrySeq((n) => n + 1)} className="w-full rounded-lg bg-cyan-300 text-slate-950 hover:bg-cyan-200">
            تلاش مجدد
          </Button>
        </div>
      </div>
    );
  }

  if (accessAllowed !== null && (!accessAllowed || !enteredClass)) return (
    <div dir="rtl" className="spatial-shell fixed inset-0 z-50 flex items-center justify-center overflow-y-auto px-4 py-10" data-appearance={appearance?.preset || "aurora"} style={{ "--background-darkness": `${(appearance?.backgroundDarkness ?? 52) / 100}`, "--glass-blur": `${appearance?.glassBlur ?? 22}px`, "--glass-opacity": `${(appearance?.glassOpacity ?? 62) / 100}`, "--glow-alpha": `${(appearance?.glowIntensity ?? 55) / 260}` }}>
      <div className="relative w-full max-w-2xl">
        <div className="pointer-events-none absolute -inset-12 rounded-2xl bg-cyan-400/10 blur-3xl" />
        <div className="glass-float relative rounded-2xl p-6 sm:p-8">
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl border border-cyan-200/25 bg-cyan-300/10 text-[var(--accent-ink)] shadow-[0_0_40px_rgb(34_211_238_/_0.18)]"><Radio className="size-7" /></div>
            <Badge className="mb-3 border-cyan-200/20 bg-cyan-300/10 text-[var(--accent-ink)] hover:bg-cyan-300/10">{accessOptions.organizationName || "Ultra Live"}</Badge>
            <h1 className="text-2xl font-bold text-white sm:text-3xl">{accessOptions.classTitle || "ورود به کلاس"}</h1>
            <p className="mt-2 text-sm text-slate-300">{accessOptions.guestAllowed ? "با حساب کاربری یا به‌عنوان مهمان وارد کلاس شوید." : "ورود به این کلاس فقط برای کاربران ثبت‌شده امکان‌پذیر است."}</p>
          </div>
          {accessOptions.roomLocked && <p className="mb-4 rounded-lg border border-amber-300/30 bg-amber-400/10 p-3 text-center text-sm text-amber-100">این کلاس در حال حاضر توسط مدیر قفل شده است و امکان ورود مهمان جدید وجود ندارد.</p>}
          {accessError && <p className="mb-4 rounded-lg border border-rose-300/30 bg-rose-400/10 p-3 text-sm text-rose-100">{accessError}</p>}
          <div className={`grid gap-4 ${accessOptions.guestAllowed ? "md:grid-cols-2" : "mx-auto max-w-md"}`}>
            <form onSubmit={handleStudentLogin} className="space-y-3 rounded-2xl border border-[var(--line-strong)] bg-[var(--s2)] p-4 shadow-inner">
              <div><h2 className="font-semibold text-white">ورود با حساب کاربری</h2><p className="mt-1 text-xs text-slate-300">برای دانش‌آموزان و مدیران ثبت‌شده</p></div>
              <input className="h-10 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] px-3 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-cyan-300/60 focus:ring-2 focus:ring-cyan-300/20" dir="ltr" placeholder="نام کاربری" value={loginForm.username} onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })} required />
              <input className="h-10 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] px-3 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-cyan-300/60 focus:ring-2 focus:ring-cyan-300/20" dir="ltr" type="password" placeholder="رمز عبور" value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} required />
              <Button className="w-full rounded-lg bg-cyan-300 text-slate-950 hover:bg-cyan-200" type="submit" disabled={accessBusy}>ورود به کلاس</Button>
            </form>
            {accessOptions.guestAllowed && (
              <form onSubmit={handleGuestJoin} className="space-y-3 rounded-2xl border border-fuchsia-200/20 bg-fuchsia-300/[0.08] p-4 shadow-inner shadow-fuchsia-200/5">
                <div><h2 className="font-semibold text-white">ورود مهمان</h2><p className="mt-1 text-xs text-slate-300">{accessOptions.requireGuestPhone ? "نام شما در کلاس نمایش داده می‌شود و شماره فقط نزد مدیر ثبت می‌شود." : "نام نمایشی خود را برای ورود به کلاس بنویسید."}</p></div>
                <input className="h-10 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] px-3 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-fuchsia-300/60 focus:ring-2 focus:ring-fuchsia-300/20" placeholder="نام و نام خانوادگی" value={guestNameInput} onChange={(e) => setGuestNameInput(e.target.value)} minLength={2} maxLength={40} required />
                {accessOptions.requireGuestPhone && (
                  <input className="h-10 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--pop)] px-3 text-sm text-white outline-none transition placeholder:text-slate-400 focus:border-fuchsia-300/60 focus:ring-2 focus:ring-fuchsia-300/20" dir="ltr" inputMode="numeric" type="tel" pattern="09[0-9]{9}" placeholder="09123456789" value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} minLength={11} maxLength={11} required />
                )}
                <Button className="w-full rounded-lg border-fuchsia-200/30 text-fuchsia-100 hover:bg-fuchsia-300/15" variant="outline" type="submit" disabled={accessBusy}>ورود به‌عنوان مهمان</Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (notFound) {
    return (
      <div className="flex-1 flex items-center justify-center">
        این کانال وجود نداره.
      </div>
    );
  }

  if (guestInfo?.guest && !guestInfo.name) {
    const enter = async (event) => {
      event.preventDefault();
      setGuestError("");
      try { const r = await api.setPublicGuestName(username, guestName); setGuestInfo({ guest: true, name: r.name }); } catch (error) { setGuestError(error.message || "ذخیرهٔ نام انجام نشد."); }
    };
    return (
      <div dir="rtl" className="spatial-shell fixed inset-0 z-50 grid place-items-center px-4 text-white" data-appearance={appearance?.preset || "aurora"}>
        <form onSubmit={enter} className="room-float w-full max-w-sm space-y-4 rounded-2xl p-6">
          <div className="text-center"><span className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-[var(--accent)]"><Radio className="size-5" /></span><h1 className="text-lg font-semibold">ورود به کلاس</h1><p className="mt-1 text-xs text-[var(--ink-2)]">نامی را که می‌خواهید در کلاس نمایش داده شود بنویسید.</p></div>
          <input value={guestName} onChange={(e) => setGuestName(e.target.value)} maxLength={40} autoFocus placeholder="نام شما" className="h-11 w-full rounded-xl bg-[var(--s2)] px-4 text-sm text-white outline-none placeholder:text-[var(--ink-3)] focus:ring-1 focus:ring-[var(--accent)]" />
          {guestError && <p className="text-center text-xs text-rose-300">{guestError}</p>}
          <button disabled={guestName.trim().length < 2} className="h-11 w-full rounded-xl bg-[var(--accent)] text-sm font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:bg-[var(--s3)] disabled:text-[var(--ink-3)]">ورود</button>
        </form>
      </div>
    );
  }

  if (channelLoadError && !channel) {
    return (
      <div dir="rtl" className="spatial-shell fixed inset-0 z-50 flex items-center justify-center px-4 text-white">
        <div className="glass-float w-full max-w-md space-y-4 rounded-2xl p-6 text-center">
          <p className="text-base font-semibold">بارگذاری کلاس با مشکل مواجه شد</p>
          <p className="text-sm text-rose-200">{channelLoadError}</p>
          <div className="flex gap-2">
            <Button type="button" onClick={() => { setChannelLoadError(""); setRetrySeq((n) => n + 1); }} className="flex-1 rounded-lg bg-cyan-300 text-slate-950 hover:bg-cyan-200">تلاش مجدد</Button>
            <Button type="button" variant="outline" onClick={handleLeaveClass} className="flex-1 rounded-lg border-white/20 text-white hover:bg-white/10">بازگشت به ورود</Button>
          </div>
        </div>
      </div>
    );
  }

  if (accessAllowed === null || !channel || guestInfo === null) {
    return (
      <div dir="rtl" className="spatial-shell fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 text-white">
        <div className="size-8 animate-spin rounded-full border-2 border-cyan-300/30 border-t-cyan-300" />
        <p className="text-sm text-slate-300">در حال بارگذاری کلاس...</p>
      </div>
    );
  }

  const useLiveKit = playback.enabled || playback.mode === "livekit";
  const isGuestMode = Boolean(guestInfo?.guest);
  const canManageClass = !isGuestMode && Boolean(user && [
    "admin",
    "owner",
    "SUPER_OWNER",
    "ORGANIZATION_OWNER",
    "ADMIN_L1",
    "ADMIN_L2",
  ].includes(user.role));

  async function handleChatMode(mode) {
    await api.setChatMode(username, mode);
    setChatMode(mode);
  }

  async function handleViewerCount(enabled) {
    await api.setViewerCount(username, enabled);
    setChannel((current) => ({ ...current, showViewerCount: enabled }));
  }

  const appearanceStyle = {
    "--background-darkness": `${(appearance?.backgroundDarkness ?? 52) / 100}`,
    "--glass-blur": `${appearance?.glassBlur ?? 22}px`,
    "--glass-opacity": `${(appearance?.glassOpacity ?? 62) / 100}`,
    "--glow-alpha": `${(appearance?.glowIntensity ?? 55) / 260}`,
    "--appearance-image": appearance?.backgroundUrl ? `url(${appearance.backgroundUrl})` : "none",
    "--appearance-image-opacity": appearance?.backgroundUrl ? `${1 - ((appearance?.backgroundDarkness ?? 52) / 130)}` : "0",
  };

  if (channel.mode === "desktop" && useLiveKit && !previewOnly) {
    return (
      <div className="fixed inset-0 z-50">
        <MeetingRoom
          channel={username}
          access={{ showViewerCount: channel.showViewerCount, viewerCount: channel.viewerCount }}
          guest={guestInfo?.guest ? { name: guestInfo.name, canRename: guestInfo.allowGuestRename !== false, onRename: async (name) => { const r = await api.setPublicGuestName(username, name); setGuestInfo((cur) => ({ ...cur, name: r.name })); } } : null}
          mode={channel.mode}
          studioAllowed={Boolean(channel.studioAllowed)}
          maxConcurrentWebcams={channel.maxConcurrentWebcams}
          appearance={appearance?.preset}
          appearanceStyle={appearanceStyle}
          onModeChange={(mode) => setChannel((current) => ({ ...current, mode }))}
          title={channel.streamTitle || channel.displayName}
          organization={channel.organization?.name}
          organizationLogo={channel.organization?.logoUrl || ""}
          isStaff={Boolean(canManageClass)}
          chatEnabled={channel.chatEnabled}
          chatMode={channel.chatMode}
          livekitSettings={livekitStatus?.livekit}
          initialSettings={channel.meeting}
          onLeave={handleLeaveClass}
        />
      </div>
    );
  }

  if (!previewOnly) {
    return (
      <div className="fixed inset-0 z-50">
        <StudioRoom
          channel={username}
          guest={guestInfo?.guest ? { name: guestInfo.name, canRename: guestInfo.allowGuestRename !== false, onRename: async (name) => { const r = await api.setPublicGuestName(username, name); setGuestInfo((cur) => ({ ...cur, name: r.name })); } } : null}
          info={channel}
          isStaff={Boolean(canManageClass)}
          useLiveKit={useLiveKit}
          livekitSettings={livekitStatus?.livekit}
          appearance={appearance?.preset}
          appearanceStyle={appearanceStyle}
          onModeChange={(mode) => setChannel((current) => ({ ...current, mode }))}
          onChannelPatch={(patch) => setChannel((current) => ({ ...current, ...patch }))}
          onLeave={handleLeaveClass}
        />
      </div>
    );
  }

  return (
    <div className="spatial-shell min-h-[calc(100dvh_-_3.5rem)]" data-appearance={appearance?.preset || "aurora"} style={appearanceStyle}>
      <div className={`relative mx-auto grid w-full max-w-[1540px] grid-cols-1 gap-5 px-4 py-5 lg:px-8 ${previewOnly ? "max-w-5xl" : "xl:grid-cols-[minmax(0,1fr)_390px]"}`}>
      <div className="flex min-h-0 flex-col gap-5">
        <div className="glass-float relative aspect-video overflow-hidden rounded-2xl border-[var(--line-strong)] p-1 shadow-[0_30px_100px_rgb(0_0_0_/_0.38)]">
          <div className="pointer-events-none absolute inset-0 z-10 rounded-2xl ring-1 ring-inset ring-white/10" />
          {!previewOnly && !canManageClass && studioRoom && <StudentCallOverlay room={studioRoom} mayRaiseHand={channel.meeting?.studentsMayRaiseHand !== false} />}
          {channel.isLive && useLiveKit ? (
            <LiveKitPlayer
              channel={username}
              poster={channel.thumbnailUrl}
              livekitSettings={livekitStatus?.livekit}
              onTelemetry={setNetworkStats}
              onRoomReady={setStudioRoom}
              className="w-full h-full"
            />
          ) : channel.thumbnailUrl ? (
            <div className="relative w-full h-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={channel.thumbnailUrl}
                alt=""
                className="w-full h-full object-cover opacity-40"
              />
              <div className="absolute inset-0 flex items-center justify-center text-[var(--ink)]">
                {channel.isLive ? "پخش در دسترس نیست" : "کلاس هنوز شروع نشده"}
              </div>
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[var(--ink-2)]">
              {channel.isLive ? "پخش در دسترس نیست" : "کلاس هنوز شروع نشده"}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 px-2">
          <div>
            {channel.organization?.logoUrl && <img src={channel.organization.logoUrl} alt={channel.organization.name || "سازمان"} className="mb-3 h-10 w-auto object-contain" />}
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.18em] text-[var(--accent-ink)]"><Sparkles className="size-3.5" /> Ultra Live classroom</div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {channel.streamTitle || channel.displayName || "کلاس زنده"}
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-3)]">
              {channel.displayName || "کلاس"}{channel.showViewerCount && ` · ${channel.viewerCount || 0} بیننده`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {channel.isLive && <Badge className="live-pulse rounded-full border-rose-300/30 bg-rose-500/15 text-rose-100"><Radio className="size-3" /> LIVE</Badge>}
            {channel.showViewerCount && <div className="glass-float flex items-center gap-2 rounded-full px-3 py-2 text-xs text-[var(--ink-2)]"><Users className="size-3.5 text-[var(--accent-ink)]" /> {channel.viewerCount || 0}</div>}
          </div>
        </div>

      </div>

      {!previewOnly && <div className="flex min-h-0 flex-col gap-3 xl:sticky xl:top-20 xl:h-[calc(100dvh_-_6.5rem)]">
        <div className="relative flex min-h-[480px] flex-1 flex-col overflow-visible">
          <button
            type="button"
            onClick={() => setNetworkOpen((open) => !open)}
            aria-expanded={networkOpen}
            aria-label="کیفیت اتصال"
            title="کیفیت اتصال"
            className="absolute left-3 top-3 z-30 grid size-8 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--pop)] transition hover:border-cyan-300/45"
          >
            <Quality value={networkStats?.reconnecting ? "poor" : networkStats?.connectionQuality} />
          </button>
          {networkOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setNetworkOpen(false)} aria-hidden />
              <div id="network-monitor-panel" className="absolute left-3 top-12 z-30"><NetworkMonitor stats={networkStats} /></div>
            </>
          )}
          <div className="glass-float flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
          <LiveChat key={username} channel={username} initialEnabled={channel.chatEnabled} />
          </div>
        </div>
      </div>}
      </div>
    </div>
  );
}
