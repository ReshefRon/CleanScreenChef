#GENERATE_COVER_IMAGE
#GENERATE_ACTION_IMAGE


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