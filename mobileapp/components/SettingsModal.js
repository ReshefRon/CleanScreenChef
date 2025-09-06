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
  Linking,
} from "react-native";
import Slider from "@react-native-community/slider";
import theme from "../theme";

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

  // Toggle handler that requests system permission when turning ON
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
      // OFF just means "do not use mic" app-side; cannot revoke system permission here.
      set("permissions.microphone", false);
    }
  }, [set]);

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
              <Text style={styles.rowTitle}>Microphone</Text>
              <Text style={styles.rowSub}>
                Enable voice control (StepScreen).
                {micGranted
                  ? " (System: granted)"
                  : " (System: not granted)"}
              </Text>
            </View>
            <Switch
              value={!!value?.permissions?.microphone}
              onValueChange={onToggleMic}
            />
          </View>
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
});
