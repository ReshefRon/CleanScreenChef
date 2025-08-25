# backend/services/recipes_ingest.py
# Orchestrates: existence check by name -> fetch MealDB -> derive labels -> persist

import os, json, re, datetime
import requests
from typing import Dict, List, Tuple

REGISTRY_PATH = os.path.join("backend", "config", "label_registry.v1.json")
DB_PATH       = os.path.join("backend", "static",  "data", "recipes_db.json")

# --------------------- IO helpers ---------------------

def load_registry() -> Dict[str, List[str]]:
    with open(REGISTRY_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data.get("namespaces", data)  # supports either {namespaces:{...}} or flat dict

def load_db() -> List[dict]:
    if not os.path.exists(DB_PATH):
        return []
    with open(DB_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def save_db(rows: List[dict]) -> None:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    with open(DB_PATH, "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)

def next_internal_id(rows: List[dict]) -> int:
    return (max((int(r.get("id", 0)) for r in rows), default=0) + 1)

# --------------------- name/slug utils ---------------------

# For *comparison only* (name vs existing titles): case-insensitive, collapse spaces, strip punctuation.
_CLEAN_COMPARE = re.compile(r"[^a-z0-9]+")
def normalize_for_compare(name: str) -> str:
    s = (name or "").lower().strip()
    s = _CLEAN_COMPARE.sub(" ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s

# For file/URL segments per your spec: lowercase and spaces -> underscores (keep other chars as-is).
def slug_for_paths_from_name(name: str) -> str:
    s = (name or "").lower().strip()
    s = re.sub(r"\s+", "_", s)  # only space -> underscore as requested
    s = re.sub(r"_+", "_", s).strip("_")
    return s or "recipe"

# --------------------- MealDB fetch ---------------------

def fetch_meal_by_id(meal_id: str) -> dict:
    url = f"https://www.themealdb.com/api/json/v1/1/lookup.php?i={meal_id}"
    r = requests.get(url, timeout=10)
    r.raise_for_status()
    data = r.json()
    meals = (data or {}).get("meals") or []
    return meals[0] if meals else {}

# --------------------- labels extraction ---------------------

# Minimal normalization: lowercase + spaces->hyphens + drop non a-z0-9- (keeps hyphens)
_HYPHENATE_RE = re.compile(r"\s+")
_STRIP_RE     = re.compile(r"[^a-z0-9\-]")

def norm_label(value: str) -> str:
    v = (value or "").strip().lower()
    if not v:
        return ""
    v = _HYPHENATE_RE.sub("-", v)
    v = v.replace("—", "-").replace("–", "-")
    v = _STRIP_RE.sub("", v)
    v = re.sub(r"-{2,}", "-", v).strip("-")
    return v

def add_if_allowed(out: Dict[str, List[str]], ns: str, value: str, registry: Dict[str, List[str]]):
    if not value:
        return
    allowed = set(registry.get(ns, []))
    if value in allowed:
        out.setdefault(ns, [])
        if value not in out[ns]:
            out[ns].append(value)

COURSE_HINTS  = {"breakfast","lunch","dinner","dessert","snack","side"}
PROTEIN_HINTS = {"chicken","beef","lamb","fish","seafood","tofu","legumes","egg"}

TAG_TO_FLAVOR = {
    "spicy":"spicy", "hot":"spicy", "chilli":"spicy", "chili":"spicy",
    "sweet":"sweet",
    "salty":"salty", "salted":"salty",
    "sour":"sour", "acidic":"sour", "tangy":"tangy",
    "bitter":"bitter",
    "umami":"umami", "savory":"umami", "savoury":"umami",
    "smoky":"smoky", "smoked":"smoky",
    "herby":"herby", "herbal":"herby", "aromatic":"herby",
    "mild":"mild",
}

def extract_labels_from_meal(meal: dict, registry: Dict[str, List[str]]) -> Dict[str, List[str]]:
    """
    Build labels strictly from MealDB fields per your spec:
      - cuisine  <- strArea
      - course   <- strCategory if in course list
      - protein  <- strCategory if in protein list
      - flavor   <- from strTags (comma-separated) mapped via TAG_TO_FLAVOR
    Ignore empty/nulls and anything not in registry.
    """
    labels: Dict[str, List[str]] = {}

    # cuisine from Area
    area = norm_label(meal.get("strArea") or "")
    if area and area != "unknown":
        add_if_allowed(labels, "cuisine", area, registry)

    # course/protein from Category
    cat = norm_label(meal.get("strCategory") or "")
    if cat:
        if cat in COURSE_HINTS:
            add_if_allowed(labels, "course", cat, registry)
        if cat in PROTEIN_HINTS:
            add_if_allowed(labels, "protein", cat, registry)

    # flavor from Tags
    tags_raw = meal.get("strTags")
    if tags_raw:
        for t in (x.strip() for x in str(tags_raw).split(",") if x.strip()):
            t_norm = norm_label(t)
            mapped = TAG_TO_FLAVOR.get(t_norm)
            if mapped:
                add_if_allowed(labels, "flavor", mapped, registry)

    # allergen intentionally skipped for now (as requested)
    return labels

# --------------------- main flow ---------------------

def import_from_mealdb(external_id: str, supplied_name: str) -> Tuple[int, dict]:
    """
    1) Check existence by *name* against existing titles/names (case-insensitive, normalized).
    2) If not exists: fetch MealDB by id.
    3) Extract labels (category/area/tags) and build new row with required fields.
    4) Persist and return created payload.

    Returns: (http_status, json_payload)
    """
    registry = load_registry()
    rows     = load_db()

    # --- 1) Existence check by NAME vs existing titles/names ---
    target = normalize_for_compare(supplied_name)
    for row in rows:
        existing_display = row.get("name") or row.get("title") or ""
        if not existing_display:
            continue
        if normalize_for_compare(existing_display) == target:
            return 409, {
                "status": "already_exists",
                "existing_id": row.get("id"),
                "existing_name": existing_display
            }

    # --- 2) Fetch MealDB by id ---
    meal = fetch_meal_by_id(str(external_id))
    if not meal:
        return 404, {"status": "not_found", "external_id": external_id}

    # --- 3) Build labels from MealDB fields ---
    labels = extract_labels_from_meal(meal, registry)

    # --- 4) Build new row with required fields ---
    new_id = next_internal_id(rows)

    # slug for file/URL segments per your rule (lowercase + spaces -> "_")
    name_for_paths = slug_for_paths_from_name(supplied_name)

    created_at = datetime.datetime.utcnow().isoformat(timespec="milliseconds") + "Z"

    new_row = {
        "id": new_id,                                # internal, ascending
        "name": supplied_name,                       # display name as-is (with spaces/specials)
        "user_id": 2,                                # TODO: temp hard-coded until auth is implemented
        "user_name": "ron",                          # TODO: temp hard-coded until auth is implemented
        "createdAt": created_at,                     # e.g., "2025-08-15T10:05:00.000Z"
        "labels": labels,                            # derived from MealDB fields
        "image_url": f"/static/recipes/{name_for_paths}/cover.png",
        "recipe":    f"/static/data/recipes/{name_for_paths}.json",
        # Keep external source linkage (useful for idempotency & updates)
        "external_source": "mealdb",
        "external_id": str(external_id),
    }

    rows.append(new_row)
    save_db(rows)

    return 201, {"status": "created", "id": new_id, "name": supplied_name, "labels": labels}
