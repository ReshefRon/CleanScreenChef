# backend/server.py
"""
FastAPI server for CleanScreenChef backend (single-file version).

Features:
- Serves static files at `/static`.
- GET  /api/health                     -> simple ping
- GET  /api/recipes                    -> list index from backend/static/data/recipes_db.json
- GET  /api/recipes/{rid:int}          -> full recipe JSON (by id) + analytics: open_recipe
- GET  /api/recipes/{slug}/steps/{step}.mp3 -> audio file + analytics: audio_play
- POST /api/recipes/import-from-mealdb -> {id, title/name, ...} -> delegates to services.recipes_ingest.import_from_mealdb
                                        and forwards its status code (201/409/404/...). On 201 logs analytics: create_recipe.
"""

from __future__ import annotations

import os
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Body, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles

# ---------- Optional routers/services imports ----------
# Admin dashboard (already protected via Basic Auth in analytics/api.py)
try:
    from backend.analytics.api import router as analytics_router
except ModuleNotFoundError:
    from analytics.api import router as analytics_router

# Analytics service (server-side only hooks)
try:
    from backend.analytics.service import log_event
except ModuleNotFoundError:
    from analytics.service import log_event

# Recipe ingestion services
try:
    from backend.services.recipes_ingest import import_from_mealdb
except ModuleNotFoundError:
    from services.recipes_ingest import import_from_mealdb

try:
    from backend.services.import_jobs import (
        start_mealdb_import_job,
        create_job_id,
        get_progress,
    )
except ModuleNotFoundError:
    from services.import_jobs import (
        start_mealdb_import_job,
        create_job_id,
        get_progress,
    )

# ---------- Paths ----------
HERE = Path(__file__).resolve()
BACKEND_DIR = HERE.parent
ROOT_DIR = BACKEND_DIR.parent if BACKEND_DIR.name == "backend" else HERE.parent

STATIC_DIR = BACKEND_DIR / "static"                       # e.g., images, exported JSONs
DATA_DIR   = BACKEND_DIR / "data"                         # optional internal data folder
INDEX_PATH = STATIC_DIR / "data" / "recipes_db.json"      # main index used by the app
AUDIO_DIR  = STATIC_DIR / "recipes"                       # audio base dir: /static/recipes/{slug}/step-{n}.mp3

# Make sure required directories exist (do not create missing files)
STATIC_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)

# ---------- App ----------
app = FastAPI(title="CleanScreenChef API", version="1.0.0")

# CORS: allow LAN devices (mobile phone on same Wi-Fi)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],         # tighten if needed
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve static files, e.g. /static/data/recipes/*.json or /static/recipes/*/cover.png
app.mount("/static", StaticFiles(directory=str(STATIC_DIR), html=False), name="static")

# ---------- Auth router (signup/login) ----------
try:
    # when running as: uvicorn backend.server:app
    from backend.auth.router import router as auth_router
except ModuleNotFoundError:
    # when running as: python backend/server.py
    from auth.router import router as auth_router
app.include_router(auth_router)  # router has prefix="/auth"

# ---------- Analytics router (admin-only) ----------
try:
    from backend.analytics.api import router as analytics_router
except ModuleNotFoundError:
    from analytics.api import router as analytics_router
app.include_router(analytics_router, prefix="/api/analytics")

# ---------- Utilities ----------
def _load_index() -> List[Dict[str, Any]]:
    """Load the recipes index (returns empty list if not present)."""
    if not INDEX_PATH.exists():
        return []
    try:
        with INDEX_PATH.open("r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read index: {e}")

def _save_index(rows: List[Dict[str, Any]]) -> None:
    """Save the recipes index (pretty-printed)."""
    INDEX_PATH.parent.mkdir(parents=True, exist_ok=True)
    with INDEX_PATH.open("w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)

def _find_row_by_id(rows: List[Dict[str, Any]], rid: int) -> Optional[Dict[str, Any]]:
    """Find a row in the index by its numeric id."""
    for r in rows:
        if int(r.get("id", -1)) == rid:
            return r
    return None

def _resolve_recipe_path_from_row(row: Dict[str, Any]) -> Optional[Path]:
    """
    Resolve the JSON file path for a recipe row:
      1) If 'recipe' starts with '/static/', map it under STATIC_DIR.
      2) Otherwise, fallback to backend/data/recipes/{id}.json if exists.
    """
    recipe_ref = row.get("recipe")
    if isinstance(recipe_ref, str) and recipe_ref.startswith("/static/"):
        rel = recipe_ref[len("/static/"):]  # strip leading "/static/"
        return STATIC_DIR / rel
    rid = int(row.get("id", -1))
    p = DATA_DIR / "recipes" / f"{rid}.json"
    return p if p.exists() else None

def _current_user_id(req: Request) -> str:
    """
    Extract a server-side user identifier.
    Replace this with your real session/JWT/cookie logic.
    """
    return (
        req.headers.get("X-User-Id")
        or req.cookies.get("uid")
        or "guest"
    )

# ---------- Service import (robust for both run modes) ----------
# Keeps compatibility for:
#  * uvicorn backend.server:app
#  * python backend/server.py
svc_import = None
try:
    from backend.services.recipes_ingest import import_from_mealdb as _svc_import
    svc_import = _svc_import
except Exception:
    try:
        from services.recipes_ingest import import_from_mealdb as _svc_import2
        svc_import = _svc_import2
    except Exception:
        svc_import = None  # checked at route time

# ---------- Routes ----------
@app.get("/api/health")
def health() -> Dict[str, str]:
    """Simple health endpoint."""
    return {"status": "ok"}

@app.get("/api/recipes")
def list_recipes() -> List[Dict[str, Any]]:
    """Return the index as-is (consumed by the front-end gallery)."""
    return _load_index()

@app.get("/api/recipes/{rid}")
def get_recipe(rid: int, request: Request) -> Dict[str, Any]:
    """
    Return a full recipe JSON by id, resolving the file from the index row.
    Also logs analytics 'open_recipe' with labels (if present).
    """
    rows = _load_index()
    row = _find_row_by_id(rows, rid)
    if not row:
        raise HTTPException(status_code=404, detail=f"Recipe id={rid} not found in index")

    p = _resolve_recipe_path_from_row(row)
    if not p or not p.exists():
        raise HTTPException(status_code=404, detail=f"No recipe JSON file for id={rid}")

    try:
        with p.open("r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read recipe file: {e}")

    # --- analytics: open_recipe (server-side only) ---
    try:
        uid = _current_user_id(request)
        labels = data.get("labels", [])
        log_event(uid, "open_recipe", {"recipe_id": str(rid), "labels": labels})
    except Exception:
        # never fail user response due to analytics
        pass

    return data

@app.get("/api/recipes/{slug}/steps/{step}.mp3")
def get_step_audio(slug: str, step: int, request: Request):
    """
    Serve an audio file for a specific recipe step AND log analytics 'audio_play'.
    Use this path instead of serving mp3 directly via StaticFiles so server can log plays.
    """
    mp3 = AUDIO_DIR / slug / f"step-{step}.mp3"
    if not mp3.exists():
        raise HTTPException(status_code=404, detail="Audio not found")

    # --- analytics: audio_play (server-side only) ---
    try:
        uid = _current_user_id(request)
        log_event(uid, "audio_play", {"recipe_id": slug, "step_number": step})
    except Exception:
        pass

    return FileResponse(mp3)

@app.post("/api/recipes/import-from-mealdb")
@app.post("/api/recipes/import-from-mealdb/")
def import_from_mealdb_route(payload: dict = Body(...), request: Request = None) -> JSONResponse:
    """
    Accepts either {id, title} or legacy {id, name}. Persists using `title` only.
    On status_code == 201 (created) logs analytics 'create_recipe' with source 'mealdb'.
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid body")

    external_id = str(payload.get("id", "")).strip()
    # Accept both {title} and legacy {name}
    supplied_title = str(payload.get("title") or payload.get("name") or "").strip()

    audio_opts = payload.get("audio") or {}
    # Optional creator identity (forwarded to services as well)
    username = (payload.get("username") or "guest").strip()
    user_id = payload.get("user_id")  # optional (can be None / str / int)

    if not external_id or not supplied_title:
        raise HTTPException(status_code=400, detail="id and title (or name) are required")

    try:
        status_code, data = import_from_mealdb(
            external_id,
            supplied_title,
            audio_opts,
            username,
            user_id,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"import_from_mealdb crashed: {e}")

    # --- analytics: create_recipe (only on successful creation) ---
    try:
        if int(status_code) == 201:
            uid = _current_user_id(request) if request is not None else str(user_id or "guest")
            log_event(uid, "create_recipe", {"source": "mealdb"})
    except Exception:
        pass

    return JSONResponse(status_code=int(status_code), content=(data or {}))

@app.post("/api/imports/mealdb/start")
def start_mealdb_import(payload: Dict[str, Any] = Body(...)) -> JSONResponse:
    """
    Start a multi-step import job (Step 1 only for now).
    Accepts {id, title/name, audio?, username?, user_id?}. Does NOT change DB schema.
    Returns {job_id, progress}.
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid body")

    external_id = str(payload.get("id", "")).strip()
    supplied_title = str(payload.get("title") or payload.get("name") or "").strip()
    audio_opts = payload.get("audio") or {}
    # carry creator identity (optional)
    username = (payload.get("username") or "guest").strip()
    user_id = payload.get("user_id")  # may be None/int/str
    if not external_id or not supplied_title:
        raise HTTPException(status_code=400, detail="   id and title (or name) are required")

    job_id = create_job_id()
    # Create initial progress and launch the worker thread
    start_mealdb_import_job(
        job_id,
        external_id,
        supplied_title,
        audio_opts,
        username,
        user_id,
    )

    # Return initial snapshot for the client
    prog = get_progress(job_id)
    if not prog:
        raise HTTPException(status_code=500, detail="Failed to initialize job.")

    return JSONResponse(status_code=202, content={"job_id": job_id, "progress": prog})

@app.get("/api/imports/mealdb/{job_id}/status")
def mealdb_import_status(job_id: str) -> Dict[str, Any]:
    """
    Poll the current status of a job started via /api/imports/mealdb/start.
    """
    prog = get_progress(job_id)
    if not prog:
        raise HTTPException(status_code=404, detail="Job not found")
    return prog

# ---------- Dev server entry ----------
if __name__ == "__main__":
    # Run directly:  python backend/server.py
    import uvicorn
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "9000"))
    uvicorn.run(app, host=host, port=port, reload=True)
