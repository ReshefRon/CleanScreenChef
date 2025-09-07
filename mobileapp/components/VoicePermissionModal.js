// components/VoicePermissionModal.js
// Purpose: A small confirmation modal shown before requesting OS microphone permission.
// Flow:
// - Shown when permission is not granted and the user chooses to enable voice.
// - "Allow" triggers requestPermissionsAsync() in the parent (via onAllow).
// - If OS prompts are permanently blocked (e.g., "Don't ask again"),
//   pass blockedPermanently=true to replace "Allow" with "Open system settings".

import React from "react";
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Platform,
} from "react-native";
import theme from "../theme";

export default function VoicePermissionModal({
  visible,
  blockedPermanently = false, // When true, show "Open system settings" instead of "Allow"
  onCancel,                    // Fired on "Not now"
  onAllow,                     // Fired on "Allow" (parent should call requestPermissionsAsync)
  onOpenSettings,              // Optional; fallback to Linking.openSettings if not provided
}) {

  // When permission prompts are blocked, guide the user straight to OS settings.
  // Otherwise, we show the normal "Allow" confirmation.
  const titleText = blockedPermanently ? "Open app permissions" : "Allow microphone?";
  const bodyText = blockedPermanently
    ? "Microphone permission is currently blocked by the system. Open settings and enable the Microphone for this app."
    : "We’ll ask the system for mic access now.";

  const handleOpenSettings = async () => {
    try {
      if (onOpenSettings) {
        await onOpenSettings();
      } else if (Linking.openSettings) {
        await Linking.openSettings();
      }
    } catch {}
  };

  return (
    <Modal visible={visible} animationType="fade" transparent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{titleText}</Text>
          <Text style={styles.body}>{bodyText}</Text>

          <View style={styles.actions}>
            <TouchableOpacity onPress={onCancel} style={[styles.btn, styles.btnGhost]}>
              <Text style={styles.btnGhostText}>Not now</Text>
            </TouchableOpacity>

            {!blockedPermanently ? (
              <TouchableOpacity onPress={onAllow} style={[styles.btn, styles.btnPrimary]}>
                <Text style={styles.btnPrimaryText}>Allow</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={handleOpenSettings} style={[styles.btn, styles.btnPrimary]}>
                <Text style={styles.btnPrimaryText}>Open system settings</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Optional small hint for Android where prompts can be permanently blocked */}
          {blockedPermanently && Platform.OS === "android" ? (
            <Text style={styles.hint}>
              It looks like microphone prompts are blocked. Open system settings to enable
              the microphone for this app.
            </Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing.md,
  },
  card: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderRadius: theme.radius.xl,
    ...theme.shadow.soft,
  },
  title: { fontSize: 18, fontWeight: "700", color: theme.colors.text },
  body: { color: theme.colors.text, marginTop: theme.spacing.sm, lineHeight: 20 },
  hint: { color: theme.colors.muted, marginTop: theme.spacing.sm, fontSize: 12 },
  actions: {
    flexDirection: "row",
    gap: 12,
    marginTop: theme.spacing.lg,
    justifyContent: "flex-end",
  },
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: theme.radius.lg,
  },
  btnGhost: { backgroundColor: "transparent" },
  btnGhostText: { color: theme.colors.text, fontWeight: "600" },
  btnPrimary: { backgroundColor: theme.colors.primary },
  btnPrimaryText: { color: "#fff", fontWeight: "700" },
});
