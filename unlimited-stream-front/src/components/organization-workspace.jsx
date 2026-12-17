"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Crown, Download, Film, KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, Upload, UserCheck, Users, X } from "lucide-react";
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
  const [selectedClassId, setSelectedClassId] = useState("");
  const [personnelData, setPersonnelData] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [busy, setBusy] = useState(false);

  // Separate forms: (1) Classroom-scoped account creation & auto-assign, (2) System-level admin creation
  const [quickAccount, setQuickAccount] = useState({ username: "", displayName: "", password: "", classRole: "class_admin" });
  const [sysForm, setSysForm] = useState({ username: "", displayName: "", password: "", role: "ADMIN_L1" });
  const [resetTarget, setResetTarget] = useState(null); // { id, username, password }
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadAdmins() {
    try {
      const adminList = await api.organizationAdmins();
      setAdmins(adminList);
    } catch (err) { setError(err.message); }
  }

  async function loadPersonnel(classId, q = searchQuery) {
    if (!classId) { setPersonnelData(null); return; }
    try {
      const res = await api.classPersonnel(classId, q);
      setPersonnelData(res);
    } catch (err) { setError(err.message); }
  }

  useEffect(() => { const timer = setTimeout(() => void loadAdmins(), 0); return () => clearTimeout(timer); }, []);

  useEffect(() => {
    if (!selectedClassId) return undefined;
    const timer = setTimeout(() => void loadPersonnel(selectedClassId, searchQuery), 180);
    return () => clearTimeout(timer);
  }, [selectedClassId, searchQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  async function assignToClass(userId, role) {
    if (!selectedClassId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api.addClassPersonnel(selectedClassId, { userId, role });
      setMessage(role === "class_admin" ? "مدیر کلاس اضافه شد." : "ارائه‌دهنده به کلاس اضافه شد.");
      await Promise.all([loadPersonnel(selectedClassId), loadAdmins()]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function changeClassRole(userId, role) {
    if (!selectedClassId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api.updateClassPersonnel(selectedClassId, userId, { role });
      setMessage("نقش کاربر در این کلاس به‌روزرسانی شد.");
      await Promise.all([loadPersonnel(selectedClassId), loadAdmins()]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function removeFromClass(userId) {
    if (!selectedClassId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api.removeClassPersonnel(selectedClassId, userId);
      setMessage("دسترسی کاربر از این کلاس حذف شد.");
      await Promise.all([loadPersonnel(selectedClassId), loadAdmins()]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function createAndAssign(event) {
    event.preventDefault();
    if (!selectedClassId) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const globalRole = quickAccount.classRole === "presenter" ? "PRESENTER" : "ADMIN_L2";
      const created = await api.createOrganizationAdmin({
        username: quickAccount.username,
        displayName: quickAccount.displayName || quickAccount.username,
        password: quickAccount.password,
        role: globalRole,
      });
      await api.addClassPersonnel(selectedClassId, { userId: created.id, role: quickAccount.classRole });
      setQuickAccount({ username: "", displayName: "", password: "", classRole: quickAccount.classRole });
      setMessage("حساب جدید ساخته شد و فقط به همین کلاس تخصیص یافت.");
      await Promise.all([loadPersonnel(selectedClassId), loadAdmins()]);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function createSystemAdmin(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      await api.createOrganizationAdmin(sysForm);
      setSysForm({ username: "", displayName: "", password: "", role: "ADMIN_L1" });
      setMessage("حساب مدیریتی جدید ساخته شد.");
      await loadAdmins();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function patchAdmin(admin, payload) {
    setError(""); setMessage("");
    try {
      await api.updateOrganizationAdmin(admin.id, payload);
      await loadAdmins();
    } catch (err) { setError(err.message); }
  }

  async function submitResetPassword(event) {
    event.preventDefault();
    if (!resetTarget) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api.updateOrganizationAdmin(resetTarget.id, { password: resetTarget.password });
      setResetTarget(null);
      setMessage("رمز عبور با موفقیت تغییر کرد.");
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function removeAdmin(admin) {
    if (!window.confirm(`حساب «${admin.username}» و تمام تخصیص‌های کلاسی آن حذف شود؟`)) return;
    setError(""); setMessage("");
    try {
      await api.deleteOrganizationAdmin(admin.id);
      await Promise.all([loadAdmins(), selectedClassId ? loadPersonnel(selectedClassId) : Promise.resolve()]);
      setMessage("حساب حذف شد.");
    } catch (err) { setError(err.message); }
  }

  const selectedClass = classes.find((c) => String(c.id || c._id) === String(selectedClassId));
  const systemAdmins = admins.filter((a) => a.role === "ORGANIZATION_OWNER" || a.role === "ADMIN_L1");
  const classroomAccounts = admins.filter((a) => a.role === "ADMIN_L2" || a.role === "PRESENTER");

  return (
    <div className="space-y-6">
      <ErrorMessage>{error}</ErrorMessage>
      {message && <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-500">{message}</p>}

      {/* SECTION 1: CLASSROOM-FIRST PERSONNEL MANAGEMENT (2-STEP WORKFLOW) */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="size-5 text-primary" />
              مدیریت پرسنل کلاس‌ها (مدیر کلاس و ارائه‌دهنده)
            </CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {selectedClass
                ? `گام ۲ از ۲ — مدیریت مدیران و ارائه‌دهندگان کلاس «${selectedClass.title || selectedClass.slug}» (کاملاً ایزوله از سایر کلاس‌ها)`
                : "گام ۱ از ۲ — ابتدا کلاسی را که می‌خواهید پرسنل آن را مدیریت کنید انتخاب کنید."}
            </p>
          </div>
          {selectedClass && (
            <Button type="button" size="sm" variant="outline" onClick={() => { setSelectedClassId(""); setPersonnelData(null); setSearchQuery(""); }}>
              <ArrowRight className="size-4" />
              تغییر کلاس
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {!selectedClass ? (
            classes.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {classes.map((cls) => {
                  const id = String(cls.id || cls._id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedClassId(id)}
                      className="flex flex-col items-start gap-1.5 rounded-xl border bg-muted/20 p-4 text-right transition hover:border-primary hover:bg-primary/5"
                    >
                      <span className="font-semibold">{cls.title || cls.slug}</span>
                      <span className="text-xs text-muted-foreground" dir="ltr">/{cls.slug}</span>
                      <span className="mt-1 text-xs font-medium text-primary">انتخاب و مدیریت پرسنل ←</span>
                    </button>
                  );
                })}
              </div>
            ) : <Empty>هنوز کلاسی ساخته نشده است. ابتدا یک کلاس بسازید.</Empty>
          ) : (
            <div className="space-y-5">
              {/* Assigned personnel list */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">پرسنل فعلی کلاس «{selectedClass.title || selectedClass.slug}»</h3>
                  <Badge variant="outline">{personnelData?.personnel?.length || 0} نفر</Badge>
                </div>
                {personnelData?.personnel?.length ? (
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {personnelData.personnel.map((person) => (
                      <div key={person.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/15 p-3 text-sm">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium">{person.displayName}</span>
                            <Badge variant={person.classRole === "class_admin" ? "default" : "secondary"} className="gap-1 text-[11px]">
                              {person.classRole === "class_admin" ? <ShieldCheck className="size-3" /> : <Crown className="size-3" />}
                              {person.classRole === "class_admin" ? "مدیر کلاس" : "ارائه‌دهنده"}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground" dir="ltr">{person.username}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            className="h-8 rounded-md border bg-background px-2 text-xs"
                            value={person.classRole}
                            disabled={busy}
                            onChange={(e) => void changeClassRole(person.userId, e.target.value)}
                            aria-label="تغییر نقش در کلاس"
                          >
                            <option value="class_admin">مدیر کلاس</option>
                            <option value="presenter">ارائه‌دهنده</option>
                          </select>
                          <Button size="icon" variant="ghost" className="size-8 text-destructive hover:bg-destructive/10" disabled={busy} onClick={() => void removeFromClass(person.userId)} title="حذف از این کلاس">
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty>هنوز مدیر کلاس یا ارائه‌دهنده‌ای برای «{selectedClass.title || selectedClass.slug}» تعیین نشده است.</Empty>
                )}
              </div>

              {/* Search and assign existing organization users */}
              <div className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">افزودن از کاربران موجود سازمان به این کلاس</h3>
                  <div className="relative w-full max-w-xs">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 size-4 text-muted-foreground" />
                    <Input className="h-9 pr-8 text-sm" placeholder="جست‌وجوی نام یا یوزرنیم..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
                  </div>
                </div>
                {personnelData?.candidates?.length ? (
                  <div className="grid max-h-60 gap-2 overflow-y-auto md:grid-cols-2">
                    {personnelData.candidates.map((cand) => (
                      <div key={cand.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-2.5 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{cand.displayName}</p>
                          <p className="text-xs text-muted-foreground" dir="ltr">{cand.username}</p>
                        </div>
                        <div className="flex gap-1.5">
                          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => void assignToClass(cand.userId, "class_admin")}>+ مدیر کلاس</Button>
                          <Button type="button" size="sm" variant="secondary" className="h-7 px-2 text-xs" disabled={busy} onClick={() => void assignToClass(cand.userId, "presenter")}>+ ارائه‌دهنده</Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">کاربر دیگری برای افزودن یافت نشد.</p>
                )}
              </div>

              {/* Quick create new classroom-scoped account & assign directly to this classroom */}
              <form onSubmit={createAndAssign} className="space-y-3 rounded-xl border border-dashed p-4">
                <h3 className="text-sm font-semibold">ساخت حساب جدید و تخصیص مستقیم به «{selectedClass.title || selectedClass.slug}»</h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <Input required dir="ltr" placeholder="username" value={quickAccount.username} onChange={(e) => setQuickAccount({ ...quickAccount, username: e.target.value })} />
                  <Input required placeholder="نام نمایشی" value={quickAccount.displayName} onChange={(e) => setQuickAccount({ ...quickAccount, displayName: e.target.value })} />
                  <Input required minLength={8} type="password" placeholder="رمز عبور (حداقل ۸)" value={quickAccount.password} onChange={(e) => setQuickAccount({ ...quickAccount, password: e.target.value })} />
                  <select className="h-9 rounded-md border bg-background px-2 text-sm" value={quickAccount.classRole} onChange={(e) => setQuickAccount({ ...quickAccount, classRole: e.target.value })}>
                    <option value="class_admin">مدیر کلاس (فقط این کلاس)</option>
                    <option value="presenter">ارائه‌دهنده (فقط این کلاس)</option>
                  </select>
                  <Button type="submit" disabled={busy}><Plus className="size-4" />ساخت و افزودن</Button>
                </div>
              </form>
            </div>
          )}
        </CardContent>
      </Card>

      {/* SECTION 2: SYSTEM / ORGANIZATION-LEVEL ADMINISTRATORS (STRICTLY SEPARATED FROM CLASSROOM ROLES) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-5 text-amber-500" />
            مدیران سیستمی سازمان و لیست کل حساب‌های پرسنلی
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            مدیران سیستمی (ADMIN_L1) به همهٔ کلاس‌های سازمان دسترسی دارند؛ حساب‌های مدیر کلاس (ADMIN_L2) و ارائه‌دهنده (PRESENTER) فقط به کلاس‌های اختصاص‌یافته در بخش بالا دسترسی دارند.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={createSystemAdmin} className="grid gap-2 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input required dir="ltr" placeholder="username" value={sysForm.username} onChange={(e) => setSysForm({ ...sysForm, username: e.target.value })} />
            <Input placeholder="نام نمایشی" value={sysForm.displayName} onChange={(e) => setSysForm({ ...sysForm, displayName: e.target.value })} />
            <Input required minLength={8} type="password" placeholder="رمز اولیه (حداقل ۸)" value={sysForm.password} onChange={(e) => setSysForm({ ...sysForm, password: e.target.value })} />
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={sysForm.role} onChange={(e) => setSysForm({ ...sysForm, role: e.target.value })}>
              <option value="ADMIN_L1">مدیر سیستمی سازمان (همه کلاس‌ها)</option>
              <option value="ADMIN_L2">حساب مدیر کلاس (تخصیص‌محور)</option>
              <option value="PRESENTER">حساب ارائه‌دهنده (تخصیص‌محور)</option>
            </select>
            <Button type="submit" disabled={busy}><Plus className="size-4" />ساخت حساب</Button>
          </form>

          {resetTarget && (
            <form onSubmit={submitResetPassword} className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
              <span className="text-xs font-medium">تغییر رمز برای <b dir="ltr">{resetTarget.username}</b>:</span>
              <Input required minLength={8} type="password" className="h-8 max-w-xs" placeholder="رمز جدید (حداقل ۸ کاراکتر)" value={resetTarget.password} onChange={(e) => setResetTarget({ ...resetTarget, password: e.target.value })} />
              <Button type="submit" size="sm" disabled={busy}>ثبت رمز</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setResetTarget(null)}><X className="size-4" /></Button>
            </form>
          )}

          {/* System admins list */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-muted-foreground">مدیران سیستمی سازمان ({systemAdmins.length})</h4>
            {systemAdmins.length ? systemAdmins.map((admin) => (
              <div key={admin.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                <div>
                  <span className="font-medium">{admin.displayName || admin.username}</span> · <span className="text-xs text-muted-foreground" dir="ltr">{admin.username}</span>
                  <Badge variant={admin.role === "ORGANIZATION_OWNER" ? "secondary" : "default"} className="mr-2 text-[11px]">
                    {admin.role === "ORGANIZATION_OWNER" ? "مالک سازمان (مدیر کل)" : "مدیر سیستمی (همه کلاس‌ها)"}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={admin.status === "ACTIVE" ? "outline" : "secondary"}>{admin.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Badge>
                  {admin.canManage !== false && admin.role !== "ORGANIZATION_OWNER" && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setResetTarget({ id: admin.id, username: admin.username, password: "" })}>تغییر رمز</Button>
                      <Button size="sm" variant="outline" onClick={() => void patchAdmin(admin, { status: admin.status === "ACTIVE" ? "DISABLED" : "ACTIVE" })}>{admin.status === "ACTIVE" ? "غیرفعال" : "فعال"}</Button>
                      <Button size="sm" variant="destructive" onClick={() => void removeAdmin(admin)}><Trash2 className="size-4" /></Button>
                    </>
                  )}
                </div>
              </div>
            )) : <p className="text-xs text-muted-foreground">مدیر سیستمی تعریف نشده است.</p>}
          </div>

          {/* Classroom-scoped accounts overview */}
          <div className="space-y-2 border-t pt-3">
            <h4 className="text-xs font-semibold text-muted-foreground">حساب‌های پرسنل کلاسی ({classroomAccounts.length})</h4>
            {classroomAccounts.length ? classroomAccounts.map((acc) => (
              <div key={acc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{acc.displayName || acc.username}</span>
                    <span className="text-xs text-muted-foreground" dir="ltr">{acc.username}</span>
                    <Badge variant="outline" className="text-[11px]">{acc.role === "PRESENTER" ? "ارائه‌دهنده" : "مدیر کلاس"}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(acc.adminClasses || []).map((c) => <Badge key={`a-${c.id}`} variant="default" className="text-[10px]">مدیر: {c.title}</Badge>)}
                    {(acc.presenterClasses || []).map((c) => <Badge key={`p-${c.id}`} variant="secondary" className="text-[10px]">ارائه‌دهنده: {c.title}</Badge>)}
                    {!(acc.adminClasses?.length || acc.presenterClasses?.length) && <span className="text-[11px] text-muted-foreground">هنوز به هیچ کلاسی تخصیص نیافته (دسترسی ندارد)</span>}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={acc.status === "ACTIVE" ? "outline" : "secondary"}>{acc.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Badge>
                  <Button size="sm" variant="outline" onClick={() => setResetTarget({ id: acc.id, username: acc.username, password: "" })}>تغییر رمز</Button>
                  <Button size="sm" variant="outline" onClick={() => void patchAdmin(acc, { status: acc.status === "ACTIVE" ? "DISABLED" : "ACTIVE" })}>{acc.status === "ACTIVE" ? "غیرفعال" : "فعال"}</Button>
                  <Button size="sm" variant="destructive" onClick={() => void removeAdmin(acc)}><Trash2 className="size-4" /></Button>
                </div>
              </div>
            )) : <p className="text-xs text-muted-foreground">حساب مدیر کلاس یا ارائه‌دهنده‌ای ثبت نشده است.</p>}
          </div>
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
