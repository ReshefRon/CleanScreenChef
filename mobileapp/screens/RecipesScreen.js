// mobileapp/screens/RecipesScreen.js
// Recipes grid (2 per row), lazy loaded, with filters and favorites.
// Changes in this version:
// - Treat rows as having ONLY `title` (no fallback to `name`).
// - Normalizes labels (array OR object -> array) but never reads `name`.
// - Multi-port base discovery (9000, 8000, 8080) + EXPO_PUBLIC_API_BASE.
// - Robust cover image resolution based on `title` only.

import React, { useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Dimensions,
  ScrollView,
  Platform,
} from "react-native";
import theme from "../theme";
import RecipeTile from "../components/RecipeTile";
import Constants from "expo-constants";
import RandomLoader from "../components/RandomLoader";

const CANDIDATE_BASES = ["http://192.168.1.149:9000"];

// ---------- Fetch with timeout ----------
async function fetchWithTimeout(url, opts = {}, ms = 5000) {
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

// ---------- Layout/grid ----------
const { width: W } = Dimensions.get("window");
const GAP = 12;
const COLS = 2;
const ITEM_W = Math.floor((W - GAP * (COLS + 1)) / COLS);

// Lowercase + underscores only (e.g., "Red Curry" -> "red_curry")
const slugifyUnderscore = (s) =>
  (s || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

// ---------- Helpers to normalize data ----------
function labelsToArray(labels) {
  if (!labels) return [];
  if (Array.isArray(labels)) return labels.map((x) => String(x));
  if (typeof labels === "object") {
    // flatten object-of-arrays into a flat list
    const out = [];
    for (const k of Object.keys(labels)) {
      const v = labels[k];
      if (Array.isArray(v)) out.push(...v.map((x) => String(x)));
    }
    return out;
  }
  return [];
}

// Resolve a cover image URL from the recipe record (based on `title` only).
// Supports:
// - Absolute URLs (returned as-is)
// - "/static/..." paths (normalized and prefixed with base)
// - Legacy "assets/recipes/<folder>/cover.<ext>" (mapped to /static/...)
// - Guessing the folder from title/id when image_url is missing
// Additionally, normalizes the folder after "recipes/" to lowercase_with_underscores.
function resolveCoverUrl(r, base) {
  let p = String(r?.image_url || "").trim();

  // 1) No image_url: build from fields
  if (!p) {
    const folder = slugifyUnderscore(r?.title) || String(r?.id ?? "missing");
    p = `/static/recipes/${folder}/cover.png`;
  }

  // 2) Legacy to /static
  if (p.startsWith("assets/")) p = "/" + p;
  if (p.startsWith("/assets/")) p = p.replace(/^\/assets\//, "/static/");

  // 3) /recipes -> /static/recipes
  if (p.startsWith("recipes/")) p = "/" + p;
  if (p.startsWith("/recipes/")) p = p.replace(/^\/recipes\//, "/static/recipes/");

  // 4) Absolute URL: return as-is
  if (/^https?:\/\//i.test(p)) return p;

  // 5) Ensure leading slash
  if (!p.startsWith("/")) p = "/" + p;

  // 6) Normalize folder after 'recipes/' to lowercase_with_underscores
  const parts = p.split("/").filter(Boolean);
  const idxRecipes = parts.indexOf("recipes");
  if (idxRecipes !== -1 && idxRecipes + 1 < parts.length) {
    parts[idxRecipes + 1] = slugifyUnderscore(parts[idxRecipes + 1]);
  }
  p = "/" + parts.join("/");

  // 7) Safe-encode remaining special chars
  return `${base}${encodeURI(p)}`;
}

async function loadRecipesListFromStatic() {
  let lastErr;
  for (const base of CANDIDATE_BASES) {
    try {
      console.log("Trying STATIC:", base);
      const res = await fetchWithTimeout(`${base}/static/data/recipes_db.json`, {}, 6000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();

      // Normalize shape for UI — use ONLY `title`
      const mapped = rows.map((r) => {
        const title = r.title || ""; // do not fallback to `name`
        const labels = labelsToArray(r.labels); // support array or object
        const imageResolved = { uri: resolveCoverUrl({ ...r, title }, base) };
        return {
          ...r,
          title,
          labels,
          imageResolved,
        };
      });

      console.log("Loaded recipes:", mapped.length, "from", base);
      return mapped;
    } catch (e) {
      lastErr = e;
      console.log("Failed STATIC:", base, String(e));
    }
  }
  throw lastErr || new Error("Failed to fetch /static/data/recipes_db.json");
}

export default function RecipesScreen({ navigation }) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const [query, setQuery] = useState("");
  const [pickedLabels, setPickedLabels] = useState(new Set());
  const [activeTab, setActiveTab] = useState("recipes"); // "recipes" | "favorites"
  const [favs, setFavs] = useState(new Set());
  const [sortMode, setSortMode] = useState("created"); // "created" | "az" | "za"
  const [showSort, setShowSort] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const data = await loadRecipesListFromStatic();
        if (mounted) setList(data);
      } catch (e) {
        console.warn(e);
        if (mounted) setList([]);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  const ALL_LABELS = useMemo(() => {
    const s = new Set();
    list.forEach((r) => labelsToArray(r.labels).forEach((l) => s.add(String(l))));
    return Array.from(s);
  }, [list]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const needLabels = pickedLabels.size > 0 ? Array.from(pickedLabels) : null;

    return list.filter((item) => {
      if (activeTab === "favorites" && !favs.has(item.id)) return false;

      if (q) {
        const author = String(item.user_name ?? item.author ?? "");
        const hay = `${item.title || ""} ${author} ${labelsToArray(item.labels).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (needLabels) {
        const labels = new Set(labelsToArray(item.labels).map(String));
        for (const l of needLabels) if (!labels.has(l)) return false;
      }
      return true;
    });
  }, [list, query, pickedLabels, activeTab, favs]);

  const sorted = useMemo(() => {
    if (sortMode === "created") return filtered;
    const arr = [...filtered];
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    arr.sort((a, b) => collator.compare(String(a.title || ""), String(b.title || "")));
    if (sortMode === "za") arr.reverse();
    return arr;
  }, [filtered, sortMode]);

  const toggleFav = (id) => {
    const next = new Set(favs);
    next.has(id) ? next.delete(id) : next.add(id);
    setFavs(next);
  };

  const toggleLabel = (l) => {
    const next = new Set(pickedLabels);
    next.has(l) ? next.delete(l) : next.add(l);
    setPickedLabels(next);
  };

  const clearFilters = () => {
    setPickedLabels(new Set());
    setQuery("");
  };

  // Navigate immediately, then prefetch in the background
  async function warmAndGo(item, navigation) {
    const path = item.recipe_url || item.recipe; // e.g. "/static/data/recipes/shakshuka.json"

    // 1) jump to StepScreen right away (shows your styled loader)
    navigation?.navigate?.("Step", {
      recipeUrl: path,
      index: 0,
      title: item.title, // only title is used everywhere
    });

    // 2) background prefetch (do not await)
    (async () => {
      try {
        // choose a base that responds
        let chosenBase = null;
        let json = null;
        for (const base of CANDIDATE_BASES) {
          try {
            const rel = path?.startsWith("/") ? path : `/${path}`;
            const res = await fetchWithTimeout(`${base}${rel}`, {}, 6000);
            if (!res.ok) continue;
            json = await res.json();
            chosenBase = base;
            break;
          } catch {}
        }
        // prefetch step 1–2 images
        if (json && chosenBase) {
          const steps = Array.isArray(json.directions) ? json.directions : [];
          const toAbs = (p) =>
            /^https?:\/\//i.test(p) ? p : `${chosenBase}${p.startsWith("/") ? "" : "/"}${p}`;
          const u0 = steps[0]?.image ? toAbs(steps[0].image) : null;
          const u1 = steps[1]?.image ? toAbs(steps[1].image) : null;
          u0 && require("react-native").Image.prefetch?.(u0);
          u1 && require("react-native").Image.prefetch?.(u1);
        }
      } catch {
        // ignore — StepScreen will still fetch on mount
      }
    })();
  }

  const renderItem = ({ item }) => (
    <View style={{ width: ITEM_W, marginBottom: GAP }}>
      <RecipeTile
        item={item}
        isFav={favs.has(item.id)}
        onToggleFav={() => toggleFav(item.id)}
        onOpen={() => warmAndGo(item, navigation)}
      />
    </View>
  );

  return (
    <View style={styles.screen}>
      <View style={[styles.header, styles.headerNudge]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation?.goBack?.()}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Recipes List</Text>
        <TouchableOpacity style={styles.refreshBtn} onPress={() => setReloadKey((x) => x + 1)}>
          <Ionicons name="refresh" size={20} color={theme.colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabsBar}>
        <TouchableOpacity onPress={() => setActiveTab("recipes")} style={styles.tabItem}>
          <Text style={[styles.tabText, activeTab === "recipes" && styles.tabTextActive]}>Recipe</Text>
          {activeTab === "recipes" && <View style={styles.tabIndicator} />}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setActiveTab("favorites")} style={styles.tabItem}>
          <Text style={[styles.tabText, activeTab === "favorites" && styles.tabTextActive]}>Favorites</Text>
          {activeTab === "favorites" && <View style={styles.tabIndicator} />}
        </TouchableOpacity>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color={theme.colors.subtext} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name, author, or tags…"
          placeholderTextColor={theme.colors.subtext}
          style={styles.searchInput}
        />
        <TouchableOpacity
          onPress={() => setShowSort((v) => !v)}
          style={styles.sortBtn}
          accessibilityRole="button"
          accessibilityLabel="Sort recipes"
        >
          <Ionicons name="swap-vertical" size={16} color={theme.colors.text} />
          <Text style={styles.sortBtnText}>
            {sortMode === "created" ? "Last" : sortMode === "az" ? "A–Z" : "Z–A"}
          </Text>
        </TouchableOpacity>
        {!!(query || pickedLabels.size) && (
          <TouchableOpacity onPress={clearFilters} style={styles.clearBtn}>
            <Ionicons name="close" size={14} color={theme.colors.subtext} />
          </TouchableOpacity>
        )}
        {showSort && (
  <View style={styles.sortMenu}>
    <TouchableOpacity
      style={styles.sortMenuItem}
      onPress={() => {
        setSortMode("created");
        setShowSort(false);
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {sortMode === "created" && (
          <Ionicons name="checkmark" size={14} color={theme.colors.text} style={{ marginRight: 6 }} />
        )}
        <Text
          style={[
            styles.sortMenuText,
            sortMode === "created" && styles.sortMenuTextActive,
          ]}
        >
          Last Created
        </Text>
      </View>
    </TouchableOpacity>

    <TouchableOpacity
      style={styles.sortMenuItem}
      onPress={() => {
        setSortMode("az");
        setShowSort(false);
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {sortMode === "az" && (
          <Ionicons name="checkmark" size={14} color={theme.colors.text} style={{ marginRight: 6 }} />
        )}
        <Text style={[styles.sortMenuText, sortMode === "az" && styles.sortMenuTextActive]}>
          A–Z
        </Text>
      </View>
    </TouchableOpacity>

    <TouchableOpacity
      style={styles.sortMenuItem}
      onPress={() => {
        setSortMode("za");
        setShowSort(false);
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {sortMode === "za" && (
          <Ionicons name="checkmark" size={14} color={theme.colors.text} style={{ marginRight: 6 }} />
        )}
        <Text style={[styles.sortMenuText, sortMode === "za" && styles.sortMenuTextActive]}>
          Z–A
        </Text>
      </View>
    </TouchableOpacity>
  </View>
)}

      </View>

      {ALL_LABELS.length > 0 && (
        <View style={styles.labelsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.labelsRow}
          >
            {ALL_LABELS.map((l) => {
              const active = pickedLabels.has(l);
              return (
                <TouchableOpacity
                  key={l}
                  onPress={() => toggleLabel(l)}
                  style={[styles.labelChip, active && styles.labelChipActive]}
                >
                  <Text
                    style={[styles.labelChipText, active && styles.labelChipTextActive]}
                  >
                    {l}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {loading ? (
        <View style={{ alignItems: "center", justifyContent: "center", paddingTop: 24 }}>
          <RandomLoader />
        </View>
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={{ paddingHorizontal: GAP, gap: GAP }}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }}
          ListEmptyComponent={
            <Text style={{ textAlign: "center", color: theme.colors.subtext, marginTop: 24 }}>
              No recipes found.
            </Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bgTop },

  header: {
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 6,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerNudge: { transform: [{ translateY: 4 }] },
  backBtn: { width: 60, paddingVertical: 12, justifyContent: "center" },
  refreshBtn: { width: 60, alignItems: "flex-end", paddingVertical: 12, justifyContent: "center" },
  headerTitle: { fontSize: 20, fontWeight: "800", color: theme.colors.text },

  tabsBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    justifyContent: "space-around",
    alignItems: "flex-end",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
    paddingBottom: 4,
    marginBottom: 8,
  },
  tabItem: { flex: 1, alignItems: "center", paddingTop: 8 },
  tabText: { fontSize: 16, fontWeight: "700", color: theme.colors.subtext },
  tabTextActive: { color: theme.colors.text },
  tabIndicator: { marginTop: 6, height: 3, width: "50%", backgroundColor: theme.colors.primary, borderRadius: 2 },

  searchBox: {
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.bgBottom,
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    position: "relative",
  },
  searchInput: { flex: 1, color: theme.colors.text, paddingVertical: 6 },
  clearBtn: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.bgTop },
  sortBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.bgTop,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  sortBtnText: { fontSize: 12, color: theme.colors.text, fontWeight: "600" },
  sortMenu: {
    position: "absolute",
    top: "100%",
    right: 8,
    marginTop: 6,
    backgroundColor: theme.colors.surface,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    minWidth: 150,
    paddingVertical: 6,
    ...theme.shadow.soft,
    zIndex: 20,
  },
  sortMenuItem: { paddingVertical: 8, paddingHorizontal: 12 },
  sortMenuText: { fontSize: 13, color: theme.colors.text },
  sortMenuTextActive: { fontWeight: "700" },

  labelsWrap: {
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  labelsRow: {
    alignItems: "center",
    minHeight: 40,
    paddingBottom: 6,
  },
  labelChip: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginRight: 8,
  },
  labelChipActive: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  labelChipText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: "600",
  },
  labelChipTextActive: { color: "#fff" },
});
