// components/StatusDialog.js
import React from "react";
import { Modal, View, Text, Pressable, StyleSheet, Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

const PALETTE = {
  success: { bg: "#ECFDF5", fg: "#065F46", icon: "checkmark-circle" },
  error:   { bg: "#FEF2F2", fg: "#7F1D1D", icon: "close-circle" },
  exists:  { bg: "#FFFBEB", fg: "#78350F", icon: "alert-circle" },
};

export default function StatusDialog({
  visible,
  type = "success", // "success" | "error" | "exists"
  title,
  message,
  primaryLabel = "OK",
  onPrimary = () => {},
  secondaryLabel,
  onSecondary,
  onRequestClose = () => {},
  autoHaptics = true,
}) {
  const theme = PALETTE[type] || PALETTE.success;

  const EMOJI = {
    success: "🎉",
    error: "🛑",
    exists: "📝",
  }[type] || "✨";
  const decoratedTitle = `${EMOJI} ${title || ""}`.trim();

  React.useEffect(() => {
    if (!visible || !autoHaptics) return;
    const fx =
      type === "success" ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : type === "exists" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    // no await – fire & forget
  }, [visible, type, autoHaptics]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onRequestClose}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, Platform.OS === "ios" ? styles.cardIOS : styles.cardAndroid]}>
          <View style={[styles.iconWrap, { backgroundColor: theme.bg }]}>
            <Ionicons name={theme.icon} size={42} color={theme.fg} />
          </View>

          <Text style={[styles.title, { color: theme.fg }]}>{decoratedTitle}</Text>
          {!!message && <Text style={styles.message}>{message}</Text>}

          <View style={styles.actions}>
            {secondaryLabel && onSecondary && (
              <Pressable onPress={onSecondary} style={[styles.btn, styles.btnGhost]}>
                <Text style={[styles.btnGhostText]}>{secondaryLabel}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={onPrimary}
              style={[styles.btn, styles.btnPrimary]}
            >
              <Text style={styles.btnPrimaryText}>{primaryLabel}</Text>
            </Pressable>
          </View>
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
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 20,
    backgroundColor: "#fff",
    padding: 20,
  },
  cardIOS: { shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
  cardAndroid: { elevation: 8 },
  iconWrap: {
    width: 64, height: 64, borderRadius: 16,
    alignItems: "center", justifyContent: "center", alignSelf: "center",
    marginBottom: 12,
  },
  title: {
    fontSize: 20, fontWeight: "700", textAlign: "center", marginBottom: 6,
  },
  message: {
    fontSize: 15, lineHeight: 20, color: "#334155", textAlign: "center",
    marginBottom: 16,
  },
  actions: {
    flexDirection: "row", gap: 12, justifyContent: "center",
  },
  btn: {
    minWidth: 120, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12, alignItems: "center",
  },
  btnPrimary: { backgroundColor: "#111827" },
  btnPrimaryText: { color: "white", fontWeight: "700" },
  btnGhost: { backgroundColor: "transparent" },
  btnGhostText: { color: "#111827", fontWeight: "600" },
});
