// screens/HomeScreen.js
import React, { useMemo, useRef, useState, useCallback } from "react";
import {
  SafeAreaView,
  StatusBar,
  View,
  Text,
  StyleSheet,
  Image,
  Dimensions,
  Pressable,
  Alert,
  Modal,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import theme from "../theme";
import { timeGreeting } from "../utils/greeting";
import PrimaryButton from "../components/PrimaryButton";
import RandomLoader from "../components/RandomLoader";

const { height, width } = Dimensions.get("window");

// Recipe page detector: /meal/{id}-{name}-recipe
// id = digits; name = any chars (incl. special chars), up to the trailing "-recipe"
const MEAL_RE = /^\/meal\/(\d+)-(.+?)-recipe\/?$/i;

function prettyName(slug) {
  try {
    // Decode percent-encoded path segment (handles spaces, & , () , etc.)
    const decoded = decodeURIComponent(slug);
    // Replace hyphens with spaces, collapse multiples, basic title-case on word starts
    return decoded
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .replace(/\b\w/g, (m) => m.toUpperCase())
      .trim();
  } catch {
    return slug;
  }
}

export default function HomeScreen() {
  const userName = "Ron";

  // --- TheMealDB browsing modal state ---
  const [browserVisible, setBrowserVisible] = useState(false);
  const [webUrl, setWebUrl] = useState("https://www.themealdb.com/");
  const [webLoading, setWebLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [isRecipePage, setIsRecipePage] = useState(false);
  const [currentMeal, setCurrentMeal] = useState(null); // { id, name, url }

  // Processing overlay after choosing “Create”
  const [processing, setProcessing] = useState(false);

  const webRef = useRef(null);
  // Prevent duplicate prompt on the *same* navigation burst (e.g., redirects), but still ask again later:
  const lastPromptUrlRef = useRef(null);
  const lastPromptAtRef = useRef(0);

  const openBrowser = useCallback(() => {
    setWebUrl("https://www.themealdb.com/");
    setIsRecipePage(false);
    setCurrentMeal(null);
    setBrowserVisible(true);
  }, []);

  const closeBrowser = useCallback(() => {
    setBrowserVisible(false);
    setIsRecipePage(false);
    setCurrentMeal(null);
  }, []);

  // Back button: go back in WebView history, or close modal if there’s no history
  const onBackPress = useCallback(() => {
    if (webRef.current && canGoBack) {
      webRef.current.goBack();
    } else {
      closeBrowser();
    }
  }, [canGoBack, closeBrowser]);

  // Watch navigation changes to:
  // - track current URL
  // - detect recipe pages by pathname
  // - prompt user to create recipe when arriving at a recipe page (once per id)
  const handleNavChange = useCallback((navState) => {
    const url = navState.url || "";
    setWebUrl(url);
    setCanGoBack(!!navState.canGoBack);

    try {
      const u = new URL(url);
      // Decode path to support special characters in the meal name segment
      const decodedPath = decodeURI(u.pathname);
      const match = MEAL_RE.exec(decodedPath);
      if (match) {
        const id = match[1];
        const name = prettyName(match[2]);
        setIsRecipePage(true);
        setCurrentMeal({ id, name, url });

      // Debounce: avoid multiple alerts from the same nav burst (but allow re-asking on later clicks)
      const now = Date.now();
      const TOO_SOON_MS = 800; // short window to suppress duplicate alerts from the *same* navigation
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
      // ignore malformed URLs (shouldn’t happen for normal nav)
      setIsRecipePage(false);
      setCurrentMeal(null);
    }
  }, []);

  // Start the “create recipe” flow: close browser, show processing overlay,
  // and (for now) only log/alert the chosen id & name.
  const startProcessing = useCallback(({ id, name }) => {
    setBrowserVisible(false);
    setProcessing(true);

    // TODO: replace with real backend calls (ingest + generate)
    console.log("SELECTED MEAL:", { id, name });

    // Debug UX: show a quick confirmation after ~1.2s
    setTimeout(() => {
      setProcessing(false);
      Alert.alert("Selected", `id=${id}\nname=${name}`);
    }, 1200);
  }, []);

  // Right-side header action (Save) only on recipe pages
  const rightAction = useMemo(() => {
    if (!isRecipePage || !currentMeal) return null;
    return (
      <Pressable
        onPress={() => startProcessing(currentMeal)}
        style={({ pressed }) => [
          styles.headerBtn,
          { right: 12, backgroundColor: pressed ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.08)" },
        ]}
        accessibilityLabel="Create recipe"
        hitSlop={10}
      >
        <Ionicons name="create-outline" size={20} color="rgba(0,0,0,0.78)" />
      </Pressable>
    );
  }, [isRecipePage, currentMeal, startProcessing]);

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient
        colors={[theme.colors.bgTop, theme.colors.bgBottom]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        <View style={styles.upperHalf}>
          <Image
            source={require("../assets/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={styles.greetingWrap}>
            <Text style={styles.greeting} numberOfLines={3}>
              {timeGreeting(userName)}
            </Text>
          </View>
        </View>

        <View style={styles.lowerHalf}>
          <View style={styles.sheet}>
            <PrimaryButton
              label="Scan Recipe"
              onPress={() => {/* TODO */}}
            />
            {/* Button #2: open TheMealDB inside a modal WebView */}
            <PrimaryButton
              label="Upload from MealDB"
              onPress={openBrowser}
            />
            <PrimaryButton
              label="Open Existing Recipe"
              onPress={() => {/* navigation.navigate("Recipes") */}}
            />
          </View>
        </View>

        <View style={styles.bottomAccent} />

        {/* --- MODAL: in-app browser for TheMealDB --- */}
        <Modal visible={browserVisible} animationType="slide" onRequestClose={closeBrowser}>
          <SafeAreaView style={{ flex: 1, backgroundColor: "#fff" }}>
            {/* Header: Back (always), and conditional Save on recipe pages */}
            <View style={styles.header}>
              <Pressable
                onPress={onBackPress}
                style={({ pressed }) => [
                  styles.headerBtn,
                  { left: 12, backgroundColor: pressed ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.08)" },
                ]}
                hitSlop={10}
                accessibilityLabel="Back"
              >
                <Ionicons name="chevron-back" size={20} color="rgba(0,0,0,0.75)" />
              </Pressable>
              <Text numberOfLines={1} style={styles.headerTitle}>TheMealDB</Text>
              {rightAction}
            </View>

            <View style={{ flex: 1 }}>
              {webLoading && (
                <View style={styles.loaderOverlay} pointerEvents="none">
                  <RandomLoader size={72} />
                </View>
              )}
              <WebView
                ref={webRef}
                source={{ uri: webUrl }}
                onLoadStart={() => setWebLoading(true)}
                onLoadEnd={() => setWebLoading(false)}
                onNavigationStateChange={handleNavChange}
                originWhitelist={["*"]}
                setSupportMultipleWindows={false}
                // Allow all requests; recipe detection is handled in onNavigationStateChange
                onShouldStartLoadWithRequest={() => true}
              />
            </View>
          </SafeAreaView>
        </Modal>

        {/* --- PROCESSING OVERLAY after user accepts “Create recipe” --- */}
        {processing && (
          <View style={styles.processing}>
            <RandomLoader size={96} />
            <Text style={{ marginTop: 12, color: "#444" }}>Creating recipe…</Text>
          </View>
        )}
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  upperHalf: {
    flex: 1,
    paddingTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
  },
  logo: {
    alignSelf: "center",
    width: Math.min(height * 0.44, 340),
    height: Math.min(height * 0.24, 190),
    marginBottom: theme.spacing.lg,
  },
  greetingWrap: { flex: 1, justifyContent: "center" },
  greeting: {
    textAlign: "center",
    color: theme.colors.text,
    fontSize: theme.type.heading.fontSize,
    fontWeight: theme.type.heading.fontWeight,
    lineHeight: theme.type.heading.lineHeight,
  },

  lowerHalf: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.lg,
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    ...theme.shadow.soft,
  },

  bottomAccent: {
    position: "absolute",
    bottom: -height * 0.06,
    left: -width * 0.1,
    right: -width * 0.1,
    height: height * 0.18,
    borderTopLeftRadius: width,
    borderTopRightRadius: width,
    backgroundColor: theme.colors.accent,
    opacity: 0.12,
  },

  // Modal header
  header: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#eee",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    color: "#222",
    fontWeight: "600",
  },
  headerBtn: {
    position: "absolute",
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.06)",
    zIndex: 2,
  },

  // Loader overlay inside WebView
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.6)",
    zIndex: 10,
  },

  // Processing overlay (after “Create recipe”)
  processing: {
    position: "absolute",
    left: 0, right: 0, top: 0, bottom: 0,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.85)",
    zIndex: 999,
  },
});
