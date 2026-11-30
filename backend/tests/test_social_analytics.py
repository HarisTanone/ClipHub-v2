"""Unit & route tests for Social Analytics normalization, sorting, Excel export, and ownership."""
import io
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from src.infrastructure.social_analytics_service import (
    build_excel_workbook,
    clear_analytics_cache,
    normalize_account_statistic,
    normalize_content_item,
    social_analytics_service,
    sort_contents,
)
from src.presentation.api import app
from src.presentation.auth_deps import CurrentUser
from src.presentation.routes.auth import get_current_user


@pytest.fixture(autouse=True)
def reset_cache():
    clear_analytics_cache()
    yield
    clear_analytics_cache()


def test_normalize_account_statistic_all_platforms():
    # 1. TikTok (daily metrics aggregated + unsorted activity hours)
    tt_raw = {
        "followersCount": 58154,
        "followingCount": 1,
        "totalLikes": 1776662,
        "videosCount": 290,
        "metrics": [
            {
                "date": "2026-11-08",
                "videoViews": 1805,
                "uniqueVideoViews": 1400,
                "likes": 34,
                "comments": 6,
                "shares": 1,
                "profileViews": 4,
                "bioLinkClicks": 2,
                "dailyNewFollowers": 5,
                "dailyLostFollowers": 1,
                "audienceActivity": [{"hour": "12", "count": 15000}, {"hour": "2", "count": 4000}],
            },
            {
                "date": "2026-11-07",
                "videoViews": 1000,
                "uniqueVideoViews": 800,
                "likes": 16,
                "comments": 4,
                "shares": 2,
                "profileViews": 2,
                "bioLinkClicks": 1,
                "dailyNewFollowers": 3,
                "dailyLostFollowers": 0,
                "audienceActivity": [{"hour": "12", "count": 11000}],
            },
        ],
        "audienceGenders": [{"gender": "Female", "percentage": 0.58}, {"gender": "Male", "percentage": 0.42}],
        "audienceCountries": [{"country": "ID", "percentage": 0.86}],
    }
    tt = normalize_account_statistic("tiktok", tt_raw)
    assert tt["profile"]["followers"] == 58154
    assert tt["profile"]["posts_count"] == 290
    assert tt["period_summary"]["views"] == 2805
    assert tt["period_summary"]["reach"] == 2200
    assert tt["period_summary"]["likes"] == 50
    assert tt["period_summary"]["comments"] == 10
    assert tt["period_summary"]["shares"] == 3
    assert tt["period_summary"]["clicks"] == 3
    assert tt["daily_metrics"][0]["date"] == "2026-11-07"
    assert tt["daily_metrics"][1]["date"] == "2026-11-08"
    assert tt["demographics"]["genders"][0] == {"label": "Female", "pct": 58.0}
    assert tt["demographics"]["activity_hours"][1] == {"hour": "12:00", "count": 13000}

    # 2. Instagram
    ig_raw = {
        "followersCount": 1520,
        "followingCount": 310,
        "mediaCount": 128,
        "views": 14820,
        "reach": 5230,
        "likes": 812,
        "comments": 46,
        "shares": 29,
        "saves": 63,
        "profileLinksTaps": 18,
        "totalInteractions": 950,
        "metrics": [{"date": "2026-10-05T07:00:00+0000", "reach": 180}],
    }
    ig = normalize_account_statistic("instagram", ig_raw)
    assert ig["period_summary"]["saves"] == 63
    assert ig["period_summary"]["engagement_total"] == 950
    assert ig["daily_metrics"][0]["date"] == "2026-10-05"

    # 3. Facebook
    fb_raw = {
        "followersCount": 1520,
        "fanCount": 1430,
        "summary": {"views": 48210, "reach": 12904, "engagement": 2310, "videoViews": 9120},
        "metrics": [{"date": "2026-10-25T07:00:00+0000", "views": 1820, "reach": 940}],
    }
    fb = normalize_account_statistic("facebook", fb_raw)
    assert fb["profile"]["fan_count"] == 1430
    assert fb["period_summary"]["video_views"] == 9120

    # 4. YouTube
    yt_raw = {
        "subscribersCount": 12400,
        "viewsCount": 1843200,
        "videosCount": 186,
        "likesCount": 41260,
        "summary": {
            "views": 52310,
            "estimatedMinutesWatched": 128940,
            "averageViewDuration": 148,
            "subscribersGained": 420,
            "subscribersLost": 37,
            "likes": 3120,
            "dislikes": 41,
            "comments": 386,
            "shares": 512,
        },
        "metrics": [{"date": "2026-10-25", "views": 1840, "estimatedMinutesWatched": 4520}],
    }
    yt = normalize_account_statistic("youtube", yt_raw)
    assert yt["period_summary"]["watch_time_min"] == 128940.0
    assert yt["period_summary"]["avg_watch_sec"] == 148.0
    assert yt["period_summary"]["dislikes"] == 41

    # 5. Threads, LinkedIn, Pinterest
    th = normalize_account_statistic("threads", {"followersCount": 290, "likes": 23, "replies": 6, "views": {"total": 6246, "graphs": [{"date": "2026-07-13T07:00:00+0000", "value": 2473}]}, "clicks": {"total": 53, "links": [{"url": "https://repliz.com/", "value": 31}]}})
    assert th["period_summary"]["views"] == 6246
    assert th["extra"]["top_links"][0]["clicks"] == 31

    li = normalize_account_statistic("linkedin", {"followersCount": 2480, "summary": {"impressions": 18420, "clicks": 512, "likes": 236, "comments": 41, "shares": 18, "engagement": 0.0441}})
    assert li["period_summary"]["views"] == 18420
    assert li["period_summary"]["engagement_rate"] == 4.41

    pin = normalize_account_statistic("pinterest", {"followersCount": 1200, "pinsCount": 340, "summary": {"impression": 15230, "save": 214, "pinClick": 398, "outboundClick": 120, "engagement": 812}})
    assert pin["period_summary"]["saves"] == 214
    assert pin["period_summary"]["clicks"] == 518


def test_normalize_content_item_and_retention_sort():
    meta = {"id": "acc_1", "name": "Magnum", "username": "mgnm", "type": "tiktok"}
    doc = {
        "id": "7706002407188188422",
        "title": "",
        "description": "Clip viral politik",
        "type": "video",
        "url": "https://www.tiktok.com/@mgnm/video/7706002407188188422",
        "medias": [{"type": "video", "thumbnail": "https://cdn/thumb.jpg", "url": "https://cdn/vid.mp4"}],
        "createdAt": "2026-11-09T10:10:00.000Z",
    }
    raw_stat = {
        "like": 57,
        "comment": 3,
        "share": 4,
        "reach": 3414,
        "views": 3415,
        "watched": 100383,
        "favourite": 2,
        "newFollower": 13,
        "averageWatched": 24.27,
        "fullWatchedRate": 0.1494,
        "retention": [
            {"second": 15, "percentage": 0.43},
            {"second": 1, "percentage": 0.94},
            {"second": 6, "percentage": 0.65},
        ],
        "impressionSources": [{"source": "For You", "percentage": 0.91}],
    }
    item = normalize_content_item("tiktok", meta, doc, raw_stat)
    assert item["views"] == 3415
    assert item["saves"] == 2
    assert item["full_watch_rate"] == 14.94
    assert [r["second"] for r in item["retention"]] == [1.0, 6.0, 15.0]
    assert item["retention"][0]["percentage"] == 94.0
    assert item["url"] == "https://www.tiktok.com/@mgnm/video/7706002407188188422"
    assert item["media_url"] == "https://cdn/vid.mp4"


def test_sort_contents_highest_first():
    items = [
        {"content_id": "a", "views": 100, "likes": 10, "comments": 1, "shares": 2, "saves": 5},
        {"content_id": "b", "views": 5000, "likes": 50, "comments": 20, "shares": 15, "saves": 3},
        {"content_id": "c", "views": 1200, "likes": 300, "comments": 5, "shares": 8, "saves": 40},
    ]
    by_views = sort_contents(items, sort_by="views", sort_order="desc")
    assert [x["content_id"] for x in by_views] == ["b", "c", "a"]

    by_likes = sort_contents(items, sort_by="likes", sort_order="desc")
    assert [x["content_id"] for x in by_likes] == ["c", "b", "a"]

    by_saves_asc = sort_contents(items, sort_by="saves", sort_order="asc")
    assert [x["content_id"] for x in by_saves_asc] == ["b", "a", "c"]


def test_build_excel_workbook_contains_4_sheets_and_video_urls():
    payload = {
        "mode": "account",
        "account": {"id": "acc_1", "name": "Magnum", "username": "mgnm", "type": "tiktok"},
        "profile": {"followers": 1000, "following": 10, "posts_count": 2},
        "summary": {
            "views": 5500, "video_views": 5500, "reach": 4200, "likes": 400,
            "comments": 25, "shares": 12, "saves": 30, "clicks": 9,
            "profile_views": 40, "new_follows": 15, "unfollows": 1,
            "engagement_total": 467, "engagement_rate": 8.49,
            "watch_time_min": 120.0, "avg_watch_sec": 18.5,
        },
        "inbox": {
            "messages": {"total": 14, "unread": 2, "unreplied": 1, "recent": [{"sender_name": "Budi", "unread_count": 1, "text": "Halo", "sent_at": "2026-11-29"}]},
            "comments": {"total": 72, "pending": 4, "resolved": 68, "ignored": 0},
            "schedules": {"total": 10, "pending": 2, "success": 8, "error": 0},
        },
        "daily_metrics": [
            {"date": "2026-11-28", "views": 2500, "video_views": 2500, "reach": 2000, "likes": 150, "comments": 10, "shares": 5, "new_follows": 7, "unfollows": 0, "profile_views": 18, "watch_time_min": 50.0},
        ],
        "demographics": {
            "genders": [{"label": "Male", "pct": 60.0}],
            "ages": [{"label": "25-34", "pct": 45.0}],
            "countries": [{"label": "ID", "pct": 92.0}],
            "cities": [{"label": "Jakarta", "pct": 30.0}],
            "activity_hours": [{"hour": "12:00", "count": 500}],
        },
        "contents": [
            {
                "content_id": "v1", "account_id": "acc_1", "account_name": "Magnum",
                "platform": "tiktok", "type": "video", "media_product_type": "video",
                "title": "Low Views", "description": "Desc 1", "caption": "Low Views",
                "url": "https://www.tiktok.com/@mgnm/video/111",
                "media_url": "https://cdn/111.mp4", "thumbnail": "https://cdn/111.jpg",
                "created_at": "2026-11-20T10:00:00.000Z",
                "views": 500, "reach": 400, "likes": 20, "comments": 2, "shares": 1, "saves": 3,
                "clicks": 0, "new_followers": 1, "engagement_total": 26, "engagement_rate": 5.2,
                "avg_watch_time_sec": 12.0, "watch_time_sec": 600.0, "full_watch_rate": 10.0, "skip_rate": 0.0,
            },
            {
                "content_id": "v2", "account_id": "acc_1", "account_name": "Magnum",
                "platform": "tiktok", "type": "video", "media_product_type": "video",
                "title": "Viral Video", "description": "Desc 2", "caption": "Viral Video",
                "url": "https://www.tiktok.com/@mgnm/video/222",
                "media_url": "https://cdn/222.mp4", "thumbnail": "https://cdn/222.jpg",
                "created_at": "2026-11-25T10:00:00.000Z",
                "views": 5000, "reach": 3800, "likes": 380, "comments": 23, "shares": 11, "saves": 27,
                "clicks": 9, "new_followers": 14, "engagement_total": 441, "engagement_rate": 8.82,
                "avg_watch_time_sec": 24.5, "watch_time_sec": 5000.0, "full_watch_rate": 22.0, "skip_rate": 0.0,
            },
        ],
        "account_comparison": [],
    }

    raw_bytes = build_excel_workbook(payload, sort_by="views", sort_order="desc")
    assert len(raw_bytes) > 2000

    wb = load_workbook(io.BytesIO(raw_bytes))
    assert wb.sheetnames == ["Summary & KPI", "Content Performance", "Daily Trend", "Audience & Inbox"]

    ws_cnt = wb["Content Performance"]
    # Rank 1 should be Viral Video (views=5000) with clickable hyperlink
    assert ws_cnt["D2"].value == "v2"
    assert ws_cnt["I2"].value == "https://www.tiktok.com/@mgnm/video/222"
    assert ws_cnt["I2"].hyperlink.target == "https://www.tiktok.com/@mgnm/video/222"
    assert ws_cnt["L2"].value == 5000
    assert ws_cnt["D3"].value == "v1"


def test_analytics_route_ownership_enforced():
    regular_user = CurrentUser(user_id=99, email="user99@test.com", role="editor", permissions=[])
    app.dependency_overrides[get_current_user] = lambda: regular_user
    try:
        client = TestClient(app)
        with patch("src.presentation.routes.social.analytics._user_owns_account", new=AsyncMock(return_value=False)):
            res = client.get("/api/social/analytics/account/acc_other")
            assert res.status_code == 403

            exp = client.get("/api/social/analytics/export?account_id=acc_other")
            assert exp.status_code == 403
    finally:
        app.dependency_overrides.clear()
