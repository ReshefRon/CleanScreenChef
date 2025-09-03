// components/ComingSoonModal.js
import React from "react";
import { Modal, View, Text, StyleSheet, Dimensions } from "react-native";
import { Image as ExpoImage } from "expo-image";
import PrimaryButton from "./PrimaryButton";
import theme from "../theme";

const { height, width } = Dimensions.get("window");

export default function ComingSoonModal({ visible, onClose }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Coming Soon…</Text>
          <Text style={styles.subtitle}>
            We’re cooking this feature right now. Stay tuned!
          </Text>
          <ExpoImage
            source={require("../assets/comingsoon.gif")}
            style={styles.gif}
            contentFit="contain"
            transition={0}
          />
          <PrimaryButton label="Close" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
  },
  card: {
    backgroundColor: theme.colors.surface,
    width: "92%",
    maxWidth: 520,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    alignItems: "center",
    gap: theme.spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    ...theme.shadow.soft,
    // (ב) raise a bit to avoid Android bottom nav overlap
    marginBottom: 24,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.text,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 13,
    color: theme.colors.muted,
    textAlign: "center",
  },
  gif: {
    width: Math.min(width * 0.8, 320),
    height: Math.min(height * 0.28, 220),
    borderRadius: 12,
  },
});
