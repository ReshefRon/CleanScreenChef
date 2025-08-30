# backend/services/ingredients_service.py
# Pure “ingredients” service: parse from MealDB payload, persist JSON, and ensure icons.
# No changes to recipes_db.json schema. All paths are under <project-root>/static.

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Tuple
from urllib.parse import quote

import requests


def _slugify_name(name: str) -> str:
    """
    Lowercase, spaces->underscore, keep [a-z0-9_], drop other chars.
    """
    s = (name or "").strip().lower()
    s = re.sub(r"\s+", "_", s)
    s = re.sub(r"[^\w_]", "", s)
    return s


def _split_measure(measure: str) -> Tuple[str, str]:
    """
    Split a measure string like '1 lb', '1/2 cup', 'to taste' into (amount, unit).
    Heuristic: if first token looks numeric/fraction/decimal -> amount; the rest -> unit.
    Otherwise amount='', unit=<trimmed string>.
    """
    m = (measure or "").strip()
    if not m:
        return "", ""
    tokens = m.split()
    if not tokens:
        return "", ""
    if re.match(r"^[0-9]+(?:/[0-9]+)?(?:\.[0-9]+)?$", tokens[0]):
        amount = tokens[0]
        unit = " ".join(tokens[1:]).strip()
        return amount, unit
    return "", m


def parse_ingredients_from_meal(meal: Dict[str, Any]) -> List[Dict[str, str]]:
    """
    Extract up to 20 (ingredient, measure) pairs from a MealDB meal payload.
    Skip empty ingredients. Stop if both ingredient and measure are empty.
    Keep ingredient casing as-is from API.
    """
    items: List[Dict[str, str]] = []
    for i in range(1, 21):
        ing = (meal.get(f"strIngredient{i}") or "").strip()
        mea = (meal.get(f"strMeasure{i}") or "").strip()
        if not ing and not mea:
            break
        if not ing:
            continue
        amount, unit = _split_measure(mea)
        items.append({"amount": amount, "unit": unit, "ingredient": ing})
    return items


def write_ingredients_json(static_dir: Path, recipe_rel_path: str, ingredients: List[Dict[str, str]]) -> Path:
    """
    Persist { "ingredients": [...] } to static/data/recipes/<slug>.json.
    recipe_rel_path is row['recipe'], e.g. '/static/data/recipes/fettuccine_alfredo.json'
    """
    if not isinstance(recipe_rel_path, str) or not recipe_rel_path.startswith("/static/"):
        raise RuntimeError(f"Invalid recipe path: {recipe_rel_path!r}")

    rel = recipe_rel_path[len("/static/"):]  # "data/recipes/<slug>.json"
    dst = (static_dir / rel).resolve()
    dst.parent.mkdir(parents=True, exist_ok=True)
    with dst.open("w", encoding="utf-8") as f:
        json.dump({"ingredients": ingredients}, f, ensure_ascii=False, indent=2)
    return dst


def ensure_ingredient_icons(static_dir: Path, ingredients: List[Dict[str, str]], meal_thumb: str | None) -> None:
    """
    For each ingredient, ensure an icon exists at static/ingredients/<slug>.png.
    Try TheMealDB ingredient-specific icon first; fallback to meal_thumb (if provided).
    Errors are swallowed (best-effort).
    """
    icons_dir = (static_dir / "ingredients").resolve()
    icons_dir.mkdir(parents=True, exist_ok=True)

    for it in ingredients:
        name = it.get("ingredient") or ""
        if not name:
            continue
        slug = _slugify_name(name)
        icon_path = (icons_dir / f"{slug}.png").resolve()
        if icon_path.exists():
            continue

        candidates = [f"https://www.themealdb.com/images/ingredients/{quote(name)}.png"]
        if meal_thumb:
            candidates.append(meal_thumb)  # fallback as requested

        for url in candidates:
            try:
                r = requests.get(url, timeout=15)
                r.raise_for_status()
                with icon_path.open("wb") as f:
                    f.write(r.content)
                break
            except Exception:
                # ignore and try next candidate
                continue
