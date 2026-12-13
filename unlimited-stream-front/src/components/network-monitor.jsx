"use client";

const LABEL = { excellent: ["عالی", "text-emerald-300"], good: ["خوب", "text-emerald-200"], poor: ["ضعیف", "text-amber-300"], lost: ["قطع", "text-rose-300"] };
const dash = (v, unit) => (v === null || v === undefined ? "—" : `${v}${unit}`);

// Minimal connection panel styled identically to the Class Settings popover.
export function NetworkMonitor({ stats }) {
  const [text, tone] = LABEL[stats?.connectionQuality] || ["در حال اتصال", "text-[var(--ink-2)]"];
  const rows = [
    ["وضعیت اتصال", <span key="q" className={`font-semibold ${tone}`}>{text}</span>],
    ["پینگ (تأخیر)", dash(stats?.rttMs, " ms")],
    ["جیتر (نوسان)", dash(stats?.jitterMs, " ms")],
    ["افت بسته", dash(stats?.packetLossPct, "٪")],
    ["سرعت دریافت", dash(stats?.incomingBitrateKbps ?? stats?.bitrateKbps, " kbps")],
    ["کیفیت تصویر", stats?.resolution ? `${stats.resolution.height}p` : "—"],
  ];
  return (
    <div dir="rtl" className="room-float w-64 rounded-2xl p-3">
      <p className="mb-2 px-1 text-sm font-semibold text-white">کیفیت و پایداری اتصال</p>
      <dl className="space-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-3 rounded-xl bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] px-3 py-2 text-[13px]">
            <dt className="text-[var(--ink-2)]">{label}</dt>
            <dd className="font-medium tabular-nums text-white" dir="ltr">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
