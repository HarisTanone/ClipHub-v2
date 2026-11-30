import { useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Clock,
  Eye,
  Heart,
  MessageCircle,
  MessageSquare,
  Share2,
  Bookmark,
  TrendingUp,
  Users,
} from "lucide-react";
import type {
  AnalyticsSortField,
  ContentMetricItem,
  DailyMetricPoint,
  DemographicsData,
  InboxStatusSummary,
  PeriodSummaryStats,
  RetentionPoint,
} from "@/lib/socialAnalyticsApi";
import { cn } from "@/lib/utils";

export function formatCompactNum(num: number | undefined | null): string {
  const n = Number(num || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString("en-US");
}

type TrendMetricKey =
  | "views"
  | "reach"
  | "likes"
  | "comments"
  | "shares"
  | "new_follows"
  | "watch_time_min";

const TREND_METRICS: Array<{
  key: TrendMetricKey;
  label: string;
  stroke: string;
  fill: string;
  badgeClass: string;
}> = [
  { key: "views", label: "Views", stroke: "#10b981", fill: "rgba(16, 185, 129, 0.18)", badgeClass: "text-emerald-400" },
  { key: "reach", label: "Reach", stroke: "#06b6d4", fill: "rgba(6, 182, 212, 0.18)", badgeClass: "text-cyan-400" },
  { key: "likes", label: "Likes", stroke: "#f43f5e", fill: "rgba(244, 63, 94, 0.18)", badgeClass: "text-rose-400" },
  { key: "comments", label: "Comments", stroke: "#3b82f6", fill: "rgba(59, 130, 246, 0.18)", badgeClass: "text-blue-400" },
  { key: "shares", label: "Shares", stroke: "#8b5cf6", fill: "rgba(139, 92, 246, 0.18)", badgeClass: "text-violet-400" },
  { key: "new_follows", label: "New Follows", stroke: "#f59e0b", fill: "rgba(245, 158, 11, 0.18)", badgeClass: "text-amber-400" },
  { key: "watch_time_min", label: "Watch (m)", stroke: "#14b8a6", fill: "rgba(20, 184, 166, 0.18)", badgeClass: "text-teal-400" },
];

export function DailyTrendChart({ metrics }: { metrics: DailyMetricPoint[] }) {
  const [activeKey, setActiveKey] = useState<TrendMetricKey>("views");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const activeCfg = TREND_METRICS.find((m) => m.key === activeKey) || TREND_METRICS[0];

  const totals = useMemo(() => {
    const sums: Record<TrendMetricKey, number> = {
      views: 0,
      reach: 0,
      likes: 0,
      comments: 0,
      shares: 0,
      new_follows: 0,
      watch_time_min: 0,
    };
    for (const pt of metrics) {
      for (const cfg of TREND_METRICS) {
        sums[cfg.key] += Number(pt[cfg.key] || 0);
      }
    }
    return sums;
  }, [metrics]);

  const W = 720;
  const H = 200;
  const padL = 44;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const { linePath, areaPath, points, maxVal } = useMemo(() => {
    if (!metrics.length) {
      return { linePath: "", areaPath: "", points: [], maxVal: 0 };
    }
    const vals = metrics.map((m) => Number(m[activeKey] || 0));
    const maxV = Math.max(1, ...vals);
    const pts = metrics.map((m, idx) => {
      const x = metrics.length === 1 ? padL + plotW / 2 : padL + (idx / (metrics.length - 1)) * plotW;
      const y = padT + plotH - (Number(m[activeKey] || 0) / maxV) * plotH;
      return { x, y, val: Number(m[activeKey] || 0), date: m.date, raw: m };
    });
    const lp = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
    const ap = `${lp} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    return { linePath: lp, areaPath: ap, points: pts, maxVal: maxV };
  }, [metrics, activeKey, plotW, plotH]);

  const hovered = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-[#111113] p-3 flex flex-col justify-between h-full">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800/70 pb-2 mb-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-400 shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-zinc-100">Daily Performance Trend</h3>
            <p className="text-[10px] text-zinc-500">
              {metrics.length > 0
                ? `${metrics[0].date} s/d ${metrics[metrics.length - 1].date} (${metrics.length} hari)`
                : "Rentang harian sesuai data platform"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1">
          {TREND_METRICS.map((m) => {
            const isSel = m.key === activeKey;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => setActiveKey(m.key)}
                className={cn(
                  "px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors flex items-center gap-1",
                  isSel
                    ? "bg-zinc-800 border-zinc-600 text-zinc-100"
                    : "bg-zinc-950/60 border-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                )}
              >
                <span>{m.label}</span>
                <span className={cn("font-mono text-[9px]", isSel ? m.badgeClass : "text-zinc-500")}>
                  {formatCompactNum(Math.round(totals[m.key]))}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {metrics.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-zinc-500">
          <Activity className="h-6 w-6 text-zinc-700 mb-1.5" />
          <p className="text-xs font-medium text-zinc-400">Belum ada time-series harian dari platform ini</p>
          <p className="text-[10px] text-zinc-600 mt-0.5">
            Metrik per konten dan total akun tetap tersedia pada tabel di bawah.
          </p>
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-48 overflow-visible select-none"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id={`grad-${activeKey}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={activeCfg.stroke} stopOpacity="0.35" />
                <stop offset="100%" stopColor={activeCfg.stroke} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const labelVal = Math.round(maxVal * frac);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="#27272a"
                    strokeDasharray={frac === 0 ? undefined : "3 3"}
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-zinc-500 text-[9px] font-mono"
                  >
                    {formatCompactNum(labelVal)}
                  </text>
                </g>
              );
            })}

            {areaPath && <path d={areaPath} fill={`url(#grad-${activeKey})`} />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={activeCfg.stroke}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}

            {points.map((pt, idx) => {
              const showLabel =
                idx === 0 ||
                idx === points.length - 1 ||
                idx === Math.floor(points.length / 2) ||
                (points.length > 10 && idx % Math.ceil(points.length / 5) === 0);
              const colW = points.length > 1 ? plotW / points.length : plotW;
              return (
                <g key={pt.date}>
                  {showLabel && (
                    <text
                      x={pt.x}
                      y={H - 6}
                      textAnchor="middle"
                      className="fill-zinc-500 text-[9px] font-mono"
                    >
                      {pt.date.slice(5)}
                    </text>
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoverIdx === idx ? 4.5 : 2}
                    fill={hoverIdx === idx ? "#ffffff" : activeCfg.stroke}
                    stroke={activeCfg.stroke}
                    strokeWidth={hoverIdx === idx ? 2 : 0}
                  />
                  <rect
                    x={pt.x - colW / 2}
                    y={padT}
                    width={Math.max(8, colW)}
                    height={plotH}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoverIdx(idx)}
                  />
                </g>
              );
            })}

            {hovered && (
              <line
                x1={hovered.x}
                x2={hovered.x}
                y1={padT}
                y2={padT + plotH}
                stroke="#52525b"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
            )}
          </svg>

          {hovered && (
            <div className="mt-1.5 grid grid-cols-3 sm:grid-cols-7 gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/90 px-2.5 py-1.5 text-[10px]">
              <div className="font-mono font-semibold text-zinc-200 flex items-center gap-1">
                <Clock className="h-3 w-3 text-zinc-400" />
                <span>{hovered.date}</span>
              </div>
              <div className="text-zinc-400">
                Views: <span className="font-semibold text-emerald-400 tabular-nums">{hovered.raw.views.toLocaleString()}</span>
              </div>
              <div className="text-zinc-400">
                Reach: <span className="font-semibold text-cyan-400 tabular-nums">{hovered.raw.reach.toLocaleString()}</span>
              </div>
              <div className="text-zinc-400">
                Likes: <span className="font-semibold text-rose-400 tabular-nums">{hovered.raw.likes.toLocaleString()}</span>
              </div>
              <div className="text-zinc-400">
                Comments: <span className="font-semibold text-blue-400 tabular-nums">{hovered.raw.comments.toLocaleString()}</span>
              </div>
              <div className="text-zinc-400">
                Shares: <span className="font-semibold text-violet-400 tabular-nums">{hovered.raw.shares.toLocaleString()}</span>
              </div>
              <div className="text-zinc-400">
                Follows: <span className="font-semibold text-amber-400 tabular-nums">+{hovered.raw.new_follows}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function TopContentBarChart({
  contents,
  metricField,
  onSelectContent,
}: {
  contents: ContentMetricItem[];
  metricField: AnalyticsSortField;
  onSelectContent: (item: ContentMetricItem) => void;
}) {
  const effectiveField = metricField === "created_at" ? "views" : metricField;
  const topItems = useMemo(() => {
    return [...contents]
      .sort((a, b) => Number(b[effectiveField] || 0) - Number(a[effectiveField] || 0))
      .slice(0, 7);
  }, [contents, effectiveField]);

  const maxVal = Math.max(1, ...topItems.map((i) => Number(i[effectiveField] || 0)));

  if (topItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-zinc-500">
        <BarChart3 className="h-6 w-6 text-zinc-700 mb-1.5" />
        <p className="text-xs">Belum ada konten ditemukan untuk akun ini</p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {topItems.map((item, idx) => {
        const val = Number(item[effectiveField] || 0);
        const pct = Math.max(3, Math.round((val / maxVal) * 100));
        return (
          <button
            key={`${item.account_id}-${item.content_id}-${idx}`}
            type="button"
            onClick={() => onSelectContent(item)}
            className="w-full text-left rounded-lg border border-zinc-800/70 bg-zinc-950/50 hover:border-emerald-500/40 hover:bg-zinc-900/70 px-2.5 py-1.5 transition-all group"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={cn(
                    "px-1.5 py-0.2 rounded text-[9px] font-bold tabular-nums shrink-0",
                    idx === 0
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      : idx <= 2
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-zinc-800 text-zinc-400"
                  )}
                >
                  #{idx + 1}
                </span>
                <span className="text-[9px] uppercase font-semibold px-1 py-0.2 rounded bg-zinc-800 text-zinc-300 shrink-0">
                  {item.platform}
                </span>
                <span className="text-zinc-200 font-medium truncate group-hover:text-emerald-300 transition-colors">
                  {item.caption}
                </span>
              </div>
              <span className="font-mono font-semibold text-emerald-400 tabular-nums shrink-0">
                {effectiveField === "engagement_rate"
                  ? `${val.toFixed(2)}%`
                  : effectiveField === "avg_watch_time_sec" || effectiveField === "watch_time_sec"
                  ? `${val.toFixed(1)}s`
                  : formatCompactNum(val)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function EngagementMixPanel({
  summary,
  inbox,
}: {
  summary: PeriodSummaryStats;
  inbox: InboxStatusSummary;
}) {
  const parts = [
    { key: "likes", label: "Likes", value: summary.likes, color: "bg-rose-500", text: "text-rose-400", icon: Heart },
    { key: "comments", label: "Comments", value: summary.comments, color: "bg-blue-500", text: "text-blue-400", icon: MessageCircle },
    { key: "shares", label: "Shares", value: summary.shares, color: "bg-violet-500", text: "text-violet-400", icon: Share2 },
    { key: "saves", label: "Saves", value: summary.saves, color: "bg-amber-500", text: "text-amber-400", icon: Bookmark },
  ];
  const total = Math.max(1, parts.reduce((acc, p) => acc + p.value, 0));

  return (
    <div className="space-y-2.5">
      {/* Stacked Engagement Bar */}
      <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2.5 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-zinc-200">Distribusi Interaksi</span>
          <span className="font-mono text-zinc-400">
            Total {parts.reduce((acc, p) => acc + p.value, 0).toLocaleString()}
          </span>
        </div>
        <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-zinc-900 gap-0.5">
          {parts.map((p) => {
            const pct = (p.value / total) * 100;
            if (pct <= 0) return null;
            return <div key={p.key} className={cn("h-full", p.color)} style={{ width: `${pct}%` }} />;
          })}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {parts.map((p) => {
            const pct = ((p.value / total) * 100).toFixed(1);
            return (
              <div key={p.key} className="rounded border border-zinc-800/70 bg-zinc-900/40 px-2 py-1">
                <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                  <p.icon className={cn("h-3 w-3", p.text)} />
                  <span>{p.label}</span>
                </div>
                <div className="flex items-baseline justify-between mt-0.5">
                  <span className="text-xs font-semibold text-zinc-100 tabular-nums">
                    {formatCompactNum(p.value)}
                  </span>
                  <span className="text-[9px] font-mono text-zinc-500">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Inbox: Messages, Comments Moderation & Schedules */}
      <div className="grid grid-cols-3 gap-1.5">
        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-cyan-400">
            <MessageSquare className="h-3 w-3" />
            <span>Messages / DM</span>
          </div>
          <p className="text-sm font-bold text-zinc-100 tabular-nums mt-0.5">
            {inbox.messages.total.toLocaleString()}
          </p>
          <div className="text-[9px] text-zinc-400 flex flex-wrap gap-x-2 mt-0.5">
            <span>Unread: <strong className="text-amber-400">{inbox.messages.unread}</strong></span>
            <span>Unreplied: <strong className="text-rose-400">{inbox.messages.unreplied}</strong></span>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-blue-400">
            <MessageCircle className="h-3 w-3" />
            <span>Comment Queue</span>
          </div>
          <p className="text-sm font-bold text-zinc-100 tabular-nums mt-0.5">
            {inbox.comments.total.toLocaleString()}
          </p>
          <div className="text-[9px] text-zinc-400 flex flex-wrap gap-x-2 mt-0.5">
            <span>Pending: <strong className="text-amber-400">{inbox.comments.pending}</strong></span>
            <span>Resolved: <strong className="text-emerald-400">{inbox.comments.resolved}</strong></span>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2">
          <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
            <Eye className="h-3 w-3" />
            <span>Schedules</span>
          </div>
          <p className="text-sm font-bold text-zinc-100 tabular-nums mt-0.5">
            {inbox.schedules.total.toLocaleString()}
          </p>
          <div className="text-[9px] text-zinc-400 flex flex-wrap gap-x-2 mt-0.5">
            <span>OK: <strong className="text-emerald-400">{inbox.schedules.success}</strong></span>
            <span>Queue: <strong className="text-zinc-200">{inbox.schedules.pending}</strong></span>
            {inbox.schedules.error > 0 && (
              <span>Err: <strong className="text-red-400">{inbox.schedules.error}</strong></span>
            )}
          </div>
        </div>
      </div>

      {/* Recent DM / Chats Preview */}
      {inbox.messages.recent.length > 0 && (
        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2 space-y-1">
          <p className="text-[10px] font-semibold text-zinc-300">Pesan / Chat Terbaru</p>
          <div className="space-y-1 max-h-24 overflow-y-auto">
            {inbox.messages.recent.slice(0, 4).map((m) => (
              <div
                key={m.chat_id || `${m.sender_name}-${m.sent_at}`}
                className="flex items-center justify-between gap-2 text-[10px] bg-zinc-900/50 rounded px-2 py-1"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-semibold text-zinc-200 shrink-0">{m.sender_name}:</span>
                  <span className="text-zinc-400 truncate">{m.text}</span>
                </div>
                {m.unread_count > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[9px] font-mono shrink-0">
                    {m.unread_count} new
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function DemographicsPanel({ demographics }: { demographics: DemographicsData }) {
  const hasAny =
    demographics.genders.length > 0 ||
    demographics.ages.length > 0 ||
    demographics.countries.length > 0 ||
    demographics.cities.length > 0 ||
    demographics.activity_hours.length > 0;

  if (!hasAny) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-zinc-500">
        <Users className="h-6 w-6 text-zinc-700 mb-1.5" />
        <p className="text-xs font-medium text-zinc-400">Data demografi audiens belum tersedia</p>
        <p className="text-[10px] text-zinc-600 mt-0.5 text-center max-w-xs">
          Umumnya tersedia pada akun TikTok, Instagram (min. 100 followers), Threads, dan LinkedIn.
        </p>
      </div>
    );
  }

  const maxHour = Math.max(1, ...demographics.activity_hours.map((h) => h.count));

  return (
    <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-0.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {demographics.genders.length > 0 && (
          <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2 space-y-1">
            <p className="text-[10px] font-semibold text-zinc-300">Gender</p>
            {demographics.genders.slice(0, 4).map((g) => (
              <div key={g.label} className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>{g.label}</span>
                  <span className="font-mono text-zinc-200">{g.pct.toFixed(1)}%</span>
                </div>
                <div className="h-1 bg-zinc-900 rounded-full overflow-hidden">
                  <div className="h-full bg-violet-500 rounded-full" style={{ width: `${Math.min(100, g.pct)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {demographics.ages.length > 0 && (
          <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2 space-y-1">
            <p className="text-[10px] font-semibold text-zinc-300">Rentang Usia</p>
            {demographics.ages.slice(0, 5).map((a) => (
              <div key={a.label} className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-zinc-400">
                  <span>{a.label}</span>
                  <span className="font-mono text-zinc-200">{a.pct.toFixed(1)}%</span>
                </div>
                <div className="h-1 bg-zinc-900 rounded-full overflow-hidden">
                  <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${Math.min(100, a.pct)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {demographics.countries.length > 0 && (
          <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2 space-y-1">
            <p className="text-[10px] font-semibold text-zinc-300">Top Negara</p>
            {demographics.countries.slice(0, 5).map((c) => (
              <div key={c.label} className="flex justify-between text-[10px] text-zinc-400">
                <span className="truncate">{c.label}</span>
                <span className="font-mono text-emerald-400">{c.pct.toFixed(1)}%</span>
              </div>
            ))}
          </div>
        )}

        {demographics.cities.length > 0 && (
          <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2 space-y-1">
            <p className="text-[10px] font-semibold text-zinc-300">Top Kota</p>
            {demographics.cities.slice(0, 5).map((c) => (
              <div key={c.label} className="flex justify-between text-[10px] text-zinc-400">
                <span className="truncate">{c.label}</span>
                <span className="font-mono text-amber-400">{c.pct.toFixed(1)}%</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {demographics.activity_hours.length > 0 && (
        <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2">
          <div className="flex items-center justify-between text-[10px] mb-1.5">
            <span className="font-semibold text-zinc-300">Jam Aktif Followers (00 - 23 UTC)</span>
            <span className="text-zinc-500 font-mono">Peak: {
              demographics.activity_hours.reduce((best, cur) => (cur.count > best.count ? cur : best)).hour
            }</span>
          </div>
          <div className="flex items-end gap-0.5 h-12">
            {demographics.activity_hours.map((h) => {
              const pct = Math.max(6, Math.round((h.count / maxHour) * 100));
              return (
                <div
                  key={h.hour}
                  title={`${h.hour}: ${h.count.toLocaleString()} followers`}
                  className="flex-1 bg-emerald-500/70 hover:bg-emerald-400 rounded-t transition-colors"
                  style={{ height: `${pct}%` }}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function RetentionCurveChart({ retention }: { retention: RetentionPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!retention.length) {
    return (
      <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/50 p-4 text-center text-xs text-zinc-500">
        Data kurva retensi detik tidak tersedia untuk konten ini.
      </div>
    );
  }

  const W = 520;
  const H = 135;
  const padL = 36;
  const padR = 12;
  const padT = 10;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxSec = Math.max(1, retention[retention.length - 1].second);

  const pts = retention.map((r) => ({
    x: padL + (r.second / maxSec) * plotW,
    y: padT + plotH - (Math.min(100, Math.max(0, r.percentage)) / 100) * plotH,
    second: r.second,
    percentage: r.percentage,
  }));

  const lp = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const ap = `${lp} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
  const hovered = hoverIdx !== null && pts[hoverIdx] ? pts[hoverIdx] : null;

  return (
    <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/60 p-2.5">
      <div className="flex items-center justify-between text-[11px] mb-1">
        <span className="font-semibold text-zinc-200">Audience Retention Curve</span>
        {hovered ? (
          <span className="font-mono text-emerald-400">
            {hovered.second}s: {hovered.percentage.toFixed(1)}% still watching
          </span>
        ) : (
          <span className="text-[10px] text-zinc-500">0s - {maxSec}s</span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-32 overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="ret-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 50, 100].map((v) => {
          const y = padT + plotH * (1 - v / 100);
          return (
            <g key={v}>
              <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#27272a" strokeDasharray="3 3" />
              <text x={padL - 5} y={y + 3} textAnchor="end" className="fill-zinc-500 text-[9px] font-mono">
                {v}%
              </text>
            </g>
          );
        })}
        <path d={ap} fill="url(#ret-grad)" />
        <path d={lp} fill="none" stroke="#06b6d4" strokeWidth={2} />
        {pts.map((pt, idx) => (
          <circle
            key={`${pt.second}-${idx}`}
            cx={pt.x}
            cy={pt.y}
            r={hoverIdx === idx ? 4 : 2}
            fill={hoverIdx === idx ? "#fff" : "#06b6d4"}
            className="cursor-pointer"
            onMouseEnter={() => setHoverIdx(idx)}
          />
        ))}
      </svg>
    </div>
  );
}
