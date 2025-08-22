// components/RecipeTile.js
import React from "react";
import { View, Text, Image, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import theme from "../theme";

export default function RecipeTile({ item, isFav, onToggleFav, onOpen = () => {} }) {
  const src = item.imageResolved ?? null;
  const labels = Array.isArray(item.labels) ? item.labels : [];

  return (
    <View style={styles.card}>
      <TouchableOpacity onPress={onOpen} activeOpacity={0.8} style={styles.imageWrap}>
  {src ? (
    <Image source={src} style={styles.image} resizeMode="cover" />
  ) : (
    <View style={styles.imageFallback}>
      <Text style={{ color: "#888" }}>No image</Text>
    </View>
  )}

  <TouchableOpacity onPress={onToggleFav} style={styles.heartBtn} hitSlop={10}>
    <Ionicons
      name={isFav ? "heart" : "heart-outline"}
      size={20}
      color={isFav ? theme.colors.primary : "#fff"}
    />
  </TouchableOpacity>
</TouchableOpacity>

      <Text style={styles.title} numberOfLines={1}>{item.title}</Text>

      {labels.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.labelsRow}
        >
          {labels.map((lbl) => (
            <View key={lbl} style={styles.labelChip}>
              <Text style={styles.labelText}>{lbl}</Text>
            </View>
          ))}
        </ScrollView>
      )}

      <Text style={styles.author} numberOfLines={1}>by {item.user_name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.soft,
  },
  imageWrap: { position: "relative", width: "100%", aspectRatio: 1 },
  image: { width: "100%", height: "100%" },
  imageFallback: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eee",
  },
  heartBtn: {
    position: "absolute",
    top: 8, right: 8,
    backgroundColor: "rgba(0,0,0,0.35)",
    width: 30, height: 30, borderRadius: 15,
    alignItems: "center", justifyContent: "center",
  },
  title: { marginTop: 6, marginHorizontal: 10, fontSize: 14, fontWeight: "700", color: theme.colors.text },

  // ישמש כ-contentContainerStyle של ה-ScrollView כדי לסדר את השורה
  labelsRow: {
    flexDirection: "row",
    gap: 6,                   // אם לא נתמך אצלך, הסר והסתמך על marginRight בצ'יפ
    marginHorizontal: 10,
    marginTop: 4,
    // חשוב לא להשתמש ב-wrap כדי לשמור על גלילה אופקית נקייה
    // flexWrap: "nowrap",
  },
  labelChip: {
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999,
    backgroundColor: theme.colors.bgBottom, borderWidth: 1, borderColor: theme.colors.border,
    marginRight: 6,          // גיבוי אם gap לא נתמך
  },
  labelText: { fontSize: 11, color: theme.colors.text },
  author: { marginHorizontal: 10, marginVertical: 6, fontSize: 11, color: theme.colors.subtext },
});
