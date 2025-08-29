// screens/StepScreen.js
// Step viewer: 30/70 layout, manual audio (tap text to play), prefetch neighbors,
// subtle floating nav arrows, elevated bottom counter, and floating back button.
// English-only comments.

import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image as RNImage,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import RandomLoader from "../components/RandomLoader";

import {
  configureAudioOnce,
  playOnce,
  stopAndUnloadCurrent,
  warmNeighbors as warmAudioNeighbors,
  stopAllAudio,
} from "../lib/audio";

let useKeepAwake = () => {};
try { ({ useKeepAwake } = require("expo-keep-awake")); } catch {}

let useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
try { ({ useSafeAreaInsets } = require("react-native-safe-area-context")); } catch {}

let ExpoImage;
try { ExpoImage = require("expo-image").Image; } catch {}
const Image = ExpoImage ?? RNImage;

import {
  computeCandidateBases,
  fetchJsonFromAnyBase,
  buildSlidesFromJson,
  prefetchImages,
  prefetchNeighbors,
} from "../lib/recipeStep";

// Fixed split: 30% (top ingredients), 70% (bottom action+image)
const { width: W, height: H } = Dimensions.get("window");
const H_TOP = Math.round(H * 0.30);
const H_BOTTOM = Math.round(H * 0.70);

// Responsive font helpers
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ACTION_FS = clamp(Math.round(W * 0.052), 18, 26); // ~22–24 on most phones
const QTY_FS = clamp(Math.round(W * 0.038), 14, 18);    // ~15–16 on most phones

export default function StepScreen({ route, navigation }) {
  useKeepAwake?.();
  const insets = useSafeAreaInsets?.() || { top: 0, bottom: 0, left: 0, right: 0 };

  // Expected params: { recipeUrl, title, index }
  const { recipeUrl, title, index = 0 } = route.params || {};

  const [slides, setSlides] = React.useState(null);
  const [idx, setIdx] = React.useState(index);
  const [loading, setLoading] = React.useState(true);

  // Configure audio mode once (respect silent mode; do not auto-play)
  React.useEffect(() => { configureAudioOnce(); }, []);

  // Optional stack header back; feel free to remove if you prefer only the floating back button.
  React.useLayoutEffect(() => {
    navigation.setOptions({
      title: title || "Recipe",
      headerLeft: () => (
        <Pressable onPress={async () => { await stopAndUnloadCurrent(100); navigation.goBack(); }} hitSlop={8}>
          <Text style={{ fontSize: 16 }}>‹ Recipes</Text>
        </Pressable>
      ),
    });
  }, [navigation, title]);

  // Load recipe JSON and build slides; warm first two images
  React.useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      const bases = computeCandidateBases();
      const fetched = await fetchJsonFromAnyBase(bases, String(recipeUrl || ""), 8000);
      if (fetched && mounted) {
        const built = buildSlidesFromJson(fetched.json, fetched.base);
        setSlides(built);
        setLoading(false);
        prefetchImages([built[0]?.imageUri, built[1]?.imageUri]);
      } else if (mounted) {
        setSlides(null);
        setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [recipeUrl]);

  // Clamp index when slides change
  React.useEffect(() => {
    if (!slides) return;
    setIdx((prev) => Math.max(0, Math.min(prev, slides.length - 1)));
  }, [slides]);

  // Prefetch neighbors (images + audio) when index changes
  React.useEffect(() => {
    prefetchNeighbors(slides, idx); // images
    if (slides?.length) {
      const prev = slides[idx - 1]?.audioUri;
      const next = slides[idx + 1]?.audioUri;
      warmAudioNeighbors([prev, next]); // audio
    }
  }, [idx, slides]);

  // Move between steps: stop audio first, then switch index
  const go = async (delta) => {
    await stopAndUnloadCurrent(100);
    setIdx((i) => {
      const n = slides?.length || 1;
      return Math.max(0, Math.min(i + delta, n - 1));
    });
  };

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <RandomLoader size={96} />
      </View>
    );
  }

  if (!slides || !slides.length) {
    return (
      <View style={[styles.page, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
        <Text style={{ textAlign: "center", color: "#666" }}>Recipe data is unavailable.</Text>
      </View>
    );
  }

  const step = slides[idx];
  const isFirst = idx === 0;
  const isLast = idx === slides.length - 1;

  return (
    <View style={[styles.page, { paddingTop: insets.top + 8 }]}>
      {/* Floating back button (top-left, more transparent) */}
      <Pressable
        onPress={async () => { await stopAndUnloadCurrent(100); navigation?.goBack?.(); }}
        accessibilityLabel="Back to recipes"
        hitSlop={10}
        style={({ pressed }) => [
          styles.backFloating,
          { backgroundColor: `rgba(0,0,0,${pressed ? 0.12 : 0.08})`, top: insets.top + 10 },
        ]}
      >
        <Ionicons name="chevron-back" size={20} color="rgba(0,0,0,0.7)" />
      </Pressable>

      {/* Floating nav arrows (hidden on first/last) */}
      {!isFirst && (
        <Pressable
          onPress={() => go(-1)}
          accessibilityLabel="Previous step"
          hitSlop={8}
          style={({ pressed }) => [
            styles.fab,
            styles.fabLeft,
            { backgroundColor: `rgba(0,0,0,${pressed ? 0.16 : 0.10})` },
          ]}
        >
          <Ionicons name="chevron-back" size={20} color="rgba(0,0,0,0.7)" />
        </Pressable>
      )}
      {!isLast && (
        <Pressable
          onPress={() => go(1)}
          accessibilityLabel="Next step"
          hitSlop={8}
          style={({ pressed }) => [
            styles.fab,
            styles.fabRight,
            { backgroundColor: `rgba(0,0,0,${pressed ? 0.16 : 0.10})` },
          ]}
        >
          <Ionicons name="chevron-forward" size={20} color="rgba(0,0,0,0.7)" />
        </Pressable>
      )}

      {/* Top band (30%): ingredients grid; reserve exactly H_TOP */}
      <TopIngredients tiles={step.tiles} height={H_TOP} />

      {/* Bottom band (70%): action text (tap to play) + step image + counter */}
      <View style={[styles.bottomArea, { height: H_BOTTOM }]}>
        <View style={styles.textWrap}>
          <Pressable
            onPress={async () => {
              console.log('PLAY tap, uri=', step?.audioUri);
              if (step?.audioUri) await playOnce(step.audioUri);
            }}
            onLongPress={() => stopAndUnloadCurrent(120)} // optional emergency stop
            hitSlop={8}
          >
            <Text
              style={styles.actionText}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {step.text /* display as-is, including any time wording */}
            </Text>
          </Pressable>
        </View>

        <View style={styles.imageWrap}>
          <Image
            source={{ uri: step.imageUri }}
            style={styles.image}
            {...(ExpoImage
              ? { contentFit: "contain", transition: 150, cachePolicy: "disk" }
              : { resizeMode: "contain" })}
          />
        </View>

        {/* Step counter inside the bottom band, raised above Android system buttons */}
        <View pointerEvents="none" style={[styles.bottomCounter, { bottom: 16 + insets.bottom }]}>
          <Text style={styles.bottomCounterText}>{idx + 1}/{slides.length}</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Ingredients grid (top band).
 * - Keeps total height strictly within `height` (H_TOP), so it never overlaps the bottom band.
 * - Adapts icon height by number of rows (e.g., 4 items -> 2 rows) to prevent overflow.
 */
function TopIngredients({ tiles, height }) {
  const data = Array.isArray(tiles) ? tiles : [];
  if (!data.length) {
    // Preserve 30/70 split even when no ingredients for this step
    return <View style={{ height }} />;
  }

  const GAP_H = 16;   // horizontal gap between columns
  const PAD_H = 16;   // horizontal padding
  const TOP_PAD = 6;  // minor inner margin at the top of the band
  const ROW_GAP = 12; // vertical gap between rows
  const LABEL_H = 18; // estimated label height

  const cols = data.length === 1 ? 1 : 2;
  const colW =
    cols === 1
      ? Math.min(Math.round(W * 0.6), W - 2 * PAD_H)
      : Math.round((W - (cols + 1) * GAP_H) / cols);

  // Build rows of size "cols"
  const rows = [];
  for (let i = 0; i < data.length; i += cols) rows.push(data.slice(i, i + cols));
  const rowCount = rows.length;

  // Compute icon height so all rows + labels + gaps fit within "height"
  const innerH = height - TOP_PAD - (rowCount - 1) * ROW_GAP;
  const availablePerRow = Math.max(1, Math.floor((innerH - rowCount * LABEL_H) / rowCount));
  const iconH = Math.floor(availablePerRow * 0.92); // small visual padding

  return (
    <View style={[styles.topArea, { height }]}>
      <View style={{ paddingTop: TOP_PAD, paddingHorizontal: PAD_H }}>
        {rows.map((row, rIdx) => (
          <View
            key={`row-${rIdx}`}
            style={{
              flexDirection: "row",
              justifyContent: cols === 1 ? "center" : "space-between",
              marginBottom: rIdx === rows.length - 1 ? 0 : ROW_GAP,
            }}
          >
            {row.map((t, cIdx) => {
              const key = `${t.name || "ing"}-${rIdx}-${cIdx}`;
              return (
                <View key={key} style={{ width: colW, alignItems: "center" }}>
                  <Image
                    source={{ uri: t.img }}
                    style={{ width: colW, height: iconH }}
                    {...(ExpoImage
                      ? { contentFit: "contain", cachePolicy: "disk" }
                      : { resizeMode: "contain" })}
                  />
                  <Text style={styles.qtyText}>{t.qty}</Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fff" },

  // Top band frame
  topArea: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#eee",
  },
  qtyText: {
    marginTop: 6,
    fontSize: QTY_FS,
    fontWeight: "500",
    color: "#222",
  },

  // Bottom band: text + image + counter
  bottomArea: {
    width: "100%",
    justifyContent: "flex-start",
    paddingHorizontal: 10,
  },
  textWrap: {
    paddingHorizontal: 10,
    marginTop: 10,
    marginBottom: 8, // small gap so text never touches the image
    alignItems: "center",
  },
  actionText: {
    textAlign: "center",
    fontSize: ACTION_FS,
    fontWeight: "600",
    color: "#222",
    lineHeight: Math.round(ACTION_FS * 1.22),
  },
  imageWrap: {
    flex: 1,                 // image fills remaining space after the text
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 44,       // leaves visual space behind the counter
  },
  image: {
    width: "92%",
    height: "100%",
  },

  // Floating nav arrows — small, subtle, vertically centered
  fab: {
    position: "absolute",
    top: "50%",
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
    zIndex: 10,
    elevation: 10,
  },
  fabLeft: { left: 8 },
  fabRight: { right: 8 },

  // Floating back button (top-left)
  backFloating: {
    position: "absolute",
    left: 8,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.08)",
    zIndex: 12,
    elevation: 12,
  },

  // Bottom counter (inside the bottom band)
  bottomCounter: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 5,
  },
  bottomCounterText: {
    fontSize: 16,
    color: "#444",
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.06)",
  },
});
