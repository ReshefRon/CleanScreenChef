// components/RecipeTile.js
import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import theme from "../theme";
import RandomLoader from "../components/RandomLoader";

let ExpoImage;
try { ExpoImage = require("expo-image").Image; } catch {}
const FallbackImage = require("react-native").Image;
const Image = ExpoImage ?? FallbackImage;

/**
 * Props:
 * - item: {
 *     id, title, labels[],
 *     imageResolved?,        // preferred absolute source (prepared by the list screen)
 *     image_url?,            // may be absolute (https://) or relative (/static/...)
 *     user_name?
 *   }
 * - isFav: boolean
 * - onToggleFav: () => void
 * - onOpen?: () => void
 * - base?: string            // optional, e.g. "http://10.0.2.2:8000" to resolve /static paths
 */
export default function RecipeTile({ item, isFav, onToggleFav, onOpen, base }) {
  const [imgLoading, setImgLoading] = React.useState(true);

  const src = React.useMemo(() => {
    // 1) prefer prepared absolute source
    if (item?.imageResolved) return item.imageResolved;

    const u = String(item?.image_url || "");
    if (/^https?:\/\//i.test(u)) return { uri: u };

    // 2) allow resolving relative /static/... when a base is provided
    if (base && u.startsWith("/")) return { uri: `${base}${u}` };

    // 3) otherwise, no image -> placeholder
    return null;
  }, [item?.imageResolved, item?.image_url, base]);

  const labels = Array.isArray(item?.labels) ? item.labels : [];

  return (
    <View style={styles.card}>
      {/* Clickable area to open — image only (so it won't interfere with tag scrolling) */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={onOpen}
        style={styles.imageWrap}
        accessibilityRole="button"
        accessibilityLabel={`Open recipe ${item?.title ?? ""}`}
      >
        {src ? (
          <>
            <Image
              source={src}
              style={styles.image}
              {...(ExpoImage
                ? { contentFit: "cover", transition: 150, cachePolicy: "disk" }
                : { resizeMode: "cover" })}
              onLoadEnd={() => setImgLoading(false)}
              onError={() => setImgLoading(false)}
            />
            {imgLoading && (
              <View style={styles.loaderOverlay}>
                <RandomLoader size={48} />
              </View>
            )}
          </>
        ) : (
          <View style={[styles.image, styles.imagePlaceholder]}>
            <Ionicons name="image" size={24} color={theme.colors.subtext} />
          </View>
        )}

        <TouchableOpacity
          onPress={onToggleFav}
          style={styles.heartBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={isFav ? "Remove from favorites" : "Add to favorites"}
        >
          <Ionicons name={isFav ? "heart" : "heart-outline"} size={18} color="#fff" />
        </TouchableOpacity>
      </TouchableOpacity>

      <Text numberOfLines={1} style={styles.title}>
        {item?.title}
      </Text>

      {/* Tags — horizontal scroll so long lists don't get truncated */}
      {labels.length > 0 && (
        <View style={styles.labelsRow}>
          <ScrollRow>
            {labels.map((l, idx) => (
              <View key={`${item?.id}-l-${idx}`} style={styles.labelChip}>
                <Text style={styles.labelText}>{l}</Text>
              </View>
            ))}
          </ScrollRow>
        </View>
      )}

      {item?.user_name ? (
        <Text style={styles.author}>by {item.user_name}</Text>
      ) : null}
    </View>
  );
}

/** Lightweight horizontal row with no scroll indicator (prevents nested scroll jitter) */
function ScrollRow({ children }) {
  const { ScrollView } = require("react-native");
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6, paddingRight: 10 }}
    >
      {children}
    </ScrollView>
  );
}

const R = 16; // Card corner radius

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

  loaderOverlay: {
    position: "absolute",
    left: 0, right: 0, top: 0, bottom: 0,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "transparent",
  },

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
