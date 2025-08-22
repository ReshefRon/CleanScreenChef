// data/index.js
import RECIPES_DB from "./recipes_db.json";
import { resolveAsset } from "./assetsMap";

/** רשימת מתכונים לתצוגה (All/Favourites/חיפוש) */
export function loadRecipesList() {
  return RECIPES_DB.map((r) => {
    const p = r.image_url;

    // 1) אם זה נתיב לוקאלי שמופיע ב-ASSETS (assets/recipes/…/cover.png) -> require(...)
    const local = (typeof p === "string" && p.startsWith("assets/")) ? resolveAsset(p) : null;

    // 2) אם זה URL חיצוני -> { uri: … }
    const remote = (typeof p === "string" && /^https?:\/\//i.test(p)) ? { uri: p } : null;

    return {
      ...r,
      imageResolved: local || remote || null,
    };
  });
}
