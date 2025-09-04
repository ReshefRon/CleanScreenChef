# backend/services/recipes_ingest.py
# Flow: check-by-title -> fetch MealDB -> build labels (flat list) -> persist
# Records use `title` only (no `name`).
# Labels are a flat list from MealDB fields (lowercased): strArea, strCategory, strTags.

import json, re
from pathlib import Path
from typing import List, Tuple, Any, Optional
from datetime import datetime, timezone
import requests

# --------------------- paths (robust to current working directory) ---------------------

HERE = Path(__file__).resolve().parent          # backend/services
BACKEND_ROOT = HERE.parent                      # backend/

def _data_dir() -> Path:
    """
    Resolve the static data directory for recipes_db.json, preferring:
    1) CWD/static/data
    2) backend/static/data
    """
    cwd_data = Path.cwd() / "static" / "data"
    be_data = BACKEND_ROOT / "static" / "data"
    if cwd_data.exists():
        return cwd_data
    return be_data  # created on save if missing

DB_PATH = _data_dir() / "recipes_db.json"

# --------------------- db io ---------------------

def load_db() -> List[dict]:
    if not DB_PATH.exists():
        return []
    with DB_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)

def save_db(rows: List[dict]) -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with DB_PATH.open("w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)

def next_internal_id(rows: List[dict]) -> int:
    return (max((int(r.get("id", 0)) for r in rows), default=0) + 1)

# --------------------- title utils ---------------------

_CLEAN_COMPARE = re.compile(r"[^a-z0-9]+")
def normalize_for_compare(title: str) -> str:
    s = (title or "").lower().strip()
    s = _CLEAN_COMPARE.sub(" ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s

def slug_for_paths_from_title(title: str) -> str:
    s = (title or "").lower().strip()
    s = re.sub(r"\s+", "_", s)
    s = re.sub(r"_+", "_", s).strip("_")
    return s or "recipe"

# --------------------- mealdb fetch ---------------------

def fetch_meal_by_id(meal_id: str) -> dict:
    url = f"https://www.themealdb.com/api/json/v1/1/lookup.php?i={meal_id}"
    r = requests.get(url, timeout=10)
    r.raise_for_status()
    data = r.json()
    meals = (data or {}).get("meals") or []
    return meals[0] if meals else {}

# --------------------- labels: flat list ---------------------

def extract_labels_from_meal(meal: dict) -> List[str]:
    """
    Build labels as a flat list of strings (lowercase only) from MealDB fields:
      - strArea
      - strCategory
      - strTags (comma-separated)
    """
    labels: List[str] = []

    area = (meal.get("strArea") or "").strip().lower()
    if area:
        labels.append(area)

    category = (meal.get("strCategory") or "").strip().lower()
    if category:
        labels.append(category)

    tags_raw = meal.get("strTags")
    if tags_raw:
        tags = [t.strip().lower() for t in str(tags_raw).split(",") if t.strip()]
        labels.extend(tags)

    # remove duplicates while preserving order
    seen = set()
    uniq = []
    for l in labels:
        if l not in seen:
            uniq.append(l)
            seen.add(l)
    return uniq

# --------------------- main flow ---------------------

def import_from_mealdb(
    external_id: str,
    supplied_title: str,
    audio_opts: Optional[dict] = None,     # kept for backward compatibility (unused here)
    username: Optional[str] = None,
    user_id: Optional[Any] = None,
) -> Tuple[int, dict]:
    """
    Import a recipe from TheMealDB by id.

    Flow (kept identical to the previous version):
      1) Check existence by TITLE (case-insensitive).
      2) Fetch MealDB by id.
      3) Build labels (flat list, lowercase only).
      4) Persist a new index row and return a JSON payload.

    Compatibility:
      - Still returns (status_code, payload).
      - Adds extra fields to the payload so callers can continue the multi-step flow
        without re-fetching MealDB:
          * slug:        filesystem-safe slug derived from title
          * thumb_src:   MealDB cover URL (strMealThumb)
          * image_url:   where the cover should be stored locally (under /static)
          * recipe:      where the final recipe JSON should be stored (under /static)

    Returns:
      (201, {...}) on creation
      (409, {...}) if a recipe with the same title already exists
      (404, {...}) if MealDB lookup failed
    """
    rows = load_db()

    # 1) duplicate-by-title (unchanged)
    target = normalize_for_compare(supplied_title)
    for row in rows:
        existing_title = row.get("title") or ""
        if existing_title and normalize_for_compare(existing_title) == target:
            return 409, {
                "status": "already_exists",
                "existing_id": row.get("id"),
                "existing_title": existing_title,
            }

    # 2) fetch MealDB (unchanged logic)
    meal = fetch_meal_by_id(str(external_id))
    if not meal:
        return 404, {"status": "not_found", "external_id": external_id}

    # Extract cover source from MealDB to avoid a second fetch later
    thumb_src = (meal.get("strMealThumb") or "").strip()

    # 3) labels (unchanged)
    labels = extract_labels_from_meal(meal)

    # 4) persist (same structure, but with real attribution from params)
    new_id = next_internal_id(rows)
    path_slug = slug_for_paths_from_title(supplied_title)
    created_at = datetime.now(timezone.utc).isoformat(timespec="milliseconds")

    image_url = f"/static/recipes/{path_slug}/cover.png"
    recipe_path = f"/static/data/recipes/{path_slug}.json"

    new_row = {
        "id": new_id,
        "title": supplied_title,                 # keep title as the canonical key
        "user_id": user_id if user_id is not None else None,
        "user_name": (username or "guest"),
        "createdAt": created_at,
        "labels": labels,                        # flat list
        "image_url": image_url,
        "recipe":    recipe_path,
    }

    rows.append(new_row)
    save_db(rows)

    # IMPORTANT: include slug + thumb_src + paths so the job can download the cover immediately
    return 201, {
        "status": "created",
        "id": new_id,
        "title": supplied_title,
        "labels": labels,
        "slug": path_slug,
        "thumb_src": thumb_src,
        "image_url": image_url,
        "recipe": recipe_path
    }