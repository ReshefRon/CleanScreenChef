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
IMPORTANT: Do not render any words, letters, or numbers from the step description itself.
Only render tiny overlays if they are explicitly specified below: numeric overlays (time, temperature, repetition) and small ingredient tag(s) for ambiguous items.
Given the previous steps (context), generate only the current step illustration. Do not re-draw prior steps’ actions unless they are the object being acted upon.
Previous steps context:
{CONTEXT}
{AUGMENTATIONS}
NEGATIVE PROMPT: text, words, letters, numerals, captions, subtitles, UI, on-screen timers,
background, gradient, shadow, reflections, hands, people, table, extra utensils (except a clock/thermometer/×N and small ingredient tag(s) when explicitly instructed),
brand logos, multiple scenes, photorealism.
"""

def _extract_numeric_hints(text: str) -> Dict[str, str]:
    """
    Extract time/temperature/repetition hints from step text.
    Returns keys among: 'time_label', 'temp_label', 'rep_label'.
    Normalize units; if not present, do not invent.
    ABSOLUTE: these hints are the ONLY allowed textual overlays.
    """
    t = text.lower()

    # time (minutes or seconds), e.g., "6-8 mins", "8–10 minutes", "30 sec"
    time_label = None
    m = re.search(r"(\d+\s*(?:-|–|to)\s*\d+|\d+)\s*(?:min|mins|minutes|sec|secs|seconds)\b", t)
    if m:
        # normalize to "X min" | "X–Y min" | "NN sec" (en-dash for ranges)
        raw = m.group(0)
        nums = re.search(r"(\d+\s*(?:-|–|to)\s*\d+|\d+)", raw).group(1)
        nums = nums.replace(" to ", "–").replace("-", "–")
        if "sec" in raw:
            time_label = f"{nums} sec"
        else:
            time_label = f"{nums} min"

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
        rep_label = m.group(1)

    out: Dict[str, str] = {}
    if time_label: out["time_label"] = time_label
    if temp_label: out["temp_label"] = temp_label
    if rep_label:  out["rep_label"]  = rep_label
    return out


def build_prompt(
    action_text: str,
    *,
    context: Optional[List[str]] = None,
    step_ingredients: Optional[List[str]] = None,
) -> str:
    """
    Compose a strict prompt: never copy any text from action_text into the image.
    Only include tiny overlays if hints were actually extracted. Ingredient tags are decided by the model when an item is visually ambiguous.
    """
    hints = _extract_numeric_hints(action_text or "")
    aug_lines: List[str] = []
    # Only add overlays when present. Otherwise, add nothing (to avoid hallucinated labels).
    if "time_label" in hints:
        aug_lines.append(f"Draw a small analog clock icon in the top-right with label '{hints['time_label']}'.")
    if "temp_label" in hints:
        aug_lines.append(f"Draw a slim thermometer/oven tag near the appliance with label '{hints['temp_label']}'.")
    if "rep_label" in hints:
        aug_lines.append(f"Draw a tiny multiplication mark near the main action: '×{hints['rep_label']}'.")
    # Ingredient tags — model decides ambiguity; provide exact names to choose from
    clean_ings = [s.strip() for s in (step_ingredients or []) if isinstance(s, str) and s.strip()]
    if clean_ings:
        aug_lines.append("Ingredients available for this step (use exact spelling):")
        aug_lines.extend(f"- {s}" for s in clean_ings)
        aug_lines.append(
            "If any ingredient is visually ambiguous or hard to depict, draw a tiny rectangular tag near it with its exact name from the list above. "
            "If multiple ingredients are ambiguous, you may tag more than one, but keep tags minimal. "
            "If none are ambiguous, draw no ingredient tags."
        )

    augment = "\n".join(aug_lines)
    ctx_list = [f"- {s.strip()}" for s in (context or []) if s and s.strip()]
    ctx_block = "\n".join(ctx_list) if ctx_list else "- (none)"
    return (
        _PROMPT_BASE
        .replace("{ACTION_TEXT}", action_text.strip())
        .replace("{CONTEXT}", ctx_block)
        .replace("{AUGMENTATIONS}", augment or "No overlays unless specified above.")
    )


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

def _p95(values: List[float]) -> float:
    if not values:
        return 0.0
    vs = sorted(values)
    k = int(round(0.95 * (len(vs) - 1)))
    return float(vs[k])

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
            norm.append({"id": next_id, "text": item, "ingredients": []})
            next_id += 1
        elif isinstance(item, dict):
            sid = item.get("id") or item.get("step_id") or item.get("index") or next_id
            txt = item.get("text") or item.get("instruction") or item.get("content") or item.get("name") or ""
            ings = item.get("ingredients") or []
            if txt:
                norm.append({"id": int(sid), "text": str(txt), "ingredients": list(ings)})
                next_id = int(sid) + 1
    norm.sort(key=lambda x: x["id"])

    out_dir = STATIC_DIR / "recipes" / slug
    out_dir.mkdir(parents=True, exist_ok=True)

    total = len(norm)
    done = 0
    failed: List[int] = []
    metrics: Dict[str, Any] = {"per_image": [], "summary": {}}
    api_lat_ms: List[float] = []
    pacer_ms: List[float] = []
    total_attempts = 0
    rate_limit_events = 0

    if progress_cb:
        progress_cb(done, total)

    # Build OpenAI client (dotenv/env-aware, base_url/project supported)
    client = _get_client()
    model = os.getenv("IMAGES_MODEL", "gpt-image-1")
    pacer = _Pacer(max_per_minute=max_per_minute)

    for idx, step in enumerate(norm):
        sid = int(step["id"])
        txt = str(step["text"]).strip()
        step_ings = [str(x).strip() for x in (step.get("ingredients") or []) if str(x).strip()]
        out_path = out_dir / f"step_{sid}.png"

        if skip_existing and out_path.exists():
            # Skips regeneration; counts as done
            done += 1
            if progress_cb:
                progress_cb(done, total)
            continue

        # Build context: all previous steps' texts
        prev_texts = [str(norm[j]["text"]).strip() for j in range(idx)]
        prompt = build_prompt(txt, context=prev_texts, step_ingredients=step_ings)

        # Respect pacing before each API call (measure actual sleep time)
        _t_pace0 = time.monotonic()
        pacer.pace()
        _t_pace1 = time.monotonic()
        this_pacer_ms = (_t_pace1 - _t_pace0) * 1000.0

        # attempt numbering: 1..max_attempts (inclusive)
        attempt = 1
        step_rate_limited = False
        last_api_ms: Optional[float] = None
        err_text: Optional[str] = None
        while attempt <= max_attempts:
            try:
                _t0 = time.monotonic()
                png_bytes = _generate_one_image(client, prompt, model=model)
                _t1 = time.monotonic()
                last_api_ms = (_t1 - _t0) * 1000.0
                out_path.write_bytes(png_bytes)
                done += 1
                total_attempts += attempt
                api_lat_ms.append(last_api_ms)
                pacer_ms.append(this_pacer_ms)
                metrics["per_image"].append({
                    "step_id": sid,
                    "attempts": attempt,
                    "api_latency_ms": round(last_api_ms, 2),
                    "pacer_sleep_ms": round(this_pacer_ms, 2),
                    "rate_limited": step_rate_limited,
                    "error": None,
                })
                if progress_cb:
                    progress_cb(done, total)
                break  # success
            except RateLimitError:
                # Exponential backoff on 429, then retry
                rate_limit_events += 1
                step_rate_limited = True
                if attempt >= max_attempts:
                    err_text = f"Rate limit: image generation failed for step {sid} after {max_attempts} attempts"
                    if fail_fast_on_error:
                        raise RuntimeError(err_text)
                    failed.append(sid)
                    total_attempts += attempt
                    metrics["per_image"].append({
                        "step_id": sid,
                        "attempts": attempt,
                        "api_latency_ms": round(last_api_ms or 0.0, 2),
                        "pacer_sleep_ms": round(this_pacer_ms, 2),
                        "rate_limited": step_rate_limited,
                        "error": err_text,
                    })
                    break
                _Pacer.backoff_sleep(attempt)
                attempt += 1
            except Exception as ex:
                # Other transient/unknown errors also retry up to max_attempts
                if attempt >= max_attempts:
                    err_text = f"Image generation failed for step {sid} after {max_attempts} attempts: {ex}"
                    if fail_fast_on_error:
                        raise RuntimeError(err_text)
                    failed.append(sid)
                    total_attempts += attempt
                    metrics["per_image"].append({
                        "step_id": sid,
                        "attempts": attempt,
                        "api_latency_ms": round(last_api_ms or 0.0, 2),
                        "pacer_sleep_ms": round(this_pacer_ms, 2),
                        "rate_limited": step_rate_limited,
                        "error": err_text,
                    })
                    break
                _Pacer.backoff_sleep(attempt)
                attempt += 1
    # Summaries
    succ_images = max(0, done - len([x for x in metrics["per_image"] if x.get("error")]))
    avg_api = (sum(api_lat_ms) / len(api_lat_ms)) if api_lat_ms else 0.0
    metrics["summary"] = {
        "images_total": total,
        "images_done": done,
        "images_failed": len(failed),
        "total_api_ms": round(sum(api_lat_ms), 2),
        "total_pacer_ms": round(sum(pacer_ms), 2),
        "avg_api_ms": round(avg_api, 2),
        "p95_api_ms": round(_p95(api_lat_ms), 2) if api_lat_ms else 0.0,
        "total_attempts": int(total_attempts),
        "avg_attempts_per_image": round((total_attempts / done), 2) if done else 0.0,
        "rate_limit_events": int(rate_limit_events),
    }


    return {
        "slug": slug,
        "total": total,
        "done": done,
        "failed": failed,
        "output_dir": str(out_dir),
        "metrics": metrics,
    }