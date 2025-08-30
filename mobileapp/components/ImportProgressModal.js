// mobileapp/components/ImportProgressModal.js
import React from "react";
import { Modal, View, Text, ActivityIndicator, TouchableOpacity, ScrollView, StyleSheet } from "react-native";

/**
 * Props:
 *  - visible: boolean
 *  - progress: {
 *      overall: 'running'|'success'|'failed',
 *      message: string,
 *      steps: Array<{ key: string, label: string, status: 'pending'|'running'|'success'|'failed' }>
 *    } | null
 *  - onPrimary?: () => void        // e.g., Back to Home
 *  - onSecondary?: () => void      // e.g., Stay here
 *  - primaryLabel?: string
 *  - secondaryLabel?: string
 *  - onRequestClose?: () => void
 */
export default function ImportProgressModal({
  visible,
  progress,
  onPrimary,
  onSecondary,
  primaryLabel = "Back to Home",
  secondaryLabel = "Stay here",
  onRequestClose,
}) {
  const message = progress?.message ?? "Starting import…";
  const overall = progress?.overall ?? "running";
  const steps = progress?.steps ?? [];

  const renderStatusIcon = (status) => {
    if (status === "running") return <ActivityIndicator size="small" />;
    if (status === "success") return <Text style={styles.icon}>✅</Text>;
    if (status === "failed") return <Text style={styles.icon}>❌</Text>;
    // pending/default
    return <View style={styles.pendingBox} />;
  };

  const isDone = overall === "success" || overall === "failed";

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onRequestClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Cooking your recipe…</Text>
          <Text style={[styles.banner, overall === "failed" && styles.bannerError]}>
            {message}
          </Text>

          <ScrollView style={styles.stepsList} contentContainerStyle={{ paddingVertical: 4 }}>
            {steps.map((s) => (
              <View key={s.key} style={styles.stepRow}>
                <View style={styles.statusIcon}>{renderStatusIcon(s.status)}</View>
                <View style={styles.stepTextWrap}>
                  <Text style={styles.stepLabel}>{s.label}</Text>
                  <Text style={styles.stepSub}>
                    {s.status === "pending" && "Waiting…"}
                    {s.status === "running" && "Working…"}
                    {s.status === "success" && "Done"}
                    {s.status === "failed" && "Failed"}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>

          {/* Footer actions */}
          {isDone ? (
            <View style={styles.actionsRow}>
              <TouchableOpacity style={[styles.btn, styles.primary]} onPress={onPrimary}>
                <Text style={styles.btnText}>🏠 {primaryLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.secondary]} onPress={onSecondary}>
                <Text style={styles.btnText}>{secondaryLabel}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.actionsRow}>
              <TouchableOpacity style={[styles.btn, styles.secondary]} onPress={onRequestClose}>
                <Text style={styles.btnText}>Close</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    padding: 16,
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 16,
    overflow: "hidden",
  },
  title: { fontSize: 18, fontWeight: "700", marginBottom: 8 },
  banner: {
    fontSize: 14,
    marginBottom: 12,
    paddingVertical: 6,
  },
  bannerError: { color: "#c1121f" },
  stepsList: { maxHeight: 280 },
  stepRow: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  statusIcon: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  icon: { fontSize: 18 },
  pendingBox: { width: 18, height: 18, borderRadius: 4, backgroundColor: "#e5e7eb" },
  stepTextWrap: { marginLeft: 8, flex: 1 },
  stepLabel: { fontSize: 14, fontWeight: "600" },
  stepSub: { fontSize: 12, color: "#6b7280" },
  actionsRow: { flexDirection: "row", gap: 10, justifyContent: "flex-end", marginTop: 8 },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10 },
  primary: { backgroundColor: "#111827" },
  secondary: { backgroundColor: "#374151" },
  btnText: { color: "#fff", fontWeight: "600" },
});
