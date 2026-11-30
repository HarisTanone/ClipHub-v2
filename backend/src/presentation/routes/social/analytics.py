"""Social analytics routes — account overview, per-account deep analytics, and Excel export."""
import datetime as dt
import io
import logging
import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from src.infrastructure.db_connection import get_dict_connection
from src.infrastructure.social_analytics_service import (
    build_excel_workbook,
    social_analytics_service,
    sort_contents,
)
from src.presentation.auth_deps import CurrentUser
from src.presentation.routes.auth import get_current_user
from src.presentation.routes.social.accounts import _user_owns_account, list_accounts
from src.presentation.routes.social.helpers import repliz_get

logger = logging.getLogger(__name__)

analytics_router = APIRouter(prefix="/analytics", tags=["social-analytics"])


def _safe_slug(val: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9_-]+", "_", (val or "all").strip()).strip("_")
    return clean[:48] or "analytics"


async def _resolve_account_dict(account_id: str) -> dict:
    """Fetch single account object from Repliz API with local DB fallback."""
    try:
        acc = await repliz_get(f"/public/account/{account_id}")
        if isinstance(acc, dict) and (acc.get("_id") or acc.get("id")):
            return acc
    except Exception as exc:
        logger.debug("Fallback to local DB metadata for account %s: %s", account_id, exc)

    try:
        conn = get_dict_connection()
        cur = conn.cursor()
        cur.execute(
            "SELECT account_id, platform, name, user_id FROM social_accounts WHERE account_id = ?",
            (account_id,),
        )
        row = cur.fetchone()
        conn.close()
        if row:
            return {
                "_id": row["account_id"],
                "id": row["account_id"],
                "name": row["name"] or "Social Account",
                "username": "",
                "type": row["platform"] or "unknown",
                "isConnected": True,
            }
    except Exception:
        pass

    return {
        "_id": account_id,
        "id": account_id,
        "name": account_id,
        "username": "",
        "type": "unknown",
        "isConnected": True,
    }


async def _get_accessible_accounts(
    user: CurrentUser,
    platform: Optional[str] = None,
    user_id: Optional[int] = None,
) -> list[dict]:
    types_param = platform if platform and platform.lower() != "all" else None
    res = await list_accounts(
        page=1,
        limit=200,
        types=types_param,
        search=None,
        user_id=user_id,
        user=user,
    )
    return list(res.get("docs") or [])


@analytics_router.get("/overview")
async def get_analytics_overview(
    platform: Optional[str] = Query(None, description="Filter platform or 'all'"),
    user_id: Optional[int] = Query(None, description="Filter owner user_id (superadmin only)"),
    limit_per_account: int = Query(15, ge=1, le=50),
    sort_by: str = Query("views"),
    sort_order: str = Query("desc"),
    refresh: bool = Query(False),
    user: CurrentUser = Depends(get_current_user),
):
    """Aggregated analytics across all accessible connected accounts."""
    accounts = await _get_accessible_accounts(user, platform=platform, user_id=user_id)
    scope_key = f"all:{user_id or 'all'}" if user.is_superadmin else f"user:{user.id}"
    payload = await social_analytics_service.get_overview_analytics(
        accounts=accounts,
        scope_key=scope_key,
        platform=(platform or "all").lower(),
        limit_per_account=limit_per_account,
        refresh=refresh,
    )
    payload["contents"] = sort_contents(payload.get("contents") or [], sort_by=sort_by, sort_order=sort_order)
    return payload


@analytics_router.get("/account/{account_id}")
async def get_single_account_analytics(
    account_id: str,
    limit: int = Query(40, ge=1, le=100),
    sort_by: str = Query("views"),
    sort_order: str = Query("desc"),
    refresh: bool = Query(False),
    user: CurrentUser = Depends(get_current_user),
):
    """Deep analytics for a specific social media account."""
    if not await _user_owns_account(user, account_id):
        raise HTTPException(status_code=403, detail="Access denied")

    account = await _resolve_account_dict(account_id)
    payload = await social_analytics_service.get_account_analytics(
        account=account,
        limit=limit,
        refresh=refresh,
    )
    payload["contents"] = sort_contents(payload.get("contents") or [], sort_by=sort_by, sort_order=sort_order)
    return payload


@analytics_router.get("/export")
async def export_analytics_excel(
    account_id: str = Query("all"),
    platform: Optional[str] = Query(None),
    user_id: Optional[int] = Query(None),
    limit: int = Query(50, ge=1, le=100),
    sort_by: str = Query("views"),
    sort_order: str = Query("desc"),
    search: str = Query(""),
    content_type: str = Query("all"),
    refresh: bool = Query(False),
    user: CurrentUser = Depends(get_current_user),
):
    """Export normalized analytics, top contents, and video URLs to an .xlsx workbook."""
    if account_id != "all":
        if not await _user_owns_account(user, account_id):
            raise HTTPException(status_code=403, detail="Access denied")
        account = await _resolve_account_dict(account_id)
        payload = await social_analytics_service.get_account_analytics(
            account=account,
            limit=limit,
            refresh=refresh,
        )
        slug_name = _safe_slug(account.get("name") or account_id)
    else:
        accounts = await _get_accessible_accounts(user, platform=platform, user_id=user_id)
        scope_key = f"all:{user_id or 'all'}" if user.is_superadmin else f"user:{user.id}"
        payload = await social_analytics_service.get_overview_analytics(
            accounts=accounts,
            scope_key=scope_key,
            platform=(platform or "all").lower(),
            limit_per_account=min(limit, 25),
            refresh=refresh,
        )
        slug_name = f"all_{_safe_slug(platform or 'accounts')}"

    xlsx_bytes = build_excel_workbook(
        payload=payload,
        sort_by=sort_by,
        sort_order=sort_order,
        search=search,
        content_type=content_type,
    )
    date_tag = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d")
    filename = f"autocliper_analytics_{slug_name}_{date_tag}.xlsx"

    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
