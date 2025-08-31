// components/StatusDialog.js
import React from "react";
import { Modal, View, Text, Pressable, StyleSheet, Platform, useWindowDimensions } from "react-native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";

const PALETTE = {
  success: { bg: "#ECFDF5", fg: "#065F46", icon: "checkmark-circle" },
  error:   { bg: "#FEF2F2", fg: "#7F1D1D", icon: "close-circle" },
  warning: { bg: "#FFFBEB", fg: "#65780fff", icon: "alert-circle" },
  exists:  { bg: "#FFFBEB", fg: "#78350F", icon: "alert-circle" },
};

export default function StatusDialog({
  visible,
  type = "success", // "success" | "error" | "warning" | "exists"
  title,
  message,
  primaryLabel = "OK",
  onPrimary = () => {},
  secondaryLabel,
  onSecondary,
  onRequestClose = () => {},
  autoHaptics = true,
}) {
  const { width } = useWindowDimensions();
  const cardMaxWidth = Math.min(Math.max((width ?? 0) - 32, 320), 420);
  const theme = PALETTE[type] || PALETTE.success;

  const EMOJI = {
    success: "🎉",
    error: "🛑",
    warning: "⚠️",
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
        <View
          style={[
            styles.card,
            Platform.OS === "ios" ? styles.cardIOS : styles.cardAndroid,
            { maxWidth: cardMaxWidth } 
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: theme.bg }]}>
            <Ionicons name={theme.icon} size={42} color={theme.fg} />
          </View>

          {!!message && (
            <Text
              style={[styles.messageBig, { color: theme.fg }]}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.9}
              allowFontScaling={false}
              maxFontSizeMultiplier={1.0}
            >
              {message}
            </Text>
          )}
          {!!title && (
            <Text
              style={styles.subtitle}
              numberOfLines={2}
              allowFontScaling={false}
              maxFontSizeMultiplier={1.0}
            >
              {decoratedTitle}
            </Text>
          )}

          <View style={styles.actions}>
            <Pressable
              onPress={onPrimary}
              style={[styles.btn, styles.btnPrimary]}
            >
              <Text style={styles.btnPrimaryText}>{primaryLabel}</Text>
            </Pressable>
            {secondaryLabel && onSecondary && (
              <Pressable onPress={onSecondary} style={[styles.btn, styles.btnGhost]}>
                <Text style={[styles.btnGhostText, { color: theme.fg }]}>{secondaryLabel}</Text>
              </Pressable>
            )}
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
  messageBig: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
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
  btnGhost: {
  backgroundColor: "#F3F4F6",                
  borderWidth: StyleSheet.hairlineWidth, borderColor: "#E5E7EB",
  },
  btnGhostText: { color: "#111827", fontWeight: "600" }, 
});
