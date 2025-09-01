// screens/HomeScreen.js
import React, { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  StatusBar,
  View,
  Text,
  StyleSheet,
  Image,
  Dimensions,
  TouchableOpacity,
  Modal,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import theme from "../theme";
import { timeGreeting } from "../utils/greeting";
import PrimaryButton from "../components/PrimaryButton";
import SettingsModal from "../components/SettingsModal";
import AboutModal from "../components/AboutModal";

const { height, width } = Dimensions.get("window");

export default function HomeScreen({ navigation }) {
  const userName = "Ron";

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [comingOpen, setComingOpen] = useState(false);
  const [settings, setSettings] = useState({
    audio: { enabled: true, voice: "female_1", volume: 0.8 },
    permissions: { soundMedia: true, microphone: false },
  });

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient
        colors={[theme.colors.bgTop, theme.colors.bgBottom]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* Top floating buttons (transparent) */}
        <View style={styles.topButtons}>
          <TouchableOpacity
            onPress={() => setAboutOpen(true)}
            style={styles.iconBtnTransparent}
          >
            <Text style={styles.iconGlyph}>ℹ️</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={() => setSettingsOpen(true)}
            style={styles.iconBtnTransparent}
          >
            <Text style={styles.iconGlyph}>⚙️</Text>
          </TouchableOpacity>
        </View>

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
              onPress={() => {
                setComingOpen(true);
              }}
            />

            <PrimaryButton
              label="Upload from MealDB"
              onPress={() => navigation.navigate("MealDB", { settings })}
            />

            <PrimaryButton
              label="Open Existing Recipe"
              onPress={() => {
                navigation.navigate("Recipes");
              }}
            />
          </View>

          {/* Footer credit directly under the block (outside the sheet) */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              © 2025 Ron Reshef – All rights reserved
            </Text>
          </View>
        </View>

        <View style={styles.bottomAccent} />
      </LinearGradient>

      {/* Modals */}
      <SettingsModal
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        value={settings}
        onChange={setSettings}
      />
      <AboutModal visible={aboutOpen} onClose={() => setAboutOpen(false)} />

      {/* Coming Soon dialog */}
      <Modal visible={comingOpen} transparent animationType="fade" onRequestClose={() => setComingOpen(false)}>
        <View style={styles.csBackdrop}>
          <View style={styles.csCard}>
            <Text style={styles.csTitle}>Coming Soon…</Text>
            <Text style={styles.csSubtitle}>
              We’re cooking this feature right now. Stay tuned!
            </Text>
            <ExpoImage
              source={require("../assets/comingsoon.gif")}
              style={styles.csGif}
              contentFit="contain"
              transition={0}
            />
            <PrimaryButton label="Close" onPress={() => setComingOpen(false)} />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  topButtons: {
    position: "absolute",
    top: 10,
    left: 12,
    right: 12,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  iconBtnTransparent: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  iconGlyph: { fontSize: 18, color: theme.colors.text },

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

  // <-- changed footer: no absolute positioning
  footer: {
    alignItems: "center",
    marginTop: theme.spacing.sm,
  },
  footerText: {
    color: theme.colors.muted,
    fontSize: 12,
    textAlign: "center",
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
  csBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
  },
  csCard: {
    backgroundColor: theme.colors.surface,
    width: "92%",
    maxWidth: 520,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    alignItems: "center",
    gap: theme.spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    ...theme.shadow.soft,
  },
  csTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.text,
    textAlign: "center",
  },
  csSubtitle: {
    fontSize: 13,
    color: theme.colors.muted,
    textAlign: "center",
  },
  csGif: {
    width: Math.min(width * 0.8, 320),
    height: Math.min(height * 0.28, 220),
    borderRadius: 12,
  },
});