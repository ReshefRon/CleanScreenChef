// mobileapp/screens/MealDBScreen.js
// Modal-like screen for browsing TheMealDB and creating recipes.
// - Floating "card" UI (nearly full-screen) with dimmed backdrop.
// - Header: Back (webview goBack; hidden on first page), Create (only on recipe page), Exit (close modal).
// - On entering a recipe page: prompt "Create recipe?"; if "No", you can still tap Create later.
// - Uses RandomLoader during initial load and while submitting to backend.
// - Success/exists/error are shown with a styled StatusDialog instead of system alerts.

import React, { useCallback, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Alert,
  Platform,
  StyleSheet,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import RandomLoader from "../components/RandomLoader";
import StatusDialog from "../components/StatusDialog";
import theme from "../theme";

// Lightweight fun messaging for a younger audience
const punch = {
  success: [
    "Chef’s kiss! 😘",
    "Nailed it! 🔥",
    "Saved to your cookbook! 📚",
    "Cooking level +1 ⭐",
  ],
  exists: [
    "Already on the menu! 🍽️",
    "Seen it! 👀",
    "No doubles, chef! 👩🏻‍🍳",
  ],
  error: [
    "Spilled some sauce… 😅",
    "Kitchen gremlins at work 👾",
    "That didn’t bake right 🥧",
  ],
};
function oneOf(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

const { width, height } = Dimensions.get("window");

// Backend base URL + endpoint (adjust to your environment)
const API_BASE = "http://192.168.1.149:9000";
// If your server routes to a different path, change here:
const IMPORT_ENDPOINT = "/api/recipes/import-from-mealdb";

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

export default function MealDBScreen({ navigation }) {
  const webRef = useRef(null);

  const [webUrl, setWebUrl] = useState("https://www.themealdb.com/");
  const [isRecipePage, setIsRecipePage] = useState(false);
  const [currentMeal, setCurrentMeal] = useState(null); // { id, name, url }
  const [canGoBack, setCanGoBack] = useState(false);

  const [initialLoading, setInitialLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Guard to avoid duplicate prompts on the same navigation burst
  const lastPromptUrlRef = useRef(null);
  const lastPromptAtRef = useRef(0);

  const onPressBack = useCallback(() => {
    if (canGoBack) webRef.current?.goBack();
    else navigation.goBack();
  }, [canGoBack, navigation]);

  const onPressExit = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const [dialog, setDialog] = useState({
    visible: false,
    type: "success",
    title: "",
    message: "",
    after: null,
  });

  const closeDialog = React.useCallback(() => {
    const next = dialog.after;
    setDialog((d) => ({ ...d, visible: false, after: null }));
    if (next) next();
  }, [dialog.after]);

  const startProcessing = useCallback(
    async (meal) => {
      if (!meal?.id || !meal?.name) return;
      if (submitting) return;
      setSubmitting(true);

      try {
        const res = await fetch(`${API_BASE}${IMPORT_ENDPOINT}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: String(meal.id), name: meal.name }),
        });

        const ct = res.headers?.get?.("content-type") || "";
        let raw = "";
        try {
          raw = await res.text();
        } catch {}
        let data = {};
        if (ct.includes("application/json")) {
          try {
            data = JSON.parse(raw);
          } catch {}
        }
        console.log("[MealDB import] status:", res.status, "body:", raw);

        // Treat success on 201 OR 2xx with status:'created' / id present
        const looksCreated =
          res.status === 201 ||
          (res.ok &&
            (data?.status === "created" ||
              typeof data?.id !== "undefined"));

        if (looksCreated) {
          setSubmitting(false);
          setDialog({
            visible: true,
            type: "success",
            title: "Recipe created",
            message: `${oneOf(punch.success)}\nSaved successfully${
              data?.id ? " (ID " + data.id + ")" : ""
            }.`,
            after: () => navigation.goBack(),
            secondaryLabel: "Stay on page",
          });
          return;
        }

        if (res.status === 409) {
          setSubmitting(false);
          setDialog({
            visible: true,
            type: "exists",
            title: "Already exists",
            message: `${oneOf(punch.exists)}\nThis recipe is already in your collection.`,
            after: () => {
              if (isRecipePage && canGoBack) webRef.current?.goBack();
            },
          });
          return;
        }

        setSubmitting(false);
        const msg =
          (data && (data.detail?.message || data.detail)) ||
          (raw && raw.slice(0, 300)) ||
          "Failed to create recipe.";
        setDialog({
          visible: true,
          type: "error",
          title: "Import failed",
          message: `${oneOf(punch.error)}\nHTTP ${res.status}: ${msg}`,
          secondaryLabel: "Stay on page",
        });
      } catch (e) {
        setSubmitting(false);
        setDialog({
          visible: true,
          type: "error",
          title: "Network error",
          message: `${oneOf(punch.error)}\n${
            e?.message || "Failed to reach the server."
          }`,
          secondaryLabel: "Stay on page",
        });
      }
    },
    [submitting, isRecipePage, canGoBack, navigation]
  );

  const handleNavChange = useCallback(
    (navState) => {
      const url = navState.url || "";
      setWebUrl(url);
      setCanGoBack(!!navState.canGoBack);

      // Stop initial loader on first navigation callback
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

          // Prompt once per navigation burst; still allow Create button later
          const now = Date.now();
          const TOO_SOON_MS = 800;
          const isSameUrl = lastPromptUrlRef.current === url;
          const isTooSoon = now - lastPromptAtRef.current < TOO_SOON_MS;
          if (!(isSameUrl && isTooSoon)) {
            lastPromptUrlRef.current = url;
            lastPromptAtRef.current = now;
            Alert.alert(
              "Create recipe?",
              `Do you want to create the recipe for “${name}”?`,
              [
                { text: "No", style: "cancel" },
                { text: "Yes", onPress: () => startProcessing({ id, name }) },
              ]
            );
          }
        } else {
          setIsRecipePage(false);
          setCurrentMeal(null);
        }
      } catch {
        setIsRecipePage(false);
        setCurrentMeal(null);
      }
    },
    [initialLoading, startProcessing]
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
              style={({ pressed }) => [
                styles.iconBtn,
                pressed && styles.iconBtnPressed,
              ]}
              accessibilityLabel="Back"
              hitSlop={10}
            >
              <Ionicons
                name="chevron-back"
                size={22}
                color="rgba(0,0,0,0.85)"
              />
            </Pressable>
          ) : (
            <View style={styles.iconBtnPlaceholder} />
          )}

          {/* Title */}
          <Text numberOfLines={1} style={styles.title}>
            TheMealDB
          </Text>

          <View style={styles.rightControls}>
            {/* Create: show only on recipe page; keep it subtle (pill) */}
            {isRecipePage && currentMeal && !submitting ? (
              <Pressable
                onPress={() => startProcessing(currentMeal)}
                style={({ pressed }) => [
                  styles.createPill,
                  pressed && { opacity: 0.85 },
                ]}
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
              style={({ pressed }) => [
                styles.iconBtn,
                pressed && styles.iconBtnPressed,
              ]}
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
            onNavigationStateChange={handleNavChange}
            startInLoadingState={false} // we show our own RandomLoader instead
            onLoadStart={() => {
              if (!initialLoading) {
                // you can optionally show per-page loader here
              }
            }}
            onLoadEnd={() => {
              // no-op; initialLoading handled in nav change
            }}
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

      {/* Styled status dialog */}
      <StatusDialog
        visible={dialog.visible}
        type={dialog.type}
        title={dialog.title}
        message={dialog.message}
        primaryLabel={dialog.type === "success" ? "🏠 Back to Home" : "OK"}
        onPrimary={closeDialog}
        secondaryLabel={dialog.secondaryLabel}
        onSecondary={() => setDialog((d) => ({ ...d, visible: false }))}
        onRequestClose={() => setDialog((d) => ({ ...d, visible: false }))}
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
