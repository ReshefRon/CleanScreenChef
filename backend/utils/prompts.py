GENERATE_COVER_IMAGE = """High quality studio photo of {dish}, appetizing and realistic.
Shot: overhead, centered composition.
Style: clean, modern food photography for cookbook cover.
Lighting: soft natural daylight with gentle shadows.
Background: neutral matte surface, no clutter.
Food styling: neat plating, vibrant colors.
Depth of field: shallow, with subtle bokeh."""

def cover_prompt(dish: str) -> str:
    """
    Build the cover image prompt from the JS template ("food.cover") by injecting {dish}.
    Mirrors prompts.js -> templates["food.cover"].
    """
    return GENERATE_COVER_IMAGE.format(dish=str(dish).strip())

GENERATE_INGREDIENT_IMAGE = """Ingredient illustration (single item): {INGREDIENT_NAME}.

Goal: realistic, clean, color rendering; simple product-style image.

Objects: show only the ingredient, centered; you may include 1–2 natural variants (e.g., one halved/sliced piece) to aid recognition. No extra props or packaging.

Style: realistic (not line-art), neutral studio lighting, crisp details, soft minimal contact shadow only.

View: centered, slight three-quarter angle unless a better angle is obvious.

Background: transparent (PNG alpha), no background, no ground plane.

Canvas: square 1024×1024, high resolution, sharp edges.

If the ingredient is potentially ambiguous (e.g., “eggs”, “feta”, “caster sugar”), add a small unobtrusive label reading “{DISPLAY_NAME}” just below the object inside the canvas; otherwise, **no text**.

NEGATIVE PROMPT: background, table, plate, bowl, cutting board, hands, people, brand logos, packaging, multiple scenes, clutter, harsh reflections, watermark, cartoon, line-art.
"""

def ingredient_prompt(ingredient_name: str, display_name: str | None = None) -> str:
    """
    Build the full prompt string by injecting variables.
    If display_name is not provided, it defaults to ingredient_name.
    """
    return GENERATE_INGREDIENT_IMAGE.format(
        INGREDIENT_NAME=str(ingredient_name).strip(),
        DISPLAY_NAME=str(display_name or ingredient_name).strip(),
    )


GENERATE_ACTION_IMAGE = """Instructional cooking illustration (single step): {ACTION_TEXT}.
Objects: {OBJECTS_NEEDED}.
Style: clean monochrome line-art, consistent line weight, no shading.
View: three-quarter top-down, centered composition.
Background: isolated on transparent background (PNG alpha), no ground plane.
Canvas: square 1024×1024, crisp edges, minimal detail.
{CLOCK_LINE}
NEGATIVE PROMPT: background, gradient, shadow, reflections, hands, people, table, extra utensils (except the clock if required), brand logos, numbers (except the time label on the clock), multiple scenes, photorealism.
"""

def _extract_time_label(text: str) -> str | None:
    """
    Try to extract a time duration label from the instruction text.
    Supports formats like:
      - "6–8 minutes", "6-8 minutes", "6 to 8 minutes"
      - "8 minutes", "8 mins", "30 sec", "30 seconds"
    Returns a normalized label like "6–8 min" or "30 sec", or None if not found.
    """
    import re

    # Normalize dashes to a simple hyphen for detection
    t = str(text)
    # Pattern: amount (single or range) + unit
    #   amount: "6", "6-8", "6 – 8", "6 to 8"
    amt = r"(?:\d+\s*(?:[-–]\s*\d+|(?:\s+to\s+)\d+)?|\d+)"
    unit = r"(?:minutes?|mins?|seconds?|secs?)"
    pattern = re.compile(rf"({amt})\s*({unit})", re.IGNORECASE)

    m = pattern.search(t)
    if not m:
        return None

    amount_raw = m.group(1)
    unit_raw = m.group(2).lower().strip()

    # Normalize amount: replace " to " or hyphen with en dash
    amount_norm = re.sub(r"\s+to\s+", "–", amount_raw, flags=re.IGNORECASE)
    amount_norm = re.sub(r"\s*-\s*|\s*–\s*", "–", amount_norm)

    # Normalize unit to "min" / "sec"
    if unit_raw.startswith("min"):
        unit_norm = "min"
    else:
        unit_norm = "sec"

    return f"{amount_norm.strip()} {unit_norm}"

def action_prompt(action_text: str, objects_needed: str | None = None) -> str:
    """
    Build the action illustration prompt.
    - action_text: the step instruction text (e.g., "Mix for 6–8 minutes").
    - objects_needed: short description of only the cookware/ingredients needed
      (e.g., "mixing bowl with batter; whisk").
    Adds a clock line if a time duration is found in action_text.
    """
    action_text = str(action_text).strip()
    objects_needed = (objects_needed or "").strip() or "only the cookware and ingredients required for this action"

    time_label = _extract_time_label(action_text)
    if time_label:
        clock_line = f'If the instruction includes a time duration, add a small simple clock icon in the corner of the illustration showing the time label (“{time_label}”).'
    else:
        clock_line = ""

    return GENERATE_ACTION_IMAGE.format(
        ACTION_TEXT=action_text,
        OBJECTS_NEEDED=objects_needed,
        CLOCK_LINE=clock_line
    ).strip()
