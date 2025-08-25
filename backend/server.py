# backend/server.py
"""
FastAPI server for CleanScreenChef backend.

Features:
- Serves static files at `/static`.
- GET  /api/health                     -> simple ping
- GET  /api/recipes                    -> list index from backend/static/data/recipes_db.json
- GET  /api/recipes/{rid:int}          -> full recipe JSON (by index id)
- POST /api/recipes/import-from-mealdb -> {id, name} -> calls services.recipes_ingest.import_from_mealdb
"""

from __future__ import annotations

import os
import json
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi import FastAPI, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

# ---------- Paths ----------
HERE = Path(__file__).resolve()
BACKEND_DIR = HERE.parent
ROOT_DIR = BACKEND_DIR.parent if BACKEND_DIR.name == "backend" else HERE.parent
STATIC_DIR = BACKEND_DIR / "static"
DATA_DIR = BACKEND_DIR / "data"
INDEX_PATH = STATIC_DIR / "data" / "recipes_db.json"  # your app reads this index

# Ensure required dirs exist (do not create missing files)
STATIC_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)

# ---------- App ----------
app = FastAPI(title="CleanScreenChef API", version="1.0.0")


# CORS: allow real device on LAN (e.g., http://192.168.1.149)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve static files (images, JSONs under /static/…)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR), html=False), name="static")

# ---------- Utilities ----------
def _load_index() -> List[Dict[str, Any]]:
    if not INDEX_PATH.exists():
        return []
    try:
        with INDEX_PATH.open("r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read index: {e}")

def _save_index(rows: List[Dict[str, Any]]) -> None:
    INDEX_PATH.parent.mkdir(parents=True, exist_ok=True)
    with INDEX_PATH.open("w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)

def _find_row_by_id(rows: List[Dict[str, Any]], rid: int) -> Optional[Dict[str, Any]]:
    for r in rows:
        if int(r.get("id", -1)) == rid:
            return r
    return None

def _resolve_recipe_path_from_row(row: Dict[str, Any]) -> Optional[Path]:
    """
    Supports two styles:
    1) Row has a 'recipe' field pointing into /static/... -> map to STATIC_DIR.
    2) Fallback: backend/data/recipes/{id}.json (if exists).
    """
    recipe_ref = row.get("recipe")
    if isinstance(recipe_ref, str) and recipe_ref.startswith("/static/"):
        rel = recipe_ref[len("/static/"):]
        return STATIC_DIR / rel
    rid = int(row.get("id", -1))
    p = DATA_DIR / "recipes" / f"{rid}.json"
    return p if p.exists() else None

# ---------- Service import ----------
# Works both for: `uvicorn backend.server:app` and `python backend/server.py`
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
    return {"status": "ok"}

@app.get("/api/recipes")
def list_recipes() -> List[Dict[str, Any]]:
    """Return the index as-is (used by front-end gallery)."""
    return _load_index()

@app.get("/api/recipes/{rid}")
def get_recipe(rid: int) -> Dict[str, Any]:
    rows = _load_index()
    row = _find_row_by_id(rows, rid)
    if not row:
        raise HTTPException(status_code=404, detail=f"Recipe id={rid} not found in index")
    p = _resolve_recipe_path_from_row(row)
    if not p or not p.exists():
        raise HTTPException(status_code=404, detail=f"No recipe JSON file for id={rid}")
    try:
        with p.open("r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read recipe file: {e}")

@app.post("/api/recipes/import-from-mealdb")
@app.post("/api/recipes/import-from-mealdb/")
def import_from_mealdb_route(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    """
    Body: { "id": "<mealdb_id>", "name": "<display name>" }
    Delegates to services.recipes_ingest.import_from_mealdb which should
    return a tuple: (status_code:int, data:dict)

    Expected status_code:
      201 -> created
      409 -> already exists
      404 -> meal not found
      400 -> bad request
    """
    if svc_import is None:
        raise HTTPException(
            status_code=500,
            detail="Service import failed: cannot import backend.services.recipes_ingest.import_from_mealdb",
        )

    external_id = str(payload.get("id", "")).strip()
    supplied_name = str(payload.get("name", "")).strip()
    if not external_id or not supplied_name:
        raise HTTPException(status_code=400, detail="id and name are required")

    try:
        status_code, data = svc_import(external_id, supplied_name)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"import_from_mealdb crashed: {e}")

    if status_code == 201:
        return {"status": "created", **(data or {})}
    if status_code == 409:
        raise HTTPException(status_code=409, detail={"status": "already_exists", **(data or {})})
    if status_code == 404:
        raise HTTPException(status_code=404, detail={"status": "not_found", **(data or {})})
    if status_code == 400:
        raise HTTPException(status_code=400, detail={"status": "bad_request", **(data or {})})

    raise HTTPException(
        status_code=500,
        detail={"status": "unexpected_status", "code": status_code, **(data or {})},
    )

# ---------- Dev server entry ----------
if __name__ == "__main__":
    # Run directly:  python backend/server.py
    import uvicorn
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "9000"))
    uvicorn.run(app, host=host, port=port, reload=True)
