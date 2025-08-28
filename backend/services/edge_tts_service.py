# backend/service/edge_tts_service.py
# Edge TTS service: generate one MP3 per recipe item using a chosen voice from config.

from __future__ import annotations
import asyncio
import json
from pathlib import Path
from typing import Dict, List, Tuple
import re

import edge_tts

# ---------- Paths resolved relative to this file (works regardless of CWD) ----------
_THIS = Path(__file__).resolve()
_BACKEND = _THIS.parent.parent                      # .../backend
_CONFIG_DIR = _BACKEND / "config"
_STATIC_DIR = _BACKEND / "static"
_DATA_DIR_PRIMARY = _STATIC_DIR / "data" / "recipes"   # preferred
_DATA_DIR_FALLBACK = _STATIC_DIR / "data"              # also supported
_OUT_BASE = _STATIC_DIR / "recipes"                    # output root

# ---------- Helpers ----------
def _slugify(s: str) -> str:
    s = s.lower().strip()
    s = re.sub(r"[^\w\s\-]", "", s)
    return re.sub(r"\s+", "-", s)

def _path_to_static_url(p: Path) -> str:
    """Convert absolute path under backend/static to a /static/... URL."""
    p = Path(p).resolve()
    rel = p.relative_to(_STATIC_DIR)
    return f"/static/{rel.as_posix()}"

# ---------- Service ----------
class EdgeTTSService:
    """
    Simple service around edge-tts:
    - Loads voice config from backend/config/edge_tts_voices.json
    - Reads recipe JSON (supports:
        static/data/recipes/<recipe>.json  OR  static/data/<recipe>.json)
    - Prefers 'ingredients' list with objects containing {id, text};
      falls back to 'directions'/'steps'/'instructions' if needed.
    - Writes MP3s to backend/static/recipes/<recipe>/step_<id>.mp3
    """

    def __init__(self, config_filename: str = "edge_tts_voices.json", max_concurrency: int = 4):
        self.config_path = _CONFIG_DIR / config_filename
        self.max_concurrency = max_concurrency
        self.cfg = self._load_cfg()

    # ---------------- public API ----------------
    def generate_for_recipe(self, voice_id: str, recipe_name: str) -> Dict[str, List[str]]:
        """
        Generate MP3 files for the given recipe using a voice preset from config.
        :param voice_id: one of the 'id' values in config["voices"], e.g., "female_1"
        :param recipe_name: file stem, e.g., "ceasar_salad" (no .json)
        :return: {"paths": [...], "urls": [...]}
        """
        voice, rate, pitch = self._pick_voice(voice_id)
        title, items = self._load_recipe_items(recipe_name)

        out_dir = _OUT_BASE / _slugify(recipe_name or title)
        out_dir.mkdir(parents=True, exist_ok=True)

        # Run the async synth loop
        paths = asyncio.run(self._synth_all(items, voice, rate, pitch, out_dir))
        urls = [_path_to_static_url(p) for p in paths]
        return {"paths": [str(p) for p in paths], "urls": urls}

    # ---------------- internals ----------------
    def _load_cfg(self) -> Dict:
        if not self.config_path.exists():
            raise FileNotFoundError(f"Voice config not found: {self.config_path}")
        return json.loads(self.config_path.read_text(encoding="utf-8"))

    def _pick_voice(self, voice_id: str) -> Tuple[str, str, str]:
        voices = self.cfg.get("voices", [])
        v = next((v for v in voices if v.get("id") == voice_id or v.get("voice") == voice_id), None)
        if not v:
            raise ValueError(f"Voice id not found in config: {voice_id}")
        rate = v.get("rate", self.cfg.get("default_rate", "+0%"))
        pitch = v.get("pitch", self.cfg.get("default_pitch", "+0Hz"))
        return v["voice"], rate, pitch

    def _find_recipe_json(self, recipe_name: str) -> Path:
        # Support both locations:
        c1 = _DATA_DIR_PRIMARY / f"{recipe_name}.json"
        c2 = _DATA_DIR_FALLBACK / f"{recipe_name}.json"
        for c in (c1, c2):
            if c.exists():
                return c.resolve()
        raise FileNotFoundError(
            f"Recipe JSON not found in:\n - {c1}\n - {c2}"
        )

    def _load_recipe_items(self, recipe_name: str) -> Tuple[str, List[Dict[str, str]]]:
        """
        Returns (title, items), where items is a list of dicts: {"id": int, "text": str}
        Priority: ingredients -> directions -> steps -> instructions
        """
        jp = self._find_recipe_json(recipe_name)
        data = json.loads(jp.read_text(encoding="utf-8"))
        title = str(data.get("title") or recipe_name).strip()

        def normalize(list_obj) -> List[Dict[str, str]]:
            norm, next_id = [], 1
            for item in list_obj or []:
                if isinstance(item, str):
                    norm.append({"id": next_id, "text": item})
                    next_id += 1
                    continue
                if isinstance(item, dict):
                    sid = item.get("id") or item.get("step_id") or item.get("index")
                    # Prefer 'text' (as requested for ingredients), then fallbacks:
                    txt = item.get("text") or item.get("instruction") or item.get("content") or item.get("name") or ""
                    if not txt:
                        continue
                    if sid is None:
                        sid = next_id
                        next_id += 1
                    norm.append({"id": int(sid), "text": str(txt).strip()})
            # keep stable order
            norm.sort(key=lambda x: x["id"])
            return norm

        items = normalize(data.get("ingredients"))
        if not items:
            # fallbacks if ingredients missing
            for key in ("directions", "steps", "instructions"):
                items = normalize(data.get(key))
                if items:
                    break

        if not items:
            raise ValueError("No items found under 'ingredients' or 'directions/steps/instructions'.")

        return title, items

    async def _synth_one(self, sema: asyncio.Semaphore, voice: str, rate: str, pitch: str, text: str, out_path: Path):
        async with sema:
            tts = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
            await tts.save(str(out_path))

    async def _synth_all(self, items: List[Dict[str, str]], voice: str, rate: str, pitch: str, out_dir: Path) -> List[Path]:
        sema = asyncio.Semaphore(self.max_concurrency)
        tasks = []
        paths: List[Path] = []
        for it in items:
            step_id = int(it["id"])
            text = it["text"].strip()
            if not text:
                continue
            p = out_dir / f"step_{step_id}.mp3"
            paths.append(p)
            tasks.append(self._synth_one(sema, voice, rate, pitch, text, p))
        await asyncio.gather(*tasks)
        return paths
