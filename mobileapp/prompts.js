const templates = {
  "food.cover": `
High quality studio photo of {dish}, appetizing and realistic.
Shot: overhead, centered composition.
Style: clean, modern food photography for cookbook cover.
Lighting: soft natural daylight with gentle shadows.
Background: neutral matte surface, no clutter.
Food styling: neat plating, vibrant colors.
Depth of field: shallow, with subtle bokeh.
`
};

/** מחליף משתנים {dish} וכו' */
function fill(str, vars = {}) {
  return str.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => vars[key] ?? "");
}

export function renderPrompt(id, vars = {}) {
  const t = templates[id];
  if (!t) throw new Error(`Prompt template not found: ${id}`);
  return fill(t, vars).trim();
}

export const PROMPT_IDS = Object.keys(templates);