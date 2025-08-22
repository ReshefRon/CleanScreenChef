// screens/RecipesScreen.js
import React, { useMemo, useState } from "react";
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
} from "react-native";
import theme from "../theme";
import { loadRecipesList } from "../data";
import RecipeTile from "../components/RecipeTile";

const { width: W, height: H } = Dimensions.get("window");

// פריסת 2 עמודות
const SIDE_PAD = 14;
const COL_GAP = 10;
const ITEM_W = (W - SIDE_PAD * 2 - COL_GAP) / 2;

export default function RecipesScreen({ navigation }) {
  const [tab, setTab] = useState("all"); // 'all' | 'fav'
  const [qTitle, setQTitle] = useState("");
  const [qUser, setQUser] = useState("");
  const [pickedLabels, setPickedLabels] = useState(new Set());
  const [favs, setFavs] = useState(new Set()); // ids
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // טעינה מדורגת
  const [page, setPage] = useState(1);
  const pageSize = 2;
  const initialNumToRender = Math.max(8, Math.ceil((H * 0.55) / 220) * 2);

  // טען רשימה (כולל imageResolved)
  const LIST = useMemo(() => loadRecipesList(), [reloadKey]);

  // כל התגיות
  const allLabels = useMemo(() => {
    const s = new Set();
    LIST.forEach((r) => (r.labels || []).forEach((l) => s.add(l)));
    return Array.from(s).sort();
  }, [LIST]);

  // normalize
  const nl = (s) => String(s ?? "").toLowerCase().trim();

  const filtered = useMemo(() => {
    const t = nl(qTitle);
    const u = nl(qUser);
    const selected = [...pickedLabels].map(nl);

    let out = LIST.filter((r) => {
      const itemLabels = (r.labels || []).map(nl);

      const passTitle = !t || nl(r.title).includes(t);
      const passUser = !u || nl(r.user_name).includes(u);

      // AND על התגיות
      const passLabels =
        selected.length === 0 ||
        selected.every((lbl) => itemLabels.includes(lbl));

      return passTitle && passUser && passLabels;
    });

    if (tab === "fav") out = out.filter((r) => favs.has(r.id));
    out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return out;
  }, [LIST, qTitle, qUser, pickedLabels, tab, favs]);

  const filtersEmpty =
    tab === "all" &&
    qTitle.trim() === "" &&
    qUser.trim() === "" &&
    pickedLabels.size === 0;

  const visible = useMemo(() => {
    if (filtersEmpty) return filtered;
    return filtered.slice(0, page * pageSize);
  }, [filtered, filtersEmpty, page, pageSize]);

  const toggleLabel = (lbl) => {
    const key = nl(lbl);
    const next = new Set(pickedLabels);
    next.has(key) ? next.delete(key) : next.add(key);
    setPickedLabels(next);
    setPage(1);
  };

  const toggleFav = (id) => {
    const next = new Set(favs);
    next.has(id) ? next.delete(id) : next.add(id);
    setFavs(next);
  };

  const renderItem = ({ item }) => (
  <View style={{ width: ITEM_W, marginBottom: 12 }}>
    <RecipeTile
      item={item}
      isFav={favs.has(item.id)}
      onToggleFav={() => toggleFav(item.id)}
      onOpen={() => {
        // כאן תעשה ניווט לפרטי מתכון למשל:
        // navigation.navigate('RecipeDetails', { id: item.id });
      }}
    />
  </View>
);


  const onRefresh = async () => {
    setRefreshing(true);
    setTab("all");
    setQTitle("");
    setQUser("");
    setPickedLabels(new Set());
    setPage(1);
    setReloadKey((k) => k + 1);
    setRefreshing(false);
  };

  return (
    <View style={styles.screen}>
      <FlatList
        data={visible}
        keyExtractor={(it) => String(it.id)}
        renderItem={renderItem}
        numColumns={2}
        columnWrapperStyle={{
          gap: COL_GAP,
          justifyContent: "flex-start",
          paddingHorizontal: SIDE_PAD,
        }}
        contentContainerStyle={{ paddingBottom: 18 }}
        initialNumToRender={initialNumToRender}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (page * pageSize < filtered.length) setPage((p) => p + 1);
        }}
        refreshing={refreshing}
        onRefresh={onRefresh}
        ListEmptyComponent={
          <Text
            style={{
              textAlign: "center",
              color: theme.colors.subtext,
              marginTop: 40,
            }}
          >
            No recipes found.
          </Text>
        }
        ListHeaderComponent={
          <>
            {/* Header */}
              <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.backBtn, styles.headerNudge]}
            accessibilityLabel="Go back"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="arrow-back" size={22} color={theme.colors.primary} />
          </TouchableOpacity>

          <View style={styles.headerNudge}>
            <Text style={styles.headerTitle}>Recipes List</Text>
          </View>

          <TouchableOpacity
            onPress={onRefresh}
            style={[styles.refreshBtn, styles.headerNudge]}
            accessibilityLabel="Refresh recipes"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="refresh" size={20} color={theme.colors.primary} />
          </TouchableOpacity>
        </View>



            {/* Top Tabs (flat with underline) */}
            <View style={styles.tabsBar}>
              <TouchableOpacity
                onPress={() => {
                  setTab("all");
                  setPage(1);
                }}
                style={styles.tabItem}
              >
                <Text
                  style={[
                    styles.tabText,
                    tab === "all" && styles.tabTextActive,
                  ]}
                >
                  Recipe
                </Text>
                {tab === "all" && <View style={styles.tabIndicator} />}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setTab("fav");
                  setPage(1);
                }}
                style={styles.tabItem}
              >
                <Text
                  style={[
                    styles.tabText,
                    tab === "fav" && styles.tabTextActive,
                  ]}
                >
                  Favorites
                </Text>
                {tab === "fav" && <View style={styles.tabIndicator} />}
              </TouchableOpacity>
            </View>

            {/* Filters */}
            <View style={styles.filters}>
              <TextInput
                value={qTitle}
                onChangeText={(v) => {
                  setQTitle(v);
                  setPage(1);
                }}
                placeholder="Search by recipe name"
                style={styles.input}
                placeholderTextColor={theme.colors.subtext}
              />
              <TextInput
                value={qUser}
                onChangeText={(v) => {
                  setQUser(v);
                  setPage(1);
                }}
                placeholder="Search by user"
                style={styles.input}
                placeholderTextColor={theme.colors.subtext}
              />
            </View>

            {/* Label chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.labelsBar}
            >
              {allLabels.map((lbl) => {
                const active = pickedLabels.has(lbl);
                return (
                  <TouchableOpacity
                    key={lbl}
                    onPress={() => toggleLabel(lbl)}
                    style={[
                      styles.labelChip,
                      active && styles.labelChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.labelChipText,
                        active && styles.labelChipTextActive,
                      ]}
                    >
                      {lbl}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        }
      />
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
  headerNudge: {
  transform: [{ translateY: 16 }], // אפשר לשנות ל-2..6 לפי הטעם
},
backBtn: {
  width: 60,
  justifyContent: "center",
  alignItems: "flex-start",
},
refreshBtn: {
  width: 60,
  justifyContent: "center",
  alignItems: "flex-end",
},
  headerTitle: { fontSize: 20, fontWeight: "800", color: theme.colors.text },

  // ===== Tabs (flat underline) =====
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
  tabItem: {
    flex: 1,
    alignItems: "center",
    paddingTop: 8,
  },
  tabText: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.subtext,
  },
  tabTextActive: {
    color: theme.colors.text,
  },
  tabIndicator: {
    marginTop: 6,
    height: 3,
    width: "50%",
    backgroundColor: theme.colors.primary,
    borderRadius: 2,
  },

  // ===== Filters =====
  filters: { paddingHorizontal: 16, gap: 8, paddingBottom: 6 },
  input: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: theme.colors.text,
  },

  // ===== Labels =====
  labelsBar: {
    paddingHorizontal: 14,
    paddingBottom: 6,
    gap: 8,
    minHeight: 40,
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
