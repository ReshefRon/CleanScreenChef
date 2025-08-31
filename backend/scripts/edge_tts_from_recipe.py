# backend/scripts/edge_tts_from_recipe_fixed.py
# Generate one MP3 per recipe direction using edge-tts.
# All settings are inline so running is just:  python backend/scripts/edge_tts_from_recipe_fixed.py

import asyncio
import json
from pathlib import Path
import re
import edge_tts

# ========= CONFIG (edit here) =========
JSON_PATH = r"C:\Users\user\dev\IdeaToReality\CleanScreenChef\CleanScreenChef\backend\static\data\recipes\ceasar_salad.json"
OUT_DIR   = Path(r"C:\Users\user\dev\IdeaToReality\CleanScreenChef\CleanScreenChef\backend\static\recipes\caesar_salad")
VOICE     = "en-US-JennyNeural"   # e.g., "he-IL-HilaNeural" for Hebrew
RATE      = "-7%"                 # slower for clarity (e.g., "-10%" / "+5%")
PITCH     = "+0Hz"                # e.g., "+2st" / "-2st"
MAX_CONCURRENCY = 4               # number of parallel synth operations
# =====================================

def slugify(s: str) -> str:
    s = s.lower().strip()
    s = re.sub(r"[^\w\s\-]", "", s)
    return re.sub(r"\s+", "-", s)

def load_recipe(json_path: Path):
    """Return (title, directions_list[{'id': int, 'text': str}, ...])"""
    data = json.loads(json_path.read_text(encoding="utf-8"))
    title = str(data.get("title") or json_path.stem).strip()
    directions = data.get("directions") or data.get("steps") or data.get("instructions") or []

    norm = []
    auto_id = 1
    for item in directions:
        if isinstance(item, str):
            norm.append({"id": auto_id, "text": item})
            auto_id += 1
        elif isinstance(item, dict):
            sid = item.get("id") or item.get("step_id") or item.get("index")
            text = item.get("text") or item.get("instruction") or item.get("content") or ""
            if not text:
                continue
            if sid is None:
                sid = auto_id
                auto_id += 1
            norm.append({"id": int(sid), "text": str(text)})

    norm.sort(key=lambda x: x["id"])
    return title, norm

async def synth_one(sema: asyncio.Semaphore, voice: str, rate: str, pitch: str, text: str, out_path: Path):
    async with sema:
        tts = edge_tts.Communicate(text, voice=voice, rate=rate, pitch=pitch)
        await tts.save(str(out_path))

async def main():
    json_path = Path(JSON_PATH).resolve()
    if not json_path.exists():
        raise FileNotFoundError(f"JSON not found: {json_path}")

    title, directions = load_recipe(json_path)
    if not directions:
        raise ValueError("No directions found in JSON (expected 'directions' / 'steps' / 'instructions').")

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[recipe] {title}")
    print(f"[voice ] {VOICE} | rate={RATE} | pitch={PITCH}")
    print(f"[out   ] {OUT_DIR}")

    sema = asyncio.Semaphore(MAX_CONCURRENCY)
    tasks = []
    for d in directions:
        step_id = int(d["id"])
        text = d["text"].strip()
        if not text:
            continue
        out_path = OUT_DIR / f"step_{step_id}.mp3"
        tasks.append(synth_one(sema, VOICE, RATE, PITCH, text, out_path))

    await asyncio.gather(*tasks)
    print(f"[done ] generated {len(tasks)} file(s) in: {OUT_DIR.resolve()}")

if __name__ == "__main__":
    asyncio.run(main())
