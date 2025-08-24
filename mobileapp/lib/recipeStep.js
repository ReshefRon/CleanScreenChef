// lib/recipeStep.js
import { Image as RNImage, Platform, Dimensions } from "react-native";
import Constants from "expo-constants";

/** Compute candidate base URLs for the local dev server (8000). */
export function computeCandidateBases() {
  const envRaw = (process.env.EXPO_PUBLIC_API_BASE || "").trim();
  const envFixed =
    envRaw && Platform.OS === "android" && /(localhost|127\.0\.0\.1)/i.test(envRaw)
      ? envRaw.replace(/(localhost|127\.0\.0\.1)/i, "10.0.2.2")
      : envRaw;

  const hostUri = Constants.expoConfig?.hostUri ?? Constants.manifest?.debuggerHost ?? "";
  const hostIp = hostUri?.split(":")[0] || "";
  const lan = /^\d+\.\d+\.\d+\.\d+$/.test(hostIp) ? `http://${hostIp}:8000` : null;
  const auto = Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000";

  return [envFixed, lan, auto, "http://localhost:8000"].filter(Boolean);
}

export const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

export const ALIASES = {
  sugar: "caster sugar",
  tomatoes: "cherry tomatoes",
  tomato: "cherry tomatoes",
  onion: "red onions",
  "red onion": "red onions",
  chilli: "red chilli",
  chili: "red chilli",
  "coriander leaves": "coriander",
};

export const slugify = (s) =>
  String(s ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function canonName(name) {
  let n = String(name ?? "").toLowerCase().replace("&", "and").replace(/\s+/g, " ").replace(/\.$/, "");
  if (ALIASES[n]) return ALIASES[n];
  if (n.endsWith("s") && ALIASES[n.slice(0, -1)]) return ALIASES[n.slice(0, -1)];
  return n;
}

export async function fetchJsonFromAnyBase(candidateBases, recipeUrl, timeoutMs = 8000) {
  const rel = recipeUrl?.startsWith("/") ? recipeUrl : `/${recipeUrl}`;
  for (const b of candidateBases) {
    try {
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${b}${rel}`, { signal: controller.signal });
      clearTimeout(id);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return { json, base: b };
    } catch {}
  }
  return null;
}

export function toAbs(base, maybeRel) {
  if (!maybeRel) return null;
  return /^https?:\/\//i.test(maybeRel) ? maybeRel : `${base}${maybeRel.startsWith("/") ? "" : "/"}${maybeRel}`;
}

/** Build UI-ready slides from recipe JSON. */
export function buildSlidesFromJson(json, base) {
  const title = json?.title ?? "recipe";
  const recipeSlug = slugify(title);

  // Master ingredients map for quantities
  const master = {};
  for (const ing of json?.ingredients ?? []) {
    master[canonName(ing?.ingredient)] = ing;
  }

  const steps = Array.isArray(json?.directions) ? json.directions : [];
  return steps.map((s, i) => {
    const id = s?.id ?? i + 1;
    const names = s?.ingredients ?? [];
    const tiles = names.map((raw) => {
      const key = canonName(raw);
      const meta = master[key] || {};
      const amount = String(meta.amount ?? "").trim();
      const unit = String(meta.unit ?? "").trim();
      const qty = `${amount} ${unit}`.trim();
      const iconRel = `/static/ingredients/${slugify(meta.ingredient ?? raw)}.png`;
      return {
        name: meta.ingredient ?? raw,
        qty,
        img: toAbs(base, iconRel),
      };
    });

    let imageRel = String(s?.image ?? "").trim();
    if (!imageRel) imageRel = `/static/recipes/${recipeSlug}/step_${id}.png`;
    const imageUri = toAbs(base, imageRel);

    return {
      _id: id,
      text: String(s?.text ?? ""),
      imageUri,
      tiles,
    };
  });
}

/** Warm a list of image URLs (uses RN Image.prefetch so expo-image can benefit from the cache). */
export function prefetchImages(urls = []) {
  urls.filter(Boolean).forEach((u) => RNImage.prefetch?.(u));
}

/** Prefetch neighbors for index N. */
export function prefetchNeighbors(slides, idx) {
  if (!slides?.length) return;
  const next = slides[idx + 1]?.imageUri;
  const prev = slides[idx - 1]?.imageUri;
  prefetchImages([prev, next]);
}
