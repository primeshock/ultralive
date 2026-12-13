"use client";

const LABEL = { excellent: ["عالی", "text-emerald-300"], good: ["خوب", "text-emerald-200"], poor: ["ضعیف", "text-amber-300"], lost: ["قطع", "text-rose-300"] };
const dash = (v, unit) => (v === null || v === undefined ? "—" : `${v}${unit}`);

// Compact connection diagnostics popover styled cleanly to match Class Settings.
export function NetworkMonitor({ stats }) {
  const [text, tone] = LABEL[stats?.connectionQuality] || ["در حال اتصال", "text-[var(--ink-2)]"];
  const rows = [
    ["پینگ", dash(stats?.rttMs, " ms")],
    ["جیتر", dash(stats?.jitterMs, " ms")],
    ["افت بسته", dash(stats?.packetLossPct, "٪")],
    ["دریافت", dash(stats?.incomingBitrateKbps ?? stats?.bitrateKbps, " kbps")],
    ["ارسال", dash(stats?.outgoingBitrateKbps, " kbps")],
    ["تصویر", stats?.resolution ? `${stats.resolution.height}p` : "—"],
  ];
  return (
    <div dir="rtl" className="room-float w-52 rounded-2xl p-2.5 text-white shadow-xl">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-[var(--ink)]">کیفیت اتصال</span>
        <span className={`rounded-md bg-[var(--s2)] px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>{text}</span>
      </div>
      <dl className="grid grid-cols-2 gap-1">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-[color-mix(in_oklab,var(--s2)_58%,transparent)] px-2 py-1.5">
            <dt className="text-[10px] text-[var(--ink-3)]">{label}</dt>
            <dd className="mt-0.5 text-xs font-medium tabular-nums text-white" dir="ltr">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
