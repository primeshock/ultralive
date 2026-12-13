"use client";

import { useEffect, useState } from "react";
import { Download, Film, KeyRound, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, Upload, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { api, API_URL } from "@/lib/api";

function Empty({ children }) { return <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</div>; }
function ErrorMessage({ children }) { return children ? <p className="text-sm text-destructive">{children}</p> : null; }

export function OrganizationWorkspace({ section, classes = [] }) {
  if (section === "org-settings") return <OrganizationSettings />;
  if (section === "org-admins") return <OrganizationAdmins classes={classes} />;
  if (section === "org-recordings") return <OrganizationRecordings />;
  if (section === "groups") return <StudentGroups classes={classes} />;
  return <OrganizationStudents classes={classes} />;
}

function OrganizationRecordings() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true); setError("");
    try { setItems(await api.organizationRecordings()); } catch (err) { setError(err.message); } finally { setLoading(false); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, []);

  async function remove(item) {
    if (!window.confirm(`فایل ضبط‌شده کلاس «${item.classTitle}» حذف شود؟`)) return;
    try { await api.deleteOrganizationRecording(item.id); await load(); } catch (err) { setError(err.message); }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2"><Film className="size-5" />کلاس‌های ضبط‌شده (خروجی MP4)</CardTitle>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className="size-4" />تازه‌سازی</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <ErrorMessage>{error}</ErrorMessage>
        {loading ? <p className="text-sm text-muted-foreground">در حال دریافت فایل‌های ضبط‌شده...</p> : items.length ? (
          <div className="overflow-x-auto">
            <table className="admin-table">
              <thead>
                <tr><th>کلاس</th><th>تاریخ ضبط</th><th>مدت</th><th>وضعیت</th><th>عملیات</th></tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.classTitle}</td>
                    <td>{r.startedAt ? new Date(r.startedAt).toLocaleString("fa-IR") : "—"}</td>
                    <td>{r.durationSeconds ? `${Math.max(1, Math.round(r.durationSeconds / 60))} دقیقه` : "—"}</td>
                    <td><Badge variant={r.status === "ready" ? "default" : r.status === "failed" ? "destructive" : "secondary"}>{r.status === "ready" ? "آماده دانلود" : r.status === "recording" ? "در حال ضبط" : r.status === "failed" ? "ناموفق" : "در حال پردازش"}</Badge></td>
                    <td>
                      <div className="flex items-center gap-2">
                        {r.url && <a href={`${API_URL}${r.url}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:bg-muted"><Download className="size-3.5" />دانلود MP4</a>}
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void remove(r)}><Trash2 className="size-4" /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>هنوز کلاسی در این سازمان ضبط نشده است.</Empty>}
      </CardContent>
    </Card>
  );
}

function OrganizationStudents({ classes }) {
  const [students, setStudents] = useState([]);
  const [settingsInfo, setSettingsInfo] = useState(null);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({ username: "", password: "", name: "", phone: "", externalId: "" });
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setError("");
    try {
      const [studentList, orgInfo] = await Promise.all([api.organizationStudents(query), api.organizationSettings().catch(() => null)]);
      setStudents(studentList);
      if (orgInfo) setSettingsInfo(orgInfo);
    } catch (err) { setError(err.message); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), 250); return () => clearTimeout(timer); }, [query]);

  async function create(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      await api.createOrganizationStudent(form);
      setForm({ username: "", password: "", name: "", phone: "", externalId: "" });
      setMessage("دانش‌آموز ساخته شد.");
      await load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function saveEdit(event) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const payload = { name: editing.name, phone: editing.phone };
      if (editing.password) payload.password = editing.password;
      await api.updateOrganizationStudent(editing.id, payload);
      setEditing(null);
      setMessage("اطلاعات دانش‌آموز به‌روزرسانی شد.");
      await load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function toggle(student) {
    try {
      const status = student.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
      await api.updateOrganizationStudent(student.id, { status });
      await load();
    } catch (err) { setError(err.message); }
  }
  async function remove(student) {
    if (!window.confirm(`دانش‌آموز «${student.name}» حذف شود؟`)) return;
    try { await api.deleteOrganizationStudent(student.id); await load(); } catch (err) { setError(err.message); }
  }
  async function assign(student, classId) {
    if (!classId) return;
    try { await api.assignStudentToClass(classId, student.id); setMessage("دسترسی کلاس ثبت شد."); } catch (err) { setError(err.message); }
  }

  const plan = settingsInfo?.plan;
  const usage = settingsInfo?.usage;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="flex items-center gap-2"><Users className="size-5" /> دانش‌آموزان سازمان</CardTitle>
          {plan && usage && (
            <Badge variant={usage.students >= plan.maxStudents ? "destructive" : "outline"}>
              سهمیه دانش‌آموز: {usage.students} / {plan.maxStudents}
            </Badge>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={create} className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-6">
            <Input required dir="ltr" placeholder="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            <Input required placeholder="نام و نام خانوادگی" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input dir="ltr" placeholder="شماره موبایل (اختیاری)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input dir="ltr" placeholder="شناسه خارجی (اختیاری)" value={form.externalId} onChange={(e) => setForm({ ...form, externalId: e.target.value })} />
            <Input required minLength={8} type="password" placeholder="رمز عبور (حداقل ۸)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <Button type="submit" disabled={busy}><Plus className="size-4" />ساخت</Button>
          </form>

          {editing && (
            <form onSubmit={saveEdit} className="grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4 sm:grid-cols-4">
              <Input required placeholder="نام" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              <Input dir="ltr" placeholder="شماره موبایل" value={editing.phone || ""} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} />
              <Input minLength={8} type="password" placeholder="رمز جدید (خالی = بدون تغییر)" value={editing.password || ""} onChange={(e) => setEditing({ ...editing, password: e.target.value })} />
              <div className="flex gap-2">
                <Button type="submit" disabled={busy} className="flex-1">ذخیره</Button>
                <Button type="button" variant="outline" size="icon" onClick={() => setEditing(null)}><X className="size-4" /></Button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Input className="max-w-sm" placeholder="جست‌وجوی نام یا شناسه" value={query} onChange={(e) => setQuery(e.target.value)} />
            <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="size-4" />تازه‌سازی</Button>
          </div>
          <ErrorMessage>{error}</ErrorMessage>
          {message && <p className="text-sm text-emerald-600">{message}</p>}
          {students.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {students.map((student) => (
                <div key={student.id} className="space-y-3 rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{student.name}</p>
                      <p className="text-xs text-muted-foreground" dir="ltr">{student.username}{student.phone ? ` · ${student.phone}` : ""} · {student.externalId}</p>
                    </div>
                    <Badge variant={student.status === "ACTIVE" ? "default" : "secondary"}>{student.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select className="h-9 min-w-40 rounded-md border bg-background px-2 text-sm" defaultValue="" onChange={(e) => { void assign(student, e.target.value); e.target.value = ""; }}>
                      <option value="">افزودن به کلاس</option>
                      {classes.map((item) => <option key={item.id || item._id} value={item.id || item._id}>{item.title || item.slug}</option>)}
                    </select>
                    <Button size="sm" variant="outline" onClick={() => setEditing({ id: student.id, name: student.name, phone: student.phone || "", password: "" })}><Pencil className="size-3.5" />ویرایش</Button>
                    <Button size="sm" variant="outline" onClick={() => void toggle(student)}>{student.status === "ACTIVE" ? "غیرفعال" : "فعال"}</Button>
                    <Button size="sm" variant="destructive" onClick={() => void remove(student)}><Trash2 className="size-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          ) : <Empty>دانش‌آموزی ثبت نشده است.</Empty>}
        </CardContent>
      </Card>
    </div>
  );
}

function StudentGroups({ classes = [] }) {
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [groupList, studentList] = await Promise.all([api.studentGroups(), api.organizationStudents()]);
      setGroups(groupList); setStudents(studentList);
    } catch (err) { setError(err.message); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, []);
  async function create(event) { event.preventDefault(); try { await api.createStudentGroup(name); setName(""); await load(); } catch (err) { setError(err.message); } }
  async function rename(group) { const next = window.prompt("نام جدید گروه", group.name); if (!next || next === group.name) return; try { await api.updateStudentGroup(group._id, next); await load(); } catch (err) { setError(err.message); } }
  async function remove(group) { if (!window.confirm(`گروه «${group.name}» حذف شود؟`)) return; try { await api.deleteStudentGroup(group._id); await load(); } catch (err) { setError(err.message); } }
  async function add(group, studentId) { if (!studentId) return; try { await api.addStudentToGroup(group._id, studentId); setMessage("دانش‌آموز به گروه اضافه شد."); await load(); } catch (err) { setError(err.message); } }
  async function drop(group, studentId) { try { await api.removeStudentFromGroup(group._id, studentId); await load(); } catch (err) { setError(err.message); } }
  async function enrollGroup(group, classId) {
    if (!classId) return;
    setError(""); setMessage("");
    try {
      const r = await api.assignGroupToClass(classId, group._id);
      setMessage(`اعضای گروه به کلاس اضافه شدند (${r.added} عضو جدید).`);
    } catch (err) { setError(err.message); }
  }

  return (
    <Card>
      <CardHeader><CardTitle>گروه‌های دانش‌آموزی</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={create} className="flex flex-wrap gap-2">
          <Input required placeholder="مثلاً پایه دهم یا ریاضی A" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit"><Plus className="size-4" />ساخت گروه</Button>
        </form>
        <ErrorMessage>{error}</ErrorMessage>
        {message && <p className="text-sm text-emerald-600">{message}</p>}
        {groups.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {groups.map((group) => (
              <div key={group._id} className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{group.name} <span className="text-xs text-muted-foreground">({group.studentIds?.length || 0} نفر)</span></p>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => void rename(group)}>ویرایش</Button>
                    <Button size="icon" variant="ghost" onClick={() => void remove(group)} aria-label="حذف گروه"><Trash2 className="size-4" /></Button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="" onChange={(e) => { void add(group, e.target.value); e.target.value = ""; }}>
                    <option value="">افزودن دانش‌آموز به گروه</option>
                    {students.filter((s) => !group.studentIds?.some((item) => String(item._id) === String(s.id))).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <select className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="" onChange={(e) => { void enrollGroup(group, e.target.value); e.target.value = ""; }}>
                    <option value="">ثبت‌نام گروه در کلاس...</option>
                    {classes.map((c) => <option key={c.id || c._id} value={c.id || c._id}>{c.title || c.slug}</option>)}
                  </select>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(group.studentIds || []).map((student) => (
                    <button type="button" key={student._id} className="rounded-md border px-2 py-1 text-xs" onClick={() => void drop(group, student._id)} title="حذف از گروه">{student.name || student.externalId} ×</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : <Empty>گروهی ساخته نشده است.</Empty>}
      </CardContent>
    </Card>
  );
}

function OrganizationAdmins({ classes = [] }) {
  const [admins, setAdmins] = useState([]);
  const [students, setStudents] = useState([]);
  const [form, setForm] = useState({ username: "", password: "", role: "ADMIN_L2" });
  const [selectedClassId, setSelectedClassId] = useState("");
  const [assignedAdmins, setAssignedAdmins] = useState([]);
  const [assignedPresenters, setAssignedPresenters] = useState([]);
  const [savingStaff, setSavingStaff] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const [adminList, studentList] = await Promise.all([api.organizationAdmins(), api.organizationStudents().catch(() => [])]);
      setAdmins(adminList);
      setStudents(studentList);
    } catch (err) { setError(err.message); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, []);

  useEffect(() => {
    if (!selectedClassId) return;
    api.classStaff(selectedClassId)
      .then((res) => { setAssignedAdmins(res.adminIds || []); setAssignedPresenters(res.presenterUserIds || []); })
      .catch((err) => setError(err.message));
  }, [selectedClassId]);

  async function create(event) {
    event.preventDefault(); setError(""); setMessage("");
    try {
      await api.createOrganizationAdmin(form);
      setForm({ username: "", password: "", role: "ADMIN_L2" });
      setMessage("مدیر/اپراتور ساخته شد.");
      await load();
    } catch (err) { setError(err.message); }
  }
  async function patch(admin, payload) { try { await api.updateOrganizationAdmin(admin.id, payload); await load(); } catch (err) { setError(err.message); } }
  async function resetPassword(admin) {
    const next = window.prompt(`رمز عبور جدید برای «${admin.username}» (حداقل ۸ کاراکتر):`);
    if (!next) return;
    await patch(admin, { password: next });
    setMessage("رمز عبور تغییر کرد.");
  }
  async function remove(admin) { if (!window.confirm(`مدیر «${admin.username}» حذف شود؟`)) return; try { await api.deleteOrganizationAdmin(admin.id); await load(); } catch (err) { setError(err.message); } }

  function toggleId(list, setter, id) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  async function saveClassStaff() {
    if (!selectedClassId) return;
    setSavingStaff(true); setError(""); setMessage("");
    try {
      await api.updateClassStaff(selectedClassId, { adminIds: assignedAdmins, presenterUserIds: assignedPresenters });
      setMessage("مدیران و ارائه‌دهندگان کلاس ذخیره شدند.");
    } catch (err) { setError(err.message); } finally { setSavingStaff(false); }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5" />مدیران و اپراتورهای سازمان</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={create} className="grid gap-2 sm:grid-cols-4">
            <Input required dir="ltr" placeholder="username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
            <Input required minLength={8} type="password" placeholder="رمز اولیه (حداقل ۸)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="ADMIN_L1">مدیر کل سازمان (دسترسی به همه کلاس‌ها)</option>
              <option value="ADMIN_L2">اپراتور / مدیر کلاس (فقط کلاس‌های اختصاص‌یافته)</option>
            </select>
            <Button type="submit"><Plus className="size-4" />ساخت</Button>
          </form>
          <ErrorMessage>{error}</ErrorMessage>
          {message && <p className="text-sm text-emerald-600">{message}</p>}
          {admins.length ? (
            <div className="space-y-2">
              {admins.map((admin) => (
                <div key={admin.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <span>
                    <b>{admin.displayName || admin.username}</b> · <span dir="ltr">{admin.username}</span> ·{" "}
                    <Badge variant="outline">{admin.role === "ADMIN_L1" ? "مدیر کل" : "اپراتور کلاس"}</Badge>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={admin.status === "ACTIVE" ? "default" : "secondary"}>{admin.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Badge>
                    <Button size="sm" variant="outline" onClick={() => void resetPassword(admin)}>تغییر رمز</Button>
                    <Button size="sm" variant="outline" onClick={() => void patch(admin, { status: admin.status === "ACTIVE" ? "DISABLED" : "ACTIVE" })}>{admin.status === "ACTIVE" ? "غیرفعال" : "فعال"}</Button>
                    <Button size="sm" variant="destructive" onClick={() => void remove(admin)}><Trash2 className="size-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          ) : <Empty>مدیری ثبت نشده است.</Empty>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">تخصیص اپراتور و ارائه‌دهنده دائمی به هر کلاس</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <select className="h-9 w-full max-w-md rounded-md border bg-background px-2 text-sm" value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)}>
            <option value="">یک کلاس را انتخاب کنید...</option>
            {classes.map((c) => <option key={c.id || c._id} value={c.id || c._id}>{c.title || c.slug}</option>)}
          </select>
          {selectedClassId && (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-medium">اپراتورها / مدیران این کلاس</p>
                {admins.filter((a) => a.role === "ADMIN_L2").length ? admins.filter((a) => a.role === "ADMIN_L2").map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={assignedAdmins.includes(String(a.id))} onChange={() => toggleId(assignedAdmins, setAssignedAdmins, String(a.id))} />
                    <span>{a.displayName || a.username} <span className="text-xs text-muted-foreground" dir="ltr">({a.username})</span></span>
                  </label>
                )) : <p className="text-xs text-muted-foreground">اپراتور کلاس (ADMIN_L2) ثبت نشده است.</p>}
              </div>
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-medium">ارائه‌دهندگان دائمی کلاس (دسترسی میکروفون/دوربین/ارائه)</p>
                {students.filter((s) => s.userId).length ? students.filter((s) => s.userId).map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={assignedPresenters.includes(String(s.userId))} onChange={() => toggleId(assignedPresenters, setAssignedPresenters, String(s.userId))} />
                    <span>{s.name} <span className="text-xs text-muted-foreground" dir="ltr">({s.username})</span></span>
                  </label>
                )) : <p className="text-xs text-muted-foreground">کاربر دانش‌آموز ثبت‌شده‌ای وجود ندارد.</p>}
              </div>
              <div className="md:col-span-2">
                <Button disabled={savingStaff} onClick={() => void saveClassStaff()}>{savingStaff ? "در حال ذخیره..." : "ذخیره دسترسی‌های کلاس"}</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function OrganizationSettings() {
  const [data, setData] = useState(null);
  const [file, setFile] = useState(null);
  const [brandName, setBrandName] = useState("");
  const [appearance, setAppearance] = useState({});
  const [guest, setGuest] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: "", password: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const result = await api.organizationSettings();
      setData(result);
      setBrandName(result.organization.brandName || result.organization.name || "");
      setAppearance(result.organization.classAppearance || {});
      setGuest(Boolean(result.organization.guestAccessDefault));
    } catch (err) { setError(err.message); }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, []);
  async function saveBranding(event) { event.preventDefault(); setError(""); try { await api.updateOrganizationSettings({ brandName }); setMessage("نام برند هدر کلاس ذخیره شد."); await load(); } catch (err) { setError(err.message); } }
  async function saveAppearance(event) { event.preventDefault(); try { await api.updateOrganizationSettings({ classAppearance: appearance, guestAccessDefault: guest }); setMessage("تنظیمات سازمان ذخیره شد."); } catch (err) { setError(err.message); } }
  async function upload() { if (!file) return; try { await api.uploadOrganizationLogo(file); setFile(null); await load(); setMessage("لوگوی سازمان ذخیره شد."); } catch (err) { setError(err.message); } }
  async function changePassword(event) { event.preventDefault(); try { await api.updateOrganizationSecurity(passwords); setPasswords({ currentPassword: "", password: "" }); setMessage("رمز عبور تغییر کرد."); } catch (err) { setError(err.message); } }
  if (!data) return <Card><CardContent className="p-6 text-sm text-muted-foreground">در حال دریافت تنظیمات...</CardContent></Card>;

  const plan = data.plan;
  const usage = data.usage;

  return (
    <div className="space-y-4">
      {plan && usage && (
        <Card>
          <CardHeader><CardTitle>وضعیت پلن اشتراک ({plan.name})</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">دانش‌آموزان</p><p className="mt-1 text-lg font-semibold">{usage.students} / {plan.maxStudents}</p></div>
            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">کلاس‌ها</p><p className="mt-1 text-lg font-semibold">{usage.classes} / {plan.maxClasses}</p></div>
            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">حداکثر وبکم همزمان</p><p className="mt-1 text-lg font-semibold">{plan.maxConcurrentWebcams}</p></div>
            <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">حالت استودیویی</p><p className="mt-1 text-lg font-semibold">{plan.allowStudioMode ? "فعال" : "غیرفعال"}</p></div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>برندینگ هدر کلاس‌ها (لوگو و نام برند)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={saveBranding} className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1 space-y-1.5">
              <Label>نام برند نمایشی در بالای کلاس‌ها</Label>
              <Input value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="مثلاً آموزشگاه آلفا" maxLength={120} />
            </div>
            <Button type="submit">ذخیره نام برند</Button>
          </form>
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            {data.logoUrl ? <img src={data.logoUrl} alt="لوگوی مجموعه" className="size-16 rounded-md border object-contain p-1" /> : <span className="text-sm text-muted-foreground">لوگوی مجموعه ثبت نشده است.</span>}
            <div className="flex flex-wrap gap-2">
              <Input type="file" accept="image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} className="max-w-xs" />
              <Button onClick={() => void upload()} disabled={!file}><Upload className="size-4" />آپلود لوگو (PNG)</Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">نام برند و لوگوی شما در نوار بالای همه کلاس‌های این سازمان نمایش داده می‌شود.</p>
        </CardContent>
      </Card>
      <form onSubmit={saveAppearance}>
        <Card>
          <CardHeader><CardTitle>ظاهر کلاس‌ها</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {[["preset", "Preset"], ["accentColor", "رنگ اصلی"], ["panelColor", "رنگ پنل"]].map(([key, label]) => (
              <div key={key} className="space-y-1"><Label>{label}</Label><Input value={appearance[key] || ""} onChange={(e) => setAppearance({ ...appearance, [key]: e.target.value })} /></div>
            ))}
            {[["backgroundDarkness", "تاریکی پس‌زمینه"], ["glassOpacity", "شفافیت شیشه"], ["glassBlur", "میزان blur"]].map(([key, label]) => (
              <label key={key} className="space-y-1 text-sm"><span>{label}: {appearance[key] || 0}</span><input className="w-full" type="range" min="0" max="100" value={appearance[key] || 0} onChange={(e) => setAppearance({ ...appearance, [key]: Number(e.target.value) })} /></label>
            ))}
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={guest} onChange={(e) => setGuest(e.target.checked)} /> مهمان به‌صورت پیش‌فرض مجاز باشد</label>
            <Button type="submit">ذخیره ظاهر کلاس</Button>
          </CardContent>
        </Card>
      </form>
      <form onSubmit={changePassword}>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="size-5" />امنیت حساب</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <Input required type="password" placeholder="رمز فعلی" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
            <Input required minLength={8} type="password" placeholder="رمز جدید" value={passwords.password} onChange={(e) => setPasswords({ ...passwords, password: e.target.value })} />
            <Button type="submit">تغییر رمز</Button>
          </CardContent>
        </Card>
      </form>
      {message && <p className="text-sm text-emerald-600">{message}</p>}
      <ErrorMessage>{error}</ErrorMessage>
    </div>
  );
}
