"use client";

import { useEffect, useState } from "react";
import { Building2, LogIn, LogOut, Plus, RefreshCw, Settings2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

const DEFAULT_PLAN = {
  name: "Standard",
  maxStudents: 100,
  maxConcurrentWebcams: 4,
  maxClasses: 10,
  maxConcurrentUsers: 200,
  allowStudioMode: false,
  allowRecording: true,
  expiresAt: "",
};

function formatDate(value) {
  return value ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(new Date(value)) : "نامحدود";
}

function toDateInput(value) {
  if (!value) return "";
  try { return new Date(value).toISOString().slice(0, 10); } catch { return ""; }
}

function PlanFields({ plan, onChange }) {
  const set = (key, value) => onChange({ ...plan, [key]: value });
  return (
    <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-3">
      <div className="space-y-1">
        <Label className="text-xs">نام پلن</Label>
        <Input value={plan.name || ""} onChange={(e) => set("name", e.target.value)} placeholder="مثلاً حرفه‌ای" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">حداکثر دانش‌آموز قابل تعریف</Label>
        <Input type="number" min={1} value={plan.maxStudents} onChange={(e) => set("maxStudents", Number(e.target.value) || 1)} dir="ltr" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">حداکثر وبکم همزمان باز</Label>
        <Input type="number" min={1} value={plan.maxConcurrentWebcams} onChange={(e) => set("maxConcurrentWebcams", Number(e.target.value) || 1)} dir="ltr" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">حداکثر تعداد کلاس</Label>
        <Input type="number" min={1} value={plan.maxClasses} onChange={(e) => set("maxClasses", Number(e.target.value) || 1)} dir="ltr" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">حداکثر کاربر همزمان</Label>
        <Input type="number" min={1} value={plan.maxConcurrentUsers} onChange={(e) => set("maxConcurrentUsers", Number(e.target.value) || 1)} dir="ltr" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs">تاریخ انقضای اشتراک (اختیاری)</Label>
        <Input type="date" value={plan.expiresAt || ""} onChange={(e) => set("expiresAt", e.target.value)} dir="ltr" />
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-xs sm:col-span-2 lg:col-span-1">
        <input type="checkbox" checked={Boolean(plan.allowStudioMode)} onChange={(e) => set("allowStudioMode", e.target.checked)} />
        <span>دسترسی به حالت استودیویی (OBS)</span>
      </label>
      <label className="flex cursor-pointer items-center gap-2 text-xs sm:col-span-2 lg:col-span-1">
        <input type="checkbox" checked={Boolean(plan.allowRecording)} onChange={(e) => set("allowRecording", e.target.checked)} />
        <span>امکان ضبط کلاس</span>
      </label>
    </div>
  );
}

export function OrganizationManagement({ activeOrganization, onContextChange }) {
  const [organizations, setOrganizations] = useState([]);
  const [legacyClasses, setLegacyClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [editPlan, setEditPlan] = useState(DEFAULT_PLAN);
  const [form, setForm] = useState({ name: "", slug: "", ownerUsername: "", ownerPassword: "", plan: { ...DEFAULT_PLAN } });

  async function loadOrganizations() {
    setLoading(true);
    setError("");
    try {
      const [orgs, classes] = await Promise.all([
        api.organizations(),
        api.phase2Classes().catch(() => []),
      ]);
      setOrganizations(orgs);
      setLegacyClasses(Array.isArray(classes) ? classes.filter((c) => !c.organizationId) : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function deleteLegacyClass(item) {
    if (!window.confirm(`کلاس قدیمی «${item.title || item.slug}» به‌طور کامل حذف شود؟`)) return;
    setError("");
    try {
      await api.deletePhase2Class(item.id || item._id || item.slug);
      setLegacyClasses((cur) => cur.filter((c) => (c.id || c._id) !== (item.id || item._id)));
      setMessage(`کلاس قدیمی «${item.title || item.slug}» حذف شد.`);
    } catch (err) {
      setError(err.message || "حذف کلاس انجام نشد.");
    }
  }

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadOrganizations(); }, []);

  async function createOrganization(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api.createOrganization({
        name: form.name,
        slug: `org-${Date.now()}`,
        ownerUsername: form.ownerUsername,
        ownerPassword: form.ownerPassword,
        plan: { ...form.plan, expiresAt: form.plan.expiresAt || null },
      });
      setForm({ name: "", slug: "", ownerUsername: "", ownerPassword: "", plan: { ...DEFAULT_PLAN } });
      setMessage("سازمان و پلن اشتراک با موفقیت ساخته شد.");
      await loadOrganizations();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function startEditPlan(org) {
    setEditingPlanId(org._id);
    setEditPlan({
      ...DEFAULT_PLAN,
      ...(org.plan || {}),
      expiresAt: toDateInput(org.plan?.expiresAt),
    });
  }

  async function savePlan(orgId) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await api.updateOrganization(orgId, { plan: { ...editPlan, expiresAt: editPlan.expiresAt || null } });
      setEditingPlanId(null);
      setMessage("پلن اشتراک سازمان ذخیره شد.");
      await loadOrganizations();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function enterOrganization(organization) {
    setError("");
    try {
      const result = await api.enterOrganization(organization._id);
      onContextChange(result.organization);
    } catch (err) {
      setError(err.message);
    }
  }

  async function exitOrganization() {
    setError("");
    try {
      await api.exitOrganization();
      onContextChange(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function changeStatus(organization) {
    setError("");
    try {
      const updated = await api.updateOrganization(organization._id, { status: organization.status === "ACTIVE" ? "DISABLED" : "ACTIVE" });
      setOrganizations((current) => current.map((item) => item._id === updated._id ? { ...item, ...updated } : item));
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteOrganization(organization) {
    if (!window.confirm(`سازمان «${organization.name}» حذف شود؟`)) return;
    setError("");
    try {
      await api.deleteOrganization(organization._id);
      setOrganizations((current) => current.filter((item) => item._id !== organization._id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {activeOrganization ? (
        <Card className="border-primary">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3"><Building2 className="size-5" /><div><p className="font-semibold">در پنل سازمانی هستید</p><p className="text-sm text-muted-foreground">سازمان: {activeOrganization.name}</p></div></div>
            <Button variant="outline" onClick={exitOrganization}><LogOut className="ml-2 size-4" />خروج از سازمان</Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0"><CardTitle>سازمان‌ها و اشتراک‌ها</CardTitle><Button variant="outline" size="sm" onClick={loadOrganizations} disabled={loading}><RefreshCw className="ml-2 size-4" />به‌روزرسانی</Button></CardHeader>
        <CardContent>
          {error && <p className="mb-4 text-sm text-destructive">{error}</p>}
          {message && <p className="mb-4 text-sm text-emerald-600">{message}</p>}
          {loading ? <p className="text-sm text-muted-foreground">در حال دریافت سازمان‌ها...</p> : organizations.length === 0 ? <p className="text-sm text-muted-foreground">هنوز سازمانی ساخته نشده است.</p> : (
            <div className="space-y-3">
              {organizations.map((org) => {
                const plan = { ...DEFAULT_PLAN, ...(org.plan || {}) };
                const usage = org.usage || { students: 0, classes: 0, admins: 0 };
                return (
                  <div key={org._id} className="space-y-3 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{org.name}</p>
                          <Badge variant="outline">{plan.name}</Badge>
                          <Badge variant={org.status === "ACTIVE" && !org.expired ? "default" : "destructive"}>
                            {org.expired ? "منقضی‌شده" : org.status === "ACTIVE" ? "فعال" : "تعلیق"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          مالک: <span dir="ltr">{org.ownerId?.username || "-"}</span> · انقضا: {formatDate(plan.expiresAt)}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted-foreground">
                          <span className="rounded bg-muted px-2 py-0.5">دانش‌آموز: {usage.students} / {plan.maxStudents}</span>
                          <span className="rounded bg-muted px-2 py-0.5">کلاس: {usage.classes} / {plan.maxClasses}</span>
                          <span className="rounded bg-muted px-2 py-0.5">وبکم همزمان: {plan.maxConcurrentWebcams}</span>
                          <span className="rounded bg-muted px-2 py-0.5">استودیویی: {plan.allowStudioMode ? "فعال" : "غیرفعال"}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" onClick={() => enterOrganization(org)} disabled={org.status !== "ACTIVE"}><LogIn className="ml-1 size-4" />ورود به پنل</Button>
                        <Button size="sm" variant="outline" onClick={() => editingPlanId === org._id ? setEditingPlanId(null) : startEditPlan(org)}>
                          {editingPlanId === org._id ? <X className="ml-1 size-4" /> : <Settings2 className="ml-1 size-4" />}پلن
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => changeStatus(org)}>{org.status === "ACTIVE" ? "تعلیق" : "فعال‌سازی"}</Button>
                        <Button size="sm" variant="destructive" onClick={() => deleteOrganization(org)}>حذف</Button>
                      </div>
                    </div>
                    {editingPlanId === org._id && (
                      <div className="space-y-3 border-t pt-3">
                        <PlanFields plan={editPlan} onChange={setEditPlan} />
                        <div className="flex gap-2">
                          <Button size="sm" disabled={saving} onClick={() => void savePlan(org._id)}>{saving ? "در حال ذخیره..." : "ذخیره پلن"}</Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingPlanId(null)}>انصراف</Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>ساخت سازمان جدید و تعریف پلن اشتراک</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={createOrganization} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2"><Label htmlFor="org-name">نام سازمان</Label><Input id="org-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
              <div className="space-y-2"><Label htmlFor="org-owner">نام کاربری مالک</Label><Input id="org-owner" dir="ltr" value={form.ownerUsername} onChange={(e) => setForm({ ...form, ownerUsername: e.target.value })} pattern="[a-zA-Z0-9_]{3,24}" required /></div>
              <div className="space-y-2"><Label htmlFor="org-password">رمز مالک (حداقل ۸ کاراکتر)</Label><Input id="org-password" type="password" minLength={8} value={form.ownerPassword} onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })} required /></div>
            </div>
            <div className="space-y-2">
              <Label>تنظیمات پلن اشتراک</Label>
              <PlanFields plan={form.plan} onChange={(plan) => setForm({ ...form, plan })} />
            </div>
            <Button type="submit" disabled={saving}><Plus className="ml-2 size-4" />{saving ? "در حال ساخت..." : "ساخت سازمان"}</Button>
          </form>
        </CardContent>
      </Card>

      {legacyClasses.length > 0 && (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="text-base">کلاس‌های قدیمی بدون سازمان ({legacyClasses.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">این کلاس‌ها قبل از تفکیک پنل سازمانی ساخته شده‌اند و به هیچ سازمانی متصل نیستند؛ می‌توانید آن‌ها را پاکسازی کنید.</p>
            {legacyClasses.map((item) => (
              <div key={item.id || item._id || item.slug} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                <div>
                  <p className="font-medium">{item.title || item.slug}</p>
                  <p className="font-mono text-xs text-muted-foreground" dir="ltr">/channel/{item.slug}</p>
                </div>
                <Button size="sm" variant="destructive" onClick={() => void deleteLegacyClass(item)}>
                  <Trash2 className="ml-1 size-4" />حذف کامل
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
