// components/SettingsModal.js
import React from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  Pressable,
  FlatList,
  AppState,
  Platform,
  Linking,
} from "react-native";
import Slider from "@react-native-community/slider";
import theme from "../theme";
import { Ionicons } from "@expo/vector-icons";

// Voice permission module (safe optional import)
let ExpoSpeechRecognitionModule = null;
try {
  ({ ExpoSpeechRecognitionModule } = require("expo-speech-recognition"));
} catch {}

const VOICE_OPTIONS = [
  { id: "female_1", label: "Jenny", gender: "female" },
  { id: "female_2", label: "Aria", gender: "female" },
  { id: "male_1", label: "Guy", gender: "male" },
  { id: "male_2", label: "Davis", gender: "male" },
];

export default function SettingsModal({
  visible,
  onClose,
  value,
  onChange,
}) {
  const set = (path, v) => {
    const next = JSON.parse(JSON.stringify(value || {}));
    let ref = next;
    const keys = path.split(".");
    for (let i = 0; i < keys.length - 1; i++) {
      if (!ref[keys[i]]) ref[keys[i]] = {};
      ref = ref[keys[i]];
    }
    ref[keys[keys.length - 1]] = v;
    onChange?.(next);
  };

  // ---------- Microphone permission sync ----------
  // System-level mic permission snapshot (for display / decisions)
  const [micGranted, setMicGranted] = React.useState(false);
  const [showGuide, setShowGuide] = React.useState(false); // controls the instruction modal

  const refreshMicPermission = React.useCallback(async () => {
    try {
      const cur = await ExpoSpeechRecognitionModule?.getPermissionsAsync?.();
      setMicGranted(cur?.status === "granted");
    } catch {
      setMicGranted(false);
    }
  }, []);

  // On modal open and when app returns to foreground, refresh system permission
  React.useEffect(() => {
    let mounted = true;
    if (visible) {
      refreshMicPermission();
    }
    const sub = AppState.addEventListener?.("change", (s) => {
      if (s === "active" && mounted && visible) {
        refreshMicPermission();
      }
    });
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, [visible, refreshMicPermission]);

  // Toggle handler:
  // - Turning ON: request OS mic permission if needed
  // - Turning OFF: disable app-side usage AND (if currently granted by OS) deep-link to Settings
  const onToggleMic = React.useCallback(async (v) => {
    if (v) {
      try {
        const cur = await ExpoSpeechRecognitionModule?.getPermissionsAsync?.();
        if (cur?.status === "granted") {
          set("permissions.microphone", true);
          setMicGranted(true);
          return;
        }
        const res = await ExpoSpeechRecognitionModule?.requestPermissionsAsync?.();
        if (res?.status === "granted") {
          set("permissions.microphone", true);
          setMicGranted(true);
        } else {
          // stay OFF; optionally offer to open system settings
          set("permissions.microphone", false);
          setMicGranted(false);
          // Linking.openSettings?.(); // enable if you want to deep-link to Settings
        }
      } catch {
        set("permissions.microphone", false);
        setMicGranted(false);
      }
    } else {
      // OFF: disable app-side usage immediately
      set("permissions.microphone", false);
      // If the OS permission is currently granted, take the user straight to Settings
      // so they can revoke it. We also rely on AppState 'active' refresh to re-sync state.
      try {
        if (micGranted) {
          await Linking.openSettings?.();
        }
      } catch {}
    }
 }, [set, micGranted, refreshMicPermission]);

 
// Helper: open app settings (works on both iOS & Android)
  const openSettings = React.useCallback(async () => {
    try { await Linking.openSettings?.(); } catch {}
  }, []);

  const renderVoiceOption = ({ item }) => {
    const selected = value?.audio?.voice === item.id;
    return (
      <Pressable
        onPress={() => set("audio.voice", item.id)}
        style={[
          styles.voiceCard,
          selected && { borderColor: theme.colors.primary, borderWidth: 2 },
        ]}
      >
        <View
          style={[
            styles.avatar,
            item.gender === "female"
              ? { backgroundColor: theme.colors.accent }
              : { backgroundColor: theme.colors.primary },
          ]}
        >
          <Text style={styles.avatarGlyph}>
            {item.gender === "female" ? "👩" : "👨"}
          </Text>
        </View>
        <Text style={styles.voiceLabel}>{item.label}</Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Settings</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeGlyph}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Audio */}
          <Text style={styles.section}>Audio</Text>

          <View style={{ height: theme.spacing.sm }} />

          <View style={styles.rowTitleWrap}>
            <Text style={styles.rowTitle}>Voice</Text>
          </View>
          <Text style={[styles.rowSub, styles.voiceSub]}>
            Applies when you create a new recipe. Existing recipes keep their current voice unless regenerated.
          </Text>

          <FlatList
            data={VOICE_OPTIONS}
            keyExtractor={(i) => i.id}
            renderItem={renderVoiceOption}
            numColumns={2}
            columnWrapperStyle={{ gap: theme.spacing.sm }}
            contentContainerStyle={{ gap: theme.spacing.sm }}
            scrollEnabled={false}
          />

          <View style={{ height: theme.spacing.sm }} />

          <Text style={styles.rowTitle}>
            Volume {Math.round((value?.audio?.volume ?? 0.8) * 100)}%
          </Text>
          <Slider
            minimumValue={0}
            maximumValue={1}
            step={0.01}
            value={value?.audio?.volume ?? 0.8}
            onValueChange={(v) => set("audio.volume", v)}
          />

          {/* Permissions */}
          <View style={{ height: theme.spacing.lg }} />
          <Text style={styles.section}>Permissions</Text>

          <View style={styles.row}>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle}>Sound & Media</Text>
              <Text style={styles.rowSub}>
                Allow audio playback and media usage.
              </Text>
            </View>
            <Switch
              value={!!value?.permissions?.soundMedia}
              onValueChange={(v) => set("permissions.soundMedia", v)}
            />
          </View>

          <View style={styles.row}>
            <View style={styles.rowText}>
              <View style={styles.titleWithIcon}>
                <Text style={styles.rowTitle}>Microphone</Text>
                {/* Info icon opens a step-by-step guide for revoking mic permission */}
                {value?.permissions?.microphone ? (
                  <Pressable
                    onPress={() => setShowGuide(true)}
                    hitSlop={8}
                    style={styles.infoIcon}
                    accessibilityLabel="How to revoke microphone permission"
                  >
                    <Ionicons name="information-circle-outline" size={18} color="#666" />
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.rowSub}>Enable voice control (StepScreen).</Text>
              {value?.permissions?.microphone && (
                <Text style={[styles.rowSub, { fontStyle: "italic", color: "#666" }]}>
                  Turning OFF will open system settings to revoke access.
                </Text>
              )}
            </View>
            <Switch
              value={!!value?.permissions?.microphone}
              onValueChange={onToggleMic}
            />
          </View>

          {/* Step-by-step guide modal (shows only when user taps the info icon) */}
          <Modal
            visible={showGuide}
            transparent
            animationType="fade"
            onRequestClose={() => setShowGuide(false)}
          >
            <View style={styles.modalBackdrop}>
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>Revoke Microphone Access</Text>
                <View style={styles.stepItem}>
                  <Text style={styles.stepIndex}>1.</Text>
                  <Text style={styles.stepText}>Enter <Text style={styles.stepStrong}>Permissions</Text></Text>
                </View>
                <View style={styles.stepItem}>
                  <Text style={styles.stepIndex}>2.</Text>
                  <Text style={styles.stepText}>Select <Text style={styles.stepStrong}>Microphone</Text></Text>
                </View>
                <View style={styles.stepItem}>
                  <Text style={styles.stepIndex}>3.</Text>
                  <Text style={styles.stepText}>Choose <Text style={styles.stepStrong}>Don’t allow</Text></Text>
                </View>
                <View style={styles.stepItem}>
                  <Text style={styles.stepIndex}>4.</Text>
                  <Text style={styles.stepText}>Return to the app</Text>
                </View>
                <View style={styles.modalButtons}>
                  <Pressable onPress={() => setShowGuide(false)} style={[styles.btn, styles.btnGhost]}>
                    <Text style={styles.btnGhostText}>Close</Text>
                  </Pressable>
                  <Pressable onPress={openSettings} style={[styles.btn, styles.btnPrimary]}>
                    <Text style={styles.btnPrimaryText}>
                      {Platform.OS === "ios" ? "Open Settings" : "Open App Settings"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </Modal>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    ...theme.shadow.soft,
    maxHeight: "92%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: theme.spacing.sm,
  },
  title: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  closeBtn: {
    position: "absolute",
    right: 0,
    padding: theme.spacing.xs,
  },
  closeGlyph: { fontSize: 20, color: theme.colors.text },
  section: {
    fontSize: 13,
    letterSpacing: 0.5,
    color: theme.colors.muted,
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
    textTransform: "uppercase",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  rowText: { flex: 1 },
  rowTitle: { color: theme.colors.text, fontSize: 16, fontWeight: "600" },
  rowSub: { color: theme.colors.muted, fontSize: 13, marginTop: 2 },
  voiceSub: { marginBottom: theme.spacing.sm },
  voiceCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing.sm,
    borderRadius: theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    padding: theme.spacing.md,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarGlyph: { fontSize: 18 },
  voiceLabel: { color: theme.colors.text, fontWeight: "600" },

  titleWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  infoIcon: {
    paddingLeft: 2,
    paddingVertical: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 12,
    color: "#111",
  },
  stepItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  stepIndex: {
    width: 18,
    textAlign: "right",
    marginRight: 8,
    color: "#666",
  },
  stepText: {
    flex: 1,
    color: "#222",
  },
  stepStrong: {
    fontWeight: "600",
  },
  modalButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 14,
  },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  btnGhost: {
    backgroundColor: "transparent",
  },
  btnGhostText: {
    color: "#444",
    fontWeight: "500",
  },
  btnPrimary: {
    backgroundColor: "#111",
  },
  btnPrimaryText: {
    color: "#fff",
    fontWeight: "600",
  },
});
