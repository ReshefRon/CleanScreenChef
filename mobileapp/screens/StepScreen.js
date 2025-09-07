// screens/StepScreen.js
// Step viewer: 30/70 layout, manual audio (tap text to play), prefetch neighbors,
// subtle floating nav arrows, elevated bottom counter, and floating back button.
// English-only comments.

import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image as RNImage,
  Dimensions,
  Vibration,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import RandomLoader from "../components/RandomLoader";

import VoiceNuxModal from "../components/VoiceNuxModal";
import VoicePermissionModal from "../components/VoicePermissionModal";


import {
  configureAudioOnce,
  playOnce,
  stopAndUnloadCurrent,
  warmNeighbors as warmAudioNeighbors,
  stopAllAudio,
} from "../lib/audio";

let useKeepAwake = () => {};
try { ({ useKeepAwake } = require("expo-keep-awake")); } catch {}

let useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
try { ({ useSafeAreaInsets } = require("react-native-safe-area-context")); } catch {}

let ExpoImage;
try { ExpoImage = require("expo-image").Image; } catch {}
const Image = ExpoImage ?? RNImage;

import {
  computeCandidateBases,
  fetchJsonFromAnyBase,
  buildSlidesFromJson,
  prefetchImages,
  prefetchNeighbors,
} from "../lib/recipeStep";

// ---- Voice recognition (Expo) - safe optional import ----
let ExpoSpeechRecognitionModule = null;
try {
  ({ ExpoSpeechRecognitionModule } = require("expo-speech-recognition"));
} catch {}

import { useFocusEffect } from "@react-navigation/native";

// ===== Session cache (persists across screen mounts, until app reload) =====
const SESSION = {
  nuxShown: false,       // shown either "explain" or "info" once per session
  voiceEnabled: false,   // user's choice to enable voice (session only)
  permGranted: false,    // mic permission status snapshot
};

// Fixed split: 30% (top), 70% (bottom)
const { width: W, height: H } = Dimensions.get("window");
const H_TOP = Math.round(H * 0.30);
const H_BOTTOM = Math.round(H * 0.70);

// Responsive font helpers
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ACTION_FS = clamp(Math.round(W * 0.052), 18, 26);
const QTY_FS = clamp(Math.round(W * 0.038), 14, 18);

// ---- Voice constants/helpers ----
const LOG_TAG = "[StepScreen]";
const DEFAULT_LOCALE = "en-US"; // change to "he-IL" if you want Hebrew
const CMD_DEBOUNCE_MS = 800;
const haptic = () => Vibration.vibrate(15);
const SHOW_STT_DEBUG = false; // debug overlay disabled (hidden while you’re done debugging)

// Normalize phrase
const normalizePhrase = (s) =>
  (s ?? "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Returns canonical command or null.
* While playing → ignore all voice commands (stop is NOT supported by voice).
* When not playing → allow "play", "go back", "go next".
* Canonicals: "play" | "back" | "next"
 */
const commandFromPhrase = (phrase, isPlaying) => {
  const p = normalizePhrase(phrase);
  // During playback we ignore voice commands entirely.
  if (isPlaying) return null;
  if (p === "play") return "play";
  if (p === "go back") return "back";
  if (p === "go next") return "next";
  return null;
};

// Mic permission helpers
const getMicPermission = async () => {
  try {
    if (!ExpoSpeechRecognitionModule) return { granted: false, canAskAgain: true };
    const perm = await ExpoSpeechRecognitionModule.getPermissionsAsync?.();
    return {
      granted: perm?.status === "granted",
      canAskAgain: perm?.canAskAgain ?? true,
    };
  } catch {
    return { granted: false, canAskAgain: true };
  }
};

const requestMicPermission = async () => {
  try {
    if (!ExpoSpeechRecognitionModule) return { granted: false, canAskAgain: true };
    const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync?.();
    // immediately re-check for canAskAgain to know if blocked
    const again = await ExpoSpeechRecognitionModule.getPermissionsAsync?.();
    return {
      granted: res?.status === "granted",
      canAskAgain: again?.canAskAgain ?? true,
    };
  } catch {
    return { granted: false, canAskAgain: true };
  }
};

export default function StepScreen({ route, navigation }) {
  useKeepAwake?.();
  const insets = useSafeAreaInsets?.() || { top: 0, bottom: 0, left: 0, right: 0 };

  const { recipeUrl, title, index = 0 } = route.params || {};

  const [slides, setSlides] = React.useState(null);
  const [idx, setIdx] = React.useState(index);
  const [loading, setLoading] = React.useState(true);

  // Playing state (with ref so listeners see latest)
  const [isPlaying, setIsPlaying] = React.useState(false);
  const isPlayingRef = React.useRef(false);
  React.useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);

  // Voice refs/state
  const lastCmdAtRef = React.useRef(0);
  const subsRef = React.useRef([]);
  const voiceActiveRef = React.useRef(false);
  const handleCommandRef = React.useRef(() => {});
  const [stt, setStt] = React.useState({
    listening: false,
    lastPartial: "",
    lastFinal: "",
    lastCmd: "",
    lastFiltered: "",
  });

  // NUX/Permission modals (session-only; no persistence)
  const [showNux, setShowNux] = React.useState(false);
  const [nuxMode, setNuxMode] = React.useState("explain"); // "explain" | "info"
  const [showPerm, setShowPerm] = React.useState(false);
  const [permBlocked, setPermBlocked] = React.useState(false);

  // Audio config
  React.useEffect(() => { configureAudioOnce(); }, []);

  // Header back
  React.useLayoutEffect(() => {
    navigation.setOptions({
      title: title || "Recipe",
      headerLeft: () => (
        <Pressable
          onPress={async () => { await stopAndUnloadCurrent(100); navigation.goBack(); }}
          hitSlop={8}
        >
          <Text style={{ fontSize: 16 }}>‹ Recipes</Text>
        </Pressable>
      ),
    });
  }, [navigation, title]);

  // Load slides
  React.useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      const bases = computeCandidateBases();
      const fetched = await fetchJsonFromAnyBase(bases, String(recipeUrl || ""), 8000);
      if (fetched && mounted) {
        const built = buildSlidesFromJson(fetched.json, fetched.base);
        setSlides(built);
        setLoading(false);
        prefetchImages([built[0]?.imageUri, built[1]?.imageUri]);
      } else if (mounted) {
        setSlides(null);
        setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [recipeUrl]);

  // Clamp index
  React.useEffect(() => {
    if (!slides) return;
    setIdx((prev) => Math.max(0, Math.min(prev, slides.length - 1)));
  }, [slides]);

  // Prefetch neighbors
  React.useEffect(() => {
    prefetchNeighbors(slides, idx);
    if (slides?.length) {
      const prev = slides[idx - 1]?.audioUri;
      const next = slides[idx + 1]?.audioUri;
      warmAudioNeighbors([prev, next]);
    }
  }, [idx, slides]);

  // Audio helpers
  const step = slides?.[idx];
  const audioUri = step?.audioUri;
  const isFirst = idx === 0;
  const isLast = slides ? idx === slides.length - 1 : true;

  const doPlay = React.useCallback(async () => {
    if (!audioUri || isPlayingRef.current) return;
    try {
      setIsPlaying(true);
      await playOnce(audioUri);
    } catch {} finally {
      setIsPlaying(false);
    }
  }, [audioUri]);

  const doStop = React.useCallback(async () => {
    if (!isPlayingRef.current) return;
    try { await stopAndUnloadCurrent(120); } catch {}
    setIsPlaying(false);
  }, []);

  // Hard stop: used ONLY by long-press (no voice "stop").
  const hardStop = React.useCallback(async () => {
    try { await stopAndUnloadCurrent(0); } catch {}
    try { await stopAllAudio?.(); } catch {}
    setIsPlaying(false);
  }, []);

  const go = React.useCallback(async (delta) => {
    await stopAndUnloadCurrent(100);
    setIsPlaying(false);
    setIdx((i) => {
      const n = slides?.length || 1;
      return Math.max(0, Math.min(i + delta, n - 1));
    });
  }, [slides]);

  // Command handler (debounced; receives canonical commands only)
  const handleCommand = React.useCallback(async (cmdCanonical) => {
    if (!cmdCanonical) return;
    const now = Date.now();

    // Global debounce for voice commands
    if (now - lastCmdAtRef.current < CMD_DEBOUNCE_MS) return;
    lastCmdAtRef.current = now;

    if (cmdCanonical === "next") {
      if (!isLast) {
        await go(1);
        haptic();
        setStt((s) => ({ ...s, lastCmd: "next" }));
      }
      return;
    }
    if (cmdCanonical === "back") {
      if (!isFirst) {
        await go(-1);
        haptic();
        setStt((s) => ({ ...s, lastCmd: "back" }));
      }
      return;
    }
   if (cmdCanonical === "play") { // allowed only when not playing (enforced by commandFromPhrase)
      if (!isPlayingRef.current && audioUri) {
        await doPlay();
        haptic();
        setStt((s) => ({ ...s, lastCmd: "play" }));
      }
      return;
    }
  }, [isFirst, isLast, audioUri, go, doPlay, doStop,hardStop]);

  React.useEffect(() => { handleCommandRef.current = handleCommand; }, [handleCommand]);


  // Start/stop voice
  const startVoice = React.useCallback(async () => {
    if (!ExpoSpeechRecognitionModule || voiceActiveRef.current) return;
    try {
      const perm = await ExpoSpeechRecognitionModule.getPermissionsAsync?.();
      if (perm?.status !== "granted") return;

      // SAFETY: clear previous listeners to avoid duplicate callbacks
      try { subsRef.current.forEach((s) => s?.remove?.()); } catch {}
      subsRef.current = [];
      // SAFETY: always stop() before start(); some engines require a hard reset
      try { ExpoSpeechRecognitionModule.stop?.(); } catch {}

      const subAudioStart = ExpoSpeechRecognitionModule.addListener?.("audiostart", () => {
        setStt((s) => ({ ...s, listening: true }));
      });
      const subAudioEnd = ExpoSpeechRecognitionModule.addListener?.("audioend", () => {
        setStt((s) => ({ ...s, listening: false }));
      });
      const subResult = ExpoSpeechRecognitionModule.addListener?.("result", (evt) => {
        // Extract raw transcript from various shapes (platform differences)
        const raw =
          evt?.results?.[0]?.transcript ??
          evt?.transcript ??
          evt?.value ??
          (Array.isArray(evt?.results) ? evt.results.join(" ") : "");
        const finalish = !!(evt?.isFinal ?? evt?.final ?? evt?.results?.[0]?.isFinal);

        // Normalize → allow-list → canonical command (no voice "stop")
        const canonical = commandFromPhrase(raw, isPlayingRef.current);

        // Debug overlay: show partial/final + whether filtered
        if (finalish) {
          setStt((s) => ({
            ...s,
            lastFinal: normalizePhrase(raw),
            lastPartial: "",
            lastCmd: canonical || s.lastCmd,
          }));
          if (canonical) handleCommandRef.current?.(canonical);
        } else {
          setStt((s) => ({
            ...s,
            lastPartial: normalizePhrase(raw),
          }));
          // Do not dispatch on partial; wait for final to reduce misfires
        }
      });
      const subError = ExpoSpeechRecognitionModule.addListener?.("error", (err) => {
        console.warn(`${LOG_TAG} voice error`, err);
      });
      subsRef.current = [subAudioStart, subAudioEnd, subResult, subError];

      ExpoSpeechRecognitionModule.start?.({
        lang: DEFAULT_LOCALE,
        interimResults: true,
        continuous: true,
      });

      voiceActiveRef.current = true;
      // DEBUG: confirm voice session was started under granted permission
      console.log(`${LOG_TAG} voice started (perm=granted)`);
    } catch (e) {
      console.warn(`${LOG_TAG} startVoice failed`, e);
    }
  }, []);

  const stopVoice = React.useCallback(async () => {
    if (!ExpoSpeechRecognitionModule) return;
    try { ExpoSpeechRecognitionModule.stop?.(); } catch {}
    try { subsRef.current.forEach((s) => s?.remove?.()); } catch {}
    subsRef.current = [];
    voiceActiveRef.current = false;
    setStt((s) => ({ ...s, listening: false }));
  }, []);

  // NUX actions
  const onNuxClose = React.useCallback(() => {
    SESSION.nuxShown = true;
    setShowNux(false);
  }, []);

  const onNuxTurnOnVoice = React.useCallback(async () => {
    // DIRECT PATH: From NUX button straight to OS permission dialog
    // If we can still ask -> request OS dialog immediately.
    // If permission is blocked (cannot ask again) -> show our one modal to guide to Settings.
    try {
      const { granted, canAskAgain } = await getMicPermission();
      if (granted) {
        // already granted – start listening now
        setShowNux(false);
        SESSION.voiceEnabled = true;
        await startVoice();
        return;
      }
      if (canAskAgain) {
        // Trigger the OS dialog right away (skip the secondary modal)
        setShowNux(false);
        const res = await requestMicPermission();
        SESSION.permGranted = res.granted;
        if (res.granted) {
          SESSION.voiceEnabled = true;
          await startVoice();
        } else if (!res.canAskAgain) {
          // user denied and blocked – show guidance modal once
          setPermBlocked(true);
          setShowPerm(true);
          SESSION.voiceEnabled = false;
        }
      } else {
        // Blocked already – only now show our guidance modal (no intermediate prompt)
        setShowNux(false);
        setPermBlocked(true);
        setShowPerm(true);
      }
    } catch {
      setShowNux(false);
    }
  }, [startVoice]);

  // Permission modal actions
  const onPermCancel = React.useCallback(() => {
    setShowPerm(false);
  }, []);

  const onPermAllow = React.useCallback(async () => {
    // When we're in the "blocked permanently" state, tapping Allow should open system Settings directly.
    // This avoids an extra intermediate dialog and takes the user straight to App Settings.
    try {
      await Linking.openSettings?.();
    } catch {}
  }, []);

  // Focus flow — show modals once per session, and auto-start when enabled
  useFocusEffect(
    React.useCallback(() => {
      let cancelled = false;
      (async () => {
        const { granted, canAskAgain } = await getMicPermission();
        if (cancelled) return;

        SESSION.permGranted = granted;

        if (!granted) {
          // If permission not granted — show NUX once per session to explain,
          // then the user can tap "Turn on voice" to open the permission modal.
          if (!SESSION.nuxShown) {
            setNuxMode("explain");
            setShowNux(true);
            return;
          }
          // If already explained this session and still no permission, let user open settings:
          setPermBlocked(!canAskAgain);
          setShowPerm(!canAskAgain); // if blocked, keep modal to point to settings
          return;
        }

      // Permission granted:
        if (!SESSION.nuxShown) {
          // show quick tips once per session (non-blocking)
          setNuxMode("info");
          setShowNux(true);
        }
        // Start listening immediately (keeps the previous "yesterday" behavior)
        await startVoice();
      })();

      return () => {
        cancelled = true;
        stopVoice();
        stopAllAudio?.().catch?.(() => {});
        setIsPlaying(false);
      };
    }, [startVoice, stopVoice])
  );

  // ---------- Renders ----------
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <RandomLoader />
      </View>
    );
  }

  if (!slides || !slides.length) {
    return (
      <View style={[styles.page, { alignItems: "center", justifyContent: "center", padding: 24 }]}>
        <Text style={{ textAlign: "center", color: "#666" }}>Recipe data is unavailable.</Text>
      </View>
    );
  }

  const isFirstStep = isFirst;
  const isLastStep = isLast;

  return (
    <View style={[styles.page, { paddingTop: insets.top + 8 }]}>
      {/* Floating back button */}
      <Pressable
        onPress={async () => { await stopAndUnloadCurrent(100); navigation?.goBack?.(); }}
        accessibilityLabel="Back to recipes"
        hitSlop={10}
        style={({ pressed }) => [
          styles.backFloating,
          { backgroundColor: `rgba(0,0,0,${pressed ? 0.12 : 0.08})`, top: insets.top + 10 },
        ]}
      >
        <Ionicons name="chevron-back" size={20} color="rgba(0,0,0,0.7)" />
      </Pressable>

      {/* Floating nav arrows */}
      {!isFirstStep && (
        <Pressable
          onPress={() => go(-1)}
          accessibilityLabel="Previous step"
          hitSlop={8}
          style={({ pressed }) => [
            styles.fab,
            styles.fabLeft,
            { backgroundColor: `rgba(0,0,0,${pressed ? 0.16 : 0.10})` },
          ]}
        >
          <Ionicons name="chevron-back" size={20} color="rgba(0,0,0,0.7)" />
        </Pressable>
      )}
      {!isLastStep && (
        <Pressable
          onPress={() => go(1)}
          accessibilityLabel="Next step"
          hitSlop={8}
          style={({ pressed }) => [
            styles.fab,
            styles.fabRight,
            { backgroundColor: `rgba(0,0,0,${pressed ? 0.16 : 0.10})` },
          ]}
        >
          <Ionicons name="chevron-forward" size={20} color="rgba(0,0,0,0.7)" />
        </Pressable>
      )}

      {/* Top band */}
      <TopIngredients tiles={step.tiles} height={H_TOP} />

      {/* Bottom band: action text + image + counter */}
      <View style={[styles.bottomArea, { height: H_BOTTOM }]}>
        {/* STT DEBUG OVERLAY (commented out while debugging is paused)
        {SHOW_STT_DEBUG && (
          <View style={[styles.debugOverlay, { top: insets.top + 48 }]}>
            <Text style={styles.debugText}>
              🎙 {stt.listening ? "listening" : "idle"}{stt.lastCmd ? `  → cmd: ${stt.lastCmd}` : ""}
            </Text>
            {!!stt.lastFiltered && (
              <Text style={styles.debugText} numberOfLines={1}>✖ {stt.lastFiltered}</Text>
            )}
            {!!stt.lastPartial && (
              <Text style={styles.debugText} numberOfLines={1}>· partial: {stt.lastPartial}</Text>
            )}
            {!!stt.lastFinal && (
              <Text style={styles.debugText} numberOfLines={1}>✓ final: {stt.lastFinal}</Text>
            )}
          </View>
        )}
        */}

        <View style={styles.textWrap}>
          {/* Long-press is now the ONLY stop mechanism (no voice "stop") */}
          <Pressable onPress={doPlay} onLongPress={hardStop} hitSlop={8}>
            <Text
              style={styles.actionText}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {step.text}
            </Text>
          </Pressable>
        </View>

        <View style={styles.imageWrap}>
          <Image
            source={{ uri: step.imageUri }}
            style={styles.image}
            {...(ExpoImage
              ? { contentFit: "contain", transition: 150, cachePolicy: "disk" }
              : { resizeMode: "contain" })}
          />
        </View>

        {/* Step counter */}
        <View pointerEvents="none" style={[styles.bottomCounter, { bottom: 16 + insets.bottom }]}>
          <Text style={styles.bottomCounterText}>{idx + 1}/{slides.length}</Text>
        </View>
      </View>

      {/* Voice NUX (explain/info) */}
      <VoiceNuxModal
        visible={showNux}
        mode={nuxMode}
        onClose={onNuxClose}
        onTurnOnVoice={onNuxTurnOnVoice}
      />

      {/* Permission modal */}
      <VoicePermissionModal
        visible={showPerm}
        blockedPermanently={permBlocked}
        onCancel={onPermCancel}
        onAllow={onPermAllow}
      />
    </View>
  );
}

/**
 * Ingredients grid (top band).
 */
function TopIngredients({ tiles, height }) {
  const data = Array.isArray(tiles) ? tiles : [];
  if (!data.length) {
    return <View style={{ height }} />;
  }

  const GAP_H = 16;
  const PAD_H = 16;
  const TOP_PAD = 6;
  const ROW_GAP = 12;
  const LABEL_H = 18;

  const cols = data.length === 1 ? 1 : 2;
  const colW =
    cols === 1
      ? Math.min(Math.round(W * 0.6), W - 2 * PAD_H)
      : Math.round((W - (cols + 1) * GAP_H) / cols);

  const rows = [];
  for (let i = 0; i < data.length; i += cols) rows.push(data.slice(i, i + cols));
  const rowCount = rows.length;

  const innerH = height - TOP_PAD - (rowCount - 1) * ROW_GAP;
  const availablePerRow = Math.max(1, Math.floor((innerH - rowCount * LABEL_H) / rowCount));
  const iconH = Math.floor(availablePerRow * 0.92);

  return (
    <View style={[styles.topArea, { height }]}>
      <View style={{ paddingTop: TOP_PAD, paddingHorizontal: PAD_H }}>
        {rows.map((row, rIdx) => (
          <View
            key={`row-${rIdx}`}
            style={{
              flexDirection: "row",
              justifyContent: cols === 1 ? "center" : "space-between",
              marginBottom: rIdx === rows.length - 1 ? 0 : ROW_GAP,
            }}
          >
            {row.map((t, cIdx) => {
              const key = `${t.name || "ing"}-${rIdx}-${cIdx}`;
              return (
                <View key={key} style={{ width: colW, alignItems: "center" }}>
                  <Image
                    source={{ uri: t.img }}
                    style={{ width: colW, height: iconH }}
                    {...(ExpoImage
                      ? { contentFit: "contain", cachePolicy: "disk" }
                      : { resizeMode: "contain" })}
                  />
                  <Text style={styles.qtyText}>{t.qty}</Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fff" },

  topArea: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#eee",
  },
  qtyText: {
    marginTop: 6,
    fontSize: QTY_FS,
    fontWeight: "500",
    color: "#222",
  },

  bottomArea: {
    width: "100%",
    justifyContent: "flex-start",
    paddingHorizontal: 10,
  },
  textWrap: {
    paddingHorizontal: 10,
    marginTop: 10,
    marginBottom: 8,
    alignItems: "center",
  },
  actionText: {
    textAlign: "center",
    fontSize: ACTION_FS,
    fontWeight: "600",
    color: "#222",
    lineHeight: Math.round(ACTION_FS * 1.22),
  },
  imageWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 44,
  },
  image: {
    width: "92%",
    height: "100%",
  },

  fab: {
    position: "absolute",
    top: "50%",
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
    zIndex: 10,
    elevation: 10,
  },
  fabLeft: { left: 8 },
  fabRight: { right: 8 },

  backFloating: {
    position: "absolute",
    left: 8,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.08)",
    zIndex: 12,
    elevation: 12,
  },

  bottomCounter: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 5,
  },
  bottomCounterText: {
    fontSize: 16,
    color: "#444",
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.06)",
  },

  debugOverlay: {
    position: "absolute",
    right: 8,
    zIndex: 20,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    maxWidth: Math.round(W * 0.7),
  },
  debugText: { color: "#fff", fontSize: 12 },
});
