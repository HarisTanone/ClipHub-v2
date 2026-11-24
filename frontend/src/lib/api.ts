// Auto-detect API base:
// - If VITE_API_URL is explicitly set, use it.
// - If accessing via domain or standard ports (like Cloudflare Tunnel, jnck.cliperhub.web.id, etc.), use same origin (Nginx proxies /api/ to backend).
// - If accessing via raw IP/localhost with custom ports (e.g. 100.64.5.96:3001, localhost:3000), use port 8000.
export function detectApiBase(): string {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && typeof envUrl === "string" && envUrl.trim() !== "") {
    return envUrl.replace(/\/+$/, "");
  }

  if (typeof window !== "undefined" && window.location && window.location.hostname) {
    const { protocol, hostname, port, origin } = window.location;
    // If accessing directly via raw IP or localhost on non-standard ports without reverse proxy
    if (port && port !== "80" && port !== "443" && (hostname === "localhost" || hostname === "127.0.0.1" || /^(\d+\.){3}\d+$/.test(hostname))) {
      return `${protocol}//${hostname}:8000`;
    }
    // For domains (Cloudflare tunnel, production domains, reverse proxy on port 80/443)
    return origin;
  }

  return "http://localhost:8000";
}
export const API_BASE = detectApiBase();

export interface HookPreviewRequest {
  manifest?: Record<string, unknown> | null;
  preset?: string | null;
  config: Record<string, unknown>;
  text: string;
  frame: number;
}

export interface HookPreviewResponse {
  image_url: string;
  hash: string;
  manifest?: Record<string, unknown>;
}

export function getToken(): string | null {
  return localStorage.getItem("access_token");
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem("access_token", access);
  localStorage.setItem("refresh_token", refresh);
}

export function clearTokens() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem("refresh_token");
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      return null;
    }
    const data = await res.json();
    setTokens(data.access_token, data.refresh_token);
    return data.access_token;
  } catch {
    clearTokens();
    return null;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path}`;
  let token = getToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res = await fetch(url, { ...options, headers });

  if (res.status === 401 && token) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers["Authorization"] = `Bearer ${newToken}`;
      res = await fetch(url, { ...options, headers });
    } else {
      clearTokens();
      window.location.href = "/login";
      throw new Error("Session expired");
    }
  }

  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(res.status, error.detail || "Request failed");
  }

  return res.json();
}

/** Native Hook frame rendered by the backend's canonical render specification. */
export const hookPreviewApi = {
  async render(payload: HookPreviewRequest, signal?: AbortSignal): Promise<HookPreviewResponse> {
    const raw = await request<Record<string, unknown>>("/api/hook-preview", {
      method: "POST",
      body: JSON.stringify(payload),
      signal,
    });
    const body = ((raw.data && typeof raw.data === "object") ? raw.data : raw) as Record<string, unknown>;
    const imageUrl = body.image_url ?? body.imageUrl ?? body.url;
    const hash = body.hash ?? body.image_hash ?? body.spec_hash;
    if (typeof imageUrl !== "string" || !imageUrl.trim() || typeof hash !== "string" || !hash.trim()) {
      throw new Error("Respons preview Hook tidak memiliki image URL/hash yang valid");
    }
    return {
      image_url: imageUrl.startsWith("/") ? `${API_BASE}${imageUrl}` : imageUrl,
      hash,
      manifest: body.manifest as Record<string, unknown> | undefined,
    };
  },
};

async function requestForm<T>(
  path: string,
  formData: FormData,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path}`;
  let token = getToken();

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res = await fetch(url, { ...options, method: options.method || "POST", body: formData, headers });

  if (res.status === 401 && token) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers["Authorization"] = `Bearer ${newToken}`;
      res = await fetch(url, { ...options, method: options.method || "POST", body: formData, headers });
    } else {
      clearTokens();
      window.location.href = "/login";
      throw new Error("Session expired");
    }
  }

  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(res.status, error.detail || "Request failed");
  }

  return res.json();
}

async function requestFormWithProgress<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  const url = `${API_BASE}${path}`;
  let token = getToken();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);

    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      };
    }

    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          resolve(json);
        } catch {
          resolve({} as T);
        }
      } else if (xhr.status === 401 && token) {
        const newToken = await refreshAccessToken();
        if (newToken) {
          try {
            const res = await requestFormWithProgress<T>(path, formData, onProgress);
            resolve(res);
          } catch (err) {
            reject(err);
          }
        } else {
          clearTokens();
          window.location.href = "/login";
          reject(new Error("Session expired"));
        }
      } else {
        try {
          const error = JSON.parse(xhr.responseText);
          reject(new ApiError(xhr.status, error.detail || "Upload failed"));
        } catch {
          reject(new ApiError(xhr.status, xhr.statusText || "Upload failed"));
        }
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, "Network error during upload"));
    };

    xhr.ontimeout = () => {
      reject(new ApiError(0, "Upload timed out"));
    };

    xhr.send(formData);
  });
}

async function requestBlob(path: string): Promise<Blob> {
  const url = `${API_BASE}${path}`;
  let token = getToken();
  const headers: Record<string, string> = { Accept: "image/*" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res = await fetch(url, { headers });
  if (res.status === 401 && token) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.Authorization = `Bearer ${newToken}`;
      res = await fetch(url, { headers });
    } else {
      clearTokens();
      window.location.href = "/login";
      throw new Error("Session expired");
    }
  }

  if (!res.ok) {
    const error = await res.json().catch(() => ({ detail: res.statusText }));
    throw new ApiError(res.status, error.detail || "Failed to load image");
  }
  return res.blob();
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

// ─── Auth API ─────────────────────────────────────────────────────────────────

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
  role_id: number;
  permissions: string[];
  is_superadmin: boolean;
  is_premium: boolean;
  is_active: boolean;
  features: string[];
  pipeline: string;
  created_at: string | null;
  last_login_at: string | null;
}

export const auth = {
  async login(email: string, password: string): Promise<LoginResponse> {
    const data = await request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setTokens(data.access_token, data.refresh_token);
    return data;
  },

  async logout(): Promise<void> {
    const refreshToken = localStorage.getItem("refresh_token");
    try {
      await request("/api/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
    } finally {
      clearTokens();
    }
  },

  async me(): Promise<User> {
    const res = await request<{ success: boolean; data: User }>("/api/auth/me");
    return res.data;
  },

  isAuthenticated(): boolean {
    return !!getToken();
  },
};

// ─── RBAC & User Management API ───────────────────────────────────────────────

export interface PermissionItem {
  id: number;
  code: string;
  name: string;
  category: string;
  description?: string;
}

export interface RoleItem {
  id: number;
  name: string;
  description: string;
  is_system: boolean;
  user_count?: number;
  permissions: PermissionItem[];
  created_at?: string;
  updated_at?: string;
}

export interface UserListItem {
  id: number;
  email: string;
  full_name: string;
  is_active: boolean;
  is_premium: boolean;
  role: string;
  role_id: number;
  created_at: string | null;
  last_login_at: string | null;
}

export const rbacApi = {
  async getRoles(): Promise<RoleItem[]> {
    const res = await request<{ success: boolean; data: RoleItem[] }>("/api/auth/roles");
    return res.data || [];
  },

  async createRole(payload: { name: string; description?: string; permission_ids: number[] }): Promise<{ success: boolean; data: any; message?: string }> {
    return request("/api/auth/roles", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateRole(roleId: number, payload: { name?: string; description?: string; permission_ids?: number[] }): Promise<{ success: boolean; message?: string }> {
    return request(`/api/auth/roles/${roleId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async deleteRole(roleId: number): Promise<{ success: boolean; message?: string }> {
    return request(`/api/auth/roles/${roleId}`, {
      method: "DELETE",
    });
  },

  async getPermissions(): Promise<Record<string, PermissionItem[]>> {
    const res = await request<{ success: boolean; data: Record<string, PermissionItem[]> }>("/api/auth/permissions");
    return res.data || {};
  },

  async getUsers(): Promise<UserListItem[]> {
    const res = await request<{ success: boolean; data: UserListItem[] }>("/api/auth/users");
    return res.data || [];
  },

  async createUser(payload: { email: string; password: string; full_name: string; role_id?: number; is_premium?: boolean }): Promise<{ success: boolean; data?: any; message?: string }> {
    return request("/api/auth/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateUser(userId: number, payload: { full_name?: string; role_id?: number; is_active?: boolean; is_premium?: boolean; password?: string }): Promise<{ success: boolean; message?: string }> {
    return request(`/api/auth/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  async deleteUser(userId: number): Promise<{ success: boolean; message?: string }> {
    return request(`/api/auth/users/${userId}`, {
      method: "DELETE",
    });
  },

  async setPremium(userId: number, isPremium: boolean): Promise<boolean> {
    const res = await fetch(`${API_BASE}/api/features/set-premium`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ user_id: userId, is_premium: isPremium }),
    });
    return res.ok;
  },
};

// ─── Jobs API ─────────────────────────────────────────────────────────────────

export interface CreateJobPayload {
  youtube_url: string;
  force_reprocess?: boolean;
  style_preset?: string;
  target_aspect_ratio?: string;
  hook_engine?: string;
  hook_style?: string;
  broll_enabled?: boolean;
  autogrid_enabled?: boolean;
  /** Object image+text cards (OpenCV). Only when broll_enabled. */
  broll_image_overlay?: boolean;
  /** Top stock behind person cutout. Only when broll_enabled. */
  broll_behind_person?: boolean;
  /** Full-frame video splice. Only when broll_enabled. */
  broll_video_footage?: boolean;
  text_emphasis_enabled?: boolean;
  // Remotion fields
  use_remotion?: boolean;
  ai_layer_enabled?: boolean;
  threejs_enabled?: boolean;
  remotion_quality?: string;
  // Full style configs from Custom Style Editor
  hook_style_config?: Record<string, any>;
  subtitle_style_config?: Record<string, any>;
  text_emphasis_style_config?: Record<string, any>;
  watermark_config?: Record<string, any>;
  cta_config?: Record<string, any>;
  processing_mode?: "analyze" | "direct";
  custom_hook?: string;
  // AI Auto-Post to Social Media
  auto_post_social?: boolean;
  auto_post_platforms?: string;
  auto_post_account_ids?: string[];
  auto_post_schedule_mode?: "ai" | "custom" | "instant";
  auto_post_custom_time?: string;
  auto_post_clips_count?: number;
  // Canvas background (16:9 / 1:1 only)
  background_mode?: "template" | "upload" | null;
  background_template_id?: string | null;
  background_image_data_url?: string | null;
  // Custom clips and source job from analyze-review preview step
  custom_clips?: Array<{
    rank: number;
    start: number;
    end: number;
    hook?: string | null;
    score?: number | null;
  }>;
  source_job_id?: string;
}

export type UploadJobPayload = Omit<CreateJobPayload, "youtube_url">;

export interface JobSummary {
  job_id: string;
  youtube_url: string;
  source_type?: string;
  source_label?: string;
  user_id?: number | null;
  user_email?: string | null;
  user_name?: string | null;
  video_title: string;
  status: string;
  video_duration: number | null;
  clips_total: number;
  clips_success: number;
  clips_failed: number;
  style_preset: string | null;
  target_aspect_ratio: string | null;
  pipeline_version: string;
  active_operations?: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface JobListResponse {
  success: boolean;
  data: JobSummary[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
  };
}

export interface JobResponse {
  job_id: string;
  youtube_url: string;
  source_type?: string;
  source_label?: string;
  user_id?: number | null;
  user_email?: string | null;
  user_name?: string | null;
  status: string;
  video_duration: number | null;
  render_progress: string | null;
  error_message: string | null;
  clips_data: any;
  clips_total: number;
  clips_success: number;
  clips_failed: number;
  is_cached?: boolean;
  // v0.4 fields
  style_preset: string | null;
  target_aspect_ratio: string | null;
  // v3.0 Remotion fields
  use_remotion: boolean;
  ai_layer_enabled: boolean;
  threejs_enabled: boolean;
  remotion_quality: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface ClipInfo {
  rank: number;
  score: number | null;
  start: number;
  end: number;
  duration: number;
  hook: string | null;
  reason: string | null;
  captions?: Record<string, string>;
  hashtags?: string[];
  has_words: boolean;
  word_count: number;
  has_final: boolean;
  has_thumbnail: boolean;
  render_status: "ready" | "processing" | "unavailable";
  virality?: {
    score?: number;
    total?: number;
    factors?: string[];
    hook?: number;
    hook_punch?: number;
    retention?: number;
    emotion?: number;
    visual?: number;
    visual_density?: number;
  } | null;
  cta?: { text?: string; type?: string; kind?: string; duration_sec?: number; duration?: number; position?: string } | null;
  retention_hints?: { suggested_cuts?: Array<{ start: number; end: number; reason?: string }> } | null;
  thumb_seek?: number | null;
  object_overlay_events?: Array<Record<string, any>>;
  visual_entities?: Array<Record<string, any>>;
  hyperframes_polish?: {
    template?: string;
    mode?: string;
    events?: number;
    labels?: string[];
    hook_engine?: string;
    subtitle_engine?: string;
    hook_template?: string | null;
    subtitle_template?: string | null;
  } | null;
  top_overlay_events?: Array<Record<string, any>>;
}

export interface JobDetailResponse {
  success: boolean;
  data: {
    job_id: string;
    youtube_url: string;
    source_type?: string;
    source_label?: string;
    user_id?: number | null;
    user_email?: string | null;
    user_name?: string | null;
    status: string;
    video_duration: number | null;
    style_preset: string | null;
    target_aspect_ratio: string | null;
    error_message: string | null;
    clips_total: number;
    clips_success: number;
    clips_failed: number;
    clips: ClipInfo[];
    files: { raw: string[]; final: string[]; thumbnails: string[] };
    created_at: string | null;
    updated_at: string | null;
  };
}

export interface ClipDetailResponse {
  success: boolean;
  data: {
    job_id: string;
    rank: number;
    score: number | null;
    start: number;
    end: number;
    duration: number;
    hook: string | null;
    reason: string | null;
    words: Array<{ word: string; start: number; end: number; highlight?: boolean }>;
    highlights: any[];
    hook_style: string | null;
    hook_style_config: Record<string, any>;
    subtitle_style_config: Record<string, any>;
    text_emphasis_style_config: Record<string, any>;
    text_emphasis_events: Array<Record<string, any>>;
    watermark_config?: Record<string, any>;
    cta_config?: Record<string, any>;
    reframe_layout?: "single" | "double";
    virality?: {
      score?: number;
      total?: number;
      factors?: string[];
      hook?: number;
      hook_punch?: number;
      retention?: number;
      emotion?: number;
      visual?: number;
      visual_density?: number;
    } | null;
    cta?: { text?: string; type?: string; kind?: string; duration_sec?: number; duration?: number; position?: string } | null;
    retention_hints?: { suggested_cuts?: Array<{ start: number; end: number; reason?: string }> } | null;
    thumb_seek?: number | null;
    object_overlay_events?: Array<Record<string, any>>;
    visual_entities?: Array<Record<string, any>>;
    hyperframes_polish?: {
      template?: string;
      mode?: string;
      events?: number;
      labels?: string[];
      hook_engine?: string;
      subtitle_engine?: string;
      hook_template?: string | null;
      subtitle_template?: string | null;
    } | null;
    top_overlay_events?: Array<Record<string, any>>;
    captions?: { tiktok?: string; instagram?: string; youtube?: string; plain?: string };
    hashtags?: string[];
    hook_alts?: Array<{ text: string; style: string; chars?: number }>;
    file_status: { raw: boolean; final: boolean; thumbnail: boolean };
    urls: { raw: string | null; final: string | null; thumbnail: string | null };
  };
}

export interface ProgressResponse {
  success: boolean;
  data: {
    job_id: string;
    status: string;
    is_terminal: boolean;
    progress: {
      current_step: number;
      total_steps: number;
      percentage: number;
      step_name: string | null;
      step_label: string | null;
    };
    clips: {
      total: number;
      success: number;
      failed: number;
      available: number[];
    };
    active_clip?: {
      rank: number;
      total: number;
      stage: string;
      eta_seconds: number | null;
      timestamp?: string;
    } | null;
    clips_progress?: Record<string, {
      status: string;
      stage: string;
      eta_seconds: number | null;
    }>;
    error: string | null;
    timestamps: { created_at: string | null; updated_at: string | null };
    eta?: null | { remaining_seconds: number; estimated_total_seconds: number; elapsed_seconds: number; sample_count: number; basis: string };
  };
  pipeline_steps: Array<{ number: number; name: string; label: string }>;
}

export const jobs = {
  async list(params?: { status?: string; limit?: number; offset?: number }): Promise<JobListResponse> {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.offset) query.set("offset", String(params.offset));
    const qs = query.toString();
    return request<JobListResponse>(`/api/jobs${qs ? `?${qs}` : ""}`);
  },

  async get(jobId: string): Promise<JobResponse> {
    return request<JobResponse>(`/api/jobs/${jobId}`);
  },

  async getDetail(jobId: string): Promise<JobDetailResponse> {
    return request<JobDetailResponse>(`/api/jobs/${jobId}/detail`);
  },

  async create(payload: CreateJobPayload): Promise<JobResponse> {
    return request<JobResponse>("/api/jobs", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async createUpload(
    file: File,
    payload: UploadJobPayload,
    onProgress?: (percent: number) => void
  ): Promise<JobResponse> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("options_json", JSON.stringify(payload));
    return requestFormWithProgress<JobResponse>("/api/jobs/upload", formData, onProgress);
  },

  async cancel(jobId: string): Promise<{ success: boolean; message: string }> {
    return request(`/api/jobs/${jobId}/cancel`, { method: "POST" });
  },

  async reprocess(jobId: string): Promise<JobResponse> {
    return request<JobResponse>(`/api/jobs/${jobId}/reprocess`, { method: "POST" });
  },

  async delete(jobId: string): Promise<{ success: boolean; message: string }> {
    return request(`/api/jobs/${jobId}`, { method: "DELETE" });
  },

  async getProgress(jobId: string): Promise<ProgressResponse> {
    return request<ProgressResponse>(`/api/jobs/${jobId}/progress/poll`);
  },

  getProgressSSEUrl(jobId: string): string {
    return `${API_BASE}/api/jobs/${jobId}/progress`;
  },

  getClipVideoUrl(jobId: string, rank: number): string {
    return `${API_BASE}/api/jobs/${jobId}/clips/${rank}/video`;
  },

  getClipRawUrl(jobId: string, rank: number): string {
    return `${API_BASE}/api/jobs/${jobId}/clips/${rank}/raw`;
  },

  getClipFinalUrl(jobId: string, rank: number, quality?: "original" | "720" | "480" | "360" | "320"): string {
    const q = quality && quality !== "original" ? `?quality=${quality}` : "";
    return `${API_BASE}/api/jobs/${jobId}/clips/${rank}/final${q}`;
  },

  getDownloadAllUrl(jobId: string): string {
    return `${API_BASE}/api/jobs/${jobId}/download-all`;
  },

  getClipThumbUrl(jobId: string, rank: number): string {
    return `${API_BASE}/api/jobs/${jobId}/clips/${rank}/thumb`;
  },

  getClipTranscriptUrl(jobId: string, rank: number, download: boolean = true): string {
    const d = download ? "?download=true" : "";
    return `${API_BASE}/api/jobs/${jobId}/clips/${rank}/transcript${d}`;
  },

  async getClipTranscript(jobId: string, rank: number): Promise<{ success: boolean; data: any }> {
    return request(`/api/jobs/${jobId}/clips/${rank}/transcript`);
  },

  async getSourceThumbBlob(jobId: string): Promise<Blob> {
    return requestBlob(`/api/jobs/${jobId}/source-thumb`);
  },

  async getClipDetail(jobId: string, rank: number): Promise<ClipDetailResponse> {
    return request<ClipDetailResponse>(`/api/jobs/${jobId}/clips/${rank}/detail`);
  },

  async renderAITextPreview(jobId: string, rank: number, frame: number, style: Record<string, any>): Promise<{ success: boolean; image: string; frame: number }> {
    return request(`/api/jobs/${jobId}/clips/${rank}/ai-text-preview`, {
      method: "POST",
      body: JSON.stringify({ frame, text_emphasis_style_config: style }),
    });
  },

  async editHook(jobId: string, rank: number, hookText: string): Promise<any> {
    return request(`/api/jobs/${jobId}/clips/${rank}/hook`, {
      method: "PATCH",
      body: JSON.stringify({ hook_text: hookText }),
    });
  },

  async editStyle(jobId: string, rank: number, hookStyle: string, config?: any, subtitleConfig?: any): Promise<any> {
    return request(`/api/jobs/${jobId}/clips/${rank}/style`, {
      method: "PATCH",
      body: JSON.stringify({ hook_style: hookStyle, hook_style_config: config, subtitle_style_config: subtitleConfig }),
    });
  },

  async rerender(jobId: string, rank: number, options?: {
    hook_text?: string;
    hook_style?: string;
    hook_style_config?: Record<string, any>;
  }): Promise<any> {
    return request(`/api/jobs/${jobId}/clips/${rank}/rerender`, {
      method: "POST",
      body: JSON.stringify(options || {}),
    });
  },

  async restyle(jobId: string, rank: number, options: {
    hook_text?: string;
    hook_style?: string;
    hook_style_config?: Record<string, any>;
    subtitle_style_config?: Record<string, any>;
    text_emphasis_style_config?: Record<string, any>;
    watermark_config?: Record<string, any>;
    cta_config?: Record<string, any>;
    subtitle_enabled?: boolean;
    broll_enabled?: boolean;
  }): Promise<any> {
    return request(`/api/jobs/${jobId}/clips/${rank}/restyle`, {
      method: "POST",
      body: JSON.stringify(options),
    });
  },

  async getClipOperation(jobId: string, rank: number): Promise<{ success: boolean; data: null | { status: string; stage: string; percentage: number; error?: string } }> {
    return request(`/api/jobs/${jobId}/clips/${rank}/operation`);
  },
};

// ─── Health API ───────────────────────────────────────────────────────────────

export interface VideoPreview {
  video_id: string;
  title: string;
  channel: string;
  channel_url: string;
  duration: number;
  duration_string: string;
  view_count: number | null;
  like_count: number | null;
  upload_date: string;
  thumbnail: string;
  description: string;
  cache?: {
    has_cache: boolean;
    has_transcript: boolean;
    last_job_id?: string | null;
    last_status?: string;
    clips_total?: number;
    clips_success?: number;
    processed_at?: string;
    message?: string | null;
  };
}

export const preview = {
  async fetchMetadata(url: string): Promise<VideoPreview> {
    const res = await request<{ success: boolean; data: VideoPreview }>(
      `/api/preview?url=${encodeURIComponent(url)}`
    );
    return res.data;
  },
};

export const system = {
  async health(): Promise<{ status: string; version: string; mode: string }> {
    return request("/health");
  },
};

// ─── Presets API ──────────────────────────────────────────────────────────────

export interface Preset {
  id: number;
  name: string;
  slug?: string;
  hook_style: Record<string, any>;
  subtitle_style: Record<string, any>;
  text_emphasis_style: Record<string, any>;
  watermark_style?: Record<string, any>;
  cta_style?: Record<string, any>;
  broll_style?: Record<string, any>;
  autopost_style?: Record<string, any>;
  created_at: string | null;
  owner_email?: string;
  owner_name?: string;
}

export interface PresetsListResponse {
  success: boolean;
  data: Preset[];
  total: number;
}

export const presets = {
  async list(allUsers: boolean = false): Promise<Preset[]> {
    const query = allUsers ? "?all_users=true" : "";
    const res = await request<PresetsListResponse>(`/api/presets${query}`);
    return res.data;
  },

  async getBySlug(slugOrId: string): Promise<Preset> {
    const res = await request<{ success: boolean; data: Preset }>(`/api/presets/${slugOrId}`);
    return res.data;
  },

  async create(
    name: string,
    hook_style: Record<string, any>,
    subtitle_style: Record<string, any>,
    text_emphasis_style: Record<string, any> = {},
    watermark_style: Record<string, any> = {},
    cta_style: Record<string, any> = {},
    slug?: string,
    broll_style: Record<string, any> = {},
    autopost_style: Record<string, any> = {}
  ): Promise<{ success: boolean; id: number; slug: string; message: string }> {
    return request("/api/presets", {
      method: "POST",
      body: JSON.stringify({
        name,
        slug: slug || undefined,
        hook_style,
        subtitle_style,
        text_emphasis_style,
        watermark_style,
        cta_style,
        broll_style,
        autopost_style,
      }),
    });
  },

  async update(
    id: number,
    name: string,
    hook_style: Record<string, any>,
    subtitle_style: Record<string, any>,
    text_emphasis_style: Record<string, any> = {},
    watermark_style: Record<string, any> = {},
    cta_style: Record<string, any> = {},
    slug?: string,
    broll_style: Record<string, any> = {},
    autopost_style: Record<string, any> = {}
  ): Promise<{ success: boolean; id: number; slug: string; message: string }> {
    return request(`/api/presets/${id}`, {
      method: "PUT",
      body: JSON.stringify({
        name,
        slug: slug || undefined,
        hook_style,
        subtitle_style,
        text_emphasis_style,
        watermark_style,
        cta_style,
        broll_style,
        autopost_style,
      }),
    });
  },

  async remove(id: number): Promise<{ success: boolean; message: string }> {
    return request(`/api/presets/${id}`, { method: "DELETE" });
  },
};

export const presetsApi = presets;

// ─── Social Accounts API ─────────────────────────────────────────────────────

export interface PlatformAccountInfo {
  account_id: string;
  name: string;
  username: string;
  platform: string;
  picture?: string;
  user_id?: number;
}

export interface PlatformsStatusResponse {
  total_accounts: number;
  platforms: Record<
    string,
    {
      connected: boolean;
      count: number;
      accounts: PlatformAccountInfo[];
    }
  >;
  has_any_connected: boolean;
}

export interface TikTokMusicTrack {
  id: string;
  name: string;
  artist: string;
  thumbnail: string;
  duration: number;
  url: string;
  rank: number;
  usage_label: string;
  is_recommended: boolean;
  match_reason?: string;
}

export interface TikTokMusicResponse {
  success: boolean;
  country_code: string;
  date_range: string;
  genre: string;
  requested_genre?: string;
  match_reason?: string;
  total: number;
  tracks: TikTokMusicTrack[];
}

export const socialApi = {
  async getPlatformsStatus(): Promise<PlatformsStatusResponse> {
    return request<PlatformsStatusResponse>("/api/social/accounts/platforms-status");
  },
  async getAccounts(): Promise<{ docs: PlatformAccountInfo[] }> {
    return request("/api/social/accounts?page=1&limit=100");
  },
  async twitterAuthorize(redirect: string): Promise<{ url: string }> {
    return request(`/api/social/twitter/authorize?redirect=${encodeURIComponent(redirect)}`);
  },
  async twitterConnect(code: string): Promise<{ accountId: string }> {
    return request("/api/social/twitter/connect", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  },
  async pinterestAuthorize(redirect: string): Promise<{ url: string }> {
    return request(`/api/social/pinterest/authorize?redirect=${encodeURIComponent(redirect)}`);
  },
  async pinterestConnect(code: string): Promise<{ accountId: string }> {
    return request("/api/social/pinterest/connect", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  },
  async getPinterestBoards(accountId: string): Promise<{ docs: Array<{ id: string; name: string }> }> {
    return request(`/api/social/pinterest/boards?account_id=${encodeURIComponent(accountId)}`);
  },
  async getTikTokTrendingMusic(params?: {
    genre?: string;
    country_code?: string;
    date_range?: string;
    limit?: number;
    search?: string;
    job_id?: string;
    clip_rank?: number;
    title?: string;
    hook?: string;
    topic?: string;
    shuffle_seed?: number;
  }): Promise<TikTokMusicResponse> {
    const q = new URLSearchParams();
    if (params?.genre) q.set("genre", params.genre);
    if (params?.country_code) q.set("country_code", params.country_code);
    if (params?.date_range) q.set("date_range", params.date_range);
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.search) q.set("search", params.search);
    if (params?.job_id) q.set("job_id", params.job_id);
    if (params?.clip_rank !== undefined) q.set("clip_rank", String(params.clip_rank));
    if (params?.title) q.set("title", params.title);
    if (params?.hook) q.set("hook", params.hook);
    if (params?.topic) q.set("topic", params.topic);
    if (params?.shuffle_seed !== undefined) q.set("shuffle_seed", String(params.shuffle_seed));
    const qs = q.toString() ? `?${q.toString()}` : "";
    return request<TikTokMusicResponse>(`/api/social/tiktok/music${qs}`);
  },
  async getBatchTikTokMusicRecommendations(params: {
    job_id?: string;
    country_code?: string;
    items: Array<{
      clip_rank: number;
      title?: string;
      hook?: string;
      topic?: string;
    }>;
  }): Promise<BatchMusicRecommendationsResponse> {
    return request<BatchMusicRecommendationsResponse>(
      "/api/social/tiktok/music/batch-recommendations",
      {
        method: "POST",
        body: JSON.stringify(params),
      }
    );
  },
  async getEngagementRules(): Promise<any[]> {
    return request("/api/social/engagement/rules");
  },
  async createEngagementRule(payload: any): Promise<any> {
    return request("/api/social/engagement/rules", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  async updateEngagementRule(ruleId: number, payload: any): Promise<any> {
    return request(`/api/social/engagement/rules/${ruleId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
  async toggleEngagementRule(ruleId: number, isActive: boolean): Promise<any> {
    return request(`/api/social/engagement/rules/${ruleId}/toggle`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    });
  },
  async deleteEngagementRule(ruleId: number): Promise<any> {
    return request(`/api/social/engagement/rules/${ruleId}`, {
      method: "DELETE",
    });
  },
  async resolveEngagementUrl(url: string): Promise<{
    id: string;
    contentId: string;
    platform: string;
    url: string;
    title: string;
    description: string;
    uploader: string;
    thumbnail: string;
    duration: number;
    durationFormatted: string;
  }> {
    return request("/api/social/engagement/resolve-url", {
      method: "POST",
      body: JSON.stringify({ url }),
    });
  },
  async getTargetAccountContents(accountId: string, limit = 20): Promise<any[]> {
    return request(`/api/social/engagement/contents?accountId=${encodeURIComponent(accountId)}&limit=${limit}`);
  },
  async getContentComments(contentId: string, accountId: string, limit = 20): Promise<{ comments: any[]; total: number }> {
    return request("/api/social/engagement/content-comments", {
      method: "POST",
      body: JSON.stringify({ contentId, accountId, limit }),
    });
  },
  async likeComment(payload: { contentId: string; commentId: string; accountId: string }): Promise<any> {
    return request("/api/social/engagement/like-comment", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  async getEngagementTasks(limit = 20): Promise<any[]> {
    return request(`/api/social/engagement/tasks?limit=${limit}`);
  },
  async cancelEngagementTask(taskId: number): Promise<any> {
    return request(`/api/social/engagement/tasks/${taskId}/cancel`, {
      method: "POST",
    });
  },
  async getEngagementLogs(params?: { limit?: number; taskId?: number; ruleId?: number }): Promise<any[]> {
    const q = new URLSearchParams();
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.taskId) q.set("taskId", String(params.taskId));
    if (params?.ruleId) q.set("ruleId", String(params.ruleId));
    const qs = q.toString() ? `?${q.toString()}` : "";
    return request(`/api/social/engagement/logs${qs}`);
  },
  async previewEngagementComments(metadata: any, commenters: any[]): Promise<{ previews: any[] }> {
    return request("/api/social/engagement/generate-preview", {
      method: "POST",
      body: JSON.stringify({ metadata, commenters }),
    });
  },
  async triggerEngagement(payload: {
    ruleId?: number;
    targetAccountId?: string;
    targetMode?: string;
    targetUrl?: string;
    contentId?: string;
    contentIds?: string[];
    metadata?: any;
    delayMinutes?: number;
    autoLikeComments?: boolean;
    commenters?: any[];
  }): Promise<any> {
    return request("/api/social/engagement/trigger", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export interface BatchMusicRecommendation {
  clip_rank: number;
  genre: string;
  match_reason: string;
  track: TikTokMusicTrack | null;
}

export interface BatchMusicRecommendationsResponse {
  success: boolean;
  country_code: string;
  total: number;
  recommendations: BatchMusicRecommendation[];
}

// ─── Storage/Cleanup API ─────────────────────────────────────────────────────

export const storage = {
  async clearProcessingData(): Promise<{ success: boolean; message: string }> {
    return request("/api/storage/clear", { method: "POST" });
  },
};

// ─── Analyze-Only API ─────────────────────────────────────────────────────────

export interface AnalyzeClipCandidate {
  rank: number;
  start: number;
  end: number;
  duration: number;
  score: number | null;
  hook: string | null;
  reason: string | null;
  content_type: string | null;
  speaker_energy: string | null;
}

export interface AnalyzeResponse {
  success: boolean;
  job_id: string;
  youtube_url?: string;
  video_duration: number;
  video_title: string;
  thumbnail: string;
  clips: AnalyzeClipCandidate[];
  creative_direction: Record<string, any> | null;
}

export const analyze = {
  async analyzeOnly(youtubeUrl: string): Promise<AnalyzeResponse> {
    return request<AnalyzeResponse>("/api/jobs/analyze-only", {
      method: "POST",
      body: JSON.stringify({ youtube_url: youtubeUrl }),
    });
  },

  async getAnalyzeSession(jobId: string): Promise<AnalyzeResponse> {
    return request<AnalyzeResponse>(`/api/jobs/${encodeURIComponent(jobId)}/analyze-session`);
  },

  async updateAnalyzeSession(
    jobId: string,
    clips: AnalyzeClipCandidate[]
  ): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>(
      `/api/jobs/${encodeURIComponent(jobId)}/analyze-session`,
      {
        method: "PUT",
        body: JSON.stringify({ clips }),
      }
    );
  },

  getSourceVideoUrl(jobId: string): string {
    const token = getToken();
    const base = `${API_BASE}/api/jobs/${jobId}/source-video`;
    return token ? `${base}?token=${encodeURIComponent(token)}` : base;
  },
};

// ─── Subtitle Styles API ─────────────────────────────────────────────────────

export interface SubtitleStyleMeta {
  id: string;
  name: string;
  description: string;
  category: string;
}

export const subtitleStyles = {
  async list(): Promise<{ ffmpeg: SubtitleStyleMeta[]; skia: SubtitleStyleMeta[] }> {
    return request("/api/style-presets/subtitle-styles");
  },
  async get(engine: string, styleId: string): Promise<{ data: Record<string, any> }> {
    return request(`/api/style-presets/subtitle-styles/${engine}/${styleId}`);
  },
  async generateWithAI(prompt: string, currentStyle?: any, videoContext?: string): Promise<{
    ok: boolean;
    subtitle_style: Record<string, any>;
    explanation: string;
    highlight_keywords: string[];
  }> {
    return request("/api/settings/subtitle-ai-generate", {
      method: "POST",
      body: JSON.stringify({ prompt, current_style: currentStyle, video_context: videoContext }),
    });
  },
};

// ─── Models Status API ───────────────────────────────────────────────────────

export interface ModelStatus {
  key: string;
  name: string;
  provider: string;
  purpose: string;
  status: "available" | "rate_limited" | "error" | "exhausted";
  last_error: string;
  cooldown_remaining: number;
  requests_today: number;
  requests_limit: number;
  tokens_used: number;
  tokens_limit: number;
  last_success: number | null;
  last_failure: number | null;
}

export const models = {
  async getStatus(): Promise<ModelStatus[]> {
    const res = await request<{ success: boolean; models: ModelStatus[] }>("/api/settings/models");
    return res.models;
  },
};

// ─── System Config API (Dynamic DB-backed RBAC settings) ─────────────────────

export interface SystemConfigItem {
  key: string;
  value: any;
  raw_value?: string;
  category: "ai_llm" | "api_keys" | "render_limits" | "vision_reframe" | "broll_effects" | "storage" | "social_publish" | string;
  data_type: "string" | "int" | "float" | "bool" | "json";
  min_role: "superadmin" | "editor" | "viewer";
  is_secret: boolean;
  description: string;
  updated_at: string | null;
  updated_by: number | null;
  min_value?: number;
  max_value?: number;
  default?: any;
}

export const systemConfig = {
  async get(unmask: boolean = false): Promise<{
    success: boolean;
    role: string;
    can_edit_secrets: boolean;
    data: SystemConfigItem[];
  }> {
    return request(`/api/settings/system-config?unmask=${unmask ? "true" : "false"}`);
  },
  async update(settings: Record<string, any>): Promise<{
    success: boolean;
    message: string;
    updated_count: number;
  }> {
    return request("/api/settings/system-config", {
      method: "PUT",
      body: JSON.stringify({ settings }),
    });
  },
  async reset(key?: string): Promise<{
    success: boolean;
    message: string;
  }> {
    return request("/api/settings/system-config/reset", {
      method: "POST",
      body: JSON.stringify({ key }),
    });
  },
};

export const minioApi = {
  async testConnection(): Promise<{ success: boolean; data?: any; error?: string }> {
    return request("/api/minio/test", { method: "POST" });
  },
  async getStatus(): Promise<{ success: boolean; data?: any; error?: string }> {
    return request("/api/minio/status");
  },
};

export interface YouTubeCookiesStatus {
  exists: boolean;
  size_bytes: number;
  line_count: number;
  cookie_count: number;
  last_modified: number | null;
  path: string;
  error?: string;
}

export const youtubeCookies = {
  async getStatus(): Promise<{ success: boolean; data: YouTubeCookiesStatus }> {
    return request<{ success: boolean; data: YouTubeCookiesStatus }>("/api/settings/youtube-cookies");
  },
  async saveCookies(content: string): Promise<{ success: boolean; message: string; data?: Partial<YouTubeCookiesStatus> }> {
    return request("/api/settings/youtube-cookies", {
      method: "POST",
      body: JSON.stringify({ content }),
    });
  },
  async deleteCookies(): Promise<{ success: boolean; message: string }> {
    return request("/api/settings/youtube-cookies", {
      method: "DELETE",
    });
  },
  async testCookies(): Promise<{ success: boolean; message: string; title?: string; formats_count?: number }> {
    return request("/api/settings/youtube-cookies/test", {
      method: "POST",
    });
  },
  async autoExtract(browser: string = "auto"): Promise<{
    success: boolean;
    message: string;
    browser_used?: string;
    data?: YouTubeCookiesStatus;
  }> {
    return request("/api/settings/youtube-cookies/auto-extract", {
      method: "POST",
      body: JSON.stringify({ browser }),
    });
  },
};

// ─── Autopilot API ────────────────────────────────────────────────────────────

export interface AutopilotPlaylistItem {
  id: string;
  title: string;
  type: "playlist" | "podcast";
  url: string;
  thumbnail: string;
}

export interface AutopilotChannelInspectResult {
  channel_title: string;
  channel_url: string;
  channel_handle: string;
  is_direct_playlist: boolean;
  direct_playlist?: AutopilotPlaylistItem | null;
  playlists: AutopilotPlaylistItem[];
  has_channel_videos: boolean;
  /** true when the query held more than 1 comma-separated channel/playlist. */
  is_multi?: boolean;
  /** Per-channel breakdown. Always present (1 item when is_multi is false). */
  channels?: AutopilotChannelInspectResult[];
  /** Comma-separated entries that failed to resolve, skipped from "channels". */
  errors?: { query: string; error: string }[];
}

export interface AutopilotVideoItem {
  id: string;
  title: string;
  url: string;
  duration_sec: number;
  duration_formatted: string;
  thumbnail: string;
  is_processed: boolean;
  is_upcoming?: boolean;
  index: number;
}

export interface AutopilotPlaylistVideosResult {
  title: string;
  target_url: string;
  videos: AutopilotVideoItem[];
  total: number;
  playlist_count?: number;
  /** true when channel_url held more than 1 comma-separated channel. */
  is_multi?: boolean;
  channels?: { channel_url: string; title: string; total: number }[];
}

export interface AutopilotSettings {
  id?: number;
  user_id?: number;
  enabled: boolean;
  source_mode?: "ai" | "channel_playlist";
  channel_url?: string;
  channel_title?: string;
  source_type?: "channel_videos" | "playlist";
  selected_playlist_id?: string;
  selected_playlist_title?: string;
  video_selection_strategy?: "latest_2" | "latest_1" | "latest" | "all_playlist" | "custom_queue";
  manual_target_video_id?: string;
  custom_queue_video_ids?: string[];
  niche_query: string;
  preset_slug: string;
  target_platforms: string;
  target_account_ids: string[];
  schedule_mode: string;
  custom_schedule_time?: string;
  run_time: string;
  min_duration_sec: number;
  max_duration_sec: number;
  max_daily_videos: number;
  post_clips_count?: number;
  last_run_at?: string | null;
  last_job_id?: string | null;
  last_video_url?: string | null;
  last_video_title?: string | null;
  updated_at?: string;
}

export interface AutopilotQuotaInfo {
  today_date: string;
  today_runs: number;
  max_daily_videos: number;
  last_run?: Record<string, any> | null;
}

export interface AutopilotStatusResponse {
  success: boolean;
  data: AutopilotSettings;
  quota: AutopilotQuotaInfo;
  can_run_today: boolean;
  status_message?: string;
}

export const autopilotApi = {
  async getSettings(): Promise<AutopilotStatusResponse> {
    return request<AutopilotStatusResponse>("/api/autopilot/settings");
  },
  async updateSettings(data: Partial<AutopilotSettings>): Promise<AutopilotStatusResponse> {
    return request<AutopilotStatusResponse>("/api/autopilot/settings", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },
  async inspectChannel(query: string): Promise<{ success: boolean; data: AutopilotChannelInspectResult }> {
    return request<{ success: boolean; data: AutopilotChannelInspectResult }>(
      `/api/autopilot/inspect-channel?query=${encodeURIComponent(query)}`
    );
  },
  async getPlaylistVideos(params: {
    playlist_id?: string;
    channel_url?: string;
    limit?: number;
  }): Promise<{ success: boolean; data: AutopilotPlaylistVideosResult }> {
    const q = new URLSearchParams();
    if (params.playlist_id) q.set("playlist_id", params.playlist_id);
    if (params.channel_url) q.set("channel_url", params.channel_url);
    if (params.limit) q.set("limit", String(params.limit));
    return request<{ success: boolean; data: AutopilotPlaylistVideosResult }>(
      `/api/autopilot/playlist-videos?${q.toString()}`
    );
  },
  async resetVideoProcessed(videoId: string): Promise<{ success: boolean; message: string }> {
    return request<{ success: boolean; message: string }>("/api/autopilot/reset-video-processed", {
      method: "POST",
      body: JSON.stringify({ video_id: videoId }),
    });
  },
  async triggerRun(force: boolean = false): Promise<{
    success: boolean;
    status: string;
    job_id?: string;
    video?: {
      title: string;
      url: string;
      virality_score: number;
      duration_sec: number;
      views: number;
    };
    preset_slug?: string;
    message?: string;
  }> {
    return request("/api/autopilot/run", {
      method: "POST",
      body: JSON.stringify({ force }),
    });
  },
  async getHistory(limit: number = 20): Promise<{ success: boolean; data: any[] }> {
    return request<{ success: boolean; data: any[] }>(`/api/autopilot/history?limit=${limit}`);
  },
};

// ─── Hermes Video Generator Auto-Post Types & API ────────────────────────────

export interface TrendingTopicItem {
  topic: string;
  angle: string;
  hook: string;
  key_points: string[];
  recommended_cta: string;
  search_keywords: string[];
  source?: string;
  traffic_estimate?: string;
  region?: string;
  category?: string;
  timeframe?: string;
  is_active?: boolean;
  status?: string;
  recency?: string;
}

export interface HermesVideoGenSettings {
  id?: number;
  user_id?: number;
  enabled: boolean;
  target_region: string;
  daily_video_count: number;
  trending_sources: string;
  niche_focus: string;
  voice: string;
  tts_provider: string;
  tts_model: string;
  target_duration: number;
  aspect_ratio: string;
  preset_slug: string;
  hook_enabled: boolean;
  subtitles_enabled: boolean;
  ai_text_enabled: boolean;
  thumbnail_enabled: boolean;
  watermark_enabled: boolean;
  watermark_text: string;
  transition_style: string;
  cta_enabled: boolean;
  cta_headline: string;
  cta_button_text: string;
  cta_text?: string;
  target_platforms: string;
  target_account_ids: string[];
  schedule_mode: string;
  run_time: string;
  today_videos_created?: number;
  last_run_date?: string | null;
  last_run_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface HermesVideoGenQuota {
  today_created: number;
  daily_target: number;
  remaining: number;
  used_today?: number;
  daily_limit?: number;
  remaining_today?: number;
  run_date: string;
}

export interface HermesVideoGenRun {
  id: number;
  user_id: number;
  run_date: string;
  topic?: string;
  trending_topic?: string;
  source?: string;
  trending_source?: string;
  video_job_id: string;
  status: "completed" | "failed" | "processing";
  video_url?: string | null;
  thumbnail_url?: string | null;
  social_posts_scheduled: number;
  trigger_source: string;
  error_message?: string | null;
  created_at: string;
}

export interface HermesVideoGenStatusResponse {
  success: boolean;
  data: HermesVideoGenSettings;
  quota: HermesVideoGenQuota;
  can_run_today: boolean;
  status_message?: string;
}

export const hermesVideoGenApi = {
  async getSettings(): Promise<HermesVideoGenStatusResponse> {
    return request<HermesVideoGenStatusResponse>("/api/hermes-videogen/settings");
  },
  async updateSettings(data: Partial<HermesVideoGenSettings>): Promise<HermesVideoGenStatusResponse> {
    return request<HermesVideoGenStatusResponse>("/api/hermes-videogen/settings", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },
  async triggerRun(params?: {
    force?: boolean;
    region_override?: string;
    count_override?: number;
  }): Promise<{ success: boolean; message: string; quota?: HermesVideoGenQuota }> {
    return request("/api/hermes-videogen/run", {
      method: "POST",
      body: JSON.stringify(params || {}),
    });
  },
  async getHistory(limit: number = 20): Promise<{ success: boolean; total: number; items: HermesVideoGenRun[] }> {
    return request(`/api/hermes-videogen/history?limit=${limit}`);
  },
  async getTrendingTopics(
    region: string = "ID",
    limit: number = 5,
    refresh: boolean = false,
    keyword?: string,
    timeframe: string = "24h",
    activeOnly: boolean = true,
    sortBy: string = "recency"
  ): Promise<{
    region: string;
    count: number;
    topics: TrendingTopicItem[];
    keyword?: string;
    timeframe?: string;
    active_only?: boolean;
    sort_by?: string;
  }> {
    const q = new URLSearchParams({
      region,
      limit: String(limit),
      timeframe,
      active_only: String(activeOnly),
      sort_by: sortBy,
    });
    if (refresh) q.set("refresh", "true");
    if (keyword && keyword.trim()) q.set("keyword", keyword.trim());
    return request(`/api/video-generator/trending-topics?${q.toString()}`);
  },
  async getThumbnailBlob(jobId: string): Promise<Blob> {
    return requestBlob(`/api/video-generator/jobs/${jobId}/thumbnail`);
  },
};

// ─── AI Image & Visual Post Studio ──────────────────────────────────────────

export interface ImageStudioSlot {
  name: string;
  time: string;
  count: number;
  enabled: boolean;
}

export interface ImageStudioSettings {
  id?: number;
  user_id?: number;
  enabled: boolean;
  topics: string[];
  daily_slots: ImageStudioSlot[];
  images_per_session: number;
  aspect_ratio: string;
  template_preset: string;
  font_family: string;
  model_name?: string;
  background_source: string;
  media_type: string;
  auto_post_enabled: boolean;
  target_account_ids: string[];
  music_enabled: boolean;
  music_track: string;
  footage_duration_sec: number;
  today_images_created: number;
  last_run_date?: string | null;
  content_mode: string;
  publish_mode: string;
  always_update_interval_min: number;
  last_news_check_at?: string | null;
  gateway_endpoint?: string;
  gateway_model?: string;
  gateway_has_key?: boolean;
}

export interface NewsArticlePreview {
  topic: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  recency: string;
}

export interface NewsQueueItem {
  id: number;
  user_id: number;
  topic: string;
  article_title: string;
  article_url: string;
  article_summary: string;
  source_name: string;
  status: "pending" | "processing" | "done" | "failed" | "skipped";
  run_id?: number | null;
  error_message?: string | null;
  created_at: string;
  processed_at?: string | null;
}

export interface DesignAnalysisResult {
  primary_font: string;
  secondary_font: string;
  layout_type: string;
  recommended_accent: string;
  vibe: string;
  suggested_name: string;
}

export interface CanvasAspectRatioMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  description: string;
  is_builtin: number;
  is_active: number;
  sort_order: number;
}

export interface AccentColorPreset {
  id: string;
  name: string;
  hex: string;
  is_builtin: number;
  sort_order: number;
}

export interface TypographyTemplateMeta {
  id: string;
  name: string;
  vibe: string;
  primary_font: string;
  secondary_font: string;
  recommended_accent: string;
  layout_type?: string;
  is_builtin?: number;
  is_active?: number;
  sort_order?: number;
  updated_at?: string;
}

export interface ImageStudioRun {
  id: number;
  user_id: number;
  run_date: string;
  session_name: string;
  topic: string;
  prompt: string;
  quote_hook: string;
  quote_headline: string;
  quote_body: string;
  quote_author: string;
  quote_handle: string;
  media_type: string;
  template_preset: string;
  font_name: string;
  aspect_ratio: string;
  image_urls: string[];
  video_url?: string | null;
  social_post_status: string;
  social_details: any;
  trigger_source: string;
  content_mode?: string;
  source_url?: string | null;
  source_name?: string | null;
  error_message?: string | null;
  created_at: string;
}

export interface InstantGeneratePayload {
  topic?: string;
  prompt?: string;
  quote_hook?: string;
  quote_headline?: string;
  quote_body?: string;
  quote_author?: string;
  quote_handle?: string;
  accent_color?: string;
  template_preset?: string;
  font_family?: string;
  model_name?: string;
  aspect_ratio?: string;
  background_source?: string;
  media_type?: string;
  image_count?: number;
  auto_post?: boolean;
  target_account_ids?: string[];
  music_enabled?: boolean;
  music_id?: string;
  music_name?: string;
  music_artist?: string;
  music_thumbnail?: string;
  progress_token?: string;
  content_mode?: string;
  custom_background_path?: string;
}

export interface ImageStudioProgress {
  total: number;
  completed: number;
  status: "running" | "done" | "failed";
  current_label: string;
  error?: string | null;
}

export const imageStudioApi = {
  getSettings: () => request<{ success: boolean; data: ImageStudioSettings }>("/api/image-studio/settings"),
  updateSettings: (data: Partial<ImageStudioSettings>) => request<{ success: boolean; message: string; data: ImageStudioSettings }>("/api/image-studio/settings", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  getTemplates: (includeInactive: boolean = false) => request<{ success: boolean; data: TypographyTemplateMeta[] }>(`/api/image-studio/templates${includeInactive ? "?include_inactive=true" : ""}`),
  createTemplate: (data: Partial<TypographyTemplateMeta>) => request<{ success: boolean; message: string; data: TypographyTemplateMeta }>("/api/image-studio/templates", {
    method: "POST",
    body: JSON.stringify(data),
  }),
  updateTemplate: (templateId: string, data: Partial<TypographyTemplateMeta>) => request<{ success: boolean; message: string; data: TypographyTemplateMeta }>(`/api/image-studio/templates/${templateId}`, {
    method: "PUT",
    body: JSON.stringify(data),
  }),
  deleteTemplate: (templateId: string) => request<{ success: boolean; message: string }>(`/api/image-studio/templates/${templateId}`, {
    method: "DELETE",
  }),
  resetTemplates: () => request<{ success: boolean; message: string; data: TypographyTemplateMeta[] }>("/api/image-studio/templates/reset", {
    method: "POST",
  }),
  getFonts: () => request<{ success: boolean; data: string[] }>("/api/image-studio/fonts"),
  getAspectRatios: () => request<{ success: boolean; data: CanvasAspectRatioMeta[] }>("/api/image-studio/aspect-ratios"),
  getAccents: () => request<{ success: boolean; data: AccentColorPreset[] }>("/api/image-studio/accents"),
  suggestContent: (topic: string) => request<{ success: boolean; data: { hook: string; headline: string; body: string; author: string; prompt: string } }>("/api/image-studio/suggest-content", {
    method: "POST",
    body: JSON.stringify({ topic }),
  }),
  generateInstant: (payload: InstantGeneratePayload) => request<{ success: boolean; message: string; data: any }>("/api/image-studio/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  }),
  triggerRun: (payload?: { slot_name?: string; topic_override?: string; count_override?: number; progress_token?: string }) => request<{ success: boolean; message: string; data: any }>("/api/image-studio/run", {
    method: "POST",
    body: JSON.stringify(payload || {}),
  }),
  getProgress: (token: string) => request<{ success: boolean; data: ImageStudioProgress | null }>(`/api/image-studio/progress/${token}`),
  getHistory: () => request<{ success: boolean; data: ImageStudioRun[] }>("/api/image-studio/history"),
  deleteHistoryItem: (runId: number) => request<{ success: boolean; message: string }>(`/api/image-studio/history/${runId}`, {
    method: "DELETE",
  }),
  publishToSocial: (payload: {
    run_id: number;
    account_ids: string[];
    title?: string;
    caption?: string;
    music_enabled?: boolean;
    music_id?: string;
    music_name?: string;
    music_artist?: string;
    music_thumbnail?: string;
  }) => request<{ success: boolean; status: string; details: any }>("/api/image-studio/post-social", {
    method: "POST",
    body: JSON.stringify(payload),
  }),
  uploadMedia: (formData: FormData) => requestForm<{ success: boolean; filename: string; url: string; local_path: string }>("/api/image-studio/upload-media", formData),
  discoverNews: (topics?: string[]) => request<{ success: boolean; data: NewsArticlePreview[] }>("/api/image-studio/discover-news", {
    method: "POST",
    body: JSON.stringify({ topics }),
  }),
  getNewsQueue: () => request<{ success: boolean; data: NewsQueueItem[] }>("/api/image-studio/news-queue"),
  getTemplatePreviewUrl: (templateId: string, updatedAt?: string) =>
    `${API_BASE}/api/image-studio/templates/${encodeURIComponent(templateId)}/preview.png${updatedAt ? `?v=${encodeURIComponent(updatedAt)}` : ""}`,
  analyzeDesign: (formData: FormData) => requestForm<{ success: boolean; data: DesignAnalysisResult }>("/api/image-studio/analyze-design", formData),
  cloneDesign: (payload: { name: string; primary_font: string; secondary_font: string; recommended_accent: string; layout_type: string; vibe?: string }) =>
    request<{ success: boolean; message: string; data: TypographyTemplateMeta }>("/api/image-studio/clone-design", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};



