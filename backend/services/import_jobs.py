# backend/services/import_jobs.py
from __future__ import annotations

import os
import json
import threading
from pathlib import Path
from typing import Dict, Any
import shutil
import requests
import logging
import traceback

from .recipes_ingest import (
    import_from_mealdb,
    load_db,
    save_db,
    fetch_meal_by_id,
)

# ------------------------------------------------------------------------------
# Logging (prints by default, also from background threads)
# ------------------------------------------------------------------------------
LOGGER = logging.getLogger("import_jobs")
if not LOGGER.handlers:
    # Ensure logs show up when running under uvicorn/threads
    logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler("import_jobs.log", encoding="utf-8")
    ]
)

def _dbg(msg: str) -> None:
    LOGGER.info(f"[IMPORT-JOB] {msg}")


# ------------------------------------------------------------------------------
# Paths (resolve based on this file; avoid cwd surprises)
# ------------------------------------------------------------------------------
HERE = Path(__file__).resolve()           # .../backend/services/import_jobs.py
BACKEND_DIR = HERE.parents[1]             # .../backend
STATIC_DIR = (BACKEND_DIR / "static").resolve()  # .../backend/static
CONFIG_DIR = (BACKEND_DIR / "config").resolve()
VOICES_CFG = CONFIG_DIR / "edge_tts_voices.json"

def _resolve_voice_label(voice_id: str) -> str:
    """
    Returns a friendly label (e.g., 'Jenny (Female, en-US)') for the chosen voice id.
    Falls back to the raw id if not found.
    """
    try:
        cfg = json.loads(VOICES_CFG.read_text(encoding="utf-8"))
        for v in cfg.get("voices", []):
            if v.get("id") == voice_id:
                return v.get("label") or voice_id
    except Exception:
        pass
    return voice_id

# Helper: inject generated audio URLs back into the recipe JSON (by step id)
def _inject_audio_urls(static_dir: Path, slug: str, urls: list[str]) -> None:
    """
    Locate /static/data/recipes/{slug}.json and attach 'audio' field to steps
    matching their step_{id}.mp3 files.
    """
    jp = static_dir / "data" / "recipes" / f"{slug}.json"
    if not jp.exists():
        return
    try:
        data = json.loads(jp.read_text(encoding="utf-8"))
    except Exception:
        return

    # Build map { step_id -> url }
    id_to_url = {}
    for u in urls or []:
        name = (u.rsplit("/", 1)[-1]).lower()  # "step_3.mp3"
        if name.startswith("step_") and name.endswith(".mp3"):
            try:
                sid = int(name[5:-4])
                id_to_url[sid] = u
            except Exception:
                pass

    def attach(list_obj):
        if not isinstance(list_obj, list):
            return list_obj
        for item in list_obj:
            if isinstance(item, dict):
                sid = item.get("id") or item.get("step_id") or item.get("index")
                if sid is not None and int(sid) in id_to_url:
                    item["audio"] = id_to_url[int(sid)]
        return list_obj

    # Prefer directions/steps/instructions, fallback to ingredients
    for key in ("directions", "steps", "instructions", "ingredients"):
        if data.get(key):
            data[key] = attach(data[key])
            break

    jp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

# Artificial delay (sec) to visualize modal; set via env IMPORT_DEBUG_DELAY_SEC
DEV_DELAY = int(os.getenv("IMPORT_DEBUG_DELAY_SEC", "0"))

_dbg("module loaded (import_jobs)")
_dbg(f"BACKEND_DIR={BACKEND_DIR}")
_dbg(f"STATIC_DIR={STATIC_DIR}")


# ------------------------------------------------------------------------------
# Progress model helpers
# ------------------------------------------------------------------------------
def _new_progress(title: str) -> Dict[str, Any]:
    """
    Structure returned to the client and polled by the UI.
    steps[].status ∈ { pending | running | success | failed }
    overall ∈ { running | success | failed }
    """
    return {
        "jobId": "",
        "overall": "running",
        "currentStepIndex": 0,
        "message": "Starting import…",
        "title": title,
        "createdId": None,
        "user_options": {},  # will include {"audio": {...}} if provided
        "steps": [
            {"key": "add_to_db",         "label": "Add to library",                      "status": "pending"},
            {"key": "download_cover",    "label": "Download cover image",                "status": "pending"},
            {"key": "parse_ingredients", "label": "Parse ingredients list from API",     "status": "pending"},
            {"key": "parse_directions",  "label": "Parse instructions from API",         "status": "pending"},
            {"key": "generate_tts",      "label": "Generate steps audio (TTS)",          "status": "pending"},
            {"key": "generate_images",   "label": "Generate steps images",                "status": "pending", "done": 0, "total": 0},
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


# ------------------------------------------------------------------------------
# Cleanup helpers
# ------------------------------------------------------------------------------
def _cleanup_index_row(row_id: int) -> None:
    """Best-effort remove a row from recipes_db.json by id (used on failures)."""
    rows = load_db()
    new_rows = [r for r in rows if int(r.get("id", -1)) != int(row_id)]
    if len(new_rows) != len(rows):
        save_db(new_rows)
        _dbg(f"Cleanup: removed row id={row_id} from recipes_db.json")


def _safe_delete(path: Path) -> None:
    """Best-effort delete file/dir, without raising to the caller."""
    try:
        if path.is_dir():
            shutil.rmtree(path, ignore_errors=True)
        elif path.exists():
            path.unlink(missing_ok=True)
    except Exception as ce:
        _dbg(f"_safe_delete: failed to delete {path}: {ce!r}")


# ------------------------------------------------------------------------------
# Job runner (5  steps)
# ------------------------------------------------------------------------------
def start_mealdb_import_job(
    job_id: str,
    external_id: str,
    title: str,
    audio_opts: dict | None = None,
    username: str | None = None,
    user_id: int | str | None = None,
) -> None:
    """
    Spawn a background thread that:
      1) Adds the recipe row to DB (via import_from_mealdb)
      2) Downloads cover image from TheMealDB into /static/recipes/<slug>/cover.png
      3) Parses ingredients -> writes /static/data/recipes/<slug>.json + ensures ingredient icons
      4) Parses directions (instructions) -> updates the same recipe JSON with "directions"
      5) (next step) Generate steps audio using Edge TTS
    """
    _dbg(f"start_mealdb_import_job: job_id={job_id} external_id={external_id!r} title={title!r}")

    progress = _new_progress(title)
    progress["jobId"] = job_id
    # persist user audio options for later step (voiceId, enabled, volume, ...)
    progress["user_options"] = {"audio": (audio_opts or {})}

    # Prepare step 5 label with the chosen voice friendly name
    try:
        voice_id = progress["user_options"].get("audio", {}).get("voiceId") or "female_1"
        voice_label = _resolve_voice_label(voice_id)
        # step index 4 == the 5th step we added in _new_progress
        progress["steps"][4]["label"] = f"Generate steps audio (voice: {voice_label})"
    except Exception:
        # keep default label on any error
        pass
    _set_progress(job_id, progress)

    def _run():
        _dbg("thread started")
        import time

        created_row_id: int | None = None
        recipe_dir_for_cover: Path | None = None  # used for cleanup on failures

        try:
            # ------------------------------------------------------------------
            # Step 1: Add to DB
            # ------------------------------------------------------------------
            progress["currentStepIndex"] = 0
            progress["steps"][0]["status"] = "running"
            progress["message"] = "Adding recipe to your cookbook…"
            _set_progress(job_id, progress)
            _dbg("STEP1: Adding to library…")
            if DEV_DELAY:
                time.sleep(DEV_DELAY)

            _dbg(f"STATIC_DIR = {STATIC_DIR}")
            # Forward identity so the created row is attributed properly
            status_code, payload = import_from_mealdb(
                external_id,
                title,
                audio_opts=audio_opts,   # ignored by service if unused
                username=username or "guest",
                user_id=user_id,
            )
            _dbg(f"import_from_mealdb returned status={status_code}, payload keys={list(payload.keys())}")

            # Handle known statuses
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

            # Retrieve created row id
            created_row_id = payload.get("id")
            if created_row_id is None:
                # Fallback: find max id row with matching title
                rows_now = load_db()
                matches = [r for r in rows_now if str(r.get("title", "")).strip() == str(title).strip()]
                if not matches:
                    raise RuntimeError("Created row not found (no id in payload).")
                created_row_id = max(int(r.get("id", -1)) for r in matches if r.get("id") is not None)

            created_row_id = int(created_row_id)
            progress["createdId"] = created_row_id
            progress["steps"][0]["status"] = "success"
            _set_progress(job_id, progress)

            # Read the row from DB to get slug-based paths
            rows = load_db()
            the_row = next((r for r in rows if int(r.get("id", -1)) == created_row_id), None)
            if not the_row:
                raise RuntimeError("Created row not found in index after import.")

            # ------------------------------------------------------------------
            # Step 2: Download cover image
            # ------------------------------------------------------------------
            progress["currentStepIndex"] = 1
            progress["steps"][1]["status"] = "running"
            progress["message"] = "Fetching a tasty cover photo…"
            _set_progress(job_id, progress)
            _dbg("STEP2: Downloading cover image…")
            if DEV_DELAY:
                time.sleep(DEV_DELAY)

            image_url = the_row.get("image_url")  # "/static/recipes/<slug>/cover.png"
            if not isinstance(image_url, str) or not image_url.startswith("/static/"):
                raise RuntimeError(f"image_url missing/invalid in created row: {image_url!r}")

            rel = image_url[len("/static/"):]  # e.g. "recipes/slug/cover.png"
            dst_file = (STATIC_DIR / rel).resolve()
            recipe_dir_for_cover = dst_file.parent
            recipe_dir_for_cover.mkdir(parents=True, exist_ok=True)

            # Fetch meal payload and download thumb
            meal = fetch_meal_by_id(str(external_id))
            thumb_src = (meal.get("strMealThumb") or "").strip() if meal else ""
            _dbg(f"cover thumb_src = {thumb_src}")
            if not thumb_src:
                raise RuntimeError("TheMealDB did not provide a cover image (strMealThumb).")

            r = requests.get(thumb_src, timeout=20)
            r.raise_for_status()
            with dst_file.open("wb") as f:
                f.write(r.content)
            _dbg(f"Wrote cover to {dst_file}")

            progress["steps"][1]["status"] = "success"
            _set_progress(job_id, progress)

            # ------------------------------------------------------------------
            # Step 3: Parse ingredients (service)
            # ------------------------------------------------------------------
            progress["currentStepIndex"] = 2
            progress["steps"][2]["status"] = "running"
            progress["message"] = "Collecting and polishing ingredient list…"
            _set_progress(job_id, progress)
            _dbg("STEP3: Parsing ingredients…")
            if DEV_DELAY:
                time.sleep(DEV_DELAY)

            from .ingredients_service import (
                parse_ingredients_from_meal,
                write_ingredients_json,
                ensure_ingredient_icons,
            )

            if not meal:
                # In case we didn't fetch above for some reason
                meal = fetch_meal_by_id(str(external_id))
            if not meal:
                raise RuntimeError("MealDB lookup failed while parsing ingredients.")

            ingredients_list = parse_ingredients_from_meal(meal)

            recipe_path_rel = the_row.get("recipe")  # "/static/data/recipes/<slug>.json"
            if not isinstance(recipe_path_rel, str) or not recipe_path_rel.startswith("/static/"):
                raise RuntimeError(f"recipe path missing/invalid in row: {recipe_path_rel!r}")

            write_ingredients_json(STATIC_DIR, recipe_path_rel, ingredients_list)

            meal_thumb = (meal.get("strMealThumb") or "").strip()
            ensure_ingredient_icons(STATIC_DIR, ingredients_list, meal_thumb)

            progress["steps"][2]["status"] = "success"
            _set_progress(job_id, progress)

            # ------------------------------------------------------------------
            # Step 4: Parse directions (instructions)
            # ------------------------------------------------------------------
            progress["currentStepIndex"] = 3
            progress["steps"][3]["status"] = "running"
            progress["message"] = "Breaking down instructions into step-by-step actions…"
            _set_progress(job_id, progress)
            _dbg("STEP4: Parsing instructions from API…")
            if DEV_DELAY:
                time.sleep(DEV_DELAY)

            from .directions_service import (
                build_directions_steps,
                write_directions_json,
            )

            _dbg("STEP4: starting directions parse")
            _dbg(f"STEP4: recipe_path_rel={recipe_path_rel!r}")
            try:
                slug = recipe_path_rel.rsplit("/", 1)[-1].removesuffix(".json")
            except Exception as se:
                _dbg(f"STEP4: failed to derive slug from {recipe_path_rel!r}: {se!r}")
                raise
            _dbg(f"STEP4: slug={slug}")

            meal_instructions = (meal.get("strInstructions") or "").strip()
            _dbg(f"STEP4: instructions_len={len(meal_instructions)}")
            if not meal_instructions:
                _dbg("STEP4: instructions are empty/missing!")
                raise RuntimeError("Missing strInstructions in MealDB payload.")

            _dbg(f"STEP4: ingredients_count={len(ingredients_list) if ingredients_list else 0}")
            if ingredients_list:
                _dbg(f"STEP4: first_ingredient={ingredients_list[0]!r}")

            directions_steps = build_directions_steps(meal_instructions, ingredients_list, slug)
            _dbg(f"STEP4: built {len(directions_steps)} steps")
            if directions_steps:
                preview = ", ".join(f"[{i+1}] {s.get('text','')[:40]}" for i, s in enumerate(directions_steps[:3]))
                _dbg(f"STEP4: steps preview: {preview}")

            _dbg(f"STEP4: writing directions to recipe JSON: {recipe_path_rel}")
            write_directions_json(STATIC_DIR, recipe_path_rel, directions_steps)
            _dbg("STEP4: directions written successfully")

            # Step 4 succeeded
            progress["steps"][3]["status"] = "success"
            _set_progress(job_id, progress)

            # -------------------------------------------------------------
            # Step 5: Generate audio (TTS) for each step using EdgeTTS
            # -------------------------------------------------------------
            progress["currentStepIndex"] = 4
            progress["steps"][4]["status"] = "running"
            progress["message"] = "Voicing your step-by-step instructions…"
            _set_progress(job_id, progress)
            _dbg("STEP5: Generating TTS audio…")
            if DEV_DELAY:
                time.sleep(DEV_DELAY)

            # Use chosen voiceId (default: female_1 if not provided)
            voice_id = (progress.get("user_options") or {}).get("audio", {}).get("voiceId") or "female_1"
            _dbg(f"STEP5: voice_id={voice_id}")

            # Derive slug if missing
            if not slug:
                try:
                    slug = recipe_path_rel.rsplit("/", 1)[-1].removesuffix(".json")
                except Exception as se:
                    _dbg(f"STEP5: failed to derive slug: {se!r}")
                    raise

            # Import EdgeTTSService (always generate audio; playback permissions handled in frontend)
            try:
                from .edge_tts_service import EdgeTTSService  # same package: backend/services/
            except Exception as imp_e:
                _dbg(f"STEP5: failed to import EdgeTTSService: {imp_e!r}")
                raise

            # Run TTS generation
            tts = EdgeTTSService()
            res = tts.generate_for_recipe(voice_id=voice_id, recipe_name=slug)
            urls = res.get("urls") or []
            _dbg(f"STEP5: generated {len(urls)} audio files")

            # Inject audio URLs back into recipe JSON
            _inject_audio_urls(STATIC_DIR, slug, urls)

            # Step 5 success (do NOT finish overall yet; proceed to step 6)
            progress["steps"][4]["status"] = "success"
            _set_progress(job_id, progress)
            
            # -------------------------------------------------------------
            # Step 6: Generate step images (rate-limited, with per-image updates)
            # -------------------------------------------------------------
            progress["currentStepIndex"] = 5
            progress["steps"][5]["status"] = "running"
            progress["steps"][5]["done"] = 0
            progress["steps"][5]["total"] = 0
            progress["message"] = "Generating step images… This step may take several minutes due to API processing time and rate limits. Please keep this window open."
            _set_progress(job_id, progress)
            _dbg("STEP6: Generating step images…")
            if DEV_DELAY:
                time.sleep(DEV_DELAY)

            # Import here to avoid any circular import concerns
            from .steps_image_service import generate_for_recipe as generate_step_images

            # Progress callback → updates banner with X/Y in real time
            def _on_progress(done: int, total: int) -> None:
                progress["steps"][5]["done"]  = int(done)
                progress["steps"][5]["total"] = int(total)
                progress["message"] = f"Generating step images… {done}/{total} completed."
                _set_progress(job_id, progress)

            # Always generate images; JSON already points to final paths
            img_res = generate_step_images(
                slug,
                skip_existing=True,       # do not regenerate existing PNGs
                max_per_minute=5,         # API limit
                # Fail the whole stage if any single image fails twice:
                max_attempts=2,
                fail_fast_on_error=True,
                progress_cb=_on_progress, # live progress updates
            )
            _dbg(f"STEP6: images done={img_res.get('done')} / total={img_res.get('total')}, failed={img_res.get('failed')}")

            # Log metrics summary (do not expose to client)
            try:
                m  = img_res.get("metrics") or {}
                ms = m.get("summary") or {}
                _dbg(
                    "STEP6 metrics: "
                    f"avg_api_ms={ms.get('avg_api_ms')} p95_api_ms={ms.get('p95_api_ms')} "
                    f"total_api_ms={ms.get('total_api_ms')} total_pacer_ms={ms.get('total_pacer_ms')} "
                    f"avg_attempts={ms.get('avg_attempts_per_image')} rate_limit_events={ms.get('rate_limit_events')}"
                )
            except Exception as le:
                _dbg(f"STEP6 metrics logging failed: {le!r}")

            # Step 6 success → overall success
            progress["steps"][5]["done"]  = int(img_res.get("done", 0))
            progress["steps"][5]["total"] = int(img_res.get("total", 0))
            progress["steps"][5]["status"] = "success"
            progress["overall"] = "success"
            progress["message"] = "All done! 🥳"
            _set_progress(job_id, progress)
            return
        
        except Exception as e:
        # classify error code
            try:
                from .steps_image_service import RateLimitError as _ImgRateLimitError
            except Exception:
                class _ImgRateLimitError(Exception):
                    pass
            err_code = "generic"
            if isinstance(e, (requests.exceptions.Timeout, requests.Timeout, TimeoutError)):
                err_code = "timeout"
            elif isinstance(e, _ImgRateLimitError):
                err_code = "rate_limit"

            # mark overall failure and structured error
            progress["overall"] = "failed"
            progress["message"] = "Import failed."
            progress["error"] = {
                "code": err_code,
                "message": "The import process failed.",
                "detail": str(e),
            }
            _dbg(f"ERROR ({err_code}): {e!r}")
            _dbg("TRACEBACK:\n" + traceback.format_exc())

            # cleanup best-effort (server-side, only on real failure here)
            if created_row_id is not None:
                _cleanup_index_row(created_row_id)

            if recipe_dir_for_cover is not None:
                _dbg(f"Cleanup: removing recipe dir {recipe_dir_for_cover}")
                _safe_delete(recipe_dir_for_cover)

            # also remove the recipe JSON file (always at static/data/recipes/{slug}.json)
            try:
                if 'slug' in locals() and slug:
                    json_file = STATIC_DIR / "data" / "recipes" / f"{slug}.json"
                    _dbg(f"Cleanup: deleting {json_file} (exists={json_file.exists()})")
                    _safe_delete(json_file)
                else:
                    _dbg("Cleanup: no slug available, skipping JSON delete")
            except Exception as ce:
                _dbg(f"Cleanup (json) failed: {ce!r}")

            # flag the failing step based on currentStepIndex
            try:
                failing_idx = int(progress.get("currentStepIndex", 0))
                if failing_idx < 0:
                    failing_idx = 0
                if failing_idx >= len(progress["steps"]):
                    failing_idx = len(progress["steps"]) - 1
                progress["steps"][failing_idx]["status"] = "failed"
            except Exception:
                if progress["steps"]:
                    progress["steps"][-1]["status"] = "failed"

            _set_progress(job_id, progress)
            return

    t = threading.Thread(target=_run, name=f"mealdb-import-{job_id}", daemon=True)
    t.start()


def create_job_id() -> str:
    import time, random
    return f"job_{int(time.time()*1000)}_{random.randint(1000, 9999)}"
