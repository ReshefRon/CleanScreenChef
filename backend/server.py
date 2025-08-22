# backend/server.py
from pathlib import Path
import os, json
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

# ---------- Paths ----------
BASE_DIR   = Path(__file__).resolve().parent
DATA_DIR   = BASE_DIR / "data"
REC_DIR    = DATA_DIR / "recipes"
STATIC_DIR = BASE_DIR / "static"

INDEX_JSON = DATA_DIR / "recipes_db.json"

# ---------- App ----------
app = FastAPI(title="CleanScreenChef API")

# CORS (פיתוח: מאשר הכל; בפרודקשן עדכן לכתובת(ות) שלך)
ALLOWED_ORIGINS = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if ALLOWED_ORIGINS == ["*"] else [o.strip() for o in ALLOWED_ORIGINS],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# הגשת קבצים סטטיים (תמונות/אודיו)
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
    קורא את backend/data/recipes_index.json ומחזיר רשימת כרטיסים למסך הראשי.
    image_url צריך להיות נתיב יחסי כמו: /static/recipes/<id>/cover.png
    """
    return _load_json(INDEX_JSON)

@app.get("/api/recipes/{rid}")
def get_recipe(rid: int):
    """
    מחזיר את קובץ המתכון המלא: backend/data/recipes/<id>.json
    בפורמט: { id, title, labels, image_url, ingredients[], directions[] }
    """
    path = REC_DIR / f"{rid}.json"
    return _load_json(path)

# ---------- Dev server entry ----------
if __name__ == "__main__":
    # הרצה ישירה:  python backend/server.py
    import uvicorn
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("server:app", host=host, port=port, reload=True)
