// lib/recipeStep.js
// Utilities for fetching recipe JSON, building slide models, and image prefetching.
// English-only comments.

import { Platform } from "react-native";

// ---------- Base URL candidates (single source of truth) ----------
export const computeCandidateBases = () => {
  // Try, in order: explicit env, LAN (if running in Expo dev with a LAN IP), Android emulator, iOS localhost.
  let Constants = {};
  try { Constants = require("expo-constants").default ?? {}; } catch {}

  const envRaw = (process.env.EXPO_PUBLIC_API_BASE || "").trim();
  const envFixed =
    envRaw && Platform.OS === "android" && /(localhost|127\.0\.0\.1)/i.test(envRaw)
      ? envRaw.replace(/(localhost|127\.0\.0\.1)/i, "10.0.2.2")
      : envRaw;

  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.manifest?.debuggerHost ??
    "";
  const hostIp = (hostUri.split?.(":")[0]) || "";
  const lan = /^\d+\.\d+\.\d+\.\d+$/.test(hostIp) ? `http://${hostIp}:8000` : null;

  const emulatorAuto =
    Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000";

  return [envFixed, lan, emulatorAuto, "http://localhost:8000"].filter(Boolean);
};

// ---------- Networking helpers ----------
export async function fetchWithTimeout(url, opts = {}, ms = 8000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (e) {
    clearTimeout(id);
    throw e;
  }
}

export async function fetchJsonFromAnyBase(bases, recipePath, timeoutMs = 8000) {
  const rel = String(recipePath || "");
  for (const base of bases || []) {
    try {
      const url = /^https?:\/\//i.test(rel)
        ? rel
        : `${base}${rel.startsWith("/") ? "" : "/"}${rel}`;
      const res = await fetchWithTimeout(url, {}, timeoutMs);
      if (!res.ok) continue;
      const json = await res.json();
      return { base, json };
    } catch {
      // try next base
    }
  }
  return null;
}

// ---------- Slide building ----------
const RNImage = require("react-native").Image;

const slugifyUnderscore = (s) =>
  String(s || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const toAbs = (base, p) =>
  /^https?:\/\//i.test(p || "") ? p : `${base}${(p || "").startsWith("/") ? "" : "/"}${p}`;

const joinQty = (amount, unit) => {
  const a = String(amount || "").trim();
  const u = String(unit || "").trim();
  if (a && u) return `${a} ${u}`;
  if (a) return a;
  if (u) return u;
  return ""; // empty label allowed
};

// Build ingredient tiles for a specific step from the recipe's master ingredients list
function buildTilesForStep(step, recipeJson, base) {
  const wanted = Array.isArray(step?.ingredients) ? step.ingredients : [];
  if (!wanted.length) return [];

  // map of canonical name -> {amount, unit}
  const master = new Map();
  for (const ing of recipeJson?.ingredients || []) {
    const key = slugifyUnderscore(ing.ingredient || ing.name || "");
    master.set(key, { amount: ing.amount, unit: ing.unit, raw: ing.ingredient || ing.name });
  }

  const tiles = [];
  for (const raw of wanted) {
    const key = slugifyUnderscore(raw);
    const meta = master.get(key) || { amount: "", unit: "", raw };
    const qty = joinQty(meta.amount, meta.unit);
    // Ingredient icon location convention
    const iconRel = `/static/ingredients/${key}.png`;
    const iconUri = toAbs(base, iconRel);
    tiles.push({
      name: meta.raw ?? raw,
      qty,
      img: iconUri,
    });
  }
  return tiles;
}

export function buildSlidesFromJson(json, base, opts = {}) {
  const steps = Array.isArray(json?.directions) ? json.directions : [];
  return steps.map((d) => {
    const imageUri = d.image ? toAbs(base, d.image) : null;
    const audioUri = d.audio ? toAbs(base, d.audio) : null; // expose audio for manual play
    const tiles = buildTilesForStep(d, json, base);
    return {
      id: d.id,
      text: String(d.text || ""),
      imageUri,
      audioUri,
      tiles,
    };
  });
}

// ---------- Image prefetch helpers ----------
export function prefetchImages(uris = []) {
  uris.filter(Boolean).forEach((u) => RNImage.prefetch?.(u));
}

export function prefetchNeighbors(slides, idx) {
  if (!Array.isArray(slides) || slides.length === 0) return;
  const prev = slides[idx - 1]?.imageUri;
  const next = slides[idx + 1]?.imageUri;
  prefetchImages([prev, next]);
}

export default {
  computeCandidateBases,
  fetchWithTimeout,
  fetchJsonFromAnyBase,
  buildSlidesFromJson,
  prefetchImages,
  prefetchNeighbors,
};
