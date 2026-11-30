import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Bookmark,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Filter,
  Globe,
  Heart,
  Layers,
  MessageCircle,
  MessageSquare,
  MousePointerClick,
  RefreshCw,
  Search,
  Share2,
  TrendingUp,
  UserPlus,
  Users,
  Video,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/hooks/useAuth";
import { API_BASE, getToken } from "@/lib/api";
import {
  downloadAnalyticsExcel,
  fetchSocialAccountsList,
  fetchSocialAnalytics,
  type AnalyticsAccountInfo,
  type AnalyticsResponse,
  type AnalyticsSortField,
  type ContentMetricItem,
} from "@/lib/socialAnalyticsApi";
import {
  DailyTrendChart,
  DemographicsPanel,
  EngagementMixPanel,
  formatCompactNum,
  RetentionCurveChart,
  TopContentBarChart,
} from "@/components/analytics/AnalyticsCharts";
import { cn } from "@/lib/utils";

const PLATFORM_PILLS = [
  { id: "all", label: "All" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "facebook", label: "Facebook" },
  { id: "youtube", label: "YouTube" },
  { id: "threads", label: "Threads" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "pinterest", label: "Pinterest" },
];

const SORT_OPTIONS: Array<{ value: AnalyticsSortField; label: string }> = [
  { value: "views", label: "Views Tertinggi" },
  { value: "likes", label: "Likes Tertinggi" },
  { value: "comments", label: "Comments Tertinggi" },
  { value: "shares", label: "Shares Tertinggi" },
  { value: "saves", label: "Saves Tertinggi" },
  { value: "reach", label: "Reach Tertinggi" },
  { value: "engagement_rate", label: "Engagement Rate (%)" },
  { value: "engagement_total", label: "Total Interactions" },
  { value: "avg_watch_time_sec", label: "Avg Watch Time" },
  { value: "new_followers", label: "New Followers" },
  { value: "clicks", label: "Link Clicks" },
  { value: "created_at", label: "Terbaru Diposting" },
];

function PlatformBadge({ platform }: { platform: string }) {
  const p = (platform || "social").toLowerCase();
  const styles: Record<string, string> = {
    tiktok: "bg-zinc-800 text-zinc-100 border-zinc-600/60",
    instagram: "bg-pink-500/15 text-pink-300 border-pink-500/30",
    facebook: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    youtube: "bg-red-500/15 text-red-300 border-red-500/30",
    threads: "bg-zinc-700/40 text-zinc-200 border-zinc-600/50",
    linkedin: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    pinterest: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase tracking-wide border",
        styles[p] || "bg-zinc-800 text-zinc-300 border-zinc-700"
      )}
    >
      {p}
    </span>
  );
}

export function SocialAnalytics() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const isSuperadmin = Boolean(user?.is_superadmin || user?.role === "superadmin");

  const initialAccount = searchParams.get("accountId") || "all";

  const [accounts, setAccounts] = useState<AnalyticsAccountInfo[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>("all");
  const [selectedPlatform, setSelectedPlatform] = useState<string>("all");
  const [selectedAccountId, setSelectedAccountId] = useState<string>(initialAccount);

  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Visual & table state
  const [rightPanelTab, setRightPanelTab] = useState<"top" | "mix" | "audience" | "accounts">("top");
  const [sortBy, setSortBy] = useState<AnalyticsSortField>("views");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [searchQuery, setSearchQuery] = useState("");
  const [contentTypeFilter, setContentTypeFilter] = useState<string>("all");
  const [selectedContent, setSelectedContent] = useState<ContentMetricItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Load account options & superadmin user list
  useEffect(() => {
    let active = true;
    setLoadingAccounts(true);
    fetchSocialAccountsList({
      types: selectedPlatform !== "all" ? selectedPlatform : undefined,
      userId: isSuperadmin && selectedUserId !== "all" ? Number(selectedUserId) : null,
    })
      .then((list) => {
        if (!active) return;
        setAccounts(list);
        if (
          selectedAccountId !== "all" &&
          list.length > 0 &&
          !list.some((a) => a.id === selectedAccountId)
        ) {
          setSelectedAccountId("all");
        }
      })
      .catch((err: any) => {
        if (active) toastRef.current.error(err.message || "Gagal memuat akun sosial");
      })
      .finally(() => {
        if (active) setLoadingAccounts(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPlatform, selectedUserId, isSuperadmin]);

  useEffect(() => {
    if (!isSuperadmin) return;
    const token = getToken();
    fetch(`${API_BASE}/api/social/accounts/users`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setUsersList(Array.isArray(list) ? list : []))
      .catch(() => setUsersList([]));
  }, [isSuperadmin]);

  const loadAnalytics = useCallback(
    async (forceRefresh = false) => {
      setLoadingStats(true);
      try {
        const res = await fetchSocialAnalytics({
          accountId: selectedAccountId,
          platform: selectedPlatform,
          userId: isSuperadmin && selectedUserId !== "all" ? Number(selectedUserId) : null,
          limit: selectedAccountId === "all" ? 15 : 50,
          sortBy,
          sortOrder,
          refresh: forceRefresh,
        });
        setAnalytics(res);
        if (res.mode === "overview" && rightPanelTab === "top" && (res.contents || []).length === 0) {
          setRightPanelTab("accounts");
        }
      } catch (err: any) {
        toastRef.current.error(err.message || "Gagal memuat statistik analitik");
      } finally {
        setLoadingStats(false);
      }
    },
    [selectedAccountId, selectedPlatform, selectedUserId, isSuperadmin, sortBy, sortOrder]
  );

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  function handleSelectAccount(nextId: string) {
    setSelectedAccountId(nextId);
    const nextParams = new URLSearchParams(searchParams);
    if (nextId === "all") {
      nextParams.delete("accountId");
    } else {
      nextParams.set("accountId", nextId);
      if (rightPanelTab === "accounts") setRightPanelTab("top");
    }
    setSearchParams(nextParams, { replace: true });
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      await downloadAnalyticsExcel({
        accountId: selectedAccountId,
        platform: selectedPlatform,
        userId: isSuperadmin && selectedUserId !== "all" ? Number(selectedUserId) : null,
        sortBy,
        sortOrder,
        search: searchQuery,
        contentType: contentTypeFilter,
      });
      toast.success("File Excel (.xlsx) lengkap dengan URL video berhasil diunduh");
    } catch (err: any) {
      toast.error(err.message || "Gagal mengekspor Excel");
    } finally {
      setExporting(false);
    }
  }

  function handleCopyUrl(id: string, url: string) {
    if (!url) return;
    navigator.clipboard?.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    toast.success("URL video disalin");
  }

  function toggleHeaderSort(field: AnalyticsSortField) {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(field);
      setSortOrder("desc");
    }
  }

  const filteredContents = useMemo(() => {
    const items = analytics?.contents || [];
    const q = searchQuery.trim().toLowerCase();
    const ctype = contentTypeFilter.toLowerCase();

    const filtered = items.filter((item) => {
      if (ctype !== "all") {
        const t = (item.type || "").toLowerCase();
        const pt = (item.media_product_type || "").toLowerCase();
        if (!t.includes(ctype) && !pt.includes(ctype)) return false;
      }
      if (q) {
        const hay = `${item.caption} ${item.title} ${item.description} ${item.account_name} ${item.url} ${item.content_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "created_at") {
        const cmp = (a.created_at || "").localeCompare(b.created_at || "");
        return sortOrder === "desc" ? -cmp : cmp;
      }
      const va = Number(a[sortBy] || 0);
      const vb = Number(b[sortBy] || 0);
      return sortOrder === "desc" ? vb - va : va - vb;
    });
  }, [analytics?.contents, searchQuery, contentTypeFilter, sortBy, sortOrder]);

  const prof = analytics?.profile;
  const summ = analytics?.summary;
  const inbox = analytics?.inbox;
  const currentAccount = analytics?.account;

  const kpiCards = [
    {
      label: "Followers / Subs",
      value: formatCompactNum(prof?.followers),
      sub: `Following ${formatCompactNum(prof?.following)} | +${summ?.new_follows || 0} / -${summ?.unfollows || 0}`,
      icon: Users,
      accent: "text-emerald-400",
      border: "border-emerald-500/20",
    },
    {
      label: "Total Views",
      value: formatCompactNum(summ?.views),
      sub: `Reach ${formatCompactNum(summ?.reach)} | Video ${formatCompactNum(summ?.video_views)}`,
      icon: Eye,
      accent: "text-cyan-400",
      border: "border-cyan-500/20",
    },
    {
      label: "Likes / Reactions",
      value: formatCompactNum(summ?.likes),
      sub: `Lifetime ${formatCompactNum(prof?.lifetime_likes)}`,
      icon: Heart,
      accent: "text-rose-400",
      border: "border-rose-500/20",
    },
    {
      label: "Comments & Replies",
      value: formatCompactNum(summ?.comments),
      sub: `Queue: ${inbox?.comments?.pending || 0} pending / ${inbox?.comments?.resolved || 0} done`,
      icon: MessageCircle,
      accent: "text-blue-400",
      border: "border-blue-500/20",
    },
    {
      label: "Shares / Reposts",
      value: formatCompactNum(summ?.shares),
      sub: `Reposts ${summ?.reposts || 0} | Quotes ${summ?.quotes || 0}`,
      icon: Share2,
      accent: "text-violet-400",
      border: "border-violet-500/20",
    },
    {
      label: "Saves / Bookmarks",
      value: formatCompactNum(summ?.saves),
      sub: `Clicks ${formatCompactNum(summ?.clicks)} | Prof. Views ${formatCompactNum(summ?.profile_views)}`,
      icon: Bookmark,
      accent: "text-amber-400",
      border: "border-amber-500/20",
    },
    {
      label: "Messages / Chats",
      value: formatCompactNum(inbox?.messages?.total),
      sub: `${inbox?.messages?.unread || 0} unread | ${inbox?.messages?.unreplied || 0} unreplied`,
      icon: MessageSquare,
      accent: "text-teal-400",
      border: "border-teal-500/20",
    },
    {
      label: "Engagement & Watch",
      value: `${(summ?.engagement_rate || 0).toFixed(2)}%`,
      sub: `Avg ${summ?.avg_watch_sec || 0}s | ${prof?.posts_count || 0} posts`,
      icon: Activity,
      accent: "text-emerald-300",
      border: "border-zinc-700/70",
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-y-auto pr-0.5">
      {/* Compact Header & Account Selector Toolbar */}
      <div className="rounded-xl border border-zinc-800/80 bg-[#111113] p-2.5 space-y-2 shrink-0">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm font-semibold text-zinc-100">
                  {currentAccount ? `${currentAccount.name} Analytics` : "Social Account Statistics & Analytics"}
                </h1>
                {currentAccount ? (
                  <PlatformBadge platform={currentAccount.type} />
                ) : (
                  <span className="px-1.5 py-0.2 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {accounts.length} Akun
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 truncate">
                Views, Likes, Comments, Messages, Shares, Saves, Retensi & Top Content Leaderboard (Repliz Live API)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Account Selector Dropdown */}
            <div className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 min-w-[220px] max-w-[320px]">
              <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <select
                aria-label="Pilih Account"
                value={selectedAccountId}
                onChange={(e) => handleSelectAccount(e.target.value)}
                disabled={loadingAccounts}
                className="w-full bg-transparent text-xs font-medium text-zinc-200 focus:outline-none cursor-pointer truncate"
              >
                <option value="all" className="bg-zinc-900 text-zinc-100">
                  Semua Akun Terhubung ({accounts.length})
                </option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id} className="bg-zinc-900 text-zinc-100">
                    [{acc.type.toUpperCase()}] {acc.name} {acc.username ? `(@${acc.username})` : ""} {!acc.isConnected ? "(Offline)" : ""}
                  </option>
                ))}
              </select>
            </div>

            {isSuperadmin && usersList.length > 0 && selectedAccountId === "all" && (
              <div className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1">
                <Users className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                <select
                  aria-label="Filter Owner"
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="bg-transparent text-xs text-zinc-300 focus:outline-none cursor-pointer"
                >
                  <option value="all" className="bg-zinc-900 text-zinc-200">
                    Semua Owner ({usersList.length})
                  </option>
                  {usersList.map((u: any) => (
                    <option key={u.id} value={String(u.id)} className="bg-zinc-900 text-zinc-200">
                      {u.full_name || u.email} ({u.accounts_count})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <Button
              size="xs"
              variant="outline"
              onClick={() => loadAnalytics(true)}
              loading={loadingStats}
              icon={<RefreshCw className="h-3 w-3" />}
            >
              Refresh
            </Button>

            <Button
              size="xs"
              variant="primary"
              onClick={handleExportExcel}
              loading={exporting}
              disabled={loadingStats}
              icon={<Download className="h-3 w-3" />}
            >
              Export Excel (.xlsx)
            </Button>
          </div>
        </div>

        {/* Platform Filter Pills (visible in All Accounts mode or quick switch back) */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-zinc-800/60">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-[10px] font-medium text-zinc-500 mr-1 flex items-center gap-1">
              <Filter className="h-3 w-3" /> Platform:
            </span>
            {PLATFORM_PILLS.map((p) => {
              const active = selectedPlatform === p.id && selectedAccountId === "all";
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlatform(p.id);
                    if (selectedAccountId !== "all") handleSelectAccount("all");
                  }}
                  className={cn(
                    "px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors",
                    active
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-zinc-950/50 border-zinc-800/70 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {analytics?.fetched_at && (
            <span className="text-[10px] text-zinc-500 font-mono">
              Updated: {analytics.fetched_at.slice(0, 19).replace("T", " ")} UTC
            </span>
          )}
        </div>
      </div>

      {/* Warnings Banner (if any platform endpoint returned partial warning) */}
      {analytics?.warnings && analytics.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 flex items-center gap-2 text-[11px] text-amber-300 shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{analytics.warnings[0]}</span>
        </div>
      )}

      {/* 8-Card Compact KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 shrink-0">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className={cn(
              "rounded-xl border bg-[#111113] px-2.5 py-2 flex flex-col justify-between transition-colors hover:border-zinc-700",
              card.border
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-medium text-zinc-400 truncate">{card.label}</span>
              <card.icon className={cn("h-3.5 w-3.5 shrink-0", card.accent)} />
            </div>
            <p className="text-base font-bold text-zinc-100 tabular-nums mt-0.5 leading-tight">
              {loadingStats && !analytics ? "..." : card.value}
            </p>
            <p className="text-[9px] text-zinc-500 truncate mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Middle 12-Col Analytics Charts + Insights Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 shrink-0">
        <div className="lg:col-span-7">
          <DailyTrendChart metrics={analytics?.daily_metrics || []} />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-zinc-800/80 bg-[#111113] p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1 border-b border-zinc-800/70 pb-2 mb-2 flex-wrap">
            <div className="flex items-center gap-1">
              {[
                { id: "top" as const, label: "Top Content", icon: TrendingUp },
                { id: "mix" as const, label: "Inbox & Mix", icon: MessageSquare },
                { id: "audience" as const, label: "Audience", icon: Users },
                ...(selectedAccountId === "all"
                  ? [{ id: "accounts" as const, label: "Per Account", icon: Layers }]
                  : []),
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRightPanelTab(t.id)}
                  className={cn(
                    "flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors",
                    rightPanelTab === t.id
                      ? "bg-zinc-800 text-zinc-100 border border-zinc-700"
                      : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900"
                  )}
                >
                  <t.icon className="h-3 w-3 text-emerald-400" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0">
            {rightPanelTab === "top" && (
              <TopContentBarChart
                contents={filteredContents}
                metricField={sortBy}
                onSelectContent={setSelectedContent}
              />
            )}
            {rightPanelTab === "mix" && analytics && analytics.summary && analytics.inbox && (
              <EngagementMixPanel summary={analytics.summary} inbox={analytics.inbox} />
            )}
            {rightPanelTab === "audience" && analytics && analytics.demographics && (
              <DemographicsPanel demographics={analytics.demographics} />
            )}
            {rightPanelTab === "accounts" && (
              <div className="max-h-[250px] overflow-y-auto space-y-1 pr-0.5">
                {(analytics?.account_comparison || []).length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8">Tidak ada data akun</p>
                ) : (
                  (analytics?.account_comparison || []).map((row) => (
                    <button
                      key={row.account_id}
                      type="button"
                      onClick={() => handleSelectAccount(row.account_id)}
                      className="w-full text-left flex items-center justify-between gap-2 rounded-lg border border-zinc-800/70 bg-zinc-950/50 hover:border-emerald-500/40 px-2.5 py-1.5 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <PlatformBadge platform={row.platform} />
                          <span className="text-xs font-medium text-zinc-100 truncate">{row.name}</span>
                        </div>
                        <p className="text-[10px] text-zinc-500 mt-0.5">
                          Followers {formatCompactNum(row.followers)} | Posts {row.posts_count} | DM {row.messages}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-bold text-emerald-400 tabular-nums">
                          {formatCompactNum(row.views)} views
                        </p>
                        <p className="text-[10px] text-zinc-400 font-mono tabular-nums">
                          {row.likes}L / {row.comments}C / {row.shares}S
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Highest-Performing Content Table */}
      <div className="rounded-xl border border-zinc-800/80 bg-[#111113] flex flex-col min-h-[320px]">
        {/* Table Control Bar */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between p-2.5 border-b border-zinc-800/80">
          <div className="flex items-center gap-2">
            <Video className="h-4 w-4 text-emerald-400 shrink-0" />
            <h2 className="text-xs font-semibold text-zinc-100">
              Peringkat Konten Tertinggi & Metrik Detail
            </h2>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-zinc-800 text-zinc-300">
              {filteredContents.length} konten
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-2 top-1.5" />
              <input
                type="text"
                placeholder="Cari judul, caption, URL..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-md border border-zinc-800 bg-zinc-950 pl-7 pr-2.5 py-1 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600 w-44 sm:w-52"
              />
            </div>

            <select
              aria-label="Filter Tipe Konten"
              value={contentTypeFilter}
              onChange={(e) => setContentTypeFilter(e.target.value)}
              className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 focus:outline-none"
            >
              <option value="all">Semua Tipe</option>
              <option value="video">Video</option>
              <option value="reel">Reels</option>
              <option value="image">Image / Feed</option>
              <option value="text">Text</option>
            </select>

            <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1">
              <ArrowUpDown className="h-3 w-3 text-emerald-400" />
              <select
                aria-label="Urutkan Berdasarkan"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as AnalyticsSortField)}
                className="bg-transparent text-[11px] font-medium text-zinc-200 focus:outline-none cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-zinc-900">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-700"
              title="Ubah urutan Tertinggi / Terendah"
            >
              {sortOrder === "desc" ? <ArrowDown className="h-3 w-3 text-emerald-400" /> : <ArrowUp className="h-3 w-3 text-amber-400" />}
              <span>{sortOrder === "desc" ? "Tertinggi" : "Terendah"}</span>
            </button>
          </div>
        </div>

        {/* Dense Scrollable Table */}
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-zinc-950/95 border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="py-2 px-2.5 font-semibold w-10">#</th>
                <th className="py-2 px-2.5 font-semibold min-w-[260px]">Konten & Akun</th>
                {[
                  { key: "views" as const, label: "Views" },
                  { key: "reach" as const, label: "Reach" },
                  { key: "likes" as const, label: "Likes" },
                  { key: "comments" as const, label: "Comments" },
                  { key: "shares" as const, label: "Shares" },
                  { key: "saves" as const, label: "Saves" },
                  { key: "clicks" as const, label: "Clicks" },
                  { key: "engagement_rate" as const, label: "Eng Rate" },
                  { key: "avg_watch_time_sec" as const, label: "Avg Watch" },
                ].map((col) => (
                  <th
                    key={col.key}
                    onClick={() => toggleHeaderSort(col.key)}
                    className="py-2 px-2 font-semibold text-right cursor-pointer select-none hover:text-zinc-100 whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-0.5 justify-end">
                      <span>{col.label}</span>
                      {sortBy === col.key && (
                        sortOrder === "desc"
                          ? <ArrowDown className="h-2.5 w-2.5 text-emerald-400" />
                          : <ArrowUp className="h-2.5 w-2.5 text-amber-400" />
                      )}
                    </span>
                  </th>
                ))}
                <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap">URL Video & Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-xs">
              {loadingStats && filteredContents.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-zinc-500">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-1.5 text-emerald-400" />
                    Memuat peringkat konten dan statistik dari Repliz...
                  </td>
                </tr>
              ) : filteredContents.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-zinc-500">
                    Tidak ada konten yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredContents.map((item, idx) => (
                  <tr
                    key={`${item.account_id}-${item.content_id}-${idx}`}
                    className="hover:bg-zinc-900/50 transition-colors"
                  >
                    <td className="py-1.5 px-2.5 font-mono text-[11px] text-zinc-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-1.5 px-2.5">
                      <div className="flex items-center gap-2 min-w-0 max-w-[360px]">
                        {item.thumbnail ? (
                          <img
                            src={item.thumbnail}
                            alt=""
                            className="h-10 w-8 rounded object-cover border border-zinc-800 shrink-0 bg-zinc-900"
                          />
                        ) : (
                          <div className="h-10 w-8 rounded border border-zinc-800 bg-zinc-900 flex items-center justify-center shrink-0 text-zinc-600">
                            <Video className="h-3.5 w-3.5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p
                            onClick={() => setSelectedContent(item)}
                            className="text-[11px] font-medium text-zinc-100 truncate cursor-pointer hover:text-emerald-400 transition-colors"
                            title={item.caption}
                          >
                            {item.caption}
                          </p>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-zinc-500 flex-wrap">
                            <PlatformBadge platform={item.platform} />
                            <span className="truncate max-w-[110px] text-zinc-400">{item.account_name}</span>
                            <span className="uppercase text-[9px] bg-zinc-900 px-1 rounded text-zinc-400">
                              {item.media_product_type || item.type}
                            </span>
                            {item.created_at && (
                              <span className="font-mono text-[9px]">{item.created_at.slice(0, 10)}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                      {item.views.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-cyan-300 tabular-nums">
                      {item.reach.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-rose-300 tabular-nums">
                      {item.likes.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-blue-300 tabular-nums">
                      {item.comments.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-violet-300 tabular-nums">
                      {item.shares.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-amber-300 tabular-nums">
                      {item.saves.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-zinc-300 tabular-nums">
                      {item.clicks.toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-zinc-200 tabular-nums">
                      {item.engagement_rate.toFixed(2)}%
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-zinc-400 tabular-nums">
                      {item.avg_watch_time_sec > 0 ? `${item.avg_watch_time_sec.toFixed(1)}s` : "-"}
                    </td>
                    <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {item.url ? (
                          <>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-[10px] text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-300 transition-colors"
                              title={item.url}
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>Video</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopyUrl(item.content_id, item.url)}
                              className="p-1 rounded border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-700"
                              title="Copy URL Video"
                            >
                              {copiedId === item.content_id ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </>
                        ) : (
                          <span className="text-[10px] text-zinc-600">No URL</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedContent(item)}
                          className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                        >
                          Detail
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Content Deep-Dive Insight & Retention Modal */}
      {selectedContent && (
        <Modal
          open={!!selectedContent}
          onClose={() => setSelectedContent(null)}
          title={`Detail Insight Konten - ${selectedContent.account_name}`}
          size="xl"
        >
          <div className="space-y-3 max-h-[75vh] overflow-y-auto pr-1">
            {/* Top summary & URLs */}
            <div className="flex flex-col sm:flex-row gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3">
              {selectedContent.thumbnail ? (
                <img
                  src={selectedContent.thumbnail}
                  alt=""
                  className="h-28 w-20 rounded-lg object-cover border border-zinc-800 shrink-0"
                />
              ) : (
                <div className="h-28 w-20 rounded-lg border border-zinc-800 bg-zinc-900 flex items-center justify-center shrink-0">
                  <Video className="h-6 w-6 text-zinc-600" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <PlatformBadge platform={selectedContent.platform} />
                  <span className="text-[10px] font-mono text-zinc-400">
                    ID: {selectedContent.content_id}
                  </span>
                  {selectedContent.created_at && (
                    <span className="text-[10px] font-mono text-zinc-500">
                      {selectedContent.created_at.slice(0, 19).replace("T", " ")} UTC
                    </span>
                  )}
                </div>
                <p className="text-xs font-medium text-zinc-100 leading-relaxed whitespace-pre-line line-clamp-3">
                  {selectedContent.description || selectedContent.caption}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selectedContent.url && (
                    <a
                      href={selectedContent.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>Buka URL Post / Video</span>
                    </a>
                  )}
                  {selectedContent.media_url && (
                    <a
                      href={selectedContent.media_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200 hover:border-zinc-600"
                    >
                      <Video className="h-3 w-3" />
                      <span>Direct Media URL</span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Complete Metrics Grid */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {[
                { label: "Views", val: selectedContent.views.toLocaleString(), cls: "text-emerald-400" },
                { label: "Reach", val: selectedContent.reach.toLocaleString(), cls: "text-cyan-400" },
                { label: "Likes", val: selectedContent.likes.toLocaleString(), cls: "text-rose-400" },
                { label: "Comments", val: selectedContent.comments.toLocaleString(), cls: "text-blue-400" },
                { label: "Shares", val: selectedContent.shares.toLocaleString(), cls: "text-violet-400" },
                { label: "Saves", val: selectedContent.saves.toLocaleString(), cls: "text-amber-400" },
                { label: "Clicks", val: selectedContent.clicks.toLocaleString(), cls: "text-zinc-200", icon: MousePointerClick },
                { label: "New Followers", val: `+${selectedContent.new_followers}`, cls: "text-emerald-300", icon: UserPlus },
                { label: "Eng. Rate", val: `${selectedContent.engagement_rate.toFixed(2)}%`, cls: "text-zinc-100" },
                { label: "Avg Watch", val: `${selectedContent.avg_watch_time_sec.toFixed(1)}s`, cls: "text-cyan-300" },
                { label: "Full Watch", val: `${selectedContent.full_watch_rate.toFixed(1)}%`, cls: "text-emerald-300" },
                { label: "Skip Rate", val: `${selectedContent.skip_rate.toFixed(1)}%`, cls: "text-amber-300" },
              ].map((m) => (
                <div key={m.label} className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5">
                  <span className="text-[10px] text-zinc-500">{m.label}</span>
                  <p className={cn("text-sm font-bold font-mono tabular-nums mt-0.5", m.cls)}>{m.val}</p>
                </div>
              ))}
            </div>

            {/* Retention Curve */}
            <RetentionCurveChart retention={selectedContent.retention} />

            {/* Traffic Sources & Reactions */}
            {(selectedContent.traffic_sources.length > 0 || Object.keys(selectedContent.reactions).length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {selectedContent.traffic_sources.length > 0 && (
                  <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5 space-y-1.5">
                    <p className="text-[11px] font-semibold text-zinc-200">Traffic / Impression Sources</p>
                    {selectedContent.traffic_sources.map((ts) => (
                      <div key={ts.source} className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">{ts.source}</span>
                        <span className="font-mono text-emerald-400">
                          {ts.is_pct ? `${ts.value.toFixed(1)}%` : ts.value.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {Object.keys(selectedContent.reactions).length > 0 && (
                  <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-2.5 space-y-1.5">
                    <p className="text-[11px] font-semibold text-zinc-200">Reaction Breakdown</p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {Object.entries(selectedContent.reactions).map(([rtype, countVal]) => (
                        <div key={rtype} className="rounded bg-zinc-900/70 px-2 py-1 text-[10px] flex justify-between">
                          <span className="capitalize text-zinc-400">{rtype}</span>
                          <span className="font-mono font-semibold text-zinc-200">{countVal}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end pt-1 border-t border-zinc-800/80">
              <Button size="xs" variant="outline" onClick={() => setSelectedContent(null)}>
                Tutup
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
