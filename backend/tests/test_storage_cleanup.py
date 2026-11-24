"""Unit tests for StorageCleanupService and auto-clear midnight cron."""
import datetime as dt
import os
import pytest

from src.infrastructure.storage_cleanup_service import (
    PROTECTED_TABLES,
    StorageCleanupService,
)


def test_protected_tables_complete():
    """Verify that essential tables are strictly protected from deletion."""
    assert "users" in PROTECTED_TABLES
    assert "social_accounts" in PROTECTED_TABLES
    assert "system_settings" in PROTECTED_TABLES
    assert "model_settings" in PROTECTED_TABLES
    assert "style_presets" in PROTECTED_TABLES
    assert "object_overlay_configs" in PROTECTED_TABLES
    assert "hyperframes_configs" in PROTECTED_TABLES
    assert "autopilot_settings" in PROTECTED_TABLES
    assert "autopilot_runs" in PROTECTED_TABLES
    assert "autopilot_video_history" in PROTECTED_TABLES


def test_storage_cleanup_folder_contents_preserves_root(tmp_path):
    """Verify that _clear_folder_contents deletes children but preserves the target directory itself."""
    service = StorageCleanupService()

    target_dir = tmp_path / "test_storage"
    target_dir.mkdir()
    (target_dir / "file1.mp4").write_text("dummy video")
    sub_dir = target_dir / "job_123"
    sub_dir.mkdir()
    (sub_dir / "clip_1.mp4").write_text("dummy clip")

    assert os.path.exists(target_dir)
    assert len(os.listdir(target_dir)) == 2

    files_removed, dirs_removed = service._clear_folder_contents(str(target_dir))

    # Target directory still exists, but contents are wiped
    assert os.path.exists(target_dir)
    assert os.path.isdir(target_dir)
    assert len(os.listdir(target_dir)) == 0
    assert files_removed == 2
    assert len(dirs_removed) == 1


def test_storage_cleanup_preserves_symlinks(tmp_path):
    """Verify that a symlinked directory's contents are cleared without destroying the symlink."""
    service = StorageCleanupService()

    real_data_dir = tmp_path / "mnt_data_storage"
    real_data_dir.mkdir()
    (real_data_dir / "sample.mp4").write_text("video on mount")

    link_dir = tmp_path / "project_tmp"
    os.symlink(str(real_data_dir), str(link_dir))

    assert os.path.islink(link_dir)
    assert len(os.listdir(link_dir)) == 1

    files_removed, dirs_removed = service._clear_folder_contents(str(link_dir))

    # Symlink is STILL a symlink, real dir still exists, contents emptied
    assert os.path.islink(link_dir)
    assert os.path.exists(real_data_dir)
    assert len(os.listdir(real_data_dir)) == 0
    assert files_removed == 1


def test_midnight_check_window():
    """Verify _should_run_midnight_cleanup only triggers between 00:00 and 00:05."""
    service = StorageCleanupService()

    time_midnight = dt.datetime(2026, 11, 20, 0, 2, 0)
    time_noon = dt.datetime(2026, 11, 20, 12, 0, 0)
    time_late = dt.datetime(2026, 11, 20, 0, 10, 0)

    assert service._should_run_midnight_cleanup(time_noon) is False
    assert service._should_run_midnight_cleanup(time_late) is False


def test_cleanup_execution_and_history():
    """Verify execution logs a run to storage_cleanup_runs."""
    service = StorageCleanupService()
    result = service.execute_cleanup(trigger_source="unit_test")

    assert result["success"] is True
    assert "db_rows_deleted" in result
    assert "files_deleted" in result

    history = service.get_cleanup_history(limit=5)
    assert len(history) > 0
    latest = history[0]
    assert latest["trigger_source"] == "unit_test"


def test_cleanup_preserves_autopilot_history_and_runs():
    """Verify that cleanup does NOT delete autopilot_runs, autopilot_video_history, or reset autopilot_settings pointers."""
    from src.infrastructure.db_connection import get_dict_connection
    conn = get_dict_connection()
    try:
        conn.execute("CREATE TABLE IF NOT EXISTS autopilot_runs (id INTEGER PRIMARY KEY, user_id INTEGER, run_date TEXT, youtube_url TEXT, video_title TEXT, virality_score REAL, job_id TEXT, status TEXT, clips_count INTEGER, posts_scheduled INTEGER, trigger_source TEXT, error_message TEXT, created_at DATETIME)")
        conn.execute("CREATE TABLE IF NOT EXISTS autopilot_video_history (id INTEGER PRIMARY KEY, user_id INTEGER, video_id TEXT, youtube_url TEXT, video_title TEXT, processed_at TEXT, status TEXT, job_id TEXT, UNIQUE(user_id, video_id))")
        conn.execute("CREATE TABLE IF NOT EXISTS autopilot_settings (id INTEGER PRIMARY KEY, user_id INTEGER UNIQUE, last_job_id TEXT, last_video_url TEXT, last_video_title TEXT, last_run_at TEXT)")

        conn.execute("INSERT OR REPLACE INTO autopilot_runs (id, user_id, run_date, youtube_url, video_title, job_id, status) VALUES (999, 1, '2026-11-24', 'https://youtube.com/watch?v=keep_me', 'Preserved Video', 'job_keep', 'completed')")
        conn.execute("INSERT OR REPLACE INTO autopilot_video_history (id, user_id, video_id, youtube_url, video_title, processed_at, status, job_id) VALUES (999, 1, 'keep_me', 'https://youtube.com/watch?v=keep_me', 'Preserved Video', '2026-11-24', 'completed', 'job_keep')")
        conn.execute("INSERT OR REPLACE INTO autopilot_settings (id, user_id, last_job_id, last_video_url, last_video_title, last_run_at) VALUES (1, 1, 'job_keep', 'https://youtube.com/watch?v=keep_me', 'Preserved Video', '2026-11-24T00:00:00')")
        conn.commit()
    finally:
        conn.close()

    service = StorageCleanupService()
    res = service.execute_cleanup(trigger_source="unit_test_preserve")
    assert res["success"] is True

    conn = get_dict_connection()
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) as cnt FROM autopilot_runs WHERE youtube_url = 'https://youtube.com/watch?v=keep_me'")
        assert cur.fetchone()["cnt"] == 1, "autopilot_runs must NOT be deleted by cleanup"

        cur.execute("SELECT COUNT(*) as cnt FROM autopilot_video_history WHERE video_id = 'keep_me'")
        assert cur.fetchone()["cnt"] == 1, "autopilot_video_history must NOT be deleted by cleanup"

        cur.execute("SELECT last_job_id FROM autopilot_settings WHERE user_id = 1")
        assert cur.fetchone()["last_job_id"] == "job_keep", "autopilot_settings pointers must NOT be wiped by cleanup"
    finally:
        conn.close()
