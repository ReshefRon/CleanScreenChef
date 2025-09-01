// components/RandomLoader.js
import React from "react";
import { View, StyleSheet, Image as RNImage } from "react-native";
let ExpoImage;
try { ExpoImage = require("expo-image").Image; } catch {}
const Img = ExpoImage ?? RNImage;

// IMPORTANT: Metro needs static requires (no dynamic paths)
export const LOADER_SOURCES = [
  require("../assets/loaders/loader_1.gif"),
  require("../assets/loaders/loader_2.gif"),
  require("../assets/loaders/loader_3.gif"),
  require("../assets/loaders/loader_4.gif"),
  require("../assets/loaders/loader_5.gif"),
];

// Optional: seed support for deterministic choice
export function getRandomLoaderSource(seed) {
  if (typeof seed === "number") {
    const idx = Math.abs(Math.floor(seed)) % LOADER_SOURCES.length;
    return LOADER_SOURCES[idx];
  }
  const i = Math.floor(Math.random() * LOADER_SOURCES.length);
  return LOADER_SOURCES[i];
}

// Centered loader box; `size` is the square side in px
export default function RandomLoader({ size = 128, style }) {
  const [src] = React.useState(() => getRandomLoaderSource());
  return (
    <View style={[styles.wrap, { width: size, height: size }, style]}>
      <Img
        source={src}
        style={{ width: "100%", height: "100%" }}
        {...(ExpoImage ? { contentFit: "contain" } : { resizeMode: "contain" })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
});
