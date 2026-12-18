"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { KeyRound, Activity, BarChart3, BookOpen, Building2, CheckCircle2, ClipboardList, Copy, Database, Download, Eye, EyeOff, ExternalLink, FileText, Film, LayoutDashboard, LockKeyhole, Plus, RefreshCw, Server, Settings, ShieldCheck, Trash2, Upload, Users, Wifi, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useModeration } from "@/lib/use-moderation";
import { api, API_URL, RTMP_URL } from "@/lib/api";
import { OrganizationManagement } from "@/components/organization-management";
import { OrganizationWorkspace } from "@/components/organization-workspace";
import { SystemPanel } from "@/components/system-panel";
import { ModeSwitch } from "@/components/meeting/mode-switch";
import { IntegrationsPanel } from "@/components/integrations-panel";

const adminItems = [["overview", "داشبورد", LayoutDashboard], ["live", "کلاس‌های زنده", Activity], ["classes", "کلاس‌ها", BookOpen], ["students", "حضور دانش‌آموزان", Users], ["attendance", "حضور و غیاب", ClipboardList], ["reports", "گزارش‌ها", BarChart3]];
const ownerItems = [["infrastructure", "زیرساخت و سرور", Server], ["load-testing", "تست ظرفیت", Activity], ["admins", "مدیریت ادمین‌ها", ShieldCheck], ["logs", "سیستم لاگ", FileText], ["security", "امنیت", LockKeyhole], ["system", "سیستم و بکاپ", Database], ["settings", "تنظیمات و API", Settings]];
const organizationItems = [["org-recordings", "ضبط‌های کلاس", Film], ["org-students", "کاربران و دانش‌آموزان", Users], ["groups", "گروه‌ها", Users], ["org-admins", "مدیران و اپراتورها", ShieldCheck], ["org-settings", "برندینگ و تنظیمات", Settings]];
const appearancePresets = {
  aurora: { backgroundDarkness: 52, glassOpacity: 62, glassBlur: 22, glowIntensity: 55 },
  gemini: { backgroundDarkness: 44, glassOpacity: 56, glassBlur: 26, glowIntensity: 78 },
  "apple-dark": { backgroundDarkness: 72, glassOpacity: 70, glassBlur: 18, glowIntensity: 28 },
  custom: { backgroundDarkness: 52, glassOpacity: 62, glassBlur: 22, glowIntensity: 55 },
};
const keyOf = (item) => String(item?.id || item?._id || "");
const labelOf = (item) => item?.title || item?.slug || item?.displayName || "کلاس بدون نام";
const dateOf = (value) => value ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "بدون تاریخ";
const persianDateOf = (value) => value ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "full", timeStyle: "short" }).format(new Date(value)) : "بدون تاریخ";

function Empty({ children }) { return <div className="rounded-lg border border-dashed border-[var(--admin-border)] p-8 text-center text-sm text-[var(--admin-muted)]">{children}</div>; }
function Stat({ label, value, detail, tone }) {
  const toneClass = tone === "positive" ? "text-[var(--admin-positive)]" : tone === "negative" ? "text-[var(--admin-negative)]" : "text-[var(--admin-text)]";
  return (
    <div className="rounded-lg border border-[var(--admin-border)] bg-[var(--admin-sheet)] p-4">
      <p className="text-xs font-medium text-[var(--admin-muted)]">{label}</p>
      <p className={`admin-kpi-value mt-2 ${toneClass}`}>{value}</p>
      {detail && <p className="mt-1.5 text-xs text-[var(--admin-muted)]">{detail}</p>}
    </div>
  );
}
function ErrorBox({ message, onRetry }) { return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><span>{message}</span><Button variant="outline" size="sm" onClick={onRetry}><RefreshCw className="size-4" /> تلاش دوباره</Button></div>; }
function AccessSwitch({ checked, onChange, label, detail }) { return <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/50 px-3 py-2 text-sm"><span><span className="block font-medium">{label}</span>{detail && <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>}</span><span className="relative shrink-0"><input type="checkbox" className="peer sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span className="block h-6 w-11 rounded-full bg-muted transition peer-checked:bg-primary after:absolute after:start-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-background after:shadow-sm after:transition peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5" /></span></label>; }

async function copyExactValue(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const element = document.createElement("textarea");
  element.value = value;
  element.setAttribute("readonly", "");
  element.style.position = "fixed";
  element.style.opacity = "0";
  document.body.appendChild(element);
  element.select();
  const copied = document.execCommand("copy");
  element.remove();
  if (!copied) throw new Error("کپی در این مرورگر در دسترس نیست.");
}

function CopyField({ label, value, secret = false, openUrl = "" }) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(false);
  if (!value) return null;
  async function copyValue() {
    try {
      await copyExactValue(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return <div className="space-y-1"><Label>{label}</Label><div className="flex gap-2"><Input readOnly type={secret && !visible ? "password" : "text"} value={value} dir="ltr" className="font-mono text-xs" /><div className="flex shrink-0 gap-1">{secret && <Button type="button" variant="outline" size="icon" onClick={() => setVisible((current) => !current)} aria-label={visible ? "مخفی کردن مقدار" : "نمایش مقدار"}>{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button>}<Button type="button" variant="outline" size="icon" onClick={copyValue} aria-label={`کپی ${label}`}>{copied ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Copy className="size-4" />}</Button></div></div>{(openUrl || label === "لینک ورود ادمین") && <Button type="button" size="sm" className="mt-2" onClick={() => window.open(openUrl || value, "_blank", "noopener,noreferrer")}><ExternalLink className="size-4" /> ورود به کلاس</Button>}{copied && <p className="text-xs text-emerald-600">کپی شد</p>}</div>;
}

function ClassForm({ initial, onCancel, onSave, saving }) {
  const [form, setForm] = useState(initial || { title: "", slug: "", channel: "", description: "", visibility: "private" });
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4 rounded-lg border bg-muted/20 p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">{initial ? "ویرایش کلاس" : "کلاس جدید"}</h3><Button type="button" variant="ghost" size="icon" onClick={onCancel}><X className="size-4" /></Button></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="class-title">عنوان کلاس</Label><Input id="class-title" required value={form.title} onChange={(event) => set("title", event.target.value)} /></div><div className="space-y-2"><Label htmlFor="class-slug">Slug</Label><Input id="class-slug" required dir="ltr" value={form.slug} onChange={(event) => set("slug", event.target.value)} /></div><div className="space-y-2"><Label htmlFor="class-channel">کانال</Label><Input id="class-channel" required dir="ltr" value={form.channel} onChange={(event) => set("channel", event.target.value)} /></div><div className="space-y-2"><Label htmlFor="class-visibility">دسترسی</Label><select id="class-visibility" className="h-8 w-full rounded-lg border bg-background px-2 text-sm" value={form.visibility} onChange={(event) => set("visibility", event.target.value)}><option value="private">خصوصی</option><option value="public">عمومی</option></select></div></div><div className="space-y-2"><Label htmlFor="class-description">توضیحات</Label><textarea id="class-description" className="min-h-24 w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" value={form.description} onChange={(event) => set("description", event.target.value)} /></div><div className="flex gap-2"><Button type="submit" disabled={saving}>{saving ? "در حال ذخیره..." : "ذخیره کلاس"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div></form>;
}

function SessionForm({ onCancel, onSave, saving }) {
  const [form, setForm] = useState({ date: "", startTime: "", endTime: "", duration: "", metadata: "" });
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4 rounded-lg border bg-muted/20 p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">زمان‌بندی جلسه</h3><Button type="button" variant="ghost" size="icon" onClick={onCancel}><X className="size-4" /></Button></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="session-date">تاریخ جلسه</Label><Input id="session-date" type="date" required value={form.date} onChange={(event) => set("date", event.target.value)} /></div><div className="space-y-2"><Label htmlFor="session-start">زمان شروع</Label><Input id="session-start" type="time" required value={form.startTime} onChange={(event) => set("startTime", event.target.value)} /></div><div className="space-y-2"><Label htmlFor="session-end">زمان پایان</Label><Input id="session-end" type="time" value={form.endTime} onChange={(event) => set("endTime", event.target.value)} /></div><div className="space-y-2"><Label htmlFor="session-duration">مدت (دقیقه)</Label><Input id="session-duration" type="number" min="1" value={form.duration} onChange={(event) => set("duration", event.target.value)} /></div></div><div className="space-y-2"><Label htmlFor="session-metadata">توضیحات اختیاری</Label><Input id="session-metadata" value={form.metadata} onChange={(event) => set("metadata", event.target.value)} placeholder="مثلاً فصل سوم ریاضی" /></div><div className="flex gap-2"><Button type="submit" disabled={saving}>{saving ? "در حال ذخیره..." : "ثبت جلسه"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div></form>;
}

function ClassDetails({ selected, legacy, sessions, notes, attendance, onNote, onStartSession }) {
  const [note, setNote] = useState("");
  const [accessMessage, setAccessMessage] = useState("");
  const [studentUrl, setStudentUrl] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [ingress, setIngress] = useState(null);
    if (!selected) return <Empty>لطفاً یک کلاس را برای مشاهده جزئیات انتخاب کنید.</Empty>;
  async function runAction(action) {
    try {
      const result = await action();
      if (result?.url) setStudentUrl(result.url);
      if (result?.publicUrl) setPublicUrl(result.publicUrl);
      if (result?.streamKey) setIngress(result);
      setAccessMessage("عملیات با موفقیت انجام شد.");
    } catch (error) {
      setAccessMessage(error.message || "عملیات انجام نشد.");
    }
  }
  const streamKey = legacy?.streamKeyField || (legacy?.streamKey ? `${legacy.username}?key=${legacy.streamKey}` : "");
  const classUrl = typeof window !== "undefined" ? `${window.location.origin}/channel/${selected.channel}` : `/channel/${selected.channel}`;
  return <div className="space-y-4"><Card><CardHeader><CardTitle className="flex items-center justify-between gap-3"><span>{labelOf(selected)}</span><Badge variant={selected.visibility === "public" ? "default" : "secondary"}>{selected.visibility === "public" ? "عمومی" : "خصوصی"}</Badge></CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><p className="text-muted-foreground">{selected.description || "توضیحی برای این کلاس ثبت نشده است."}</p><div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3"><span dir="ltr">slug: {selected.slug}</span><span dir="ltr">channel: {selected.channel}</span><span>ایجاد: {dateOf(selected.createdAt)}</span></div></CardContent></Card><div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle className="text-base">کلاس و Streaming</CardTitle></CardHeader><CardContent className="space-y-4"><CopyField label="لینک ورود کلاس" value={classUrl} /><Button size="sm" onClick={() => window.open(classUrl, "_blank", "noopener,noreferrer")}><ExternalLink className="size-4" /> ورود به کلاس</Button><CopyField label="LiveKit API URL" value={legacy?.livekitIngressUrl} /><CopyField label="RTMP URL" value={legacy?.rtmpServer || RTMP_URL} /><CopyField label="Stream Key" value={streamKey} secret /><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => void runAction(() => api.createTestLink(selected.channel, "دانش‌آموز تستی"))}><ExternalLink className="size-4" /> لینک تست دانش‌آموز</Button><Button size="sm" variant="outline" onClick={() => void runAction(() => api.setClassAccess(selected.channel, "public"))}>لینک همگانی</Button><Button size="sm" variant="outline" onClick={() => void runAction(() => api.createIngress(selected.channel))}>دریافت کلید LiveKit</Button></div>{studentUrl && <CopyField label="لینک تست" value={studentUrl} />}{publicUrl && <CopyField label="لینک همگانی" value={publicUrl} />}{ingress && <div className="space-y-2"><CopyField label="LiveKit Server" value={ingress.url} /><CopyField label="LiveKit Stream Key" value={ingress.streamKey} secret /></div>}{accessMessage && <p className="text-xs text-muted-foreground">{accessMessage}</p>}</CardContent></Card><Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span>جلسه‌ها</span><Button size="sm" onClick={onStartSession}><Plus className="size-4" /> جلسه</Button></CardTitle></CardHeader><CardContent>{sessions.length ? <div className="space-y-2">{sessions.map((session) => <div key={session._id} className="rounded-md border p-3 text-sm"><div className="flex items-center justify-between gap-2"><span>{session.startedAt ? dateOf(session.startedAt) : "بدون زمان"}</span><Badge variant={session.status === "live" ? "default" : "secondary"}>{session.status === "live" ? "زنده" : session.status === "ended" ? "پایان‌یافته" : "زمان‌بندی‌شده"}</Badge></div>{session.endedAt && <p className="mt-1 text-xs text-muted-foreground">پایان: {dateOf(session.endedAt)}</p>}{session.metadata?.description && <p className="mt-1 text-xs text-muted-foreground">{session.metadata.description}</p>}</div>)}</div> : <Empty>جلسه‌ای ثبت نشده است.</Empty>}</CardContent></Card></div><div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle className="text-base">یادداشت‌های ادمین</CardTitle></CardHeader><CardContent className="space-y-3"><div className="flex gap-2"><Input value={note} placeholder="یادداشت خصوصی برای این کلاس" onChange={(event) => setNote(event.target.value)} /><Button disabled={!note.trim()} onClick={async () => { await onNote(note); setNote(""); }}>ثبت</Button></div>{notes.length ? <div className="space-y-2">{notes.map((item) => <div key={item._id} className="rounded-md border p-3 text-sm"><p>{item.content}</p><p className="mt-2 text-xs text-muted-foreground">{dateOf(item.createdAt)}</p></div>)}</div> : <Empty>یادداشتی ثبت نشده است.</Empty>}</CardContent></Card><Card><CardHeader><CardTitle className="text-base">حضور جلسه اخیر</CardTitle></CardHeader><CardContent>{attendance.length ? <div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-2">دانش‌آموز</th><th className="p-2">ورود</th><th className="p-2">خروج</th></tr></thead><tbody>{attendance.map((row) => <tr key={row._id} className="border-b last:border-0"><td className="p-2">{row.studentId?.name || row.studentId?.externalId || "دانش‌آموز"}</td><td className="p-2">{dateOf(row.joinedAt)}</td><td className="p-2">{row.leftAt ? dateOf(row.leftAt) : "آنلاین"}</td></tr>)}</tbody></table></div> : <Empty>برای این کلاس حضور و غیابی ثبت نشده است.</Empty>}</CardContent></Card></div></div>;
}

function AcademicClassForm({ initial, onCancel, onSave, saving, allowStudioMode = false }) {
  const [form, setForm] = useState(initial ? { ...initial, studioEnabled: allowStudioMode && Boolean(initial.studioEnabled), guestAccess: Boolean(initial.guestAccess), requireGuestPhone: Boolean(initial.requireGuestPhone), allowGuestRename: initial.allowGuestRename !== false } : { title: "", slug: "", description: "", visibility: "private", guestAccess: false, requireGuestPhone: false, allowGuestRename: true, studioEnabled: false, mode: "desktop" });
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <form onSubmit={(event) => { event.preventDefault(); const studioEnabled = allowStudioMode && Boolean(form.studioEnabled); const guestAccess = Boolean(form.guestAccess); onSave({ ...form, studioEnabled, mode: studioEnabled && form.mode === "studio" ? "studio" : "desktop", visibility: guestAccess ? "public" : "private", accessModes: guestAccess ? ["login", "guest"] : ["login"], guestAccess, requireGuestPhone: Boolean(form.requireGuestPhone), allowGuestRename: form.allowGuestRename !== false }); }} className="space-y-4 rounded-lg border bg-muted/20 p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">{initial ? "ویرایش کلاس" : "کلاس جدید"}</h3><Button type="button" variant="ghost" size="icon" onClick={onCancel}><X className="size-4" /></Button></div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="academic-class-title">عنوان کلاس</Label><Input id="academic-class-title" required value={form.title} onChange={(event) => set("title", event.target.value)} /></div><div className="space-y-1.5"><Label htmlFor="academic-class-slug">شناسه کلاس (انگلیسی، در آدرس دامین)</Label><Input id="academic-class-slug" dir="ltr" placeholder="مثلاً math101 (اختیاری)" pattern="[a-zA-Z0-9_]{2,24}" value={form.slug} onChange={(event) => set("slug", event.target.value)} disabled={Boolean(initial)} /><p className="text-[11px] text-muted-foreground">{initial ? "شناسه پس از ساخت ثابت می‌ماند تا لینک کلاس خراب نشود." : "فقط حروف انگلیسی کوچک و عدد؛ هنگام ساخت یک کد امنیتی تصادفی (هش) به انتهای آن اضافه می‌شود تا لینک کلاس قابل حدس نباشد."}</p></div></div>{allowStudioMode && <div className="space-y-2"><AccessSwitch checked={Boolean(form.studioEnabled)} onChange={(checked) => setForm((cur) => ({ ...cur, studioEnabled: checked, mode: checked ? cur.mode : "desktop" }))} label="فعال‌سازی حالت استودیویی (OBS)" detail="در صورت غیرفعال بودن، گزینهٔ استودیویی در تنظیمات کلاس نمایش داده نمی‌شود." />{form.studioEnabled && <div className="grid gap-2 pt-1 sm:grid-cols-2">{[["desktop", "دسکتاپی / آنلاین", "اتاق تعاملی: وب‌کم، میکروفون، اسکرین‌شیر، تخته و فایل"], ["studio", "استودیویی", "پخش با OBS؛ دانش‌آموزان تماشا می‌کنند و ادمین می‌تواند تماس بگیرد"]].map(([value, title, hint]) => <button key={value} type="button" onClick={() => set("mode", value)} className={`rounded-xl border p-3 text-right transition ${(form.mode || "desktop") === value ? "border-primary bg-primary/10 ring-2 ring-primary/30" : "hover:bg-muted/40"}`}><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></button>)}</div>}</div>}<div className="space-y-2"><Label>تنظیمات دسترسی و ورود مهمان</Label><div className="grid gap-2 sm:grid-cols-2"><AccessSwitch checked={Boolean(form.guestAccess)} onChange={(v) => set("guestAccess", v)} label="ورود مهمان باز باشد" detail="اگر خاموش باشد فقط کاربران عضو وارد می‌شوند" />{form.guestAccess && <AccessSwitch checked={Boolean(form.requireGuestPhone)} onChange={(v) => set("requireGuestPhone", v)} label="الزام شماره موبایل مهمان" detail="نام نمایش داده می‌شود و شماره در دیتابیس ثبت می‌شود" />}{form.guestAccess && <AccessSwitch checked={form.allowGuestRename !== false} onChange={(v) => set("allowGuestRename", v)} label="اجازه تغییر نام توسط مهمان" detail="امکان ویرایش نام در هدر کلاس" />}</div></div><div className="space-y-2"><Label htmlFor="academic-class-description">توضیحات</Label><textarea id="academic-class-description" className="min-h-24 w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring" value={form.description} onChange={(event) => set("description", event.target.value)} /></div><div className="flex gap-2"><Button type="submit" disabled={saving}>{saving ? "در حال ذخیره..." : "ذخیره کلاس"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div></form>;
}

function LegacyAcademicModeration({ classId, attendance }) {
  const moderation = useModeration(classId, "class");
  const [roster, setRoster] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api.classModerationStudents(classId).then((rows) => { if (!cancelled) { setRoster(rows); setError(""); } }).catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [classId, moderation.items]);
  const students = [...new Map([
    ...(attendance || []).map((row) => row.studentId).filter((student) => student?.externalId),
    ...roster,
    ...moderation.items.map((item) => item.studentId || { externalId: item.externalUserId, name: item.externalUserId }),
  ].map((student) => [student.externalId, student])).values()];
  return <Card><CardHeader><CardTitle className="text-base">مدیریت محدودیت دانش‌آموزان</CardTitle></CardHeader><CardContent className="space-y-3">
    {(error || moderation.error) && <p role="alert" className="text-sm text-destructive">{error || moderation.error}</p>}
    {students.length ? students.map((student) => <div key={student.externalId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
      <div><p className="font-medium">{student.name || student.externalId}</p><p className="text-xs text-muted-foreground" dir="ltr">{student.externalId}</p></div>
      <div className="flex flex-wrap gap-2">{["mute", "ban"].map((type) => {
        const active = moderation.restrictionFor(student.externalId, type);
        return <Button key={type} size="sm" variant={type === "ban" ? "destructive" : "outline"} disabled={moderation.busy || !moderation.ready} onClick={() => void moderation.change(student, type)}>
          {type === "ban" ? (active ? "رفع بن (Unban)" : "مسدودکردن") : (active ? "رفع سکوت (Unmute)" : "ساکت‌کردن")}
        </Button>;
      })}</div>
    </div>) : <Empty>دانش‌آموزی برای این کلاس ثبت نشده است.</Empty>}
  </CardContent></Card>;
}

function ClassAccessControls({ selected, onUpdated }) {
  const [guestAccess, setGuestAccess] = useState(Boolean(selected.guestAccess));
  const [requireGuestPhone, setRequireGuestPhone] = useState(Boolean(selected.requireGuestPhone));
  const [allowGuestRename, setAllowGuestRename] = useState(selected.allowGuestRename !== false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const classUrl = typeof window !== "undefined" ? `${window.location.origin}/channel/${selected.slug}` : `/channel/${selected.slug}`;

  async function save(patch) {
    setSaving(true); setMessage("");
    try {
      const updated = await api.updateClassAccess(selected.slug, patch);
      setGuestAccess(Boolean(updated.guestAccess));
      setRequireGuestPhone(Boolean(updated.requireGuestPhone));
      setAllowGuestRename(updated.allowGuestRename !== false);
      onUpdated?.({ ...selected, guestAccess: updated.guestAccess, requireGuestPhone: updated.requireGuestPhone, allowGuestRename: updated.allowGuestRename, visibility: updated.guestAccess ? "public" : "private" });
      setMessage("تنظیمات دسترسی با کلاس همگام‌سازی شد.");
    } catch (error) {
      setMessage(error.message || "ذخیره تنظیمات دسترسی انجام نشد.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/25 p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">دسترسی و ورود به کلاس (همگام با منوی داخل کلاس)</p>
          <p className="mt-0.5 text-xs text-muted-foreground">دو حالت یکپارچه: فقط کاربران عضو یا ورود مهمان باز</p>
        </div>
        {saving && <span className="text-xs text-muted-foreground">در حال ذخیره...</span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <AccessSwitch checked={guestAccess} onChange={(v) => void save({ guestAccess: v })} label="ورود مهمان باز باشد" detail={guestAccess ? "مهمان‌ها با لینک کلاس و وارد کردن نام وارد می‌شوند" : "بسته — فقط کاربران عضو با نام کاربری و رمز وارد می‌شوند"} />
        {guestAccess && <AccessSwitch checked={requireGuestPhone} onChange={(v) => void save({ requireGuestPhone: v })} label="الزام شماره موبایل مهمان" detail="نام در کلاس نمایش داده می‌شود و شماره فقط در دیتابیس ثبت می‌شود" />}
        {guestAccess && <AccessSwitch checked={allowGuestRename} onChange={(v) => void save({ allowGuestRename: v })} label="اجازه تغییر نام توسط مهمان" detail="مهمان بتواند نام نمایشی خود را در هدر کلاس عوض کند" />}
      </div>
      <CopyField label={guestAccess ? "لینک ورود مهمان و کلاس" : "لینک ورود اعضای کلاس"} value={classUrl} />
      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}

function LegacyClassOperations({ selected, legacy, allowStudioMode = false }) {
  const [studentUrl, setStudentUrl] = useState(""); const [ingress, setIngress] = useState(null); const [message, setMessage] = useState("");
  const classChannel = selected.slug;
  const classUrl = typeof window !== "undefined" ? `${window.location.origin}/channel/${classChannel}` : `/channel/${classChannel}`;
  const previewUrl = `${classUrl}?preview=1`;
  async function makeStudentLink() { try { const result = await api.createTestLink(classChannel, "دانش‌آموز تستی"); setStudentUrl(result.url || ""); setMessage("لینک تست دانش‌آموز آماده شد."); } catch (error) { setMessage(error.message); } }
  async function createIngress() { try { setIngress(await api.createIngress(classChannel)); setMessage("کلید LiveKit آماده شد."); } catch (error) { setMessage(error.message); } }
  const accessModes = selected.accessModes?.length ? selected.accessModes : [selected.visibility === "public" ? "public" : "login"];
  const accessLabels = { login: "ورود دانش‌آموز", api: "API", public: "لینک عمومی", guest: "ورود مهمان" };
  return <Card><CardHeader><CardTitle className="text-base">ابزارهای کلاس</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid gap-3 sm:grid-cols-2"><CopyField label="لینک ورود ادمین" value={classUrl} /><CopyField label="لینک بررسی پلیر بدون چت" value={previewUrl} /></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => window.open(previewUrl, "_blank", "noopener,noreferrer")}><ExternalLink className="size-4" /> بازکردن پلیر خالی</Button><Button size="sm" variant="outline" onClick={() => void makeStudentLink()}><ExternalLink className="size-4" /> ساخت لینک تست دانش‌آموز</Button></div>{studentUrl && <CopyField label="لینک تست دانش‌آموز" value={studentUrl} />}<div className="rounded-lg border p-3"><p className="mb-2 text-sm font-medium">روش‌های ورود فعال</p><div className="flex flex-wrap gap-2">{accessModes.map((mode) => <Badge key={mode} variant={mode === "public" || mode === "guest" ? "default" : "secondary"}>{accessLabels[mode] || mode}</Badge>)}</div><p className="mt-2 text-xs text-muted-foreground">برای تغییر این موارد، کلاس را ویرایش کنید.</p></div>{allowStudioMode && <div className="space-y-3"><CopyField label="کلید Stream" value={legacy?.streamKey} secret /><CopyField label="آدرس RTMP" value={legacy?.rtmpServer || RTMP_URL} /><CopyField label="کلید LiveKit" value={legacy?.livekitStreamKey || ingress?.streamKey} secret /><Button size="sm" variant="outline" onClick={() => void createIngress()}>دریافت/تازه‌سازی کلید LiveKit</Button></div>}{message && <p className="text-xs text-muted-foreground">{message}</p>}</CardContent></Card>;
}

function LegacyStreamingClasses({ classes, selected, setSelected, editing, setEditing, sessions, notes, attendance, legacyChannels, onSave, onDelete, onNote, onStartSession, busy }) {
  const latestAttendance = selected ? attendance[((sessions[keyOf(selected)] || [])[0] || {})._id] || [] : [];
  const selectedSessions = selected ? sessions[keyOf(selected)] || [] : [];
  const legacy = legacyChannels.find((item) => item.username === selected?.slug);
  return <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]"><Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span>کلاس‌ها</span><Button size="sm" onClick={() => setEditing({ title: "", slug: "", description: "", visibility: "private" })}><Plus className="size-4" /> جدید</Button></CardTitle></CardHeader><CardContent className="space-y-2">{classes.length ? classes.map((item) => <div key={keyOf(item)} className={`flex items-center gap-2 rounded-md border p-3 ${selected && keyOf(selected) === keyOf(item) ? "border-primary bg-primary/5" : ""}`}><button className="min-w-0 flex-1 text-right" onClick={() => { setSelected(item); setEditing(null); }}><p className="truncate text-sm font-medium">{labelOf(item)}</p><p className="mt-1 truncate text-xs text-muted-foreground" dir="ltr">{item.slug}</p></button><Badge variant={item.visibility === "public" ? "default" : "secondary"}>{item.visibility === "public" ? "عمومی" : "خصوصی"}</Badge><Button variant="ghost" size="icon" onClick={() => setEditing(item)} aria-label="ویرایش"><FileText className="size-4" /></Button><Button variant="ghost" size="icon" className="text-destructive" onClick={() => onDelete(item)} disabled={busy} aria-label="حذف"><Trash2 className="size-4" /></Button></div>) : <Empty>کلاسی ثبت نشده است.</Empty>}</CardContent></Card><div className="space-y-4">{editing ? <AcademicClassForm initial={editing.id ? editing : null} onCancel={() => setEditing(null)} onSave={onSave} saving={busy} /> : selected ? <><Card><CardHeader><CardTitle className="flex items-center justify-between gap-3"><span>{labelOf(selected)}</span><Badge variant={selected.visibility === "public" ? "default" : "secondary"}>{selected.visibility === "public" ? "عمومی" : "خصوصی"}</Badge></CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><p className="text-muted-foreground">{selected.description || "توضیحی برای این کلاس ثبت نشده است."}</p><p className="text-xs text-muted-foreground">شناسه کلاس: <span dir="ltr">{selected.slug}</span></p></CardContent></Card><ClassOperations key={keyOf(selected)} selected={selected} legacy={legacy} /><Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span>جلسه‌ها</span><Button size="sm" onClick={onStartSession}><Plus className="size-4" /> جلسه</Button></CardTitle></CardHeader><CardContent>{selectedSessions.length ? <div className="space-y-2">{selectedSessions.map((session) => <div key={session._id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><span>{persianDateOf(session.startedAt)}</span><Badge variant={session.status === "live" ? "default" : "secondary"}>{session.status === "live" ? "در حال برگزاری" : session.status === "ended" ? "پایان‌یافته" : "زمان‌بندی‌شده"}</Badge></div>)}</div> : <Empty>جلسه‌ای برای این کلاس ثبت نشده است.</Empty>}</CardContent></Card><AcademicModeration classId={keyOf(selected)} attendance={latestAttendance} /></> : <Empty>برای مشاهده جزئیات، یک کلاس را انتخاب کنید.</Empty>}</div></div>;
}

function LegacyAcademicClasses({ classes, selected, setSelected, editing, setEditing, sessions, notes, attendance, legacyChannels, onSave, onDelete, onNote, onStartSession, busy }) {
  const legacy = legacyChannels.find((item) => item.username === selected?.channel);
  return <div className="grid gap-4 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.5fr)]"><Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span>کلاس‌ها</span><Button size="sm" onClick={() => setEditing({ title: "", slug: "", channel: "", description: "", visibility: "private" })}><Plus className="size-4" /> جدید</Button></CardTitle></CardHeader><CardContent className="space-y-2">{classes.length ? classes.map((item) => <div key={keyOf(item)} className={`flex items-center gap-2 rounded-md border p-3 ${selected && keyOf(selected) === keyOf(item) ? "border-primary bg-primary/5" : ""}`}><button className="min-w-0 flex-1 text-right" onClick={() => { setSelected(item); setEditing(null); }}><p className="truncate text-sm font-medium">{labelOf(item)}</p><p className="mt-1 truncate text-xs text-muted-foreground" dir="ltr">{item.slug}</p></button><Badge variant={item.visibility === "public" ? "default" : "secondary"}>{item.visibility === "public" ? "عمومی" : "خصوصی"}</Badge><Button variant="ghost" size="icon" onClick={() => setEditing(item)} aria-label="ویرایش"><FileText className="size-4" /></Button><Button variant="ghost" size="icon" className="text-destructive" onClick={() => onDelete(item)} disabled={busy} aria-label="حذف"><Trash2 className="size-4" /></Button></div>) : <Empty>کلاسی ثبت نشده است.</Empty>}</CardContent></Card><div className="space-y-4">{editing ? <ClassForm initial={editing.id ? editing : null} onCancel={() => setEditing(null)} onSave={onSave} saving={busy} /> : <>{selected && <ClassDetails selected={selected} legacy={legacy} sessions={sessions[keyOf(selected)] || []} notes={notes[keyOf(selected)] || []} attendance={((sessions[keyOf(selected)] || [])[0] ? attendance[(sessions[keyOf(selected)] || [])[0]._id] || [] : [])} onNote={onNote} onStartSession={onStartSession} />} {selected && <ClassModeration channel={selected.channel} />}</>}</div></div>;
}

function ClassesClosed({ classes, selected, setSelected, editing, setEditing, sessions, notes, attendance, legacyChannels, onSave, onUpdated, onDelete, onNote, onStartSession, busy, allowStudioMode = false }) {
  const [noteDraft, setNoteDraft] = useState("");
  const selectedSessions = selected ? sessions[keyOf(selected)] || [] : [];
  const selectedNotes = selected ? notes[keyOf(selected)] || [] : [];
  const latestAttendance = selected ? attendance[((selectedSessions[0] || {})._id)] || [] : [];
  const legacy = legacyChannels.find((item) => item.username === selected?.slug);
  return <div className="grid gap-6 xl:grid-cols-[minmax(280px,0.75fr)_minmax(0,1.5fr)]"><Card className="overflow-hidden border-[var(--admin-border)] shadow-none"><CardHeader><CardTitle className="flex items-center justify-between text-sm font-semibold"><span>فهرست کلاس‌ها ({classes.length})</span><Button size="sm" onClick={() => setEditing({ title: "", slug: "", description: "", visibility: "private", guestAccess: false, studioEnabled: false, mode: "desktop" })}><Plus className="size-4" /> کلاس جدید</Button></CardTitle></CardHeader><CardContent className="admin-scroll space-y-1.5">{classes.length ? classes.map((item) => <div key={keyOf(item)} className={`flex items-center gap-2 rounded-lg border p-2.5 transition ${selected && keyOf(selected) === keyOf(item) ? "border-[var(--admin-accent)] bg-[var(--admin-raised)]" : "border-[var(--admin-rule)] hover:bg-[var(--admin-raised)]/60"}`}><button className="min-w-0 flex-1 text-right" onClick={() => { setSelected(item); setEditing(null); }}><p className="truncate text-sm font-medium">{labelOf(item)}</p><p className="mt-0.5 truncate font-mono text-xs text-[var(--admin-muted)]" dir="ltr">{item.slug}</p></button><Badge variant={item.guestAccess ? "default" : "secondary"}>{item.guestAccess ? "مهمان باز" : "اعضا"}</Badge><Button variant="ghost" size="icon" onClick={() => setEditing(item)} aria-label="ویرایش"><FileText className="size-4" /></Button><Button variant="ghost" size="icon" className="text-destructive" onClick={() => onDelete(item)} disabled={busy} aria-label="حذف"><Trash2 className="size-4" /></Button></div>) : <Empty>کلاسی ثبت نشده است.</Empty>}</CardContent></Card><div className="space-y-4">{editing ? <AcademicClassForm initial={editing.id ? editing : null} onCancel={() => setEditing(null)} onSave={onSave} saving={busy} allowStudioMode={allowStudioMode} /> : selected ? <><Card className="border-[var(--admin-border)] shadow-none"><CardHeader><CardTitle className="flex items-center justify-between gap-3 text-base"><span>{labelOf(selected)}</span><div className="flex items-center gap-2">{allowStudioMode && <Badge variant="outline">{selected.mode === "studio" ? "استودیویی" : "دسکتاپی"}</Badge>}<Badge variant={selected.guestAccess ? "default" : "secondary"}>{selected.guestAccess ? "مهمان باز" : "فقط اعضا"}</Badge></div></CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p className="text-[var(--admin-muted)]">{selected.description || "توضیحی برای این کلاس ثبت نشده است."}</p><div className="flex flex-wrap gap-4 text-xs text-[var(--admin-muted)]"><span className="font-mono" dir="ltr">slug: {selected.slug}</span><span>ایجاد: {dateOf(selected.createdAt)}</span></div></CardContent></Card><ClassOperations key={keyOf(selected)} selected={selected} legacy={legacy} onUpdated={onUpdated} allowStudioMode={allowStudioMode} /><details className="admin-disclosure" open><summary>جلسه‌ها ({selectedSessions.length})</summary><div className="admin-disclosure-content"><div className="mb-3 flex justify-end"><Button size="sm" onClick={onStartSession}><Plus className="size-4" /> ثبت جلسه</Button></div>{selectedSessions.length ? <div className="admin-scroll space-y-2">{selectedSessions.map((session) => <div key={session._id} className="rounded-lg border border-[var(--admin-border)] p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span>{persianDateOf(session.startedAt)}</span><div className="flex items-center gap-2"><Badge variant={session.status === "live" ? "default" : "secondary"}>{session.status === "live" ? "در حال برگزاری" : session.status === "ended" ? "پایان‌یافته" : "زمان‌بندی‌شده"}</Badge><Button size="sm" variant="outline" onClick={() => { window.location.href = `${API_URL}/api/sessions/${session._id}/attendance/export`; }}>خروجی CSV (حضور و آی‌پی)</Button></div></div>{session.endedAt && <p className="mt-1 text-xs text-[var(--admin-muted)]">پایان: {persianDateOf(session.endedAt)}</p>}{session.metadata?.description && <p className="mt-1 text-xs text-[var(--admin-muted)]">{session.metadata.description}</p>}</div>)}</div> : <Empty>جلسه‌ای ثبت نشده است.</Empty>}</div></details><Card className="border-[var(--admin-border)] shadow-none"><CardHeader><CardTitle className="text-sm font-semibold">یادداشت‌های ادمین</CardTitle></CardHeader><CardContent className="space-y-3"><div className="flex gap-2"><Input value={noteDraft} placeholder="یادداشت خصوصی برای این کلاس" onChange={(event) => setNoteDraft(event.target.value)} /><Button disabled={!noteDraft.trim()} onClick={async () => { await onNote(noteDraft); setNoteDraft(""); }}>ثبت</Button></div>{selectedNotes.length ? <div className="admin-scroll space-y-2">{selectedNotes.map((item) => <div key={item._id} className="rounded-lg border border-[var(--admin-rule)] p-3 text-sm"><p>{item.content}</p><p className="mt-1.5 text-xs text-[var(--admin-muted)]">{dateOf(item.createdAt)}</p></div>)}</div> : <Empty>یادداشتی ثبت نشده است.</Empty>}</CardContent></Card><AcademicModeration classId={keyOf(selected)} attendance={latestAttendance} /></> : <Empty>برای مشاهده جزئیات، یک کلاس را انتخاب کنید.</Empty>}</div></div>;
}

function Classes(props) { return <ClassesClosed {...props} />; }

function ClassFileManager({ channel }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    let alive = true;
    api.meetingState(channel)
      .then((res) => { if (alive) { setFiles(Array.isArray(res?.files) ? res.files : []); setLoading(false); } })
      .catch(() => { if (alive) { setFiles([]); setLoading(false); } });
    return () => { alive = false; };
  }, [channel]);

  async function refreshFiles() {
    try {
      const res = await api.meetingState(channel);
      setFiles(Array.isArray(res?.files) ? res.files : []);
    } catch { /* ignore */ }
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setMessage("");
    try {
      await api.meetingUploadFile(channel, file);
      await refreshFiles();
      setMessage(`فایل «${file.name}» با موفقیت آپلود شد و در کلاس قابل نمایش است.`);
    } catch (err) {
      setMessage(err.message || "آپلود فایل انجام نشد.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(file) {
    if (!window.confirm(`فایل «${file.name}» حذف شود؟`)) return;
    setMessage("");
    try {
      await api.meetingDeleteFile(channel, file.id);
      setFiles((cur) => cur.filter((f) => f.id !== file.id));
      setMessage("فایل حذف شد.");
    } catch (err) {
      setMessage(err.message || "حذف فایل انجام نشد.");
    }
  }

  const fmtSize = (b) => (!b ? "—" : b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`);

  return (
    <div className="space-y-3 rounded-2xl border border-border/80 bg-muted/25 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">مدیریت فایل‌های کلاس ({files.length})</p>
          <p className="mt-0.5 text-xs text-muted-foreground">فایل‌های PDF، تصویر، ویدیو یا صوت را پیش از شروع کلاس آپلود یا مدیریت کنید</p>
        </div>
        <div>
          <input ref={inputRef} type="file" onChange={handleUpload} className="hidden" />
          <Button type="button" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
            <Upload className="ml-1.5 size-4" />{uploading ? "در حال آپلود..." : "آپلود فایل برای کلاس"}
          </Button>
        </div>
      </div>
      {message && <p className="text-xs text-muted-foreground">{message}</p>}
      {loading ? (
        <p className="text-xs text-muted-foreground">در حال دریافت فایل‌ها...</p>
      ) : files.length === 0 ? (
        <p className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">هنوز فایلی برای این کلاس آپلود نشده است.</p>
      ) : (
        <div className="max-h-56 space-y-1.5 overflow-y-auto">
          {files.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 rounded-lg border bg-background/60 px-3 py-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{f.name}</p>
                <p className="text-[11px] text-muted-foreground" dir="ltr">{fmtSize(f.size)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" size="icon" variant="ghost" aria-label="دانلود فایل" onClick={() => window.open(`${API_URL}${f.url}?download=1`, "_blank", "noopener,noreferrer")}>
                  <Download className="size-4" />
                </Button>
                <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label="حذف فایل" onClick={() => void handleDelete(f)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ClassOperations({ selected, legacy, onUpdated, allowStudioMode = false }) {
  const [mode, setMode] = useState(selected.mode || "desktop");
  const [studioEnabled, setStudioEnabled] = useState(Boolean(selected.studioEnabled));
  const [studioError, setStudioError] = useState("");
  const canUseStudio = Boolean(allowStudioMode && (selected.planAllowsStudio ?? true));
  async function toggleStudio(checked) {
    setStudioError("");
    try {
      const updated = await api.updatePhase2Class(keyOf(selected), { studioEnabled: checked, mode: checked ? mode : "desktop" });
      setStudioEnabled(Boolean(updated.studioEnabled));
      setMode(updated.mode || "desktop");
      onUpdated?.(updated);
    } catch (err) {
      setStudioError(err.message || "تغییر وضعیت حالت استودیویی انجام نشد.");
    }
  }
  return <details className="admin-disclosure" open><summary>ابزارهای کلاس</summary><div className="admin-disclosure-content space-y-4">{canUseStudio && <div className="space-y-2 rounded-xl border p-3 text-xs"><AccessSwitch checked={studioEnabled} onChange={(v) => void toggleStudio(v)} label="فعال بودن حالت استودیویی برای این کلاس" detail="با غیرفعال کردن، حالت استودیویی از منوی تنظیمات داخل کلاس حذف می‌شود." />{studioError && <p className="text-xs text-destructive">{studioError}</p>}{Boolean(selected.studioAllowed ?? studioEnabled) && <div className="flex flex-wrap items-center gap-3 pt-1"><span className="font-medium">حالت فعلی کلاس:</span><span className="rounded-xl bg-slate-900 p-0.5"><ModeSwitch channel={selected.slug} mode={mode} studioAllowed={Boolean(selected.studioAllowed ?? studioEnabled)} onChange={(next) => { setMode(next); onUpdated?.({ ...selected, mode: next }); }} /></span></div>}</div>}<ClassAccessControls selected={selected} onUpdated={onUpdated} /><ClassFileManager key={`files:${selected.slug}`} channel={selected.slug} /><div className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-xs"><span className="font-medium">گزارش حضور و غیاب:</span><Button size="sm" variant="outline" onClick={() => { window.location.href = `${API_URL}/api/classes/${selected.id || selected.slug}/reports/attendance?format=csv`; }}>دانلود CSV (قابل‌باز در Excel)</Button></div><LegacyClassOperations selected={selected} legacy={legacy} allowStudioMode={canUseStudio && studioEnabled} /></div></details>;
}

function AcademicModeration({ classId, attendance }) {
  return <details className="admin-disclosure"><summary>محدودیت دانش‌آموزان</summary><div className="admin-disclosure-content admin-scroll"><LegacyAcademicModeration classId={classId} attendance={attendance} /></div></details>;
}

function Overview({ classes, liveSessions, onlineRows, recentSessions, livekit }) { return <div className="space-y-6"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={BookOpen} label="کلاس‌ها" value={classes.length} detail="کلاس‌های قابل مدیریت" /><Stat icon={Activity} label="جلسه‌های زنده" value={liveSessions.length} detail="بر اساس وضعیت ثبت‌شده" /><Stat icon={Users} label="دانش‌آموزان آنلاین" value={onlineRows.length} detail="حضورهای باز" /><Stat icon={ClipboardList} label="جلسه‌های اخیر" value={recentSessions.length} detail="آخرین داده‌های موجود" /></div><div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]"><Card><CardHeader><CardTitle className="text-base">جلسه‌های اخیر</CardTitle></CardHeader><CardContent>{recentSessions.length ? <div className="space-y-2">{recentSessions.map((item) => <div key={item._id} className="flex items-center justify-between rounded-md border p-3 text-sm"><span>{dateOf(item.startedAt)}</span><Badge variant={item.status === "live" ? "default" : "secondary"}>{item.status === "live" ? "زنده" : item.status === "ended" ? "پایان‌یافته" : "زمان‌بندی‌شده"}</Badge></div>)}</div> : <Empty>هنوز جلسه‌ای ثبت نشده است.</Empty>}</CardContent></Card><Card><CardHeader><CardTitle className="text-base">وضعیت سیستم</CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><div className="flex items-center justify-between"><span className="flex items-center gap-2"><Database className="size-4" /> API مدیریت</span><span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="size-4" /> متصل</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2"><Wifi className="size-4" /> LiveKit</span><span className={livekit?.livekit?.enabled ? "text-emerald-600" : "text-muted-foreground"}>{livekit?.livekit?.enabled ? "فعال" : "وضعیت نامشخص"}</span></div></CardContent></Card></div></div>; }
function Students({ students, attendance }) {
  const [query, setQuery] = useState(""); const [status, setStatus] = useState("all");
  const rows = students.map((student) => { const records = attendance.filter((row) => String(row.studentId?._id || row.studentId?.externalId) === String(student._id || student.externalId)); const online = records.some((row) => !row.leftAt); return { student, records, online }; }).filter(({ student, online }) => { const text = `${student.name || ""} ${student.externalId || ""}`.toLowerCase(); return (!query.trim() || text.includes(query.trim().toLowerCase())) && (status === "all" || (status === "online" ? online : !online)); });
  return <Card><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><CardTitle>دانش‌آموزان</CardTitle><div className="flex flex-wrap gap-2"><Input aria-label="جست‌وجوی دانش‌آموز" placeholder="جست‌وجو نام یا شناسه" value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label="فیلتر وضعیت" className="h-9 rounded-md border bg-background px-2 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">همه وضعیت‌ها</option><option value="online">آنلاین</option><option value="offline">خارج‌شده</option></select></div></div></CardHeader><CardContent>{rows.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map(({ student, records, online }) => <div key={student._id || student.externalId} className="rounded-lg border p-4"><div className="flex items-start justify-between gap-2"><p className="font-medium">{student.name || "بدون نام"}</p><Badge variant={online ? "default" : "secondary"}>{online ? "آنلاین" : "خارج‌شده"}</Badge></div><p className="mt-1 text-xs text-muted-foreground" dir="ltr">{student.externalId}</p><p className="mt-3 text-xs text-muted-foreground">{records.length} رکورد حضور</p></div>)}</div> : <Empty>{students.length ? "دانش‌آموزی با این فیلتر پیدا نشد." : "با ثبت حضور دانش‌آموزان، این فهرست تکمیل می‌شود."}</Empty>}</CardContent></Card>;
}

function ClassModeration({ channel }) {
  const [students, setStudents] = useState([]); const [moderation, setModeration] = useState([]); const [message, setMessage] = useState(""); const [busy, setBusy] = useState("");
  async function load() { const [active, restrictions] = await Promise.all([api.activeStudents(channel), api.listModeration(channel)]); setStudents(active || []); setModeration(restrictions || []); }
  useEffect(() => { Promise.resolve().then(load).catch((err) => setMessage(err.message)); }, [channel]);
  async function change(student, type) { const externalUserId = student.externalUserId; setBusy(`${type}:${externalUserId}`); try { await api.moderate(channel, { externalUserId, type, scope: "permanent", reason: "مدیریت پنل" }); await load(); setMessage(type === "ban" ? "دانش‌آموز مسدود شد." : "دانش‌آموز میوت شد."); } catch (err) { setMessage(err.message); } finally { setBusy(""); } }
  async function remove(item) { setBusy(item._id); try { await api.removeModeration(item._id); await load(); setMessage("محدودیت برداشته شد."); } catch (err) { setMessage(err.message); } finally { setBusy(""); } }
  const activeRestriction = (externalUserId) => moderation.find((item) => item.externalUserId === externalUserId && (item.scope === "permanent" || new Date(item.expiresAt) > new Date()));
  return <Card><CardHeader><CardTitle className="text-base">دانش‌آموزان فعال و کنترل دسترسی</CardTitle></CardHeader><CardContent className="space-y-3">{message && <p className="text-sm text-muted-foreground">{message}</p>}{students.length ? students.map((student) => { const restriction = activeRestriction(student.externalUserId); return <div key={`${student.externalUserId}-${student.sessionId}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><div><p className="font-medium">{student.displayName || "دانش‌آموز"}</p><p className="text-xs text-muted-foreground" dir="ltr">{student.externalUserId}</p><p className="text-xs text-muted-foreground">آخرین فعالیت: {dateOf(student.lastSeenAt)}</p></div><div className="flex flex-wrap gap-2">{restriction ? <><Badge variant="destructive">{restriction.type === "ban" ? "مسدود" : "میوت"}</Badge><Button size="sm" variant="outline" onClick={() => void remove(restriction)} disabled={busy === restriction._id}>رفع محدودیت</Button></> : <><Button size="sm" variant="outline" onClick={() => void change(student, "mute")} disabled={Boolean(busy)}>میوت</Button><Button size="sm" variant="destructive" onClick={() => void change(student, "ban")} disabled={Boolean(busy)}>مسدود کردن</Button></>}</div></div>; }) : <Empty>دانش‌آموز فعال این کلاس وجود ندارد.</Empty>}</CardContent></Card>;
}
function Attendance({ classes, sessions, attendance }) {
  const [classId, setClassId] = useState("all"); const [sessionId, setSessionId] = useState("all");
  const availableSessions = classId === "all" ? Object.entries(sessions).flatMap(([ownerClassId, list]) => list.map((session) => ({ ...session, classId: ownerClassId }))) : (sessions[classId] || []).map((session) => ({ ...session, classId }));
  const rows = availableSessions.filter((session) => sessionId === "all" || String(session._id) === String(sessionId)).flatMap((session) => (attendance[session._id] || []).map((row) => ({ ...row, classId: session.classId, sessionId: session._id })));
  function changeClass(value) { setClassId(value); setSessionId("all"); }
  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-base font-semibold">گزارش حضور و غیاب و آی‌پی اتصال</h2><div className="flex flex-wrap gap-2"><select aria-label="انتخاب کلاس" className="h-9 rounded-md border border-[var(--admin-border)] bg-[var(--admin-sheet)] px-2 text-sm" value={classId} onChange={(event) => changeClass(event.target.value)}><option value="all">همه کلاس‌ها</option>{classes.map((item) => <option key={keyOf(item)} value={keyOf(item)}>{labelOf(item)}</option>)}</select><select aria-label="انتخاب تاریخ و جلسه" className="h-9 rounded-md border border-[var(--admin-border)] bg-[var(--admin-sheet)] px-2 text-sm" value={sessionId} onChange={(event) => setSessionId(event.target.value)}><option value="all">همه جلسه‌ها</option>{availableSessions.map((session) => <option key={session._id} value={session._id}>{persianDateOf(session.startedAt)} · {labelOf(classes.find((item) => keyOf(item) === session.classId))}</option>)}</select>{sessionId !== "all" && <Button size="sm" variant="outline" onClick={() => { window.location.href = `${API_URL}/api/sessions/${sessionId}/attendance/export`; }}>خروجی CSV جلسه</Button>}</div></div>{rows.length ? <div className="overflow-x-auto"><table className="admin-table"><thead><tr><th>کلاس</th><th>نام</th><th>نوع</th><th>شماره موبایل</th><th>آی‌پی اتصال</th><th>زمان ورود</th><th>وضعیت</th></tr></thead><tbody>{rows.map((row) => <tr key={row._id}><td>{labelOf(classes.find((item) => keyOf(item) === row.classId))}</td><td className="font-medium">{row.displayName || row.studentId?.name || row.studentId?.externalId || row.externalUserId || "کاربر"}</td><td><Badge variant="outline">{row.isGuest ? "مهمان" : "عضو"}</Badge></td><td className="font-mono text-xs" dir="ltr">{row.phone || row.studentId?.phone || "—"}</td><td className="font-mono text-xs" dir="ltr">{row.ip || "—"}</td><td>{dateOf(row.joinedAt)}</td><td><span className={row.leftAt ? "text-[var(--admin-muted)]" : "font-medium text-[var(--admin-positive)]"}>{row.leftAt ? "خارج شده" : "آنلاین"}</span></td></tr>)}</tbody></table></div> : <Empty>برای انتخاب فعلی، داده حضور و غیابی وجود ندارد.</Empty>}</div>;
}
function Reports({ classes, sessions, attendance }) { return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{classes.map((item) => { const list = sessions[keyOf(item)] || []; const rows = list.flatMap((session) => attendance.filter((row) => String(row.sessionId) === String(session._id))); return <Card key={keyOf(item)}><CardHeader><CardTitle className="text-base">{labelOf(item)}</CardTitle></CardHeader><CardContent className="space-y-2 text-sm"><p>{list.length} جلسه ثبت‌شده</p><p>{rows.length} رکورد حضور</p><p className="text-muted-foreground">بر اساس داده‌های ذخیره‌شده.</p></CardContent></Card>; })}{!classes.length && <Empty>گزارشی برای نمایش وجود ندارد.</Empty>}</div>; }
function Live({ classes, sessions, attendance }) { const live = Object.entries(sessions).flatMap(([classId, list]) => list.filter((item) => item.status === "live").map((session) => ({ ...session, classId }))); return <div className="grid gap-4 md:grid-cols-2">{live.map((session) => <Card key={session._id}><CardHeader><CardTitle className="flex items-center justify-between text-base"><span>{labelOf(classes.find((item) => keyOf(item) === session.classId))}</span><Badge>زنده</Badge></CardTitle></CardHeader><CardContent className="text-sm"><p>شروع: {dateOf(session.startedAt)}</p><p className="mt-2">دانش‌آموز آنلاین: {(attendance[session._id] || []).filter((row) => !row.leftAt).length}</p></CardContent></Card>)}{!live.length && <Empty>در حال حاضر جلسه زنده‌ای ثبت نشده است.</Empty>}</div>; }
function fmtMb(value) { return value >= 1024 ? `${(value / 1024).toFixed(1)} گیگ` : `${value || 0} مگ`; }

function SystemChart({ history, field, label, color }) {
  const values = history.map((item) => Number(field(item)) || 0);
  const max = Math.max(...values, 1);
  return <div className="rounded-lg border p-3"><div className="mb-2 flex items-center justify-between text-sm"><span>{label}</span><span className="text-muted-foreground">{values.at(-1) ?? 0}</span></div><svg viewBox="0 0 300 80" className="h-20 w-full" role="img" aria-label={label}><polyline fill="none" stroke={color} strokeWidth="3" points={values.map((value, index) => `${values.length === 1 ? 150 : (index / (values.length - 1)) * 300},${78 - (value / max) * 68}`).join(" ")} /></svg></div>;
}

function CorrelationChart({ history, x, y, label, color }) {
  const points = history.map((item) => [Number(x(item)), Number(y(item))]).filter(([xValue, yValue]) => Number.isFinite(xValue) && Number.isFinite(yValue));
  const maxX = Math.max(...points.map(([xValue]) => xValue), 1); const maxY = Math.max(...points.map(([, yValue]) => yValue), 1);
  return <div className="rounded-lg border p-3"><p className="mb-2 text-sm">{label}</p><svg viewBox="0 0 300 80" className="h-20 w-full" role="img" aria-label={label}><line x1="0" y1="78" x2="300" y2="78" stroke="currentColor" opacity=".2" />{points.map(([xValue, yValue], index) => <circle key={`${xValue}-${yValue}-${index}`} cx={(xValue / maxX) * 294 + 3} cy={75 - (yValue / maxY) * 68} r="2.5" fill={color} />)}</svg></div>;
}

function OwnerInfrastructureSystemStatsLegacy() {
  const [stats, setStats] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  async function refresh() {
    try {
      const result = await api.systemStats();
      setStats(result);
      setHistory((current) => [...current, { at: Date.now(), ...result }].slice(-30));
      setError("");
    } catch (err) { setError(err.message || "دریافت وضعیت سرور انجام نشد."); }
  }
  useEffect(() => { const timer = setInterval(() => void refresh(), 15000); Promise.resolve().then(refresh); return () => clearInterval(timer); }, []);
  if (error && !stats) return <ErrorBox message={error} onRetry={() => void refresh()} />;
  const usedMemory = stats ? stats.memory.totalMb - stats.memory.freeMb : 0;
  return <div className="space-y-4"><div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">داده‌ها از system-stats واقعی backend خوانده می‌شوند؛ تاریخچه از snapshotهای همین نشست ساخته می‌شود.</p><Button variant="outline" size="sm" onClick={() => void refresh()}><RefreshCw className="size-4" /> تازه‌سازی</Button></div>{stats && <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={Activity} label="CPU / Load" value={stats.loadavg?.[0]?.toFixed(2) || "-"} detail={`${stats.cpuCount} هسته`} /><Stat icon={Database} label="RAM" value={fmtMb(usedMemory)} detail={`از ${fmtMb(stats.memory.totalMb)}`} /><Stat icon={Server} label="Uptime" value={`${Math.floor(stats.serverUptimeSeconds / 3600)} ساعت`} detail="زمان روشن بودن سرور" /><Stat icon={Wifi} label="Disk" value={stats.disk?.usedPercent || "-"} detail={stats.disk ? fmtMb(stats.disk.usedMb) : "داده موجود نیست"} /></div><div className="grid gap-4 md:grid-cols-2"><SystemChart history={history} field={(item) => item.loadavg?.[0]} label="Load average تاریخی" color="#0ea5e9" /><SystemChart history={history} field={(item) => item.memory ? ((item.memory.totalMb - item.memory.freeMb) / item.memory.totalMb) * 100 : 0} label="مصرف RAM تاریخی (%)" color="#10b981" /></div><Card><CardHeader><CardTitle className="text-base">وضعیت سرویس‌ها</CardTitle></CardHeader><CardContent>{stats.pm2?.length ? <div className="space-y-2">{stats.pm2.map((process) => <div key={process.name} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"><span>{process.name}</span><span className={process.status === "online" ? "text-emerald-600" : "text-destructive"}>{process.status} · {process.cpu ?? "-"}% CPU · {process.memoryMb ?? "-"} مگ</span></div>)}</div> : <Empty>داده PM2 در این محیط در دسترس نیست.</Empty>}</CardContent></Card></>}</div>;
}

function formatRate(value) {
  if (value === null || value === undefined) return "-";
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} مگابایت/ثانیه`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} کیلوبایت/ثانیه`;
  return `${Math.round(value)} بایت/ثانیه`;
}

function ServiceState({ label, value }) {
  const healthy = value === "online" || value === "active" || value === "آنلاین";
  return <div className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"><span>{label}</span><Badge variant={healthy ? "default" : "secondary"}>{value || "نامشخص"}</Badge></div>;
}

function OwnerInfrastructureLegacy() {
  const [data, setData] = useState(null); const [error, setError] = useState("");
  async function refresh() { try { const result = await api.telemetry(); setData(result); setError(""); } catch (err) { setError(err.message || "دریافت telemetry انجام نشد."); } }
  useEffect(() => { Promise.resolve().then(refresh); const timer = setInterval(() => void refresh(), 5000); return () => clearInterval(timer); }, []);
  if (error && !data) return <ErrorBox message={error} onRetry={() => void refresh()} />;
  const current = data?.current; const history = data?.history || []; const services = current?.services || {};
   return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">داده‌ها از snapshotهای واقعی backend و LiveKit می‌آیند؛ تاریخچه تا ۲۴ ساعت نگه‌داری می‌شود.</p><Button variant="outline" size="sm" onClick={() => void refresh()}><RefreshCw className="size-4" /> تازه‌سازی</Button></div>{!current ? <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">اولین snapshot هنوز آماده نشده است.</div> : <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={Activity} label="CPU" value={current.cpu === null ? "-" : `${current.cpu}%`} detail="مصرف واقعی پردازنده" /><Stat icon={Database} label="RAM" value={fmtMb(current.ramUsed)} detail={`از ${fmtMb(current.ramTotal)}`} /><Stat icon={Wifi} label="Network RX / TX" value={`${formatRate(current.networkRx)} / ${formatRate(current.networkTx)}`} detail="نرخ snapshot فعلی" /><Stat icon={Server} label="Uptime" value={`${Math.floor((current.serverUptimeSeconds || 0) / 3600)} ساعت`} detail="زمان روشن بودن backend" /></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><Stat icon={Server} label="اتاق‌های فعال" value={current.activeRooms} detail="از LiveKit" /><Stat icon={Users} label="شرکت‌کنندگان فعال" value={current.activeParticipants} detail="از LiveKit" /><Stat icon={Activity} label="Publisherهای فعال" value={current.activePublishers} detail="از LiveKit" /></div><div className="grid gap-4 md:grid-cols-2"><SystemChart history={history} field={(item) => item.cpu} label="تاریخچه CPU (%)" color="#0ea5e9" /><SystemChart history={history} field={(item) => item.ramTotal ? (item.ramUsed / item.ramTotal) * 100 : null} label="تاریخچه RAM (%)" color="#10b981" /><SystemChart history={history} field={(item) => item.networkRx ? item.networkRx / 1024 : null} label="تاریخچه Network RX (KB/s)" color="#f59e0b" /><SystemChart history={history} field={(item) => item.networkTx ? item.networkTx / 1024 : null} label="تاریخچه Network TX (KB/s)" color="#ef4444" /><SystemChart history={history} field={(item) => item.activeParticipants} label="دانش‌آموزان / شرکت‌کنندگان" color="#8b5cf6" /><SystemChart history={history} field={(item) => item.activeRooms} label="تاریخچه اتاق‌های فعال" color="#14b8a6" /></div><Card><CardHeader><CardTitle className="text-base">همبستگی بار و استفاده</CardTitle></CardHeader><CardContent className="grid gap-3 md:grid-cols-2"><CorrelationChart history={history} x={(item) => item.activeParticipants} y={(item) => item.cpu} label="شرکت‌کنندگان در برابر CPU" color="#0ea5e9" /><CorrelationChart history={history} x={(item) => item.activeParticipants} y={(item) => item.ramTotal ? (item.ramUsed / item.ramTotal) * 100 : null} label="شرکت‌کنندگان در برابر RAM" color="#10b981" /><CorrelationChart history={history} x={(item) => item.activeParticipants} y={(item) => (item.networkRx || 0) + (item.networkTx || 0)} label="شرکت‌کنندگان در برابر Network" color="#f59e0b" /><CorrelationChart history={history} x={(item) => item.activeRooms} y={(item) => item.cpu} label="اتاق‌ها در برابر CPU" color="#8b5cf6" /></CardContent></Card><Card><CardHeader><CardTitle className="text-base">وضعیت سرویس‌ها</CardTitle></CardHeader><CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3"><ServiceState label="Backend" value={services.backend} /><ServiceState label="Frontend" value={services.frontend} /><ServiceState label="MongoDB" value={services.mongodb} /><ServiceState label="Redis" value={services.redis} /><ServiceState label="LiveKit" value={services.livekit} /><ServiceState label="Nginx" value={services.nginx} /></CardContent></Card></>}</div>;
}

function LegacyOwnerInfrastructure() {
  const [data, setData] = useState(null); const [error, setError] = useState(""); const [range, setRange] = useState(360); const [now, setNow] = useState(0);
  async function refresh() { try { const result = await api.telemetry(range); setData(result); setError(""); } catch (err) { setError(err.message || "دریافت telemetry انجام نشد."); } }
  useEffect(() => { Promise.resolve().then(refresh); const timer = setInterval(() => void refresh(), 5000); const clock = setInterval(() => setNow(Date.now()), 1000); return () => { clearInterval(timer); clearInterval(clock); }; }, [range]);
  const current = data?.latest || data?.current; const history = data?.history || []; const age = current?.capturedAt ? Math.max(0, Math.round((now - new Date(current.capturedAt).getTime()) / 1000)) : null; const stale = age === null || age > 15; const services = current?.services || {};
  const stateLabel = (value) => value === "online" || value === "active" ? "آنلاین" : value === "offline" ? "آفلاین" : value === "unhealthy" ? "ناپایدار" : "نامشخص";
  if (error && !current) return <ErrorBox message={error} onRetry={() => void refresh()} />;
  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div className="text-sm text-muted-foreground">{stale ? "Telemetry unavailable" : `آخرین به‌روزرسانی: ${age} ثانیه پیش`}</div><div className="flex gap-2"><select className="h-9 rounded-md border bg-background px-2 text-sm" value={range} onChange={(event) => setRange(Number(event.target.value))}><option value="720">۱ ساعت</option><option value="4320">۶ ساعت</option><option value="17280">۲۴ ساعت</option></select><Button variant="outline" size="sm" onClick={() => void refresh()}><RefreshCw className="size-4" /> تازه‌سازی</Button></div></div>{stale && <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm">داده زیرساخت قدیمی یا در دسترس نیست؛ مقادیر فعلی نمایش داده نمی‌شوند.</div>}{!current ? <Empty>هنوز snapshot زیرساختی دریافت نشده است.</Empty> : <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={Activity} label="CPU" value={current.cpu == null ? "-" : `${current.cpu}%`} detail={`Load: ${current.loadAverage == null ? "-" : current.loadAverage.toFixed(2)}`} /><Stat icon={Database} label="RAM" value={fmtMb(current.ramUsed)} detail={`از ${fmtMb(current.ramTotal)} (${current.ramTotal ? Math.round(current.ramUsed / current.ramTotal * 100) : 0}%)`} /><Stat icon={Wifi} label="Network RX / TX" value={`${formatRate(current.networkRx)} / ${formatRate(current.networkTx)}`} detail="نرخ واقعی snapshot" /><Stat icon={Server} label="Uptime" value={`${Math.floor((current.serverUptimeSeconds || 0) / 3600)} ساعت`} detail="زمان روشن بودن سرور" /></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={Server} label="اتاق‌ها" value={current.activeRooms} detail="LiveKit" /><Stat icon={Users} label="شرکت‌کنندگان" value={current.activeParticipants} detail="LiveKit" /><Stat icon={Activity} label="Publishers" value={current.activePublishers} detail="Ingress" /><Stat icon={Users} label="Subscribers" value={current.activeSubscribers ?? "-"} detail="LiveKit" /></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><ServiceState label="LiveKit" value={stateLabel(services.livekit)} /><ServiceState label="MongoDB" value={stateLabel(services.mongodb)} /><ServiceState label="Redis" value={stateLabel(services.redis)} /><ServiceState label="Nginx" value={stateLabel(services.nginx)} /><ServiceState label="PM2 / Backend" value={stateLabel(services.backend)} /><ServiceState label="PM2 / Frontend" value={stateLabel(services.frontend)} /></div><div className="grid gap-4 md:grid-cols-2"><SystemChart history={history} field={(item) => item.cpu} label="CPU (%)" color="#0ea5e9" /><SystemChart history={history} field={(item) => item.ramTotal ? item.ramUsed / item.ramTotal * 100 : null} label="RAM (%)" color="#10b981" /><SystemChart history={history} field={(item) => item.networkRx} label="Network RX" color="#f59e0b" /><SystemChart history={history} field={(item) => item.networkTx} label="Network TX" color="#ef4444" /><SystemChart history={history} field={(item) => item.loadAverage} label="Load average" color="#8b5cf6" /></div></>}</div>;
}

function RingMetric({ label, value, detail, percent, color }) {
  const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
  return <Card><CardContent className="flex items-center gap-4 p-5"><div className="relative grid size-20 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${color} ${safePercent}%, color-mix(in oklab, var(--muted) 80%, transparent) 0)` }}><div className="grid size-14 place-items-center rounded-full bg-card text-sm font-bold">{value}</div></div><div className="min-w-0"><p className="text-sm font-medium">{label}</p><p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p></div></CardContent></Card>;
}

function formatBytes(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= 1024 ** 4) return `${(b / (1024 ** 4)).toFixed(2)} ترابایت`;
  if (b >= 1024 ** 3) return `${(b / (1024 ** 3)).toFixed(2)} گیگابایت`;
  if (b >= 1024 ** 2) return `${(b / (1024 ** 2)).toFixed(1)} مگابایت`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} کیلوبایت`;
  return `${Math.round(b)} بایت`;
}

function formatMbps(bytesPerSec) {
  const b = Math.max(0, Number(bytesPerSec) || 0);
  return `${((b * 8) / 1_000_000).toFixed(2)} Mbps`;
}

function TrafficAnalyticsSection({ traffic, onReset }) {
  const [classesPerDay, setClassesPerDay] = useState(4);
  const [hoursPerClass, setHoursPerClass] = useState(1.5);
  const [studentsPerClass, setStudentsPerClass] = useState(50);
  const [activeCams, setActiveCams] = useState(1);
  const [withScreenShare, setWithScreenShare] = useState(true);
  const [pricePerGb, setPricePerGb] = useState(3000);
  const [resetting, setResetting] = useState(false);

  // Realistic WebRTC SFU bitrate model (server RX + TX):
  // - Audio (Opus): ~48 kbps per speaker -> broadcast to N students
  // - Webcam (adaptive simulcast avg ~450 kbps): 1 RX + N TX
  // - Screen share (15fps slides/board avg ~600 kbps): 1 RX + N TX
  const audioKbps = 48;
  const camKbps = Math.max(0, Number(activeCams) || 0) * 450;
  const screenKbps = withScreenShare ? 600 : 0;
  const perViewerDownKbps = audioKbps + camKbps + screenKbps; // server TX per student
  const totalClassKbps = perViewerDownKbps * (Math.max(1, Number(studentsPerClass) || 1) + 1); // RX + TX
  const gbPerClassHour = (totalClassKbps * 3600) / (8 * 1024 * 1024);
  const gbPerDay = gbPerClassHour * Math.max(0, Number(classesPerDay) || 0) * Math.max(0, Number(hoursPerClass) || 0);
  const gbPerMonth = gbPerDay * 30;
  const monthlyCostToman = Math.round(gbPerMonth * Math.max(0, Number(pricePerGb) || 0));

  async function handleReset() {
    if (!window.confirm("شمارنده کل ترافیک (All-Time) صفر شود؟ آمار روزانه حفظ می‌شود.")) return;
    setResetting(true);
    try { await onReset?.(); } finally { setResetting(false); }
  }

  const live = traffic?.live || {};
  const today = traffic?.today || {};
  const month = traffic?.last30Days || {};
  const allTime = traffic?.allTime || {};
  const sinceBoot = traffic?.sinceBoot || {};
  const daily = traffic?.daily || [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wifi className="size-4 text-cyan-400" />
              مصرف دقیق ترافیک سرور (آپلود، دانلود و مقیاس کلاس)
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              اندازه‌گیری مستقیم از کارت شبکه سرور (بدون احتساب ترافیک داخلی Docker) با ذخیره دائمی در دیتابیس
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" disabled={resetting} onClick={() => void handleReset()}>
            {resetting ? "..." : "ریست شمارنده دوره"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="مصرف لحظه‌ای (کل)"
              value={formatMbps(live.totalBytesPerSec)}
              detail={`دانلود: ${formatRate(live.rxBytesPerSec)} · آپلود: ${formatRate(live.txBytesPerSec)}`}
            />
            <Stat
              label="مصرف امروز"
              value={formatBytes(today.totalBytes)}
              detail={`دانلود: ${formatBytes(today.rxBytes)} · آپلود: ${formatBytes(today.txBytes)}`}
            />
            <Stat
              label="مصرف ۳۰ روز اخیر"
              value={formatBytes(month.totalBytes)}
              detail={`دانلود: ${formatBytes(month.rxBytes)} · آپلود: ${formatBytes(month.txBytes)}`}
            />
            <Stat
              label="کل دوره فعلی"
              value={formatBytes(allTime.totalBytes)}
              detail={`از ریبوت سرور: ${formatBytes(sinceBoot.totalBytes)}`}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-[var(--admin-border)] p-3 text-sm">
              <p className="text-xs text-muted-foreground">مقیاس به ازای هر کاربر آنلاین (لحظه‌ای)</p>
              <p className="mt-1 text-base font-semibold tabular-nums">
                {live.activeParticipants > 0 ? `${formatRate(live.perUserBytesPerSec)} (${formatMbps(live.perUserBytesPerSec)})` : "بدون کاربر آنلاین"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {live.activeParticipants > 0 ? `معادل ${((live.perUserBytesPerSec * 3600) / (1024 * 1024)).toFixed(0)} مگابایت/ساعت به ازای هر نفر` : "هنگام برگزاری کلاس محاسبه می‌شود"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--admin-border)] p-3 text-sm">
              <p className="text-xs text-muted-foreground">مقیاس به ازای هر کلاس فعال (لحظه‌ای)</p>
              <p className="mt-1 text-base font-semibold tabular-nums">
                {live.activeRooms > 0 ? `${formatRate(live.perRoomBytesPerSec)} (${formatMbps(live.perRoomBytesPerSec)})` : "بدون کلاس فعال"}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {live.activeRooms > 0 ? `معادل ${((live.perRoomBytesPerSec * 3600) / (1024 ** 3)).toFixed(2)} گیگابایت/ساعت به ازای هر کلاس` : "هنگام برگزاری کلاس محاسبه می‌شود"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--admin-border)] p-3 text-sm">
              <p className="text-xs text-muted-foreground">سرعت مصرف ساعتی با بار فعلی</p>
              <p className="mt-1 text-base font-semibold tabular-nums">{Number(live.projectedGbPerHour || 0).toFixed(2)} گیگابایت / ساعت</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">پیک امروز: {today.peakParticipants || 0} کاربر در {today.peakRooms || 0} کلاس</p>
            </div>
          </div>

          {/* Interactive Monthly Traffic & Cost Calculator */}
          <div className="space-y-3 rounded-xl border border-[var(--admin-border)] bg-muted/15 p-4">
            <p className="text-sm font-semibold">ماشین‌حساب برآورد ترافیک و هزینه ماهانه (براساس مقیاس کلاس‌ها)</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="space-y-1">
                <Label className="text-xs">تعداد کلاس در روز</Label>
                <Input type="number" min="1" max="500" value={classesPerDay} onChange={(e) => setClassesPerDay(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">مدت هر کلاس (ساعت)</Label>
                <Input type="number" min="0.5" max="12" step="0.5" value={hoursPerClass} onChange={(e) => setHoursPerClass(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">دانش‌آموز در هر کلاس</Label>
                <Input type="number" min="1" max="2000" value={studentsPerClass} onChange={(e) => setStudentsPerClass(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">تعداد وبکم همزمان</Label>
                <Input type="number" min="0" max="20" value={activeCams} onChange={(e) => setActiveCams(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">قیمت هر گیگ (تومان)</Label>
                <Input type="number" min="0" step="100" value={pricePerGb} onChange={(e) => setPricePerGb(Number(e.target.value))} />
              </div>
              <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs">
                <input type="checkbox" checked={withScreenShare} onChange={(e) => setWithScreenShare(e.target.checked)} />
                اشتراک صفحه فعال
              </label>
            </div>
            <div className="grid gap-3 pt-1 sm:grid-cols-3">
              <div className="rounded-lg border bg-background/60 p-3">
                <p className="text-xs text-muted-foreground">مصرف هر ۱ ساعت کلاس ({studentsPerClass} نفر)</p>
                <p className="mt-1 text-base font-bold tabular-nums">{gbPerClassHour.toFixed(2)} گیگابایت</p>
              </div>
              <div className="rounded-lg border bg-background/60 p-3">
                <p className="text-xs text-muted-foreground">برآورد ترافیک ماهانه (۳۰ روز)</p>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {gbPerMonth >= 1024 ? `${(gbPerMonth / 1024).toFixed(2)} ترابایت` : `${gbPerMonth.toFixed(1)} گیگابایت`}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <p className="text-xs text-muted-foreground">برآورد هزینه ماهانه ترافیک</p>
                <p className="mt-1 text-base font-bold text-emerald-500 tabular-nums">
                  {monthlyCostToman.toLocaleString("fa-IR")} تومان
                </p>
              </div>
            </div>
          </div>

          {daily.length > 0 && (
            <div className="overflow-x-auto">
              <p className="mb-2 text-xs font-medium text-muted-foreground">گزارش مصرف روزانه (۱۴ روز اخیر)</p>
              <table className="admin-table">
                <thead>
                  <tr><th>تاریخ</th><th>دانلود (RX)</th><th>آپلود (TX)</th><th>مجموع</th><th>پیک کاربر</th><th>پیک کلاس</th></tr>
                </thead>
                <tbody>
                  {daily.map((row) => (
                    <tr key={row.date}>
                      <td className="font-mono text-xs" dir="ltr">{row.date}</td>
                      <td className="tabular-nums">{formatBytes(row.rxBytes)}</td>
                      <td className="tabular-nums">{formatBytes(row.txBytes)}</td>
                      <td className="font-semibold tabular-nums">{formatBytes(row.totalBytes)}</td>
                      <td className="tabular-nums">{row.peakParticipants}</td>
                      <td className="tabular-nums">{row.peakRooms}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RingOwnerInfrastructure() {
  const [data, setData] = useState(null); const [error, setError] = useState("");
  async function load() { try { setData(await api.telemetry(720)); setError(""); } catch (err) { setError(err.message || "دریافت زیرساخت انجام نشد."); } }
  useEffect(() => { Promise.resolve().then(load); const timer = setInterval(() => void load(), 10000); return () => clearInterval(timer); }, []);
  if (error && !data) return <ErrorBox message={error} onRetry={() => void load()} />;
  const current = data?.latest || data?.current;
  const history = data?.history || [];
  const ramPercent = current?.ramTotal ? Math.round((current.ramUsed / current.ramTotal) * 100) : 0;
  const cpuPercent = Math.round(current?.cpu || 0);
  const rx = Number(current?.networkRx) || 0;
  const tx = Number(current?.networkTx) || 0;
  const headroom = Math.max(0, 100 - Math.max(cpuPercent, ramPercent));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">پایش زنده سرور و ظرفیت همزمان (High-Scale Telemetry)</p>
          <p className="text-xs text-[var(--admin-muted)]">به‌روزرسانی خودکار هر ۱۰ ثانیه از backend و LiveKit SFU</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="size-4" /> تازه‌سازی</Button>
      </div>
      {!current ? <Empty>هنوز داده‌ای برای زیرساخت دریافت نشده است.</Empty> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="پردازنده (CPU)" value={`${cpuPercent}%`} detail={`Load ${Number(current.loadAverage || 0).toFixed(2)}`} tone={cpuPercent > 80 ? "negative" : undefined} />
            <Stat label="حافظه (RAM)" value={`${ramPercent}%`} detail={`${fmtMb(current.ramUsed)} از ${fmtMb(current.ramTotal)}`} tone={ramPercent > 85 ? "negative" : undefined} />
            <Stat label="ترافیک شبکه (RX / TX)" value={formatRate(rx)} detail={`ارسال: ${formatRate(tx)}`} />
            <Stat label="ظرفیت آزاد سرور (Headroom)" value={`${headroom}%`} detail={`اتاق فعال: ${current.activeRooms ?? 0} · کاربر آنلاین: ${current.activeParticipants ?? 0}`} tone={headroom < 20 ? "negative" : "positive"} />
          </div>
          <TrafficAnalyticsSection
            traffic={data?.traffic}
            onReset={async () => {
              const res = await api.resetTraffic();
              setData((cur) => (cur ? { ...cur, traffic: res.traffic } : cur));
            }}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <SystemChart history={history} field={(item) => item.cpu} label="روند مصرف CPU (%)" color="#1b6c80" />
            <SystemChart history={history} field={(item) => item.activeParticipants} label="کاربران همزمان LiveKit" color="#2f70bb" />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-[var(--admin-muted)]">وضعیت سرویس‌های حیاتی</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(current.services || {}).map(([name, status]) => {
                const ok = ["online", "active", "آنلاین"].includes(String(status).toLowerCase());
                return (
                  <div key={name} className="flex items-center justify-between rounded-lg border border-[var(--admin-border)] px-3 py-2.5 text-sm">
                    <span className="font-mono text-xs">{name}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ok ? "bg-emerald-500/10 text-[var(--admin-positive)]" : "bg-rose-500/10 text-[var(--admin-negative)]"}`}>{status}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function OwnerInfrastructure() {
  return <div className="space-y-4"><RingOwnerInfrastructure /><details className="admin-disclosure"><summary>نمودارهای تاریخی پایش</summary><div className="admin-disclosure-content"><LegacyOwnerInfrastructure /></div></details></div>;
}

function LoadTestStatus({ active }) {
  const telemetry = active?.latestTelemetry; const samples = active?.infrastructureSamples || [];
  return <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">تست ظرفیت · {active.targetUsers} دانش‌آموز</p><p className="text-sm text-muted-foreground">وضعیت: {active.status === "running" ? "در حال اجرا" : active.status === "starting" ? "در حال شروع" : active.status === "stopping" ? "در حال توقف" : active.status === "aborted" ? "متوقف‌شده" : "پایان‌یافته"} · زمان سپری‌شده: {active.elapsedSeconds || 0} ثانیه</p></div>{active.running && <Button variant="destructive" size="sm" onClick={() => active.onStop()}>توقف تست</Button>}</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Stat icon={Users} label="اتصال موفق" value={`${active.connected || 0} / ${active.targetUsers}`} detail={`ناموفق: ${active.failed || 0}`} /><Stat icon={Activity} label="Reconnect" value={active.reconnects || 0} detail="اتصال‌های مجدد" /><Stat icon={Server} label="LiveKit participants" value={telemetry?.activeParticipants ?? "-"} detail={`اتاق‌ها: ${telemetry?.activeRooms ?? "-"}`} /><Stat icon={Wifi} label="Network RX / TX" value={`${formatRate(telemetry?.networkRx)} / ${formatRate(telemetry?.networkTx)}`} detail={telemetry?.capturedAt ? dateOf(telemetry.capturedAt) : "-"} /></div><div className="grid gap-3 md:grid-cols-2"><SystemChart history={samples} field={(item) => item.cpu} label="CPU تست" color="#0ea5e9" /><SystemChart history={samples} field={(item) => item.ramTotal ? item.ramUsed / item.ramTotal * 100 : null} label="RAM تست (%)" color="#10b981" /><SystemChart history={samples} field={(item) => item.networkRx} label="Network RX تست" color="#f59e0b" /><SystemChart history={samples} field={(item) => item.activeParticipants} label="شرکت‌کنندگان LiveKit" color="#8b5cf6" /></div>{active.abortReason && <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">تست به‌صورت خودکار یا دستی متوقف شد: {active.abortReason}</div>}</div>;
}

function LoadTestResult({ result }) {
  if (!result) return null;
  return <Card><CardHeader><CardTitle className="flex items-center justify-between text-base"><span>نتیجه تست {result.targetUsers} کاربر</span><Badge variant={result.aborted ? "destructive" : "default"}>{result.aborted ? "متوقف‌شده" : "تکمیل‌شده"}</Badge></CardTitle></CardHeader><CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4"><span>موفق: {result.successfulConnections}</span><span>ناموفق: {result.failedConnections}</span><span>خطا: {((result.errorRate || 0) * 100).toFixed(2)}%</span><span>Reconnect: {result.reconnects}</span><span>میانگین latency: {result.averageConnectLatencyMs ?? "-"} ms</span><span>P95 latency: {result.p95ConnectLatencyMs ?? "-"} ms</span><span>Peak CPU: {result.peakCpuPercent?.toFixed?.(1) ?? "-"}%</span><span>Peak RAM: {result.peakMemoryPercent?.toFixed?.(1) ?? "-"}%</span><span>Peak RX/TX: {formatRate(result.peakNetworkRxBytesPerSecond)} / {formatRate(result.peakNetworkTxBytesPerSecond)}</span><span>مدت: {result.durationSeconds} ثانیه</span>{result.abortReason && <span className="text-destructive sm:col-span-2 lg:col-span-4">دلیل توقف: {result.abortReason}</span>}</CardContent></Card>;
}

function LoadTesting({ classes }) {
  const [profiles, setProfiles] = useState({}); const [results, setResults] = useState([]); const [active, setActive] = useState(null); const [selectedProfile, setSelectedProfile] = useState("smoke"); const [channel, setChannel] = useState(""); const [duration, setDuration] = useState(""); const [rampPerSecond, setRampPerSecond] = useState("2"); const [detail, setDetail] = useState(null); const [message, setMessage] = useState("");
  async function load() { try { const [profileResult, resultResult] = await Promise.all([api.loadTestProfiles(), api.loadTests()]); setProfiles(profileResult); setResults(resultResult.results || []); setChannel((current) => current || classes[0]?.slug || classes[0]?.channel || ""); } catch (error) { setMessage(error.message || "دریافت تست‌ها انجام نشد."); } }
  useEffect(() => { Promise.resolve().then(load); }, [classes]);
  useEffect(() => { if (!active?.testId) return undefined; let cancelled = false; const poll = async () => { try { const next = await api.loadTest(active.testId); if (!cancelled) { setActive((current) => ({ ...current, ...next, onStop: current?.onStop })); if (!next.running && next.result) { setResults((current) => [next.result, ...current.filter((item) => item.testId !== next.result.testId)]); } } } catch (error) { if (!cancelled) setMessage(error.message); } }; void poll(); const timer = setInterval(poll, 5000); return () => { cancelled = true; clearInterval(timer); }; }, [active?.testId]);
  async function start() { const selected = profiles[selectedProfile]; if (!channel) return setMessage("یک کلاس برای تست انتخاب کنید."); if (selected?.users >= 100 && !window.confirm(`این تست ${selected.users} دانش‌آموز واقعی شبیه‌سازی می‌کند و روی سرور بار ایجاد می‌کند. ادامه می‌دهید؟`)) return; try { const next = await api.startLoadTest({ profile: selectedProfile, channel, duration: duration ? Number(duration) : undefined, rampPerSecond: Number(rampPerSecond), confirmLarge: selected?.users >= 100 }); setActive({ ...next, running: true, onStop: () => void stop(next.testId) }); setMessage(""); } catch (error) { setMessage(error.message || "شروع تست انجام نشد."); } }
  async function stop(testId) { try { await api.stopLoadTest(testId); setMessage("درخواست توقف ارسال شد."); } catch (error) { setMessage(error.message); } }
  const selected = profiles[selectedProfile] || {};
  return <div className="space-y-4"><Card><CardHeader><CardTitle>تست ظرفیت واقعی LiveKit</CardTitle></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">این تست از مسیر واقعی ورود دانش‌آموز و subscription به LiveKit استفاده می‌کند. فقط یک تست هم‌زمان مجاز است.</p><div className="grid gap-3 md:grid-cols-4"><div className="space-y-1"><Label>پروفایل</Label><select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={selectedProfile} onChange={(event) => { setSelectedProfile(event.target.value); setDuration(""); }} disabled={Boolean(active?.running)}>{Object.entries(profiles).map(([key, value]) => <option key={key} value={key}>{key === "smoke" ? "Smoke / 5" : `${key} / ${value.users}`} ({value.duration}s)</option>)}</select></div><div className="space-y-1"><Label>کلاس</Label><select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={channel} onChange={(event) => setChannel(event.target.value)} disabled={Boolean(active?.running)}><option value="">انتخاب کلاس</option>{classes.map((item) => <option key={keyOf(item)} value={item.slug || item.channel}>{labelOf(item)} · {item.slug || item.channel}</option>)}</select></div><div className="space-y-1"><Label>مدت (۳۰ تا ۶۰۰ ثانیه)</Label><Input type="number" min="30" max="600" placeholder={String(selected.duration || "")} value={duration} onChange={(event) => setDuration(event.target.value)} disabled={Boolean(active?.running)} /></div><div className="space-y-1"><Label>Ramp / ثانیه</Label><Input type="number" min="0.2" max="10" step="0.1" value={rampPerSecond} onChange={(event) => setRampPerSecond(event.target.value)} disabled={Boolean(active?.running)} /></div></div><div className="flex flex-wrap gap-2"><Button onClick={() => void start()} disabled={Boolean(active?.running) || !channel}><Activity className="size-4" /> شروع تست</Button>{active?.running && <Badge variant="secondary">یک تست در حال اجراست</Badge>}</div>{message && <p className="text-sm text-destructive">{message}</p>}</CardContent></Card>{active && <LoadTestStatus active={active} />}{detail && <LoadTestResult result={detail} />}<Card><CardHeader><CardTitle className="text-base">تاریخچه تست‌ها</CardTitle></CardHeader><CardContent>{results.length ? <div className="space-y-2">{results.map((result) => <button key={result.testId} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-right text-sm hover:bg-muted" onClick={() => setDetail(result)}><span>{dateOf(result.endedAt || result.startedAt)} · {result.profile} · {result.targetUsers} کاربر</span><span>{result.aborted ? "متوقف‌شده" : "تکمیل‌شده"} · موفق: {result.successfulConnections} · خطا: {((result.errorRate || 0) * 100).toFixed(1)}%</span></button>)}</div> : <Empty>هنوز تست ظرفیتی تکمیل نشده است. برای شروع، Smoke Test را اجرا کنید.</Empty>}</CardContent></Card></div>;
}

function OwnerLegacySettings() {
  const [settings, setSettings] = useState(null); const [livekit, setLivekit] = useState(null); const [message, setMessage] = useState(""); const [logoFile, setLogoFile] = useState(null); const [backgroundFile, setBackgroundFile] = useState(null);
  async function load() { const result = await api.getSettings(); setSettings(result); setLivekit(result.livekit); }
  useEffect(() => { Promise.resolve().then(load).catch((err) => setMessage(err.message)); }, []);
  async function save(patch) { try { const result = await api.updateSettings(patch); setSettings(result); setLivekit(result.livekit); setMessage("ذخیره شد."); } catch (err) { setMessage(err.message); } }
  async function upload(method, file) { if (!file) return; try { const result = await method(file); setSettings(result); setMessage("فایل ذخیره شد."); } catch (err) { setMessage(err.message); } }
  const updateLivekit = (group, key, value) => setLivekit((current) => ({ ...current, [group]: { ...current[group], [key]: value } }));
  if (!settings || !livekit) return <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">در حال دریافت تنظیمات...</div>;
  return <div className="space-y-4">{message && <p className="text-sm text-muted-foreground">{message}</p>}<Card><CardHeader><CardTitle>تنظیمات سایت و صفحه کلاس</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>نام سایت</Label><Input defaultValue={settings.siteName} onBlur={(event) => event.target.value !== settings.siteName && void save({ siteName: event.target.value })} /></div><div className="space-y-2"><Label>عنوان تب مرورگر</Label><Input defaultValue={settings.browserTabTitle} onBlur={(event) => event.target.value !== settings.browserTabTitle && void save({ browserTabTitle: event.target.value })} /></div><div className="space-y-2"><Label>اولویت پخش کلاس</Label><select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={settings.playbackMode || "auto"} onChange={(event) => void save({ playbackMode: event.target.value })}><option value="auto">خودکار</option><option value="livekit">LiveKit</option><option value="hls">HLS</option></select></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(settings.allowPublicRegister)} onChange={(event) => void save({ allowPublicRegister: event.target.checked })} /> ثبت‌نام عمومی فعال باشد</label><div className="space-y-2"><Label>لوگوی PNG</Label><Input type="file" accept="image/png" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} /><Button size="sm" onClick={() => void upload(api.uploadLogo, logoFile)} disabled={!logoFile}>آپلود لوگو</Button></div><div className="space-y-2"><Label>پس‌زمینه صفحه کلاس</Label><Input type="file" accept="image/png" onChange={(event) => setBackgroundFile(event.target.files?.[0] || null)} /><div className="flex gap-2"><Button size="sm" onClick={() => void upload(api.uploadBackground, backgroundFile)} disabled={!backgroundFile}>آپلود</Button><Button size="sm" variant="outline" onClick={() => void api.removeBackground().then(setSettings)}>حذف</Button></div></div></CardContent></Card><Card><CardHeader><CardTitle>تنظیمات LiveKit / Streaming</CardTitle></CardHeader><CardContent className="space-y-4"><div className="grid gap-3 sm:grid-cols-3">{[["width", "عرض", "video"], ["height", "ارتفاع", "video"], ["fps", "FPS", "video"], ["maxBitrateKbps", "Bitrate", "video"], ["maxRetries", "Retry", "connection"], ["peerConnectionTimeoutMs", "Timeout", "connection"]].map(([key, label, group]) => <div key={key} className="space-y-1"><Label>{label}</Label><Input type="number" value={livekit[group][key]} onChange={(event) => updateLivekit(group, key, Number(event.target.value))} /></div>)}</div><div className="flex flex-wrap gap-4 text-sm"><label><input type="checkbox" checked={Boolean(livekit.video.simulcast)} onChange={(event) => updateLivekit("video", "simulcast", event.target.checked)} /> Simulcast</label><label><input type="checkbox" checked={Boolean(livekit.connection.adaptiveStream)} onChange={(event) => updateLivekit("connection", "adaptiveStream", event.target.checked)} /> Adaptive stream</label><label><input type="checkbox" checked={Boolean(livekit.connection.dynacast)} onChange={(event) => updateLivekit("connection", "dynacast", event.target.checked)} /> Dynacast</label></div><Button onClick={() => void save({ livekit })}>ذخیره تنظیمات LiveKit</Button></CardContent></Card></div>;
}

function OwnerAppearance() {
  const [settings, setSettings] = useState(null); const [livekit, setLivekit] = useState(null); const [appearance, setAppearance] = useState(null); const [message, setMessage] = useState(""); const [logoFile, setLogoFile] = useState(null); const [faviconFile, setFaviconFile] = useState(null); const [backgroundFile, setBackgroundFile] = useState(null);
  async function load() { const result = await api.getSettings(); setSettings(result); setLivekit(result.livekit); setAppearance(result.appearance || {}); }
  useEffect(() => { Promise.resolve().then(load).catch((err) => setMessage(err.message)); }, []);
  async function save(patch) { try { const result = await api.updateSettings(patch); setSettings(result); setLivekit(result.livekit); setAppearance(result.appearance || {}); setMessage("ذخیره شد."); } catch (err) { setMessage(err.message); } }
  async function upload(method, file) { if (!file) return; try { const result = await method(file); setSettings(result); setAppearance(result.appearance || {}); setMessage("فایل ذخیره شد."); } catch (err) { setMessage(err.message); } }
  const updateAppearance = (key, value) => { const next = { ...appearance, [key]: value }; setAppearance(next); void save({ appearance: next }); };
  if (!settings || !livekit || !appearance) return <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">در حال دریافت تنظیمات...</div>;
  return <div className="space-y-4">{message && <p className="text-sm text-muted-foreground">{message}</p>}<Card><CardHeader><CardTitle>برندینگ پنل و سایت</CardTitle></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap items-center gap-4">{settings.logoUrl ? <><div className="rounded-lg border bg-muted/20 p-2"><img src={settings.logoUrl} alt="لوگوی فعلی" className="h-16 w-16 object-contain" /></div><span className="text-sm text-muted-foreground">لوگوی فعلی</span></> : <span className="text-sm text-muted-foreground">لوگویی ثبت نشده است.</span>}</div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>نام سایت</Label><Input defaultValue={settings.siteName} onBlur={(event) => event.target.value !== settings.siteName && void save({ siteName: event.target.value })} /></div><div className="space-y-2"><Label>عنوان تب مرورگر</Label><Input defaultValue={settings.browserTabTitle} onBlur={(event) => event.target.value !== settings.browserTabTitle && void save({ browserTabTitle: event.target.value })} /></div><div className="space-y-2"><Label>لوگوی سایت و پنل</Label><Input type="file" accept="image/png" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} /><Button size="sm" onClick={() => void upload(api.uploadLogo, logoFile)} disabled={!logoFile}>آپلود لوگو</Button></div><div className="space-y-2"><Label>آیکون سایت</Label><Input type="file" accept="image/png" onChange={(event) => setFaviconFile(event.target.files?.[0] || null)} /><Button size="sm" onClick={() => void upload(api.uploadFavicon, faviconFile)} disabled={!faviconFile}>آپلود favicon</Button></div></div></CardContent></Card><Card><CardHeader><CardTitle>ظاهر صفحه کلاس</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>پریست ظاهری</Label><select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={appearance.preset || "aurora"} onChange={(event) => updateAppearance("preset", event.target.value)}><option value="aurora">Aurora</option><option value="gemini">Gemini</option><option value="apple-dark">Apple Dark</option><option value="custom">Custom</option></select></div>{[["backgroundDarkness", "تاریکی پس‌زمینه"], ["glassOpacity", "شفافیت پنل"], ["glassBlur", "محو شدگی"], ["glowIntensity", "شدت نور"]].map(([key, label]) => <label key={key} className="space-y-2 text-sm"><span className="block">{label}: {appearance[key] ?? 0}</span><input className="w-full" type="range" min="0" max="100" value={appearance[key] ?? 0} onChange={(event) => updateAppearance(key, Number(event.target.value))} /></label>)}<div className="space-y-2 sm:col-span-2"><Label>پس‌زمینه PNG صفحه کلاس</Label><Input type="file" accept="image/png" onChange={(event) => setBackgroundFile(event.target.files?.[0] || null)} /><div className="flex gap-2"><Button size="sm" onClick={() => void upload(api.uploadBackground, backgroundFile)} disabled={!backgroundFile}>آپلود پس‌زمینه</Button><Button size="sm" variant="outline" onClick={() => void api.removeBackground().then((result) => { setSettings(result); setAppearance(result.appearance || {}); setMessage("پس‌زمینه حذف شد."); })}>حذف پس‌زمینه</Button></div></div></CardContent></Card><Card><CardHeader><CardTitle>تنظیمات LiveKit / Streaming</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">{[["video", "width", "عرض"], ["video", "height", "ارتفاع"], ["video", "fps", "FPS"], ["video", "maxBitrateKbps", "Bitrate"], ["connection", "maxRetries", "Retry"], ["connection", "peerConnectionTimeoutMs", "Timeout"]].map(([group, key, label]) => <div key={`${group}-${key}`} className="space-y-2"><Label>{label}</Label><Input type="number" value={livekit[group]?.[key] ?? ""} onChange={(event) => setLivekit((current) => ({ ...current, [group]: { ...current[group], [key]: Number(event.target.value) } }))} /></div>)}<div className="flex flex-wrap gap-4 text-sm sm:col-span-2"><label><input type="checkbox" checked={Boolean(livekit.video?.simulcast)} onChange={(event) => setLivekit((current) => ({ ...current, video: { ...current.video, simulcast: event.target.checked } }))} /> Simulcast</label><label><input type="checkbox" checked={Boolean(livekit.connection?.adaptiveStream)} onChange={(event) => setLivekit((current) => ({ ...current, connection: { ...current.connection, adaptiveStream: event.target.checked } }))} /> Adaptive stream</label><label><input type="checkbox" checked={Boolean(livekit.connection?.dynacast)} onChange={(event) => setLivekit((current) => ({ ...current, connection: { ...current.connection, dynacast: event.target.checked } }))} /> Dynacast</label></div><Button className="sm:col-span-2 justify-self-start" onClick={() => void save({ livekit })}>ذخیره تنظیمات LiveKit</Button></CardContent></Card></div>;
}

function OwnerSettings() {
  const [livekit, setLivekit] = useState(null); const [message, setMessage] = useState("");
  useEffect(() => { Promise.resolve().then(() => api.getSettings()).then((result) => setLivekit(result.livekit)).catch((err) => setMessage(err.message)); }, []);
  async function save() { try { const result = await api.updateSettings({ livekit }); setLivekit(result.livekit); setMessage("تنظیمات LiveKit ذخیره شد."); } catch (err) { setMessage(err.message); } }
  if (!livekit) return null;
  const update = (group, key, value) => setLivekit((current) => ({ ...current, [group]: { ...current[group], [key]: value } }));
  return <Card><CardHeader><CardTitle>تنظیمات LiveKit / Streaming</CardTitle></CardHeader><CardContent className="space-y-4">{message && <p className="text-sm text-muted-foreground">{message}</p>}<div className="grid gap-4 sm:grid-cols-2">{[["video", "width", "عرض"], ["video", "height", "ارتفاع"], ["video", "fps", "FPS"], ["video", "maxBitrateKbps", "Bitrate"], ["connection", "maxRetries", "Retry"], ["connection", "peerConnectionTimeoutMs", "Timeout"]].map(([group, key, label]) => <div key={`${group}-${key}`} className="space-y-2"><Label>{label}</Label><Input type="number" value={livekit[group]?.[key] ?? ""} onChange={(event) => update(group, key, Number(event.target.value))} /></div>)}</div><div className="flex flex-wrap gap-4 text-sm"><label><input type="checkbox" checked={Boolean(livekit.video?.simulcast)} onChange={(event) => update("video", "simulcast", event.target.checked)} /> Simulcast</label><label><input type="checkbox" checked={Boolean(livekit.connection?.adaptiveStream)} onChange={(event) => update("connection", "adaptiveStream", event.target.checked)} /> Adaptive stream</label><label><input type="checkbox" checked={Boolean(livekit.connection?.dynacast)} onChange={(event) => update("connection", "dynacast", event.target.checked)} /> Dynacast</label></div><Button onClick={() => void save()}>ذخیره تنظیمات LiveKit</Button></CardContent></Card>;
}

function OwnerAdmins() {
  const [admins, setAdmins] = useState([]); const [form, setForm] = useState({ username: "", password: "" }); const [edits, setEdits] = useState({}); const [message, setMessage] = useState("");
  async function load() { setAdmins(await api.listAdmins()); }
  useEffect(() => { Promise.resolve().then(load).catch((err) => setMessage(err.message)); }, []);
  async function create(event) { event.preventDefault(); try { await api.createAdmin(form.username, form.password); setForm({ username: "", password: "" }); await load(); setMessage("ادمین ساخته شد."); } catch (err) { setMessage(err.message); } }
  async function update(admin) { const id = admin.id || admin._id; const edit = edits[id] || {}; const payload = {}; if (edit.username?.trim()) payload.username = edit.username.trim(); if (edit.password) payload.password = edit.password; if (!Object.keys(payload).length) return; try { await api.updateAdmin(id, payload); setEdits((current) => ({ ...current, [id]: { username: "", password: "" } })); await load(); setMessage("اطلاعات ادمین ذخیره شد."); } catch (err) { setMessage(err.message); } }
  async function remove(admin) { if (!window.confirm(`حذف ${admin.username} انجام شود؟`)) return; try { await api.deleteAdmin(admin.id || admin._id); await load(); } catch (err) { setMessage(err.message); } }
  return <Card><CardHeader><CardTitle>مدیریت ادمین‌ها</CardTitle></CardHeader><CardContent className="space-y-4"><form onSubmit={create} className="flex flex-wrap items-end gap-2"><div><Label>یوزرنیم</Label><Input required value={form.username} onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} /></div><div><Label>رمز عبور</Label><Input required minLength={8} type="password" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} /></div><Button type="submit">ساخت ادمین</Button></form>{message && <p className="text-sm text-muted-foreground">{message}</p>}{admins.length ? <div className="space-y-2">{admins.map((admin) => { const id = admin.id || admin._id; const edit = edits[id] || { username: admin.username, password: "" }; return <div key={id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_1fr_auto_auto]"><Input aria-label="یوزرنیم ادمین" value={edit.username} onChange={(event) => setEdits((current) => ({ ...current, [id]: { ...edit, username: event.target.value } }))} /><Input aria-label="رمز جدید ادمین" type="password" placeholder="رمز جدید" value={edit.password} onChange={(event) => setEdits((current) => ({ ...current, [id]: { ...edit, password: event.target.value } }))} /><Button size="sm" onClick={() => void update(admin)}>ذخیره</Button><Button variant="destructive" size="sm" onClick={() => void remove(admin)}>حذف</Button></div>; })}</div> : <Empty>ادمینی ثبت نشده است.</Empty>}</CardContent></Card>;
}

function OwnerSecurity({ user }) {
  const [form, setForm] = useState({ username: "", currentPassword: "", password: "" }); const [message, setMessage] = useState("");
  async function save(event) { event.preventDefault(); const payload = {}; if (form.username.trim() && form.username.trim() !== user.username) payload.username = form.username.trim(); if (form.password) { payload.currentPassword = form.currentPassword; payload.password = form.password; } if (!Object.keys(payload).length) return; try { await api.updateOwnerCredentials(payload); setForm({ username: "", currentPassword: "", password: "" }); setMessage("مشخصات مالک ذخیره شد."); } catch (err) { setMessage(err.message); } }
  return <Card><CardHeader><CardTitle>امنیت و حساب مالک</CardTitle></CardHeader><CardContent className="space-y-4"><p className="text-sm text-muted-foreground">برای تغییر رمز، رمز فعلی الزامی است.</p><form onSubmit={save} className="grid gap-3 sm:grid-cols-3"><Input placeholder={user.username} value={form.username} onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))} /><Input type="password" placeholder="رمز فعلی" value={form.currentPassword} onChange={(event) => setForm((current) => ({ ...current, currentPassword: event.target.value }))} /><Input type="password" minLength={8} placeholder="رمز جدید" value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} /><Button type="submit" className="sm:col-span-3 justify-self-start">ذخیره</Button></form>{message && <p className="text-sm text-muted-foreground">{message}</p>}</CardContent></Card>;
}

function OwnerLogs() { const [logs, setLogs] = useState([]); const [error, setError] = useState(""); useEffect(() => { Promise.resolve().then(() => api.activityLog()).then(setLogs).catch((err) => setError(err.message)); }, []); return <Card><CardHeader><CardTitle>گزارش ورود و خروج</CardTitle></CardHeader><CardContent>{error ? <ErrorBox message={error} onRetry={() => api.activityLog().then(setLogs)} /> : logs.length ? <div className="max-h-[32rem] space-y-2 overflow-y-auto text-sm">{logs.map((log, index) => <div key={`${log._id || log.at}-${index}`} className="flex flex-wrap justify-between gap-2 border-b pb-2"><span>{log.username} · {log.action === "login" ? "ورود" : "خروج"}</span><span className="text-muted-foreground">{new Date(log.at).toLocaleString("fa-IR")} · {log.ip || "-"}</span></div>)}</div> : <Empty>لاگی ثبت نشده است.</Empty>}</CardContent></Card>; }

function OwnerAppearanceEditorLegacy() {
  const [settings, setSettings] = useState(null); const [livekit, setLivekit] = useState(null); const [appearance, setAppearance] = useState(null); const [message, setMessage] = useState(""); const [logoFile, setLogoFile] = useState(null); const [faviconFile, setFaviconFile] = useState(null); const [backgroundFile, setBackgroundFile] = useState(null);
  async function load() { const result = await api.getSettings(); setSettings(result); setLivekit(result.livekit); setAppearance(result.appearance || appearancePresets.aurora); }
  useEffect(() => { Promise.resolve().then(load).catch((err) => setMessage(err.message)); }, []);
  async function save(patch) { try { const result = await api.updateSettings(patch); setSettings(result); setLivekit(result.livekit); setAppearance(result.appearance || appearance); setMessage("ذخیره شد."); } catch (err) { setMessage(err.message); } }
  async function saveAppearance(patch) { const next = { ...appearance, ...patch }; setAppearance(next); await save({ appearance: next }); }
  async function upload(method, file, label) { if (!file) return; try { const result = await method(file); setSettings(result); setAppearance(result.appearance || appearance); if (method === api.uploadFavicon && result.faviconUrl) { document.querySelectorAll('link[rel~="icon"]').forEach((link) => { link.href = result.faviconUrl; }); } setMessage(`${label} ذخیره شد.`); } catch (err) { setMessage(err.message); } }
  function selectPreset(preset) { void saveAppearance({ preset, ...appearancePresets[preset] }); }
  if (!settings || !livekit || !appearance) return <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">در حال دریافت تنظیمات...</div>;
  const previewStyle = { "--preview-darkness": `${appearance.backgroundDarkness / 100}`, "--preview-opacity": `${appearance.glassOpacity / 1000}`, "--preview-blur": `${appearance.glassBlur}px`, "--preview-glow": `${appearance.glowIntensity / 260}`, backgroundImage: appearance.backgroundUrl ? `url(${appearance.backgroundUrl})` : undefined };
  return <div className="space-y-4">{message && <p className="text-sm text-muted-foreground">{message}</p>}<Card><CardHeader><CardTitle>برندینگ سایت و پنل</CardTitle></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap items-center gap-4">{settings.logoUrl ? <img key={settings.logoUrl} src={settings.logoUrl} alt="لوگوی فعلی" className="h-16 w-16 rounded-lg border bg-white/10 object-contain p-1" /> : <span className="text-sm text-muted-foreground">لوگویی ثبت نشده است.</span>}{settings.faviconUrl && <img key={settings.faviconUrl} src={settings.faviconUrl} alt="آیکون فعلی سایت" className="h-10 w-10 rounded-md border bg-white/10 object-contain p-1" />}</div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>نام سایت</Label><Input defaultValue={settings.siteName} onBlur={(event) => event.target.value !== settings.siteName && void save({ siteName: event.target.value })} /></div><div className="space-y-2"><Label>عنوان تب مرورگر</Label><Input defaultValue={settings.browserTabTitle} onBlur={(event) => event.target.value !== settings.browserTabTitle && void save({ browserTabTitle: event.target.value })} /></div><div className="space-y-2"><Label>لوگوی PNG</Label><Input type="file" accept="image/png" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} /><Button size="sm" onClick={() => void upload(api.uploadLogo, logoFile, "لوگو")} disabled={!logoFile}>آپلود لوگو</Button></div><div className="space-y-2"><Label>آیکون سایت PNG</Label><Input type="file" accept="image/png" onChange={(event) => setFaviconFile(event.target.files?.[0] || null)} /><Button size="sm" onClick={() => void upload(api.uploadFavicon, faviconFile, "favicon")} disabled={!faviconFile}>آپلود favicon</Button></div></div></CardContent></Card><Card><CardHeader><CardTitle>پیش‌نمایش زنده صفحه کلاس</CardTitle></CardHeader><CardContent className="grid gap-5 lg:grid-cols-[1fr_300px]"><div className="space-y-4"><div className="flex flex-wrap gap-2">{Object.keys(appearancePresets).map((preset) => <Button key={preset} type="button" variant={appearance.preset === preset ? "default" : "outline"} onClick={() => selectPreset(preset)}>{preset === "apple-dark" ? "Apple Dark" : preset[0].toUpperCase() + preset.slice(1)}</Button>)}</div>{[["backgroundDarkness", "تاریکی پس‌زمینه", "%"], ["glassOpacity", "شفافیت شیشه", "%"], ["glassBlur", "میزان blur", "px"], ["glowIntensity", "شدت glow", "%"]].map(([key, label, unit]) => <label key={key} className="grid gap-2 text-sm"><span className="flex justify-between"><span>{label}</span><b>{appearance[key]}{unit}</b></span><input className="accent-cyan-400" type="range" min="0" max="100" value={appearance[key]} onChange={(event) => setAppearance((current) => ({ ...current, [key]: Number(event.target.value), preset: "custom" }))} onPointerUp={(event) => void saveAppearance({ [key]: Number(event.currentTarget.value), preset: "custom" })} onBlur={(event) => void saveAppearance({ [key]: Number(event.currentTarget.value), preset: "custom" })} /></label>)}<div className="flex flex-wrap gap-2"><Input type="file" accept="image/png" onChange={(event) => setBackgroundFile(event.target.files?.[0] || null)} /><Button onClick={() => void upload(api.uploadBackground, backgroundFile, "پس‌زمینه")} disabled={!backgroundFile}>آپلود پس‌زمینه</Button><Button variant="outline" onClick={() => void api.removeBackground().then((result) => { setSettings(result); setAppearance(result.appearance || appearance); setMessage("پس‌زمینه حذف شد."); })}>حذف پس‌زمینه</Button></div></div><div className="relative min-h-52 overflow-hidden rounded-3xl border border-white/15 bg-[radial-gradient(circle_at_20%_20%,#19d8ff,transparent_34%),radial-gradient(circle_at_80%_25%,#9c5cff,transparent_35%),linear-gradient(135deg,#11152e,#080a16)] bg-cover bg-center p-4" style={previewStyle}><div className="absolute inset-0 bg-slate-950" style={{ opacity: appearance.backgroundDarkness / 100 }} /><div className="relative mt-20 rounded-2xl border border-white/20 p-4 text-white" style={{ backgroundColor: `rgb(255 255 255 / ${appearance.glassOpacity / 1000})`, backdropFilter: `blur(${appearance.glassBlur}px)`, boxShadow: `0 0 45px rgb(25 216 255 / ${appearance.glowIntensity / 260})` }}><p className="text-xs uppercase tracking-widest text-cyan-100/70">Live preview</p><p className="mt-1 font-semibold">{settings.siteName || "Ultra Live"} classroom</p></div></div></CardContent></Card><OwnerSettings /></div>;
}

function OwnerAppearanceEditor() {
  const [settings, setSettings] = useState(null); const [livekit, setLivekit] = useState(null); const [siteDraft, setSiteDraft] = useState(null); const [appearance, setAppearance] = useState(null); const [message, setMessage] = useState(""); const [saving, setSaving] = useState(""); const [logoFile, setLogoFile] = useState(null); const [faviconFile, setFaviconFile] = useState(null); const [backgroundFile, setBackgroundFile] = useState(null);
  async function load() { const result = await api.getSettings(); setSettings(result); setLivekit(result.livekit); setSiteDraft({ siteName: result.siteName || "", browserTabTitle: result.browserTabTitle || "", adminPath: result.adminPath || "admin", playbackMode: result.playbackMode || "auto", allowPublicRegister: Boolean(result.allowPublicRegister), enableIntegrations: Boolean(result.enableIntegrations), allowMultipleDevices: Boolean(result.allowMultipleDevices) }); setAppearance(result.appearance || appearancePresets.aurora); }
  useEffect(() => { Promise.resolve().then(load).catch((err) => setMessage(err.message)); }, []);
  async function saveSite(event) { event.preventDefault(); setSaving("site"); try { const result = await api.updateSettings(siteDraft); setSettings(result); setSiteDraft({ siteName: result.siteName || "", browserTabTitle: result.browserTabTitle || "", adminPath: result.adminPath || "admin", playbackMode: result.playbackMode || "auto", allowPublicRegister: Boolean(result.allowPublicRegister), enableIntegrations: Boolean(result.enableIntegrations), allowMultipleDevices: Boolean(result.allowMultipleDevices) }); setMessage("تنظیمات سایت ثبت شد."); } catch (err) { setMessage(err.message); } finally { setSaving(""); } }
  async function saveAppearance(event) { event.preventDefault(); setSaving("appearance"); try { const result = await api.updateSettings({ appearance }); setSettings(result); setAppearance(result.appearance || appearance); setMessage("تنظیمات ظاهر صفحه کلاس ثبت شد."); } catch (err) { setMessage(err.message); } finally { setSaving(""); } }
  async function upload(method, file, label) { if (!file) return; try { const result = await method(file); setSettings(result); setSiteDraft((current) => current || { siteName: result.siteName || "", browserTabTitle: result.browserTabTitle || "", playbackMode: result.playbackMode || "auto", allowPublicRegister: Boolean(result.allowPublicRegister) }); setAppearance(result.appearance || appearance); setLogoFile(method === api.uploadLogo ? null : logoFile); setFaviconFile(method === api.uploadFavicon ? null : faviconFile); setBackgroundFile(method === api.uploadBackground ? null : backgroundFile); if (method === api.uploadFavicon && result.faviconUrl) { let icon = document.querySelector('link[rel~="icon"]'); if (!icon) { icon = document.createElement("link"); icon.rel = "icon"; document.head.appendChild(icon); } icon.href = result.faviconUrl; } setMessage(`${label} ذخیره شد.`); } catch (err) { setMessage(err.message); } }
  function selectPreset(preset) { setAppearance((current) => ({ ...current, preset, ...appearancePresets[preset] })); }
  if (!settings || !livekit || !siteDraft || !appearance) return <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">در حال دریافت تنظیمات...</div>;
  const previewStyle = { backgroundImage: appearance.backgroundUrl ? `url(${appearance.backgroundUrl})` : undefined };
  return <div className="space-y-4">{message && <p className="text-sm text-muted-foreground">{message}</p>}<form onSubmit={saveSite}><Card><CardHeader><CardTitle>ظاهر سایت و برندینگ پنل</CardTitle></CardHeader><CardContent className="space-y-4"><div className="flex flex-wrap items-center gap-4">{settings.logoUrl ? <img key={settings.logoUrl} src={settings.logoUrl} alt="لوگوی فعلی" className="h-16 w-16 rounded-lg border bg-white/10 object-contain p-1" /> : <span className="text-sm text-muted-foreground">لوگویی ثبت نشده است.</span>}{settings.faviconUrl && <img key={settings.faviconUrl} src={settings.faviconUrl} alt="آیکون فعلی سایت" className="h-10 w-10 rounded-md border bg-white/10 object-contain p-1" />}</div><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>نام سایت</Label><Input value={siteDraft.siteName} onChange={(event) => setSiteDraft((current) => ({ ...current, siteName: event.target.value }))} /></div><div className="space-y-2"><Label>عنوان تب مرورگر</Label><Input value={siteDraft.browserTabTitle} onChange={(event) => setSiteDraft((current) => ({ ...current, browserTabTitle: event.target.value }))} /></div><div className="space-y-2"><Label>لوگوی PNG</Label><Input type="file" accept="image/png" onChange={(event) => setLogoFile(event.target.files?.[0] || null)} /><Button type="button" size="sm" onClick={() => void upload(api.uploadLogo, logoFile, "لوگو")} disabled={!logoFile}>آپلود لوگو</Button></div><div className="space-y-2"><Label>آیکون سایت PNG</Label><Input type="file" accept="image/png" onChange={(event) => setFaviconFile(event.target.files?.[0] || null)} /><Button type="button" size="sm" onClick={() => void upload(api.uploadFavicon, faviconFile, "favicon")} disabled={!faviconFile}>آپلود favicon</Button></div><div className="space-y-2"><Label>اولویت پخش</Label><select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={siteDraft.playbackMode} onChange={(event) => setSiteDraft((current) => ({ ...current, playbackMode: event.target.value }))}><option value="auto">خودکار</option><option value="livekit">LiveKit</option><option value="hls">HLS</option></select></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={siteDraft.allowPublicRegister} onChange={(event) => setSiteDraft((current) => ({ ...current, allowPublicRegister: event.target.checked }))} /> ثبت‌نام عمومی فعال باشد</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(siteDraft.enableIntegrations)} onChange={(event) => setSiteDraft((current) => ({ ...current, enableIntegrations: event.target.checked }))} /> اتصال API و وب‌هوک (Integrations) فعال باشد</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(siteDraft.allowMultipleDevices)} onChange={(event) => setSiteDraft((current) => ({ ...current, allowMultipleDevices: event.target.checked }))} /> ورود همزمان یک کاربر با چند دستگاه (شماره‌گذاری خودکار نام) فعال باشد</label></div><Button type="submit" disabled={saving === "site"}>{saving === "site" ? "در حال ثبت..." : "ثبت تنظیمات ظاهر سایت"}</Button></CardContent></Card></form><form onSubmit={saveAppearance}><Card><CardHeader><CardTitle>ظاهر صفحه کلاس</CardTitle></CardHeader><CardContent className="grid gap-5 lg:grid-cols-[1fr_300px]"><div className="space-y-4"><div className="flex flex-wrap gap-2">{Object.keys(appearancePresets).map((preset) => <Button key={preset} type="button" variant={appearance.preset === preset ? "default" : "outline"} onClick={() => selectPreset(preset)}>{preset === "apple-dark" ? "Apple Dark" : preset[0].toUpperCase() + preset.slice(1)}</Button>)}</div>{[["backgroundDarkness", "تاریکی پس‌زمینه", "%"], ["glassOpacity", "شفافیت شیشه", "%"], ["glassBlur", "میزان blur", "px"], ["glowIntensity", "شدت glow", "%"]].map(([key, label, unit]) => <label key={key} className="grid gap-2 text-sm"><span className="flex justify-between"><span>{label}</span><b>{appearance[key]}{unit}</b></span><input className="accent-cyan-400" type="range" min="0" max="100" value={appearance[key]} onChange={(event) => setAppearance((current) => ({ ...current, [key]: Number(event.target.value), preset: "custom" }))} /></label>)}<div className="flex flex-wrap gap-2"><Input type="file" accept="image/png" onChange={(event) => setBackgroundFile(event.target.files?.[0] || null)} /><Button type="button" onClick={() => void upload(api.uploadBackground, backgroundFile, "پس‌زمینه")} disabled={!backgroundFile}>آپلود پس‌زمینه</Button><Button type="button" variant="outline" onClick={() => void api.removeBackground().then((result) => { setSettings(result); setAppearance(result.appearance || appearance); setMessage("پس‌زمینه حذف شد."); })}>حذف پس‌زمینه</Button></div><Button type="submit" disabled={saving === "appearance"}>{saving === "appearance" ? "در حال ثبت..." : "ثبت تنظیمات ظاهر صفحه کلاس"}</Button></div><div className="relative min-h-52 overflow-hidden rounded-3xl border border-white/15 bg-[radial-gradient(circle_at_20%_20%,#19d8ff,transparent_34%),radial-gradient(circle_at_80%_25%,#9c5cff,transparent_35%),linear-gradient(135deg,#11152e,#080a16)] bg-cover bg-center p-4" style={previewStyle}><div className="absolute inset-0 bg-slate-950" style={{ opacity: appearance.backgroundDarkness / 100 }} /><div className="relative mt-20 rounded-2xl border border-white/20 p-4 text-white" style={{ backgroundColor: `rgb(255 255 255 / ${appearance.glassOpacity / 1000})`, backdropFilter: `blur(${appearance.glassBlur}px)`, boxShadow: `0 0 45px rgb(25 216 255 / ${appearance.glowIntensity / 260})` }}><p className="text-xs uppercase tracking-widest text-cyan-100/70">Live preview</p><p className="mt-1 font-semibold">{siteDraft.siteName || "Ultra Live"} classroom</p></div></div></CardContent></Card></form><OwnerSettings /></div>;
}

function AdminPathSetting() {
  const [path, setPath] = useState("admin"); const [message, setMessage] = useState("");
  useEffect(() => { Promise.resolve().then(() => api.getSettings()).then((result) => setPath(result.adminPath || "admin")).catch((error) => setMessage(error.message)); }, []);
  async function save(event) { event.preventDefault(); try { await api.updateSettings({ adminPath: path }); setMessage("مسیر پنل ذخیره شد. از مسیر جدید وارد شوید."); } catch (error) { setMessage(error.message); } }
  return <Card><CardHeader><CardTitle className="text-base">مسیر پنل مدیریت</CardTitle></CardHeader><CardContent><form onSubmit={save} className="flex flex-wrap items-end gap-3"><div className="min-w-60 flex-1 space-y-2"><Label htmlFor="admin-path">مسیر خصوصی پنل</Label><Input id="admin-path" dir="ltr" value={path} onChange={(event) => setPath(event.target.value)} placeholder="admin-panel" /></div><Button type="submit">ذخیره مسیر</Button></form>{message && <p className="mt-2 text-xs text-muted-foreground">{message}</p>}</CardContent></Card>;
}

function OwnerSection({ section, ownerStats, user, classes }) { if (section === "infrastructure") return <OwnerInfrastructure />; if (section === "load-testing") return <LoadTesting classes={classes} />; if (section === "settings") return <div className="space-y-4"><OwnerAppearanceEditor /><AdminPathSetting /></div>; if (section === "security") return <OwnerSecurity user={user} />; if (section === "admins") return <OwnerAdmins />; if (section === "logs") return <OwnerLogs />; return <Card><CardHeader><CardTitle className="flex items-center gap-2"><BarChart3 className="size-5" />تحلیل داده</CardTitle></CardHeader><CardContent><div className="grid gap-4 sm:grid-cols-3"><Stat icon={Database} label="کلاس‌ها" value={ownerStats.classes} detail="داده واقعی Phase 2" /><Stat icon={Activity} label="جلسه‌های زنده" value={ownerStats.live} detail="وضعیت فعلی" /><Stat icon={Users} label="دانش‌آموزان آنلاین" value={ownerStats.online} detail="بر اساس attendance" /></div></CardContent></Card>; }

export function ManagementPanel({ user, onLogout, activeOrganization, onContextChange }) {
  const isSuperOwner = user?.role === "SUPER_OWNER";
  const isOwner = ["owner", "SUPER_OWNER"].includes(user?.role);
  const isOrganizationUser = ["ORGANIZATION_OWNER", "ADMIN_L1", "ADMIN_L2"].includes(user?.role);
  const isTenantContext = isSuperOwner && Boolean(activeOrganization);
  const canUsePlatformFeatures = isOwner && !isTenantContext;
  const isOrgMode = isOrganizationUser || isTenantContext;
  const dataContextKey = activeOrganization?._id ? `organization:${activeOrganization._id}` : isOrganizationUser ? `organization:${user?.organizationId || "unassigned"}` : "platform";
  const [integrationsEnabled, setIntegrationsEnabled] = useState(false);
  const apiItem = integrationsEnabled ? [["integrations", "API و وب‌هوک", KeyRound]] : [];
  const platformItems = [...(isSuperOwner && !isTenantContext ? [["organizations", "سازمان‌ها و اشتراک", Building2]] : []), ...ownerItems, ...apiItem];
  const orgPanelItems = [...adminItems, ...organizationItems, ...apiItem];
  const items = isOrgMode ? orgPanelItems : platformItems;
  const [section, setSection] = useState(isOrgMode ? "overview" : "organizations");
  const [classes, setClasses] = useState([]);
  const [legacyChannels, setLegacyChannels] = useState([]);
  const [sessions, setSessions] = useState({});
  const [attendance, setAttendance] = useState({});
  const [notes, setNotes] = useState({});
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [sessionFormOpen, setSessionFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [livekit, setLivekit] = useState(null);
  const [orgPlan, setOrgPlan] = useState(null);
  const [adminCount, setAdminCount] = useState(0);
  const [loadedContext, setLoadedContext] = useState(null);
  const requestVersion = useRef(0);
  const allowStudioMode = isOrgMode ? Boolean(orgPlan?.allowStudioMode) : true;
  const contextReady = loadedContext === dataContextKey;
  const visibleSessions = contextReady ? sessions : {};
  const visibleAttendance = contextReady ? attendance : {};
  const allAttendance = Object.values(visibleAttendance).flat();
  const liveSessions = Object.values(visibleSessions).flat().filter((item) => item.status === "live");
  const onlineRows = allAttendance.filter((item) => !item.leftAt);
  const recentSessions = Object.values(visibleSessions).flat().sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0)).slice(0, 6);
  const students = [...new Map(allAttendance.map((row) => [row.studentId?._id || row.studentId?.externalId, row.studentId])).values()].filter(Boolean);

  useEffect(() => {
    api.site().then((s) => setIntegrationsEnabled(Boolean(s?.enableIntegrations))).catch(() => {});
  }, []);

  async function load() {
    const version = ++requestVersion.current;
    setLoading(true); setError(""); setLoadedContext(null);
    try {
      const [result, orgSettings] = await Promise.all([
        api.phase2Classes(),
        isOrgMode ? api.organizationSettings().catch(() => null) : Promise.resolve(null),
      ]);
      if (version !== requestVersion.current) return;
      setOrgPlan(orgSettings?.plan || null);
      const classList = Array.isArray(result) ? result : [];
      setClasses(classList);
      const channels = canUsePlatformFeatures ? await api.listAllChannels().catch(() => []) : isOrganizationUser ? await api.myManagedChannels().catch(() => []) : [];
      if (version !== requestVersion.current) return;
      setLegacyChannels(Array.isArray(channels) ? channels : []);
      if (canUsePlatformFeatures) setAdminCount((await api.listAdmins().catch(() => []))?.length || 0);
      const cappedClasses = classList.slice(0, 20);
      const entries = await Promise.all(cappedClasses.map(async (item) => [keyOf(item), await api.phase2Sessions(keyOf(item)).catch(() => [])]));
      if (version !== requestVersion.current) return;
      const next = Object.fromEntries(entries.map(([id, list]) => [id, Array.isArray(list) ? list : []])); setSessions(next);
      const sessionsToLoad = Object.values(next).flat().filter((item) => item.status === "live" || item.status === "ended").slice(0, 20);
      const attendanceEntries = await Promise.all(sessionsToLoad.map(async (item) => [String(item._id), await api.phase2Attendance(item._id).catch(() => [])]));
      if (version !== requestVersion.current) return;
      setAttendance(Object.fromEntries(attendanceEntries));
      const noteEntries = await Promise.all(cappedClasses.map(async (item) => [keyOf(item), await api.phase2Notes(keyOf(item)).catch(() => [])]));
      if (version !== requestVersion.current) return;
      setNotes(Object.fromEntries(noteEntries.map(([id, list]) => [id, Array.isArray(list) ? list : []]))); setSelected(classList[0] || null); setLivekit(canUsePlatformFeatures ? await api.livekitStatus().catch(() => null) : null); setLoadedContext(dataContextKey);
    } catch (err) { if (version === requestVersion.current) setError(err.message || "دریافت اطلاعات پنل انجام نشد."); } finally { if (version === requestVersion.current) setLoading(false); }
  }
  // Invalidate all class-derived state when the active data context changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setClasses([]); setLegacyChannels([]); setSessions({}); setAttendance({}); setNotes({}); setSelected(null); setEditing(null); setSessionFormOpen(false); setLivekit(null); setOrgPlan(null); setAdminCount(0); setLoadedContext(null);
    Promise.resolve().then(load);
    return () => { requestVersion.current += 1; };
  }, [dataContextKey, isOwner, isOrganizationUser]);

  async function saveClass(payload) { setBusy(true); setError(""); try { const result = editing?.id ? await api.updatePhase2Class(keyOf(editing), payload) : await api.createPhase2Class(payload); setClasses((current) => editing?.id ? current.map((item) => keyOf(item) === keyOf(editing) ? result : item) : [result, ...current]); setSelected(result); setEditing(null); } catch (err) { setError(err.message || "ذخیره کلاس انجام نشد."); } finally { setBusy(false); } }
  async function deleteClass(item) { if (!window.confirm(`کلاس «${labelOf(item)}» و داده‌های جلسه و یادداشت آن حذف شود؟`)) return; setBusy(true); try { await api.deletePhase2Class(keyOf(item)); setClasses((current) => current.filter((entry) => keyOf(entry) !== keyOf(item))); setSelected(null); } catch (err) { setError(err.message || "حذف کلاس انجام نشد."); } finally { setBusy(false); } }
  async function addNote(content) { const result = await api.createPhase2Note(keyOf(selected), content); setNotes((current) => ({ ...current, [keyOf(selected)]: [result, ...(current[keyOf(selected)] || [])] })); }
  async function createSession(form) {
    if (!selected || !form.date || !form.startTime) return;
    const startedAt = new Date(`${form.date}T${form.startTime}`).toISOString();
    let endedAt = form.endTime ? new Date(`${form.date}T${form.endTime}`).toISOString() : undefined;
    if (form.duration && !endedAt) endedAt = new Date(new Date(startedAt).getTime() + Number(form.duration) * 60000).toISOString();
    setBusy(true); setError("");
    try { const result = await api.createPhase2Session(keyOf(selected), { status: "scheduled", startedAt, endedAt, metadata: form.metadata ? { description: form.metadata, durationMinutes: Number(form.duration) || undefined } : {} }); setSessions((current) => ({ ...current, [keyOf(selected)]: [result, ...(current[keyOf(selected)] || [])] })); setSessionFormOpen(false); } catch (err) { setError(err.message || "ثبت جلسه انجام نشد."); } finally { setBusy(false); }
  }
  function handleClassUpdated(updated) {
    setClasses((current) => current.map((item) => keyOf(item) === keyOf(updated) ? { ...item, ...updated } : item));
    setSelected((current) => current && keyOf(current) === keyOf(updated) ? { ...current, ...updated } : current);
  }
  function handleContextChange(nextOrganization) { onContextChange(nextOrganization); setSection(nextOrganization ? "overview" : "organizations"); }
  function content() { if (section === "organizations") return <OrganizationManagement activeOrganization={activeOrganization} onContextChange={handleContextChange} />; if (["org-students", "groups", "org-admins", "org-recordings", "org-settings"].includes(section)) return <OrganizationWorkspace section={section} classes={classes} />; if (section === "integrations") return <IntegrationsPanel />; if (section === "system") return <SystemPanel />; if (["infrastructure", "load-testing", "analytics", "admins", "logs", "security", "settings"].includes(section)) return <OwnerSection section={section} user={user} classes={classes} ownerStats={{ classes: classes.length, live: liveSessions.length, online: onlineRows.length, admins: adminCount }} />; if (section === "classes") return <Classes classes={classes} selected={selected} setSelected={setSelected} editing={editing} setEditing={setEditing} sessions={sessions} notes={notes} attendance={attendance} legacyChannels={legacyChannels} onSave={saveClass} onUpdated={handleClassUpdated} onDelete={deleteClass} onNote={addNote} onStartSession={() => setSessionFormOpen(true)} busy={busy} allowStudioMode={allowStudioMode} />; if (section === "students") return <Students students={students} attendance={allAttendance} />; if (section === "attendance") return <Attendance classes={classes} sessions={sessions} attendance={attendance} />; if (section === "reports") return <Reports classes={classes} sessions={sessions} attendance={allAttendance} />; if (section === "live") return <Live classes={classes} sessions={sessions} attendance={attendance} />; return isOrgMode ? <Overview classes={classes} liveSessions={liveSessions} onlineRows={onlineRows} recentSessions={recentSessions} livekit={livekit} /> : <OrganizationManagement activeOrganization={activeOrganization} onContextChange={handleContextChange} />; }

  const navGroups = isOrgMode
    ? [
        { title: "آموزش و کلاس‌ها", items: adminItems },
        { title: "مدیریت سازمان", items: [...organizationItems, ...apiItem] },
      ]
    : [
        { title: "پلتفرم و سازمان‌ها", items: platformItems },
      ];

  return (
    <div className="min-h-[calc(100vh-3.5rem)] w-full">
      {/* tasteskill v2 framed-sheet: tinted L-frame (top bar + 228px sidebar with no rule between them) + white inset sheet */}
      <div className="flex h-12 items-center justify-between gap-3 px-4 lg:px-5">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-6 items-center justify-center rounded-md text-xs font-bold text-white" style={{ background: "var(--admin-accent)" }}>UL</span>
          <span className="text-sm font-semibold tracking-tight">Ultra Live</span>
          <span className="text-xs text-[var(--admin-muted)]">/</span>
          {activeOrganization ? (
            <span className="inline-flex items-center gap-2 rounded-md bg-[var(--admin-active)] px-2.5 py-0.5 text-xs font-medium">
              {activeOrganization.name}
              {isSuperOwner && <button type="button" onClick={async () => { await api.exitOrganization(); handleContextChange(null); }} className="text-[var(--admin-accent)] hover:underline">خروج</button>}
            </span>
          ) : (
            <span className="text-xs text-[var(--admin-muted)]">{isOrganizationUser ? "پنل سازمانی" : "کنسول مدیریت پلتفرم"}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isOrgMode && (
            <Button size="sm" variant="outline" className="h-8 border-[var(--admin-border)] bg-[var(--admin-sheet)] text-xs shadow-none" onClick={() => { setSection("classes"); setEditing({ title: "", slug: "", description: "", visibility: "private", guestAccess: false, studioEnabled: false, mode: "desktop" }); }}>
              <Plus className="size-3.5" /> کلاس جدید
            </Button>
          )}
          <Button variant="ghost" size="sm" className="h-8 text-xs text-[var(--admin-muted)]" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> تازه‌سازی
          </Button>
        </div>
      </div>

      <div className="flex min-h-[calc(100vh-6.5rem)] gap-0 px-2 pb-2 lg:pl-2 lg:pr-0">
        <aside className="hidden w-[228px] shrink-0 px-3 pb-4 pt-1 lg:block">
          <div className="sticky top-16 space-y-5">
            {navGroups.map((group) => (
              <div key={group.title}>
                <p className="mb-1.5 px-2.5 text-[11px] font-medium text-[var(--admin-muted)]">{group.title}</p>
                <div className="space-y-0.5">
                  {group.items.map(([key, label, Icon]) => {
                    const active = section === key;
                    return (
                      <button
                        key={key}
                        onClick={() => setSection(key)}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition ${active ? "bg-[var(--admin-active)] font-medium text-[var(--admin-text)]" : "text-[var(--admin-muted)] hover:bg-[var(--admin-active)]/60 hover:text-[var(--admin-text)]"}`}
                      >
                        <Icon className="size-4 shrink-0" style={active ? { color: "var(--admin-accent)" } : undefined} />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        <main className="admin-sheet min-w-0 flex-1 p-5 lg:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--admin-rule)] pb-4">
            <h1 className="text-[20px] font-semibold tracking-tight">{items.find(([key]) => key === section)?.[1] || "داشبورد"}</h1>
            <div className="flex gap-1.5 overflow-x-auto lg:hidden">
              {items.map(([key, label]) => (
                <button key={key} onClick={() => setSection(key)} className={`shrink-0 border-b-2 px-2.5 py-1 text-xs font-medium transition ${section === key ? "border-[var(--admin-accent)] text-[var(--admin-text)]" : "border-transparent text-[var(--admin-muted)]"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {error && <div className="mb-4"><ErrorBox message={error} onRetry={() => void load()} /></div>}
          {loading ? <div className="py-12 text-center text-sm text-[var(--admin-muted)]">در حال دریافت اطلاعات...</div> : content()}
        </main>
      </div>

      {sessionFormOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><div className="w-full max-w-2xl rounded-xl border border-[var(--admin-border)] bg-[var(--admin-sheet)] p-4"><SessionForm onCancel={() => setSessionFormOpen(false)} onSave={createSession} saving={busy} /></div></div>}
    </div>
  );
}
