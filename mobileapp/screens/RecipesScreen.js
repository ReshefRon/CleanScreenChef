// mobileapp/screens/RecipesScreen.js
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
  ActivityIndicator,
  Platform,
} from "react-native";
import theme from "../theme";
import RecipeTile from "../components/RecipeTile";
import Constants from "expo-constants";

const CANDIDATE_BASES = (() => {
  const envRaw = process.env.EXPO_PUBLIC_API_BASE?.trim();
  const envFixed =
    envRaw && Platform.OS === "android" && /(localhost|127\.0\.0\.1)/i.test(envRaw)
      ? envRaw.replace(/(localhost|127\.0\.0\.1)/i, "10.0.2.2")
      : envRaw;

  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.manifest?.debuggerHost ??
    "";
  const hostIp = hostUri.split(":")[0];
  const lan = /^\d+\.\d+\.\d+\.\d+$/.test(hostIp) ? `http://${hostIp}:8000` : null;

  const auto =
    Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000";

  return [envFixed, lan, auto, "http://localhost:8000"].filter(Boolean);
})();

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

const { width: W } = Dimensions.get("window");
const GAP = 12;
const COLS = 2;
const ITEM_W = Math.floor((W - GAP * (COLS + 1)) / COLS);

const env = process.env.EXPO_PUBLIC_API_BASE?.trim();
const fixedEnv =
  env && Platform.OS === "android" && /(localhost|127\.0\.0\.1)/i.test(env)
    ? env.replace(/(localhost|127\.0\.0\.1)/i, "10.0.2.2")
    : env;

const hostUri = Constants.expoConfig?.hostUri ?? Constants.manifest?.debuggerHost ?? "";
const hostIp  = hostUri.split(":")[0];
const lan     = /^\d+\.\d+\.\d+\.\d+$/.test(hostIp) ? `http://${hostIp}:8000` : null;

const BASE =
  fixedEnv ||
  lan ||
  (Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000");


// lowercase + underscores בלבד
const slugifyUnderscore = (s) =>
  (s || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")  // כל מה שלא a-z/0-9 נהיה "_"
    .replace(/^_+|_+$/g, "");     // מסיר "_" מיותרים בתחילה/סוף

function resolveCoverUrl(r, base) {
  let p = String(r?.image_url || "").trim();

  // 1) אם אין בכלל image_url -> בונים מנתוני המתכון
  if (!p) {
    const folder =
      (r?.slug && slugifyUnderscore(r.slug)) ||
      slugifyUnderscore(r?.title) ||
      String(r?.id ?? "missing");
    p = `/static/recipes/${folder}/cover.png`;
  }

  // 2) תמיכת עבר: assets/... -> /static/...
  if (p.startsWith("assets/")) p = "/" + p;
  if (p.startsWith("/assets/")) p = p.replace(/^\/assets\//, "/static/");

  // 3) אם מתחיל ב-/recipes/... הוסף prefix ל-static
  if (p.startsWith("recipes/")) p = "/" + p;
  if (p.startsWith("/recipes/")) p = p.replace(/^\/recipes\//, "/static/recipes/");

  // 4) אם זה URL מלא – החזר כמו שהוא
  if (/^https?:\/\//i.test(p)) return p;

  // 5) ודא שמתחיל ב־'/' תמיד
  if (!p.startsWith("/")) p = "/" + p;

  // 6) נרמול שם התיקייה אחרי 'recipes/' ל-lowercase_with_underscores
  //    דוגמה: /static/recipes/Red Curry/cover.webp -> /static/recipes/red_curry/cover.webp
  const parts = p.split("/").filter(Boolean);
  const idxRecipes = parts.indexOf("recipes");
  if (idxRecipes !== -1 && idxRecipes + 1 < parts.length) {
    parts[idxRecipes + 1] = slugifyUnderscore(parts[idxRecipes + 1]);
  }
  p = "/" + parts.join("/");

  // 7) קידוד בטוח ל-URI (אם נשארו תווים מיוחדים)
  return `${base}${encodeURI(p)}`;
}


async function loadRecipesListFromStatic() {
  let lastErr;
  for (const base of CANDIDATE_BASES) {
    try {
      console.log("Trying STATIC:", base);
      const res = await fetchWithTimeout(`${base}/static/data/recipes_db.json`, {}, 5000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = await res.json();
      const mapped = rows.map((r) => ({
        ...r,
        // נטען את תמונת ה-cover מתוך השדה image_url דרך resolveCoverUrl
        imageResolved: { uri: resolveCoverUrl(r, base) },
      }));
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

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const data = await loadRecipesListFromStatic();
        if (mounted) setList(data);
        console.log("Loaded recipes:", data.length, "from", CANDIDATE_BASES[0]);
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
    list.forEach((r) => (r.labels || []).forEach((l) => s.add(String(l))));
    return Array.from(s);
  }, [list]);

  const filtered = useMemo(() => {
  const q = query.trim().toLowerCase();
  const needLabels = pickedLabels.size > 0 ? Array.from(pickedLabels) : null;

  return list.filter((item) => {
    if (activeTab === "favorites" && !favs.has(item.id)) return false;

    if (q) {
      const author = String(item.user_name ?? item.author ?? "");
      const hay = `${item.title || ""} ${author} ${(item.labels || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (needLabels) {
      const labels = new Set((item.labels || []).map(String));
      for (const l of needLabels) if (!labels.has(l)) return false;
    }
    return true;
  });
}, [list, query, pickedLabels, activeTab, favs]);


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

  const renderItem = ({ item }) => (
    <View style={{ width: ITEM_W, marginBottom: GAP }}>
      <RecipeTile
        item={item}
        isFav={favs.has(item.id)}
        onToggleFav={() => toggleFav(item.id)}
        onOpen={() => navigation?.navigate?.("RecipeDetails", { recipeId: item.id })}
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
        {!!(query || pickedLabels.size) && (
          <TouchableOpacity onPress={clearFilters} style={styles.clearBtn}>
            <Ionicons name="close" size={14} color={theme.colors.subtext} />
          </TouchableOpacity>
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
        <ActivityIndicator style={{ marginTop: 24 }} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={{ paddingHorizontal: GAP, gap: GAP }}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: 24 }}
          ListEmptyComponent={<Text style={{ textAlign: "center", color: theme.colors.subtext, marginTop: 24 }}>No recipes found.</Text>}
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
  },
  searchInput: { flex: 1, color: theme.colors.text, paddingVertical: 6 },
  clearBtn: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.bgTop },

  labelsWrap: {
  paddingHorizontal: 14,
  // זה המרווח שמפריד באופן קשיח בין הלייבלים לגריד
  marginBottom: 14,
},
labelsRow: {
  alignItems: "center",   // גובה עקבי בשני הטאבים
  minHeight: 40,          // מונע “נמתח למטה” ב-Favorites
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
