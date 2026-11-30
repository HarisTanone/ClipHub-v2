"""Social Account Statistics & Content Analytics Service (Repliz API).

Aggregates account-level statistics, content-level engagement metrics,
messages/chats, comment moderation counts, schedule counts, audience demographics,
and exports multi-sheet styled Excel workbooks (.xlsx).
"""
from __future__ import annotations

import asyncio
import datetime as dt
import io
import logging
import time
from collections import defaultdict
from typing import Any, Optional

logger = logging.getLogger(__name__)

_CACHE_TTL_SEC = 300.0
_ANALYTICS_CACHE: dict[tuple[Any, ...], tuple[float, dict[str, Any]]] = {}

VALID_SORT_FIELDS = {
    "views",
    "reach",
    "likes",
    "comments",
    "shares",
    "saves",
    "engagement_total",
    "engagement_rate",
    "avg_watch_time_sec",
    "watch_time_sec",
    "new_followers",
    "clicks",
    "created_at",
}


def clear_analytics_cache() -> None:
    """Clear in-memory analytics cache (used on refresh or tests)."""
    _ANALYTICS_CACHE.clear()


def _num(val: Any, default: float = 0.0) -> float:
    """Safely coerce numeric value."""
    if val is None or isinstance(val, bool):
        return default
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _int(val: Any, default: int = 0) -> int:
    """Safely coerce integer value."""
    return int(round(_num(val, float(default))))


def _norm_date(raw_date: Any) -> str:
    """Normalize ISO or date strings to YYYY-MM-DD."""
    if not raw_date:
        return ""
    s = str(raw_date).strip()
    if len(s) >= 10 and s[4] == "-" and s[7] == "-":
        return s[:10]
    return s


def _norm_pct_items(raw_list: Any, label_keys: tuple[str, ...]) -> list[dict[str, Any]]:
    """Normalize Repliz 0..1 or 0..100 demographic share items to percentage (0..100)."""
    if not isinstance(raw_list, list):
        return []
    out: list[dict[str, Any]] = []
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        label = ""
        for k in label_keys:
            if item.get(k):
                label = str(item[k]).strip()
                break
        if not label:
            continue
        raw_pct = _num(item.get("percentage"), 0.0)
        pct = round(raw_pct * 100.0, 2) if 0.0 < raw_pct <= 1.0 else round(raw_pct, 2)
        out.append({"label": label, "pct": pct})
    out.sort(key=lambda x: x["pct"], reverse=True)
    return out


def _build_engagement_rate(engagement_total: float, denom: float) -> float:
    if denom <= 0:
        return 0.0
    return round((engagement_total / denom) * 100.0, 2)


def _empty_summary() -> dict[str, Any]:
    return {
        "views": 0,
        "video_views": 0,
        "reach": 0,
        "likes": 0,
        "comments": 0,
        "shares": 0,
        "saves": 0,
        "clicks": 0,
        "profile_views": 0,
        "new_follows": 0,
        "unfollows": 0,
        "engagement_total": 0,
        "engagement_rate": 0.0,
        "watch_time_min": 0.0,
        "avg_watch_sec": 0.0,
        "reposts": 0,
        "quotes": 0,
        "dislikes": 0,
    }


def _empty_demographics() -> dict[str, list[dict[str, Any]]]:
    return {
        "ages": [],
        "genders": [],
        "countries": [],
        "cities": [],
        "activity_hours": [],
    }


def normalize_account_statistic(platform: str, raw: Optional[dict[str, Any]]) -> dict[str, Any]:
    """Normalize GET /public/account/{accountId}/statistic across all Repliz platforms."""
    ptype = (platform or "").strip().lower()
    data = raw if isinstance(raw, dict) else {}

    profile = {
        "followers": 0,
        "following": 0,
        "posts_count": 0,
        "lifetime_views": 0,
        "lifetime_likes": 0,
        "fan_count": 0,
    }
    summary = _empty_summary()
    daily_metrics: list[dict[str, Any]] = []
    demographics = _empty_demographics()
    extra: dict[str, Any] = {
        "top_links": [],
        "top_pins": [],
        "audience_functions": [],
        "audience_seniorities": [],
    }

    if ptype == "facebook":
        profile["followers"] = _int(data.get("followersCount"))
        profile["fan_count"] = _int(data.get("fanCount"))
        s = data.get("summary") or {}
        if isinstance(s, dict):
            summary["views"] = _int(s.get("views"))
            summary["video_views"] = _int(s.get("videoViews"))
            summary["reach"] = _int(s.get("reach"))
            summary["engagement_total"] = _int(s.get("engagement"))
            summary["profile_views"] = _int(s.get("profileViews"))
            summary["new_follows"] = _int(s.get("newFollows"))
            summary["unfollows"] = _int(s.get("unfollows"))
        for m in data.get("metrics") or []:
            if not isinstance(m, dict):
                continue
            d = _norm_date(m.get("date"))
            if not d:
                continue
            daily_metrics.append({
                "date": d,
                "views": _int(m.get("views")),
                "video_views": _int(m.get("videoViews")),
                "reach": _int(m.get("reach")),
                "likes": _int(m.get("engagement")),
                "comments": 0,
                "shares": 0,
                "new_follows": _int(m.get("newFollows")),
                "unfollows": _int(m.get("unfollows")),
                "profile_views": _int(m.get("profileViews")),
                "watch_time_min": 0.0,
            })

    elif ptype == "instagram":
        profile["followers"] = _int(data.get("followersCount"))
        profile["following"] = _int(data.get("followingCount"))
        profile["posts_count"] = _int(data.get("mediaCount"))
        summary["views"] = _int(data.get("views"))
        summary["reach"] = _int(data.get("reach"))
        summary["likes"] = _int(data.get("likes"))
        summary["comments"] = _int(data.get("comments"))
        summary["shares"] = _int(data.get("shares"))
        summary["saves"] = _int(data.get("saves"))
        summary["clicks"] = _int(data.get("profileLinksTaps"))
        summary["new_follows"] = _int(data.get("newFollows"))
        summary["unfollows"] = _int(data.get("unfollows"))
        summary["reposts"] = _int(data.get("reposts"))
        summary["engagement_total"] = _int(
            data.get("totalInteractions")
            or (summary["likes"] + summary["comments"] + summary["shares"] + summary["saves"])
        )
        for m in data.get("metrics") or []:
            if not isinstance(m, dict):
                continue
            d = _norm_date(m.get("date"))
            if not d:
                continue
            reach_v = _int(m.get("reach"))
            daily_metrics.append({
                "date": d,
                "views": _int(m.get("views")) or reach_v,
                "video_views": 0,
                "reach": reach_v,
                "likes": _int(m.get("likes")),
                "comments": _int(m.get("comments")),
                "shares": _int(m.get("shares")),
                "new_follows": _int(m.get("newFollows")),
                "unfollows": _int(m.get("unfollows")),
                "profile_views": _int(m.get("profileViews")),
                "watch_time_min": 0.0,
            })
        demographics["ages"] = _norm_pct_items(data.get("audienceAges"), ("age", "label"))
        demographics["genders"] = _norm_pct_items(data.get("audienceGenders"), ("gender", "label"))
        demographics["countries"] = _norm_pct_items(data.get("audienceCountries"), ("country", "label"))
        demographics["cities"] = _norm_pct_items(data.get("audienceCities"), ("cityName", "city", "label"))

    elif ptype == "tiktok":
        profile["followers"] = _int(data.get("followersCount"))
        profile["following"] = _int(data.get("followingCount"))
        profile["lifetime_likes"] = _int(data.get("totalLikes"))
        profile["posts_count"] = _int(data.get("videosCount"))

        hour_buckets: dict[int, list[int]] = defaultdict(list)
        for m in data.get("metrics") or []:
            if not isinstance(m, dict):
                continue
            d = _norm_date(m.get("date"))
            if not d:
                continue
            v_views = _int(m.get("videoViews"))
            u_views = _int(m.get("uniqueVideoViews"))
            likes = _int(m.get("likes"))
            comments = _int(m.get("comments"))
            shares = _int(m.get("shares"))
            prof_views = _int(m.get("profileViews"))
            clicks = (
                _int(m.get("bioLinkClicks"))
                + _int(m.get("addressClicks"))
                + _int(m.get("appDownloadClicks"))
                + _int(m.get("emailClicks"))
                + _int(m.get("phoneNumberClicks"))
                + _int(m.get("leadSubmissions"))
            )
            new_fol = _int(m.get("dailyNewFollowers"))
            lost_fol = _int(m.get("dailyLostFollowers"))

            summary["views"] += v_views
            summary["video_views"] += v_views
            summary["reach"] += u_views
            summary["likes"] += likes
            summary["comments"] += comments
            summary["shares"] += shares
            summary["profile_views"] += prof_views
            summary["clicks"] += clicks
            summary["new_follows"] += new_fol
            summary["unfollows"] += lost_fol

            daily_metrics.append({
                "date": d,
                "views": v_views,
                "video_views": v_views,
                "reach": u_views,
                "likes": likes,
                "comments": comments,
                "shares": shares,
                "new_follows": new_fol,
                "unfollows": lost_fol,
                "profile_views": prof_views,
                "watch_time_min": 0.0,
            })

            for act in m.get("audienceActivity") or []:
                if isinstance(act, dict) and act.get("hour") is not None:
                    h = _int(act.get("hour"), -1)
                    if 0 <= h <= 23:
                        hour_buckets[h].append(_int(act.get("count")))

        summary["engagement_total"] = summary["likes"] + summary["comments"] + summary["shares"]
        if hour_buckets:
            demographics["activity_hours"] = [
                {"hour": f"{h:02d}:00", "count": int(round(sum(vals) / len(vals)))}
                for h, vals in sorted(hour_buckets.items())
            ]
        demographics["ages"] = _norm_pct_items(data.get("audienceAges"), ("age", "label"))
        demographics["genders"] = _norm_pct_items(data.get("audienceGenders"), ("gender", "label"))
        demographics["countries"] = _norm_pct_items(data.get("audienceCountries"), ("country", "label"))
        demographics["cities"] = _norm_pct_items(data.get("audienceCities"), ("cityName", "city", "label"))

    elif ptype == "youtube":
        profile["followers"] = _int(data.get("subscribersCount"))
        profile["lifetime_views"] = _int(data.get("viewsCount"))
        profile["posts_count"] = _int(data.get("videosCount"))
        profile["lifetime_likes"] = _int(data.get("likesCount"))
        s = data.get("summary") or {}
        if isinstance(s, dict):
            summary["views"] = _int(s.get("views"))
            summary["video_views"] = summary["views"]
            summary["watch_time_min"] = round(_num(s.get("estimatedMinutesWatched")), 1)
            summary["avg_watch_sec"] = round(_num(s.get("averageViewDuration")), 1)
            summary["new_follows"] = _int(s.get("subscribersGained"))
            summary["unfollows"] = _int(s.get("subscribersLost"))
            summary["likes"] = _int(s.get("likes"))
            summary["dislikes"] = _int(s.get("dislikes"))
            summary["comments"] = _int(s.get("comments"))
            summary["shares"] = _int(s.get("shares"))
            summary["engagement_total"] = summary["likes"] + summary["comments"] + summary["shares"]

        for m in data.get("metrics") or []:
            if not isinstance(m, dict):
                continue
            d = _norm_date(m.get("date"))
            if not d:
                continue
            v = _int(m.get("views"))
            daily_metrics.append({
                "date": d,
                "views": v,
                "video_views": v,
                "reach": v,
                "likes": _int(m.get("likes")),
                "comments": _int(m.get("comments")),
                "shares": _int(m.get("shares")),
                "new_follows": _int(m.get("subscribersGained")),
                "unfollows": _int(m.get("subscribersLost")),
                "profile_views": 0,
                "watch_time_min": round(_num(m.get("estimatedMinutesWatched")), 1),
            })

    elif ptype == "threads":
        profile["followers"] = _int(data.get("followersCount"))
        views_obj = data.get("views")
        total_views = _int(views_obj.get("total")) if isinstance(views_obj, dict) else _int(views_obj)
        clicks_obj = data.get("clicks")
        total_clicks = _int(clicks_obj.get("total")) if isinstance(clicks_obj, dict) else _int(clicks_obj)

        summary["views"] = total_views
        summary["likes"] = _int(data.get("likes"))
        summary["comments"] = _int(data.get("replies"))
        summary["reposts"] = _int(data.get("reposts"))
        summary["quotes"] = _int(data.get("quotes"))
        summary["shares"] = summary["reposts"] + summary["quotes"]
        summary["clicks"] = total_clicks
        summary["engagement_total"] = summary["likes"] + summary["comments"] + summary["shares"]

        if isinstance(views_obj, dict):
            for g in views_obj.get("graphs") or []:
                if not isinstance(g, dict):
                    continue
                d = _norm_date(g.get("date"))
                if d:
                    daily_metrics.append({
                        "date": d,
                        "views": _int(g.get("value")),
                        "video_views": 0,
                        "reach": _int(g.get("value")),
                        "likes": 0,
                        "comments": 0,
                        "shares": 0,
                        "new_follows": 0,
                        "unfollows": 0,
                        "profile_views": 0,
                        "watch_time_min": 0.0,
                    })
        if isinstance(clicks_obj, dict) and isinstance(clicks_obj.get("links"), list):
            extra["top_links"] = [
                {"url": str(lk.get("url") or ""), "clicks": _int(lk.get("value"))}
                for lk in clicks_obj["links"]
                if isinstance(lk, dict) and lk.get("url")
            ][:15]
        demographics["ages"] = _norm_pct_items(data.get("audienceAges"), ("age", "label"))
        demographics["genders"] = _norm_pct_items(data.get("audienceGenders"), ("gender", "label"))
        demographics["countries"] = _norm_pct_items(data.get("audienceCountries"), ("country", "label"))
        demographics["cities"] = _norm_pct_items(data.get("audienceCities"), ("cityName", "city", "label"))

    elif ptype == "linkedin":
        profile["followers"] = _int(data.get("followersCount"))
        s = data.get("summary") or {}
        if isinstance(s, dict):
            summary["views"] = _int(s.get("impressions"))
            summary["clicks"] = _int(s.get("clicks"))
            summary["likes"] = _int(s.get("likes"))
            summary["comments"] = _int(s.get("comments"))
            summary["shares"] = _int(s.get("shares"))
            summary["new_follows"] = _int(s.get("newFollowers"))
            summary["engagement_total"] = summary["likes"] + summary["comments"] + summary["shares"]
            eng_frac = _num(s.get("engagement"))
            if eng_frac > 0:
                summary["engagement_rate"] = round(eng_frac * 100.0 if eng_frac <= 1.0 else eng_frac, 2)
        for m in data.get("metrics") or []:
            if not isinstance(m, dict):
                continue
            d = _norm_date(m.get("date"))
            if not d:
                continue
            daily_metrics.append({
                "date": d,
                "views": _int(m.get("impressions")),
                "video_views": 0,
                "reach": _int(m.get("uniqueImpressions")),
                "likes": _int(m.get("likes")),
                "comments": _int(m.get("comments")),
                "shares": _int(m.get("shares")),
                "new_follows": _int(m.get("newFollowers")),
                "unfollows": 0,
                "profile_views": 0,
                "watch_time_min": 0.0,
            })
        demographics["countries"] = _norm_pct_items(data.get("audienceCountries"), ("country", "label"))
        extra["audience_functions"] = _norm_pct_items(data.get("audienceFunctions"), ("function", "label"))
        extra["audience_seniorities"] = _norm_pct_items(data.get("audienceSeniorities"), ("seniority", "label"))

    elif ptype == "pinterest":
        profile["followers"] = _int(data.get("followersCount"))
        profile["following"] = _int(data.get("followingCount"))
        profile["posts_count"] = _int(data.get("pinsCount"))
        profile["lifetime_views"] = _int(data.get("monthlyViews"))
        s = data.get("summary") or {}
        if isinstance(s, dict):
            summary["views"] = _int(s.get("impression"))
            summary["saves"] = _int(s.get("save"))
            summary["clicks"] = _int(s.get("pinClick")) + _int(s.get("outboundClick"))
            summary["engagement_total"] = _int(s.get("engagement"))
            eng_rate = _num(s.get("engagementRate"))
            if eng_rate > 0:
                summary["engagement_rate"] = round(eng_rate * 100.0 if eng_rate <= 1.0 else eng_rate, 2)
        for m in data.get("metrics") or []:
            if not isinstance(m, dict):
                continue
            d = _norm_date(m.get("date"))
            if not d:
                continue
            daily_metrics.append({
                "date": d,
                "views": _int(m.get("impression")),
                "video_views": 0,
                "reach": _int(m.get("impression")),
                "likes": _int(m.get("engagement")),
                "comments": 0,
                "shares": _int(m.get("save")),
                "new_follows": 0,
                "unfollows": 0,
                "profile_views": 0,
                "watch_time_min": 0.0,
            })
        if isinstance(data.get("topPins"), list):
            extra["top_pins"] = data["topPins"]

    if summary["engagement_rate"] == 0.0:
        denom = summary["views"] or summary["reach"]
        summary["engagement_rate"] = _build_engagement_rate(summary["engagement_total"], denom)

    daily_metrics.sort(key=lambda x: x["date"])

    return {
        "profile": profile,
        "period_summary": summary,
        "daily_metrics": daily_metrics,
        "demographics": demographics,
        "extra": extra,
        "raw": data,
    }


def normalize_content_item(
    platform: str,
    account_meta: dict[str, Any],
    content_doc: dict[str, Any],
    raw_stat: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    """Normalize a single Repliz content document + its content statistics."""
    stat = raw_stat if isinstance(raw_stat, dict) else {}
    insight = stat.get("insight") if isinstance(stat.get("insight"), dict) else {}
    video_ins = insight.get("video") if isinstance(insight.get("video"), dict) else {}

    medias = content_doc.get("medias") if isinstance(content_doc.get("medias"), list) else []
    first_media = medias[0] if medias and isinstance(medias[0], dict) else {}

    views = _int(
        stat.get("views")
        or insight.get("views")
        or video_ins.get("plays")
        or video_ins.get("views")
        or stat.get("impression")
        or stat.get("videoView")
    )
    reach = _int(stat.get("reach") or insight.get("reach") or stat.get("uniqueImpression"))
    likes = _int(stat.get("like") or insight.get("reaction") or stat.get("reaction"))
    comments = _int(stat.get("comment") or stat.get("replies"))
    shares = _int(
        stat.get("share")
        or stat.get("repost")
        or stat.get("retweet")
        or insight.get("shares")
    )
    saves = _int(
        stat.get("saved")
        or stat.get("favourite")
        or stat.get("save")
        or stat.get("bookmark")
    )
    clicks = _int(
        stat.get("clicks")
        or insight.get("clicks")
        or stat.get("click")
        or stat.get("websiteClicks")
        or (_int(stat.get("pinClick")) + _int(stat.get("outboundClick")))
    )
    new_followers = _int(
        stat.get("newFollower")
        or stat.get("follows")
        or video_ins.get("follows")
        or insight.get("subscribersGained")
        or stat.get("userFollow")
    )

    watch_time_sec = _num(
        stat.get("watchTime")
        or stat.get("watched")
        or video_ins.get("watchTime")
    )
    if watch_time_sec == 0.0 and insight.get("estimatedMinutesWatched"):
        watch_time_sec = round(_num(insight.get("estimatedMinutesWatched")) * 60.0, 1)

    avg_watch_time_sec = round(
        _num(
            stat.get("averageWatched")
            or stat.get("averageWatchTime")
            or video_ins.get("averageWatchTime")
            or insight.get("averageViewDuration")
        ),
        2,
    )

    raw_full_watch = stat.get("fullWatchedRate")
    if raw_full_watch is not None:
        fw_val = _num(raw_full_watch)
        full_watch_rate = round(fw_val * 100.0 if 0.0 < fw_val <= 1.0 else fw_val, 2)
    elif insight.get("averageViewPercentage") is not None:
        full_watch_rate = round(_num(insight.get("averageViewPercentage")), 2)
    else:
        full_watch_rate = 0.0

    skip_rate = round(_num(stat.get("skipRate")), 2)

    engagement_total = _int(
        stat.get("interaction") or (likes + comments + shares + saves)
    )
    denom = views if views > 0 else reach
    if stat.get("engagement") is not None and _num(stat.get("engagement")) > 0:
        eng_raw = _num(stat.get("engagement"))
        engagement_rate = round(eng_raw * 100.0 if eng_raw <= 1.0 else eng_raw, 2)
    else:
        engagement_rate = _build_engagement_rate(engagement_total, denom)

    raw_ret = stat.get("retention") or video_ins.get("retention") or []
    retention: list[dict[str, float]] = []
    if isinstance(raw_ret, list):
        for pt in raw_ret:
            if isinstance(pt, dict) and pt.get("second") is not None:
                pct_val = _num(pt.get("percentage"))
                retention.append({
                    "second": round(_num(pt.get("second")), 2),
                    "percentage": round(pct_val * 100.0 if 0.0 <= pct_val <= 1.0 else pct_val, 2),
                })
        retention.sort(key=lambda x: x["second"])

    traffic_sources: list[dict[str, Any]] = []
    if isinstance(stat.get("impressionSources"), list):
        for ts in stat["impressionSources"]:
            if isinstance(ts, dict) and ts.get("source"):
                pv = _num(ts.get("percentage"))
                traffic_sources.append({
                    "source": str(ts["source"]),
                    "value": round(pv * 100.0 if 0.0 < pv <= 1.0 else pv, 2),
                    "is_pct": True,
                })
    elif isinstance(insight.get("trafficSources"), list):
        for ts in insight["trafficSources"]:
            if isinstance(ts, dict) and ts.get("source"):
                traffic_sources.append({
                    "source": str(ts["source"]),
                    "value": _int(ts.get("views")),
                    "is_pct": False,
                })

    title = str(content_doc.get("title") or "").strip()
    description = str(content_doc.get("description") or "").strip()
    caption = title or description or "(Tanpa judul)"

    return {
        "content_id": str(content_doc.get("id") or content_doc.get("_id") or ""),
        "account_id": str(account_meta.get("id") or account_meta.get("_id") or ""),
        "account_name": str(account_meta.get("name") or ""),
        "account_username": str(account_meta.get("username") or ""),
        "platform": (platform or account_meta.get("type") or "").lower(),
        "title": title,
        "description": description,
        "caption": caption,
        "type": str(content_doc.get("type") or "post"),
        "media_product_type": str(
            stat.get("mediaProductType")
            or video_ins.get("type")
            or stat.get("mediaType")
            or content_doc.get("type")
            or ""
        ),
        "url": str(content_doc.get("url") or ""),
        "media_url": str(first_media.get("url") or ""),
        "thumbnail": str(first_media.get("thumbnail") or ""),
        "created_at": str(content_doc.get("createdAt") or ""),
        "views": views,
        "reach": reach,
        "likes": likes,
        "comments": comments,
        "shares": shares,
        "saves": saves,
        "clicks": clicks,
        "new_followers": new_followers,
        "watch_time_sec": round(watch_time_sec, 1),
        "avg_watch_time_sec": avg_watch_time_sec,
        "full_watch_rate": full_watch_rate,
        "skip_rate": skip_rate,
        "engagement_total": engagement_total,
        "engagement_rate": engagement_rate,
        "profile_visits": _int(stat.get("profileVisits") or stat.get("profileViews") or stat.get("profileVisit")),
        "replies": _int(stat.get("replies")),
        "reposts": _int(stat.get("repost") or stat.get("retweet")),
        "quotes": _int(stat.get("quotes")),
        "dislikes": _int(stat.get("dislike")),
        "retention": retention,
        "traffic_sources": traffic_sources,
        "reactions": insight.get("reactions") if isinstance(insight.get("reactions"), dict) else {},
        "video_length_sec": round(_num(video_ins.get("length")), 1),
        "video_plays": _int(video_ins.get("plays")),
        "video_replays": _int(video_ins.get("replays")),
        "complete_views": _int(video_ins.get("completeViews") or stat.get("videoCompleteView")),
    }


def sort_contents(
    items: list[dict[str, Any]],
    sort_by: str = "views",
    sort_order: str = "desc",
) -> list[dict[str, Any]]:
    """Sort content performance list by chosen metric (default: highest views first)."""
    field = sort_by if sort_by in VALID_SORT_FIELDS else "views"
    reverse = (sort_order or "desc").lower() != "asc"

    if field == "created_at":
        return sorted(
            items,
            key=lambda x: (str(x.get("created_at") or ""), _num(x.get("views"))),
            reverse=reverse,
        )

    return sorted(
        items,
        key=lambda x: (_num(x.get(field)), _num(x.get("views")), _num(x.get("likes"))),
        reverse=reverse,
    )


async def _fetch_paginated_contents(account_id: str, limit: int) -> list[dict[str, Any]]:
    from src.presentation.routes.social.helpers import repliz_get

    docs: list[dict[str, Any]] = []
    next_token: Optional[str] = None
    max_pages = 4

    for _ in range(max_pages):
        params: dict[str, Any] = {"accountId": account_id}
        if next_token:
            params["nextToken"] = next_token
        resp = await repliz_get("/public/content", params=params)
        if not isinstance(resp, dict):
            break
        batch = resp.get("docs") or []
        docs.extend(batch)
        next_token = resp.get("nextToken") or None
        if not next_token or len(docs) >= limit:
            break

    return docs[:limit]


async def _fetch_inbox_counts(account_id: str) -> dict[str, Any]:
    """Fetch chat/messages, comment moderation, and schedule counts for one account."""
    from src.presentation.routes.social.helpers import repliz_get

    async def _safe_get(path: str, params: dict[str, Any]) -> dict[str, Any]:
        try:
            res = await repliz_get(path, params=params)
            return res if isinstance(res, dict) else {}
        except Exception as exc:
            logger.debug("analytics inbox fetch skipped (%s): %s", path, exc)
            return {}

    (
        chat_all,
        chat_unread,
        chat_unreplied,
        comment_all,
        comment_pending,
        comment_resolved,
        comment_ignored,
        sched_pending,
        sched_success,
        sched_error,
    ) = await asyncio.gather(
        _safe_get("/public/chat", {"page": 1, "limit": 6, "accountIds[0]": account_id}),
        _safe_get("/public/chat", {"page": 1, "limit": 1, "status": "unread", "accountIds[0]": account_id}),
        _safe_get("/public/chat", {"page": 1, "limit": 1, "status": "unreplied", "accountIds[0]": account_id}),
        _safe_get("/public/comment", {"page": 1, "limit": 1, "accountIds[0]": account_id}),
        _safe_get("/public/comment", {"page": 1, "limit": 1, "status": "pending", "accountIds[0]": account_id}),
        _safe_get("/public/comment", {"page": 1, "limit": 1, "status": "resolved", "accountIds[0]": account_id}),
        _safe_get("/public/comment", {"page": 1, "limit": 1, "status": "ignored", "accountIds[0]": account_id}),
        _safe_get("/public/schedule", {"page": 1, "limit": 1, "status": "pending", "accountIds[0]": account_id}),
        _safe_get("/public/schedule", {"page": 1, "limit": 1, "status": "success", "accountIds[0]": account_id}),
        _safe_get("/public/schedule", {"page": 1, "limit": 1, "status": "error", "accountIds[0]": account_id}),
    )

    recent_chats = []
    for ch in chat_all.get("docs") or []:
        if not isinstance(ch, dict):
            continue
        last_msg = ch.get("lastMessage") or {}
        recent_chats.append({
            "chat_id": str(ch.get("_id") or ch.get("id") or ""),
            "account_id": account_id,
            "sender_name": str(ch.get("senderName") or "Unknown"),
            "sender_picture": str(ch.get("senderPicture") or ""),
            "unread_count": _int(ch.get("unreadCount")),
            "text": str(last_msg.get("text") or f"[{last_msg.get('type', 'media')}]"),
            "sent_at": str(last_msg.get("sendAt") or ch.get("updatedAt") or ""),
        })

    sched_p = _int(sched_pending.get("totalDocs"))
    sched_s = _int(sched_success.get("totalDocs"))
    sched_e = _int(sched_error.get("totalDocs"))

    return {
        "messages": {
            "total": _int(chat_all.get("totalDocs")),
            "unread": _int(chat_unread.get("totalDocs")),
            "unreplied": _int(chat_unreplied.get("totalDocs")),
            "recent": recent_chats,
        },
        "comments": {
            "total": _int(comment_all.get("totalDocs")),
            "pending": _int(comment_pending.get("totalDocs")),
            "resolved": _int(comment_resolved.get("totalDocs")),
            "ignored": _int(comment_ignored.get("totalDocs")),
        },
        "schedules": {
            "total": sched_p + sched_s + sched_e,
            "pending": sched_p,
            "success": sched_s,
            "error": sched_e,
        },
    }


class SocialAnalyticsService:
    """Fetches, normalizes, aggregates, and exports Repliz account & content analytics."""

    async def get_account_analytics(
        self,
        account: dict[str, Any],
        limit: int = 40,
        refresh: bool = False,
    ) -> dict[str, Any]:
        from src.presentation.routes.social.helpers import repliz_get

        acc_id = str(account.get("_id") or account.get("id") or "")
        platform = str(account.get("type") or account.get("platform") or "").lower()
        cache_key = ("account", acc_id, limit)

        if not refresh and cache_key in _ANALYTICS_CACHE:
            ts, cached = _ANALYTICS_CACHE[cache_key]
            if time.time() - ts < _CACHE_TTL_SEC:
                return dict(cached)

        warnings: list[str] = []

        async def _load_account_stat() -> dict[str, Any]:
            try:
                res = await repliz_get(f"/public/account/{acc_id}/statistic")
                return res if isinstance(res, dict) else {}
            except Exception as exc:
                warnings.append(f"Statistik akun {account.get('name') or acc_id}: {exc}")
                return {}

        async def _load_contents() -> list[dict[str, Any]]:
            try:
                return await _fetch_paginated_contents(acc_id, limit)
            except Exception as exc:
                warnings.append(f"Daftar konten {account.get('name') or acc_id}: {exc}")
                return []

        raw_acc_stat, raw_contents, inbox = await asyncio.gather(
            _load_account_stat(),
            _load_contents(),
            _fetch_inbox_counts(acc_id),
        )

        acc_norm = normalize_account_statistic(platform, raw_acc_stat)
        acc_meta = {
            "id": acc_id,
            "name": str(account.get("name") or "Account"),
            "username": str(account.get("username") or ""),
            "type": platform,
            "picture": str(account.get("picture") or ""),
            "isConnected": bool(account.get("isConnected", True)),
            "tags": account.get("tags") or [],
            "owner": account.get("owner"),
        }

        sem = asyncio.Semaphore(6)

        async def _load_one_content_stat(doc: dict[str, Any]) -> dict[str, Any]:
            cid = str(doc.get("id") or doc.get("_id") or "")
            raw_cs: dict[str, Any] = {}
            if cid:
                async with sem:
                    try:
                        res = await repliz_get(f"/public/content/{cid}/statistic", params={"accountId": acc_id})
                        if isinstance(res, dict):
                            raw_cs = res
                    except Exception as exc:
                        logger.debug("content stat error %s/%s: %s", acc_id, cid, exc)
            return normalize_content_item(platform, acc_meta, doc, raw_cs)

        contents = await asyncio.gather(*[_load_one_content_stat(d) for d in raw_contents])
        contents = sort_contents(list(contents), sort_by="views", sort_order="desc")

        # Aggregate content-level totals across fetched contents
        content_totals = _empty_summary()
        watch_secs: list[float] = []
        for c in contents:
            content_totals["views"] += c["views"]
            content_totals["reach"] += c["reach"]
            content_totals["likes"] += c["likes"]
            content_totals["comments"] += c["comments"]
            content_totals["shares"] += c["shares"]
            content_totals["saves"] += c["saves"]
            content_totals["clicks"] += c["clicks"]
            content_totals["new_follows"] += c["new_followers"]
            content_totals["engagement_total"] += c["engagement_total"]
            content_totals["reposts"] += c["reposts"]
            content_totals["quotes"] += c["quotes"]
            content_totals["dislikes"] += c["dislikes"]
            if c["avg_watch_time_sec"] > 0:
                watch_secs.append(c["avg_watch_time_sec"])
            content_totals["watch_time_min"] += round(c["watch_time_sec"] / 60.0, 1)

        content_totals["watch_time_min"] = round(content_totals["watch_time_min"], 1)
        if watch_secs:
            content_totals["avg_watch_sec"] = round(sum(watch_secs) / len(watch_secs), 2)
        c_denom = content_totals["views"] or content_totals["reach"]
        content_totals["engagement_rate"] = _build_engagement_rate(content_totals["engagement_total"], c_denom)

        # Merge period_summary with content_totals fallback for platform-omitted metrics
        # (e.g. TikTok saves come from content favourite, FB likes/comments/shares come from content stats)
        summary = dict(acc_norm["period_summary"])
        for field in (
            "views", "reach", "likes", "comments", "shares", "saves",
            "clicks", "reposts", "quotes", "dislikes",
        ):
            if summary[field] == 0 and content_totals[field] > 0:
                summary[field] = content_totals[field]

        if summary["avg_watch_sec"] == 0 and content_totals["avg_watch_sec"] > 0:
            summary["avg_watch_sec"] = content_totals["avg_watch_sec"]
        if summary["watch_time_min"] == 0 and content_totals["watch_time_min"] > 0:
            summary["watch_time_min"] = content_totals["watch_time_min"]

        computed_eng = summary["likes"] + summary["comments"] + summary["shares"] + summary["saves"]
        if summary["engagement_total"] == 0 or computed_eng > summary["engagement_total"]:
            summary["engagement_total"] = max(summary["engagement_total"], computed_eng)
        s_denom = summary["views"] or summary["reach"] or content_totals["views"]
        if s_denom > 0:
            summary["engagement_rate"] = _build_engagement_rate(summary["engagement_total"], s_denom)

        profile = dict(acc_norm["profile"])
        if profile["posts_count"] == 0 and len(contents) > 0:
            profile["posts_count"] = len(contents)

        payload = {
            "mode": "account",
            "account": acc_meta,
            "profile": profile,
            "summary": summary,
            "content_totals": content_totals,
            "inbox": inbox,
            "daily_metrics": acc_norm["daily_metrics"],
            "demographics": acc_norm["demographics"],
            "extra": acc_norm["extra"],
            "contents": contents,
            "account_comparison": [],
            "warnings": warnings,
            "fetched_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        }
        _ANALYTICS_CACHE[cache_key] = (time.time(), payload)
        return payload

    async def get_overview_analytics(
        self,
        accounts: list[dict[str, Any]],
        scope_key: str = "global",
        platform: str = "all",
        limit_per_account: int = 15,
        refresh: bool = False,
    ) -> dict[str, Any]:
        cache_key = ("overview", scope_key, platform, limit_per_account, len(accounts))
        if not refresh and cache_key in _ANALYTICS_CACHE:
            ts, cached = _ANALYTICS_CACHE[cache_key]
            if time.time() - ts < _CACHE_TTL_SEC:
                return dict(cached)

        connected = [a for a in accounts if a.get("isConnected", True)][:25]
        disconnected = [a for a in accounts if not a.get("isConnected", True)]

        sem = asyncio.Semaphore(4)

        async def _fetch_one(acc: dict[str, Any]) -> dict[str, Any]:
            async with sem:
                return await self.get_account_analytics(acc, limit=limit_per_account, refresh=refresh)

        per_account_results = await asyncio.gather(*[_fetch_one(a) for a in connected])

        profile = {
            "followers": 0,
            "following": 0,
            "posts_count": 0,
            "lifetime_views": 0,
            "lifetime_likes": 0,
            "fan_count": 0,
        }
        summary = _empty_summary()
        inbox = {
            "messages": {"total": 0, "unread": 0, "unreplied": 0, "recent": []},
            "comments": {"total": 0, "pending": 0, "resolved": 0, "ignored": 0},
            "schedules": {"total": 0, "pending": 0, "success": 0, "error": 0},
        }
        daily_by_date: dict[str, dict[str, Any]] = {}
        all_contents: list[dict[str, Any]] = []
        comparison_rows: list[dict[str, Any]] = []
        warnings: list[str] = []
        avg_watch_pool: list[float] = []

        # Aggregate demographic weighted averages when single platform or mixed
        hour_totals: dict[str, int] = defaultdict(int)
        country_totals: dict[str, float] = defaultdict(float)
        country_weight_sum = 0.0
        gender_totals: dict[str, float] = defaultdict(float)
        gender_weight_sum = 0.0

        for res in per_account_results:
            acc = res["account"]
            p = res["profile"]
            s = res["summary"]
            ib = res["inbox"]
            warnings.extend(res.get("warnings") or [])

            for k in profile:
                profile[k] += _int(p.get(k))
            for k in (
                "views", "video_views", "reach", "likes", "comments", "shares", "saves",
                "clicks", "profile_views", "new_follows", "unfollows", "engagement_total",
                "reposts", "quotes", "dislikes",
            ):
                summary[k] += _int(s.get(k))
            summary["watch_time_min"] = round(summary["watch_time_min"] + _num(s.get("watch_time_min")), 1)
            if _num(s.get("avg_watch_sec")) > 0:
                avg_watch_pool.append(_num(s.get("avg_watch_sec")))

            for k in ("total", "unread", "unreplied"):
                inbox["messages"][k] += _int(ib["messages"].get(k))
            inbox["messages"]["recent"].extend(ib["messages"].get("recent") or [])
            for k in ("total", "pending", "resolved", "ignored"):
                inbox["comments"][k] += _int(ib["comments"].get(k))
            for k in ("total", "pending", "success", "error"):
                inbox["schedules"][k] += _int(ib["schedules"].get(k))

            for dm in res.get("daily_metrics") or []:
                d = dm["date"]
                if d not in daily_by_date:
                    daily_by_date[d] = {
                        "date": d,
                        "views": 0,
                        "video_views": 0,
                        "reach": 0,
                        "likes": 0,
                        "comments": 0,
                        "shares": 0,
                        "new_follows": 0,
                        "unfollows": 0,
                        "profile_views": 0,
                        "watch_time_min": 0.0,
                    }
                for mk in ("views", "video_views", "reach", "likes", "comments", "shares", "new_follows", "unfollows", "profile_views"):
                    daily_by_date[d][mk] += _int(dm.get(mk))
                daily_by_date[d]["watch_time_min"] = round(
                    daily_by_date[d]["watch_time_min"] + _num(dm.get("watch_time_min")), 1
                )

            for act in res.get("demographics", {}).get("activity_hours") or []:
                hour_totals[act["hour"]] += _int(act["count"])
            w = max(1, p["followers"])
            if res.get("demographics", {}).get("countries"):
                country_weight_sum += w
                for c in res["demographics"]["countries"]:
                    country_totals[c["label"]] += c["pct"] * w
            if res.get("demographics", {}).get("genders"):
                gender_weight_sum += w
                for g in res["demographics"]["genders"]:
                    gender_totals[g["label"]] += g["pct"] * w

            all_contents.extend(res.get("contents") or [])
            comparison_rows.append({
                "account_id": acc["id"],
                "name": acc["name"],
                "username": acc["username"],
                "platform": acc["type"],
                "picture": acc["picture"],
                "isConnected": True,
                "followers": p["followers"],
                "posts_count": p["posts_count"],
                "views": s["views"],
                "reach": s["reach"],
                "likes": s["likes"],
                "comments": s["comments"],
                "shares": s["shares"],
                "saves": s["saves"],
                "messages": ib["messages"]["total"],
                "unread_messages": ib["messages"]["unread"],
                "engagement_total": s["engagement_total"],
                "engagement_rate": s["engagement_rate"],
            })

        for acc in disconnected:
            comparison_rows.append({
                "account_id": str(acc.get("_id") or acc.get("id") or ""),
                "name": str(acc.get("name") or "Account"),
                "username": str(acc.get("username") or ""),
                "platform": str(acc.get("type") or "").lower(),
                "picture": str(acc.get("picture") or ""),
                "isConnected": False,
                "followers": 0,
                "posts_count": 0,
                "views": 0,
                "reach": 0,
                "likes": 0,
                "comments": 0,
                "shares": 0,
                "saves": 0,
                "messages": 0,
                "unread_messages": 0,
                "engagement_total": 0,
                "engagement_rate": 0.0,
            })

        if avg_watch_pool:
            summary["avg_watch_sec"] = round(sum(avg_watch_pool) / len(avg_watch_pool), 2)
        s_denom = summary["views"] or summary["reach"]
        summary["engagement_rate"] = _build_engagement_rate(summary["engagement_total"], s_denom)

        inbox["messages"]["recent"].sort(key=lambda x: x.get("sent_at") or "", reverse=True)
        inbox["messages"]["recent"] = inbox["messages"]["recent"][:10]
        comparison_rows.sort(key=lambda x: (x["views"], x["followers"]), reverse=True)

        daily_metrics = sorted(daily_by_date.values(), key=lambda x: x["date"])
        all_contents = sort_contents(all_contents, sort_by="views", sort_order="desc")

        demographics = _empty_demographics()
        if hour_totals:
            demographics["activity_hours"] = [
                {"hour": h, "count": cnt} for h, cnt in sorted(hour_totals.items())
            ]
        if country_weight_sum > 0:
            demographics["countries"] = sorted(
                [{"label": k, "pct": round(v / country_weight_sum, 2)} for k, v in country_totals.items()],
                key=lambda x: x["pct"],
                reverse=True,
            )[:8]
        if gender_weight_sum > 0:
            demographics["genders"] = sorted(
                [{"label": k, "pct": round(v / gender_weight_sum, 2)} for k, v in gender_totals.items()],
                key=lambda x: x["pct"],
                reverse=True,
            )

        payload = {
            "mode": "overview",
            "account": None,
            "profile": profile,
            "summary": summary,
            "content_totals": summary,
            "inbox": inbox,
            "daily_metrics": daily_metrics,
            "demographics": demographics,
            "extra": {"top_links": [], "top_pins": [], "audience_functions": [], "audience_seniorities": []},
            "contents": all_contents,
            "account_comparison": comparison_rows,
            "warnings": warnings[:10],
            "fetched_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        }
        _ANALYTICS_CACHE[cache_key] = (time.time(), payload)
        return payload


def filter_contents(
    items: list[dict[str, Any]],
    search: str = "",
    content_type: str = "all",
) -> list[dict[str, Any]]:
    """Filter contents by search text and media type."""
    q = (search or "").strip().lower()
    ctype = (content_type or "all").strip().lower()
    out = []
    for item in items:
        if ctype != "all":
            item_t = (item.get("type") or "").lower()
            prod_t = (item.get("media_product_type") or "").lower()
            if ctype not in item_t and ctype not in prod_t:
                continue
        if q:
            hay = " ".join([
                str(item.get("caption") or ""),
                str(item.get("title") or ""),
                str(item.get("description") or ""),
                str(item.get("account_name") or ""),
                str(item.get("url") or ""),
                str(item.get("content_id") or ""),
            ]).lower()
            if q not in hay:
                continue
        out.append(item)
    return out


def build_excel_workbook(
    payload: dict[str, Any],
    sort_by: str = "views",
    sort_order: str = "desc",
    search: str = "",
    content_type: str = "all",
) -> bytes:
    """Build a styled multi-sheet Excel (.xlsx) workbook with clickable video URLs."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    wb = Workbook()

    # Palette & Styles (Clean dark header + emerald accent border)
    header_fill = PatternFill(start_color="18181B", end_color="18181B", fill_type="solid")
    subhdr_fill = PatternFill(start_color="27272A", end_color="27272A", fill_type="solid")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    title_font = Font(name="Calibri", size=14, bold=True, color="09090B")
    section_font = Font(name="Calibri", size=11, bold=True, color="065F46")
    body_font = Font(name="Calibri", size=10, color="18181B")
    link_font = Font(name="Calibri", size=10, color="0284C7", underline="single")
    thin_border = Border(
        left=Side(style="thin", color="E4E4E7"),
        right=Side(style="thin", color="E4E4E7"),
        top=Side(style="thin", color="E4E4E7"),
        bottom=Side(style="thin", color="E4E4E7"),
    )
    header_border = Border(
        bottom=Side(style="medium", color="10B981"),
        left=Side(style="thin", color="3F3F46"),
        right=Side(style="thin", color="3F3F46"),
        top=Side(style="thin", color="3F3F46"),
    )

    def _autofit(ws, max_width: int = 55) -> None:
        for col_cells in ws.columns:
            col_idx = col_cells[0].column
            longest = 10
            for cell in col_cells:
                val = str(cell.value or "")
                if len(val) > longest:
                    longest = len(val)
            ws.column_dimensions[get_column_letter(col_idx)].width = min(max_width, longest + 3)

    # ─── Sheet 1: Summary & KPI ────────────────────────────────────────────────
    ws_sum = wb.active
    ws_sum.title = "Summary & KPI"
    ws_sum.views.sheetView[0].showGridLines = True

    acc = payload.get("account")
    if isinstance(acc, dict) and acc:
        acc_uname = acc.get("username") or ""
        acc_plat = str(acc.get("platform") or acc.get("type") or "").upper()
        scope_label = f"{acc.get('name') or 'Account'} (@{acc_uname}) - {acc_plat}".strip()
    else:
        scope_label = f"All Connected Accounts ({len(payload.get('account_comparison') or [])} accounts)"

    ws_sum["A1"] = "AutoCliper - Social Account & Content Analytics Report"
    ws_sum["A1"].font = title_font
    ws_sum["A2"] = "Scope"
    ws_sum["B2"] = scope_label
    ws_sum["A3"] = "Exported At (UTC)"
    ws_sum["B3"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    ws_sum["A4"] = "Sorted By"
    ws_sum["B4"] = f"{sort_by} ({sort_order})"

    prof = payload.get("profile") or {}
    summ = payload.get("summary") or {}
    inbox = payload.get("inbox") or {}
    msgs = inbox.get("messages") or {}
    comms = inbox.get("comments") or {}
    scheds = inbox.get("schedules") or {}

    kpi_rows = [
        ("Followers / Subscribers", _int(prof.get("followers")), "#,##0"),
        ("Following", _int(prof.get("following")), "#,##0"),
        ("Total Posts / Videos", _int(prof.get("posts_count")), "#,##0"),
        ("Views / Impressions", _int(summ.get("views")), "#,##0"),
        ("Video Views", _int(summ.get("video_views")), "#,##0"),
        ("Reach (Unique Viewers)", _int(summ.get("reach")), "#,##0"),
        ("Likes / Reactions", _int(summ.get("likes")), "#,##0"),
        ("Comments / Replies", _int(summ.get("comments")), "#,##0"),
        ("Shares / Reposts", _int(summ.get("shares")), "#,##0"),
        ("Saves / Favourites / Bookmarks", _int(summ.get("saves")), "#,##0"),
        ("Clicks (Link / Profile / Bio)", _int(summ.get("clicks")), "#,##0"),
        ("Profile Views", _int(summ.get("profile_views")), "#,##0"),
        ("New Followers", _int(summ.get("new_follows")), "#,##0"),
        ("Unfollows", _int(summ.get("unfollows")), "#,##0"),
        ("Total Interactions", _int(summ.get("engagement_total")), "#,##0"),
        ("Engagement Rate (%)", _num(summ.get("engagement_rate")), "0.00"),
        ("Watch Time (Minutes)", _num(summ.get("watch_time_min")), "#,##0.0"),
        ("Average Watch Time (Seconds)", _num(summ.get("avg_watch_sec")), "0.00"),
        ("Messages / Chats Total", _int(msgs.get("total")), "#,##0"),
        ("Messages Unread", _int(msgs.get("unread")), "#,##0"),
        ("Messages Unreplied", _int(msgs.get("unreplied")), "#,##0"),
        ("Comments Inbox Total", _int(comms.get("total")), "#,##0"),
        ("Comments Pending", _int(comms.get("pending")), "#,##0"),
        ("Comments Resolved", _int(comms.get("resolved")), "#,##0"),
        ("Scheduled Posts Pending", _int(scheds.get("pending")), "#,##0"),
        ("Scheduled Posts Published", _int(scheds.get("success")), "#,##0"),
        ("Scheduled Posts Failed", _int(scheds.get("error")), "#,##0"),
    ]

    ws_sum["A6"] = "Metric"
    ws_sum["B6"] = "Value"
    for col in ("A6", "B6"):
        ws_sum[col].fill = header_fill
        ws_sum[col].font = header_font
        ws_sum[col].border = header_border

    for idx, (label, val, num_fmt) in enumerate(kpi_rows, start=7):
        c_lbl = ws_sum.cell(row=idx, column=1, value=label)
        c_val = ws_sum.cell(row=idx, column=2, value=val)
        c_lbl.font = body_font
        c_val.font = body_font
        c_val.number_format = num_fmt
        c_lbl.border = thin_border
        c_val.border = thin_border
        if idx % 2 == 0:
            c_lbl.fill = zebra_fill
            c_val.fill = zebra_fill

    comp_rows = payload.get("account_comparison") or []
    if comp_rows:
        comp_start = len(kpi_rows) + 9
        ws_sum.cell(row=comp_start, column=1, value="Per-Account Performance Breakdown").font = section_font
        comp_headers = [
            "Account Name", "Username", "Platform", "Status", "Followers",
            "Posts", "Views", "Reach", "Likes", "Comments", "Messages",
            "Shares", "Saves", "Total Eng.", "Eng. Rate (%)",
        ]
        hdr_row = comp_start + 1
        for c_idx, h in enumerate(comp_headers, start=1):
            cell = ws_sum.cell(row=hdr_row, column=c_idx, value=h)
            cell.fill = header_fill
            cell.font = header_font
            cell.border = header_border
        for r_offset, row_data in enumerate(comp_rows, start=hdr_row + 1):
            vals = [
                row_data.get("name"),
                row_data.get("username"),
                row_data.get("platform"),
                "Live" if row_data.get("isConnected") else "Offline",
                _int(row_data.get("followers")),
                _int(row_data.get("posts_count")),
                _int(row_data.get("views")),
                _int(row_data.get("reach")),
                _int(row_data.get("likes")),
                _int(row_data.get("comments")),
                _int(row_data.get("messages")),
                _int(row_data.get("shares")),
                _int(row_data.get("saves")),
                _int(row_data.get("engagement_total")),
                _num(row_data.get("engagement_rate")),
            ]
            for c_idx, v in enumerate(vals, start=1):
                cell = ws_sum.cell(row=r_offset, column=c_idx, value=v)
                cell.font = body_font
                cell.border = thin_border
                if 5 <= c_idx <= 14:
                    cell.number_format = "#,##0"
                elif c_idx == 15:
                    cell.number_format = "0.00"

    _autofit(ws_sum, max_width=45)

    # ─── Sheet 2: Content Performance (with Video URLs & Hyperlinks) ───────────
    ws_cnt = wb.create_sheet("Content Performance")
    ws_cnt.freeze_panes = "A2"

    raw_items = payload.get("contents") or []
    filtered_items = filter_contents(raw_items, search=search, content_type=content_type)
    sorted_items = sort_contents(filtered_items, sort_by=sort_by, sort_order=sort_order)

    cnt_headers = [
        "Rank",
        "Account",
        "Platform",
        "Content ID",
        "Type",
        "Published At",
        "Title",
        "Caption / Description",
        "Video / Post URL",
        "Media File URL",
        "Thumbnail URL",
        "Views",
        "Reach",
        "Likes",
        "Comments",
        "Shares",
        "Saves",
        "Clicks",
        "New Followers",
        "Total Interactions",
        "Engagement Rate (%)",
        "Avg Watch Time (s)",
        "Total Watch Time (s)",
        "Full Watch Rate (%)",
        "Skip Rate (%)",
    ]
    for c_idx, h in enumerate(cnt_headers, start=1):
        cell = ws_cnt.cell(row=1, column=c_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.border = header_border
        cell.alignment = Alignment(horizontal="center" if c_idx >= 12 else "left", vertical="center")

    for rank_idx, item in enumerate(sorted_items, start=1):
        r = rank_idx + 1
        post_url = item.get("url") or ""
        media_url = item.get("media_url") or ""
        thumb_url = item.get("thumbnail") or ""
        row_vals = [
            rank_idx,
            item.get("account_name") or item.get("account_id"),
            (item.get("platform") or "").upper(),
            item.get("content_id"),
            item.get("media_product_type") or item.get("type"),
            str(item.get("created_at") or "")[:19].replace("T", " "),
            item.get("title") or "",
            item.get("description") or item.get("caption") or "",
            post_url,
            media_url,
            thumb_url,
            _int(item.get("views")),
            _int(item.get("reach")),
            _int(item.get("likes")),
            _int(item.get("comments")),
            _int(item.get("shares")),
            _int(item.get("saves")),
            _int(item.get("clicks")),
            _int(item.get("new_followers")),
            _int(item.get("engagement_total")),
            _num(item.get("engagement_rate")),
            _num(item.get("avg_watch_time_sec")),
            _num(item.get("watch_time_sec")),
            _num(item.get("full_watch_rate")),
            _num(item.get("skip_rate")),
        ]
        for c_idx, val in enumerate(row_vals, start=1):
            cell = ws_cnt.cell(row=r, column=c_idx, value=val)
            cell.font = body_font
            cell.border = thin_border
            if rank_idx % 2 == 0:
                cell.fill = zebra_fill
            if c_idx in (9, 10, 11) and isinstance(val, str) and val.startswith(("http://", "https://")):
                cell.hyperlink = val
                cell.font = link_font
            elif 12 <= c_idx <= 20:
                cell.number_format = "#,##0"
            elif 21 <= c_idx <= 25:
                cell.number_format = "0.00"

    if sorted_items:
        ws_cnt.auto_filter.ref = f"A1:{get_column_letter(len(cnt_headers))}{len(sorted_items) + 1}"
    _autofit(ws_cnt, max_width=52)

    # ─── Sheet 3: Daily Trend ──────────────────────────────────────────────────
    ws_day = wb.create_sheet("Daily Trend")
    ws_day.freeze_panes = "A2"
    day_headers = [
        "Date", "Views", "Video Views", "Reach", "Likes", "Comments",
        "Shares", "New Follows", "Unfollows", "Profile Views", "Watch Time (min)",
    ]
    for c_idx, h in enumerate(day_headers, start=1):
        cell = ws_day.cell(row=1, column=c_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.border = header_border

    for idx, dm in enumerate(payload.get("daily_metrics") or [], start=2):
        vals = [
            dm.get("date"),
            _int(dm.get("views")),
            _int(dm.get("video_views")),
            _int(dm.get("reach")),
            _int(dm.get("likes")),
            _int(dm.get("comments")),
            _int(dm.get("shares")),
            _int(dm.get("new_follows")),
            _int(dm.get("unfollows")),
            _int(dm.get("profile_views")),
            _num(dm.get("watch_time_min")),
        ]
        for c_idx, val in enumerate(vals, start=1):
            cell = ws_day.cell(row=idx, column=c_idx, value=val)
            cell.font = body_font
            cell.border = thin_border
            if 2 <= c_idx <= 10:
                cell.number_format = "#,##0"
            elif c_idx == 11:
                cell.number_format = "0.0"

    _autofit(ws_day, max_width=32)

    # ─── Sheet 4: Audience & Inbox ─────────────────────────────────────────────
    ws_aud = wb.create_sheet("Audience & Inbox")
    demo = payload.get("demographics") or {}
    row_ptr = 1

    def _write_kv_section(title_txt: str, col_a: str, col_b: str, rows_data: list[tuple[Any, Any]], num_fmt: str) -> None:
        nonlocal row_ptr
        ws_aud.cell(row=row_ptr, column=1, value=title_txt).font = section_font
        row_ptr += 1
        c1 = ws_aud.cell(row=row_ptr, column=1, value=col_a)
        c2 = ws_aud.cell(row=row_ptr, column=2, value=col_b)
        c1.fill = subhdr_fill
        c2.fill = subhdr_fill
        c1.font = header_font
        c2.font = header_font
        row_ptr += 1
        for la, lb in rows_data:
            ca = ws_aud.cell(row=row_ptr, column=1, value=la)
            cb = ws_aud.cell(row=row_ptr, column=2, value=lb)
            ca.font = body_font
            cb.font = body_font
            cb.number_format = num_fmt
            ca.border = thin_border
            cb.border = thin_border
            row_ptr += 1
        row_ptr += 1

    if demo.get("genders"):
        _write_kv_section("Audience Genders", "Gender", "Share (%)", [(x["label"], x["pct"]) for x in demo["genders"]], "0.00")
    if demo.get("ages"):
        _write_kv_section("Audience Age Groups", "Age Group", "Share (%)", [(x["label"], x["pct"]) for x in demo["ages"]], "0.00")
    if demo.get("countries"):
        _write_kv_section("Top Countries", "Country", "Share (%)", [(x["label"], x["pct"]) for x in demo["countries"]], "0.00")
    if demo.get("cities"):
        _write_kv_section("Top Cities", "City", "Share (%)", [(x["label"], x["pct"]) for x in demo["cities"]], "0.00")
    if demo.get("activity_hours"):
        _write_kv_section("Peak Follower Activity Hours", "Hour (UTC)", "Active Followers", [(x["hour"], x["count"]) for x in demo["activity_hours"]], "#,##0")

    recent_msgs = (inbox.get("messages") or {}).get("recent") or []
    if recent_msgs:
        ws_aud.cell(row=row_ptr, column=1, value="Recent Messages / Chats").font = section_font
        row_ptr += 1
        for c_idx, h in enumerate(["Sender", "Unread", "Last Message", "Sent At"], start=1):
            c = ws_aud.cell(row=row_ptr, column=c_idx, value=h)
            c.fill = header_fill
            c.font = header_font
        row_ptr += 1
        for m in recent_msgs:
            for c_idx, v in enumerate([m.get("sender_name"), _int(m.get("unread_count")), m.get("text"), m.get("sent_at")], start=1):
                c = ws_aud.cell(row=row_ptr, column=c_idx, value=v)
                c.font = body_font
                c.border = thin_border
            row_ptr += 1

    _autofit(ws_aud, max_width=50)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue()


social_analytics_service = SocialAnalyticsService()
