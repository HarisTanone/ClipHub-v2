import { API_BASE, getToken } from "@/lib/api";

export type AnalyticsSortField =
  | "views"
  | "reach"
  | "likes"
  | "comments"
  | "shares"
  | "saves"
  | "engagement_total"
  | "engagement_rate"
  | "avg_watch_time_sec"
  | "watch_time_sec"
  | "new_followers"
  | "clicks"
  | "created_at";

export interface AnalyticsAccountInfo {
  id: string;
  name: string;
  username: string;
  type: string;
  picture: string;
  isConnected: boolean;
  tags?: string[];
  owner?: {
    user_id?: number;
    email?: string;
    full_name?: string;
  } | null;
}

export interface AccountProfileStats {
  followers: number;
  following: number;
  posts_count: number;
  lifetime_views: number;
  lifetime_likes: number;
  fan_count: number;
}

export interface PeriodSummaryStats {
  views: number;
  video_views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  profile_views: number;
  new_follows: number;
  unfollows: number;
  engagement_total: number;
  engagement_rate: number;
  watch_time_min: number;
  avg_watch_sec: number;
  reposts: number;
  quotes: number;
  dislikes: number;
}

export interface RecentChatMessage {
  chat_id: string;
  account_id: string;
  sender_name: string;
  sender_picture: string;
  unread_count: number;
  text: string;
  sent_at: string;
}

export interface InboxStatusSummary {
  messages: {
    total: number;
    unread: number;
    unreplied: number;
    recent: RecentChatMessage[];
  };
  comments: {
    total: number;
    pending: number;
    resolved: number;
    ignored: number;
  };
  schedules: {
    total: number;
    pending: number;
    success: number;
    error: number;
  };
}

export interface DailyMetricPoint {
  date: string;
  views: number;
  video_views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  new_follows: number;
  unfollows: number;
  profile_views: number;
  watch_time_min: number;
}

export interface DemographicShareItem {
  label: string;
  pct: number;
}

export interface ActivityHourItem {
  hour: string;
  count: number;
}

export interface DemographicsData {
  ages: DemographicShareItem[];
  genders: DemographicShareItem[];
  countries: DemographicShareItem[];
  cities: DemographicShareItem[];
  activity_hours: ActivityHourItem[];
}

export interface RetentionPoint {
  second: number;
  percentage: number;
}

export interface TrafficSourceItem {
  source: string;
  value: number;
  is_pct: boolean;
}

export interface ContentMetricItem {
  content_id: string;
  account_id: string;
  account_name: string;
  account_username: string;
  platform: string;
  title: string;
  description: string;
  caption: string;
  type: string;
  media_product_type: string;
  url: string;
  media_url: string;
  thumbnail: string;
  created_at: string;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  new_followers: number;
  watch_time_sec: number;
  avg_watch_time_sec: number;
  full_watch_rate: number;
  skip_rate: number;
  engagement_total: number;
  engagement_rate: number;
  profile_visits: number;
  replies: number;
  reposts: number;
  quotes: number;
  dislikes: number;
  retention: RetentionPoint[];
  traffic_sources: TrafficSourceItem[];
  reactions: Record<string, number>;
  video_length_sec: number;
  video_plays: number;
  video_replays: number;
  complete_views: number;
}

export interface AccountComparisonRow {
  account_id: string;
  name: string;
  username: string;
  platform: string;
  picture: string;
  isConnected: boolean;
  followers: number;
  posts_count: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  messages: number;
  unread_messages: number;
  engagement_total: number;
  engagement_rate: number;
}

export interface AnalyticsResponse {
  mode: "overview" | "account";
  account: AnalyticsAccountInfo | null;
  profile: AccountProfileStats;
  summary: PeriodSummaryStats;
  content_totals: PeriodSummaryStats;
  inbox: InboxStatusSummary;
  daily_metrics: DailyMetricPoint[];
  demographics: DemographicsData;
  extra: {
    top_links?: Array<{ url: string; clicks: number }>;
    top_pins?: Array<Record<string, any>>;
    audience_functions?: DemographicShareItem[];
    audience_seniorities?: DemographicShareItem[];
  };
  contents: ContentMetricItem[];
  account_comparison: AccountComparisonRow[];
  warnings: string[];
  fetched_at: string;
}

export async function fetchSocialAccountsList(params: {
  types?: string;
  userId?: number | null;
} = {}): Promise<AnalyticsAccountInfo[]> {
  const token = getToken();
  const q = new URLSearchParams({ page: "1", limit: "200" });
  if (params.types && params.types !== "all") q.set("types", params.types);
  if (params.userId) q.set("user_id", String(params.userId));

  const res = await fetch(`${API_BASE}/api/social/accounts?${q.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Gagal memuat daftar akun sosial");
  }
  const data = await res.json();
  return (data.docs || []).map((d: any) => ({
    id: d._id || d.id || "",
    name: d.name || "Unnamed Account",
    username: d.username || "",
    type: (d.type || "unknown").toLowerCase(),
    picture: d.picture || "",
    isConnected: Boolean(d.isConnected),
    tags: d.tags || [],
    owner: d.owner || null,
  }));
}

export async function fetchSocialAnalytics(params: {
  accountId: string;
  platform?: string;
  userId?: number | null;
  limit?: number;
  sortBy?: AnalyticsSortField;
  sortOrder?: "desc" | "asc";
  refresh?: boolean;
}): Promise<AnalyticsResponse> {
  const token = getToken();
  const q = new URLSearchParams();
  if (params.sortBy) q.set("sort_by", params.sortBy);
  if (params.sortOrder) q.set("sort_order", params.sortOrder);
  if (params.refresh) q.set("refresh", "true");

  let url = "";
  if (!params.accountId || params.accountId === "all") {
    if (params.platform && params.platform !== "all") q.set("platform", params.platform);
    if (params.userId) q.set("user_id", String(params.userId));
    if (params.limit) q.set("limit_per_account", String(params.limit));
    url = `${API_BASE}/api/social/analytics/overview?${q.toString()}`;
  } else {
    if (params.limit) q.set("limit", String(params.limit));
    url = `${API_BASE}/api/social/analytics/account/${encodeURIComponent(params.accountId)}?${q.toString()}`;
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Gagal memuat statistik akun");
  }
  return res.json();
}

export async function downloadAnalyticsExcel(params: {
  accountId: string;
  platform?: string;
  userId?: number | null;
  sortBy: AnalyticsSortField;
  sortOrder: "desc" | "asc";
  search?: string;
  contentType?: string;
}): Promise<void> {
  const token = getToken();
  const q = new URLSearchParams({
    account_id: params.accountId || "all",
    sort_by: params.sortBy,
    sort_order: params.sortOrder,
  });
  if (params.platform && params.platform !== "all") q.set("platform", params.platform);
  if (params.userId) q.set("user_id", String(params.userId));
  if (params.search?.trim()) q.set("search", params.search.trim());
  if (params.contentType && params.contentType !== "all") q.set("content_type", params.contentType);

  const res = await fetch(`${API_BASE}/api/social/analytics/export?${q.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Gagal export Excel");
  }

  const blob = await res.blob();
  const disp = res.headers.get("Content-Disposition") || "";
  const match = disp.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || `autocliper_analytics_${Date.now()}.xlsx`;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
