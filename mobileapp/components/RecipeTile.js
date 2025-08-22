// components/RecipeTile.js
import React from "react";
import { View, Text, Image, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import theme from "../theme";

/**
 * Props:
 * - item: { id, title, labels[], imageResolved? }
 * - isFav: boolean
 * - onToggleFav: () => void
 * - onOpen?: () => void
 */
export default function RecipeTile({ item, isFav, onToggleFav, onOpen }) {
  // תמונה
  const src =
    item.imageResolved
      ? item.imageResolved
      : (typeof item.image_url === "string" && /^https?:\/\//i.test(item.image_url))
        ? { uri: item.image_url }
        : null;

  const labels = Array.isArray(item.labels) ? item.labels : [];

  return (
    <View style={styles.card}>
      {/* אזור לחיץ לפתיחה - רק התמונה (כדי לא להפריע לגלילת התגיות) */}
      <TouchableOpacity activeOpacity={0.85} onPress={onOpen} style={styles.imageWrap}>
        {src ? (
          <Image source={src} style={styles.image} resizeMode="cover" />
        ) : (
          <View style={[styles.image, styles.imagePlaceholder]}>
            <Ionicons name="image" size={24} color={theme.colors.subtext} />
          </View>
        )}
        <TouchableOpacity onPress={onToggleFav} style={styles.heartBtn} hitSlop={8}>
          <Ionicons name={isFav ? "heart" : "heart-outline"} size={18} color="#fff" />
        </TouchableOpacity>
      </TouchableOpacity>

      <Text numberOfLines={1} style={styles.title}>{item.title}</Text>

      {/* תגיות – גלילה אופקית כדי שלא יחתך כשיש הרבה */}
      {labels.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.labelsRow}
        >
          {labels.map((l, idx) => (
            <View key={`${item.id}-l-${idx}`} style={styles.labelChip}>
              <Text style={styles.labelText}>{l}</Text>
            </View>
          ))}
        </ScrollView>
      )}

      {item.user_name ? (
        <Text style={styles.author}>by {item.user_name}</Text>
      ) : null}
    </View>
  );
}

const R = 16;

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.bgBottom,
    borderRadius: R,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  imageWrap: { position: "relative" },
  image: { width: "100%", aspectRatio: 1, backgroundColor: "#eee" },
  imagePlaceholder: { alignItems: "center", justifyContent: "center" },
  heartBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    backgroundColor: "rgba(0,0,0,0.35)",
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    marginTop: 6,
    marginHorizontal: 10,
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.text,
  },
  labelsRow: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
  },
  labelChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.bgTop,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginRight: 6,
  },
  labelText: { fontSize: 11, color: theme.colors.text },
  author: { marginHorizontal: 10, marginBottom: 8, fontSize: 11, color: theme.colors.subtext },
});
