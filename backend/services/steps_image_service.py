# backend/services/steps_image_service.py
from __future__ import annotations

import os, re, time, base64, random
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple


try:
    # Align with directions_service: optional import with graceful fallback
    from openai import OpenAI, RateLimitError
except Exception:
    OpenAI = None  # type: ignore
    class RateLimitError(Exception):  # local fallback type
        pass

from dotenv import load_dotenv


# -------- Paths --------
HERE = Path(__file__).resolve()
BACKEND_DIR = HERE.parents[1]                      # .../backend
STATIC_DIR = (BACKEND_DIR / "static").resolve()    # .../backend/static

# Load .env from backend/.env (same as directions_service)
load_dotenv(dotenv_path=BACKEND_DIR / ".env")

# -------- Prompt builder --------
_PROMPT_BASE = """Instructional cooking illustration (single step): {ACTION_TEXT}.
Style: clean monochrome line-art, consistent line weight, no shading.
View: three-quarter top-down, centered composition.
Background: isolated on transparent background (PNG alpha), no ground plane.
Canvas: square 1024×1024, crisp edges, minimal detail.
{AUGMENTATIONS}
NEGATIVE PROMPT: background, gradient, shadow, reflections, hands, people, table, extra utensils (except the clock if required), brand logos, numbers (except the explicit time/temperature/repetition labels), multiple scenes, photorealism.
"""

def _extract_numeric_hints(text: str) -> Dict[str, str]:
    """
    Extract time/temperature/repetition hints from step text.
    Returns keys among: 'time_label', 'temp_label', 'rep_label'.
    """
    t = text.lower()

    # time (minutes or seconds), e.g., "6-8 mins", "8–10 minutes", "30 sec"
    time_label = None
    m = re.search(r"(\d+\s*(?:-|–|to)\s*\d+|\d+)\s*(?:min|mins|minutes|sec|secs|seconds)\b", t)
    if m:
        # normalize label to "X mins" or "X–Y mins" / "X sec"
        raw = m.group(0)
        if "sec" in raw:
            # unify to "NN sec"
            n = re.findall(r"\d+", raw)
            if n:
                time_label = f"{'–'.join(n) if len(n) > 1 else n[0]} sec"
        else:
            n = re.findall(r"\d+", raw)
            if n:
                time_label = f"{'–'.join(n) if len(n) > 1 else n[0]} mins"

    # temperature (C/F), e.g., "180c", "180°c", "375 f", "375°f", "degrees"
    temp_label = None
    m = re.search(r"(\d{2,3})\s*(?:°\s*)?([cf])\b", t)
    if m:
        deg = m.group(1)
        scale = m.group(2).upper()
        temp_label = f"{deg}°{scale}"
    else:
        # "180 degrees" (assume °C by default)
        m2 = re.search(r"(\d{2,3})\s*degrees\b", t)
        if m2:
            temp_label = f"{m2.group(1)}°C"

    # repetitions / quantities, e.g., "x4", "×3", "4 times", "make 4 dips"
    rep_label = None
    m = re.search(r"(?:x|×)\s*(\d+)\b", t)
    if not m:
        m = re.search(r"\b(\d+)\s*(?:times|reps?)\b", t)
    if not m:
        # catch patterns like "Make 4 ..." / "Cut into 6 ..."
        m = re.search(r"\b(?:make|do|repeat|cut|slice|knead|fold)\s+(\d+)\b", t)
    if m:
        rep_label = f"×{m.group(1)}"

    out: Dict[str, str] = {}
    if time_label: out["time_label"] = time_label
    if temp_label: out["temp_label"] = temp_label
    if rep_label:  out["rep_label"]  = rep_label
    return out


def build_prompt(action_text: str) -> str:
    """
    Compose the final prompt with numeric augmentations instructions.
    """
    hints = _extract_numeric_hints(action_text or "")
    aug_lines: List[str] = []

    if "time_label" in hints:
        aug_lines.append(f"If a time value is present, include a small circular clock icon in the top-right with label '{hints['time_label']}'.")
    else:
        aug_lines.append("If a time value is present, include a small circular clock icon in the top-right with its exact label (e.g., '6–8 mins').")

    if "temp_label" in hints:
        aug_lines.append(f"If a temperature is present, add a compact thermometer/oven tag near the appliance with '{hints['temp_label']}'.")
    else:
        aug_lines.append("If a temperature is present, add a compact thermometer/oven tag near the appliance with the exact degrees (e.g., '180°C').")

    if "rep_label" in hints:
        aug_lines.append(f"If repetitions are present, add a small badge '{hints['rep_label']}' near the main action.")
    else:
        aug_lines.append("If repetitions/quantity are present, add a small badge '×N' near the main action.")

    augment = "\n".join(aug_lines)
    return _PROMPT_BASE.replace("{ACTION_TEXT}", action_text.strip()).replace("{AUGMENTATIONS}", augment)


# -------- OpenAI client --------
def _get_client() -> Any:
    """
    Mirror the client bootstrapping used in directions_service:
    - OPENAI_API_KEY (required)
    - OPENAI_BASE_URL (optional)
    - OPENAI_PROJECT  (optional)
    """
    if OpenAI is None:
        raise RuntimeError("openai package not available. Please install 'openai' >= 1.0.")
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is not set in environment")
    kwargs: Dict[str, object] = {"api_key": api_key}
    base_url = os.getenv("OPENAI_BASE_URL")
    project  = os.getenv("OPENAI_PROJECT")
    if base_url:
        kwargs["base_url"] = base_url
    if project:
        kwargs["project"] = project
    return OpenAI(**kwargs)


# -------- Rate limiting helpers --------
class _Pacer:
    """
    Enforces <= max_per_minute by sleeping between requests.
    Also provides exponential backoff helpers for 429 handling.
    """
    def __init__(self, max_per_minute: int = 5):
        self.min_interval = 60.0 / float(max_per_minute)
        self.last_ts = 0.0

    def pace(self):
        now = time.monotonic()
        delta = now - self.last_ts
        if delta < self.min_interval:
            time.sleep(self.min_interval - delta)
        self.last_ts = time.monotonic()

    @staticmethod
    def backoff_sleep(attempt: int):
        # Exponential backoff with jitter, capped
        base = 8.0  # seconds
        wait = min(60.0, base * (2 ** attempt)) + random.uniform(0, 1.25)
        time.sleep(wait)


# -------- Core generator --------
def _generate_one_image(client: Any, prompt: str, model: Optional[str] = None) -> bytes:
    """
    Calls gpt-image-1 and returns PNG bytes (transparent background).
    """
    model = model or os.getenv("IMAGES_MODEL", "gpt-image-1")
    resp = client.images.generate(
        model=model,
        prompt=prompt,
        size="1024x1024",
        background="transparent",  # transparent PNG alpha
        n=1,
    )
    b64 = resp.data[0].b64_json
    return base64.b64decode(b64)


def generate_for_recipe(
    slug: str,
    *,
    skip_existing: bool = True,
    max_per_minute: int = 5,
    # Fail the whole stage if a single image fails twice:
    max_attempts: int = 2,
    fail_fast_on_error: bool = True,
    progress_cb: Optional[Callable[[int, int], None]] = None,
) -> Dict[str, Any]:
    """
    Generates step_N.png for each 'directions' item in /static/data/recipes/{slug}.json.
    - Always writes to /static/recipes/{slug}/step_{id}.png
    - Does NOT modify the JSON (paths are predefined).
    - Respects max_per_minute pacing.
    - If fail_fast_on_error is True, and a single image fails max_attempts times,
      this function raises an exception so the caller can fail the whole stage.
    """
    json_path = STATIC_DIR / "data" / "recipes" / f"{slug}.json"
    if not json_path.exists():
        raise FileNotFoundError(f"Recipe JSON not found: {json_path}")

    data = (json_path.read_text(encoding="utf-8"))
    import json as _json
    recipe = _json.loads(data)

    steps = recipe.get("directions") or recipe.get("steps") or recipe.get("instructions") or []
    # normalize into list[{"id": int, "text": str}]
    norm: List[Dict[str, Any]] = []
    next_id = 1
    for item in steps:
        if isinstance(item, str):
            norm.append({"id": next_id, "text": item})
            next_id += 1
        elif isinstance(item, dict):
            sid = item.get("id") or item.get("step_id") or item.get("index") or next_id
            txt = item.get("text") or item.get("instruction") or item.get("content") or item.get("name") or ""
            if txt:
                norm.append({"id": int(sid), "text": str(txt)})
                next_id = int(sid) + 1
    norm.sort(key=lambda x: x["id"])

    out_dir = STATIC_DIR / "recipes" / slug
    out_dir.mkdir(parents=True, exist_ok=True)

    total = len(norm)
    done = 0
    failed: List[int] = []

    if progress_cb:
        progress_cb(done, total)

    # Build OpenAI client (dotenv/env-aware, base_url/project supported)
    client = _get_client()
    model = os.getenv("IMAGES_MODEL", "gpt-image-1")
    pacer = _Pacer(max_per_minute=max_per_minute)

    for step in norm:
        sid = int(step["id"])
        txt = str(step["text"]).strip()
        out_path = out_dir / f"step_{sid}.png"

        if skip_existing and out_path.exists():
            # Skips regeneration; counts as done
            done += 1
            if progress_cb:
                progress_cb(done, total)
            continue

        prompt = build_prompt(txt)

        # Respect pacing before each API call
        pacer.pace()

        # attempt numbering: 1..max_attempts (inclusive)
        attempt = 1
        while attempt <= max_attempts:
            try:
                png_bytes = _generate_one_image(client, prompt, model=model)
                out_path.write_bytes(png_bytes)
                done += 1
                if progress_cb:
                    progress_cb(done, total)
                break  # success
            except RateLimitError:
                # Exponential backoff on 429, then retry
                if attempt >= max_attempts:
                    if fail_fast_on_error:
                        raise RuntimeError(f"Rate limit: image generation failed for step {sid} after {max_attempts} attempts")
                    failed.append(sid)
                    break
                _Pacer.backoff_sleep(attempt)
                attempt += 1
            except Exception as ex:
                # Other transient/unknown errors also retry up to max_attempts
                if attempt >= max_attempts:
                    if fail_fast_on_error:
                        raise RuntimeError(f"Image generation failed for step {sid} after {max_attempts} attempts: {ex}")
                    failed.append(sid)
                    break
                _Pacer.backoff_sleep(attempt)
                attempt += 1

    return {
        "slug": slug,
        "total": total,
        "done": done,
        "failed": failed,
        "output_dir": str(out_dir),
    }
