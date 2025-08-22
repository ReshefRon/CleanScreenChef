// screens/RecipesScreen.js
import React, { useMemo, useState } from "react";
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity,
  FlatList, Dimensions, ScrollView,
} from "react-native";
import theme from "../theme";
// ⬇️ משתמשים בדאטה המקומי (recipes_db.json + assetsMap)
import { loadRecipesList } from "../data";
import RecipeTile from "../components/RecipeTile";

const { width: W, height: H } = Dimensions.get("window");

// פריסת 2 עמודות: חישוב רוחב כרטיס לפי הרווחים של ה-FlatList
const SIDE_PAD = 14;   // כמו ב-columnWrapperStyle
const COL_GAP  = 10;   // כמו ב-columnWrapperStyle
const ITEM_W   = (W - SIDE_PAD * 2 - COL_GAP) / 2;
const nl = (s) => String(s ?? "").toLowerCase().trim();



export default function RecipesScreen({ navigation }) {
  const [tab, setTab] = useState("all"); // 'all' | 'fav'
  const [qTitle, setQTitle] = useState("");
  const [qUser, setQUser] = useState("");
  const [pickedLabels, setPickedLabels] = useState(new Set());
  const [favs, setFavs] = useState(new Set()); // ids
  const [refreshing, setRefreshing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0); // יכריח טעינה מחדש

  // טעינה מדורגת: 2 בכל פעם
  const [page, setPage] = useState(1);
  const pageSize = 2;
  const initialNumToRender = Math.max(8, Math.ceil((H * 0.55) / 220) * 2);

  // טען רשימה מוכנה לרנדר (כולל imageResolved מ-assetsMap)
  const LIST = useMemo(() => loadRecipesList(), [reloadKey]);

  // כל התגיות הזמינות, מתוך הרשימה (עם הגנה למקרה של undefined)
  const allLabels = useMemo(() => {
    const s = new Set();
    LIST.forEach((r) => (r.labels || []).forEach((l) => s.add(l)));
    return Array.from(s).sort();
  }, [LIST]);

  const filtered = useMemo(() => {
  const t = nl(qTitle);
  const u = nl(qUser);

  // הלייבלים שנבחרו – מנורמלים
  const selected = [...pickedLabels].map(nl);

  let out = LIST.filter((r) => {
    const itemLabels = (r.labels || []).map(nl);

    const passTitle = !t || nl(r.title).includes(t);
    const passUser  = !u || nl(r.user_name).includes(u);

    // AND אמיתי: כל התוויות שנבחרו חייבות להיות בפריט
    const passLabels = selected.length === 0
      ? true
      : selected.every((lbl) => itemLabels.includes(lbl));

    return passTitle && passUser && passLabels;
  });

  if (tab === "fav") out = out.filter((r) => favs.has(r.id));

  // recent first
  out.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  return out;
  // שים לב לתלויות: Set-ים עדיף להפוך למחרוזת כדי לא לפספס עדכונים על שינויים פנימיים
}, [
  LIST,
  qTitle,
  qUser,
  tab,
  favs,
  JSON.stringify([...pickedLabels].sort()),
]);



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
    const next = new Set(pickedLabels);
    next.has(lbl) ? next.delete(lbl) : next.add(lbl);
    setPickedLabels(next);
    setPage(1);
  };

  const toggleFav = (id) => {
    const next = new Set(favs);
    next.has(id) ? next.delete(id) : next.add(id);
    setFavs(next);
    // אם תרצה לאפס דף גם במעבר למועדפים:
    // setPage(1);
  };

  const renderItem = ({ item }) => (
  <View style={{ width: ITEM_W, marginBottom: 12 }}>
    <TouchableOpacity onPress={() => {/* navigation.navigate... */}}>
      <RecipeTile
        item={item}
        isFav={favs.has(item.id)}
        onToggleFav={() => toggleFav(item.id)}
      />
    </TouchableOpacity>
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
        columnWrapperStyle={{ gap: COL_GAP, justifyContent: "flex-start", paddingHorizontal: SIDE_PAD }}
        contentContainerStyle={{ paddingBottom: 18 }}
        initialNumToRender={initialNumToRender}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (page * pageSize < filtered.length) setPage((p) => p + 1);
        }}
        refreshing={refreshing}
        onRefresh={onRefresh}
        ListEmptyComponent={
          <Text style={{ textAlign: "center", color: theme.colors.subtext, marginTop: 40 }}>
            No recipes found.
          </Text>
        }
        ListHeaderComponent={
          <>
            {/* Header */}
            <View style={styles.header}>
              <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
                <Text style={{ color: theme.colors.primary, fontWeight: "800" }}>‹ Back</Text>
              </TouchableOpacity>
              <Text style={styles.headerTitle}>Recipes List</Text>
              <TouchableOpacity onPress={onRefresh} style={{ width: 60, alignItems: "flex-end", paddingVertical: 8 }}>
                <Text style={{ color: theme.colors.primary, fontWeight: "700" }}>Refresh</Text>
              </TouchableOpacity>
            </View>

            {/* Tabs (segmented) */}
            <View style={styles.tabs}>
              <Segment label="All" active={tab === "all"} onPress={() => { setTab("all"); setPage(1); }} />
              <Segment label="Favourites" active={tab === "fav"} onPress={() => { setTab("fav"); setPage(1); }} />
            </View>

            {/* Filters */}
            <View style={styles.filters}>
              <TextInput
                value={qTitle}
                onChangeText={(v) => { setQTitle(v); setPage(1); }}
                placeholder="Search by recipe name"
                style={styles.input}
                placeholderTextColor={theme.colors.subtext}
              />
              <TextInput
                value={qUser}
                onChangeText={(v) => { setQUser(v); setPage(1); }}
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
                    style={[styles.labelChip, active && styles.labelChipActive]}
                  >
                    <Text style={[styles.labelChipText, active && styles.labelChipTextActive]}>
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

function Segment({ label, active, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.segment, active && styles.segmentActive]}>
      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.bgTop },

  header: {
    paddingTop: 12, paddingHorizontal: 16, paddingBottom: 6,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
  },
  backBtn: { width: 60, paddingVertical: 8 },
  headerTitle: { fontSize: 20, fontWeight: "800", color: theme.colors.text },

  tabs: { flexDirection: "row", justifyContent: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  segment: {
    paddingVertical: 8, paddingHorizontal: 16, borderRadius: 999,
    backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border,
  },
  segmentActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  segmentText: { color: theme.colors.text, fontWeight: "700" },
  segmentTextActive: { color: "#fff" },

  filters: { paddingHorizontal: 16, gap: 8, paddingBottom: 6 },
  input: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1, borderColor: theme.colors.border,
    borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10,
    color: theme.colors.text,
  },

  labelsBar: { paddingHorizontal: 14, paddingBottom: 6, gap: 8, minHeight: 40 },
  labelChip: {
    paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999,
    backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border,
    marginRight: 8,
  },
  labelChipActive: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  labelChipText: { color: theme.colors.text, fontSize: 12, fontWeight: "600" },
  labelChipTextActive: { color: "#fff" },
});
