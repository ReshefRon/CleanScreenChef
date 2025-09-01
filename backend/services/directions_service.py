from __future__ import annotations
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any, Dict, List, Optional
import json, os, re
from copy import deepcopy

from sympy import content

try:
    from openai import OpenAI
except Exception:
    OpenAI = None  # type: ignore

from dotenv import load_dotenv

load_dotenv(dotenv_path=Path(__file__).resolve().parent.parent / ".env")


def _json_loads_relaxed(s: str) -> Any:
    """
    Load JSON, tolerating ```json ... ``` fences and leading/trailing whitespace.
    """
    txt = (s or "").strip()
    if txt.startswith("```"):
        lines = txt.splitlines()
        if len(lines) >= 2:
            # drop first and last fence if present
            if lines[0].startswith("```") and lines[-1].startswith("```"):
                txt = "\n".join(lines[1:-1]).strip()
    return json.loads(txt or "{}")


@dataclass
class DirectionStep:
    id: int
    text: str
    ingredients: List[str]
    image: str
    audio: str

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        return {
            "id": d["id"],
            "text": d["text"],
            "ingredients": d.get("ingredients") or [],
            "image": d["image"],
            "audio": d["audio"],
        }


def _get_client() -> Any:
    if OpenAI is None:
        raise RuntimeError("openai package not available. Please install 'openai' >= 1.0.")
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is not set in environment")
    kwargs: Dict[str, Any] = {"api_key": api_key}
    base_url = os.getenv("OPENAI_BASE_URL")
    project = os.getenv("OPENAI_PROJECT")
    if base_url:
        kwargs["base_url"] = base_url
    if project:
        kwargs["project"] = project
    return OpenAI(**kwargs)


# --- Strict system prompt -----------------------------------------------------
_DEFAULT_SYSTEM = (
    "You are a precise culinary editor. Apply the following strict rules when splitting cooking instructions into steps:\n"
    "- Strip headers/kitsch (Directions:, STEP 1, bullets, ALL-CAPS short lines, separators)\n"
    "- Split to sentences; split further on temporal connectors (then/next/after that/meanwhile/once/when/while/finally)\n"
    "- DO NOT split inside 'until ...' tails; keep passive result clauses ('until thick', 'until golden')\n"
    "- Split multi-verb clauses on 'and/or' when they imply separate actions (outside any 'until' tail)\n"
    "- Keep adverbs before verb (Gradually/Lightly/...)\n"
    "- Filter out non-actionable fluff (Enjoy!, Bon appétit, 'It’s ready', 'Can be frozen ...')\n"
    "- Drop intro scaffolds (e.g., 'First make the Hollandaise sauce.')\n"
    "- Capitalize first letter; ensure trailing period.\n"
    "- Attach ingredients on first mention ONLY (consume-once). Maintain a running set of attached ingredients; once an ingredient is attached, NEVER attach it again in later steps.\n"
    "- Pronouns or references (it/them/mixture/sauce/fries) do NOT count as a new mention; do not re-attach ingredients for those.\n"
    "- Map variants and singular/plural; if there is exactly one oil in the whitelist, map generic 'oil' to that specific name.\n"
)


# --- Base JSON schema ---------------------------------------------------------
_BASE_SCHEMA = {
    "name": "directions_schema",
    "schema": {
        "type": "object",
        "properties": {
            "steps": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "text": {"type": "string", "minLength": 2},
                        "ingredients": {
                            "type": "array",
                            "items": {"type": "string"},
                            "uniqueItems": True,
                            "default": []
                        }
                    },
                    "required": ["text", "ingredients"],
                    "additionalProperties": False,
                },
                "minItems": 1,
            }
        },
        "required": ["steps"],
        "additionalProperties": False,
    },
}


def _call_openai_for_steps(instructions_text: str, ingredient_names: Optional[List[str]], slug: str) -> List[Dict[str, Any]]:
    model = os.getenv("DIRECTIONS_MODEL", "gpt-4o-mini")
    system_prompt = os.getenv("DIRECTIONS_SYSTEM_PROMPT") or _DEFAULT_SYSTEM
    client = _get_client()

    allowlist = []
    if ingredient_names:
        for itm in ingredient_names:
            if isinstance(itm, str):
                allowlist.append(itm.strip())
            elif isinstance(itm, dict):
                name = str(
                    itm.get("ingredient")
                    or itm.get("name")
                    or itm.get("title")
                    or itm.get("label")
                    or ""
                ).strip()
                if name:
                    allowlist.append(name)
    seen = set()
    allowlist = [x for x in allowlist if not (x.lower() in seen or seen.add(x.lower()))]

    schema = deepcopy(_BASE_SCHEMA)
    try:
        schema["schema"]["properties"]["steps"]["items"]["properties"]["ingredients"]["items"]["enum"] = allowlist
    except Exception:
        pass

    ing_block = "\n".join(f"- {name}" for name in allowlist)
    user_prompt = f"""
You will receive:
1) A paragraph of cooking instructions.
2) A whitelist of ingredient NAMES.

Apply ALL the strict rules above.

Output Contract (STRICT):
Return ONLY a JSON object with EXACTLY this shape:
{{
  "directions": [
    {{ "text": "<step sentence>", "ingredients": ["<name1>", "<name2>", ...] }},
    ...
  ]
}}
Do NOT include any other top-level keys. Do NOT include any fields besides 'text' and 'ingredients' inside each step.

### INGREDIENT WHITELIST:
{ing_block}

### INGREDIENT ATTACHMENT POLICY (STRICT):
- Attach each ingredient ONLY at its FIRST actionable mention in the instructions (consume-once).
- Maintain a running set of used ingredients; NEVER list the same ingredient again in later steps.
- Pronouns/references (it/them/mixture/sauce/fries) are NOT new mentions.
- Do not attach ingredients that never appear in the instructions.


### INSTRUCTIONS (raw):
{instructions_text}
""".strip()

    try:
        resp = client.responses.create(
            model=model,
            reasoning={"effort": "low"},
            input=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_schema", "json_schema": schema},
        )
        content = resp.output[0].content[0].text  
        data = _json_loads_relaxed(content)
    except Exception:
        chat = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0,
            response_format={"type": "json_object"},
        )
        content = chat.choices[0].message.content or "{}"
        data = _json_loads_relaxed(content)

    # Accept common shapes: {"steps":[...]}, {"directions":[...]}, or a bare list
    if isinstance(data, dict):
        if "steps" in data and isinstance(data["steps"], list):
            steps_raw = data["steps"]
        elif "directions" in data and isinstance(data["directions"], list):
            steps_raw = data["directions"]
        elif "result" in data and isinstance(data["result"], dict) and isinstance(data["result"].get("steps"), list):
            steps_raw = data["result"]["steps"]
        elif "data" in data and isinstance(data["data"], list):
            steps_raw = data["data"]
        else:
            raise RuntimeError("Model did not return a valid steps payload")
    elif isinstance(data, list):
        steps_raw = data
    else:
        raise RuntimeError("Model did not return a valid steps payload")
    
    out: List[Dict[str, Any]] = []
    for idx, s in enumerate(steps_raw, start=1):
        text = str((s or {}).get("text", "")).strip()
        if not text:
            continue
        ing_list = s.get("ingredients") or []
        if isinstance(ing_list, list):
            ing_list = [str(x).strip() for x in ing_list if str(x).strip()]
        else:
            ing_list = []
        image = f"/static/recipes/{slug}/step_{idx}.png"
        audio = f"/static/recipes/{slug}/step_{idx}.mp3"
        out.append(DirectionStep(id=idx, text=text, ingredients=ing_list, image=image, audio=audio).to_dict())
        
    # Enforce consume-once across all steps: keep only the first attachment per ingredient name (case-insensitive).
    used_lower = set()
    for step in out:
        filtered: List[str] = []
        for name in step.get("ingredients") or []:
            key = name.strip().lower()
            if key in used_lower:
                continue
            filtered.append(name)
            used_lower.add(key)
        step["ingredients"] = filtered

    if not out:
        out = [DirectionStep(id=1, text=instructions_text.strip(), ingredients=[], 
                             image=f"/static/recipes/{slug}/step_1.png", 
                             audio=f"/static/recipes/{slug}/step_1.mp3").to_dict()]
    return out


def build_directions_steps(instructions_text: str, ingredient_names: Optional[List[str]], slug: str) -> List[Dict[str, Any]]:
    if not instructions_text or not instructions_text.strip():
        raise ValueError("instructions_text is empty")
    return _call_openai_for_steps(instructions_text, ingredient_names, slug)


def write_directions_json(static_dir: Path, recipe_path_rel: str, directions_steps: List[Dict[str, Any]]) -> None:
    if not isinstance(static_dir, Path):
        static_dir = Path(static_dir)
    if not isinstance(recipe_path_rel, str) or not recipe_path_rel:
        raise ValueError("recipe_path_rel must be a non-empty string")
    rel = recipe_path_rel
    if rel.startswith("/static/"):
        rel = rel[len("/static/"):]
    json_path = (static_dir / rel).resolve()
    if not json_path.exists():
        raise FileNotFoundError(f"Recipe JSON not found: {json_path}")
    with json_path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    data["directions"] = directions_steps
    with json_path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
