# backend/server.py
from pathlib import Path
import os
import json
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

# ---------- Paths ----------
BASE_DIR   = Path(__file__).resolve().parent
DATA_DIR   = BASE_DIR / "data"                 # internal data (full recipe files by id)
REC_DIR    = DATA_DIR / "recipes"
STATIC_DIR = BASE_DIR / "static"               # publicly served files under /static

# IMPORTANT: recipes_db.json now lives under backend/static/data/
INDEX_JSON = STATIC_DIR / "data" / "recipes_db.json"

# ---------- App ----------
app = FastAPI(title="CleanScreenChef API")

# CORS (dev-friendly defaults; for production set ALLOWED_ORIGINS env to your domains)
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if ALLOWED_ORIGINS == ["*"] else [o.strip() for o in ALLOWED_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve static files (images/audio/json) from /static/*
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# ---------- Helpers ----------
def _load_json(p: Path) -> Any:
    if not p.exists():
        raise HTTPException(status_code=404, detail=f"File not found: {p.name}")
    with p.open("r", encoding="utf-8") as f:
        return json.load(f)

# ---------- Routes ----------
@app.get("/")
def root():
    return {"ok": True, "service": "cleanscreenchef-backend"}

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/api/recipes")
def list_recipes():
    """
    Reads backend/static/data/recipes_db.json and returns the list used for the Recipes screen.
    Each record should include `image_url` (e.g., "/static/recipes/<slug_or_folder>/cover.png")
    and optionally `recipe_url` (e.g., "/static/data/recipes/<slug>.json").
    """
    return _load_json(INDEX_JSON)

@app.get("/api/recipes/{rid}")
def get_recipe(rid: int):
    """
    Returns the full recipe JSON from backend/data/recipes/<id>.json
    Format: { id, title, labels, image_url, ingredients[], directions[] }
    """
    path = REC_DIR / f"{rid}.json"
    return _load_json(path)

# ---------- Dev server entry ----------
if __name__ == "__main__":
    # Run directly:  python backend/server.py
    import uvicorn
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("server:app", host=host, port=port, reload=True)
