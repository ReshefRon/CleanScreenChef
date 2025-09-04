// mobileapp/screens/MealDBScreen.js
// Modal-like screen for browsing TheMealDB and creating recipes.
// - Floating "card" UI (nearly full-screen) with dimmed backdrop.
// - Header: Back (webview goBack; hidden on first page), Create (only on recipe page), Exit (close modal).
// - On entering a recipe page: prompt "Create recipe?"; if "No", you can still tap Create later.
// - Uses RandomLoader during initial load and while submitting to backend.
// - Success/exists/error now appear in ImportProgressModal's banner (no separate error dialog).

import React, { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import RandomLoader from "../components/RandomLoader";
import StatusDialog from "../components/StatusDialog";
import theme from "../theme";
import ImportProgressModal from "../components/ImportProgressModal";


const { width, height } = Dimensions.get("window");

// Backend base URL + endpoint (adjust to your environment)
const API_BASE = "http://192.168.1.149:9000";
// If your server routes to a different path, change here:
// Use the multi-step job endpoint
const IMPORT_ENDPOINT = "/api/imports/mealdb/start";

// Detect /meal/{id}-{name}-recipe (name may include special characters)
const MEAL_RE = /^\/meal\/(\d+)-(.+?)-recipe\/?$/i;

function prettyName(slug) {
  try {
    const decoded = decodeURIComponent(slug);
    return decoded.replace(/-/g, " ").replace(/\s+/g, " ").trim();
  } catch {
    return slug;
  }
}

export default function MealDBScreen({ navigation, route }) {
  const webRef = useRef(null);

  // Allows exactly one approved navigation after pressing "No"
const allowNextNavRef = useRef(false);
const approvedUrlRef = useRef(null);

// Holds the pending recipe link info while the dialog is open
const [confirmNav, setConfirmNav] = useState({
  open: false,
  id: null,
  name: "",
  url: "",
});

  const [webUrl, setWebUrl] = useState("https://www.themealdb.com/");
  const [isRecipePage, setIsRecipePage] = useState(false);
  const [currentMeal, setCurrentMeal] = useState(null); // { id, name, url }
  const [canGoBack, setCanGoBack] = useState(false);

  const [initialLoading, setInitialLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);     
  const [progress, setProgress] = useState(null);
  const [bannerCode, setBannerCode] = useState(null); // null | 'running' | 'success' | 'exists409' | 'timeout' | 'network' | 'generic'

  const onPressBack = useCallback(() => {
    if (canGoBack) webRef.current?.goBack();
    else navigation.goBack();
  }, [canGoBack, navigation]);

  const onPressExit = useCallback(() => {
    navigation.goBack();
  }, [navigation]);


  useFocusEffect(
    useCallback(() => {
      // on focus: clear stale approvals
      allowNextNavRef.current = false;
      approvedUrlRef.current = null;

      return () => {
        // on blur/unmount: clear again
        allowNextNavRef.current = false;
        approvedUrlRef.current = null;
      };
    }, [])
  );


  const startProcessing = useCallback(
    async (meal) => {
      if (!meal?.id || !meal?.name) return;
      // Pull the logged-in username from navigation params (set at Login -> Home)
      const username = (route?.params?.authorName && String(route.params.authorName).trim()) || "guest";
      const settings = route?.params?.settings || {};
      if (submitting) return;
      setSubmitting(true);

      try {
        // 1) start the multi-step job
        const res = await fetch(`${API_BASE}${IMPORT_ENDPOINT}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: String(meal.id),
            name: meal.name,
            username,
            // Use Settings passed from Home; keep safe fallbacks
            audio: {
              enabled: settings?.audio?.enabled ?? true,
              voiceId: settings?.audio?.voice ?? "female_1",
              volume: settings?.audio?.volume ?? 0.8,
            },
          }),
        });

        if (res.status === 409) {
          setSubmitting(false);
          setBannerCode("exists409");
          setProgress({ overall: "failed", steps: [] });
          setModalVisible(true);
          return;
        }

        const data = await res.json().catch(() => ({}));
        
        if (res.status !== 202 || !data?.job_id) {
          throw new Error(`Unexpected response: HTTP ${res.status}`);
        }

        const jobId = data.job_id;
        setBannerCode(null); // fallback to overall=running
        setModalVisible(true);
        setProgress(data.progress ?? { overall: "running", message: "Starting import…", steps: [] });

        // 2) poll the status (dynamic window)
        let finished = false;
        let ticks = 0;
        let lastDone = 0;
        let stagnantTicks = 0;
        const BASE_CAP_SEC = 300;   // pre-step6
        const HARD_CAP_SEC = 1500;  // absolute cap ~25m
        while (!finished) {
          await new Promise((r) => setTimeout(r, 1000));
          ticks++;
          const stRes = await fetch(`${API_BASE}/api/imports/mealdb/${jobId}/status`);
          const st = await stRes.json();
          setProgress(st);

          if (st?.overall === "success") {
            finished = true;
            setSubmitting(false);
            setBannerCode("success");
          } else if (st?.overall === "failed") {
            finished = true;
            setSubmitting(false);
            // map server error code -> banner
            const code = (st?.error && st.error.code) || null;
            if (code === "timeout") {
              setBannerCode("timeout");
            } else if (code === "rate_limit") {
              setBannerCode("generic"); // or create a dedicated 'rate_limit' banner if you like
            } else if (st?.status === "already_exists") {
              setBannerCode("exists409");
            } else {
              setBannerCode("generic");
            }
          } else {
            const steps = Array.isArray(st?.steps) ? st.steps : [];
            const imgStep = steps.find(s => s?.key === "generate_images");
            const total = Number.isFinite(imgStep?.total) ? imgStep.total : null;
            const doneCt = Number.isFinite(imgStep?.done) ? imgStep.done : null;
            const dynamicCap = total ? Math.min(HARD_CAP_SEC, Math.max(BASE_CAP_SEC, total * 75 + 120)) : BASE_CAP_SEC;
            const inStep6 = imgStep && imgStep.status === "running";
            if (inStep6) {
              if (Number.isFinite(doneCt)) {
                if (doneCt > lastDone) { lastDone = doneCt; stagnantTicks = 0; } else { stagnantTicks++; }
              }
              const hitHardCap = ticks >= HARD_CAP_SEC;
              const hitDynamicCap = ticks >= dynamicCap && stagnantTicks >= 180; // 3m no movement after cap
              if (hitHardCap || hitDynamicCap) {
                finished = true;
                setSubmitting(false);
                setBannerCode("timeout");
                setProgress({ overall: "failed", steps: [] });
                setModalVisible(true);
              }
            } else {
              if (ticks >= BASE_CAP_SEC) {
                finished = true;
                setSubmitting(false);
                setBannerCode("timeout");
                setProgress({ overall: "failed", steps: [] });
                setModalVisible(true);
              }
            }
          }
        }
      } catch (e) {
        setSubmitting(false);
        setBannerCode("network");
        setProgress({ overall: "failed", steps: [] });
        setModalVisible(true);
      }
    },
    [submitting, navigation]
  );

    const onShouldStart = useCallback((req) => {
      const url = req?.url || "";
      try {
        const u = new URL(url);
        const decodedPath = decodeURI(u.pathname);
        const match = MEAL_RE.exec(decodedPath);

        if (match) {
          // Allow exactly one navigation ONLY for the previously approved URL
          if (allowNextNavRef.current && approvedUrlRef.current === url) {
            allowNextNavRef.current = false;
            approvedUrlRef.current = null;
            return true;
          }

          // Any other case: reset the flag and open the dialog
          allowNextNavRef.current = false;
          approvedUrlRef.current = null;

          const id = match[1];
          const name = prettyName(match[2]);
          setConfirmNav({ open: true, id, name, url });
          return false; // block initial navigation every time
        }
      } catch {
        // parsing failed → allow navigation
      }
      return true; // non-recipe URLs navigate as usual
    }, []);


    const handleNavChange = useCallback(
    (navState) => {
      const url = navState.url || "";
      setWebUrl(url);
      setCanGoBack(!!navState.canGoBack);

      if (initialLoading) setInitialLoading(false);

      try {
        const u = new URL(url);
        const decodedPath = decodeURI(u.pathname);
        const match = MEAL_RE.exec(decodedPath);
        if (match) {
          const id = match[1];
          const name = prettyName(match[2]);
          setIsRecipePage(true);
          setCurrentMeal({ id, name, url });
        } else {
          setIsRecipePage(false);
          setCurrentMeal(null);
        }
      } catch {
        setIsRecipePage(false);
        setCurrentMeal(null);
      }
    },
    [initialLoading]
  );


  // --- UI ---
  return (
  <View style={styles.backdrop}>
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.header}>
        {/* Back: hidden when there's nothing to go back to */}
        {canGoBack ? (
          <Pressable
            onPress={onPressBack}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            accessibilityLabel="Back"
            hitSlop={10}
          >
            <Ionicons name="chevron-back" size={22} color="rgba(0,0,0,0.85)" />
          </Pressable>
        ) : (
          <View style={styles.iconBtnPlaceholder} />
        )}

        {/* Title */}
        <Text numberOfLines={1} style={styles.title}>TheMealDB</Text>

        <View style={styles.rightControls}>
          {/* Create: show only on recipe page; keep it subtle (pill) */}
          {isRecipePage && currentMeal && !submitting ? (
            <Pressable
              onPress={() => startProcessing(currentMeal)}
              style={({ pressed }) => [styles.createPill, pressed && { opacity: 0.85 }]}
              accessibilityLabel="Create recipe"
            >
              <Ionicons
                name="create-outline"
                size={16}
                color="rgba(0,0,0,0.85)"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.createPillText}>Create</Text>
            </Pressable>
          ) : null}

          {/* Exit */}
          <Pressable
            onPress={onPressExit}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            accessibilityLabel="Close"
            hitSlop={10}
          >
            <Ionicons name="close" size={20} color="rgba(0,0,0,0.85)" />
          </Pressable>
        </View>
      </View>

      {/* WebView */}
      <View
        style={{
          flex: 1,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.colors.border,
        }}
      >
        <WebView
          ref={webRef}
          source={{ uri: webUrl }}
          onShouldStartLoadWithRequest={onShouldStart}   // ← intercept recipe clicks
          onNavigationStateChange={handleNavChange}      // keep whatever you already had
          startInLoadingState={false}
        />
      </View>

      {/* Overlay loaders */}
      {initialLoading && (
        <View style={styles.loaderOverlay}>
          <RandomLoader />
        </View>
      )}
      {submitting && (
        <View style={styles.loaderOverlay}>
          <RandomLoader />
        </View>
      )}
    </View>

    {/* Styled status dialog (legacy) — do not show if multi-step modal is open */}
    <StatusDialog
        visible={confirmNav.open && !modalVisible}
        message={`Do you want to create the recipe for “${confirmNav.name}”?`}
        primaryLabel="Yes"
        onPrimary={() => {
          const { id, name } = confirmNav;
          setConfirmNav({ open: false, id: null, name: "", url: "" });
          startProcessing({ id, name }); // YES = צור מתכון
        }}
        secondaryLabel="No"
        onSecondary={() => {
          allowNextNavRef.current = true;
          approvedUrlRef.current = confirmNav.url;
          const target = confirmNav.url;
          setConfirmNav({ open: false, id: null, name: "", url: "" });
          setWebUrl(target);
        }}
        onRequestClose={() => setConfirmNav((s) => ({ ...s, open: false }))}
      />





    {/* NEW: multi-step Import Progress Modal */}
    <ImportProgressModal
      visible={modalVisible}
      progress={progress}
       bannerCode={bannerCode}
      onPrimary={() => {
        // success primary action
        setModalVisible(false);
        setProgress(null);
        navigation.goBack();
      }}
      onSecondary={() => {
        // success secondary action
        setModalVisible(false);
        setProgress(null);
      }}
      primaryLabel="Back to Home"
      secondaryLabel="Stay here"
      onRequestClose={() => {
        // allow closing only when not running
        if (progress?.overall !== "running") {
          setModalVisible(false);
          setProgress(null);
          setBannerCode(null);
        }
      }}
    />
  </View>
);
}

const styles = StyleSheet.create({
  // Dimmed full-screen backdrop
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 14,
  },
  // Floating card (nearly full-screen)
  card: {
    width: Math.min(width - 20, 820),
    height: Math.min(height - 28, 900),
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    overflow: "hidden",
    ...theme.shadow.soft,
  },

  header: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  iconBtn: {
    padding: 8,
    borderRadius: 24,
  },
  iconBtnPressed: {
    backgroundColor: "rgba(0,0,0,0.06)",
  },
  iconBtnPlaceholder: {
    width: 36, // keep header layout aligned when back is hidden
  },
  title: {
    flex: 1,
    textAlign: "center",
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: "600",
  },
  rightControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  createPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.06)",
    marginRight: 4,
  },
  createPillText: {
    color: "rgba(0,0,0,0.85)",
    fontSize: 14,
    fontWeight: "600",
  },

  loaderOverlay: {
    position: "absolute",
    inset: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.6)",
  },
});
