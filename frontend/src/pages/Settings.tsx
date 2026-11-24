import { useState, useEffect, useMemo, type ReactNode } from "react";
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import {
  Save, Server, Cpu, Sparkles, Film, UserPlus, Trash2, AlertTriangle, Shield,
  Zap, Play, Terminal, RefreshCw, CheckCircle2, XCircle, BrainCircuit, Bot,
  Send, Key, Eye, EyeOff, Radio, Bell, Video, Copy, Check, MessageSquare, Palette,
  SlidersHorizontal, UserCheck, Layers, Lock, Activity, Globe, Info, HelpCircle, HardDrive, CheckSquare,
  Upload, FileText, ExternalLink, ShieldCheck, Clock, Camera, Image as ImageIcon, Share2,
  Download, X, ListVideo, Youtube, Search, Tv, ListChecks, RotateCcw
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { RangeSlider } from "@/components/ui/RangeSlider";
import { useToast } from "@/components/ui/Toast";
import { confirmDialog } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/hooks/useAuth";
import {
  system, storage, systemConfig, minioApi, autopilotApi, hermesVideoGenApi, presetsApi, socialApi,
  type AutopilotSettings, type AutopilotQuotaInfo, type AutopilotChannelInspectResult,
  type AutopilotPlaylistItem, type AutopilotVideoItem, type AutopilotPlaylistVideosResult,
  type HermesVideoGenSettings, type HermesVideoGenQuota, type HermesVideoGenRun,
  type SystemConfigItem, API_BASE, getToken
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { SectionDescription } from "@/components/reframe/SectionDescription";
import { ImagePreviewPanel } from "@/components/reframe/ImagePreviewPanel";
import { REFRAME_SLIDER_META, REFRAME_SECTION_DESCRIPTIONS } from "@/components/reframe/ReframeSliderMeta";
import { AutopilotPresetPreview } from "@/components/autopilot/AutopilotPresetPreview";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { RbacManager } from "@/components/settings/RbacManager";
import {
  StyleEditorModal,
  DEFAULT_HOOK_STYLE,
  DEFAULT_SUBTITLE_STYLE,
  DEFAULT_TEXT_EMPHASIS_STYLE,
  DEFAULT_WATERMARK_STYLE,
  DEFAULT_CTA_STYLE,
  normaliseTextEmphasisStyle,
  normaliseCtaStyle,
  type HookStyle,
  type SubtitleStyle,
  type TextEmphasisStyle,
  type WatermarkStyle,
  type CtaStyle,
} from "@/components/StyleEditorModal";

// ─── API helpers ─────────────────────────────────────────────────────────────

async function fetchSettings(): Promise<any> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  return (await res.json()).data;
}

async function saveSettings(payload: any): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  return res.ok;
}

async function fetchUsers(): Promise<any[]> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/auth/users`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return [];
  const data = await res.json();
  return data.data || data.users || [];
}

async function createUserApi(payload: any): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/auth/users`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  return res.ok;
}

async function deleteUserApi(id: number): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/auth/users/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  return res.ok;
}

const PREMIUM_FEATURES = [
  { code: "dual_subtitle", name: "Dual Font Style" },
  { code: "auto_grid", name: "Auto Grid" },
  { code: "threejs_effects", name: "Three.js Effects" },
  { code: "ai_layer", name: "AI Layer" },
];

async function getUserFeatures(userId: number): Promise<string[]> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/features/user/${userId}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.data || []).map((f: any) => f.code);
}

async function grantFeatureApi(userId: number, featureCode: string): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/features/grant`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ user_id: userId, feature_code: featureCode }) });
  return res.ok;
}

async function revokeFeatureApi(userId: number, featureCode: string): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/features/revoke`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ user_id: userId, feature_code: featureCode }) });
  return res.ok;
}

// ─── Telegram Settings API ───────────────────────────────────────────────────

interface TelegramSettings {
  is_enabled: boolean;
  bot_token: string;
  bot_username: string;
  chat_id: string;
  group_id: string;
  channel_id: string;
  topic_id: string;
  allowed_users: string;
  notify_on_job_start: boolean;
  notify_on_job_complete: boolean;
  notify_on_job_failed: boolean;
  send_video_files: boolean;
  include_caption: boolean;
  include_hashtags: boolean;
  include_virality_score: boolean;
  notify_target: string;
  auto_post_social: boolean;
  auto_post_platforms: string;
  auto_post_schedule_mode: string;
  auto_post_interval_hours: number;
  auto_post_peak_hours: string;
}

const TELEGRAM_SETTINGS_DEFAULTS: TelegramSettings = {
  is_enabled: false,
  bot_token: "",
  bot_username: "",
  chat_id: "",
  group_id: "",
  channel_id: "",
  topic_id: "",
  allowed_users: "",
  notify_on_job_start: true,
  notify_on_job_complete: true,
  notify_on_job_failed: true,
  send_video_files: true,
  include_caption: true,
  include_hashtags: true,
  include_virality_score: true,
  notify_target: "all",
  auto_post_social: false,
  auto_post_platforms: "tiktok,instagram,youtube",
  auto_post_schedule_mode: "ai",
  auto_post_interval_hours: 4,
  auto_post_peak_hours: "11:30, 15:00, 18:30, 20:30",
};

async function fetchTelegramSettings(): Promise<TelegramSettings | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/telegram/settings`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.data || null;
}

async function saveTelegramSettingsApi(payload: TelegramSettings): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/telegram/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

async function testTelegramConnectionApi(bot_token?: string, target_id?: string): Promise<any> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/telegram/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ bot_token, target_id }),
  });
  return res.json();
}

async function testTelegramVideoApi(target_id?: string): Promise<any> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/telegram/test-video`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ target_id }),
  });
  return res.json();
}

async function fetchTelegramSocialAccounts(): Promise<any[]> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/telegram/social-accounts`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = await res.json();
  return data.accounts || [];
}

// ─── Reframe Tuning API ───────────────────────────────────────────────────────

interface ReframeTuning {
  sample_interval_sec: number;
  max_samples: number;
  face_confidence: number;
  min_face_size_ratio: number;
  max_face_size_ratio: number;
  min_separation_ratio: number;
  min_coexist_ratio: number;
  dominance_single_crop: number;
  grid_base_zoom: number;
  grid_max_zoom: number;
  grid_face_margin: number;
  grid_enter_samples: number;
  grid_exit_samples: number;
  min_grid_segment_seconds: number;
  min_face_area_px: number;
  min_area_ratio_to_max: number;
  min_frame_ratio: number;
  ghost_iou_threshold: number;
  ghost_center_dist_ratio: number;
  ghost_center_dist_broad: number;
  min_pair_size_ratio: number;
}

const REFRAME_TUNING_DEFAULTS: ReframeTuning = {
  sample_interval_sec: 0.333, max_samples: 720, face_confidence: 0.55,
  min_face_size_ratio: 0.10, max_face_size_ratio: 0.50,
  min_separation_ratio: 0.05, min_coexist_ratio: 0.40,
    dominance_single_crop: 0.75, grid_base_zoom: 1.08, grid_max_zoom: 2.20,
  grid_face_margin: 0.35, grid_enter_samples: 9, grid_exit_samples: 6,
  min_grid_segment_seconds: 3.0,
  min_face_area_px: 4000, min_area_ratio_to_max: 0.25, min_frame_ratio: 0.15,
  ghost_iou_threshold: 0.25, ghost_center_dist_ratio: 0.08,
  ghost_center_dist_broad: 0.20, min_pair_size_ratio: 0.18,
};

// Integer-valued reframe fields (must not be persisted as floats).
const REFRAME_INT_KEYS: (keyof ReframeTuning)[] = [
  "max_samples", "grid_enter_samples", "grid_exit_samples", "min_face_area_px",
];

// Normalize a raw config object coming from the API into a fully-typed
// ReframeTuning, coercing numeric types and filling any missing keys from
// defaults. This guarantees the local state matches what is persisted so
// save → refresh round-trips are stable and equality checks are reliable.
function normalizeReframeTuning(raw: Partial<ReframeTuning> | null | undefined): ReframeTuning {
  const out = { ...REFRAME_TUNING_DEFAULTS } as ReframeTuning;
  if (!raw) return out;
  (Object.keys(REFRAME_TUNING_DEFAULTS) as (keyof ReframeTuning)[]).forEach((key) => {
    const val = raw[key];
    if (val === undefined || val === null) return;
    const num = typeof val === "number" ? val : parseFloat(String(val));
    if (Number.isNaN(num)) return;
    out[key] = REFRAME_INT_KEYS.includes(key) ? Math.round(num) : num;
  });
  return out;
}

// Deep-ish equality for two reframe configs (numeric comparison with epsilon
// to avoid float noise from DB round-trips).
function reframeTuningEquals(a: ReframeTuning, b: ReframeTuning): boolean {
  return (Object.keys(REFRAME_TUNING_DEFAULTS) as (keyof ReframeTuning)[]).every((key) => {
    return Math.abs((a[key] as number) - (b[key] as number)) < 1e-6;
  });
}

async function fetchReframeTuning(): Promise<ReframeTuning | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/reframe-tuning`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const data = await res.json();
  return data.data || null;
}


async function saveReframeTuning(payload: ReframeTuning): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/reframe-tuning`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  return res.ok;
}

async function resetReframeTuning(): Promise<ReframeTuning | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/reframe-tuning/reset`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const data = await res.json();
  return data.data || null;
}

// ─── Object Overlay (AI visual entities → photo card style) ──────────────────

interface ObjectOverlayConfig {
  enabled: boolean;
  max_per_clip: number;
  box_size_ratio: number;
  corner_radius: number;
  position: string;
  animation: string;
  duration_sec: number;
  margin_ratio: number;
  text_color: string;
  bg_color: string;
  border_color: string;
  font_scale: number;
  opacity: number;
  min_relevance: number;
  show_label: boolean;
}

const OBJECT_OVERLAY_DEFAULTS: ObjectOverlayConfig = {
  enabled: true,
  max_per_clip: 6,
  box_size_ratio: 0.28,
  corner_radius: 18,
  position: "auto",
  animation: "slide_right",
  duration_sec: 2.4,
  margin_ratio: 0.04,
  text_color: "255,255,255",
  bg_color: "20,20,24",
  border_color: "255,255,255",
  font_scale: 0.55,
  opacity: 0.95,
  min_relevance: 0.35,
  show_label: true,
};

function normalizeObjectOverlay(raw: Partial<ObjectOverlayConfig> | null | undefined): ObjectOverlayConfig {
  const out = { ...OBJECT_OVERLAY_DEFAULTS };
  if (!raw) return out;
  out.enabled = Boolean(raw.enabled ?? out.enabled);
  out.show_label = Boolean(raw.show_label ?? out.show_label);
  out.position = String(raw.position || out.position);
  out.animation = String(raw.animation || out.animation);
  out.text_color = String(raw.text_color || out.text_color);
  out.bg_color = String(raw.bg_color || out.bg_color);
  out.border_color = String(raw.border_color || out.border_color);
  for (const key of ["max_per_clip", "box_size_ratio", "corner_radius", "duration_sec", "margin_ratio", "font_scale", "opacity", "min_relevance"] as const) {
    const val = raw[key];
    if (val === undefined || val === null) continue;
    const num = typeof val === "number" ? val : parseFloat(String(val));
    if (Number.isNaN(num)) continue;
    (out as any)[key] = key === "max_per_clip" || key === "corner_radius" ? Math.round(num) : num;
  }
  return out;
}

function objectOverlayEquals(a: ObjectOverlayConfig, b: ObjectOverlayConfig): boolean {
  return (Object.keys(OBJECT_OVERLAY_DEFAULTS) as (keyof ObjectOverlayConfig)[]).every((key) => {
    const av = a[key];
    const bv = b[key];
    if (typeof av === "number" && typeof bv === "number") return Math.abs(av - bv) < 1e-6;
    return av === bv;
  });
}

async function fetchObjectOverlay(): Promise<ObjectOverlayConfig | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/object-overlay`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const data = await res.json();
  return data.data || null;
}

async function saveObjectOverlay(payload: ObjectOverlayConfig): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/object-overlay`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

async function resetObjectOverlay(): Promise<ObjectOverlayConfig | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/object-overlay/reset`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.data || null;
}

export interface HyperFramesConfig {
  enabled: boolean;
  mode: "auto" | "manual";
  default_template: string;
  position: "safe_upper" | "top" | "floating_badge";
  server_url?: string;
  timeout_sec?: number;
}

const HYPERFRAMES_DEFAULTS: HyperFramesConfig = {
  enabled: true,
  mode: "auto",
  default_template: "hook_cyber_hud",
  position: "safe_upper",
};

async function fetchHyperFrames(): Promise<{ data: HyperFramesConfig; catalogue: any } | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/hyperframes`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return res.json();
}

async function saveHyperFrames(payload: Partial<HyperFramesConfig>): Promise<boolean> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/hyperframes`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return res.ok;
}

async function resetHyperFrames(): Promise<HyperFramesConfig | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/hyperframes/reset`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.data || null;
}

interface TestRunStatus {
  status: "idle" | "running" | "deploying" | "passed" | "failed";
  stage: string;
  message: string;
  updated_at?: string;
  video_available: boolean;
  video_version?: number;
  deploy_requested: boolean;
}

async function fetchTestRunStatus(): Promise<{ data: TestRunStatus; log: string } | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/test-run/status`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  return res.json();
}

async function startTestRun(): Promise<TestRunStatus> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/test-run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.detail || "Failed to start tests");
  return body.data;
}

async function fetchTestVideo(): Promise<Blob | null> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/settings/test-run/video`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok ? res.blob() : null;
}

// ─── Main ────────────────────────────────────────────────────────────────────

export type SettingsTabId =
  | "general"
  | "render"
  | "users"
  | "reframe"
  | "object"
  | "hyperframes"
  | "testing"
  | "models"
  | "telegram"
  | "autopilot"
  | "hermes_video_gen"
  | "system_config";

export function getTabFromRoute(sec?: string, subSec?: string, pathname?: string): SettingsTabId {
  // 1. Direct pathname check (foolproof regardless of router nesting)
  if (pathname) {
    const clean = pathname.toLowerCase();
    if (clean.includes("/settings/hermes/videogen") || clean.endsWith("/videogen")) {
      return "hermes_video_gen";
    }
    if (clean.includes("/settings/hermes/autopilot") || clean.endsWith("/autopilot")) {
      return "autopilot";
    }
    if (clean.includes("/settings/render")) return "render";
    if (clean.includes("/settings/reframe")) return "reframe";
    if (clean.includes("/settings/hyperframes")) return "hyperframes";
    if (clean.includes("/settings/object")) return "object";
    if (clean.includes("/settings/telegram")) return "telegram";
    if (clean.includes("/settings/system")) return "system_config";
    if (clean.includes("/settings/models")) return "models";
    if (clean.includes("/settings/users")) return "users";
    if (clean.includes("/settings/testing")) return "testing";
    if (clean.includes("/settings/general")) return "general";
  }

  // 2. SubSection check
  if (subSec === "videogen" || subSec === "hermes_video_gen") return "hermes_video_gen";
  if (subSec === "autopilot") return "autopilot";

  // 3. Section check
  if (sec === "hermes") {
    if (subSec === "videogen") return "hermes_video_gen";
    return "autopilot";
  }
  if (sec === "autopilot") return "autopilot";
  if (sec === "hermes_video_gen" || sec === "videogen") return "hermes_video_gen";
  if (sec === "render") return "render";
  if (sec === "reframe") return "reframe";
  if (sec === "hyperframes") return "hyperframes";
  if (sec === "object") return "object";
  if (sec === "telegram") return "telegram";
  if (sec === "system" || sec === "system_config") return "system_config";
  if (sec === "models") return "models";
  if (sec === "users") return "users";
  if (sec === "testing") return "testing";
  return "general";
}

type AutopilotTargetPreview = { video: AutopilotVideoItem; reason: string; isManual: boolean };

/**
 * Preview, for the "Target Hari Ini" card, of which video Autopilot's next
 * run will pick for the "Channel & Playlist" source mode. This mirrors
 * pick_candidate_from_channel_or_playlist() in autopilot_service.py
 * (manual-target override, upcoming/premiere exclusion, duration filter with
 * fallback-to-unfiltered-pool, then the per-strategy pick) — extracted as a
 * pure function so the mirror can be unit tested directly instead of only
 * being caught when it silently drifts from the backend (as happened when
 * this preview omitted the duration filter and used a shallower video pool
 * than the backend's own "all_playlist" fetch, so it showed a different
 * video than what autopilot actually processed).
 */
export function computeAutopilotTargetPreview(
  videos: AutopilotVideoItem[] | undefined | null,
  settings: Pick<AutopilotSettings, "manual_target_video_id" | "min_duration_sec" | "max_duration_sec" | "video_selection_strategy" | "custom_queue_video_ids"> | null | undefined,
): AutopilotTargetPreview | null {
  if (!videos || videos.length === 0) return null;
  const manualId = settings?.manual_target_video_id;
  if (manualId) {
    const found = videos.find((v) => v.id === manualId);
    if (found) return { video: found, reason: "Pilihan Manual", isManual: true };
  }

  const playable = videos.filter((v) => !v.is_upcoming);
  if (playable.length === 0) return null;

  const minDur = settings?.min_duration_sec ?? 480;
  const maxDur = settings?.max_duration_sec ?? 3600;
  const durationOk = (v: AutopilotVideoItem) => {
    const d = v.duration_sec || 0;
    return d <= 0 || (d >= minDur && d <= maxDur);
  };
  const filtered = playable.filter(durationOk);
  const eligible = filtered.length > 0 ? filtered : playable;

  const strat = settings?.video_selection_strategy || "latest_2";
  if (strat === "latest_1" || strat === "latest") {
    const v1 = eligible[0];
    if (v1 && !v1.is_processed) {
      return { video: v1, reason: "Video Terbaru (#1)", isManual: false };
    }
    return null;
  }
  if (strat === "latest_2") {
    const v1 = eligible[0];
    const v2 = eligible[1];
    if (v2 && !v2.is_processed) {
      return { video: v2, reason: "Buffer #2 (Terbaru Kedua)", isManual: false };
    }
    if (v1 && !v1.is_processed) {
      return { video: v1, reason: "Buffer #1 (Terbaru)", isManual: false };
    }
    return null;
  }
  if (strat === "all_playlist") {
    const unprocessed = eligible.filter((v) => !v.is_processed);
    if (unprocessed.length > 0) {
      const oldest = unprocessed[unprocessed.length - 1];
      return { video: oldest, reason: "Antrean Backlog Tertua", isManual: false };
    }
    return null;
  }
  if (strat === "custom_queue") {
    const queue = settings?.custom_queue_video_ids || [];
    for (const qId of queue) {
      const found = videos.find((v) => v.id === qId);
      if (found && !found.is_processed) {
        return { video: found, reason: "Antrean Kustom (#1)", isManual: false };
      }
    }
    return null;
  }
  return null;
}

export function Settings() {
  const toast = useToast();
  const { user } = useAuth();
  const isSuperadmin = user?.is_superadmin || false;
  const { section, subSection } = useParams<{ section?: string; subSection?: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const tab = getTabFromRoute(section, subSection, location.pathname);

  function setTab(newTab: SettingsTabId) {
    switch (newTab) {
      case "general":
        navigate("/settings/general");
        break;
      case "autopilot":
        navigate("/settings/hermes/autopilot");
        break;
      case "hermes_video_gen":
        navigate("/settings/hermes/videogen");
        break;
      case "render":
        navigate("/settings/render");
        break;
      case "reframe":
        navigate("/settings/reframe");
        break;
      case "hyperframes":
        navigate("/settings/hyperframes");
        break;
      case "object":
        navigate("/settings/object");
        break;
      case "telegram":
        navigate("/settings/telegram");
        break;
      case "system_config":
        navigate("/settings/system");
        break;
      case "models":
        navigate("/settings/models");
        break;
      case "users":
        navigate("/settings/users");
        break;
      case "testing":
        navigate("/settings/testing");
        break;
      default:
        navigate("/settings/general");
    }
  }
  const [health, setHealth] = useState<any>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Hermes Autopilot State
  const [autopilotSettings, setAutopilotSettings] = useState<AutopilotSettings | null>(null);
  const [autopilotQuota, setAutopilotQuota] = useState<AutopilotQuotaInfo | null>(null);
  const [autopilotCanRun, setAutopilotCanRun] = useState<boolean>(true);
  const [autopilotPresets, setAutopilotPresets] = useState<any[]>([]);
  const [autopilotPlatforms, setAutopilotPlatforms] = useState<any>({});
  const [autopilotHistory, setAutopilotHistory] = useState<any[]>([]);
  const [isLoadingAutopilot, setIsLoadingAutopilot] = useState<boolean>(false);
  const [isSavingAutopilot, setIsSavingAutopilot] = useState<boolean>(false);
  const [isRunningAutopilot, setIsRunningAutopilot] = useState<boolean>(false);

  // Autopilot Channel & Playlist Source State
  const [channelInput, setChannelInput] = useState<string>("");
  const [isInspectingChannel, setIsInspectingChannel] = useState<boolean>(false);
  const [channelInspectData, setChannelInspectData] = useState<AutopilotChannelInspectResult | null>(null);
  const [isLoadingPlaylistVideos, setIsLoadingPlaylistVideos] = useState<boolean>(false);
  const [playlistVideosData, setPlaylistVideosData] = useState<AutopilotPlaylistVideosResult | null>(null);
  const [playlistVideosLimit, setPlaylistVideosLimit] = useState<number>(50);
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState<string>("");
  const [videoSearchQuery, setVideoSearchQuery] = useState<string>("");

  // Hermes Video Generator Auto-Post State
  const [hermesVideogenSettings, setHermesVideogenSettings] = useState<HermesVideoGenSettings | null>(null);
  const [hermesVideogenQuota, setHermesVideogenQuota] = useState<HermesVideoGenQuota | null>(null);
  const [hermesVideogenCanRun, setHermesVideogenCanRun] = useState<boolean>(true);
  const [hermesVideogenPresets, setHermesVideogenPresets] = useState<any[]>([]);
  const [hermesVideogenPlatforms, setHermesVideogenPlatforms] = useState<any>({});
  const [hermesVideogenHistory, setHermesVideogenHistory] = useState<HermesVideoGenRun[]>([]);
  const [previewVideoJobId, setPreviewVideoJobId] = useState<string | null>(null);
  const [isLoadingHermesVideogen, setIsLoadingHermesVideogen] = useState<boolean>(false);
  const [isSavingHermesVideogen, setIsSavingHermesVideogen] = useState<boolean>(false);
  const [isRunningHermesVideogen, setIsRunningHermesVideogen] = useState<boolean>(false);

  const [showStyleModal, setShowStyleModal] = useState<boolean>(false);
  const [editorHook, setEditorHook] = useState<HookStyle>(DEFAULT_HOOK_STYLE);
  const [editorSub, setEditorSub] = useState<SubtitleStyle>(DEFAULT_SUBTITLE_STYLE);
  const [editorTe, setEditorTe] = useState<TextEmphasisStyle>(DEFAULT_TEXT_EMPHASIS_STYLE);
  const [editorWm, setEditorWm] = useState<WatermarkStyle>(DEFAULT_WATERMARK_STYLE);
  const [editorCta, setEditorCta] = useState<CtaStyle>(DEFAULT_CTA_STYLE);
  const [editorBroll, setEditorBroll] = useState<Record<string, any>>({});
  const [editorAutopost, setEditorAutopost] = useState<Record<string, any>>({});
  const [editorActivePresetId, setEditorActivePresetId] = useState<number | undefined>(undefined);

  const handleOpenStyleEditor = (preset?: any) => {
    const p = preset || (tab === "hermes_video_gen"
      ? hermesVideogenPresets.find(pr => pr.slug === hermesVideogenSettings?.preset_slug || pr.name === hermesVideogenSettings?.preset_slug) || hermesVideogenPresets[0]
      : autopilotPresets.find(pr => pr.slug === autopilotSettings?.preset_slug || pr.name === autopilotSettings?.preset_slug) || autopilotPresets[0]);
    if (p) {
      setEditorHook({ ...DEFAULT_HOOK_STYLE, ...(p.hook_style || {}) });
      setEditorSub({ ...DEFAULT_SUBTITLE_STYLE, ...(p.subtitle_style || {}) });
      setEditorTe(normaliseTextEmphasisStyle(p.text_emphasis_style));
      setEditorWm({ ...DEFAULT_WATERMARK_STYLE, ...(p.watermark_style || {}) });
      setEditorCta(normaliseCtaStyle(p.cta_style));
      setEditorBroll(p.broll_style || {});
      setEditorAutopost(p.autopost_style || {});
      setEditorActivePresetId(typeof p.id === "number" ? p.id : undefined);
    }
    setShowStyleModal(true);
  };

  // Dynamic Database System Config
  const [sysConfigItems, setSysConfigItems] = useState<SystemConfigItem[]>([]);
  const [sysConfigEdits, setSysConfigEdits] = useState<Record<string, any>>({});
  const [sysConfigCategory, setSysConfigCategory] = useState<string>("all");
  const [sysConfigSearch, setSysConfigSearch] = useState<string>("");
  const [sysConfigUnmask, setSysConfigUnmask] = useState<boolean>(false);
  const [isLoadingSysConfig, setIsLoadingSysConfig] = useState<boolean>(false);
  const [isSavingSysConfig, setIsSavingSysConfig] = useState<boolean>(false);
  const [canEditSecrets, setCanEditSecrets] = useState<boolean>(false);
  const [isTestingMinio, setIsTestingMinio] = useState<boolean>(false);
  const [minioTestResult, setMinioTestResult] = useState<{ success: boolean; data?: any; error?: string } | null>(null);

  const [settings, setSettings] = useState({
    default_aspect_ratio: "9:16",
    whisper_model_size: "medium",
    use_remotion: true,
    remotion_ai_layer: true,
    remotion_quality: "medium",
    pipeline_mode: "v1" as "v1" | "v2",
  });

  // Users
  const [users, setUsers] = useState<any[]>([]);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  // Clear storage
  const [isClearing, setIsClearing] = useState(false);

  // Reframe tuning
  const [reframeTuning, setReframeTuning] = useState<ReframeTuning>(REFRAME_TUNING_DEFAULTS);
  // Snapshot of the last PERSISTED value (loaded from server or last successful save).
  // Used by Reset to revert unsaved edits back to what is actually stored.
  const [reframeBaseline, setReframeBaseline] = useState<ReframeTuning>(REFRAME_TUNING_DEFAULTS);
  const [isSavingReframe, setIsSavingReframe] = useState(false);
  const [isResettingReframe, setIsResettingReframe] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9" | "1:1">("9:16");
  // Object overlay style (entities from AI; knobs from DB)
  const [objectOverlay, setObjectOverlay] = useState<ObjectOverlayConfig>(OBJECT_OVERLAY_DEFAULTS);
  const [objectBaseline, setObjectBaseline] = useState<ObjectOverlayConfig>(OBJECT_OVERLAY_DEFAULTS);
  const [isSavingObject, setIsSavingObject] = useState(false);
  const [isResettingObject, setIsResettingObject] = useState(false);

  // HyperFrames Hook & Polish Config
  const [hfConfig, setHfConfig] = useState<HyperFramesConfig>(HYPERFRAMES_DEFAULTS);
  const [hfBaseline, setHfBaseline] = useState<HyperFramesConfig>(HYPERFRAMES_DEFAULTS);
  const [hfCatalogue, setHfCatalogue] = useState<any[]>([]);
  const [hfCataloguePage, setHfCataloguePage] = useState(1);
  const [isSavingHf, setIsSavingHf] = useState(false);
  const [isResettingHf, setIsResettingHf] = useState(false);

  const [testStatus, setTestStatus] = useState<TestRunStatus | null>(null);
  const [testLog, setTestLog] = useState("");
  const [isStartingTest, setIsStartingTest] = useState(false);
  const [testVideoUrl, setTestVideoUrl] = useState<string | null>(null);
  const [testRefreshKey, setTestRefreshKey] = useState(0);

  // Model settings (superadmin)
  const [modelSettings, setModelSettings] = useState<Array<{key: string; value: string; description: string; updated_at: string | null}>>([]);
  const [modelEdits, setModelEdits] = useState<Record<string, string>>({});
  const [isSavingModels, setIsSavingModels] = useState(false);
  const [modelTestResult, setModelTestResult] = useState<any>(null);
  const [isTestingModel, setIsTestingModel] = useState(false);
  const [availableModels, setAvailableModels] = useState<Array<{id: string; owned_by: string}>>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [testAllResults, setTestAllResults] = useState<any>(null);
  const [isTestingAll, setIsTestingAll] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [modelFilterType, setModelFilterType] = useState<"all" | "combos">("all");
  const [testingModelId, setTestingModelId] = useState<string | null>(null);

  // Telegram settings (superadmin)
  const [telegramSettings, setTelegramSettings] = useState<TelegramSettings>(TELEGRAM_SETTINGS_DEFAULTS);
  const [showBotToken, setShowBotToken] = useState(false);
  const [isSavingTelegram, setIsSavingTelegram] = useState(false);
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [isTestingTelegramVideo, setIsTestingTelegramVideo] = useState(false);
  const [telegramTestResult, setTelegramTestResult] = useState<any>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [telegramSocialAccounts, setTelegramSocialAccounts] = useState<any[]>([]);

  useEffect(() => {
    system.health().then(setHealth).catch(() => null);
    fetchSettings().then((d) => { if (d) setSettings((p) => ({ ...p, ...d })); });
    fetchUsers().then(setUsers);
    fetchReframeTuning().then((d) => {
      if (d) {
        const normalized = normalizeReframeTuning(d);
        setReframeTuning(normalized);
        setReframeBaseline(normalized);
      }
    });
    fetchObjectOverlay().then((d) => {
      if (d) {
        const normalized = normalizeObjectOverlay(d);
        setObjectOverlay(normalized);
        setObjectBaseline(normalized);
      }
    });
    fetchHyperFrames().then((res) => {
      if (res?.data) {
        setHfConfig(res.data);
        setHfBaseline(res.data);
      }
      if (res?.catalogue?.hook) {
        setHfCatalogue(res.catalogue.hook);
      }
    });
  }, []);

  useEffect(() => {
    if (!isSuperadmin || tab !== "testing") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let currentVideoVersion: number | undefined;

    const refresh = async () => {
      const result = await fetchTestRunStatus();
      if (cancelled || !result) return;
      setTestStatus(result.data);
      setTestLog(result.log || "");

      if (result.data.video_available && result.data.video_version !== currentVideoVersion) {
        currentVideoVersion = result.data.video_version;
        const blob = await fetchTestVideo();
        if (!cancelled && blob) {
          const nextUrl = URL.createObjectURL(blob);
          setTestVideoUrl((previous) => {
            if (previous) URL.revokeObjectURL(previous);
            return nextUrl;
          });
        }
      }
      if (!cancelled && ["running", "deploying"].includes(result.data.status)) {
        timer = setTimeout(refresh, 2000);
      }
    };

    refresh();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [isSuperadmin, tab, testRefreshKey]);

  useEffect(() => () => {
    if (testVideoUrl) URL.revokeObjectURL(testVideoUrl);
  }, [testVideoUrl]);

  // Whether there are unsaved changes relative to the last persisted snapshot.
  const reframeDirty = !reframeTuningEquals(reframeTuning, reframeBaseline);
  const objectDirty = !objectOverlayEquals(objectOverlay, objectBaseline);


  function handleChange(key: string, value: any) { setSettings((p) => ({ ...p, [key]: value })); }

  async function handleSave() {
    setIsSaving(true);
    const ok = await saveSettings(settings);
    toast[ok ? "success" : "error"](ok ? "Settings saved" : "Failed to save");
    setIsSaving(false);
  }

  async function handleCreateUser() {
    if (!newEmail || !newPassword) { toast.error("Email and password required"); return; }
    const ok = await createUserApi({ email: newEmail, password: newPassword, full_name: newName });
    if (ok) { toast.success("User created"); setShowCreateUser(false); setNewEmail(""); setNewName(""); setNewPassword(""); fetchUsers().then(setUsers); }
    else toast.error("Failed to create user");
  }

  async function handleDeleteUser(id: number, email: string) {
    if (!(await confirmDialog({ title: "Deactivate user?", message: `${email} will be deactivated and lose access to the dashboard.`, confirmText: "Deactivate", danger: true }))) return;
    const ok = await deleteUserApi(id);
    if (ok) { toast.success("User deactivated"); fetchUsers().then(setUsers); }
    else toast.error("Failed");
  }

  async function handleClearStorage() {
    if (!(await confirmDialog({
      title: "Bersihkan Semua Data Pemrosesan?",
      message: "Tindakan ini HANYA menghapus riwayat job pemrosesan (clipping, video generator, image studio), file video/audio render, footage unduhan, thumbnail, dan objek di MinIO bucket.\n\nAkun pengguna (User/Admin/Login), Presets, Render Styles, Katalog Tipografi/Font, dan Pengaturan Sistem/API Key 100% AMAN dan TETAP DIPERTAHANKAN.\n\nTindakan ini tidak dapat dibatalkan.",
      confirmText: "Ya, Bersihkan Data Pemrosesan",
      danger: true,
    }))) return;
    setIsClearing(true);
    try {
      const res = await storage.clearProcessingData();
      toast.success(res.message || "Penyimpanan dan data pemrosesan berhasil dibersihkan");
    } catch (e: any) {
      toast.error(e.message || "Gagal membersihkan penyimpanan");
    } finally {
      setIsClearing(false);
    }
  }

  function handleReframeChange(key: keyof ReframeTuning, value: number) {
    setReframeTuning((p) => ({ ...p, [key]: value }));
  }

  async function handleSaveReframe() {
    setIsSavingReframe(true);
    // Normalize before persisting so what we save == what we snapshot as baseline.
    const payload = normalizeReframeTuning(reframeTuning);
    const ok = await saveReframeTuning(payload);
    if (ok) {
      // Persisted successfully: this normalized payload is now the new baseline.
      setReframeTuning(payload);
      setReframeBaseline(payload);
      toast.success("Reframe tuning saved");
    } else {
      toast.error("Failed to save");
    }
    setIsSavingReframe(false);
  }

  // "Reset" reverts any unsaved edits back to the last persisted snapshot
  // (i.e. the state as it was before the current round of editing / before save).
  function handleResetReframe() {
    if (!reframeDirty) return;
    setReframeTuning(reframeBaseline);
    toast.success("Reverted unsaved changes");
  }

  // "Restore defaults" pulls the factory defaults from the backend and applies
  // them locally (still requires an explicit Save to persist).
  async function handleRestoreReframeDefaults() {
    if (!(await confirmDialog({ title: "Restore reframe tuning?", message: "All reframe tuning will be reset to factory defaults. This will be applied after you Save.", confirmText: "Restore" }))) return;
    setIsResettingReframe(true);
    const data = await resetReframeTuning();
    if (data) {
      const normalized = normalizeReframeTuning(data);
      setReframeTuning(normalized);
      setReframeBaseline(normalized);
      toast.success("Reframe tuning restored to defaults");
    } else {
      toast.error("Failed to restore defaults");
    }
    setIsResettingReframe(false);
  }

  function handleObjectChange(key: keyof ObjectOverlayConfig, value: any) {
    setObjectOverlay((p) => ({ ...p, [key]: value }));
  }

  async function handleSaveObject() {
    setIsSavingObject(true);
    const payload = normalizeObjectOverlay(objectOverlay);
    const ok = await saveObjectOverlay(payload);
    if (ok) {
      setObjectOverlay(payload);
      setObjectBaseline(payload);
      toast.success("Object overlay saved");
    } else {
      toast.error("Failed to save object overlay");
    }
    setIsSavingObject(false);
  }

  function handleResetObject() {
    if (!objectDirty) return;
    setObjectOverlay(objectBaseline);
    toast.success("Reverted unsaved changes");
  }

  async function handleRestoreObjectDefaults() {
    if (!(await confirmDialog({ title: "Restore object overlay style?", message: "The object overlay style will be reset to factory defaults.", confirmText: "Restore" }))) return;
    setIsResettingObject(true);
    const data = await resetObjectOverlay();
    if (data) {
      const normalized = normalizeObjectOverlay(data);
      setObjectOverlay(normalized);
      setObjectBaseline(normalized);
      toast.success("Object overlay restored to defaults");
    } else {
      toast.error("Failed to restore defaults");
    }
    setIsResettingObject(false);
  }

  const hfDirty = JSON.stringify(hfConfig) !== JSON.stringify(hfBaseline);

  function handleHfChange(key: keyof HyperFramesConfig, value: any) {
    setHfConfig((p) => ({ ...p, [key]: value }));
  }

  async function handleSaveHf() {
    setIsSavingHf(true);
    const ok = await saveHyperFrames(hfConfig);
    if (ok) {
      setHfBaseline(hfConfig);
      toast.success("HyperFrames settings saved");
    } else {
      toast.error("Failed to save HyperFrames settings");
    }
    setIsSavingHf(false);
  }

  function handleResetHf() {
    if (!hfDirty) return;
    setHfConfig(hfBaseline);
    toast.success("Reverted unsaved changes");
  }

  async function handleRestoreHfDefaults() {
    if (!(await confirmDialog({ title: "Restore HyperFrames settings?", message: "HyperFrames hook & polish settings will be reset to defaults.", confirmText: "Restore" }))) return;
    setIsResettingHf(true);
    const data = await resetHyperFrames();
    if (data) {
      setHfConfig(data);
      setHfBaseline(data);
      toast.success("HyperFrames restored to defaults");
    } else {
      toast.error("Failed to restore defaults");
    }
    setIsResettingHf(false);
  }

  async function handleStartTest() {
    if (!(await confirmDialog({ title: "Run server tests?", message: "All server tests will run now. Deployment will NOT run from this button.", confirmText: "Run Tests" }))) return;
    setIsStartingTest(true);
    try {
      const status = await startTestRun();
      setTestStatus(status);
      setTestLog("");
      setTestRefreshKey((value) => value + 1);
      toast.success("Server tests started");
    } catch (error: any) {
      toast.error(error.message || "Failed to start tests");
    } finally {
      setIsStartingTest(false);
    }
  }

  // ─── Model Settings handlers ───────────────────────────────────────────────

  const [isLoadingModelSettings, setIsLoadingModelSettings] = useState(false);

  async function fetchModelSettings() {
    try {
      setIsLoadingModelSettings(true);
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/settings/models`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setModelSettings(data.data || []);
        // Initialize edits from current values
        const edits: Record<string, string> = {};
        for (const s of (data.data || [])) edits[s.key] = s.value;
        setModelEdits(edits);
      }
    } catch (e) {
      console.warn("[Settings] fetchModelSettings failed:", e);
    } finally {
      setIsLoadingModelSettings(false);
    }
  }

  async function handleSaveModels() {
    setIsSavingModels(true);
    try {
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/settings/models`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ settings: modelEdits }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`${data.updated} model setting(s) updated`);
        fetchModelSettings();
      } else {
        toast.error(data.detail || "Failed to save");
      }
    } catch (e: any) {
      toast.error(e?.message || "Network error saving models");
    } finally {
      setIsSavingModels(false);
    }
  }

  async function handleTestModel(modelId?: string) {
    const model = modelId || modelEdits["NINE_ROUTER_MODEL"] || undefined;
    setIsTestingModel(true);
    setModelTestResult(null);
    try {
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/settings/models/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          base_url: modelEdits["NINE_ROUTER_BASE_URL"] || undefined,
          api_key: modelEdits["NINE_ROUTER_API_KEY"] || undefined,
          model,
          prompt: "Reply with OK",
        }),
      });
      const data = await res.json();
      setModelTestResult(data);
      if (data.success) {
        toast.success(`Model "${model || "default"}" connected`);
      } else {
        toast.error(data.error || data.detail || `Model test failed`);
      }
    } catch (e: any) {
      setModelTestResult({ success: false, error: e?.message || "Network error", model });
      toast.error(e?.message || "Network error testing model");
    } finally {
      setIsTestingModel(false);
    }
  }

  async function handleFetchAvailableModels() {
    setIsLoadingModels(true);
    try {
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/settings/models/available`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) {
        setAvailableModels(data.models || []);
        toast.success(`${data.models?.length || 0} model(s) found`);
      } else {
        toast.error(data.error || "Failed to fetch models");
      }
    } catch (e: any) {
      toast.error(e?.message || "Network error fetching models");
    } finally {
      setIsLoadingModels(false);
    }
  }

  async function handleTestAllModels() {
    setIsTestingAll(true);
    setTestAllResults(null);
    try {
      const token = getToken();
      const res = await fetch(`${API_BASE}/api/settings/models/test-all`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setTestAllResults(data);
      if (data.success) {
        toast.success(`${data.ok}/${data.total} model(s) active`);
      } else {
        toast.error(data.error || "Test failed");
      }
    } catch (e: any) {
      setTestAllResults({ success: false, error: e?.message || "Network error" });
      toast.error(e?.message || "Network error testing models");
    } finally {
      setIsTestingAll(false);
    }
  }

  async function handleTestAvailableModel(modelId: string) {
    setTestingModelId(modelId);
    try {
      await handleTestModel(modelId);
    } finally {
      setTestingModelId(null);
    }
  }

  useEffect(() => {
    if (isSuperadmin && tab === "models") {
      fetchModelSettings();
      if (availableModels.length === 0) {
        handleFetchAvailableModels();
      }
    }
    if (isSuperadmin && tab === "telegram") {
      fetchTelegramSettings().then((d) => {
        if (d) setTelegramSettings(d);
      });
      fetchTelegramSocialAccounts().then(setTelegramSocialAccounts);
    }
    if (tab === "system_config") {
      loadSystemConfig(sysConfigUnmask);
    }
    if (tab === "autopilot") {
      loadAutopilotData();
    }
    if (tab === "hermes_video_gen") {
      loadHermesVideoGenData();
    }
  }, [isSuperadmin, tab, sysConfigUnmask]);


  async function loadAutopilotData() {
    setIsLoadingAutopilot(true);
    try {
      const [res, presetsRes, platsRes, histRes] = await Promise.all([
        autopilotApi.getSettings(),
        presetsApi.list(isSuperadmin).catch(() => ({ presets: [] })),
        socialApi.getPlatformsStatus().catch(() => ({ platforms: [] })),
        autopilotApi.getHistory(15).catch(() => ({ data: [] })),
      ]);
      if (res && res.data) {
        setAutopilotSettings(res.data);
        setAutopilotQuota(res.quota);
        setAutopilotCanRun(res.can_run_today);

        if (res.data.source_mode === "channel_playlist") {
          const initialQ = res.data.channel_url || (res.data.selected_playlist_id ? `https://www.youtube.com/playlist?list=${res.data.selected_playlist_id}` : "");
          if (initialQ) {
            setChannelInput(initialQ);
            autopilotApi.inspectChannel(initialQ).then((cRes) => {
              if (cRes && cRes.success && cRes.data) {
                setChannelInspectData(cRes.data);
              }
            }).catch(() => {});

            loadPlaylistVideosPreview(
              res.data.source_type === "playlist" ? res.data.selected_playlist_id : undefined,
              res.data.channel_url
            );
          }
        }
      }
      const rawPresets = (presetsRes as any)?.data || (presetsRes as any)?.presets || (Array.isArray(presetsRes) ? presetsRes : []);
      setAutopilotPresets(Array.isArray(rawPresets) ? rawPresets : []);
      const rawPlats = (platsRes as any)?.platforms || platsRes || {};
      setAutopilotPlatforms(rawPlats);
      const rawHist = (histRes as any)?.data || (Array.isArray(histRes) ? histRes : []);
      setAutopilotHistory(Array.isArray(rawHist) ? rawHist : []);
    } catch (e: any) {
      toast.error("Gagal memuat pengaturan Autopilot: " + (e?.message || ""));
    } finally {
      setIsLoadingAutopilot(false);
    }
  }

  function getAutopilotPlatInfo(platId: string): { connected: boolean; count: number; accounts: any[] } {
    if (!autopilotPlatforms) return { connected: false, count: 0, accounts: [] };
    if (typeof autopilotPlatforms === "object" && !Array.isArray(autopilotPlatforms)) {
      const pMap = (autopilotPlatforms as any)?.platforms || autopilotPlatforms;
      const p = pMap[platId];
      if (p) {
        const isConn = Boolean(p.connected || p.count > 0 || (p.accounts && p.accounts.length > 0));
        const accList = Array.isArray(p.accounts) ? p.accounts : [];
        return {
          connected: isConn,
          count: p.count || accList.length || (isConn ? 1 : 0),
          accounts: accList,
        };
      }
    } else if (Array.isArray(autopilotPlatforms)) {
      const accList = autopilotPlatforms.filter((a: any) => (a.platform || a.type || "").toLowerCase() === platId.toLowerCase());
      return {
        connected: accList.length > 0,
        count: accList.length,
        accounts: accList,
      };
    }
    return { connected: false, count: 0, accounts: [] };
  }

  async function loadPlaylistVideosPreview(playlistId?: string, channelUrl?: string, limitOverride?: number) {
    if (!playlistId && !channelUrl) return;
    setIsLoadingPlaylistVideos(true);
    // "all_playlist" (Antrean Backlog) processes the oldest unprocessed video
    // across the WHOLE backlog — it needs visibility at least as deep as the
    // backend's own fetch depth for that strategy
    // (pick_candidate_from_channel_or_playlist uses limit=200), or "Target
    // Hari Ini" here can show a completely different video than the one
    // autopilot actually picks on its next run, simply because this preview
    // never loaded far enough back to see the real oldest unprocessed video.
    const strategyMinLimit = (autopilotSettings?.video_selection_strategy === "all_playlist" || autopilotSettings?.video_selection_strategy === "custom_queue") ? 200 : 0;
    const limitToUse = Math.max(limitOverride || playlistVideosLimit || 50, strategyMinLimit);
    try {
      const res = await autopilotApi.getPlaylistVideos({
        playlist_id: playlistId || undefined,
        channel_url: playlistId ? undefined : (channelUrl || undefined),
        limit: limitToUse,
      });
      if (res && res.success && res.data) {
        setPlaylistVideosData(res.data);
      }
    } catch (e: any) {
      console.warn("Failed loading playlist preview videos:", e);
    } finally {
      setIsLoadingPlaylistVideos(false);
    }
  }

  async function handleSetManualTarget(videoId: string) {
    if (!autopilotSettings) return;
    const isAlreadyTarget = autopilotSettings.manual_target_video_id === videoId;
    const nextTargetId = isAlreadyTarget ? "" : videoId;
    const updated: AutopilotSettings = {
      ...autopilotSettings,
      manual_target_video_id: nextTargetId,
    };
    setAutopilotSettings(updated);
    try {
      const res = await autopilotApi.updateSettings(updated);
      if (res && res.data) {
        setAutopilotSettings(res.data);
        if (nextTargetId) {
          toast.success("Target manual video berhasil ditetapkan untuk eksekusi hari ini!");
        } else {
          toast.success("Target manual dibatalkan. Kembali ke strategi otomatis.");
        }
      }
    } catch (e: any) {
      toast.error("Gagal memperbarui target manual: " + (e?.message || ""));
    }
  }

  async function handleSelectStrategy(newStrategy: "latest_2" | "latest_1" | "latest" | "all_playlist" | "custom_queue") {
    if (!autopilotSettings) return;
    const updated: AutopilotSettings = { ...autopilotSettings, video_selection_strategy: newStrategy };
    setAutopilotSettings(updated);
    try {
      const res = await autopilotApi.updateSettings(updated);
      if (res && res.data) {
        setAutopilotSettings(res.data);
        const name =
          newStrategy === "latest_2"
            ? "Buffer 2 Video Terakhir"
            : newStrategy === "latest_1" || newStrategy === "latest"
            ? "Selalu Ambil Video Terbaru (Direct Latest)"
            : newStrategy === "custom_queue"
            ? "Pilih Video Antrean (Koleksi Terpilih)"
            : "Proses Seluruh Video Playlist (Antrean Backlog)";
        toast.success(`Strategi video harian disimpan: ${name}`);
      }
    } catch (e: any) {
      toast.error("Gagal menyimpan strategi: " + (e?.message || ""));
    }
  }

  async function handleToggleCustomQueue(videoId: string) {
    if (!autopilotSettings) return;
    const currQueue = Array.isArray(autopilotSettings.custom_queue_video_ids)
      ? autopilotSettings.custom_queue_video_ids
      : [];
    let nextQueue: string[];
    if (currQueue.includes(videoId)) {
      nextQueue = currQueue.filter((id) => id !== videoId);
    } else {
      nextQueue = [...currQueue, videoId];
    }
    const updated: AutopilotSettings = { ...autopilotSettings, custom_queue_video_ids: nextQueue };
    setAutopilotSettings(updated);
    try {
      const res = await autopilotApi.updateSettings(updated);
      if (res && res.data) {
        setAutopilotSettings(res.data);
      }
    } catch (e: any) {
      toast.error("Gagal memperbarui antrean video: " + (e?.message || ""));
    }
  }

  async function handleBulkSetCustomQueue(videoIds: string[]) {
    if (!autopilotSettings) return;
    const updated: AutopilotSettings = { ...autopilotSettings, custom_queue_video_ids: videoIds };
    setAutopilotSettings(updated);
    try {
      const res = await autopilotApi.updateSettings(updated);
      if (res && res.data) {
        setAutopilotSettings(res.data);
        toast.success(`${videoIds.length} video dimasukkan ke antrean harian`);
      }
    } catch (e: any) {
      toast.error("Gagal memperbarui antrean video: " + (e?.message || ""));
    }
  }

  async function handleClearCustomQueue() {
    if (!autopilotSettings) return;
    const updated: AutopilotSettings = { ...autopilotSettings, custom_queue_video_ids: [] };
    setAutopilotSettings(updated);
    try {
      const res = await autopilotApi.updateSettings(updated);
      if (res && res.data) {
        setAutopilotSettings(res.data);
        toast.success("Antrean video berhasil dikosongkan");
      }
    } catch (e: any) {
      toast.error("Gagal mengosongkan antrean video: " + (e?.message || ""));
    }
  }

  async function handleResetVideoProcessed(videoId: string) {
    try {
      const res = await autopilotApi.resetVideoProcessed(videoId);
      if (res && res.success) {
        toast.success(res.message);
        setPlaylistVideosData((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            videos: prev.videos.map((v) => (v.id === videoId ? { ...v, is_processed: false } : v)),
          };
        });
      } else {
        toast.error(res.message || "Gagal mereset status video");
      }
    } catch (e: any) {
      toast.error("Gagal mereset status video: " + (e?.message || ""));
    }
  }

  const currentTargetInfo = useMemo(
    () => computeAutopilotTargetPreview(playlistVideosData?.videos, autopilotSettings),
    [playlistVideosData, autopilotSettings]
  );

  async function handleInspectChannel(queryOverride?: string) {
    const q = (queryOverride !== undefined ? queryOverride : channelInput).trim();
    if (!q) {
      toast.error("Masukkan username channel atau URL YouTube terlebih dahulu");
      return;
    }
    setIsInspectingChannel(true);
    try {
      const res = await autopilotApi.inspectChannel(q);
      if (res && res.success && res.data) {
        setChannelInspectData(res.data);
        if (autopilotSettings) {
          const updated: AutopilotSettings = {
            ...autopilotSettings,
            source_mode: "channel_playlist",
            channel_url: res.data.channel_url || q,
            channel_title: res.data.channel_title || "",
          };

          if (res.data.is_multi) {
            // Multiple comma-separated channels: always aggregate their
            // "latest uploads" rather than drill into one specific playlist —
            // picking a single playlist doesn't carry meaning across several
            // distinct channels at once.
            updated.source_type = "channel_videos";
            updated.selected_playlist_id = "";
            updated.selected_playlist_title = "";
          } else if (res.data.is_direct_playlist && res.data.direct_playlist) {
            updated.source_type = "playlist";
            updated.selected_playlist_id = res.data.direct_playlist.id;
            updated.selected_playlist_title = res.data.direct_playlist.title;
          } else {
            // Fresh channel inspection: always reset to this channel's
            // uploads by default. Without this, a playlist selected while
            // inspecting a PREVIOUS channel stays in state — the UI shows
            // the newly inspected channel's info while source_type/
            // selected_playlist_id still silently point at a playlist that
            // belongs to a different channel entirely. The user can
            // explicitly pick one of this channel's own playlists from the
            // radio list below if they want.
            updated.source_type = "channel_videos";
            updated.selected_playlist_id = "";
            updated.selected_playlist_title = "";
          }
          setAutopilotSettings(updated);
          loadPlaylistVideosPreview(
            updated.source_type === "playlist" ? updated.selected_playlist_id : undefined,
            updated.channel_url
          );
        }
        if (res.data.is_multi) {
          const count = res.data.channels?.length || 0;
          toast.success(`Berhasil menemukan ${count} channel: ${res.data.channel_title || q}`);
          if (res.data.errors && res.data.errors.length > 0) {
            toast.error(`${res.data.errors.length} entri dilewati (bukan URL YouTube yang valid): ${res.data.errors.map((e) => e.query).join(", ")}`);
          }
        } else {
          toast.success(`Berhasil menemukan: ${res.data.channel_title || q}`);
        }
      } else {
        toast.error("Gagal memeriksa channel. Pastikan handle atau URL YouTube valid.");
      }
    } catch (e: any) {
      toast.error("Gagal memeriksa channel: " + (e?.message || ""));
    } finally {
      setIsInspectingChannel(false);
    }
  }

  async function handleSaveAutopilot() {
    if (!autopilotSettings) return;
    setIsSavingAutopilot(true);
    try {
      const res = await autopilotApi.updateSettings(autopilotSettings);
      if (res && res.data) {
        setAutopilotSettings(res.data);
        setAutopilotQuota(res.quota);
        setAutopilotCanRun(res.can_run_today);
        toast.success("Pengaturan Hermes Autopilot berhasil disimpan!");
      }
    } catch (e: any) {
      toast.error("Gagal menyimpan Autopilot: " + (e?.message || ""));
    } finally {
      setIsSavingAutopilot(false);
    }
  }

  async function handleTriggerAutopilot(force: boolean = false) {
    setIsRunningAutopilot(true);
    try {
      toast.info("Memulai Hermes Autopilot discovery & submission...");
      const res = await autopilotApi.triggerRun(force);
      if (res.success) {
        toast.success(`Autopilot berhasil! Video '${res.video?.title}' disubmit (Job #${res.job_id})`);
        loadAutopilotData();
      } else {
        toast.error(res.message || "Autopilot gagal dijalankan");
      }
    } catch (e: any) {
      toast.error("Error menjalankan Autopilot: " + (e?.message || ""));
    } finally {
      setIsRunningAutopilot(false);
    }
  }

  async function loadHermesVideoGenData() {
    setIsLoadingHermesVideogen(true);
    try {
      const [res, presetsRes, platsRes, histRes] = await Promise.all([
        hermesVideoGenApi.getSettings(),
        presetsApi.list(isSuperadmin).catch(() => ({ presets: [] })),
        socialApi.getPlatformsStatus().catch(() => ({ platforms: [] })),
        hermesVideoGenApi.getHistory(20).catch(() => ({ items: [] })),
      ]);
      if (res && res.data) {
        setHermesVideogenSettings(res.data);
        setHermesVideogenQuota(res.quota);
        setHermesVideogenCanRun(res.can_run_today);
      }
      const rawPresets = (presetsRes as any)?.data || (presetsRes as any)?.presets || (Array.isArray(presetsRes) ? presetsRes : []);
      setHermesVideogenPresets(Array.isArray(rawPresets) ? rawPresets : []);
      const rawPlats = (platsRes as any)?.platforms || platsRes || {};
      setHermesVideogenPlatforms(rawPlats);
      const rawHist = histRes?.items || (Array.isArray(histRes) ? histRes : []);
      setHermesVideogenHistory(Array.isArray(rawHist) ? rawHist : []);
    } catch (e: any) {
      toast.error("Gagal memuat pengaturan Hermes Video Generator: " + (e?.message || ""));
    } finally {
      setIsLoadingHermesVideogen(false);
    }
  }

  function getHermesVideogenPlatInfo(platId: string): { connected: boolean; count: number; accounts: any[] } {
    if (!hermesVideogenPlatforms) return { connected: false, count: 0, accounts: [] };
    if (typeof hermesVideogenPlatforms === "object" && !Array.isArray(hermesVideogenPlatforms)) {
      const pMap = (hermesVideogenPlatforms as any)?.platforms || hermesVideogenPlatforms;
      const p = pMap[platId];
      if (p) {
        const isConn = Boolean(p.connected || p.count > 0 || (p.accounts && p.accounts.length > 0));
        const accList = Array.isArray(p.accounts) ? p.accounts : [];
        return {
          connected: isConn,
          count: p.count || accList.length || (isConn ? 1 : 0),
          accounts: accList,
        };
      }
    } else if (Array.isArray(hermesVideogenPlatforms)) {
      const accList = hermesVideogenPlatforms.filter((a: any) => (a.platform || a.type || "").toLowerCase() === platId.toLowerCase());
      return {
        connected: accList.length > 0,
        count: accList.length,
        accounts: accList,
      };
    }
    return { connected: false, count: 0, accounts: [] };
  }

  async function handleSaveHermesVideoGen() {
    if (!hermesVideogenSettings) return;
    setIsSavingHermesVideogen(true);
    try {
      const res = await hermesVideoGenApi.updateSettings(hermesVideogenSettings);
      if (res && res.data) {
        setHermesVideogenSettings(res.data);
        setHermesVideogenQuota(res.quota);
        setHermesVideogenCanRun(res.can_run_today);
        toast.success("Pengaturan Hermes Video Generator Auto-Post berhasil disimpan!");
      }
    } catch (e: any) {
      toast.error("Gagal menyimpan Hermes Video Generator: " + (e?.message || ""));
    } finally {
      setIsSavingHermesVideogen(false);
    }
  }

  async function handleTriggerHermesVideoGen(force: boolean = false) {
    setIsRunningHermesVideogen(true);
    try {
      toast.info("Memulai pencarian trending & render video Hermes...");
      const res = await hermesVideoGenApi.triggerRun({ force });
      if (res.success) {
        toast.success(res.message || "Hermes Video Generator telah dijalankan di background!");
        setTimeout(() => loadHermesVideoGenData(), 3000);
      }
    } catch (e: any) {
      toast.error("Gagal menjalankan Hermes Video Generator: " + (e?.message || ""));
    } finally {
      setIsRunningHermesVideogen(false);
    }
  }

  async function handleDownloadHermesVideo(videoJobId: string | number) {
    const vId = String(videoJobId).trim();
    if (!vId) return;
    try {
      const token = getToken() || "";
      const downloadUrl = `${API_BASE}/api/video-generator/jobs/${vId}/download${token ? `?token=${encodeURIComponent(token)}` : ""}`;
      toast.info(`Mengunduh video Job #${vId}...`);
      const res = await fetch(downloadUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error(`Download gagal (${res.status}): ${res.statusText || "File tidak ditemukan"}`);
      }
      const blob = await res.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `hermes_video_${vId}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(blobUrl);
      toast.success(`Video Job #${vId} berhasil diunduh!`);
    } catch (err: any) {
      toast.error(err?.message || "Gagal mengunduh video");
    }
  }

  async function loadSystemConfig(unmask: boolean = false) {

    setIsLoadingSysConfig(true);
    try {
      const res = await systemConfig.get(unmask);
      if (res && res.data) {
        setSysConfigItems(res.data);
        setCanEditSecrets(res.can_edit_secrets);
        const initialEdits: Record<string, any> = {};
        res.data.forEach(item => {
          initialEdits[item.key] = item.value;
        });
        setSysConfigEdits(initialEdits);
      }
    } catch (err: any) {
      toast.error("Gagal memuat konfigurasi sistem: " + (err?.message || ""));
    } finally {
      setIsLoadingSysConfig(false);
    }
  }

  async function handleSaveSysConfig() {
    setIsSavingSysConfig(true);
    try {
      const res = await systemConfig.update(sysConfigEdits);
      if (res && res.success) {
        toast.success(res.message || "Konfigurasi sistem berhasil diperbarui");
        loadSystemConfig(sysConfigUnmask);
      }
    } catch (err: any) {
      toast.error("Gagal menyimpan konfigurasi: " + (err?.message || ""));
    } finally {
      setIsSavingSysConfig(false);
    }
  }

  async function handleResetSysConfigKey(key: string) {
    if (!(await confirmDialog({ title: `Reset ${key}?`, message: `Reset konfigurasi ${key} ke default sistem?`, confirmText: "Reset", danger: true }))) return;
    try {
      const res = await systemConfig.reset(key);
      if (res && res.success) {
        toast.success(`Konfigurasi ${key} direset ke default`);
        loadSystemConfig(sysConfigUnmask);
      }
    } catch (err: any) {
      toast.error("Gagal mereset konfigurasi: " + (err?.message || ""));
    }
  }

  async function handleTestMinio() {
    setIsTestingMinio(true);
    setMinioTestResult(null);
    try {
      const res = await minioApi.testConnection();
      setMinioTestResult(res);
      if (res.success) {
        toast.success(`Koneksi MinIO berhasil! Bucket: ${res.data?.bucket || "tersambung"}`);
      } else {
        toast.error(res.error || "Tes koneksi MinIO gagal. Periksa endpoint & kredensial.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Gagal menghubungi server MinIO");
      setMinioTestResult({ success: false, error: err?.message });
    } finally {
      setIsTestingMinio(false);
    }
  }

  async function handleSaveTelegram() {
    setIsSavingTelegram(true);
    const ok = await saveTelegramSettingsApi(telegramSettings);
    if (ok) {
      toast.success("Pengaturan Telegram berhasil disimpan");
      fetchTelegramSettings().then((d) => { if (d) setTelegramSettings(d); });
    } else {
      toast.error("Gagal menyimpan pengaturan Telegram");
    }
    setIsSavingTelegram(false);
  }

  async function handleTestTelegram() {
    setIsTestingTelegram(true);
    setTelegramTestResult(null);
    try {
      const res = await testTelegramConnectionApi(
        telegramSettings.bot_token,
        telegramSettings.chat_id || telegramSettings.group_id || telegramSettings.channel_id
      );
      setTelegramTestResult(res);
      if (res.success) {
        toast.success(`Koneksi bot berhasil! ${res.bot_username ? `(@${res.bot_username})` : ""}`);
        if (res.bot_username && res.bot_username !== telegramSettings.bot_username) {
          setTelegramSettings((p) => ({ ...p, bot_username: res.bot_username }));
        }
      } else {
        toast.error(res.error || "Tes koneksi bot gagal");
      }
    } catch (e: any) {
      toast.error(e.message || "Tes koneksi gagal");
    } finally {
      setIsTestingTelegram(false);
    }
  }

  async function handleTestTelegramVideo() {
    setIsTestingTelegramVideo(true);
    try {
      const res = await testTelegramVideoApi(
        telegramSettings.chat_id || telegramSettings.group_id || telegramSettings.channel_id
      );
      if (res.success) {
        toast.success(`Video tes berhasil dikirim ke Telegram (${res.sent_count || 1} target)!`);
      } else {
        toast.error(res.error || "Gagal mengirim video tes ke Telegram");
      }
    } catch (e: any) {
      toast.error(e.message || "Gagal mengirim video tes");
    } finally {
      setIsTestingTelegramVideo(false);
    }
  }

  function handleCopyCommand(cmd: string) {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 2000);
    toast.success("Perintah disalin ke clipboard");
  }


  interface SettingsTabItem {
    id: SettingsTabId;
    label: string;
    icon: React.ReactNode;
    desc: string;
    badge?: string;
  }

  interface SettingsCategory {
    id: string;
    label: string;
    tabs: SettingsTabItem[];
  }

  const navCategories: SettingsCategory[] = [
    {
      id: "general",
      label: "General",
      tabs: [
        { id: "general", label: "General", icon: <SlidersHorizontal className="h-4 w-4" />, desc: "Preferensi render & format video default", badge: "All Users" },
      ],
    },
    {
      id: "hermes",
      label: "Hermes Automation",
      tabs: [
        { id: "autopilot", label: "Autopilot Clipper", icon: <Bot className="h-4 w-4" />, badge: "1 Video/Hari", desc: "Automasi pemotongan video harian" },
        { id: "hermes_video_gen", label: "Video Gen Auto-Post", icon: <Video className="h-4 w-4" />, badge: "3-5 Video/Hari", desc: "Cari trending & auto-post video AI" },
      ],
    },
    {
      id: "studio",
      label: "Studio & Rendering",
      tabs: [
        { id: "render", label: "Render Engine", icon: <Film className="h-4 w-4" />, desc: "Mesin render Remotion, 3D, & AI Layer", badge: "All Users" },
        { id: "reframe", label: "Reframe Tuning", icon: <Cpu className="h-4 w-4" />, badge: isSuperadmin ? "Global Defaults" : "Personal", desc: "AI Face Tracking, AutoGrid Zoom, & Ghost Filter" },
        { id: "hyperframes", label: "HyperFrames Hook", icon: <Sparkles className="h-4 w-4" />, badge: isSuperadmin ? "Global Defaults" : "Personal", desc: "Animasi hook teks headline bergerak" },
        { id: "object", label: "Object Overlay", icon: <Palette className="h-4 w-4" />, badge: isSuperadmin ? "Global Defaults" : "Personal", desc: "Kartu overlay entitas visual & badge styling" },
      ],
    },
    {
      id: "channels",
      label: "Channels & Bot",
      tabs: [
        { id: "telegram", label: "Telegram Bot", icon: <Send className="h-4 w-4" />, badge: "Superadmin", desc: "Notifikasi otomatis & kontrol bot Telegram" },
      ],
    },
    ...(isSuperadmin ? [
      {
        id: "admin",
        label: "System & Administration",
        tabs: [
          { id: "system_config" as const, label: "Database & Env Config", icon: <HardDrive className="h-4 w-4" />, badge: "Dynamic DB", desc: "Konfigurasi variabel sistem tersimpan di DB" },
          { id: "models" as const, label: "AI Models", icon: <BrainCircuit className="h-4 w-4" />, badge: "Superadmin", desc: "Routing 9Router LLM" },
          { id: "users" as const, label: "Access Control & RBAC", icon: <ShieldCheck className="h-4 w-4" />, badge: "RBAC Matrix", desc: "Manajemen pengguna & hak akses role permission" },
          { id: "testing" as const, label: "Test & Deploy", icon: <Terminal className="h-4 w-4" />, badge: "Superadmin", desc: "Verifikasi pipeline test runner & deployment" },
        ],
      },
    ] : []),
  ];

  const allTabs: SettingsTabItem[] = navCategories.flatMap((c) => c.tabs);
  const activeTabMeta: SettingsTabItem = allTabs.find((t) => t.id === tab) || allTabs[0];
  const activeCategory: SettingsCategory | undefined = navCategories.find((c) => c.tabs.some((t) => t.id === tab));

  return (
    <div className="flex h-full min-h-0 flex-col w-full">
      {/* ─── Main Content Pane ─── */}
      <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-zinc-950/50 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 md:p-6 backdrop-blur-md overflow-hidden">
        {/* Top Header Bar with Breadcrumbs & Actions */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-4 border-b border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-zinc-500">Settings</span>
              <span className="text-zinc-600">/</span>
              {activeCategory && (
                <>
                  <span className="text-xs font-medium text-zinc-400">{activeCategory.label}</span>
                  <span className="text-zinc-600">/</span>
                </>
              )}
              <h2 className="text-sm sm:text-base font-semibold text-zinc-100 flex items-center gap-2">
                <span className="text-cyan-400">{activeTabMeta.icon}</span>
                {activeTabMeta.label}
              </h2>
              {activeTabMeta.badge && (
                <Badge variant="default" className="text-[9px]">
                  {activeTabMeta.badge}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">{activeTabMeta.desc}</p>
          </div>

          <div className="flex items-center gap-2">
            {tab === "users" || tab === "testing" ? null : tab === "autopilot" ? (
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => handleTriggerAutopilot(false)}
                  loading={isRunningAutopilot}
                  disabled={!autopilotCanRun}
                  size="sm"
                  variant="outline"
                  icon={<Play className="h-3.5 w-3.5" />}
                >
                  {autopilotCanRun ? "Jalankan Hari Ini (1 Video)" : "Kuota Hari Ini Terpenuhi"}
                </Button>
                <Button onClick={handleSaveAutopilot} loading={isSavingAutopilot} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "hermes_video_gen" ? (
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => handleTriggerHermesVideoGen(false)}
                  loading={isRunningHermesVideogen}
                  disabled={!hermesVideogenCanRun}
                  size="sm"
                  variant="outline"
                  icon={<Play className="h-3.5 w-3.5" />}
                >
                  {hermesVideogenCanRun ? `Jalankan Sekarang (${hermesVideogenQuota?.remaining ?? 3} Video)` : "Kuota Hari Ini Terpenuhi"}
                </Button>
                <Button onClick={handleSaveHermesVideoGen} loading={isSavingHermesVideogen} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "hyperframes" ? (
              <div className="flex items-center gap-2">
                {hfDirty && <span className="text-[10px] text-amber-400 font-medium mr-1 animate-pulse">Unsaved changes</span>}
                <Button onClick={handleRestoreHfDefaults} loading={isResettingHf} size="sm" variant="outline">
                  Restore Defaults
                </Button>
                <Button onClick={handleResetHf} disabled={!hfDirty} size="sm" variant="outline">
                  Reset
                </Button>
                <Button onClick={handleSaveHf} disabled={!hfDirty} loading={isSavingHf} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "reframe" ? (
              <div className="flex items-center gap-2">
                {reframeDirty && <span className="text-[10px] text-amber-400 font-medium mr-1 animate-pulse">Unsaved changes</span>}
                <Button onClick={handleRestoreReframeDefaults} loading={isResettingReframe} size="sm" variant="outline">
                  Restore Defaults
                </Button>
                <Button onClick={handleResetReframe} disabled={!reframeDirty} size="sm" variant="outline">
                  Reset
                </Button>
                <Button onClick={handleSaveReframe} disabled={!reframeDirty} loading={isSavingReframe} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "object" ? (
              <div className="flex items-center gap-2">
                {objectDirty && <span className="text-[10px] text-amber-400 font-medium mr-1 animate-pulse">Unsaved changes</span>}
                <Button onClick={handleRestoreObjectDefaults} loading={isResettingObject} size="sm" variant="outline">
                  Restore Defaults
                </Button>
                <Button onClick={handleResetObject} disabled={!objectDirty} size="sm" variant="outline">
                  Reset
                </Button>
                <Button onClick={handleSaveObject} disabled={!objectDirty} loading={isSavingObject} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "models" ? (
              <div className="flex items-center gap-2">
                <Button onClick={handleTestAllModels} loading={isTestingAll} size="sm" variant="outline" icon={<RefreshCw className="h-3.5 w-3.5" />}>
                  Test All
                </Button>
                <Button onClick={() => handleTestModel()} loading={isTestingModel} size="sm" variant="outline" icon={<Zap className="h-3.5 w-3.5" />}>
                  Test Model
                </Button>
                <Button onClick={handleSaveModels} loading={isSavingModels} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "telegram" ? (
              <div className="flex items-center gap-2">
                <Button onClick={handleTestTelegram} loading={isTestingTelegram} size="sm" variant="outline" icon={<Zap className="h-3.5 w-3.5" />}>
                  Test Ping
                </Button>
                <Button onClick={handleTestTelegramVideo} loading={isTestingTelegramVideo} size="sm" variant="outline" icon={<Play className="h-3.5 w-3.5" />}>
                  Test Video
                </Button>
                <Button onClick={handleSaveTelegram} loading={isSavingTelegram} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                  Save
                </Button>
              </div>
            ) : tab === "system_config" ? (
              <div className="flex items-center gap-2">
                {canEditSecrets && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const next = !sysConfigUnmask;
                      setSysConfigUnmask(next);
                      loadSystemConfig(next);
                    }}
                    icon={sysConfigUnmask ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  >
                    {sysConfigUnmask ? "Mask Secrets" : "Show Secrets"}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={handleSaveSysConfig}
                  loading={isSavingSysConfig}
                  icon={<Save className="h-3.5 w-3.5" />}
                >
                  Save All Config
                </Button>
              </div>
            ) : (
              <Button onClick={handleSave} loading={isSaving} icon={<Save className="h-3.5 w-3.5" />} size="sm">
                Save
              </Button>
            )}
          </div>
        </div>

        {/* Mobile Horizontal Tab Selector (< md) */}
        <div className="md:hidden flex items-center gap-1.5 overflow-x-auto pb-2 mb-3 border-b border-zinc-800/60 scrollbar-none shrink-0">
          {allTabs.map((t) => {
            const isActive = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0",
                  isActive
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-semibold"
                    : "bg-zinc-900/80 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                )}
              >
                <span className={cn("shrink-0", isActive ? "text-cyan-400" : "text-zinc-500")}>
                  {t.icon}
                </span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === "general" && (
          <div className="space-y-4 max-w-4xl">
            {/* Scope info card */}
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Info className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  {isSuperadmin
                    ? "Pengaturan preferensi default tingkat akun dan parameter pipeline sistem."
                    : "Preferensi render default yang otomatis digunakan saat memproses video baru."}
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">
                {isSuperadmin ? "Admin & User Preferences" : "User Preferences"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {health && (
                <Card className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                      <Server className="h-4 w-4 text-emerald-400" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-zinc-200">Backend Server Status</p>
                      <p className="text-[11px] text-zinc-500">v{health.version} — Mode: {health.mode}</p>
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5 text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 font-medium">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Online
                  </span>
                </Card>
              )}

              <Card className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                    <Film className="h-3.5 w-3.5 text-zinc-400" />
                    Default Aspect Ratio
                  </h3>
                  <span className="text-[10px] text-zinc-500 font-mono">{settings.default_aspect_ratio}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "9:16", label: "9:16", desc: "Shorts/Reels" },
                    { id: "16:9", label: "16:9", desc: "YouTube" },
                    { id: "1:1", label: "1:1", desc: "Square" },
                  ].map((ratio) => (
                    <button
                      key={ratio.id}
                      type="button"
                      onClick={() => handleChange("default_aspect_ratio", ratio.id)}
                      className={cn(
                        "rounded-lg border p-2 text-center transition-all",
                        settings.default_aspect_ratio === ratio.id
                          ? "border-violet-500 bg-violet-500/10 text-zinc-100"
                          : "border-zinc-800 bg-zinc-950/40 text-zinc-400 hover:border-zinc-700"
                      )}
                    >
                      <span className="block text-xs font-bold">{ratio.label}</span>
                      <span className="block text-[10px] text-zinc-500">{ratio.desc}</span>
                    </button>
                  ))}
                </div>
              </Card>

              <Card className="p-4 space-y-2">
                <div className="flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-zinc-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Whisper Speech-to-Text Model</h3>
                </div>
                {isSuperadmin ? (
                  <>
                    <Select
                      value={settings.whisper_model_size}
                      onChange={(e) => handleChange("whisper_model_size", e.target.value)}
                      options={[
                        { value: "tiny", label: "Tiny (Sangat Cepat · Akurasi Dasar)" },
                        { value: "base", label: "Base (Cepat · Akurasi Standar)" },
                        { value: "small", label: "Small (Seimbang)" },
                        { value: "medium", label: "Medium (Direkomendasikan)" },
                        { value: "large-v3", label: "Large v3 (Akurasi Timestamp Tertinggi)" },
                      ]}
                    />
                    <p className="text-[10px] text-zinc-500">
                      Model berukuran lebih besar menghasilkan timestamp kata dan akurasi karaoke yang lebih presisi.
                    </p>
                  </>
                ) : (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950/50 p-2.5">
                    <p className="text-xs text-zinc-300 font-medium">Model Aktif: <span className="text-violet-300 uppercase">{settings.whisper_model_size}</span></p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">Dikonfigurasi oleh administrator sistem untuk pemrosesan transkrip.</p>
                  </div>
                )}
              </Card>

              <Card className="p-4 space-y-2">
                <div className="flex items-center gap-1.5">
                  <HelpCircle className="h-3.5 w-3.5 text-zinc-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Alur Kerja Otomatisasi Video</h3>
                </div>
                <div className="space-y-1.5 text-[11px] text-zinc-400">
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">1</span>
                    <span>Masukkan URL YouTube / topik konten</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">2</span>
                    <span>AI menganalisis scene viral & transkrip kata</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">3</span>
                    <span>Remotion / HyperFrames me-render hook & subtitle</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-4 w-4 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-bold flex items-center justify-center">4</span>
                    <span>Unduh hasil video berkualitas tinggi atau kirim ke Telegram</span>
                  </div>
                </div>
              </Card>
            </div>

            {/* Superadmin System Controls */}
            {isSuperadmin && (
              <div className="pt-2 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <Shield className="h-3.5 w-3.5 text-red-400" />
                  <span>Superadmin System Controls</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card className="p-4 border-amber-500/20 bg-zinc-950/40">
                    <div className="flex items-center gap-2 mb-2">
                      <Zap className="h-3.5 w-3.5 text-amber-400" />
                      <h3 className="text-xs font-semibold text-zinc-200">Pipeline Engine Mode</h3>
                    </div>
                    <p className="text-[11px] text-zinc-400 mb-3">
                      9Router is the only supported AI routing path.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleChange("pipeline_mode", "v2")}
                        className={cn(
                          "flex-1 px-3 py-2.5 rounded-lg border text-xs font-medium transition-all text-left",
                          "border-blue-500 bg-blue-500/10 text-blue-400 shadow-sm"
                        )}
                      >
                        <span className="block text-[10px] uppercase font-bold text-blue-400">V2 — 9Router</span>
                        <span className="text-[11px] text-zinc-300">OpenAI-compatible gateway</span>
                      </button>
                    </div>
                  </Card>

                  <Card className="p-4 border-red-500/20 bg-zinc-950/40">
                    <div className="flex items-center gap-2 mb-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                      <h3 className="text-xs font-semibold text-zinc-200">Danger Zone: Bersihkan Storage</h3>
                    </div>
                    <p className="text-[11px] text-zinc-400 mb-3">
                      Hapus seluruh riwayat job, file video hasil render, footage unduhan, dan objek di MinIO. Akun dan preset akan dipertahankan.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleClearStorage}
                      loading={isClearing}
                      className="bg-red-600/90 hover:bg-red-600 text-white border-red-600 w-full"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                    >
                      Bersihkan Semua Data Pemrosesan
                    </Button>
                  </Card>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "render" && (
          <div className="space-y-4 max-w-3xl">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Film className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  Konfigurasi render engine Remotion berbasis React untuk animasi hook, subtitle karaoke, dan visual layer.
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">Tersedia untuk Semua Pengguna</Badge>
            </div>

            <Card className="p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
                    <Sparkles className="h-4 w-4 text-violet-400" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-100">Remotion React Renderer</h3>
                    <p className="text-[11px] text-zinc-400">Rendering visual dinamis dengan frame-accurate timeline.</p>
                  </div>
                </div>
                <span className={cn(
                  "px-2 py-0.5 text-[10px] font-medium rounded-full border",
                  settings.use_remotion
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                    : "bg-zinc-800 text-zinc-400 border-zinc-700"
                )}>
                  {settings.use_remotion ? "Aktif" : "Nonaktif"}
                </span>
              </div>

              <div className="space-y-3">
                <FeatureToggle
                  icon={<Film className="h-3.5 w-3.5" />}
                  label="Gunakan Engine Remotion"
                  desc="Me-render hook dan subtitle dengan engine React modern untuk kualitas tertinggi"
                  active={settings.use_remotion}
                  onToggle={() => handleChange("use_remotion", !settings.use_remotion)}
                />

                {settings.use_remotion && (
                  <>
                    <FeatureToggle
                      icon={<Sparkles className="h-3.5 w-3.5" />}
                      label="AI Cinematic Text Layer"
                      desc="Otomatis mengekstrak kata kunci transkrip dan memunculkan animasi tipografi dinamis"
                      active={settings.remotion_ai_layer}
                      onToggle={() => handleChange("remotion_ai_layer", !settings.remotion_ai_layer)}
                    />

                    <div className="pt-1">
                      <Select
                        label="Kualitas Encoding Video (CRF)"
                        value={settings.remotion_quality}
                        onChange={(e) => handleChange("remotion_quality", e.target.value)}
                        options={[
                          { value: "low", label: "Fast Draft (CRF 28 · Render Cepat · Ukuran Kecil)" },
                          { value: "medium", label: "Standard 1080p (CRF 18 · Seimbang & Jernih)" },
                          { value: "high", label: "Cinematic High (CRF 12 · Kualitas Maksimal)" },
                        ]}
                      />
                    </div>
                  </>
                )}
              </div>
            </Card>

            <Card className="p-4 space-y-2">
              <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-zinc-400" />
                Akselerasi & Optimasi Performa
              </h3>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Engine Remotion bekerja berdampingan dengan FFmpeg hardware passthrough. Ketika mode AI Layer aktif, frame visual di-overlay langsung ke video master tanpa perlu encoding ulang ganda.
              </p>
            </Card>
          </div>
        )}

        {tab === "reframe" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Cpu className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  {isSuperadmin
                    ? "Konfigurasi Person-First Reframe Global (default untuk seluruh proses kliping video di server)."
                    : "Kustomisasi Person-First Reframe untuk workspace akun Anda."}
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">
                {isSuperadmin ? "Global Defaults (Superadmin)" : "Personal Tuning Override"}
              </Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT: Config sliders (col-4) */}
              <div className="lg:col-span-4 space-y-4 order-2 lg:order-1">
                {/* Sampling & Detection */}
                <Card className="p-4">
                  <h3 className="text-xs font-semibold text-zinc-200 mb-3 flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5 text-zinc-500" />Sampling &amp; Detection</h3>
                  <SectionDescription
                    pipelineStage={REFRAME_SECTION_DESCRIPTIONS.samplingDetection.pipelineStage}
                    description={REFRAME_SECTION_DESCRIPTIONS.samplingDetection.description}
                  />
                  <div className="space-y-3 mt-3">
                    <RangeSlider label="Sample Interval (sec)" value={reframeTuning.sample_interval_sec} min={0.1} max={1.0} step={0.01} onChange={(v) => handleReframeChange("sample_interval_sec", v)} description={REFRAME_SLIDER_META.sample_interval_sec.description} tooltip={REFRAME_SLIDER_META.sample_interval_sec.tooltip} />
                    <RangeSlider label="Max Samples" value={reframeTuning.max_samples} min={60} max={1440} step={10} onChange={(v) => handleReframeChange("max_samples", v)} description={REFRAME_SLIDER_META.max_samples.description} tooltip={REFRAME_SLIDER_META.max_samples.tooltip} />
                    <RangeSlider label="Face Confidence" value={reframeTuning.face_confidence} min={0.1} max={0.9} step={0.01} onChange={(v) => handleReframeChange("face_confidence", v)} description={REFRAME_SLIDER_META.face_confidence.description} tooltip={REFRAME_SLIDER_META.face_confidence.tooltip} />
                    <RangeSlider label="Min Face Size Ratio" value={reframeTuning.min_face_size_ratio} min={0.02} max={0.30} step={0.01} onChange={(v) => handleReframeChange("min_face_size_ratio", v)} description={REFRAME_SLIDER_META.min_face_size_ratio.description} tooltip={REFRAME_SLIDER_META.min_face_size_ratio.tooltip} />
                    <RangeSlider label="Max Face Size Ratio" value={reframeTuning.max_face_size_ratio} min={0.20} max={0.80} step={0.01} onChange={(v) => handleReframeChange("max_face_size_ratio", v)} description={REFRAME_SLIDER_META.max_face_size_ratio.description} tooltip={REFRAME_SLIDER_META.max_face_size_ratio.tooltip} />
                    <RangeSlider label="Min Separation Ratio (two-person threshold)" value={reframeTuning.min_separation_ratio} min={0.05} max={0.50} step={0.01} onChange={(v) => handleReframeChange("min_separation_ratio", v)} description={REFRAME_SLIDER_META.min_separation_ratio.description} tooltip={REFRAME_SLIDER_META.min_separation_ratio.tooltip} />
                    <RangeSlider label="Min Coexist Ratio (both faces simultaneous)" value={reframeTuning.min_coexist_ratio} min={0.10} max={0.80} step={0.01} onChange={(v) => handleReframeChange("min_coexist_ratio", v)} description={REFRAME_SLIDER_META.min_coexist_ratio.description} tooltip={REFRAME_SLIDER_META.min_coexist_ratio.tooltip} />
                  </div>
                </Card>

                {/* Auto Grid */}
                <Card className="p-4">
                  <h3 className="text-xs font-semibold text-zinc-200 mb-3 flex items-center gap-1.5"><Film className="h-3.5 w-3.5 text-zinc-500" />Auto Grid</h3>
                  <SectionDescription
                    pipelineStage={REFRAME_SECTION_DESCRIPTIONS.autoGrid.pipelineStage}
                    description={REFRAME_SECTION_DESCRIPTIONS.autoGrid.description}
                  />
                  <div className="space-y-3 mt-3">
                    <RangeSlider label="Dominance Single Crop (switch to single above this)" value={reframeTuning.dominance_single_crop} min={0.50} max={0.95} step={0.01} onChange={(v) => handleReframeChange("dominance_single_crop", v)} description={REFRAME_SLIDER_META.dominance_single_crop.description} tooltip={REFRAME_SLIDER_META.dominance_single_crop.tooltip} />
                    <RangeSlider label="Grid Base Zoom" value={reframeTuning.grid_base_zoom} min={1.0} max={1.5} step={0.01} onChange={(v) => handleReframeChange("grid_base_zoom", v)} description={REFRAME_SLIDER_META.grid_base_zoom.description} tooltip={REFRAME_SLIDER_META.grid_base_zoom.tooltip} />
                    <RangeSlider label="Grid Max Zoom (2-person separation)" value={reframeTuning.grid_max_zoom} min={1.2} max={3.0} step={0.01} onChange={(v) => handleReframeChange("grid_max_zoom", v)} description={REFRAME_SLIDER_META.grid_max_zoom.description} tooltip={REFRAME_SLIDER_META.grid_max_zoom.tooltip} />
                    <RangeSlider label="Grid Face Margin (breathing room)" value={reframeTuning.grid_face_margin} min={0.10} max={0.60} step={0.01} onChange={(v) => handleReframeChange("grid_face_margin", v)} description={REFRAME_SLIDER_META.grid_face_margin.description} tooltip={REFRAME_SLIDER_META.grid_face_margin.tooltip} />
                    <RangeSlider label="Grid Enter Samples (confirm 2nd person)" value={reframeTuning.grid_enter_samples} min={1} max={10} step={1} onChange={(v) => handleReframeChange("grid_enter_samples", v)} description={REFRAME_SLIDER_META.grid_enter_samples.description} tooltip={REFRAME_SLIDER_META.grid_enter_samples.tooltip} />
                    <RangeSlider label="Grid Exit Samples (close when 1 leaves)" value={reframeTuning.grid_exit_samples} min={1} max={6} step={1} onChange={(v) => handleReframeChange("grid_exit_samples", v)} description={REFRAME_SLIDER_META.grid_exit_samples.description} tooltip={REFRAME_SLIDER_META.grid_exit_samples.tooltip} />
                    <RangeSlider label="Min Grid Segment (sec, anti-flicker)" value={reframeTuning.min_grid_segment_seconds} min={0.5} max={3.0} step={0.1} onChange={(v) => handleReframeChange("min_grid_segment_seconds", v)} description={REFRAME_SLIDER_META.min_grid_segment_seconds.description} tooltip={REFRAME_SLIDER_META.min_grid_segment_seconds.tooltip} />
                  </div>
                </Card>

                {/* Ghost Detection */}
                <Card className="p-4">
                  <h3 className="text-xs font-semibold text-zinc-200 mb-3 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-zinc-500" />Ghost Detection</h3>
                  <SectionDescription
                    pipelineStage={REFRAME_SECTION_DESCRIPTIONS.ghostDetection.pipelineStage}
                    description={REFRAME_SECTION_DESCRIPTIONS.ghostDetection.description}
                  />
                  <div className="space-y-3 mt-3">
                    <RangeSlider label="Min Face Area (px)" value={reframeTuning.min_face_area_px} min={500} max={15000} step={100} onChange={(v) => handleReframeChange("min_face_area_px", v)} description={REFRAME_SLIDER_META.min_face_area_px.description} tooltip={REFRAME_SLIDER_META.min_face_area_px.tooltip} />
                    <RangeSlider label="Min Area Ratio to Max" value={reframeTuning.min_area_ratio_to_max} min={0.05} max={0.60} step={0.01} onChange={(v) => handleReframeChange("min_area_ratio_to_max", v)} description={REFRAME_SLIDER_META.min_area_ratio_to_max.description} tooltip={REFRAME_SLIDER_META.min_area_ratio_to_max.tooltip} />
                    <RangeSlider label="Min Frame Ratio (track persistence)" value={reframeTuning.min_frame_ratio} min={0.05} max={0.50} step={0.01} onChange={(v) => handleReframeChange("min_frame_ratio", v)} description={REFRAME_SLIDER_META.min_frame_ratio.description} tooltip={REFRAME_SLIDER_META.min_frame_ratio.tooltip} />
                    <RangeSlider label="Ghost IoU Threshold (duplicate overlap)" value={reframeTuning.ghost_iou_threshold} min={0.10} max={0.60} step={0.01} onChange={(v) => handleReframeChange("ghost_iou_threshold", v)} description={REFRAME_SLIDER_META.ghost_iou_threshold.description} tooltip={REFRAME_SLIDER_META.ghost_iou_threshold.tooltip} />
                    <RangeSlider label="Ghost Center Dist Ratio" value={reframeTuning.ghost_center_dist_ratio} min={0.02} max={0.30} step={0.01} onChange={(v) => handleReframeChange("ghost_center_dist_ratio", v)} description={REFRAME_SLIDER_META.ghost_center_dist_ratio.description} tooltip={REFRAME_SLIDER_META.ghost_center_dist_ratio.tooltip} />
                    <RangeSlider label="Ghost Center Dist Broad" value={reframeTuning.ghost_center_dist_broad} min={0.05} max={0.50} step={0.01} onChange={(v) => handleReframeChange("ghost_center_dist_broad", v)} description={REFRAME_SLIDER_META.ghost_center_dist_broad.description} tooltip={REFRAME_SLIDER_META.ghost_center_dist_broad.tooltip} />
                    <RangeSlider label="Min Pair Size Ratio (big+small face pairing)" value={reframeTuning.min_pair_size_ratio} min={0.05} max={0.50} step={0.01} onChange={(v) => handleReframeChange("min_pair_size_ratio", v)} description={REFRAME_SLIDER_META.min_pair_size_ratio.description} tooltip={REFRAME_SLIDER_META.min_pair_size_ratio.tooltip} />
                  </div>
                </Card>

              </div>
              {/* RIGHT: Preview panel (col-8) */}
              <div className="lg:col-span-8 order-1 lg:order-2">
                <ImagePreviewPanel
                  reframeTuning={reframeTuning}
                  aspectRatio={aspectRatio}
                  onAspectRatioChange={setAspectRatio}
                />
              </div>
            </div>
          </div>
        )}

        {tab === "hyperframes" && (
          <div className="max-w-4xl space-y-5">
            {/* Scope info card */}
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  {isSuperadmin
                    ? "Katalog Template HyperFrames Hook & Polish (dapat dipilih langsung saat generate video)."
                    : "Pilihan template HyperFrames Hook & Polish untuk video klip akun Anda."}
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">
                {isSuperadmin ? "Global Template Catalog" : "Studio Style Presets"}
              </Badge>
            </div>

            {/* Master Controls Card */}
            <Card className="p-5 space-y-4 border-violet-500/20 bg-zinc-950/70">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-violet-400" />
                    HyperFrames Hook &amp; Polish Layer
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    Render kartu topik/hook dinamis berbasis HTML5/CSS headless di posisi aman atas (tidak menabrak subtitle).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={cn("text-xs font-bold px-2 py-0.5 rounded", hfConfig.enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-500")}>
                    {hfConfig.enabled ? "ACTIVE" : "DISABLED"}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-800/60 grid grid-cols-1 md:grid-cols-3 gap-4">
                <FeatureToggle
                  icon={<Zap className="h-3.5 w-3.5" />}
                  label="Enable HyperFrames"
                  desc="Aktifkan layer hook & topic polish"
                  active={hfConfig.enabled}
                  onToggle={() => handleHfChange("enabled", !hfConfig.enabled)}
                />

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Selection Mode</label>
                  <div className="grid grid-cols-2 gap-1.5 bg-zinc-900/80 p-1 rounded-lg border border-zinc-800">
                    <button
                      type="button"
                      onClick={() => handleHfChange("mode", "auto")}
                      className={cn(
                        "py-1.5 px-2 text-xs font-medium rounded-md transition-all text-center flex items-center justify-center gap-1.5",
                        hfConfig.mode === "auto"
                          ? "bg-violet-600 text-white font-bold shadow-md shadow-violet-600/30"
                          : "text-zinc-400 hover:text-zinc-200"
                      )}
                    >
                      <Bot className="w-3.5 h-3.5" />
                      AI Auto
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHfChange("mode", "manual")}
                      className={cn(
                        "py-1.5 px-2 text-xs font-medium rounded-md transition-all text-center flex items-center justify-center gap-1.5",
                        hfConfig.mode === "manual"
                          ? "bg-violet-600 text-white font-bold shadow-md shadow-violet-600/30"
                          : "text-zinc-400 hover:text-zinc-200"
                      )}
                    >
                      <Palette className="w-3.5 h-3.5" />
                      Spesifik
                    </button>
                  </div>
                  <p className="text-[10px] text-zinc-500 mt-0.5">
                    {hfConfig.mode === "auto"
                      ? "AI otomatis merotasi 12+ style per klip agar bervariasi."
                      : "Gunakan 1 template yang Anda pilih di bawah untuk semua klip."}
                  </p>
                </div>

                <Select
                  label="Safe Zone Placement"
                  value={hfConfig.position || "safe_upper"}
                  onChange={(e) => handleHfChange("position", e.target.value)}
                  options={[
                    { value: "safe_upper", label: "Safe Upper Area (Recommended)" },
                    { value: "top", label: "Top Screen Banner" },
                    { value: "floating_badge", label: "Top-Left Floating Badge" },
                  ]}
                />
              </div>
            </Card>

            {/* Style Catalogue Grid */}
            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                    Koleksi Visual Styles (12+ Hook &amp; Polish Designs)
                  </h3>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Klik salah satu kartu untuk memilih template spesifik atau melihat estetika desainnya.
                  </p>
                </div>
                {hfConfig.mode === "auto" && (
                  <span className="text-[10px] bg-violet-500/20 text-violet-300 font-semibold px-2.5 py-1 rounded-full border border-violet-500/30">
                    Mode Auto Aktif: Semua style akan dirotasi otomatis
                  </span>
                )}
              </div>

              {(() => {
                const catalogueItems = hfCatalogue.length > 0 ? hfCatalogue : [
                  // ── Page 1: Premier Hero Styles (User Top 6) ──
                  { id: "hook_cyber_hud", name: "Cyberpunk Tech HUD", design: "cyber-hud", accent: "#00F0FF", description: "Tech HUD digital box dengan aksen neon cyan & bracket cyberpunk" },
                  { id: "hook_floating_badge", name: "Top Floating Badge", design: "floating-badge", accent: "#10B981", description: "Badge melayang di sudut atas dengan beacon live pulse & list neon" },
                  { id: "hook_kinetic_split", name: "Kinetic Duotone Split", design: "kinetic-split", accent: "#FF6B00", description: "Panel terbelah oranye-hitam dinamis dengan nomor indeks kinetik" },
                  { id: "hook_electric_surge", name: "Electric Plasma Shockwave", design: "electric-surge", accent: "#818CF8", description: "Shockwave plasma nebula elektrik dengan aksen petir & laser glow" },
                  { id: "hook_glass_minimal", name: "Frosted Glassmorphism", design: "glass-minimal", accent: "#A78BFA", description: "Kartu transparan frosted glass Apple-grade dengan efek blur & glow halus" },
                  { id: "hook_editorial_pill", name: "Editorial Minimal Pill", design: "editorial-pill", accent: "#E2E8F0", description: "Kapsul obsidian hitam matte dengan dot emas & tipografi editorial" },

                  // ── Page 2: High-Converting & Cinematic ──
                  { id: "hook_breaking_news", name: "Breaking News Live", design: "breaking-news", accent: "#EF4444", description: "Banner merah bold dengan badge LIVE UPDATE berkedip" },
                  { id: "hook_luxury_noir", name: "Luxury Obsidian & Gold", design: "luxury-noir", accent: "#D4AF37", description: "Kartu hitam obsidian pekat dengan list emas sampanye mewah" },
                  { id: "hook_retro_synth", name: "80s Retro Synthwave", design: "retro-synth", accent: "#F43F5E", description: "Estetika synthwave retro 80-an dengan tabung neon ungu-pink" },
                  { id: "hook_chromatic_gate_v2", name: "Chromatic Gate Y2K", design: "chromatic-gate", accent: "#FF2E88", description: "Gerbang chromatic tajam dengan glitch RGB & sudut brutalist" },
                  { id: "hook_gradient_aura", name: "Gradient Aura Mesh", design: "gradient-aura", accent: "#38BDF8", description: "Cahaya aura mesh gradasi multi-warna halus di sekitar teks" },
                  { id: "hook_warning_hazard", name: "Warning Industrial Hazard", design: "warning-hazard", accent: "#F59E0B", description: "Pita hazard striping dengan badge critical notice" },

                  // ── Page 3: Creative Technical & Sci-Fi ──
                  { id: "hook_orbit_stamp_v2", name: "Orbit Stamp Seal", design: "orbit-stamp", accent: "#8B5CF6", description: "Cap lingkaran orbit berputar futuristik tanda autentik" },
                  { id: "hook_pixel_ticker_v2", name: "Arcade Pixel Ticker", design: "pixel-ticker", accent: "#F7FF58", description: "Pixel ticker kuning retro dengan grid dot arcade" },
                  { id: "hook_blueprint_v2", name: "Blueprint Arch Reveal", design: "blueprint-reveal", accent: "#52C7FF", description: "Sketsa blueprint biru arsitektural terukur" },
                  { id: "hook_comic_pop", name: "Comic Pop Burst", design: "comic-pop", accent: "#FACC15", description: "Badge komik miring bold kuning dengan aksen halftone pop-art" },
                  { id: "hook_hologram_scan", name: "Sci-Fi Hologram Scanner", design: "hologram-scan", accent: "#06B6D4", description: "Data feed holographic sci-fi dengan scanline vertikal" },
                  { id: "hook_cinema_tape", name: "Caution Stencil Tape", design: "cinema-tape", accent: "#EAB308", description: "Pita peringatan diagonal kuning-hitam dengan font stencil industrial" },
                ];

                const PAGE_SIZE = 6;
                const totalPages = Math.ceil(catalogueItems.length / PAGE_SIZE) || 1;
                const currentPage = Math.min(Math.max(1, hfCataloguePage), totalPages);
                const startIndex = (currentPage - 1) * PAGE_SIZE;
                const visibleCatalogue = catalogueItems.slice(startIndex, startIndex + PAGE_SIZE);

                return (
                  <div className="space-y-4">
                    {/* 2 lines x 3 grid items = 6 items */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {visibleCatalogue.map((item: any) => {
                        const isSelected = hfConfig.default_template === item.id;
                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              handleHfChange("default_template", item.id);
                              handleHfChange("mode", "manual");
                              toast.success(`Template set to "${item.name}"`);
                            }}
                            className={cn(
                              "group relative cursor-pointer rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-3 text-left overflow-hidden",
                              isSelected
                                ? "border-violet-500 bg-violet-950/30 shadow-lg shadow-violet-500/10 ring-1 ring-violet-500/50"
                                : "border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700 hover:bg-zinc-900/60"
                            )}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-3 h-3 rounded-full shrink-0 shadow-sm"
                                    style={{ backgroundColor: item.accent || "#a78bfa" }}
                                  />
                                  <span className="font-bold text-xs text-zinc-100 group-hover:text-white transition-colors truncate">
                                    {item.name}
                                  </span>
                                </div>
                                {isSelected && (
                                  <span className="flex items-center gap-1 text-[9px] font-bold bg-violet-600 text-white px-1.5 py-0.5 rounded uppercase shrink-0">
                                    <Check className="h-2.5 w-2.5" /> Selected
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                                {item.description || "Gaya animasi hook visual profesional."}
                              </p>
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-zinc-800/50 text-[10px] text-zinc-500">
                              <span className="font-mono text-zinc-500">{item.design}</span>
                              <span
                                className="font-mono font-semibold"
                                style={{ color: item.accent || "#a78bfa" }}
                              >
                                {item.accent}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between pt-3 mt-2 border-t border-zinc-800/70">
                        <span className="text-xs text-zinc-400">
                          Halaman <strong className="text-zinc-200">{currentPage}</strong> dari <strong className="text-zinc-200">{totalPages}</strong> ({catalogueItems.length} styles total)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={currentPage === 1}
                            onClick={() => setHfCataloguePage(Math.max(1, currentPage - 1))}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-zinc-800 transition-colors"
                          >
                            Prev
                          </button>
                          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setHfCataloguePage(p)}
                              className={cn(
                                "w-7 h-7 text-xs font-bold rounded-lg transition-colors",
                                currentPage === p
                                  ? "bg-violet-600 text-white shadow-sm"
                                  : "border border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:text-white hover:bg-zinc-800"
                              )}
                            >
                              {p}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={currentPage === totalPages}
                            onClick={() => setHfCataloguePage(Math.min(totalPages, currentPage + 1))}
                            className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-zinc-800 transition-colors"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </Card>
          </div>
        )}

        {tab === "object" && (
          <div className="max-w-2xl space-y-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Palette className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  {isSuperadmin
                    ? "Pengaturan Top Image & Watermark Branding Global (default untuk seluruh server)."
                    : "Pengaturan Top Image & Watermark Branding untuk video akun Anda."}
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">
                {isSuperadmin ? "Global Defaults (Superadmin)" : "Personal Workspace"}
              </Badge>
            </div>

            <Card className="p-4">
              <p className="text-[11px] text-zinc-400 mb-3">
                Entity card and branding layer baked into video before subtitle overlays.
              </p>
              <div className="space-y-3">
                <FeatureToggle
                  icon={<Sparkles className="h-3.5 w-3.5" />}
                  label="Enable Object Overlay"
                  desc="AI entities → stock photo card + label"
                  active={objectOverlay.enabled}
                  onToggle={() => handleObjectChange("enabled", !objectOverlay.enabled)}
                />
                <FeatureToggle
                  icon={<Film className="h-3.5 w-3.5" />}
                  label="Show Label"
                  desc="Text under image card"
                  active={objectOverlay.show_label}
                  onToggle={() => handleObjectChange("show_label", !objectOverlay.show_label)}
                />
                <RangeSlider label="Max per clip" value={objectOverlay.max_per_clip} min={0} max={6} step={1} onChange={(v) => handleObjectChange("max_per_clip", v)} />
                <RangeSlider label="Box size ratio" value={objectOverlay.box_size_ratio} min={0.12} max={0.55} step={0.01} onChange={(v) => handleObjectChange("box_size_ratio", v)} />
                <RangeSlider label="Corner radius" value={objectOverlay.corner_radius} min={0} max={40} step={1} onChange={(v) => handleObjectChange("corner_radius", v)} />
                <RangeSlider label="Duration (sec)" value={objectOverlay.duration_sec} min={1} max={5} step={0.1} onChange={(v) => handleObjectChange("duration_sec", v)} />
                <RangeSlider label="Margin ratio" value={objectOverlay.margin_ratio} min={0.01} max={0.12} step={0.01} onChange={(v) => handleObjectChange("margin_ratio", v)} />
                <RangeSlider label="Font scale" value={objectOverlay.font_scale} min={0.3} max={1.2} step={0.05} onChange={(v) => handleObjectChange("font_scale", v)} />
                <RangeSlider label="Opacity" value={objectOverlay.opacity} min={0.3} max={1} step={0.05} onChange={(v) => handleObjectChange("opacity", v)} />
                <RangeSlider label="Min relevance" value={objectOverlay.min_relevance} min={0.1} max={0.9} step={0.05} onChange={(v) => handleObjectChange("min_relevance", v)} />
                <Select
                  label="Position"
                  value={objectOverlay.position}
                  onChange={(e) => handleObjectChange("position", e.target.value)}
                  options={[
                    { value: "auto", label: "Dynamic Auto (Speaker Avoidance)" },
                    { value: "top_left", label: "Top Left" },
                    { value: "top_right", label: "Top Right" },
                    { value: "center_left", label: "Center Left" },
                    { value: "center_right", label: "Center Right" },
                    { value: "bottom_left", label: "Bottom Left" },
                    { value: "bottom_right", label: "Bottom Right" },
                  ]}
                />
                <Select
                  label="Animation"
                  value={objectOverlay.animation}
                  onChange={(e) => handleObjectChange("animation", e.target.value)}
                  options={[
                    { value: "slide_right", label: "Slide right" },
                    { value: "slide_left", label: "Slide left" },
                    { value: "slide_down", label: "Slide down" },
                    { value: "slide_up", label: "Slide up" },
                    { value: "fade", label: "Fade" },
                    { value: "pop", label: "Pop" },
                  ]}
                />
                <Input label="Text color (R,G,B)" value={objectOverlay.text_color} onChange={(e) => handleObjectChange("text_color", e.target.value)} />
                <Input label="BG color (R,G,B)" value={objectOverlay.bg_color} onChange={(e) => handleObjectChange("bg_color", e.target.value)} />
                <Input label="Border color (R,G,B)" value={objectOverlay.border_color} onChange={(e) => handleObjectChange("border_color", e.target.value)} />
              </div>
            </Card>
          </div>
        )}

        {tab === "users" && isSuperadmin && (
          <div className="space-y-4">
            <RbacManager />
          </div>
        )}

        {tab === "models" && isSuperadmin && (
          <div className="max-w-4xl space-y-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <BrainCircuit className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  Monitoring status LLM model 9Router dan latensi benchmark.
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">Superadmin Access</Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Left: Model Settings Form */}
            <div className="lg:col-span-2 space-y-4">
              <Card className="p-4">
                <div className="flex items-center gap-2 mb-4">
                  <BrainCircuit className="h-4 w-4 text-violet-400" />
                  <h3 className="text-sm font-semibold text-zinc-100">9router Model Configuration</h3>
                </div>
                <p className="text-[11px] text-zinc-500 mb-4">
                  Pengaturan model AI yang digunakan pipeline. Perubahan berlaku langsung setelah Save — tidak perlu restart server.
                </p>
                {isLoadingModelSettings ? (
                  <div className="flex items-center justify-center py-8">
                    <RefreshCw className="h-5 w-5 text-zinc-600 animate-spin" />
                    <span className="ml-2 text-xs text-zinc-500">Loading model settings...</span>
                  </div>
                ) : modelSettings.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-[11px] text-zinc-600">Tidak ada model settings. Pastikan backend running dan migration sudah dijalankan.</p>
                  </div>
                ) : (
                <div className="space-y-3">
                  {modelSettings.map((s) => (
                    <div key={s.key}>
                      <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                        {s.key}
                        {s.description && <span className="ml-2 text-zinc-600 font-normal">— {s.description}</span>}
                      </label>
                      <input
                        type={s.key.includes("API_KEY") ? "password" : "text"}
                        value={modelEdits[s.key] ?? ""}
                        onChange={(e) => setModelEdits((p) => ({ ...p, [s.key]: e.target.value }))}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:border-violet-500 focus:outline-none transition-colors"
                        placeholder={s.key === "NINE_ROUTER_BASE_URL" ? "http://100.64.5.96:20128/v1" : s.key}
                      />
                      {s.updated_at && (
                        <p className="text-[9px] text-zinc-700 mt-0.5">Updated: {new Date(s.updated_at).toLocaleString()}</p>
                      )}
                    </div>
                  ))}
                </div>
                )}
              </Card>

              {/* Available Models from 9router */}
              <Card className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-zinc-200">Available Models (from 9router)</h3>
                  <div className="flex items-center gap-1.5">
                    <Button onClick={handleTestAllModels} loading={isTestingAll} size="sm" variant="outline" icon={<RefreshCw className="h-3 w-3" />}>
                      Test All
                    </Button>
                    <Button onClick={handleFetchAvailableModels} loading={isLoadingModels} size="sm" variant="outline" icon={<RefreshCw className="h-3 w-3" />}>
                      Refresh
                    </Button>
                  </div>
                </div>
                {availableModels.length > 0 && (
                  <div className="space-y-2 mb-3">
                    <div className="relative">
                      <input
                        type="text"
                        placeholder="Cari model atau combo (mis. CliperHub, groq, gemini)..."
                        value={modelSearch}
                        onChange={(e) => setModelSearch(e.target.value)}
                        className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 pl-3 pr-8 py-2 text-xs text-zinc-200 placeholder-zinc-600 focus:border-violet-500 focus:outline-none transition-colors"
                      />
                      {modelSearch && (
                        <button
                          type="button"
                          onClick={() => setModelSearch("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                          aria-label="Clear search"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {/* Quick filter for Combos vs All models */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] text-zinc-500 font-medium">Tipe:</span>
                      <button
                        type="button"
                        onClick={() => setModelFilterType("all")}
                        className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-medium border transition-colors",
                          modelFilterType === "all"
                            ? "bg-violet-600 border-violet-500 text-white"
                            : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        )}
                      >
                        Semua ({availableModels.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setModelFilterType("combos")}
                        className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-medium border transition-colors",
                          modelFilterType === "combos"
                            ? "bg-fuchsia-600 border-fuchsia-500 text-white"
                            : "bg-zinc-900 border-zinc-800 text-fuchsia-400 hover:text-fuchsia-300"
                        )}
                      >
                        Combos Only ({availableModels.filter((m) => m.owned_by === "combo" || m.id.toLowerCase().includes("cliper")).length})
                      </button>
                    </div>
                  </div>
                )}
                {availableModels.length > 0 ? (() => {
                  const filtered = availableModels.filter((m) => {
                    const isCombo = m.owned_by === "combo" || m.id.toLowerCase().includes("cliper");
                    if (modelFilterType === "combos" && !isCombo) return false;
                    const q = modelSearch.trim().toLowerCase();
                    if (!q) return true;
                    return m.id.toLowerCase().includes(q) || (m.owned_by || "").toLowerCase().includes(q);
                  });
                  return (
                    <>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[9px] text-zinc-600">
                          {filtered.length}/{availableModels.length} model
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                        {filtered.map((m) => {
                          const isDefault = modelEdits["NINE_ROUTER_MODEL"] === m.id;
                          const isPass1 = modelEdits["NINE_ROUTER_PASS1_MODEL"] === m.id || modelEdits["NINE_ROUTER_MODEL_PASS1"] === m.id;
                          const isPass2 = modelEdits["NINE_ROUTER_PASS2_MODEL"] === m.id || modelEdits["NINE_ROUTER_MODEL_PASS2"] === m.id;
                          const isAiLayer = modelEdits["NINE_ROUTER_AI_LAYER_MODEL"] === m.id || modelEdits["NINE_ROUTER_MODEL_AI_LAYER"] === m.id;
                          const isAssigned = isDefault || isPass1 || isPass2 || isAiLayer;
                          const isCombo = m.owned_by === "combo" || m.id.toLowerCase().includes("cliper");

                          return (
                            <div
                              key={m.id}
                              className={cn(
                                "group flex flex-col gap-1.5 rounded-lg border p-2.5 text-xs transition-all",
                                isAssigned
                                  ? "border-violet-500/60 bg-violet-500/[0.08]"
                                  : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                              )}
                            >
                              <div className="flex items-start justify-between gap-1.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-zinc-100 truncate block">{m.id}</span>
                                    {isCombo && <span className="rounded bg-fuchsia-500/20 border border-fuchsia-500/30 px-1.5 py-0.2 text-[8px] font-bold text-fuchsia-300 uppercase">Combo</span>}
                                    {isDefault && <span className="rounded bg-violet-500/20 px-1.5 py-0.2 text-[8px] font-bold text-violet-300 uppercase">Default</span>}
                                    {isPass1 && <span className="rounded bg-blue-500/20 px-1.5 py-0.2 text-[8px] font-bold text-blue-300 uppercase">Pass 1</span>}
                                    {isPass2 && <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[8px] font-bold text-emerald-300 uppercase">Pass 2</span>}
                                    {isAiLayer && <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[8px] font-bold text-amber-300 uppercase">AI Layer</span>}
                                  </div>
                                  {m.owned_by && <span className="text-zinc-500 text-[10px] truncate block mt-0.5">{m.owned_by}</span>}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleTestAvailableModel(m.id)}
                                  disabled={testingModelId !== null}
                                  title={`Test model ${m.id}`}
                                  className={cn(
                                    "shrink-0 flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors",
                                    testingModelId === m.id
                                      ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                                      : "border-zinc-700/60 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-300",
                                    testingModelId !== null && testingModelId !== m.id && "opacity-40 cursor-not-allowed"
                                  )}
                                >
                                  {testingModelId === m.id ? (
                                    <RefreshCw className="h-3 w-3 animate-spin text-amber-400" />
                                  ) : (
                                    <Zap className="h-3 w-3 text-amber-400" />
                                  )}
                                  Test
                                </button>
                              </div>

                              {/* Quick Role Assignment Buttons */}
                              <div className="flex items-center gap-1 pt-1 border-t border-zinc-800/60 flex-wrap">
                                <span className="text-[9px] text-zinc-500 mr-1">Set as:</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModelEdits((p) => ({ ...p, NINE_ROUTER_MODEL: m.id }));
                                    toast.success(`"${m.id}" set as Default model`);
                                  }}
                                  className={cn(
                                    "px-1.5 py-0.5 text-[9px] rounded font-medium transition-colors",
                                    isDefault ? "bg-violet-600 text-white font-bold" : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
                                  )}
                                >
                                  Default
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModelEdits((p) => ({ ...p, NINE_ROUTER_PASS1_MODEL: m.id, NINE_ROUTER_MODEL_PASS1: m.id }));
                                    toast.success(`"${m.id}" set as Pass 1 model`);
                                  }}
                                  className={cn(
                                    "px-1.5 py-0.5 text-[9px] rounded font-medium transition-colors",
                                    isPass1 ? "bg-blue-600 text-white font-bold" : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
                                  )}
                                >
                                  Pass 1
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModelEdits((p) => ({ ...p, NINE_ROUTER_PASS2_MODEL: m.id, NINE_ROUTER_MODEL_PASS2: m.id }));
                                    toast.success(`"${m.id}" set as Pass 2 model`);
                                  }}
                                  className={cn(
                                    "px-1.5 py-0.5 text-[9px] rounded font-medium transition-colors",
                                    isPass2 ? "bg-emerald-600 text-white font-bold" : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
                                  )}
                                >
                                  Pass 2
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setModelEdits((p) => ({ ...p, NINE_ROUTER_AI_LAYER_MODEL: m.id, NINE_ROUTER_MODEL_AI_LAYER: m.id }));
                                    toast.success(`"${m.id}" set as AI Layer model`);
                                  }}
                                  className={cn(
                                    "px-1.5 py-0.5 text-[9px] rounded font-medium transition-colors",
                                    isAiLayer ? "bg-amber-600 text-white font-bold" : "bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200"
                                  )}
                                >
                                  AI Layer
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {filtered.length === 0 && (
                        <p className="text-[11px] text-zinc-600">Tidak ada model yang cocok dengan "{modelSearch}".</p>
                      )}
                    </>
                  );
                })() : (
                  <p className="text-[11px] text-zinc-600">Klik Refresh untuk melihat model tersedia di 9router.</p>
                )}
              </Card>
            </div>

            {/* Right: Test Result */}
            <div className="space-y-4">
              <Card className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Zap className="h-4 w-4 text-amber-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Test Result</h3>
                </div>
                {modelTestResult ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      {modelTestResult.success ? (
                        <Badge variant="success" dot>Connected</Badge>
                      ) : (
                        <Badge variant="error" dot>Failed</Badge>
                      )}
                      {modelTestResult.latency_hint && (
                        <span className="text-[10px] text-zinc-500">{modelTestResult.latency_hint}</span>
                      )}
                    </div>
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                      <p className="text-[10px] text-zinc-500 mb-1">Model: {modelTestResult.model}</p>
                      <p className="text-[10px] text-zinc-500 mb-2">URL: {modelTestResult.base_url}</p>
                      {modelTestResult.response && (
                        <div className="border-t border-zinc-800 pt-2 mt-2">
                          <p className="text-[10px] text-zinc-500 mb-1">Response:</p>
                          <p className="text-xs text-zinc-300">{modelTestResult.response}</p>
                        </div>
                      )}
                      {modelTestResult.error && (
                        <div className="border-t border-zinc-800 pt-2 mt-2">
                          <p className="text-[10px] text-red-400">{modelTestResult.error}</p>
                        </div>
                      )}
                      {modelTestResult.usage && (
                        <div className="border-t border-zinc-800 pt-2 mt-2">
                          <p className="text-[10px] text-zinc-600">
                            Tokens: {modelTestResult.usage.prompt_tokens || 0} in / {modelTestResult.usage.completion_tokens || 0} out
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-zinc-700 bg-zinc-950/40 p-6 text-center">
                    <Zap className="h-6 w-6 text-zinc-700 mx-auto mb-2" />
                    <p className="text-[11px] text-zinc-500">Klik "Test Model" untuk cek koneksi</p>
                    <p className="text-[10px] text-zinc-700 mt-1">Mengirim prompt sederhana ke model aktif</p>
                  </div>
                )}
              </Card>

              <Card className="p-4">
                <h3 className="text-xs font-semibold text-zinc-200 mb-2">Catatan</h3>
                <ul className="space-y-1.5 text-[11px] text-zinc-500">
                  <li>• Setting disimpan di DB, bukan .env</li>
                  <li>• Perubahan model langsung aktif tanpa restart</li>
                  <li>• Gunakan Test untuk validasi sebelum Save</li>
                  <li>• PASS1 = transcript analysis, PASS2 = highlight</li>
                  <li>• AI_LAYER = text emphasis generation</li>
                </ul>
              </Card>

              {/* Test All Models Results */}
              <Card className="p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Server className="h-4 w-4 text-blue-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">All Models Status</h3>
                </div>
                {testAllResults?.success && testAllResults?.results ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 mb-3">
                      <Badge variant="success" size="sm">{testAllResults.ok} Active</Badge>
                      {testAllResults.failed > 0 && <Badge variant="error" size="sm">{testAllResults.failed} Failed</Badge>}
                      <span className="text-[10px] text-zinc-600">{testAllResults.total} total</span>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {(testAllResults.results || []).map((r: any) => (
                        <div key={r.model} className={cn(
                          "flex items-center justify-between px-2 py-1.5 rounded text-[11px] border",
                          r.status === "ok" ? "border-emerald-900/40 bg-emerald-950/20" : "border-red-900/40 bg-red-950/20"
                        )}>
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={r.status === "ok" ? "text-emerald-400" : "text-red-400"}>
                              {r.status === "ok" ? <CheckCircle2 className="inline w-3.5 h-3.5" /> : <XCircle className="inline w-3.5 h-3.5" />}
                            </span>
                            <span className="text-zinc-300 truncate font-mono">{r.model}</span>
                          </div>
                          <span className="text-[10px] text-zinc-600 shrink-0 ml-2">
                            {r.latency || (r.error ? r.error.slice(0, 20) : "")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : testAllResults?.error ? (
                  <p className="text-[11px] text-red-400">{testAllResults.error}</p>
                ) : (
                  <p className="text-[11px] text-zinc-600">Klik "Test All" untuk cek semua model sekaligus.</p>
                )}
              </Card>
            </div>
          </div>
          </div>
        )}

        {tab === "telegram" && isSuperadmin && (
          <div className="max-w-5xl space-y-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Bot className="h-4 w-4 text-violet-400 shrink-0" />
                <span className="text-zinc-300">
                  Konfigurasi Bot Telegram @AutoCliperBot, routing webhook/polling, serta scheduler social media auto-posting.
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">Superadmin Access</Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left Column: Configuration & Triggers */}
            <div className="space-y-4">
              {/* Integration Status & Master Switch */}
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "h-9 w-9 rounded-lg flex items-center justify-center transition-colors",
                      telegramSettings.is_enabled ? "bg-emerald-500/10 text-emerald-400" : "bg-zinc-800 text-zinc-500"
                    )}>
                      <Bot className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-zinc-100">Telegram Bot Integration</h3>
                        <Badge variant={telegramSettings.is_enabled ? "success" : "default"} size="sm">
                          {telegramSettings.is_enabled ? "Active" : "Disabled"}
                        </Badge>
                        {telegramSettings.bot_username && (
                          <Badge variant="default" size="sm">
                            @{telegramSettings.bot_username}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Kirim notifikasi rendering video, klip MP4, dan kendalikan bot via Hermes agent.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTelegramSettings((p) => ({ ...p, is_enabled: !p.is_enabled }))}
                    className={cn(
                      "shrink-0 w-11 h-6 rounded-full relative transition-colors cursor-pointer",
                      telegramSettings.is_enabled ? "bg-emerald-600" : "bg-zinc-700"
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform",
                        telegramSettings.is_enabled && "translate-x-5"
                      )}
                    />
                  </button>
                </div>
              </Card>

              {/* Bot Credentials & Target IDs */}
              <Card className="p-4 space-y-3">
                <div className="flex items-center gap-2 mb-1">
                  <Key className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Bot Credentials &amp; Targets</h3>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Bot Token (dari @BotFather)</label>
                  <div className="relative">
                    <input
                      type={showBotToken ? "text" : "password"}
                      value={telegramSettings.bot_token}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, bot_token: e.target.value }))}
                      placeholder="1234567890:ABCdefGHIjklMNO..."
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none pr-9"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBotToken(!showBotToken)}
                      className="absolute right-2.5 top-2.5 text-zinc-500 hover:text-zinc-300"
                    >
                      {showBotToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">Personal Chat ID</label>
                    <input
                      type="text"
                      value={telegramSettings.chat_id}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, chat_id: e.target.value }))}
                      placeholder="123456789"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">Group ID (diawali -100)</label>
                    <input
                      type="text"
                      value={telegramSettings.group_id}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, group_id: e.target.value }))}
                      placeholder="-1001234567890"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">Channel ID (diawali -100)</label>
                    <input
                      type="text"
                      value={telegramSettings.channel_id}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, channel_id: e.target.value }))}
                      placeholder="-1009876543210"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">Topic / Thread ID (Opsional)</label>
                    <input
                      type="text"
                      value={telegramSettings.topic_id}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, topic_id: e.target.value }))}
                      placeholder="123 (untuk supergroup topic)"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Broadcast Target</label>
                  <Select
                    value={telegramSettings.notify_target}
                    onChange={(e) => setTelegramSettings((p) => ({ ...p, notify_target: e.target.value }))}
                    options={[
                      { value: "all", label: "Kirim ke Semua Target yang Dikonfigurasi" },
                      { value: "chat", label: "Hanya Chat ID Personal" },
                      { value: "group", label: "Hanya Group ID" },
                      { value: "channel", label: "Hanya Channel ID" },
                    ]}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Allowed User IDs (Hermes Bot Access)</label>
                  <input
                    type="text"
                    value={telegramSettings.allowed_users}
                    onChange={(e) => setTelegramSettings((p) => ({ ...p, allowed_users: e.target.value }))}
                    placeholder="123456789, 987654321 (pisah koma)"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-zinc-600 mt-1">Kosongkan jika bot boleh diakses oleh siapa saja yang memiliki akses bot.</p>
                </div>
              </Card>

              {/* Notification & Media Delivery Settings */}
              <Card className="p-4 space-y-2">
                <div className="flex items-center gap-2 mb-2">
                  <Bell className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Notification &amp; Delivery Triggers</h3>
                </div>

                <FeatureToggle
                  icon={<Zap className="h-3.5 w-3.5" />}
                  label="Notifikasi Job Dimulai"
                  desc="Kirim pesan status saat video mulai diproses"
                  active={telegramSettings.notify_on_job_start}
                  onToggle={() => setTelegramSettings((p) => ({ ...p, notify_on_job_start: !p.notify_on_job_start }))}
                />

                <FeatureToggle
                  icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                  label="Notifikasi Job Selesai"
                  desc="Kirim rangkuman klip dan skor viralitas saat rendering selesai"
                  active={telegramSettings.notify_on_job_complete}
                  onToggle={() => setTelegramSettings((p) => ({ ...p, notify_on_job_complete: !p.notify_on_job_complete }))}
                />

                <FeatureToggle
                  icon={<AlertTriangle className="h-3.5 w-3.5" />}
                  label="Notifikasi Job Gagal"
                  desc="Kirim peringatan error jika proses clipping/render mengalami kegagalan"
                  active={telegramSettings.notify_on_job_failed}
                  onToggle={() => setTelegramSettings((p) => ({ ...p, notify_on_job_failed: !p.notify_on_job_failed }))}
                />

                <FeatureToggle
                  icon={<Video className="h-3.5 w-3.5" />}
                  label="Kirim File Video MP4 Langsung"
                  desc="Upload video klip 9:16 langsung ke Telegram (maks 50MB per video)"
                  active={telegramSettings.send_video_files}
                  onToggle={() => setTelegramSettings((p) => ({ ...p, send_video_files: !p.send_video_files }))}
                />

                <FeatureToggle
                  icon={<Film className="h-3.5 w-3.5" />}
                  label="Sertakan Hashtag &amp; Caption AI"
                  desc="Tambahkan tag #fyp #viral dan hook title pada caption video"
                  active={telegramSettings.include_hashtags}
                  onToggle={() => setTelegramSettings((p) => ({ ...p, include_hashtags: !p.include_hashtags }))}
                />
              </Card>

              {/* AI Auto-Post to Social Media */}
              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Send className="h-4 w-4 text-emerald-400" />
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-xs font-semibold text-zinc-200">AI Auto-Post ke Media Sosial</h3>
                        <Badge variant={telegramSettings.auto_post_social ? "success" : "default"} size="sm">
                          {telegramSettings.auto_post_social ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTelegramSettings((p) => ({ ...p, auto_post_social: !p.auto_post_social }))}
                    className={cn(
                      "shrink-0 w-8 h-4 rounded-full relative transition-colors cursor-pointer",
                      telegramSettings.auto_post_social ? "bg-emerald-600" : "bg-zinc-700"
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white transition-transform",
                        telegramSettings.auto_post_social && "translate-x-4"
                      )}
                    />
                  </button>
                </div>

                <p className="text-[11px] text-zinc-500">
                  Secara otomatis menjadwalkan dan memposting setiap klip video ke akun sosial media terpilih menggunakan jam tayang cerdas (AI Peak-Hour Scheduling).
                </p>

                {/* Target Platforms Selector */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-zinc-400">Platform Target:</label>
                    <span className="text-[10px] text-zinc-500">
                      {telegramSocialAccounts.length} akun terhubung
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {[
                      { code: "tiktok", name: "TikTok" },
                      { code: "instagram", name: "Instagram" },
                      { code: "youtube", name: "YouTube Shorts" },
                      { code: "facebook", name: "Facebook" },
                      { code: "threads", name: "Threads" },
                      { code: "linkedin", name: "LinkedIn" },
                    ].map((plat) => {
                      const currentList = telegramSettings.auto_post_platforms
                        ? telegramSettings.auto_post_platforms.split(",").map((p) => p.trim().toLowerCase())
                        : [];
                      const isSelected = currentList.includes(plat.code);
                      const matchingAccounts = telegramSocialAccounts.filter(
                        (a) => a.platform?.toLowerCase() === plat.code
                      );
                      const hasAccount = matchingAccounts.length > 0;

                      return (
                        <button
                          key={plat.code}
                          type="button"
                          onClick={() => {
                            let updated: string[];
                            if (isSelected) {
                              updated = currentList.filter((p) => p !== plat.code);
                            } else {
                              updated = [...currentList, plat.code];
                            }
                            setTelegramSettings((p) => ({ ...p, auto_post_platforms: updated.join(",") }));
                          }}
                          className={cn(
                            "flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all text-left",
                            isSelected
                              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                              : "border-zinc-800 bg-zinc-950/40 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                          )}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <div className={cn(
                              "w-3 h-3 rounded flex items-center justify-center border text-[9px] shrink-0",
                              isSelected ? "border-emerald-400 bg-emerald-500 text-white" : "border-zinc-600"
                            )}>
                              {isSelected && <Check className="w-2.5 h-2.5" />}
                            </div>
                            <span className="truncate">{plat.name}</span>
                          </div>
                          {hasAccount ? (
                            <span className="text-[8px] bg-emerald-500/20 text-emerald-400 px-1 py-0.2 rounded font-mono shrink-0">
                              {matchingAccounts.length}
                            </span>
                          ) : (
                            <span className="text-[8px] text-zinc-600 shrink-0">0</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">Mode Jadwal Posting</label>
                    <Select
                      value={telegramSettings.auto_post_schedule_mode}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, auto_post_schedule_mode: e.target.value }))}
                      options={[
                        { value: "ai", label: "AI Smart Peak Hours (Disarankan)" },
                        { value: "custom", label: "Custom Jam Tayang / Manual" },
                        { value: "instant", label: "Instant (1-2 Menit ke Depan)" },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-zinc-400 block mb-1">Interval Antar Klip (Jam)</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={telegramSettings.auto_post_interval_hours}
                      onChange={(e) => setTelegramSettings((p) => ({ ...p, auto_post_interval_hours: parseInt(e.target.value) || 4 }))}
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-zinc-400 block mb-1">Jam Tayang Utama (Peak Hours)</label>
                  <input
                    type="text"
                    value={telegramSettings.auto_post_peak_hours}
                    onChange={(e) => setTelegramSettings((p) => ({ ...p, auto_post_peak_hours: e.target.value }))}
                    placeholder="11:30, 15:00, 18:30, 20:30"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-xs font-mono text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
                  />
                  <p className="text-[10px] text-zinc-600 mt-1">
                    Caption, judul hook, dan hashtag otomatis diekstrak dari JSON metadata video klip.
                  </p>
                </div>
              </Card>
            </div>

            {/* Right Column: Live Testing, Diagnostics & Bot Commands */}
            <div className="space-y-4">
              {/* Test & Diagnostics Card */}
              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-xs font-semibold text-zinc-200">Bot Diagnostics &amp; Live Test</h3>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={handleTestTelegram}
                      loading={isTestingTelegram}
                      icon={<Zap className="h-3 w-3" />}
                    >
                      Ping Test
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={handleTestTelegramVideo}
                      loading={isTestingTelegramVideo}
                      icon={<Video className="h-3 w-3" />}
                    >
                      Send Sample MP4
                    </Button>
                  </div>
                </div>

                {telegramTestResult ? (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-zinc-300 font-medium">Status Koneksi:</span>
                      <Badge variant={telegramTestResult.success ? "success" : "error"} size="sm">
                        {telegramTestResult.success ? "Bot Valid" : "Gagal"}
                      </Badge>
                    </div>
                    {telegramTestResult.bot_name && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-500">Nama Bot:</span>
                        <span className="text-zinc-200 font-medium">{telegramTestResult.bot_name} (@{telegramTestResult.bot_username})</span>
                      </div>
                    )}
                    {telegramTestResult.latency_ms !== undefined && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-500">Latency API:</span>
                        <span className="text-emerald-400 font-mono">{telegramTestResult.latency_ms}ms</span>
                      </div>
                    )}
                    {telegramTestResult.destination && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-500">Target Chat/Group:</span>
                        <span className="text-zinc-300 font-mono">{telegramTestResult.destination}</span>
                      </div>
                    )}
                    {telegramTestResult.message_sent && (
                      <div className="text-[10px] text-emerald-400 flex items-center gap-1 mt-1">
                        <Check className="h-3 w-3" /> Pesan uji coba berhasil dikirim ke target
                      </div>
                    )}
                    {telegramTestResult.send_error && (
                      <div className="text-[10px] text-amber-400 mt-1">
                        Peringatan pengiriman: {telegramTestResult.send_error}
                      </div>
                    )}
                    {telegramTestResult.error && (
                      <div className="text-[10px] text-red-400 mt-1">
                        Error: {telegramTestResult.error}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500">
                    Gunakan tombol Ping Test untuk memverifikasi bot token Telegram dan target chat ID sebelum menyimpan.
                  </p>
                )}
              </Card>

              {/* Bot Commands Quick Reference */}
              <Card className="p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Perintah Bot Telegram (@AutoCliperBot)</h3>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Bot Telegram terhubung dengan Hermes AI agent untuk mengontrol AutoCliper secara interaktif:
                </p>

                <div className="space-y-1.5">
                  {[
                    { cmd: "/start", desc: "Mulai dan buka menu interaktif" },
                    { cmd: "/viral gym motivation", desc: "Cari video YouTube viral berdasar topik" },
                    { cmd: "/submit https://youtu.be/xxx", desc: "Submit video URL ke pipeline render" },
                    { cmd: "/presets", desc: "Lihat daftar style subtitle & template" },
                    { cmd: "/status <job_id>", desc: "Cek progress real-time per klip" },
                    { cmd: "/jobs", desc: "Daftar job terbaru dengan paginasi" },
                    { cmd: "/model grok", desc: "Ganti model AI LLM yang aktif" },
                    { cmd: "/id", desc: "Lihat User ID Telegram Anda" },
                  ].map((item) => (
                    <div
                      key={item.cmd}
                      onClick={() => handleCopyCommand(item.cmd)}
                      className="group flex items-center justify-between rounded-lg border border-zinc-800/60 bg-zinc-950/40 px-2.5 py-1.5 hover:border-zinc-700 hover:bg-zinc-900/50 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <code className="text-[11px] text-emerald-400 font-mono font-medium">{item.cmd}</code>
                        <span className="text-[10px] text-zinc-500 truncate">{item.desc}</span>
                      </div>
                      <span className="text-[9px] text-zinc-600 group-hover:text-zinc-400 shrink-0 ml-2">
                        {copiedCmd === item.cmd ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Service Deployment Guide */}
              <Card className="p-4 space-y-2">
                <div className="flex items-center gap-2 mb-1">
                  <Terminal className="h-4 w-4 text-zinc-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Systemd Daemon Service</h3>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Untuk menjalankan bot Telegram sebagai background service di server VPS/Linux:
                </p>
                <div className="rounded-lg bg-zinc-950 p-2.5 border border-zinc-800 text-[10px] font-mono text-zinc-300 space-y-1">
                  <p className="text-zinc-500"># Deploy service</p>
                  <p className="text-emerald-400">bash scripts/setup-telegram-bot.sh</p>
                  <p className="text-zinc-500 mt-2"># Cek status &amp; logs</p>
                  <p>systemctl status autocliper-telegram-bot</p>
                  <p>journalctl -u autocliper-telegram-bot -f</p>
                </div>
              </Card>
            </div>
          </div>
          </div>
        )}

        {tab === "testing" && isSuperadmin && (
          <div className="max-w-5xl space-y-4">
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-3.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <Terminal className="h-4 w-4 text-emerald-400 shrink-0" />
                <span className="text-zinc-300">
                  Server Automated Test Suite: Menjalankan unit test backend & frontend, Remotion render check, dan smoke test video preview.
                </span>
              </div>
              <Badge variant="default" className="text-[10px]">Superadmin Access</Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-4">
              <Card className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <Terminal className="h-4 w-4 text-emerald-400" />
                      <h3 className="text-sm font-semibold text-zinc-100">Server Test Gate</h3>
                      {testStatus && (
                        <Badge
                          variant={testStatus.status === "passed" ? "success" : testStatus.status === "failed" ? "error" : testStatus.status === "running" || testStatus.status === "deploying" ? "warning" : "default"}
                          dot
                        >
                          {testStatus.status}
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Menjalankan backend, frontend, Remotion, build, dan smoke test clip_01.mp4.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={handleStartTest}
                    loading={isStartingTest}
                    disabled={testStatus?.status === "running" || testStatus?.status === "deploying"}
                    icon={<Play className="h-3.5 w-3.5" />}
                  >
                    Run Tests
                  </Button>
                </div>

                <div className="mt-4 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                  <div className="flex items-center gap-2">
                    {testStatus?.status === "passed" ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> :
                      testStatus?.status === "failed" ? <XCircle className="h-4 w-4 text-red-400" /> :
                        <RefreshCw className={cn("h-4 w-4 text-amber-400", testStatus?.status === "running" && "animate-spin")} />}
                    <div>
                      <p className="text-xs font-medium text-zinc-200">{testStatus?.stage || "Not started"}</p>
                      <p className="text-[10px] text-zinc-500">{testStatus?.message || "Click Run Tests to begin"}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-[10px] text-zinc-600">
                    Trigger dari halaman ini memakai --no-deploy. Jalankan ./test.sh via SSH untuk test lalu deploy otomatis.
                  </p>
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-zinc-200">Testing Log</h3>
                  <span className="text-[10px] text-zinc-600">logs/test.log</span>
                </div>
                <pre data-testid="test-run-log" className="h-[420px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black p-3 font-mono text-[10px] leading-relaxed text-zinc-300 border border-zinc-800">
                  {testLog || "Belum ada log testing."}
                </pre>
              </Card>
            </div>

            <Card className="p-4 self-start">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-200">Result Preview</h3>
                  <p className="text-[10px] text-zinc-600">clip_test_final.mp4</p>
                </div>
                {testStatus?.video_available && <Badge variant="success">Ready</Badge>}
              </div>
              {testVideoUrl ? (
                <video data-testid="test-video-preview" src={testVideoUrl} controls preload="metadata" className="w-full max-h-[680px] rounded-lg bg-black" />
              ) : (
                <div className="aspect-[9/16] max-h-[620px] rounded-lg border border-dashed border-zinc-700 bg-zinc-950/40 flex items-center justify-center">
                  <div className="text-center px-6">
                    <Film className="h-8 w-8 text-zinc-700 mx-auto mb-2" />
                    <p className="text-xs text-zinc-500">Preview belum tersedia</p>
                    <p className="text-[10px] text-zinc-700 mt-1">Video muncul setelah smoke test berhasil.</p>
                  </div>
                </div>
              )}
            </Card>
          </div>
          </div>
        )}

        {tab === "autopilot" && (
          <div className="space-y-4">
            {/* Header info banner */}
            <div className="rounded-xl border border-violet-500/30 bg-gradient-to-r from-violet-950/40 via-indigo-950/30 to-zinc-900/60 p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-500/10 border border-violet-500/30 flex items-center justify-center text-violet-300">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                    Hermes Autopilot — Autonomous Video Discovery &amp; Auto-Post
                    <Badge variant="default" className="text-[9px] uppercase font-bold text-violet-300 border-violet-500/30 bg-violet-500/10">
                      Maks. 1 Video/Hari
                    </Badge>
                  </h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Hermes AI mencari video YouTube viral setiap hari sesuai niche Anda, merender klip dengan preset 5 layer visual lengkap, dan otomatis menjadwalkan ke akun media sosial.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge
                  variant={autopilotCanRun ? "success" : "warning"}
                  className="px-3 py-1 text-xs font-semibold"
                >
                  {autopilotQuota ? `${autopilotQuota.today_runs}/${autopilotQuota.max_daily_videos} Video Hari Ini` : "Kuota Harian: 1 Video"}
                </Badge>
              </div>
            </div>

            {isLoadingAutopilot ? (
              <Card className="p-8 text-center">
                <RefreshCw className="h-6 w-6 text-violet-400 animate-spin mx-auto mb-2" />
                <p className="text-xs text-zinc-400">Memuat pengaturan Hermes Autopilot...</p>
              </Card>
            ) : (
              <div className="space-y-5">
                {/* 1. TOP ROW: Master Daemon & Niche (Col-6/7) | Status Kuota & Manual Trigger & Video List (Col-6/5) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className={cn(
                    autopilotSettings?.source_mode === "channel_playlist" ? "lg:col-span-6" : "lg:col-span-7",
                    "space-y-4"
                  )}>
                    {/* Master Switch Card */}
                    <Card className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "h-10 w-10 rounded-xl flex items-center justify-center transition-colors border",
                            autopilotSettings?.enabled
                              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                              : "bg-zinc-800/80 border-zinc-700 text-zinc-500"
                          )}>
                            <Zap className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-zinc-100">Hermes Autopilot Daemon</span>
                              <Badge variant={autopilotSettings?.enabled ? "success" : "default"}>
                                {autopilotSettings?.enabled ? "AKTIF" : "NONAKTIF"}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {autopilotSettings?.enabled
                                ? `Berjalan otomatis setiap hari pada jam ${autopilotSettings.run_time || "05:00"} WIB`
                                : "Otomasi nonaktif. Aktifkan sakelar untuk menjalankan pencarian dan posting harian otomatis."}
                            </p>
                          </div>
                        </div>

                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autopilotSettings?.enabled || false}
                            onChange={(e) => {
                              if (autopilotSettings) {
                                setAutopilotSettings({ ...autopilotSettings, enabled: e.target.checked });
                              }
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-violet-600"></div>
                        </label>
                      </div>
                    </Card>

                    {/* 1. Video Source Selection Card */}
                    <Card className="p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Film className="h-4 w-4 text-violet-400" />
                          <h3 className="text-xs font-semibold text-zinc-200">1. Sumber Video Autopilot</h3>
                        </div>
                        <div className="flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              if (autopilotSettings) {
                                setAutopilotSettings({ ...autopilotSettings, source_mode: "ai" });
                              }
                            }}
                            className={cn(
                              "px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5",
                              (autopilotSettings?.source_mode || "ai") === "ai"
                                ? "bg-violet-600 text-white shadow-sm"
                                : "text-zinc-400 hover:text-zinc-200"
                            )}
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>Opsi 1: AI Discovery</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (autopilotSettings) {
                                setAutopilotSettings({ ...autopilotSettings, source_mode: "channel_playlist" });
                              }
                            }}
                            className={cn(
                              "px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5",
                              autopilotSettings?.source_mode === "channel_playlist"
                                ? "bg-violet-600 text-white shadow-sm"
                                : "text-zinc-400 hover:text-zinc-200"
                            )}
                          >
                            <ListVideo className="h-3 w-3" />
                            <span>Opsi 2: Channel &amp; Playlist</span>
                          </button>
                        </div>
                      </div>

                      {/* MODE 1: AI DISCOVERY */}
                      {(autopilotSettings?.source_mode || "ai") === "ai" ? (
                        <div className="space-y-3 pt-1">
                          <p className="text-[11px] text-zinc-400">
                            AI Hermes akan mencari video YouTube viral setiap pagi secara otomatis berdasarkan topik atau kata kunci niche Anda, memprioritaskan video dengan virality score tertinggi. Bisa menggabungkan lebih dari satu topik/keyword, dipisahkan koma.
                          </p>

                          <div>
                            <label className="text-[11px] text-zinc-400 block mb-1">Keywords / Niche Query (bisa lebih dari 1, pisahkan dengan koma)</label>
                            <Input
                              value={autopilotSettings?.niche_query || ""}
                              onChange={(e) => {
                                if (autopilotSettings) {
                                  setAutopilotSettings({ ...autopilotSettings, niche_query: e.target.value });
                                }
                              }}
                              placeholder="Contoh: podcast politik, podcast humor, podcast berita"
                            />
                          </div>

                          {/* Quick Niche Pills */}
                          <div>
                            <span className="text-[10px] text-zinc-500 block mb-1.5">Rekomendasi Niche Cepat (klik untuk menambah/menghapus):</span>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                "podcast bisnis",
                                "motivasi hidup",
                                "tips investasi saham",
                                "gym motivation",
                                "ai tech news",
                                "self improvement",
                              ].map((niche) => {
                                const activeKeywords = (autopilotSettings?.niche_query || "")
                                  .split(",")
                                  .map((s) => s.trim())
                                  .filter(Boolean);
                                const isActive = activeKeywords.includes(niche);
                                return (
                                  <button
                                    key={niche}
                                    type="button"
                                    onClick={() => {
                                      if (autopilotSettings) {
                                        const next = isActive
                                          ? activeKeywords.filter((k) => k !== niche)
                                          : [...activeKeywords, niche];
                                        setAutopilotSettings({ ...autopilotSettings, niche_query: next.join(", ") });
                                      }
                                    }}
                                    className={cn(
                                      "px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors inline-flex items-center gap-1",
                                      isActive
                                        ? "bg-violet-500/20 border-violet-500/50 text-violet-300"
                                        : "bg-zinc-800/60 border-zinc-700/60 text-zinc-400 hover:text-zinc-200"
                                    )}
                                  >
                                    {isActive ? <Check className="h-2.5 w-2.5" /> : <span>+</span>}
                                    <span>{niche}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* MODE 2: CHANNEL & PLAYLIST */
                        <div className="space-y-4 pt-1">
                          <p className="text-[11px] text-zinc-400">
                            Masukkan username channel YouTube (misal: <code className="text-violet-300 font-mono">@tempovideochannel</code> atau <code className="text-violet-300 font-mono">tempovideochannel</code>) atau URL playlist khusus. Sistem akan otomatis menampilkan daftar playlist, podcast, dan acaranya. Bisa lebih dari 1 channel sekaligus, dipisahkan koma — semua video dari channel-channel tersebut akan digabungkan.
                          </p>

                          {/* Input Channel / Playlist with Search button */}
                          <div className="space-y-1.5">
                            <label className="text-[11px] text-zinc-300 font-medium block">
                              Username Channel / Link YouTube / Link Playlist (bisa lebih dari 1, pisahkan dengan koma)
                            </label>
                            <div className="flex gap-2">
                              <Input
                                value={channelInput}
                                onChange={(e) => setChannelInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleInspectChannel();
                                  }
                                }}
                                placeholder="Contoh: @channel1, @channel2, https://www.youtube.com/playlist?list=..."
                                className="flex-1"
                              />
                              <Button
                                type="button"
                                onClick={() => handleInspectChannel()}
                                loading={isInspectingChannel}
                                variant="primary"
                                icon={<Search className="h-3.5 w-3.5" />}
                                size="sm"
                              >
                                Periksa
                              </Button>
                            </div>

                            {/* Quick handles */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span className="text-[10px] text-zinc-500">Contoh Cepat:</span>
                              {[
                                { label: "@tempovideochannel", query: "@tempovideochannel" },
                                { label: "Bocor Alus (Playlist)", query: "https://www.youtube.com/playlist?list=PLkiSnq8pdz9T3QQVbczz4XVgsHjjJK3vd" },
                              ].map((item) => (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={() => {
                                    setChannelInput(item.query);
                                    handleInspectChannel(item.query);
                                  }}
                                  className="text-[10px] text-violet-400 hover:text-violet-300 bg-violet-950/30 border border-violet-500/20 px-2 py-0.5 rounded transition-colors"
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Inspected Channel Header */}
                          {channelInspectData && (
                            <div className="p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-3">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
                                    <Youtube className="h-4 w-4" />
                                  </div>
                                  <div>
                                    <span className="text-xs font-semibold text-zinc-100 block">
                                      {channelInspectData.channel_title || "YouTube Channel"}
                                    </span>
                                    <span className="text-[10px] text-zinc-400">
                                      {channelInspectData.channel_handle || channelInspectData.channel_url}
                                    </span>
                                  </div>
                                </div>

                                {channelInspectData.channel_url && !channelInspectData.is_multi && (
                                  <a
                                    href={channelInspectData.channel_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1 border border-zinc-700/60 rounded px-2 py-1"
                                  >
                                    <span>Buka Channel</span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </a>
                                )}
                              </div>

                              {/* Multi-channel breakdown: shown instead of a single "Buka Channel" link
                                  since channel_url/channel_title above are comma-joined summaries. */}
                              {channelInspectData.is_multi && channelInspectData.channels && channelInspectData.channels.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-800/80">
                                  {channelInspectData.channels.map((c, idx) => (
                                    <a
                                      key={c.channel_url || idx}
                                      href={c.channel_url || undefined}
                                      target="_blank"
                                      rel="noreferrer"
                                      title={c.channel_url}
                                      className="text-[10px] text-violet-300 bg-violet-950/30 border border-violet-500/20 px-2 py-1 rounded-md flex items-center gap-1"
                                    >
                                      <Youtube className="h-2.5 w-2.5 shrink-0" />
                                      <span className="truncate max-w-[140px]">{c.channel_title || c.channel_handle || c.channel_url}</span>
                                    </a>
                                  ))}
                                </div>
                              )}

                              {/* Source Sub-type Tabs: Channel Uploads vs Playlists */}
                              <div className="space-y-2 pt-1 border-t border-zinc-800/80">
                                <label className="text-[11px] text-zinc-400 font-medium block">
                                  Pilih Sumber Video:
                                </label>

                                {/* Option A: Semua Video Terbaru Channel */}
                                <div
                                  onClick={() => {
                                    if (autopilotSettings) {
                                      const updated: AutopilotSettings = {
                                        ...autopilotSettings,
                                        source_mode: "channel_playlist",
                                        source_type: "channel_videos",
                                        selected_playlist_id: "",
                                        selected_playlist_title: "Semua Video Terbaru Channel",
                                      };
                                      setAutopilotSettings(updated);
                                      loadPlaylistVideosPreview(undefined, updated.channel_url);
                                    }
                                  }}
                                  className={cn(
                                    "p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex items-center justify-between",
                                    autopilotSettings?.source_type === "channel_videos"
                                      ? "bg-violet-950/30 border-violet-500/60 text-violet-200"
                                      : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                                  )}
                                >
                                  <div className="flex items-center gap-2">
                                    <Tv className="h-4 w-4 text-violet-400 shrink-0" />
                                    <div>
                                      <span className="font-semibold text-zinc-200 block text-[11px]">
                                        {channelInspectData.is_multi ? "Semua Video Terbaru (Gabungan Channel)" : "Semua Video Terbaru Channel (Uploads)"}
                                      </span>
                                      <span className="text-[10px] text-zinc-500">
                                        {channelInspectData.is_multi
                                          ? `Otomatis mengambil & menggabungkan rilisan video publik terbaru dari ${channelInspectData.channels?.length || 0} channel ini`
                                          : "Otomatis mengambil rilisan video publik terbaru dari channel ini"}
                                      </span>
                                    </div>
                                  </div>
                                  <input
                                    type="radio"
                                    checked={autopilotSettings?.source_type === "channel_videos"}
                                    readOnly
                                    className="text-violet-600 focus:ring-violet-500 h-3.5 w-3.5"
                                  />
                                </div>

                                {/* Option B: Playlists & Shows / Podcasts List */}
                                {channelInspectData.playlists && channelInspectData.playlists.length > 0 && (
                                  <div className="space-y-1.5 pt-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] text-zinc-400 font-medium block">
                                        Atau Pilih Playlist / Podcast Khusus ({channelInspectData.playlists.length} Ditemukan):
                                      </span>
                                      {channelInspectData.playlists.length > 4 && (
                                        <span className="text-[9px] text-zinc-500 font-mono">
                                          {(channelInspectData.playlists || []).filter(pl =>
                                            !playlistSearchQuery ||
                                            pl.title.toLowerCase().includes(playlistSearchQuery.toLowerCase()) ||
                                            pl.id.toLowerCase().includes(playlistSearchQuery.toLowerCase())
                                          ).length} / {channelInspectData.playlists.length}
                                        </span>
                                      )}
                                    </div>

                                    {channelInspectData.playlists.length > 4 && (
                                      <div className="relative">
                                        <Search className="h-3 w-3 text-zinc-500 absolute left-2 top-2" />
                                        <Input
                                          value={playlistSearchQuery}
                                          onChange={(e) => setPlaylistSearchQuery(e.target.value)}
                                          placeholder="Filter judul playlist / podcast..."
                                          className="h-7 text-xs pl-7 bg-zinc-950/60 border-zinc-800"
                                        />
                                      </div>
                                    )}

                                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                      {(channelInspectData.playlists || [])
                                        .filter(pl =>
                                          !playlistSearchQuery ||
                                          pl.title.toLowerCase().includes(playlistSearchQuery.toLowerCase()) ||
                                          pl.id.toLowerCase().includes(playlistSearchQuery.toLowerCase())
                                        )
                                        .map((pl) => {
                                          const isSelected = autopilotSettings?.source_type === "playlist" && autopilotSettings?.selected_playlist_id === pl.id;
                                          return (
                                            <div
                                              key={pl.id}
                                              onClick={() => {
                                                if (autopilotSettings) {
                                                  const updated: AutopilotSettings = {
                                                    ...autopilotSettings,
                                                    source_mode: "channel_playlist",
                                                    source_type: "playlist",
                                                    selected_playlist_id: pl.id,
                                                    selected_playlist_title: pl.title,
                                                  };
                                                  setAutopilotSettings(updated);
                                                  loadPlaylistVideosPreview(pl.id, undefined);
                                                }
                                              }}
                                              className={cn(
                                                "p-2 rounded-lg border text-xs cursor-pointer transition-all flex items-center justify-between gap-2",
                                                isSelected
                                                  ? "bg-violet-950/40 border-violet-500/60 text-violet-200 shadow-sm"
                                                  : "bg-zinc-900/40 border-zinc-800/80 text-zinc-400 hover:border-zinc-700"
                                              )}
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                {pl.thumbnail ? (
                                                  <img
                                                    src={pl.thumbnail}
                                                    alt=""
                                                    className="w-8 h-8 rounded object-cover shrink-0 border border-zinc-800"
                                                  />
                                                ) : (
                                                  <div className="w-8 h-8 rounded bg-zinc-800 flex items-center justify-center shrink-0 text-zinc-500">
                                                    <ListVideo className="h-4 w-4" />
                                                  </div>
                                                )}
                                                <div className="min-w-0">
                                                  <span className="font-semibold text-zinc-200 block text-[11px] truncate" title={pl.title}>
                                                    {pl.title}
                                                  </span>
                                                  <div className="flex items-center gap-1.5 mt-0.5">
                                                    <Badge variant="default" className="text-[8px] py-0 px-1 uppercase font-bold text-violet-300 bg-violet-500/10 border-violet-500/30">
                                                      {pl.type}
                                                    </Badge>
                                                    <span className="text-[9px] text-zinc-500 font-mono">ID: {pl.id}</span>
                                                  </div>
                                                </div>
                                              </div>
                                              <input
                                                type="radio"
                                                checked={isSelected}
                                                readOnly
                                                className="text-violet-600 focus:ring-violet-500 h-3.5 w-3.5 shrink-0"
                                              />
                                            </div>
                                          );
                                        })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* VIDEO SELECTION STRATEGY CARDS */}
                          <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                            <label className="text-[11px] text-zinc-200 font-semibold flex items-center gap-1.5">
                              <Layers className="h-3.5 w-3.5 text-violet-400" />
                              <span>Strategi Pengambilan Video Harian</span>
                            </label>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                              {/* Strategy 1: Buffer 2 Video Terakhir */}
                              <div
                                onClick={() => handleSelectStrategy("latest_2")}
                                className={cn(
                                  "p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between",
                                  (autopilotSettings?.video_selection_strategy || "latest_2") === "latest_2"
                                    ? "bg-violet-950/30 border-violet-500/60 text-violet-200 shadow-sm ring-1 ring-violet-500/30"
                                    : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                                )}
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="font-semibold text-zinc-100 text-[11px]">
                                      Buffer 2 Video
                                    </span>
                                    <input
                                      type="radio"
                                      checked={(autopilotSettings?.video_selection_strategy || "latest_2") === "latest_2"}
                                      readOnly
                                      className="text-violet-600 focus:ring-violet-500 h-3 w-3 shrink-0"
                                    />
                                  </div>
                                  <span className="text-[9px] text-violet-300 font-medium block mb-1">
                                    Rekomendasi Stok
                                  </span>
                                  <p className="text-[10px] text-zinc-400 leading-snug">
                                    Pantau 2 video terbaru. Proses video #2 hari ini, lalu video #1 berikutnya.
                                  </p>
                                </div>
                              </div>

                              {/* Strategy 2: Selalu Ambil Video Terbaru */}
                              <div
                                onClick={() => handleSelectStrategy("latest_1")}
                                className={cn(
                                  "p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between",
                                  autopilotSettings?.video_selection_strategy === "latest_1" || autopilotSettings?.video_selection_strategy === "latest"
                                    ? "bg-violet-950/30 border-violet-500/60 text-violet-200 shadow-sm ring-1 ring-violet-500/30"
                                    : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                                )}
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="font-semibold text-zinc-100 text-[11px]">
                                      Video Terbaru
                                    </span>
                                    <input
                                      type="radio"
                                      checked={autopilotSettings?.video_selection_strategy === "latest_1" || autopilotSettings?.video_selection_strategy === "latest"}
                                      readOnly
                                      className="text-violet-600 focus:ring-violet-500 h-3 w-3 shrink-0"
                                    />
                                  </div>
                                  <span className="text-[9px] text-zinc-400 font-medium block mb-1">
                                    Direct Latest
                                  </span>
                                  <p className="text-[10px] text-zinc-400 leading-snug">
                                    Langsung memproses video teratas (#1) paling baru saat dirilis.
                                  </p>
                                </div>
                              </div>

                              {/* Strategy 3: Seluruh Playlist Antrean */}
                              <div
                                onClick={() => handleSelectStrategy("all_playlist")}
                                className={cn(
                                  "p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between",
                                  autopilotSettings?.video_selection_strategy === "all_playlist"
                                    ? "bg-violet-950/30 border-violet-500/60 text-violet-200 shadow-sm ring-1 ring-violet-500/30"
                                    : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                                )}
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="font-semibold text-zinc-100 text-[11px]">
                                      Seluruh Playlist
                                    </span>
                                    <input
                                      type="radio"
                                      checked={autopilotSettings?.video_selection_strategy === "all_playlist"}
                                      readOnly
                                      className="text-violet-600 focus:ring-violet-500 h-3 w-3 shrink-0"
                                    />
                                  </div>
                                  <span className="text-[9px] text-zinc-400 font-medium block mb-1">
                                    Antrean Backlog
                                  </span>
                                  <p className="text-[10px] text-zinc-400 leading-snug">
                                    Memproses semua video dari yang paling lama ke baru secara bertahap.
                                  </p>
                                </div>
                              </div>

                              {/* Strategy 4: Pilih Video Antrean (Custom Queue) */}
                              <div
                                onClick={() => handleSelectStrategy("custom_queue")}
                                className={cn(
                                  "p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex flex-col justify-between",
                                  autopilotSettings?.video_selection_strategy === "custom_queue"
                                    ? "bg-violet-950/30 border-violet-500/60 text-violet-200 shadow-sm ring-1 ring-violet-500/30"
                                    : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                                )}
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="font-semibold text-zinc-100 text-[11px]">
                                      Pilih Antrean
                                    </span>
                                    <input
                                      type="radio"
                                      checked={autopilotSettings?.video_selection_strategy === "custom_queue"}
                                      readOnly
                                      className="text-violet-600 focus:ring-violet-500 h-3 w-3 shrink-0"
                                    />
                                  </div>
                                  <span className="text-[9px] text-violet-300 font-medium block mb-1">
                                    Koleksi Terpilih
                                  </span>
                                  <p className="text-[10px] text-zinc-400 leading-snug">
                                    Pilih beberapa video dari daftar untuk diproduksi 1 hari 1 video bertahap.
                                  </p>
                                </div>
                                {Array.isArray(autopilotSettings?.custom_queue_video_ids) && autopilotSettings.custom_queue_video_ids.length > 0 && (
                                  <div className="mt-2 pt-1 border-t border-zinc-800/60 flex items-center justify-between text-[10px]">
                                    <span className="text-zinc-400">Dipilih:</span>
                                    <span className="text-violet-300 font-semibold">{autopilotSettings.custom_queue_video_ids.length} Video</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </Card>
                  </div>

                  <div className={cn(
                    autopilotSettings?.source_mode === "channel_playlist" ? "lg:col-span-6" : "lg:col-span-5",
                    "space-y-4"
                  )}>
                    {/* Today Run Trigger Card */}
                    <Card className="p-4 border-violet-500/20 bg-gradient-to-b from-violet-950/20 to-zinc-900/60">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                          <Activity className="h-3.5 w-3.5 text-violet-400" />
                          Status Kuota Hari Ini
                        </span>
                        <Badge variant={autopilotCanRun ? "success" : "default"}>
                          {autopilotQuota ? `${autopilotQuota.today_runs}/${autopilotQuota.max_daily_videos} Video` : "1 Video/Hari"}
                        </Badge>
                      </div>

                      <div className="p-3 rounded-lg bg-zinc-900/80 border border-zinc-800 space-y-2 mb-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">Status Kesiapan:</span>
                          <span className={cn("font-medium flex items-center gap-1", autopilotCanRun ? "text-emerald-400" : "text-amber-400")}>
                            {autopilotCanRun ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Siap Eksekusi</span>
                              </>
                            ) : (
                              <>
                                <Clock className="h-3.5 w-3.5" />
                                <span>Kuota Hari Ini Terpenuhi</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">Mode Sumber:</span>
                          <span className="text-zinc-200 font-medium truncate max-w-[200px]" title={autopilotSettings?.source_mode === "channel_playlist" ? (autopilotSettings.selected_playlist_title || autopilotSettings.channel_title || "Channel / Playlist") : `AI Discovery (${autopilotSettings?.niche_query || "Niche"})`}>
                            {autopilotSettings?.source_mode === "channel_playlist"
                              ? (autopilotSettings.selected_playlist_title || autopilotSettings.channel_title || "Channel / Playlist")
                              : "AI Viral Discovery"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">Jadwal Harian:</span>
                          <span className="text-zinc-200">{autopilotSettings?.run_time || "05:00"} WIB</span>
                        </div>

                        {/* Current Target Video Preview if Channel/Playlist Mode */}
                        {autopilotSettings?.source_mode === "channel_playlist" && (
                          <div className="pt-2 border-t border-zinc-800/80 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-zinc-400">Target Hari Ini:</span>
                              <span className={cn(
                                "text-[10px] font-medium px-1.5 py-0.5 rounded border",
                                currentTargetInfo?.isManual
                                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                  : currentTargetInfo
                                  ? "bg-violet-500/20 text-violet-300 border-violet-500/30"
                                  : "bg-zinc-800 text-zinc-400 border-zinc-700"
                              )}>
                                {currentTargetInfo ? currentTargetInfo.reason : "Menunggu Video Baru"}
                              </span>
                            </div>
                            {currentTargetInfo ? (
                              <div className="flex items-center gap-2 p-1.5 rounded-lg bg-zinc-950/60 border border-zinc-800/90">
                                <div className="relative w-12 h-8 rounded overflow-hidden shrink-0 bg-zinc-800 border border-zinc-700/60">
                                  <img
                                    src={currentTargetInfo.video.thumbnail}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-[7px] font-mono px-0.5 rounded text-zinc-300">
                                    {currentTargetInfo.video.duration_formatted}
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-[11px] text-zinc-200 line-clamp-1 font-medium" title={currentTargetInfo.video.title}>
                                    {currentTargetInfo.video.title}
                                  </p>
                                  <span className="text-[9px] text-zinc-500 font-mono">ID: {currentTargetInfo.video.id}</span>
                                </div>
                              </div>
                            ) : (
                              <p className="text-[10px] text-amber-400/90 italic pt-0.5">
                                Stok video dalam cakupan strategi sudah diproses. Menunggu rilis video publik baru.
                              </p>
                            )}
                          </div>
                        )}

                        {autopilotSettings?.last_video_title && (
                          <div className="pt-2 border-t border-zinc-800/80">
                            <span className="text-[10px] text-zinc-500 block mb-0.5">Video Terakhir:</span>
                            <p className="text-xs text-zinc-300 line-clamp-2 font-medium">
                              {autopilotSettings.last_video_title}
                            </p>
                            {autopilotSettings.last_job_id && (
                              <span className="text-[10px] text-violet-400 font-mono mt-0.5 block">
                                Job #{autopilotSettings.last_job_id}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        <Button
                          onClick={() => handleTriggerAutopilot(false)}
                          loading={isRunningAutopilot}
                          disabled={!autopilotCanRun}
                          className="w-full"
                          variant="primary"
                          icon={<Play className="h-4 w-4" />}
                        >
                          {autopilotCanRun ? "Jalankan Autopilot Hari Ini (1 Video)" : "Kuota Hari Ini Selesai"}
                        </Button>

                        {!autopilotCanRun && (
                          <Button
                            onClick={() => handleTriggerAutopilot(true)}
                            loading={isRunningAutopilot}
                            className="w-full text-xs text-zinc-400 hover:text-zinc-200"
                            variant="ghost"
                            size="sm"
                          >
                            Paksa Jalankan Ulang (Force Run)
                          </Button>
                        )}
                      </div>
                    </Card>

                    {/* LIVE VIDEO LIST PREVIEW (Mode Channel & Playlist) */}
                    {autopilotSettings?.source_mode === "channel_playlist" && (
                      <Card className="p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Film className="h-4 w-4 text-violet-400" />
                            <div>
                              <h3 className="text-xs font-semibold text-zinc-200">
                                Daftar Video di Sumber Terpilih
                              </h3>
                              {playlistVideosData && (
                                <span className="text-[10px] text-zinc-400 block">
                                  Menampilkan {playlistVideosData.videos.length}
                                  {playlistVideosData.playlist_count && playlistVideosData.playlist_count > playlistVideosData.videos.length
                                    ? ` dari total ${playlistVideosData.playlist_count}`
                                    : ""} Video di Playlist
                                </span>
                              )}
                            </div>
                          </div>

                          <Button
                            type="button"
                            onClick={() => {
                              loadPlaylistVideosPreview(
                                autopilotSettings?.source_type === "playlist" ? autopilotSettings?.selected_playlist_id : undefined,
                                autopilotSettings?.channel_url
                              );
                            }}
                            loading={isLoadingPlaylistVideos}
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            icon={<RefreshCw className="h-3 w-3" />}
                          >
                            Refresh
                          </Button>
                        </div>

                        {/* Video filter search */}
                        {playlistVideosData && playlistVideosData.videos.length > 4 && (
                          <div className="relative">
                            <Search className="h-3 w-3 text-zinc-500 absolute left-2.5 top-2.5" />
                            <Input
                              value={videoSearchQuery}
                              onChange={(e) => setVideoSearchQuery(e.target.value)}
                              placeholder="Cari video berdasarkan judul atau ID..."
                              className="h-8 text-xs pl-8 bg-zinc-950/60 border-zinc-800"
                            />
                          </div>
                        )}

                        {/* Custom Queue Toolbar */}
                        {autopilotSettings?.video_selection_strategy === "custom_queue" && playlistVideosData && playlistVideosData.videos.length > 0 && (
                          <div className="p-2.5 rounded-lg bg-violet-950/20 border border-violet-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <ListChecks className="h-4 w-4 text-violet-400 shrink-0" />
                              <div>
                                <span className="font-semibold text-zinc-100 block text-[11px]">
                                  Antrean Video Kustom (1 Video/Hari)
                                </span>
                                <span className="text-[10px] text-zinc-400 block">
                                  {(autopilotSettings.custom_queue_video_ids || []).length} video dipilih untuk antrean harian
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const unprocIds = (playlistVideosData.videos || [])
                                    .filter((v) => !v.is_processed && !v.is_upcoming)
                                    .map((v) => v.id);
                                  const combined = Array.from(new Set([...(autopilotSettings.custom_queue_video_ids || []), ...unprocIds]));
                                  handleBulkSetCustomQueue(combined);
                                }}
                                className="h-6 px-2 text-[10px] text-violet-300 border-violet-500/40 hover:bg-violet-950/40"
                              >
                                <CheckSquare className="h-3 w-3 mr-1" />
                                Pilih Semua Belum Diproses
                              </Button>
                              {(autopilotSettings.custom_queue_video_ids || []).length > 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={handleClearCustomQueue}
                                  className="h-6 px-1.5 text-[10px] text-zinc-400 hover:text-red-400 hover:bg-red-950/20"
                                >
                                  <RotateCcw className="h-3 w-3 mr-1" />
                                  Kosongkan
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        {isLoadingPlaylistVideos ? (
                          <div className="p-8 text-center text-xs text-zinc-400 bg-zinc-900/40 rounded-xl border border-zinc-800/80">
                            <RefreshCw className="h-4 w-4 text-violet-400 animate-spin mx-auto mb-2" />
                            <span>Mengambil daftar video dari YouTube...</span>
                          </div>
                        ) : !playlistVideosData || playlistVideosData.videos.length === 0 ? (
                          <div className="p-8 text-center text-xs text-zinc-500 bg-zinc-900/40 rounded-xl border border-zinc-800/80">
                            Klik tombol &quot;Periksa&quot; di sebelah kiri untuk memuat daftar video dari channel / playlist ini.
                          </div>
                        ) : (
                          <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
                            {(() => {
                              const playableList = (playlistVideosData.videos || []).filter((v) => !v.is_upcoming);
                              const v1 = playableList[0];
                              const v2 = playableList[1];
                              const unprocessedPlayable = playableList.filter((v) => !v.is_processed);
                              const oldestUnprocessed = unprocessedPlayable.length > 0 ? unprocessedPlayable[unprocessedPlayable.length - 1] : null;

                              const customQueue = Array.isArray(autopilotSettings?.custom_queue_video_ids)
                                ? autopilotSettings.custom_queue_video_ids
                                : [];
                              const firstUnprocessedQueueId = customQueue.find((qId) => {
                                const match = (playlistVideosData.videos || []).find((v) => v.id === qId);
                                return match ? !match.is_processed : true;
                              });

                              return (playlistVideosData.videos || [])
                                .filter((v) =>
                                  !videoSearchQuery ||
                                  v.title.toLowerCase().includes(videoSearchQuery.toLowerCase()) ||
                                  v.id.toLowerCase().includes(videoSearchQuery.toLowerCase())
                                )
                                .map((vid) => {
                                  const vIdx = playlistVideosData.videos.findIndex((v) => v.id === vid.id);
                                  const strat = autopilotSettings?.video_selection_strategy || "latest_2";
                                  const manualId = autopilotSettings?.manual_target_video_id || "";
                                  const isManualTarget = Boolean(manualId && vid.id === manualId);

                                  const isQueued = customQueue.includes(vid.id);
                                  const queueOrder = isQueued ? customQueue.indexOf(vid.id) + 1 : 0;

                                  let isTarget = false;
                                  let isNextBuffer = false;
                                  let badgeLabel = "";

                                  if (isManualTarget) {
                                    isTarget = true;
                                    badgeLabel = "Target Hari Ini (Manual)";
                                  } else if (vid.is_upcoming) {
                                    badgeLabel = "Segera Tayang (Premiere)";
                                  } else if (!manualId) {
                                    if (strat === "latest_2") {
                                      if (v2 && vid.id === v2.id) {
                                        if (!v2.is_processed) {
                                          isTarget = true;
                                          badgeLabel = "Target Hari Ini (Buffer #2)";
                                        }
                                      } else if (v1 && vid.id === v1.id) {
                                        if (v2 && !v2.is_processed) {
                                          isNextBuffer = true;
                                          badgeLabel = "Target Berikutnya (Buffer #1)";
                                        } else if ((!v2 || v2.is_processed) && !v1.is_processed) {
                                          isTarget = true;
                                          badgeLabel = "Target Hari Ini (Buffer #1)";
                                        }
                                      }
                                    } else if (strat === "latest" || strat === "latest_1") {
                                      if (v1 && vid.id === v1.id && !v1.is_processed) {
                                        isTarget = true;
                                        badgeLabel = "Target Hari Ini (Video Terbaru)";
                                      }
                                    } else if (strat === "all_playlist") {
                                      if (oldestUnprocessed && vid.id === oldestUnprocessed.id) {
                                        isTarget = true;
                                        badgeLabel = "Target Hari Ini (Backlog)";
                                      } else if (!vid.is_processed) {
                                        isNextBuffer = true;
                                        badgeLabel = "Dalam Antrean";
                                      }
                                    } else if (strat === "custom_queue") {
                                      if (isQueued) {
                                        if (vid.is_processed) {
                                          badgeLabel = "Sudah Diproses (Antrean)";
                                        } else if (vid.id === firstUnprocessedQueueId) {
                                          isTarget = true;
                                          badgeLabel = `Target Hari Ini (Antrean #${queueOrder})`;
                                        } else {
                                          isNextBuffer = true;
                                          badgeLabel = `Antrean #${queueOrder} (Hari ke-${queueOrder})`;
                                        }
                                      }
                                    }
                                  }

                                  return (
                                    <div
                                      key={vid.id}
                                      className={cn(
                                        "p-2 rounded-lg border text-xs flex items-center justify-between gap-2 transition-colors",
                                        vid.is_upcoming
                                          ? "bg-amber-950/20 border-amber-500/30 text-amber-200"
                                          : vid.is_processed && !isManualTarget
                                          ? "bg-zinc-950/40 border-zinc-800/50 opacity-60"
                                          : isTarget
                                          ? "bg-emerald-950/30 border-emerald-500/60 text-emerald-200 shadow-sm"
                                          : isNextBuffer
                                          ? "bg-violet-950/20 border-violet-500/40 text-violet-200"
                                          : isQueued
                                          ? "bg-violet-950/10 border-violet-500/30 text-zinc-300"
                                          : "bg-zinc-900/50 border-zinc-800 text-zinc-300"
                                      )}
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        {strat === "custom_queue" && !vid.is_upcoming && (
                                          <input
                                            type="checkbox"
                                            checked={isQueued}
                                            onChange={() => handleToggleCustomQueue(vid.id)}
                                            className="rounded border-zinc-700 text-violet-600 focus:ring-violet-500 h-3.5 w-3.5 shrink-0 cursor-pointer"
                                            title={isQueued ? "Hapus dari antrean harian" : "Masukkan ke antrean harian"}
                                          />
                                        )}

                                        <span className="text-[10px] font-mono text-zinc-500 w-5 text-center shrink-0">
                                          #{vIdx + 1}
                                        </span>

                                        <div className="relative w-14 h-9 rounded overflow-hidden shrink-0 bg-zinc-800 border border-zinc-700/60">
                                          <img
                                            src={vid.thumbnail}
                                            alt=""
                                            className="w-full h-full object-cover"
                                            loading="lazy"
                                          />
                                          <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-[8px] font-mono px-1 rounded text-zinc-300">
                                            {vid.duration_formatted}
                                          </span>
                                        </div>

                                        <div className="min-w-0">
                                          <span className="font-semibold text-zinc-200 block text-[11px] truncate" title={vid.title}>
                                            {vid.title}
                                          </span>
                                          <div className="flex items-center gap-2 mt-0.5">
                                            <span className="text-[9px] text-zinc-500 font-mono">ID: {vid.id}</span>
                                            <a
                                              href={vid.url}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="text-[9px] text-violet-400 hover:text-violet-300 inline-flex items-center gap-0.5"
                                            >
                                              <span>Tonton</span>
                                              <ExternalLink className="h-2 w-2" />
                                            </a>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="shrink-0 flex items-center gap-1.5 text-right">
                                        {vid.is_upcoming ? (
                                          <span className="inline-flex items-center gap-1 text-[9px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                                            <Clock className="h-2.5 w-2.5 text-amber-400" />
                                            <span>Premiere</span>
                                          </span>
                                        ) : vid.is_processed && !isManualTarget ? (
                                          <div className="flex items-center gap-1">
                                            <span className="inline-flex items-center gap-1 text-[9px] text-zinc-400 bg-zinc-800/80 px-2 py-0.5 rounded border border-zinc-700">
                                              <CheckCircle2 className="h-2.5 w-2.5 text-zinc-400" />
                                              <span>Sudah Diproses</span>
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => handleResetVideoProcessed(vid.id)}
                                              className="text-[9px] text-zinc-400 hover:text-amber-400 px-1 py-0.5 rounded border border-zinc-800 hover:border-amber-500/40 bg-zinc-900/60 transition-colors"
                                              title="Reset status diproses agar bisa dipilih autopilot kembali"
                                            >
                                              Reset
                                            </button>
                                          </div>
                                        ) : isTarget ? (
                                          <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded border border-emerald-500/40 animate-pulse">
                                            <Zap className="h-2.5 w-2.5 text-emerald-400" />
                                            <span>{badgeLabel}</span>
                                          </span>
                                        ) : isNextBuffer ? (
                                          <span className="inline-flex items-center gap-1 text-[9px] font-medium text-violet-300 bg-violet-500/20 px-2 py-0.5 rounded border border-violet-500/30">
                                            <Clock className="h-2.5 w-2.5 text-violet-400" />
                                            <span>{badgeLabel}</span>
                                          </span>
                                        ) : isQueued ? (
                                          <span className="inline-flex items-center gap-1 text-[9px] text-violet-300 bg-violet-950/40 px-1.5 py-0.5 rounded border border-violet-500/30">
                                            <span>Antrean #{queueOrder}</span>
                                          </span>
                                        ) : (
                                          <span className="inline-flex items-center gap-1 text-[9px] text-zinc-500 bg-zinc-800/40 px-1.5 py-0.5 rounded border border-zinc-800">
                                            <span>Belum Terpilih</span>
                                          </span>
                                        )}

                                        {/* Action Button: Custom Queue toggle or Manual Target trigger */}
                                        {!vid.is_upcoming && (
                                          strat === "custom_queue" ? (
                                            isQueued ? (
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => handleToggleCustomQueue(vid.id)}
                                                className="h-6 px-1.5 text-[9px] text-zinc-300 border-zinc-700 hover:text-red-400 hover:border-red-500/40"
                                                title="Hapus video ini dari antrean produksi harian"
                                              >
                                                <Check className="h-2.5 w-2.5 text-violet-400 mr-1" />
                                                <span>Terpilih</span>
                                              </Button>
                                            ) : (
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => handleToggleCustomQueue(vid.id)}
                                                className="h-6 px-2 text-[9px] text-violet-300 hover:text-violet-100 border border-violet-500/30 hover:bg-violet-950/40"
                                                title="Tambahkan video ini ke antrean produksi harian"
                                              >
                                                <span>+ Antrekan</span>
                                              </Button>
                                            )
                                          ) : (
                                            isManualTarget ? (
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => handleSetManualTarget(vid.id)}
                                                className="h-6 px-1.5 text-[9px] text-red-400 hover:text-red-300 border-red-500/30 hover:bg-red-950/20"
                                                title="Batalkan target manual ini dan kembali ke otomatis"
                                              >
                                                Batal
                                              </Button>
                                            ) : (
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => handleSetManualTarget(vid.id)}
                                                className="h-6 px-1.5 text-[9px] text-zinc-400 hover:text-zinc-200 border border-zinc-800 hover:bg-zinc-800/60"
                                                title={vid.is_processed ? "Paksa jadikan target manual hari ini (proses ulang)" : "Pilih video ini sebagai target eksekusi hari ini"}
                                              >
                                                Pilih
                                              </Button>
                                            )
                                          )
                                        )}
                                      </div>
                                    </div>
                                  );
                                });
                            })()}
                          </div>
                        )}

                        {/* Load more button if playlist has more videos */}
                        {playlistVideosData &&
                          playlistVideosData.playlist_count &&
                          playlistVideosData.playlist_count > playlistVideosData.videos.length && (
                            <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between">
                              <span className="text-[10px] text-zinc-400">
                                Menampilkan {playlistVideosData.videos.length} dari total {playlistVideosData.playlist_count} video
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  const nextLimit = (playlistVideosLimit || 50) + 50;
                                  setPlaylistVideosLimit(nextLimit);
                                  loadPlaylistVideosPreview(
                                    autopilotSettings?.source_type === "playlist" ? autopilotSettings?.selected_playlist_id : undefined,
                                    autopilotSettings?.channel_url,
                                    nextLimit
                                  );
                                }}
                                loading={isLoadingPlaylistVideos}
                                className="h-7 text-xs text-violet-300 border-violet-500/40 hover:bg-violet-950/20"
                                icon={<ListVideo className="h-3 w-3" />}
                              >
                                Muat Lebih Banyak (+50 Video)
                              </Button>
                            </div>
                          )}
                      </Card>
                    )}
                  </div>
                </div>

                {/* 2. DEDICATED FULL-WIDTH SECTION: Preset Style Visual & Interactive 9:16 Preview (Hook, Subtitle, CTA) */}
                <Card className="p-4 sm:p-5">
                  <ErrorBoundary fallbackTitle="Pratinjau Preset Hermes Autopilot">
                    <AutopilotPresetPreview
                      selectedSlug={autopilotSettings?.preset_slug || "default"}
                      onSelectSlug={async (slug) => {
                        if (autopilotSettings) {
                          const updated = { ...autopilotSettings, preset_slug: slug };
                          setAutopilotSettings(updated);
                          try {
                            const res = await autopilotApi.updateSettings(updated);
                            if (res && res.data) {
                              setAutopilotSettings(res.data);
                              toast.success(`Preset '${slug}' aktif & tersimpan untuk Hermes Autopilot!`);
                            }
                          } catch (e: any) {
                            console.warn("Auto-save autopilot preset failed:", e);
                          }
                        }
                      }}
                      presets={autopilotPresets}
                      onOpenEditor={handleOpenStyleEditor}
                      accentColor="violet"
                      title="2. Preset Style Visual & Live Preview (Hook, Subtitle, CTA)"
                      subTitle="Pilih Style Preset di sebelah kiri untuk melihat visual Hook, Subtitle, dan CTA secara interaktif di layar 9:16 sebelah kanan."
                    />
                  </ErrorBoundary>
                </Card>

                {/* 3. BOTTOM ROW: Target Platform Auto-Post & Schedule (Col-7) | Riwayat Eksekusi (Col-5) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-4">
                    {/* Social Media Target & Schedule Time */}
                    <Card className="p-4 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Globe className="h-4 w-4 text-violet-400" />
                          <h3 className="text-xs font-semibold text-zinc-200">3. Target Platform Auto-Post &amp; Waktu Jalan</h3>
                        </div>
                        <Link
                          to="/social"
                          className="text-[11px] text-violet-400 hover:text-violet-300 flex items-center gap-1 hover:underline"
                        >
                          <span>Kelola Akun Sosial</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>

                      <p className="text-[11px] text-zinc-400">
                        Hanya platform yang sudah terhubung di menu Social Accounts yang dapat dipilih. Platform yang belum terhubung akan berstatus readonly sampai akun Anda hubungkan.
                      </p>

                      {/* Platform Checkboxes & Multi-Account Breakdown */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {[
                          { id: "tiktok", name: "TikTok" },
                          { id: "instagram", name: "Instagram Reels" },
                          { id: "youtube", name: "YouTube Shorts" },
                          { id: "facebook", name: "Facebook" },
                          { id: "threads", name: "Threads" },
                          { id: "linkedin", name: "LinkedIn" },
                        ].map((plat) => {
                          const platInfo = getAutopilotPlatInfo(plat.id);
                          const isConnected = platInfo.connected;
                          const currentPlats = (autopilotSettings?.target_platforms || "").toLowerCase().split(",").map(p => p.trim());
                          const isChecked = isConnected && currentPlats.includes(plat.id);

                          return (
                            <div
                              key={plat.id}
                              className={cn(
                                "p-3 rounded-xl border text-xs transition-all flex flex-col justify-between",
                                !isConnected
                                  ? "bg-zinc-950/40 border-zinc-800/60 opacity-60 cursor-not-allowed"
                                  : isChecked
                                  ? "bg-violet-950/30 border-violet-500/50 text-violet-200 shadow-sm"
                                  : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <label className={cn("flex items-center gap-2 select-none", isConnected ? "cursor-pointer" : "cursor-not-allowed")}>
                                  <input
                                    type="checkbox"
                                    disabled={!isConnected}
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (!autopilotSettings || !isConnected) return;
                                      let updated: string[];
                                      if (e.target.checked) {
                                        updated = Array.from(new Set([...currentPlats, plat.id]));
                                      } else {
                                        updated = currentPlats.filter(p => p !== plat.id);
                                      }
                                      setAutopilotSettings({
                                        ...autopilotSettings,
                                        target_platforms: updated.filter(Boolean).join(","),
                                      });
                                    }}
                                    className="rounded border-zinc-700 text-violet-600 focus:ring-violet-500 h-3.5 w-3.5 disabled:opacity-40"
                                  />
                                  <span className={cn("font-medium truncate", !isConnected ? "text-zinc-500" : isChecked ? "text-violet-200" : "text-zinc-300")}>
                                    {plat.name}
                                  </span>
                                </label>

                                {isConnected ? (
                                  <span className="text-[9px] bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded border border-emerald-500/20 font-medium shrink-0">
                                    {platInfo.count} Akun
                                  </span>
                                ) : (
                                  <Link
                                    to="/social"
                                    className="inline-flex items-center gap-1 text-[9px] text-amber-400 hover:text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0"
                                  >
                                    <span>Belum Terhubung</span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </Link>
                                )}
                              </div>

                              {/* Multi-Account Selector when platform has multiple accounts & is checked */}
                              {isConnected && isChecked && platInfo.accounts.length > 1 && (
                                <div className="mt-2.5 pt-2 border-t border-zinc-800/80 space-y-1.5 pl-5">
                                  <span className="text-[10px] text-zinc-400 font-medium block">Pilih Akun {plat.name}:</span>
                                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                                    {platInfo.accounts.map((acc: any) => {
                                      const accId = String(acc.account_id || acc.id || acc._id);
                                      const currentAccIds = Array.isArray(autopilotSettings?.target_account_ids)
                                        ? autopilotSettings.target_account_ids
                                        : [];
                                      const isAccSelected = currentAccIds.length === 0 || currentAccIds.includes(accId);

                                      return (
                                        <label key={accId} className="flex items-center gap-2 text-[10px] text-zinc-300 hover:text-zinc-100 cursor-pointer select-none">
                                          <input
                                            type="checkbox"
                                            checked={isAccSelected}
                                            onChange={(e) => {
                                              if (!autopilotSettings) return;
                                              let updatedAccs: string[];
                                              if (e.target.checked) {
                                                updatedAccs = currentAccIds.length === 0
                                                  ? [accId]
                                                  : Array.from(new Set([...currentAccIds, accId]));
                                              } else {
                                                const allPlatIds = platInfo.accounts.map((a: any) => String(a.account_id || a.id || a._id));
                                                const baseList = currentAccIds.length === 0 ? allPlatIds : currentAccIds;
                                                updatedAccs = baseList.filter((id: string) => id !== accId);
                                              }
                                              setAutopilotSettings({
                                                ...autopilotSettings,
                                                target_account_ids: updatedAccs,
                                              });
                                            }}
                                            className="rounded border-zinc-700 bg-zinc-800 text-violet-500 focus:ring-violet-500/30 h-3 w-3"
                                          />
                                          <span className="truncate">{acc.name || acc.username} {acc.username ? `(@${acc.username})` : ""}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-800/80">
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Jam Eksekusi Harian (WIB)</label>
                          <Input
                            type="time"
                            value={autopilotSettings?.run_time || "05:00"}
                            onChange={(e) => {
                              if (autopilotSettings) {
                                setAutopilotSettings({ ...autopilotSettings, run_time: e.target.value });
                              }
                            }}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Mode Jadwal Post</label>
                          <Select
                            value={autopilotSettings?.schedule_mode || "ai"}
                            onChange={(e) => {
                              if (autopilotSettings) {
                                setAutopilotSettings({ ...autopilotSettings, schedule_mode: e.target.value });
                              }
                            }}
                            options={[
                              { value: "ai", label: "AI Same-Day Spread (Sebar berkala)" },
                              { value: "instant", label: "Instant Post (Langsung tayang)" },
                              { value: "custom", label: "Custom Schedule Time" },
                            ]}
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] text-zinc-400 block">Target Qty Video Diposting</label>
                            <span className="text-[10px] text-violet-400 font-semibold">
                              {autopilotSettings?.post_clips_count ?? 5} Klip
                            </span>
                          </div>
                          <Input
                            type="number"
                            min={1}
                            max={50}
                            value={autopilotSettings?.post_clips_count ?? 5}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (autopilotSettings && !isNaN(val)) {
                                setAutopilotSettings({
                                  ...autopilotSettings,
                                  post_clips_count: Math.max(1, Math.min(50, val)),
                                });
                              }
                            }}
                            placeholder="5"
                          />
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-violet-950/20 border border-violet-500/20 flex items-start gap-2 text-[11px] text-zinc-400">
                        <Sparkles className="h-4 w-4 text-violet-400 shrink-0 mt-0.5" />
                        <span>
                          <strong className="text-zinc-200">Smart Virality Filter:</strong> Jika video menghasilkan banyak klip (misal 10 video), sistem hanya akan memilih <strong className="text-violet-300">{autopilotSettings?.post_clips_count ?? 5} klip terbaik</strong> dengan potensi views dan likes tertinggi (berdasarkan skor analisis AI) untuk diposting ke media sosial.
                        </span>
                      </div>
                    </Card>

                    {/* Save Settings Action Bar */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 shadow-sm">
                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <Check className="h-3.5 w-3.5 text-violet-400" />
                        <span>Simpan seluruh konfigurasi Autopilot (niche, target akun, jadwal &amp; kuota).</span>
                      </div>
                      <Button
                        onClick={handleSaveAutopilot}
                        loading={isSavingAutopilot}
                        icon={<Save className="h-3.5 w-3.5" />}
                        size="sm"
                        variant="primary"
                      >
                        Simpan Pengaturan Autopilot
                      </Button>
                    </div>
                  </div>

                  {/* Right Column: History */}
                  <div className="lg:col-span-5 space-y-4">
                    {/* Recent Autopilot Runs */}
                    <Card className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                          <Film className="h-3.5 w-3.5 text-zinc-400" />
                          Riwayat Eksekusi Harian
                        </span>
                        <Button
                          onClick={loadAutopilotData}
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          icon={<RefreshCw className="h-2.5 w-2.5" />}
                        >
                          Refresh
                        </Button>
                      </div>

                      {autopilotHistory.length === 0 ? (
                        <div className="p-6 text-center text-xs text-zinc-500">
                          Belum ada riwayat eksekusi Autopilot.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                          {autopilotHistory.map((run: any) => (
                            <div
                              key={run.id}
                              className="p-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/40 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-zinc-200 text-[11px] truncate max-w-[200px]" title={run.video_title}>
                                  {run.video_title || "YouTube Video"}
                                </span>
                                <Badge variant={run.status === "completed" ? "success" : run.status === "submitted" ? "warning" : "error"} className="text-[9px]">
                                  {run.status}
                                </Badge>
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                                <span>Tanggal: {run.run_date}</span>
                                <span className="text-violet-400 font-mono">Job #{run.job_id}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "hermes_video_gen" && (
          <div className="space-y-5">
            {/* Header info banner */}
            <div className="rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-950/40 via-blue-950/30 to-zinc-900/60 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                  <Video className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                    Hermes Video Generator — Trending Discovery &amp; Auto-Post
                    <Badge variant="default" className="text-[9px] uppercase font-bold text-cyan-300 border-cyan-500/30 bg-cyan-500/10">
                      3-5 Video/Hari
                    </Badge>
                    <Badge variant="default" className="text-[9px] uppercase font-bold text-amber-300 border-amber-500/30 bg-amber-500/10">
                      Footage HD (720p+)
                    </Badge>
                  </h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Hermes memindai YouTube Data API v3, Google Trends, TikTok, dan Gemini AI untuk menemukan topik paling ramai setiap hari, lalu memprosesnya menjadi video lengkap (Hook, Subtitle, AI Text, Thumbnail, Watermark, Transition, &amp; CTA) dan otomatis memposting ke akun sosial media terpilih.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Badge
                  variant={hermesVideogenCanRun ? "success" : "warning"}
                  className="px-3 py-1 text-xs font-semibold"
                >
                  {hermesVideogenQuota ? `${hermesVideogenQuota.today_created || 0}/${hermesVideogenQuota.daily_target || 3} Video Hari Ini` : "Kuota Harian: 3-5 Video"}
                </Badge>
              </div>
            </div>

            {isLoadingHermesVideogen ? (
              <Card className="p-8 text-center">
                <RefreshCw className="h-6 w-6 text-cyan-400 animate-spin mx-auto mb-2" />
                <p className="text-xs text-zinc-400">Memuat konfigurasi Hermes Video Generator Auto-Post...</p>
              </Card>
            ) : (
              <div className="space-y-5">
                {/* 1. TOP ROW: Master Switch & Trending Discovery (Col-7) | Status Kuota & Manual Run (Col-5) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-4">
                    {/* Master Switch Card */}
                    <Card className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "h-10 w-10 rounded-xl flex items-center justify-center transition-colors border",
                            hermesVideogenSettings?.enabled
                              ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-400"
                              : "bg-zinc-800/80 border-zinc-700 text-zinc-500"
                          )}>
                            <Zap className="h-5 w-5" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-zinc-100">Aktifkan Hermes Video Generator Auto-Post</span>
                              <Badge variant={hermesVideogenSettings?.enabled ? "success" : "default"}>
                                {hermesVideogenSettings?.enabled ? "AKTIF" : "NONAKTIF"}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {hermesVideogenSettings?.enabled
                                ? `Berjalan otomatis setiap hari pada jam ${hermesVideogenSettings.run_time || "06:00"} WIB (${hermesVideogenSettings.daily_video_count || 3} video/hari)`
                                : "Aktifkan untuk mulai mencari topik trending dan merender video harian otomatis."}
                            </p>
                          </div>
                        </div>

                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hermesVideogenSettings?.enabled || false}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, enabled: e.target.checked });
                              }
                            }}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-cyan-500"></div>
                        </label>
                      </div>
                    </Card>

                    {/* Target Region & Daily Quota */}
                    <Card className="p-4 space-y-3">
                      <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                        <Globe className="h-3.5 w-3.5 text-cyan-400" />
                        Target Wilayah &amp; Kuota Video Harian
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Negara / Region Sumber Trending</label>
                          <Select
                            value={hermesVideogenSettings?.target_region || "ID"}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, target_region: e.target.value });
                              }
                            }}
                            options={[
                              { value: "ID", label: "Indonesia (Top Trending Lokal)" },
                              { value: "GLOBAL", label: "Worldwide / Global (Internasional)" },
                              { value: "US", label: "United States" },
                              { value: "MY", label: "Malaysia" },
                              { value: "SG", label: "Singapore" },
                              { value: "JP", label: "Japan" },
                              { value: "GB", label: "United Kingdom" },
                            ]}
                          />
                        </div>

                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Jumlah Video per Hari (3 - 5)</label>
                          <Select
                            value={String(hermesVideogenSettings?.daily_video_count || 3)}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({
                                  ...hermesVideogenSettings,
                                  daily_video_count: parseInt(e.target.value) || 3,
                                });
                              }
                            }}
                            options={[
                              { value: "3", label: "3 Video / Hari (Rekomendasi Default)" },
                              { value: "4", label: "4 Video / Hari" },
                              { value: "5", label: "5 Video / Hari (Maksimal)" },
                            ]}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] text-zinc-400 block mb-1">Niche / Topik Khusus (Opsional)</label>
                        <Input
                          placeholder="Contoh: Teknologi, Fakta Unik, AI, Bisnis, Kesehatan (kosongkan untuk general trending)"
                          value={hermesVideogenSettings?.niche_focus || ""}
                          onChange={(e) => {
                            if (hermesVideogenSettings) {
                              setHermesVideogenSettings({ ...hermesVideogenSettings, niche_focus: e.target.value });
                            }
                          }}
                        />
                      </div>
                    </Card>

                    {/* Multi-source Signals */}
                    <Card className="p-4 space-y-3">
                      <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-cyan-400" />
                        Multi-Source Sinyal Trending (Kombinasi Platform)
                      </h3>
                      <p className="text-[11px] text-zinc-400">
                        Hermes mengumpulkan trending topic dari berbagai platform teratas untuk memastikan topik relevan dan viral:
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {[
                          { id: "google", label: "Google Trends / Pytrends", desc: "Volume pencarian real-time" },
                          { id: "youtube", label: "YouTube Data API v3", desc: "Grafik video viral & mostPopular" },
                          { id: "tiktok", label: "TikTok Trending Search", desc: "Topik ramai di FYP TikTok" },
                          { id: "gemini", label: "Gemini AI Synthesis", desc: "Kurasi sudut pandang & hook viral" },
                        ].map((src) => {
                          const currentSources = (hermesVideogenSettings?.trending_sources || "google,youtube,tiktok,gemini").split(",").map(s => s.trim().toLowerCase());
                          const isChecked = currentSources.includes(src.id);

                          return (
                            <label
                              key={src.id}
                              className={cn(
                                "flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-all",
                                isChecked
                                  ? "bg-cyan-500/10 border-cyan-500/30 text-zinc-100"
                                  : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (!hermesVideogenSettings) return;
                                  let updated: string[];
                                  if (e.target.checked) {
                                    updated = Array.from(new Set([...currentSources, src.id]));
                                  } else {
                                    updated = currentSources.filter(s => s !== src.id);
                                  }
                                  if (updated.length === 0) updated = ["google"];
                                  setHermesVideogenSettings({
                                    ...hermesVideogenSettings,
                                    trending_sources: updated.join(","),
                                  });
                                }}
                                className="mt-0.5 rounded border-zinc-700 bg-zinc-800 text-cyan-500 focus:ring-cyan-500/30 h-3.5 w-3.5"
                              />
                              <div>
                                <div className="text-xs font-semibold">{src.label}</div>
                                <div className="text-[10px] text-zinc-400">{src.desc}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </Card>
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    {/* Execution Control Card */}
                    <Card className="p-4 border-cyan-500/20 bg-gradient-to-b from-cyan-950/20 to-zinc-900/60 space-y-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                          <Play className="h-3.5 w-3.5 text-cyan-400" />
                          Status Eksekusi &amp; Manual Trigger
                        </span>
                        <Badge variant={hermesVideogenCanRun ? "success" : "default"}>
                          {hermesVideogenQuota ? `${hermesVideogenQuota.today_created || 0}/${hermesVideogenQuota.daily_target || 3} Video` : "Kuota: 3-5 Video"}
                        </Badge>
                      </div>

                      <div className="p-3 rounded-lg bg-zinc-900/80 border border-zinc-800 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Target Harian:</span>
                          <span className="font-semibold text-zinc-200">{hermesVideogenSettings?.daily_video_count || 3} Video / Hari</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Video Dibuat Hari Ini:</span>
                          <span className="font-semibold text-cyan-400">{hermesVideogenQuota?.today_created || 0} Video</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Sisa Kuota Hari Ini:</span>
                          <span className="font-semibold text-emerald-400">{hermesVideogenQuota?.remaining ?? (hermesVideogenSettings?.daily_video_count || 3)} Video</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-400">Terakhir Dijalankan:</span>
                          <span className="font-mono text-[10px] text-zinc-400">{hermesVideogenSettings?.last_run_at || "Belum pernah"}</span>
                        </div>
                      </div>

                      <div className="space-y-2 pt-1">
                        <Button
                          onClick={() => handleTriggerHermesVideoGen(false)}
                          loading={isRunningHermesVideogen}
                          disabled={!hermesVideogenCanRun}
                          className="w-full"
                          variant="primary"
                          icon={<Play className="h-4 w-4" />}
                        >
                          {hermesVideogenCanRun
                            ? `Jalankan Sekarang (${hermesVideogenQuota?.remaining ?? (hermesVideogenSettings?.daily_video_count || 3)} Video)`
                            : "Kuota Hari Ini Sudah Terpenuhi"}
                        </Button>

                        {!hermesVideogenCanRun && (
                          <Button
                            onClick={() => handleTriggerHermesVideoGen(true)}
                            loading={isRunningHermesVideogen}
                            className="w-full text-xs text-zinc-400 hover:text-zinc-200"
                            variant="ghost"
                            size="sm"
                          >
                            Paksa Jalankan Ulang (Force Run)
                          </Button>
                        )}
                      </div>
                    </Card>
                  </div>
                </div>

                {/* 2. DEDICATED FULL-WIDTH SECTION: Preset Style Visual & Interactive 9:16 Preview (Hook, Subtitle, CTA) */}
                <Card className="p-4 sm:p-5">
                  <ErrorBoundary fallbackTitle="Pratinjau Preset Hermes Video Generator">
                    <AutopilotPresetPreview
                      selectedSlug={hermesVideogenSettings?.preset_slug || "default"}
                      onSelectSlug={async (slug) => {
                        if (hermesVideogenSettings) {
                          const chosenPreset = hermesVideogenPresets.find(p => p.slug === slug || p.name === slug);
                          const updated: any = {
                            ...hermesVideogenSettings,
                            preset_slug: slug,
                          };
                          if (chosenPreset) {
                            if (chosenPreset.target_aspect_ratio) {
                              updated.aspect_ratio = chosenPreset.target_aspect_ratio;
                            }
                            if (chosenPreset.watermark_style) {
                              updated.watermark_enabled = Boolean(chosenPreset.watermark_style.enabled);
                              if (chosenPreset.watermark_style.text) {
                                updated.watermark_text = chosenPreset.watermark_style.text;
                              }
                            }
                            if (chosenPreset.cta_style) {
                              updated.cta_enabled = Boolean(chosenPreset.cta_style.enabled);
                              if (chosenPreset.cta_style.headline) {
                                updated.cta_headline = chosenPreset.cta_style.headline;
                              }
                              if (chosenPreset.cta_style.buttonText) {
                                updated.cta_button_text = chosenPreset.cta_style.buttonText;
                              }
                            }
                          }
                          setHermesVideogenSettings(updated);
                          try {
                            const res = await hermesVideoGenApi.updateSettings(updated);
                            if (res && res.data) {
                              setHermesVideogenSettings(res.data);
                            }
                            toast.success(`Preset '${chosenPreset?.name || slug}' aktif & tersimpan untuk Hermes Video Generator!`);
                          } catch (e: any) {
                            console.warn("Auto-save hermes videogen preset failed:", e);
                            toast.info(`Preset '${chosenPreset?.name || slug}' dipilih. Klik 'Simpan Pengaturan Hermes' untuk menyimpan.`);
                          }
                        }
                      }}
                      presets={hermesVideogenPresets}
                      onOpenEditor={handleOpenStyleEditor}
                      accentColor="cyan"
                      title="2. Preset Style Visual & Live Preview (Hook, Subtitle, CTA)"
                      subTitle="Pilih Style Preset di sebelah kiri untuk melihat visual Hook, Subtitle, dan CTA secara interaktif di layar 9:16 sebelah kanan. Format dan rasio otomatis disinkronkan."
                    />
                  </ErrorBoundary>
                </Card>

                {/* 3. FULL-WIDTH PIPELINE OVERRIDES & BRANDING */}
                <Card className="p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-cyan-400" />
                      3. Elemen Video Pipeline &amp; Pengaturan Tambahan
                    </h3>
                    <span className="text-[11px] text-zinc-400">
                      Preset aktif: <strong className="text-cyan-300">{hermesVideogenPresets.find(p => p.slug === hermesVideogenSettings?.preset_slug || p.name === hermesVideogenSettings?.preset_slug)?.name || hermesVideogenSettings?.preset_slug || "Default"}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1">Aspek Rasio Output</label>
                      <Select
                        value={hermesVideogenSettings?.aspect_ratio || "9:16"}
                        onChange={(e) => {
                          if (hermesVideogenSettings) {
                            setHermesVideogenSettings({ ...hermesVideogenSettings, aspect_ratio: e.target.value });
                          }
                        }}
                        options={[
                          { value: "9:16", label: "9:16 (Vertical Shorts / TikTok / Reels)" },
                          { value: "16:9", label: "16:9 (Horizontal YouTube Standar)" },
                          { value: "1:1", label: "1:1 (Square Feed Instagram)" },
                        ]}
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-zinc-400 block mb-1">Gaya Transisi Antar Scene</label>
                      <Select
                        value={hermesVideogenSettings?.transition_style || "dissolve"}
                        onChange={(e) => {
                          if (hermesVideogenSettings) {
                            setHermesVideogenSettings({ ...hermesVideogenSettings, transition_style: e.target.value });
                          }
                        }}
                        options={[
                          { value: "dissolve", label: "Cross Dissolve (Halus)" },
                          { value: "fade", label: "Fade to Black" },
                          { value: "slideleft", label: "Slide Left (Dinamis)" },
                          { value: "zoom", label: "Zoom In (Viral Style)" },
                          { value: "pixelize", label: "Pixelate Effect" },
                          { value: "none", label: "Direct Cut (Tanpa transisi)" },
                        ]}
                      />
                    </div>
                  </div>

                  {/* Checkbox grid for features */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    <label className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/40 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hermesVideogenSettings?.hook_enabled ?? true}
                        onChange={(e) => {
                          if (hermesVideogenSettings) {
                            setHermesVideogenSettings({ ...hermesVideogenSettings, hook_enabled: e.target.checked });
                          }
                        }}
                        className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 h-3.5 w-3.5"
                      />
                      <span className="inline-flex items-center gap-1.5">
                        <Zap className="h-3.5 w-3.5 text-amber-400" />
                        Hook Visual
                      </span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/40 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hermesVideogenSettings?.subtitles_enabled ?? true}
                        onChange={(e) => {
                          if (hermesVideogenSettings) {
                            setHermesVideogenSettings({ ...hermesVideogenSettings, subtitles_enabled: e.target.checked });
                          }
                        }}
                        className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 h-3.5 w-3.5"
                      />
                      <span className="inline-flex items-center gap-1.5">
                        <MessageSquare className="h-3.5 w-3.5 text-blue-400" />
                        Subtitle AI
                      </span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/40 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hermesVideogenSettings?.ai_text_enabled ?? true}
                        onChange={(e) => {
                          if (hermesVideogenSettings) {
                            setHermesVideogenSettings({ ...hermesVideogenSettings, ai_text_enabled: e.target.checked });
                          }
                        }}
                        className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 h-3.5 w-3.5"
                      />
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-purple-400" />
                        AI Text Overlay
                      </span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-lg border border-zinc-800 bg-zinc-900/40 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hermesVideogenSettings?.thumbnail_enabled ?? true}
                        onChange={(e) => {
                          if (hermesVideogenSettings) {
                            setHermesVideogenSettings({ ...hermesVideogenSettings, thumbnail_enabled: e.target.checked });
                          }
                        }}
                        className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 h-3.5 w-3.5"
                      />
                      <span className="inline-flex items-center gap-1.5">
                        <ImageIcon className="h-3.5 w-3.5 text-emerald-400" />
                        Auto Thumbnail
                      </span>
                    </label>
                  </div>

                  {/* Watermark & CTA Configurations in 2 columns */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-zinc-800/80">
                    {/* Watermark Config */}
                    <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/30 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hermesVideogenSettings?.watermark_enabled ?? false}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, watermark_enabled: e.target.checked });
                              }
                            }}
                            className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 h-3.5 w-3.5"
                          />
                          <span>Watermark Branding</span>
                        </label>
                        <Badge variant={hermesVideogenSettings?.watermark_enabled ? "success" : "default"} className="text-[9px]">
                          {hermesVideogenSettings?.watermark_enabled ? "AKTIF" : "OFF"}
                        </Badge>
                      </div>

                      {hermesVideogenSettings?.watermark_enabled && (
                        <div className="space-y-2 pt-1">
                          <Input
                            placeholder="Teks Watermark (contoh: @cliperhub atau Channel Anda)"
                            value={hermesVideogenSettings?.watermark_text || ""}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, watermark_text: e.target.value });
                              }
                            }}
                          />
                          <p className="text-[10px] text-zinc-400">
                            Posisi: Kanan Atas (Top-Right) dengan opacity 80% &amp; shadow tipis.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* CTA Outro Config */}
                    <div className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-900/30 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hermesVideogenSettings?.cta_enabled ?? true}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, cta_enabled: e.target.checked });
                              }
                            }}
                            className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 h-3.5 w-3.5"
                          />
                          <span>Outro Call-To-Action (CTA)</span>
                        </label>
                        <Badge variant={hermesVideogenSettings?.cta_enabled ? "success" : "default"} className="text-[9px]">
                          {hermesVideogenSettings?.cta_enabled ? "AKTIF" : "OFF"}
                        </Badge>
                      </div>

                      {hermesVideogenSettings?.cta_enabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          <div>
                            <label className="text-[10px] text-zinc-400 block mb-0.5">Headline Ajakan (CTA)</label>
                            <Input
                              placeholder="Contoh: Follow untuk info viral harian!"
                              value={hermesVideogenSettings?.cta_headline || hermesVideogenSettings?.cta_text || "Follow for more"}
                              onChange={(e) => {
                                if (hermesVideogenSettings) {
                                  setHermesVideogenSettings({
                                    ...hermesVideogenSettings,
                                    cta_headline: e.target.value,
                                    cta_text: e.target.value,
                                  });
                                }
                              }}
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-zinc-400 block mb-0.5">Teks Tombol CTA</label>
                            <Input
                              placeholder="FOLLOW, KLIK LINK, COBA SEKARANG"
                              value={hermesVideogenSettings?.cta_button_text || "FOLLOW"}
                              onChange={(e) => {
                                if (hermesVideogenSettings) {
                                  setHermesVideogenSettings({ ...hermesVideogenSettings, cta_button_text: e.target.value });
                                }
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>

                {/* 4. BOTTOM ROW: Target Social Accounts (Col-7) | Riwayat Video Trending (Col-5) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-7 space-y-4">
                    {/* Social Auto-Post & Schedule Settings */}
                    <Card className="p-4 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Send className="h-4 w-4 text-cyan-400" />
                          <h3 className="text-xs font-semibold text-zinc-200">4. Target Akun Media Sosial &amp; Auto-Post</h3>
                        </div>
                        <Link
                          to="/social"
                          className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 hover:underline"
                        >
                          <span>Kelola Akun Sosial</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>

                      <p className="text-[11px] text-zinc-400">
                        Pilih platform media sosial untuk otomatis memposting video trending yang telah selesai diproses. Anda dapat mencentang akun spesifik yang ingin diposting jika memiliki lebih dari 1 akun:
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        {[
                          { id: "tiktok", name: "TikTok", icon: Film },
                          { id: "instagram", name: "Instagram Reels", icon: Camera },
                          { id: "youtube", name: "YouTube Shorts", icon: Play },
                          { id: "facebook", name: "Facebook", icon: Share2 },
                        ].map((plat) => {
                          const platInfo = getHermesVideogenPlatInfo(plat.id);
                          const isConnected = platInfo.connected;
                          const currentPlats = (hermesVideogenSettings?.target_platforms || "tiktok,instagram,youtube").toLowerCase().split(",").map(p => p.trim());
                          const isChecked = isConnected && currentPlats.includes(plat.id);
                          const IconComp = plat.icon;

                          return (
                            <div
                              key={plat.id}
                              className={cn(
                                "p-3 rounded-xl border text-xs transition-all flex flex-col justify-between min-w-0",
                                !isConnected
                                  ? "bg-zinc-950/40 border-zinc-800/60 opacity-65 cursor-not-allowed"
                                  : isChecked
                                  ? "bg-cyan-950/30 border-cyan-500/50 text-cyan-200 shadow-sm shadow-cyan-950/20"
                                  : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-900/80"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <label className={cn(
                                  "flex items-center gap-2 select-none min-w-0",
                                  isConnected ? "cursor-pointer" : "cursor-not-allowed"
                                )}>
                                  <input
                                    type="checkbox"
                                    disabled={!isConnected}
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (!hermesVideogenSettings || !isConnected) return;
                                      let updated: string[];
                                      if (e.target.checked) {
                                        updated = Array.from(new Set([...currentPlats, plat.id]));
                                      } else {
                                        updated = currentPlats.filter(p => p !== plat.id);
                                      }
                                      setHermesVideogenSettings({
                                        ...hermesVideogenSettings,
                                        target_platforms: updated.filter(Boolean).join(","),
                                      });
                                    }}
                                    className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 focus:ring-cyan-500/30 h-4 w-4 shrink-0 disabled:opacity-40"
                                  />
                                  <div className={cn(
                                    "w-6 h-6 rounded-md flex items-center justify-center shrink-0",
                                    isChecked ? "bg-cyan-500/20 text-cyan-300" : isConnected ? "bg-zinc-800 text-zinc-400" : "bg-zinc-900 text-zinc-600"
                                  )}>
                                    <IconComp className="h-3.5 w-3.5" />
                                  </div>
                                  <span className={cn(
                                    "font-medium text-xs truncate",
                                    !isConnected ? "text-zinc-500" : isChecked ? "text-cyan-100 font-semibold" : "text-zinc-300"
                                  )}>
                                    {plat.name}
                                  </span>
                                </label>

                                {isConnected ? (
                                  <span className="text-[10px] bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-500/20 font-medium shrink-0 whitespace-nowrap">
                                    {platInfo.count} Akun
                                  </span>
                                ) : (
                                  <Link
                                    to="/social"
                                    className="inline-flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20 shrink-0 whitespace-nowrap hover:bg-amber-500/20 transition-colors"
                                  >
                                    <span>Belum Terhubung</span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </Link>
                                )}
                              </div>

                              {/* Multi-Account Selector when platform has accounts & is checked */}
                              {isConnected && isChecked && platInfo.accounts.length > 0 && (
                                <div className="mt-2.5 pt-2 border-t border-cyan-500/20 space-y-1.5 pl-6">
                                  <span className="text-[10px] text-cyan-400/80 font-medium block">Pilih Akun {plat.name}:</span>
                                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                                    {platInfo.accounts.map((acc: any) => {
                                      const accId = String(acc.account_id || acc.id || acc._id);
                                      const currentAccIds = Array.isArray(hermesVideogenSettings?.target_account_ids)
                                        ? hermesVideogenSettings.target_account_ids
                                        : [];
                                      const isAccSelected = currentAccIds.length === 0 || currentAccIds.includes(accId);

                                      return (
                                        <label key={accId} className="flex items-center gap-2 text-[10px] text-zinc-300 hover:text-zinc-100 cursor-pointer select-none">
                                          <input
                                            type="checkbox"
                                            checked={isAccSelected}
                                            onChange={(e) => {
                                              if (!hermesVideogenSettings) return;
                                              let updatedAccs: string[];
                                              if (e.target.checked) {
                                                updatedAccs = currentAccIds.length === 0
                                                  ? [accId]
                                                  : Array.from(new Set([...currentAccIds, accId]));
                                              } else {
                                                const allPlatIds = platInfo.accounts.map((a: any) => String(a.account_id || a.id || a._id));
                                                const baseList = currentAccIds.length === 0 ? allPlatIds : currentAccIds;
                                                updatedAccs = baseList.filter((id: string) => id !== accId);
                                              }
                                              setHermesVideogenSettings({
                                                ...hermesVideogenSettings,
                                                target_account_ids: updatedAccs,
                                              });
                                            }}
                                            className="rounded border-zinc-700 bg-zinc-800 text-cyan-500 focus:ring-cyan-500/30 h-3 w-3 shrink-0"
                                          />
                                          <span className="truncate">{acc.name || acc.username} {acc.username ? `(@${acc.username})` : ""}</span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-zinc-800/80">
                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Jam Eksekusi Harian (WIB)</label>
                          <Input
                            type="time"
                            value={hermesVideogenSettings?.run_time || "06:00"}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, run_time: e.target.value });
                              }
                            }}
                          />
                          <p className="text-[10px] text-zinc-500 mt-1">Waktu mulai pemindaian tren dan perenderan video harian.</p>
                        </div>

                        <div>
                          <label className="text-[11px] text-zinc-400 block mb-1">Mode Jadwal Post</label>
                          <Select
                            value={hermesVideogenSettings?.schedule_mode || "ai"}
                            onChange={(e) => {
                              if (hermesVideogenSettings) {
                                setHermesVideogenSettings({ ...hermesVideogenSettings, schedule_mode: e.target.value });
                              }
                            }}
                            options={[
                              { value: "ai", label: "AI Same-Day Spread (Optimal)" },
                              { value: "instant", label: "Instant Post (Langsung Tayang)" },
                              { value: "custom", label: "Custom Time (Sesuai Jam Eksekusi)" },
                            ]}
                          />
                          <p className="text-[10px] text-zinc-500 mt-1">
                            {hermesVideogenSettings?.schedule_mode === "instant"
                              ? "Video langsung diposting segera setelah perenderan selesai."
                              : hermesVideogenSettings?.schedule_mode === "custom"
                              ? "Video diposting tepat sesuai jam eksekusi harian."
                              : "AI menyebarkan jadwal post di jam prime-time audiens hari ini."}
                          </p>
                        </div>
                      </div>
                    </Card>

                    {/* Save Settings Action Bar */}
                    <div className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 shadow-sm">
                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <Check className="h-3.5 w-3.5 text-cyan-400" />
                        <span>Simpan seluruh konfigurasi Hermes Video Generator.</span>
                      </div>
                      <Button
                        onClick={handleSaveHermesVideoGen}
                        loading={isSavingHermesVideogen}
                        icon={<Save className="h-3.5 w-3.5" />}
                        size="sm"
                        variant="primary"
                      >
                        Simpan Pengaturan Hermes
                      </Button>
                    </div>
                  </div>

                  {/* Right Column: History of Runs */}
                  <div className="lg:col-span-5 space-y-4">
                    <Card className="p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                          <Film className="h-3.5 w-3.5 text-zinc-400" />
                          Riwayat Video Trending &amp; Auto-Post
                        </span>
                        <Button
                          onClick={loadHermesVideoGenData}
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[10px]"
                          icon={<RefreshCw className="h-2.5 w-2.5" />}
                        >
                          Refresh
                        </Button>
                      </div>

                      {hermesVideogenHistory.length === 0 ? (
                        <div className="p-6 text-center text-xs text-zinc-500">
                          Belum ada riwayat video dari Hermes Video Generator.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                          {hermesVideogenHistory.map((run) => (
                            <div
                              key={run.id}
                              className="p-2.5 rounded-lg border border-zinc-800/80 bg-zinc-900/40 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-zinc-200 text-[11px] truncate max-w-[220px]" title={run.topic || run.trending_topic}>
                                  {run.topic || run.trending_topic || "Trending Video"}
                                </span>
                                <Badge
                                  variant={run.status === "completed" ? "success" : run.status === "failed" ? "error" : "warning"}
                                  className="text-[9px]"
                                >
                                  {run.status}
                                </Badge>
                              </div>

                              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                                <span>Sumber: {run.source || run.trending_source || "Multi-source"}</span>
                                <span className="text-cyan-400 font-mono">Job #{run.video_job_id}</span>
                              </div>

                              {run.social_posts_scheduled > 0 && (
                                <div className="text-[10px] text-emerald-400 flex items-center gap-1">
                                  <Check className="h-3 w-3" />
                                  <span>{run.social_posts_scheduled} postingan media sosial terjadwal</span>
                                </div>
                              )}

                              {run.video_job_id && (
                                <div className="flex items-center gap-2 pt-1 border-t border-zinc-800/60">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewVideoJobId(String(run.video_job_id))}
                                    className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20 text-[10px] font-medium transition"
                                  >
                                    <Eye className="h-3 w-3" />
                                    <span>Lihat Video</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadHermesVideo(run.video_job_id)}
                                    className="flex items-center justify-center gap-1 py-1 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-zinc-100 text-[10px] font-medium transition"
                                    title="Unduh file MP4"
                                  >
                                    <Download className="h-3 w-3" />
                                    <span>Download</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "system_config" && (
          <div className="max-w-6xl space-y-4">
            {/* Header info banner */}
            <div className="rounded-xl border border-violet-500/30 bg-gradient-to-r from-violet-950/40 via-indigo-950/30 to-zinc-900/60 p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-500/30 flex items-center justify-center text-violet-300">
                  <HardDrive className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                    Dynamic Database &amp; Runtime Config (RBAC)
                    <Badge variant="default" className="text-[9px] uppercase font-bold text-violet-300 border-violet-500/30 bg-violet-500/10">
                      Live Settings
                    </Badge>
                  </h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Semua konfigurasi di bawah tersimpan di database dan berlaku langsung saat rendering tanpa perlu restart server.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {canEditSecrets && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const next = !sysConfigUnmask;
                      setSysConfigUnmask(next);
                      loadSystemConfig(next);
                    }}
                    icon={sysConfigUnmask ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  >
                    {sysConfigUnmask ? "Mask Secrets" : "Show Secrets"}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={handleSaveSysConfig}
                  loading={isSavingSysConfig}
                  icon={<Save className="h-3.5 w-3.5" />}
                >
                  Save All Config
                </Button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/60 border border-zinc-800 p-3 rounded-xl">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: "Semua Kategori" },
                  { id: "ai_llm", label: "AI & LLM" },
                  { id: "api_keys", label: "API Keys" },
                  { id: "render_limits", label: "Render & Limits" },
                  { id: "vision_reframe", label: "Vision & Reframe" },
                  { id: "broll_effects", label: "B-Roll & Effects" },
                  { id: "storage", label: "Object Storage (MinIO)" },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSysConfigCategory(cat.id)}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-medium transition-colors border",
                      sysConfigCategory === cat.id
                        ? "bg-violet-600 border-violet-500 text-white shadow"
                        : "bg-zinc-800/80 border-zinc-700 text-zinc-400 hover:text-zinc-200"
                    )}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="w-full sm:w-64">
                <input
                  type="text"
                  value={sysConfigSearch}
                  onChange={(e) => setSysConfigSearch(e.target.value)}
                  placeholder="Cari nama setting / deskripsi..."
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            {/* Quick Link Banner to AI Models Tab */}
            {(sysConfigCategory === "ai_llm" || sysConfigCategory === "all" || sysConfigSearch.toLowerCase().includes("nine") || sysConfigSearch.toLowerCase().includes("model") || sysConfigSearch.toLowerCase().includes("combo") || sysConfigSearch.toLowerCase().includes("router")) && (
              <div className="rounded-xl border border-violet-500/30 bg-violet-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <BrainCircuit className="h-4 w-4 text-violet-400 shrink-0" />
                  <span className="text-zinc-300">
                    Pengaturan visual, routing preset, dan live latency benchmark <strong>Model &amp; Combo 9Router</strong> tersedia di tab <strong>AI Models</strong>.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTab("models");
                    navigate("/settings/models");
                  }}
                  icon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  Buka Tab AI Models
                </Button>
              </div>
            )}

            {/* Quick Banner for MinIO Object Storage */}
            {(sysConfigCategory === "storage" || sysConfigCategory === "all" && sysConfigSearch.toLowerCase().includes("minio") || sysConfigSearch.toLowerCase().includes("minio") || sysConfigSearch.toLowerCase().includes("storage")) && (
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <HardDrive className="h-4 w-4 text-sky-400 shrink-0" />
                  <span className="text-zinc-300">
                    Konfigurasi <strong>MinIO Object Storage</strong> dikelola langsung dari database sistem. Perubahan nilai di bawah ini langsung berlaku tanpa perlu mengedit file .env atau restart server.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleTestMinio}
                  disabled={isTestingMinio}
                  icon={isTestingMinio ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <HardDrive className="h-3.5 w-3.5" />}
                >
                  {isTestingMinio ? "Memeriksa Koneksi..." : "Tes Koneksi MinIO"}
                </Button>
              </div>
            )}

            {/* Settings Cards List */}
            {isLoadingSysConfig ? (
              <div className="p-8 text-center text-zinc-500 text-xs">
                <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-violet-400" />
                Memuat konfigurasi sistem dari database...
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sysConfigItems
                  .filter((item) => {
                    // Legacy direct-provider LLM keys hidden behind ALLOW_DIRECT_PROVIDER_FALLBACKS=false.
                    const HIDDEN_KEYS = new Set([
                      "GEMINI_API_KEY",
                      "GEMINI_MODEL",
                      "GEMINI_FALLBACK_MODEL",
                      "GROQ_API_KEY",
                      "GROQ_LLM_MODEL",
                      "GROQ_WHISPER_MODEL",
                      "OLLAMA_BASE_URL",
                      "OLLAMA_MODEL",
                      "LLM_ROTATE_ALL",
                      "LLM_PROVIDER",
                      "ALLOW_DIRECT_PROVIDER_FALLBACKS",
                      "TRANSCRIPTION_PROVIDER",
                      // Redundant internal duplicate aliases (NINE_ROUTER_PASS1_MODEL etc. are shown)
                      "NINE_ROUTER_MODEL_PASS1",
                      "NINE_ROUTER_MODEL_PASS2",
                      "NINE_ROUTER_MODEL_AI_LAYER",
                    ]);
                    if (HIDDEN_KEYS.has(item.key)) return false;
                    if (
                      sysConfigCategory !== "all" &&
                      item.category !== sysConfigCategory &&
                      !(sysConfigCategory === "storage" && item.category === "storage_cdn")
                    ) return false;
                    if (sysConfigSearch.trim()) {
                      const q = sysConfigSearch.toLowerCase();
                      return item.key.toLowerCase().includes(q) || (item.description || "").toLowerCase().includes(q);
                    }
                    return true;
                  })
                  .map((item) => {
                    const currentVal = sysConfigEdits[item.key] !== undefined ? sysConfigEdits[item.key] : item.value;
                    return (
                      <div
                        key={item.key}
                        className="rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-3.5 space-y-2.5 flex flex-col justify-between hover:border-zinc-700 transition-colors"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <code className="text-xs font-mono font-bold text-violet-300 truncate" title={item.key}>
                              {item.key}
                            </code>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className={cn(
                                "px-1.5 py-0.5 rounded text-[8px] font-bold uppercase border",
                                item.min_role === "superadmin" ? "bg-red-500/10 border-red-500/30 text-red-400" :
                                item.min_role === "editor" ? "bg-amber-500/10 border-amber-500/30 text-amber-400" :
                                "bg-zinc-800 border-zinc-700 text-zinc-400"
                              )}>
                                {item.min_role}
                              </span>
                              {item.is_secret && (
                                <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-violet-500/10 border border-violet-500/30 text-violet-400">
                                  Secret
                                </span>
                              )}
                            </div>
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>
                        </div>

                        {/* Input editor based on data_type */}
                        <div className="pt-2 border-t border-zinc-800/60 flex items-center justify-between gap-3">
                          {item.data_type === "bool" ? (
                            <button
                              type="button"
                              onClick={() => {
                                const next = !currentVal;
                                setSysConfigEdits(prev => ({ ...prev, [item.key]: next }));
                              }}
                              className={cn(
                                "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                                currentVal ? "bg-emerald-600" : "bg-zinc-700"
                              )}
                            >
                              <span
                                className={cn(
                                  "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out",
                                  currentVal ? "translate-x-4" : "translate-x-0"
                                )}
                              />
                            </button>
                          ) : item.data_type === "int" || item.data_type === "float" ? (
                            <input
                              type="number"
                              step={item.data_type === "float" ? "0.05" : "1"}
                              value={currentVal ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = item.data_type === "float" ? parseFloat(raw) : parseInt(raw, 10);
                                const min = typeof item.min_value === "number" ? item.min_value : undefined;
                                const max = typeof item.max_value === "number" ? item.max_value : undefined;
                                const v = Number.isNaN(parsed)
                                  ? raw
                                  : Math.min(max ?? parsed, Math.max(min ?? parsed, parsed));
                                setSysConfigEdits(prev => ({ ...prev, [item.key]: v }));
                              }}
                              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-violet-500"
                            />
                          ) : item.is_secret && !sysConfigUnmask ? (
                            <input
                              type="password"
                              value={currentVal ?? ""}
                              onChange={(e) => setSysConfigEdits(prev => ({ ...prev, [item.key]: e.target.value }))}
                              placeholder={item.value ? "••••••••••••" : "Belum diisi..."}
                              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-violet-500"
                            />
                          ) : (
                            <input
                              type="text"
                              value={typeof currentVal === "object" ? JSON.stringify(currentVal) : (currentVal ?? "")}
                              onChange={(e) => setSysConfigEdits(prev => ({ ...prev, [item.key]: e.target.value }))}
                              className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-zinc-200 font-mono focus:outline-none focus:border-violet-500"
                            />
                          )}

                          {isSuperadmin && (
                            <button
                              type="button"
                              onClick={() => handleResetSysConfigKey(item.key)}
                              className="text-[10px] text-zinc-500 hover:text-red-400 shrink-0 transition-colors"
                              title="Reset ke default"
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Style Editor Modal for Preset Customization */}
        {showStyleModal && (
          <StyleEditorModal
            open={showStyleModal}
            onClose={() => {
              setShowStyleModal(false);
              if (tab === "hermes_video_gen") {
                loadHermesVideoGenData();
              } else {
                loadAutopilotData();
              }
            }}
            hookStyle={editorHook}
            subtitleStyle={editorSub}
            textEmphasisStyle={editorTe}
            watermarkStyle={editorWm}
            ctaStyle={editorCta}
            brollStyle={editorBroll}
            autopostStyle={editorAutopost}
            onHookChange={setEditorHook}
            onSubtitleChange={setEditorSub}
            onTextEmphasisChange={setEditorTe}
            onWatermarkChange={setEditorWm}
            onCtaChange={setEditorCta}
            onBrollChange={setEditorBroll}
            onAutopostChange={setEditorAutopost}
            activePresetId={editorActivePresetId}
            onPresetSelect={(id) => setEditorActivePresetId(id)}
            onPresetLoad={async (preset) => {
              if (tab === "hermes_video_gen") {
                if (preset.slug && hermesVideogenSettings) {
                  const updated = { ...hermesVideogenSettings, preset_slug: preset.slug };
                  setHermesVideogenSettings(updated);
                  try {
                    const res = await hermesVideoGenApi.updateSettings(updated);
                    if (res && res.data) {
                      setHermesVideogenSettings(res.data);
                      toast.success(`Preset '${preset.name || preset.slug}' aktif & tersimpan untuk Hermes Video Generator!`);
                    }
                  } catch (e: any) {
                    console.warn("Auto-save hermes videogen preset failed:", e);
                  }
                }
                loadHermesVideoGenData();
              } else {
                if (preset.slug && autopilotSettings) {
                  const updated = { ...autopilotSettings, preset_slug: preset.slug };
                  setAutopilotSettings(updated);
                  try {
                    const res = await autopilotApi.updateSettings(updated);
                    if (res && res.data) {
                      setAutopilotSettings(res.data);
                      toast.success(`Preset '${preset.name || preset.slug}' aktif & tersimpan untuk Hermes Autopilot!`);
                    }
                  } catch (e: any) {
                    console.warn("Auto-save autopilot preset failed:", e);
                  }
                }
                loadAutopilotData();
              }
            }}
            isSuperadmin={isSuperadmin}
          />
        )}

        {/* Hermes Video Generator Video Preview Modal */}
        {previewVideoJobId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in-50">
            <div className="relative w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-4 sm:p-5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Film className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-xs sm:text-sm font-semibold text-zinc-100">Pratinjau Video Hermes</h3>
                  <Badge variant="default" className="text-[9px] font-mono text-cyan-300 bg-cyan-500/10 border-cyan-500/30">
                    Job #{previewVideoJobId}
                  </Badge>
                </div>
                <button
                  onClick={() => setPreviewVideoJobId(null)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="aspect-[9/16] max-h-[60vh] mx-auto overflow-hidden rounded-xl bg-black border border-zinc-800 flex items-center justify-center">
                <video
                  src={`${API_BASE}/api/video-generator/jobs/${previewVideoJobId}/video`}
                  controls
                  autoPlay
                  className="h-full w-full object-contain"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => previewVideoJobId && handleDownloadHermesVideo(previewVideoJobId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-zinc-950 transition shadow-sm"
                >
                  <Download className="h-3.5 w-3.5" /> Download Video
                </button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewVideoJobId(null)}
                >
                  Tutup
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

function FeatureToggle({ icon, label, desc, active, onToggle }: { icon: ReactNode; label: string; desc?: string; active: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} className="w-full flex items-center justify-between rounded-lg border border-zinc-800/60 px-3 py-2.5 hover:border-zinc-700 transition-colors text-left">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-zinc-400 shrink-0">{icon}</span>
        <div><span className="text-xs text-zinc-300 font-medium">{label}</span>{desc && <p className="text-[10px] text-zinc-600">{desc}</p>}</div>
      </div>
      <div className={cn("shrink-0 w-8 h-4 rounded-full relative transition-colors", active ? "bg-emerald-600" : "bg-zinc-700")}>
        <span className={cn("absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white transition-transform", active && "translate-x-4")} />
      </div>
    </button>
  );
}
