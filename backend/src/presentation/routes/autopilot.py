"""REST API routes for Hermes Autopilot configuration and execution."""
import logging
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.presentation.auth_deps import CurrentUser, get_current_user
from src.infrastructure.autopilot_service import autopilot_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/autopilot", tags=["Autopilot"])


class UpdateAutopilotSettingsRequest(BaseModel):
    enabled: Optional[bool] = None
    source_mode: Optional[str] = Field(None, description="Mode sumber video: 'ai' (AI Viral Search) atau 'channel_playlist' (Channel / Playlist Pilihan)")
    channel_url: Optional[str] = Field(None, description="Username handle atau URL Channel YouTube. Bisa lebih dari 1, dipisahkan koma (contoh: '@channel1, @channel2')")
    channel_title: Optional[str] = Field(None, description="Nama Channel YouTube")
    source_type: Optional[str] = Field(None, description="Tipe sumber: 'channel_videos' atau 'playlist'")
    selected_playlist_id: Optional[str] = Field(None, description="ID Playlist yang dipilih")
    selected_playlist_title: Optional[str] = Field(None, description="Judul Playlist yang dipilih")
    video_selection_strategy: Optional[str] = Field(None, description="Strategi pemilihan video: 'latest_2' (buffer 2 video), 'latest_1' (video terbaru langsung), 'all_playlist', 'custom_queue' (pilih antrean beberapa video)")
    custom_queue_video_ids: Optional[List[str]] = Field(None, description="List video ID pilihan user untuk antrean harian bertahap (1 video per hari)")
    niche_query: Optional[str] = Field(None, description="Topik atau kata kunci pencarian video viral. Bisa lebih dari 1, dipisahkan koma (contoh: 'podcast politik, podcast humor')")
    preset_slug: Optional[str] = Field(None, description="Preset style slug untuk rendering klip")
    target_platforms: Optional[str] = Field(None, description="Comma-separated platform target (tiktok,instagram,youtube)")
    target_account_ids: Optional[List[str]] = Field(None, description="List spesifik account ID untuk target posting")
    schedule_mode: Optional[str] = Field(None, description="Mode jadwal posting: 'ai', 'custom', 'instant'")
    custom_schedule_time: Optional[str] = Field(None, description="Jam mulai jadwal posting manual")
    run_time: Optional[str] = Field(None, description="Waktu eksekusi autopilot harian (HH:MM WIB)")
    min_duration_sec: Optional[int] = Field(None, description="Durasi minimal video (detik)")
    max_duration_sec: Optional[int] = Field(None, description="Durasi maksimal video (detik)")
    post_clips_count: Optional[int] = Field(None, ge=1, le=50, description="Target jumlah video/klip terbaik yang akan diposting setelah analisis selesai (default: 5)")


class TriggerAutopilotRequest(BaseModel):
    force: bool = Field(False, description="Paksa jalankan meskipun kuota hari ini sudah tercapai")
    preset_slug: Optional[str] = Field(None, description="Optional preset override untuk run ini")


@router.get("/settings")
async def get_autopilot_settings(user: CurrentUser = Depends(get_current_user)):
    """Get current autopilot configuration and today's quota status."""
    settings = autopilot_service.get_settings(user_id=user.id)
    can_run, reason, quota_info = autopilot_service.can_run_today(user_id=user.id)
    return {
        "success": True,
        "data": settings,
        "quota": quota_info,
        "can_run_today": can_run,
        "status_message": reason,
    }


@router.post("/settings")
async def update_autopilot_settings(
    req: UpdateAutopilotSettingsRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Update autopilot configuration."""
    update_data = req.model_dump(exclude_unset=True)
    updated = autopilot_service.update_settings(user_id=user.id, data=update_data)
    can_run, reason, quota_info = autopilot_service.can_run_today(user_id=user.id)
    return {
        "success": True,
        "message": "Pengaturan Hermes Autopilot berhasil disimpan",
        "data": updated,
        "quota": quota_info,
        "can_run_today": can_run,
    }


@router.post("/run")
async def trigger_autopilot_now(
    req: TriggerAutopilotRequest = TriggerAutopilotRequest(),
    user: CurrentUser = Depends(get_current_user),
):
    """Trigger an immediate autopilot run.

    Enforces 1 video/day quota unless force=True.
    """
    res = await autopilot_service.run_autopilot_step(
        user_id=user.id,
        force=req.force,
        preset_override=req.preset_slug,
        trigger_source="web_dashboard",
        notify_telegram=True,
    )
    if not res.get("success"):
        status_code = {
            "quota_exceeded": 409,
            "pipeline_busy": 423,
            "disabled": 409,
            "no_candidate_found": 404,
        }.get(str(res.get("status") or ""), 400)
        raise HTTPException(
            status_code=status_code,
            detail=str(res.get("message") or "Gagal menjalankan autopilot"),
        )
    return res


@router.get("/history")
async def get_autopilot_history(
    limit: int = 20,
    user: CurrentUser = Depends(get_current_user),
):
    """Get recent autopilot run records."""
    history = autopilot_service.get_history(user_id=user.id, limit=limit)
    return {
        "success": True,
        "data": history,
    }


@router.get("/inspect-channel")
async def inspect_channel(
    query: str,
    user: CurrentUser = Depends(get_current_user),
):
    """Inspect one or more YouTube channels/playlists (comma-separated) and return
    channel details and available playlists/shows/podcasts."""
    if not query or not query.strip():
        raise HTTPException(status_code=400, detail="Query channel atau playlist tidak boleh kosong")

    try:
        result = autopilot_service.inspect_channel_or_playlist(query.strip())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "success": True,
        "data": result,
    }


class ResetVideoProcessedRequest(BaseModel):
    video_id: str


@router.get("/playlist-videos")
async def get_playlist_videos(
    playlist_id: Optional[str] = None,
    channel_url: Optional[str] = None,
    limit: int = 50,
    user: CurrentUser = Depends(get_current_user),
):
    """Fetch video preview list from a specific playlist or channel uploads.

    channel_url may be several comma-separated channel URLs/handles, in which case
    their uploads are fetched and merged into a single preview pool.
    """
    if not playlist_id and not channel_url:
        raise HTTPException(status_code=400, detail="Harap sediakan playlist_id atau channel_url")

    result = autopilot_service.get_playlist_or_channel_videos(
        playlist_id=playlist_id,
        channel_url=channel_url,
        limit=limit,
        user_id=user.id,
    )
    return {
        "success": True,
        "data": result,
    }


@router.post("/reset-video-processed")
async def reset_video_processed(
    body: ResetVideoProcessedRequest,
    user: CurrentUser = Depends(get_current_user),
):
    """Reset processed status for a video so user can re-clip/re-target it."""
    vid_id = (body.video_id or "").strip()
    if not vid_id:
        raise HTTPException(status_code=400, detail="Video ID tidak boleh kosong")

    ok = autopilot_service.reset_video_processed(user_id=user.id, video_id=vid_id)
    return {
        "success": ok,
        "message": f"Status video {vid_id} berhasil di-reset sehingga dapat diproses kembali." if ok else "Gagal mereset status video."
    }
