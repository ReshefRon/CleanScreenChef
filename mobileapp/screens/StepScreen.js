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
import AsyncStorage from "@react-native-async-storage/async-storage";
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
try {
  ({ useKeepAwake } = require("expo-keep-awake"));
} catch {}

let useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
try {
  ({ useSafeAreaInsets } = require("react-native-safe-area-context"));
} catch {}

let ExpoImage;
try {
  ExpoImage = require("expo-image").Image;
} catch {}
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

// Fixed split: 30% (top ingredients), 70% (bottom action+image)
const { width: W, height: H } = Dimensions.get("window");
const H_TOP = Math.round(H * 0.30);
const H_BOTTOM = Math.round(H * 0.70);

// Responsive font helpers
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ACTION_FS = clamp(Math.round(W * 0.052), 18, 26); // ~22–24 on most phones
const QTY_FS = clamp(Math.round(W * 0.038), 14, 18);    // ~15–16 on most phones

// ---- Voice constants/helpers ----
const LOG_TAG = "[StepScreen]";
const DEFAULT_LOCALE = "en-US";
const CMD_DEBOUNCE_MS = 800;
const haptic = () => Vibration.vibrate(15);
const toCmd = (s) => (s || "").trim().toLowerCase();
const SHOW_STT_DEBUG = true; // set false to hide on-screen STT overlay (dev only)

// Only allow these phrases. While playing -> only "stop".
const normalizePhrase = (s) =>
  (s ?? "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/**
 * Returns canonical command or null.
 * When isPlaying: only "stop" allowed.
 * When !isPlaying: only "play", "go back", "go next" allowed.
 * Canonicals: "play" | "stop" | "back" | "next"
 */
const commandFromPhrase = (phrase, isPlaying) => {
  const p = normalizePhrase(phrase);
  if (isPlaying) {
    return p === "stop" ? "stop" : null;
  } else {
    if (p === "play") return "play";
    if (p === "go back") return "back";
    if (p === "go next") return "next";
    return null;
  }
};

export default function StepScreen({ route, navigation }) {
  useKeepAwake?.();
  const insets = useSafeAreaInsets?.() || { top: 0, bottom: 0, left: 0, right: 0 };

  // Expected params: { recipeUrl, title, index }
  const { recipeUrl, title, index = 0 } = route.params || {};

  const [slides, setSlides] = React.useState(null);
  const [idx, setIdx] = React.useState(index);
  const [loading, setLoading] = React.useState(true);

  // Track playing state so voice "play"/"stop" behaves nicely too
  const [isPlaying, setIsPlaying] = React.useState(false);
  const isPlayingRef = React.useRef(false);
  React.useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Voice refs & state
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

  // User preference & NUX/permission
  const [voiceEnabled, setVoiceEnabled] = React.useState(false);
  const [voiceNuxSeen, setVoiceNuxSeen] = React.useState(false);
  const [showNux, setShowNux] = React.useState(false);
  const [nuxMode, setNuxMode] = React.useState("explain"); // "explain" | "info"
  const [showPerm, setShowPerm] = React.useState(false);
  const [permBlocked, setPermBlocked] = React.useState(false);

  // Configure audio mode once (respect silent mode; do not auto-play)
  React.useEffect(() => {
    configureAudioOnce();
  }, []);

  // Optional stack header back
  React.useLayoutEffect(() => {
    navigation.setOptions({
      title: title || "Recipe",
      headerLeft: () => (
        <Pressable
          onPress={async () => {
            await stopAndUnloadCurrent(100);
            navigation.goBack();
          }}
          hitSlop={8}
        >
          <Text style={{ fontSize: 16 }}>‹ Recipes</Text>
        </Pressable>
      ),
    });
  }, [navigation, title]);

  // Load recipe JSON and build slides; warm first two images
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
    return () => {
      mounted = false;
    };
  }, [recipeUrl]);

  // Clamp index when slides change
  React.useEffect(() => {
    if (!slides) return;
    setIdx((prev) => Math.max(0, Math.min(prev, slides.length - 1)));
  }, [slides]);

  // Prefetch neighbors (images + audio) when index changes
  React.useEffect(() => {
    prefetchNeighbors(slides, idx); // images
    if (slides?.length) {
      const prev = slides[idx - 1]?.audioUri;
      const next = slides[idx + 1]?.audioUri;
      warmAudioNeighbors([prev, next]); // audio
    }
  }, [idx, slides]);

  // Audio helpers bound to current step
  const step = slides?.[idx];
  const audioUri = step?.audioUri;
  const isFirst = idx === 0;
  const isLast = slides ? idx === slides.length - 1 : true;

  const doPlay = React.useCallback(async () => {
    if (!audioUri || isPlayingRef.current) return;
    try {
      setIsPlaying(true);
      await playOnce(audioUri);
    } catch (e) {
      // swallow
    } finally {
      setIsPlaying(false);
    }
  }, [audioUri]);

  const doStop = React.useCallback(async () => {
    if (!isPlayingRef.current) return;
    try {
      await stopAndUnloadCurrent(120);
    } catch {}
    setIsPlaying(false);
  }, []);

  // Move between steps: stop audio first, then switch index
  const go = React.useCallback(
    async (delta) => {
      await stopAndUnloadCurrent(100);
      setIsPlaying(false);
      setIdx((i) => {
        const n = slides?.length || 1;
        return Math.max(0, Math.min(i + delta, n - 1));
      });
    },
    [slides]
  );

  // ---- Voice: handle 4 commands with debounce ----
  const handleCommand = React.useCallback(
    async (cmdRaw) => {
      if (!cmdRaw) return;
      const now = Date.now();
      if (now - lastCmdAtRef.current < CMD_DEBOUNCE_MS) return;
      lastCmdAtRef.current = now;

      const cmd = toCmd(cmdRaw); // expects canonical: "next" | "back" | "play" | "stop"
      if (cmd === "next") {
        if (!isLast) {
          await go(1);
          haptic();
          setStt((s) => ({ ...s, lastCmd: "next" }));
        }
        return;
      }
      if (cmd === "back") {
        if (!isFirst) {
          await go(-1);
          haptic();
          setStt((s) => ({ ...s, lastCmd: "back" }));
        }
        return;
      }
      if (cmd === "play") {
        if (!isPlayingRef.current && audioUri) {
          await doPlay();
          haptic();
          setStt((s) => ({ ...s, lastCmd: "play" }));
        }
        return;
      }
      if (cmd === "stop") {
        if (isPlayingRef.current) {
          await doStop();
          haptic();
          setStt((s) => ({ ...s, lastCmd: "stop" }));
        }
        return;
      }
      // ignore anything else
    },
    [isFirst, isLast, audioUri, go, doPlay, doStop]
  );

  // Always keep a fresh pointer for the listener to call
  React.useEffect(() => {
    handleCommandRef.current = handleCommand;
  }, [handleCommand]);

  // ----- AsyncStorage helpers (inside component) -----
  const AS_KEYS = {
    VOICE_ENABLED: "VOICE_ENABLED", // "1" | "0"
    VOICE_NUX_SEEN: "VOICE_NUX_SEEN", // "1" | "0"
  };

  const readVoiceFlags = React.useCallback(async () => {
    try {
      const entries = await AsyncStorage.multiGet([
        AS_KEYS.VOICE_ENABLED,
        AS_KEYS.VOICE_NUX_SEEN,
      ]);
      const map = Object.fromEntries(entries || []);
      return {
        voiceEnabled: map[AS_KEYS.VOICE_ENABLED] === "1",
        voiceNuxSeen: map[AS_KEYS.VOICE_NUX_SEEN] === "1",
      };
    } catch {
      return { voiceEnabled: false, voiceNuxSeen: false };
    }
  }, []);

  const setVoiceEnabledFlag = React.useCallback(async (on) => {
    setVoiceEnabled(!!on);
    try {
      await AsyncStorage.setItem(AS_KEYS.VOICE_ENABLED, on ? "1" : "0");
    } catch {}
  }, []);

  const markNuxSeen = React.useCallback(async () => {
    setVoiceNuxSeen(true);
    try {
      await AsyncStorage.setItem(AS_KEYS.VOICE_NUX_SEEN, "1");
    } catch {}
  }, []);

  // ---- Voice lifecycle: start/stop on screen focus ----
  const startVoice = React.useCallback(async () => {
    if (!ExpoSpeechRecognitionModule || voiceActiveRef.current) return;
    try {
      const subAudioStart = ExpoSpeechRecognitionModule.addListener?.(
        "audiostart",
        () => {
          console.log(`${LOG_TAG} audiostart`);
          setStt((s) => ({ ...s, listening: true }));
        }
      );
      const subAudioEnd = ExpoSpeechRecognitionModule.addListener?.(
        "audioend",
        () => {
          console.log(`${LOG_TAG} audioend`);
          setStt((s) => ({ ...s, listening: false }));
        }
      );
      const subResult = ExpoSpeechRecognitionModule.addListener?.(
        "result",
        (evt) => {
          // Raw transcript (partial or final)
          const raw =
            evt?.results?.[0]?.transcript ??
            evt?.transcript ??
            evt?.value ??
            (Array.isArray(evt?.results) ? evt.results.join(" ") : "");
          const phrase = normalizePhrase(raw);
          const isFinal =
            !!(evt?.isFinal ?? evt?.final ?? evt?.results?.[0]?.isFinal);

          // Allow only our 4 phrases based on current playing state
          const canonical = commandFromPhrase(phrase, isPlayingRef.current);
          if (!canonical) {
            setStt((s) => ({
              ...s,
              lastFiltered: "not in allowlist",
              lastPartial: isFinal ? "" : phrase,
            }));
            return;
          }

          // Debug overlay updates
          if (isFinal) {
            setStt((s) => ({
              ...s,
              lastFinal: String(phrase || ""),
              lastPartial: "",
              lastFiltered: "",
            }));
            // Dispatch only on final result
            handleCommandRef.current?.(canonical);
          } else {
            setStt((s) => ({
              ...s,
              lastPartial: String(phrase || ""),
              lastFiltered: "",
            }));
          }
        }
      );
      const subError = ExpoSpeechRecognitionModule.addListener?.(
        "error",
        (err) => {
          console.warn(`${LOG_TAG} voice error`, err);
        }
      );
      subsRef.current = [subAudioStart, subAudioEnd, subResult, subError];

      // Start recognition (should trigger OS mic indicator)
      ExpoSpeechRecognitionModule.start?.({
        lang: DEFAULT_LOCALE,
        interimResults: true,
        continuous: true,
      });

      voiceActiveRef.current = true;
      console.log(`${LOG_TAG} voice started`);
    } catch (e) {
      console.warn(`${LOG_TAG} startVoice failed`, e);
    }
  }, []);

  const stopVoice = React.useCallback(async () => {
    if (!ExpoSpeechRecognitionModule) return;
    try {
      ExpoSpeechRecognitionModule.stop?.();
    } catch {}
    try {
      subsRef.current.forEach((s) => s?.remove?.());
    } catch {}
    subsRef.current = [];
    voiceActiveRef.current = false;
    setStt((s) => ({ ...s, listening: false }));
    console.log(`${LOG_TAG} voice stopped`);
  }, []);

  // Ask via modals rather than auto-prompting
  useFocusEffect(
    React.useCallback(() => {
      let cancelled = false;
      (async () => {
        // 1) load app flags (voiceEnabled/voiceNuxSeen)
        const flags = await readVoiceFlags();
        if (cancelled) return;
        setVoiceEnabled(flags.voiceEnabled);
        setVoiceNuxSeen(flags.voiceNuxSeen);

        // 2) check OS mic permission
        const perm = await ExpoSpeechRecognitionModule?.getPermissionsAsync?.();
        if (cancelled) return;
        const granted = perm?.status === "granted";

        if (!granted) {
          // First modal: explain + "Turn on voice"
          setNuxMode("explain");
          setShowNux(true);
          return;
        }

        if (!flags.voiceNuxSeen) {
          // Show tips once when permission already granted
          setNuxMode("info");
          setShowNux(true);
        }

        // Only start listening if user preference is enabled
        if (flags.voiceEnabled && granted) {
          await startVoice();
        }
      })();

      // On blur/unmount: stop recognition and audio (do not change slides)
      return () => {
        cancelled = true;
        stopVoice();
        stopAllAudio?.().catch?.(() => {});
        setIsPlaying(false);
      };
    }, [readVoiceFlags, startVoice, stopVoice])
  );

  // ----- NUX actions -----
  const onNuxClose = React.useCallback(async () => {
    if (nuxMode === "info") await markNuxSeen();
    setShowNux(false);
  }, [nuxMode, markNuxSeen]);

  const onNuxTurnOnVoice = React.useCallback(() => {
    setShowNux(false);
    setPermBlocked(false);
    setShowPerm(true);
  }, []);

  // ----- Permission modal actions -----
  const requestAndStartVoice = React.useCallback(async () => {
    try {
      const cur = await ExpoSpeechRecognitionModule?.getPermissionsAsync?.();
      if (cur?.status === "granted") {
        await setVoiceEnabledFlag(true);
        await markNuxSeen();
        setShowPerm(false);
        setShowNux(false);
        await startVoice();
        return;
      }
      const res = await ExpoSpeechRecognitionModule?.requestPermissionsAsync?.();
      if (res?.status === "granted") {
        await setVoiceEnabledFlag(true);
        await markNuxSeen();
        setShowPerm(false);
        setShowNux(false);
        await startVoice();
      } else {
        const again = await ExpoSpeechRecognitionModule?.getPermissionsAsync?.();
        const canAskAgain = again?.canAskAgain ?? true;
        setPermBlocked(!canAskAgain);
        setShowPerm(!canAskAgain); // keep modal open if blocked, offering system settings
        await setVoiceEnabledFlag(false);
      }
    } catch {
      await setVoiceEnabledFlag(false);
    }
  }, [startVoice, setVoiceEnabledFlag, markNuxSeen]);

  const onPermCancel = React.useCallback(() => {
    setShowPerm(false);
  }, []);
  const onPermAllow = React.useCallback(async () => {
    await requestAndStartVoice();
  }, [requestAndStartVoice]);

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
      <View
        style={[
          styles.page,
          { alignItems: "center", justifyContent: "center", padding: 24 },
        ]}
      >
        <Text style={{ textAlign: "center", color: "#666" }}>
          Recipe data is unavailable.
        </Text>
      </View>
    );
  }

  const isFirstStep = isFirst;
  const isLastStep = isLast;

  return (
    <View style={[styles.page, { paddingTop: insets.top + 8 }]}>
      {/* Floating back button (top-left, more transparent) */}
      <Pressable
        onPress={async () => {
          await stopAndUnloadCurrent(100);
          navigation?.goBack?.();
        }}
        accessibilityLabel="Back to recipes"
        hitSlop={10}
        style={({ pressed }) => [
          styles.backFloating,
          {
            backgroundColor: `rgba(0,0,0,${pressed ? 0.12 : 0.08})`,
            top: insets.top + 10,
          },
        ]}
      >
        <Ionicons name="chevron-back" size={20} color="rgba(0,0,0,0.7)" />
      </Pressable>

      {/* Floating nav arrows (hidden on first/last) */}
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

      {/* Top band (30%): ingredients grid; reserve exactly H_TOP */}
      <TopIngredients tiles={step.tiles} height={H_TOP} />

      {/* Bottom band (70%): action text (tap to play) + step image + counter */}
      <View style={[styles.bottomArea, { height: H_BOTTOM }]}>
        {/* === STT DEBUG OVERLAY (dev) === */}
        {SHOW_STT_DEBUG && (
          <View style={[styles.debugOverlay, { top: insets.top + 48 }]}>
            <Text style={styles.debugText}>
              🎙 {stt.listening ? "listening" : "idle"}
              {stt.lastCmd ? `  → cmd: ${stt.lastCmd}` : ""}
            </Text>
            {stt.lastFiltered ? (
              <Text style={styles.debugText} numberOfLines={1}>
                ✖ {stt.lastFiltered}
              </Text>
            ) : null}
            {stt.lastPartial ? (
              <Text style={styles.debugText} numberOfLines={1}>
                · partial: {stt.lastPartial}
              </Text>
            ) : null}
            {stt.lastFinal ? (
              <Text style={styles.debugText} numberOfLines={1}>
                ✓ final: {stt.lastFinal}
              </Text>
            ) : null}
          </View>
        )}

        <View style={styles.textWrap}>
          <Pressable onPress={doPlay} onLongPress={doStop} hitSlop={8}>
            <Text
              style={styles.actionText}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {step.text /* display as-is, including any time wording */}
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

        {/* Step counter inside the bottom band */}
        <View
          pointerEvents="none"
          style={[styles.bottomCounter, { bottom: 16 + insets.bottom }]}
        >
          <Text style={styles.bottomCounterText}>
            {idx + 1}/{slides.length}
          </Text>
        </View>
      </View>

      {/* Voice NUX (tips) */}
      <VoiceNuxModal
        visible={showNux}
        mode={nuxMode} // "explain" | "info"
        onClose={onNuxClose}
        onTurnOnVoice={onNuxTurnOnVoice}
      />

      {/* Voice permission confirm before OS prompt */}
      <VoicePermissionModal
        visible={showPerm}
        blockedPermanently={permBlocked}
        onCancel={() => setShowPerm(false)}
        onAllow={onPermAllow}
      />
    </View>
  );
}

/**
 * Ingredients grid (top band).
 * - Keeps total height strictly within `height` (H_TOP), so it never overlaps the bottom band.
 * - Adapts icon height by number of rows (e.g., 4 items -> 2 rows) to prevent overflow.
 */
function TopIngredients({ tiles, height }) {
  const data = Array.isArray(tiles) ? tiles : [];
  if (!data.length) {
    // Preserve 30/70 split even when no ingredients for this step
    return <View style={{ height }} />;
  }

  const GAP_H = 16; // horizontal gap between columns
  const PAD_H = 16; // horizontal padding
  const TOP_PAD = 6; // minor inner margin at the top of the band
  const ROW_GAP = 12; // vertical gap between rows
  const LABEL_H = 18; // estimated label height

  const cols = data.length === 1 ? 1 : 2;
  const colW =
    cols === 1
      ? Math.min(Math.round(W * 0.6), W - 2 * PAD_H)
      : Math.round((W - (cols + 1) * GAP_H) / cols);

  // Build rows of size "cols"
  const rows = [];
  for (let i = 0; i < data.length; i += cols) rows.push(data.slice(i, i + cols));
  const rowCount = rows.length;

  // Compute icon height so all rows + labels + gaps fit within "height"
  const innerH = height - TOP_PAD - (rowCount - 1) * ROW_GAP;
  const availablePerRow = Math.max(
    1,
    Math.floor((innerH - rowCount * LABEL_H) / rowCount)
  );
  const iconH = Math.floor(availablePerRow * 0.92); // small visual padding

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

  // Top band frame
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

  // Bottom band: text + image + counter
  bottomArea: {
    width: "100%",
    justifyContent: "flex-start",
    paddingHorizontal: 10,
  },
  textWrap: {
    paddingHorizontal: 10,
    marginTop: 10,
    marginBottom: 8, // small gap so text never touches the image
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
    flex: 1, // image fills remaining space after the text
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 44, // leaves visual space behind the counter
  },
  image: {
    width: "92%",
    height: "100%",
  },

  // Floating nav arrows — small, subtle, vertically centered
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

  // Floating back button (top-left)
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

  // Bottom counter (inside the bottom band)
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

  // STT debug overlay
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
