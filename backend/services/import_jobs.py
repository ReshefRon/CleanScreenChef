# backend/services/import_jobs.py
# Orchestrates the multi-step import as an in-memory job.
# Step 1: add to DB (via recipes_ingest)
# Step 2: download cover into /static/recipes/<slug>/cover.png
# Step 3: parse ingredients (service), write /static/data/recipes/<slug>.json with {"ingredients":[...]}
#         and ensure ingredient icons in /static/ingredients/<ingredient>.png

from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Dict, Any
import shutil
import requests

from .recipes_ingest import (
    import_from_mealdb,
    load_db,
    save_db,
    fetch_meal_by_id,
)

# Optional small delay to visualize the modal (set via env; default 0)
DEV_DELAY = int(os.getenv("IMPORT_DEBUG_DELAY_SEC", "0"))

# --- paths ---
# STATIC_DIR must point to <project-root>/static (NOT to backend/services/static)
HERE = Path(__file__).resolve()            # .../backend/services/import_jobs.py
ROOT_DIR = HERE.parents[1]                 # services -> backend -> <project-root>
STATIC_DIR = (ROOT_DIR / "static").resolve()

def _new_progress(title: str) -> Dict[str, Any]:
    return {
        "jobId": "",
        "overall": "running",
        "currentStepIndex": 0,
        "message": "Adding to library…",
        "title": title,
        "createdId": None,
        "steps": [
            {"key": "add_to_db",        "label": "Add to library",      "status": "pending"},
            {"key": "download_cover",   "label": "Download cover",       "status": "pending"},
            {"key": "parse_ingredients","label": "Parse ingredients",    "status": "pending"},
        ],
        "error": None,
    }

_JOBS: Dict[str, Dict[str, Any]] = {}
_LOCK = threading.Lock()

def get_progress(job_id: str) -> Dict[str, Any] | None:
    with _LOCK:
        return _JOBS.get(job_id)

def _set_progress(job_id: str, progress: Dict[str, Any]) -> None:
    with _LOCK:
        _JOBS[job_id] = progress

def _cleanup_index_row(row_id: int) -> None:
    """
    Best-effort rollback: remove the row from recipes_db.json if it exists.
    """
    rows = load_db()
    new_rows = [r for r in rows if int(r.get("id", -1)) != int(row_id)]
    if len(new_rows) != len(rows):
        save_db(new_rows)

def _safe_delete(path: Path) -> None:
    """
    Delete a file or directory recursively, ignore if missing.
    """
    try:
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        elif path.exists():
            path.unlink(missing_ok=True)
    except Exception:
        # ignore best-effort cleanup errors
        pass

def start_mealdb_import_job(job_id: str, external_id: str, title: str) -> None:
    """
    Launch the job in a background thread and update in-memory progress for polling.
    """
    progress = _new_progress(title)
    progress["jobId"] = job_id
    _set_progress(job_id, progress)

    def _run():
        import time
        created_row_id = None
        recipe_dir_for_cover: Path | None = None

        try:
            # --- Step 1: Add to DB ---
            progress["steps"][0]["status"] = "running"
            progress["message"] = "Adding to library…"
            _set_progress(job_id, progress)
            if DEV_DELAY: time.sleep(DEV_DELAY)

            status_code, payload = import_from_mealdb(external_id, title)

            if int(status_code) == 409:
                progress["steps"][0]["status"] = "failed"
                progress["overall"] = "failed"
                progress["message"] = "Already exists."
                progress["error"] = "A recipe with this title already exists."
                _set_progress(job_id, progress)
                return
            if int(status_code) == 404:
                progress["steps"][0]["status"] = "failed"
                progress["overall"] = "failed"
                progress["message"] = "Not found on TheMealDB."
                progress["error"] = "MealDB lookup failed."
                _set_progress(job_id, progress)
                return
            if int(status_code) != 201:
                progress["steps"][0]["status"] = "failed"
                progress["overall"] = "failed"
                progress["message"] = f"Unexpected status: {status_code}"
                progress["error"] = "Import service did not create a row."
                _set_progress(job_id, progress)
                return

            # Determine created row id
            created_row_id = payload.get("id")
            if created_row_id is None:
                # fallback: find row by title (largest id)
                rows_now = load_db()
                matches = [r for r in rows_now if str(r.get("title","")).strip() == str(title).strip()]
                if not matches:
                    raise RuntimeError("Created row not found (no id in payload).")
                created_row_id = max(int(r.get("id", -1)) for r in matches if r.get("id") is not None)
            created_row_id = int(created_row_id)

            progress["createdId"] = created_row_id
            progress["steps"][0]["status"] = "success"
            progress["currentStepIndex"] = 1
            _set_progress(job_id, progress)

            # Locate the created row for image_url / recipe path
            rows = load_db()
            the_row = next((r for r in rows if int(r.get("id", -1)) == created_row_id), None)
            if not the_row:
                raise RuntimeError("Created row not found in index after import.")

            image_url = the_row.get("image_url")  # "/static/recipes/<slug>/cover.png"
            if not isinstance(image_url, str) or not image_url.startswith("/static/"):
                raise RuntimeError(f"image_url missing/invalid in created row: {image_url!r}")

            rel_cover = image_url[len("/static/"):]  # "recipes/<slug>/cover.png"
            dst_file = (STATIC_DIR / rel_cover).resolve()
            recipe_dir_for_cover = dst_file.parent
            recipe_dir_for_cover.mkdir(parents=True, exist_ok=True)

            # --- Step 2: Download cover ---
            progress["steps"][1]["status"] = "running"
            progress["message"] = "Downloading cover…"
            _set_progress(job_id, progress)
            if DEV_DELAY: time.sleep(DEV_DELAY)

            meal = fetch_meal_by_id(str(external_id))
            thumb_src = (meal.get("strMealThumb") or "").strip() if meal else ""
            if not thumb_src:
                raise RuntimeError("TheMealDB did not provide a cover image (strMealThumb).")

            r = requests.get(thumb_src, timeout=20)
            r.raise_for_status()
            with dst_file.open("wb") as f:
                f.write(r.content)

            progress["steps"][1]["status"] = "success"
            progress["currentStepIndex"] = 2
            _set_progress(job_id, progress)

            # --- Step 3: Parse ingredients (service) ---
            progress["steps"][2]["status"] = "running"
            progress["message"] = "Parsing ingredients…"
            _set_progress(job_id, progress)
            if DEV_DELAY: time.sleep(DEV_DELAY)

            from .ingredients_service import (
                parse_ingredients_from_meal,
                write_ingredients_json,
                ensure_ingredient_icons,
            )

            meal_full = fetch_meal_by_id(str(external_id))
            if not meal_full:
                raise RuntimeError("MealDB lookup failed while parsing ingredients.")

            ingredients_list = parse_ingredients_from_meal(meal_full)

            recipe_path_rel = the_row.get("recipe")  # "/static/data/recipes/<slug>.json"
            recipe_json_file = write_ingredients_json(STATIC_DIR, recipe_path_rel, ingredients_list)

            meal_thumb = (meal_full.get("strMealThumb") or "").strip()
            ensure_ingredient_icons(STATIC_DIR, ingredients_list, meal_thumb)

            progress["steps"][2]["status"] = "success"
            progress["overall"] = "success"
            progress["message"] = "All done! 🥳"
            _set_progress(job_id, progress)
            return

        except Exception as e:
            progress["overall"] = "failed"
            progress["message"] = "Import failed. Cleaning up…"
            progress["error"] = str(e)

            # best-effort cleanup
            if created_row_id is not None:
                _cleanup_index_row(created_row_id)
            if recipe_dir_for_cover is not None:
                _safe_delete(recipe_dir_for_cover)

            # flag the failing step
            ci = int(progress.get("currentStepIndex", 0))
            if ci == 0:
                progress["steps"][0]["status"] = "failed"
            elif ci == 1:
                progress["steps"][1]["status"] = "failed"
            else:
                progress["steps"][2]["status"] = "failed"

            _set_progress(job_id, progress)
            return

    t = threading.Thread(target=_run, name=f"mealdb-import-{job_id}", daemon=True)
    t.start()

def create_job_id() -> str:
    import time, random
    return f"job_{int(time.time()*1000)}_{random.randint(1000, 9999)}"
