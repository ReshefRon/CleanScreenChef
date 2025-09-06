// components/VoiceNuxModal.js
import React from "react";
import { Modal, View, Text, TouchableOpacity, StyleSheet } from "react-native";
import theme from "../theme";

export default function VoiceNuxModal({
  visible,
  mode = "explain", // "explain" | "info"
  onClose,          // Not now / Got it
  onTurnOnVoice,    // only for "explain"
}) {
  const isInfo = mode === "info";
  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Try hands-free</Text>
          <Text style={styles.body}>
            You can use 4 voice commands on this screen:{"\n"}
            • <Text style={styles.bold}>Play</Text> – read the current step{"\n"}
            • <Text style={styles.bold}>Stop</Text> – stop reading{"\n"}
            • <Text style={styles.bold}>Go back</Text> – previous step{"\n"}
            • <Text style={styles.bold}>Go next</Text> – next step{"\n"}
          </Text>
          {!isInfo && (
            <Text style={styles.caption}>
              We only listen on this screen. No audio is stored.
            </Text>
          )}

          <View style={styles.actions}>
            <TouchableOpacity onPress={onClose} style={[styles.btn, styles.btnGhost]}>
              <Text style={styles.btnGhostText}>{isInfo ? "Got it!" : "Not now"}</Text>
            </TouchableOpacity>

            {!isInfo && (
              <TouchableOpacity onPress={onTurnOnVoice} style={[styles.btn, styles.btnPrimary]}>
                <Text style={styles.btnPrimaryText}>Turn on voice</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    ...theme.shadow.soft,
  },
  title: { fontSize: 20, fontWeight: "700", color: theme.colors.text, textAlign: "center" },
  body: { color: theme.colors.text, marginTop: theme.spacing.md, lineHeight: 20 },
  bold: { fontWeight: "700" },
  caption: { color: theme.colors.muted, marginTop: theme.spacing.sm },
  actions: { flexDirection: "row", gap: 12, marginTop: theme.spacing.lg, justifyContent: "flex-end" },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: theme.radius.lg },
  btnGhost: { backgroundColor: "transparent" },
  btnGhostText: { color: theme.colors.text, fontWeight: "600" },
  btnPrimary: { backgroundColor: theme.colors.primary },
  btnPrimaryText: { color: "#fff", fontWeight: "700" },
});
