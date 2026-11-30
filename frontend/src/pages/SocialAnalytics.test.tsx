import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SocialAnalytics } from "./SocialAnalytics";
import * as analyticsApi from "@/lib/socialAnalyticsApi";

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
};

vi.mock("@/components/ui/Toast", () => ({
  useToast: () => mockToast,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: 1, email: "admin@test.com", role: "superadmin", is_superadmin: true },
  }),
}));

const mockAccounts = [
  {
    id: "acc_tt_1",
    name: "Magnum",
    username: "mgnm_fltr",
    type: "tiktok",
    picture: "",
    isConnected: true,
  },
  {
    id: "acc_fb_1",
    name: "Lil Secrets",
    username: "lilsecrets",
    type: "facebook",
    picture: "",
    isConnected: true,
  },
];

const mockAnalyticsPayload: analyticsApi.AnalyticsResponse = {
  mode: "overview",
  account: null,
  profile: {
    followers: 58154,
    following: 1,
    posts_count: 290,
    lifetime_views: 100000,
    lifetime_likes: 1776662,
    fan_count: 0,
  },
  summary: {
    views: 42500,
    video_views: 42500,
    reach: 38000,
    likes: 1250,
    comments: 84,
    shares: 45,
    saves: 92,
    clicks: 33,
    profile_views: 110,
    new_follows: 120,
    unfollows: 5,
    engagement_total: 1471,
    engagement_rate: 3.46,
    watch_time_min: 340,
    avg_watch_sec: 21.5,
    reposts: 0,
    quotes: 0,
    dislikes: 0,
  },
  content_totals: {
    views: 42500,
    video_views: 42500,
    reach: 38000,
    likes: 1250,
    comments: 84,
    shares: 45,
    saves: 92,
    clicks: 33,
    profile_views: 110,
    new_follows: 120,
    unfollows: 5,
    engagement_total: 1471,
    engagement_rate: 3.46,
    watch_time_min: 340,
    avg_watch_sec: 21.5,
    reposts: 0,
    quotes: 0,
    dislikes: 0,
  },
  inbox: {
    messages: {
      total: 19,
      unread: 3,
      unreplied: 2,
      recent: [{ chat_id: "c1", account_id: "acc_tt_1", sender_name: "Andi", unread_count: 1, text: "Info harga?", sent_at: "2026-11-29T10:00:00Z", sender_picture: "" }],
    },
    comments: { total: 72, pending: 6, resolved: 66, ignored: 0 },
    schedules: { total: 12, pending: 2, success: 10, error: 0 },
  },
  daily_metrics: [
    {
      date: "2026-11-28",
      views: 12000,
      video_views: 12000,
      reach: 10000,
      likes: 400,
      comments: 20,
      shares: 10,
      new_follows: 35,
      unfollows: 2,
      profile_views: 30,
      watch_time_min: 100,
    },
    {
      date: "2026-11-29",
      views: 30500,
      video_views: 30500,
      reach: 28000,
      likes: 850,
      comments: 64,
      shares: 35,
      new_follows: 85,
      unfollows: 3,
      profile_views: 80,
      watch_time_min: 240,
    },
  ],
  demographics: {
    ages: [{ label: "18-24", pct: 41 }],
    genders: [{ label: "Female", pct: 58 }],
    countries: [{ label: "ID", pct: 86 }],
    cities: [{ label: "Jakarta", pct: 22 }],
    activity_hours: [{ hour: "12:00", count: 15000 }],
  },
  extra: {},
  contents: [
    {
      content_id: "vid_low",
      account_id: "acc_fb_1",
      account_name: "Lil Secrets",
      account_username: "lilsecrets",
      platform: "facebook",
      title: "Konten Biasa",
      description: "Video views sedang",
      caption: "Konten Biasa",
      type: "video",
      media_product_type: "reel",
      url: "https://facebook.com/reel/1",
      media_url: "",
      thumbnail: "",
      created_at: "2026-11-20T10:00:00Z",
      views: 900,
      reach: 800,
      likes: 300,
      comments: 5,
      shares: 2,
      saves: 4,
      clicks: 1,
      new_followers: 2,
      watch_time_sec: 1200,
      avg_watch_time_sec: 12.0,
      full_watch_rate: 15.0,
      skip_rate: 0,
      engagement_total: 311,
      engagement_rate: 34.56,
      profile_visits: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
      dislikes: 0,
      retention: [],
      traffic_sources: [],
      reactions: {},
      video_length_sec: 30,
      video_plays: 900,
      video_replays: 10,
      complete_views: 100,
    },
    {
      content_id: "vid_top",
      account_id: "acc_tt_1",
      account_name: "Magnum",
      account_username: "mgnm_fltr",
      platform: "tiktok",
      title: "Konten Viral Tertinggi",
      description: "Video views tertinggi",
      caption: "Konten Viral Tertinggi",
      type: "video",
      media_product_type: "video",
      url: "https://www.tiktok.com/@mgnm/video/999",
      media_url: "https://cdn/999.mp4",
      thumbnail: "",
      created_at: "2026-11-29T10:00:00Z",
      views: 34150,
      reach: 30000,
      likes: 120,
      comments: 40,
      shares: 25,
      saves: 80,
      clicks: 15,
      new_followers: 60,
      watch_time_sec: 10000,
      avg_watch_time_sec: 24.5,
      full_watch_rate: 22.0,
      skip_rate: 0,
      engagement_total: 265,
      engagement_rate: 0.78,
      profile_visits: 0,
      replies: 0,
      reposts: 0,
      quotes: 0,
      dislikes: 0,
      retention: [{ second: 0, percentage: 100 }, { second: 10, percentage: 55 }],
      traffic_sources: [{ source: "For You", value: 91, is_pct: true }],
      reactions: {},
      video_length_sec: 45,
      video_plays: 34150,
      video_replays: 0,
      complete_views: 0,
    },
  ],
  account_comparison: [
    {
      account_id: "acc_tt_1",
      name: "Magnum",
      username: "mgnm_fltr",
      platform: "tiktok",
      picture: "",
      isConnected: true,
      followers: 58154,
      posts_count: 290,
      views: 34150,
      reach: 30000,
      likes: 120,
      comments: 40,
      shares: 25,
      saves: 80,
      messages: 19,
      unread_messages: 3,
      engagement_total: 265,
      engagement_rate: 0.78,
    },
  ],
  warnings: [],
  fetched_at: "2026-11-30T12:00:00Z",
};

describe("SocialAnalytics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(analyticsApi, "fetchSocialAccountsList").mockResolvedValue(mockAccounts);
    vi.spyOn(analyticsApi, "fetchSocialAnalytics").mockResolvedValue(mockAnalyticsPayload);
    vi.spyOn(analyticsApi, "downloadAnalyticsExcel").mockResolvedValue(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [],
      })
    );
  });

  it("renders all KPI metrics, selects accounts, sorts highest content, and exports Excel", async () => {
    render(
      <MemoryRouter>
        <SocialAnalytics />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Social Account Statistics & Analytics")).toBeInTheDocument();
      expect(screen.getByText("Followers / Subs")).toBeInTheDocument();
      expect(screen.getByText("Total Views")).toBeInTheDocument();
      expect(screen.getByText("Likes / Reactions")).toBeInTheDocument();
      expect(screen.getByText("Comments & Replies")).toBeInTheDocument();
      expect(screen.getByText("Shares / Reposts")).toBeInTheDocument();
      expect(screen.getByText("Saves / Bookmarks")).toBeInTheDocument();
      expect(screen.getByText("Messages / Chats")).toBeInTheDocument();
    });

    // Highest views content appears before lower views content in table rows
    const rows = screen.getAllByRole("row");
    expect(rows[1].textContent).toContain("Konten Viral Tertinggi");
    expect(rows[2].textContent).toContain("Konten Biasa");

    // Re-sort by Likes Tertinggi -> Konten Biasa (300 likes) moves above Konten Viral Tertinggi (120 likes)
    const sortSelect = screen.getByLabelText("Urutkan Berdasarkan");
    fireEvent.change(sortSelect, { target: { value: "likes" } });
    await waitFor(() => {
      const updatedRows = screen.getAllByRole("row");
      expect(updatedRows[1].textContent).toContain("Konten Biasa");
    });

    // Select single account from dropdown
    const accountSelect = screen.getByLabelText("Pilih Account");
    fireEvent.change(accountSelect, { target: { value: "acc_tt_1" } });
    await waitFor(() => {
      expect(analyticsApi.fetchSocialAnalytics).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "acc_tt_1" })
      );
    });

    // Trigger Export Excel
    const exportBtn = screen.getByRole("button", { name: /Export Excel/i });
    fireEvent.click(exportBtn);
    await waitFor(() => {
      expect(analyticsApi.downloadAnalyticsExcel).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "acc_tt_1", sortBy: "likes" })
      );
    });
  });
});
