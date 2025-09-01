// mobileapp/components/ImportProgressModal.js
import React from "react";
import { Modal, View, Text, ActivityIndicator, TouchableOpacity, ScrollView, StyleSheet, useWindowDimensions } from "react-native";


// --- Client-only banner mapping (text + icon) ---
const BANNER_TEXTS = {
  running:  "👨‍🍳 Cooking your masterpiece…",
  success:  "🎉 Served hot! Bon appétit.",
  exists409:"🍝 Déjà vu! That dish is already on your shelf.",
  timeout:  "⏰This recipe is taking the scenic route. Let’s try once more!",
  network:  "📡 Lost connection to the kitchen Wi-Fi…",
  generic:  "🥄 Oops… that recipe slipped off the spoon. Give it another go!",
};

function resolveBanner(bannerCode, overall) {
  // Priority: explicit bannerCode → fallback by overall
  if (bannerCode && BANNER_TEXTS[bannerCode]) {
    const icon = BANNER_TEXTS[bannerCode].slice(0, 2).trim();
    return { text: BANNER_TEXTS[bannerCode], icon };
  }
  // Fallback by overall (for backward-compat when bannerCode === null)
  if (overall === "running") return { text: BANNER_TEXTS.running, icon: "👨‍🍳" };
  if (overall === "success") return { text: BANNER_TEXTS.success, icon: "🎉" };
  // failed → generic
  return { text: BANNER_TEXTS.generic, icon: "🥄" };
}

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
 * *  - bannerCode?: 'running'|'success'|'exists409'|'timeout'|'network'|'generic'
 */
export default function ImportProgressModal({
  visible,
  progress,
  onPrimary,
  onSecondary,
  primaryLabel = "Back to Home",
  secondaryLabel = "Stay here",
  onRequestClose,
  bannerCode,
}) {
  const { width, height } = useWindowDimensions();
  const overall = progress?.overall ?? "running";
  // Priority: explicit bannerCode → server error message → progress.message → fallback by overall
  const baseByOverall = resolveBanner(null, overall);
  const serverErr =
    (progress?.error && (progress.error.userMessage || progress.error.message)) || null;
  const bannerText =
    (bannerCode && BANNER_TEXTS[bannerCode]) ||
    serverErr ||
    (typeof progress?.message === "string" ? progress.message : null) ||
    baseByOverall.text;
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
        <View style={[styles.card, { maxWidth: Math.min(width - 24, 820) }]}>
          <Text
            style={styles.title}
            numberOfLines={1}
            ellipsizeMode="tail"
            allowFontScaling={false}        
            maxFontSizeMultiplier={1.0}
          >Cooking your recipe…</Text>
          {/* Banner */}
          <View
            style={[
              styles.bannerWrap,
              overall === "failed" && styles.bannerWrapError,
              overall === "success" && styles.bannerWrapSuccess,
            ]}
          >
            <Text
              style={[
                styles.banner,
                overall === "failed" && styles.bannerError,
                overall === "success" && styles.bannerSuccess
              ]}
              numberOfLines={2}                
              allowFontScaling={false}         
              maxFontSizeMultiplier={1.0}
            >
              {bannerText}
            </Text>
          </View>

          {/* Subtext only when not running to avoid duplication with banner */}
          {overall !== "running" && typeof progress?.message === "string" && !!progress.message ? (
            <Text style={styles.bannerSub} numberOfLines={2} allowFontScaling={false} maxFontSizeMultiplier={1.0}>
              {progress.message}
            </Text>
          ) : null}

          <ScrollView
            style={[styles.stepsList, { maxHeight: Math.min(height * 0.35, 280) }]}  
            contentContainerStyle={{ paddingVertical: 4 }}
          >
            {steps.map((s) => (
              <View key={s.key} style={styles.stepRow}>
                <View style={styles.statusIcon}>{renderStatusIcon(s.status)}</View>
                <View style={styles.stepTextWrap}>
                  <Text style={styles.stepLabel}>{s.label}</Text>
                  <Text style={styles.stepSub}>
                    {s.status === "pending" && "🔮 Waiting in line…"}
                    {s.status === "running" && "👨‍🍳 Cooking…"}
                    {s.status === "success" && "🎉 Done!"}
                    {s.status === "failed" && "🔥 Oops… something burned"}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>

          {/* Footer actions */}
          {isDone ? (
            <View style={[styles.actionsRow, styles.actionsRowCenter]}>
              <TouchableOpacity style={[styles.btn, styles.primary]} onPress={onPrimary}>
                <Text style={styles.btnText}>🏠 {primaryLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.btn, styles.secondary]} onPress={onSecondary}>
                <Text style={styles.btnText}>{secondaryLabel}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.actionsRow, styles.actionsRowEnd]}>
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
  title: {
    fontSize: 18,           
    fontWeight: "700",      
    textAlign: "center",
    marginBottom: 8        
  },
  // Banner container (centered, with subtle background & border)
  bannerWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "#FFF7ED",   // default (running)
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#FED7AA",
    marginBottom: 8 ,
  },
  bannerWrapSuccess: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
  },
  bannerWrapError: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },
  bannerIcon: {
    fontSize: 14,
    marginRight: 8,
  },
  banner: {
    fontSize: 13,           
    fontWeight: "700",
    textAlign: "center",
    letterSpacing: 0.2,
  },
  bannerSub: { fontSize: 12, color: "#6b7280", textAlign: "center", marginTop: 6 },
  bannerError: { color: "#991B1B" },
  bannerSuccess: { color: "#059669" },
  stepsList: {},
  stepRow: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  statusIcon: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  icon: { fontSize: 18 },
  pendingBox: { width: 18, height: 18, borderRadius: 4, backgroundColor: "#e5e7eb" },
  stepTextWrap: { marginLeft: 8, flex: 1 },
  stepLabel: { fontSize: 14, fontWeight: "600" },
  stepSub: { fontSize: 12, color: "#6b7280" },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  actionsRowCenter: { justifyContent: "center" },
  actionsRowEnd:    { justifyContent: "flex-end" },
  btn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10 },
  primary: { backgroundColor: "#111827" },
  secondary: { backgroundColor: "#374151" },
  btnText: { color: "#fff", fontWeight: "600" },
});
