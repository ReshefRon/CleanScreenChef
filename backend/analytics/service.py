# backend/analytics/service.py
from __future__ import annotations
from pathlib import Path
from datetime import datetime, timezone
from typing import Any, Dict, Optional
import json, threading

HERE = Path(__file__).resolve()
BACKEND_DIR = HERE.parents[1]
AN_DIR = BACKEND_DIR / "analytics"
AN_DIR.mkdir(parents=True, exist_ok=True)

EVENTS = AN_DIR / "events.jsonl"     # לוג גולמי: שורה לכל אירוע
COUNTERS = AN_DIR / "counters.json"  # מונים מצטברים לתצוגות מהירות
_LOCK = threading.Lock()

def _read_counters() -> Dict[str, Any]:
    if COUNTERS.exists():
        return json.loads(COUNTERS.read_text(encoding="utf-8"))
    return {
        "total": {"app_logins": 0, "recipe_views": {}},
        "users": {},
        "labels": {},
        "audioPlaysByStep": {}
    }

def _write_counters(c: Dict[str, Any]) -> None:
    COUNTERS.write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding="utf-8")

def _inc(d: Dict[str, Any], key: str, by: int = 1) -> None:
    d[key] = int(d.get(key, 0)) + by

def _ensure_user_bucket(c: Dict[str, Any], uid: str) -> None:
    if uid not in c["users"]:
        c["users"][uid] = {
            "app_logins": 0,
            "create_recipe": {"mealdb": 0},
            "recipe_views": {},
            "interactions": {"voice": 0, "manual": 0}
        }

def log_event(user_id: Optional[str], event: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """
    רושם אירוע ל-events.jsonl ומעדכן מונים ב-counters.json.
    מחזיר צילום עדכני של ה-counters.
    """
    uid = (user_id or "guest")
    e = (event or "").strip()
    p = params or {}
    if not e:
        raise ValueError("event is required")

    rec = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
        "user_id": uid,
        "event": e,
        "params": p,
    }

    with _LOCK:
        # 1) רישום ללוג גולמי (append-only)
        with EVENTS.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

        # 2) עדכון מונים
        c = _read_counters()
        _ensure_user_bucket(c, uid)

        if e == "login":
            _inc(c["total"], "app_logins")
            _inc(c["users"][uid], "app_logins")

        elif e == "create_recipe" and p.get("source") == "mealdb":
            c["users"][uid]["create_recipe"]["mealdb"] = c["users"][uid]["create_recipe"].get("mealdb", 0) + 1

        elif e == "open_recipe":
            rid = p.get("recipe_id")
            if rid:
                _inc(c["total"].setdefault("recipe_views", {}), rid)
                _inc(c["users"][uid]["recipe_views"], rid)
            for label in p.get("labels", []):
                _inc(c["labels"], label)

        elif e == "interaction":
            m = p.get("method")
            if m in ("voice", "manual"):
                _inc(c["users"][uid]["interactions"], m)

        elif e == "audio_play":
            rid = p.get("recipe_id")
            step = p.get("step_number")
            if rid is not None and step is not None:
                rid = str(rid); step = str(step)
                c["audioPlaysByStep"].setdefault(rid, {})
                _inc(c["audioPlaysByStep"][rid], step)

        _write_counters(c)
        return c

def get_summary() -> Dict[str, Any]:
    """מחזיר את counters.json כ־dict (לקריאה מהדשבורד/בדיקות)."""
    with _LOCK:
        return _read_counters()
