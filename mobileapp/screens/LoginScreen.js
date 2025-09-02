// screens/LoginScreen.js
import React, { useState } from "react";
import {
  SafeAreaView,
} from "react-native-safe-area-context";
import {
  View,
  Text,
  StyleSheet,
  Image,
  Dimensions,
  TouchableOpacity,
  Modal,
  TextInput,
  StatusBar,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import theme from "../theme";
import PrimaryButton from "../components/PrimaryButton";
import AboutModal from "../components/AboutModal";

const { height, width } = Dimensions.get("window");

export default function LoginScreen() {
  // UI state only – no real auth logic yet
  const [aboutOpen, setAboutOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [email, setEmail] = useState("");

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient
        colors={[theme.colors.bgTop, theme.colors.bgBottom]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* Top-Left About button */}
        <View style={styles.topButtons}>
          <TouchableOpacity
            onPress={() => setAboutOpen(true)}
            style={styles.iconBtnTransparent}
            accessibilityRole="button"
            accessibilityLabel="Open About"
          >
            <Text style={styles.iconGlyph}>ℹ️</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
        </View>

        {/* Upper: logo + welcome */}
        <View style={styles.upperHalf}>
          <Image
            source={require("../assets/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={styles.greetingWrap}>
            <Text style={styles.title} numberOfLines={2}>
              Welcome to CleanScreenChef!
            </Text>
            <Text style={styles.subtitle} numberOfLines={2}>
              Sign in to start cooking distraction-free
            </Text>
          </View>
        </View>

        {/* Lower: sheet with social buttons */}
        <View style={styles.lowerHalf}>
          <View style={styles.sheet}>
            <PrimaryButton
              label="Login with Google account"
              onPress={() => {} /* UI only for now */}
              iconLeft={<AntDesign name="google" size={18} color="#fff" />}
              fullWidth
              testID="btn-google"
            />

            <PrimaryButton
              label="Login with Apple account"
              onPress={() => {} /* UI only for now */}
              iconLeft={<AntDesign name="apple1" size={20} color="#fff" />}
              fullWidth
              testID="btn-apple"
            />

            <TouchableOpacity onPress={() => setForgotOpen(true)} style={styles.forgotWrap}>
              <Text style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          </View>

          {/* Footer credit under the block */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              © 2025 Ron Reshef – All rights reserved
            </Text>
          </View>
        </View>

        {/* Soft bottom accent */}
        <View style={styles.bottomAccent} />
      </LinearGradient>

      {/* About modal */}
      <AboutModal visible={aboutOpen} onClose={() => setAboutOpen(false)} />

      {/* Forgot password modal (UI only) */}
      <Modal visible={forgotOpen} transparent animationType="fade" onRequestClose={() => setForgotOpen(false)}>
        <View style={styles.fpBackdrop}>
          <View style={styles.fpCard}>
            <Text style={styles.fpTitle}>Forgot password</Text>
            <Text style={styles.fpHint}>
              Enter your email. If it exists in our system, we’ll send a one-time login code.
            </Text>

            <View style={styles.inputWrap}>
              <Ionicons name="mail-outline" size={18} color={theme.colors.subtext} />
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="your@email.com"
                placeholderTextColor={theme.colors.subtext}
                style={styles.input}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.fpButtons}>
              <PrimaryButton label="Send code" onPress={() => {}} size="sm" />
              <PrimaryButton label="Close" onPress={() => setForgotOpen(false)} size="sm" />
            </View>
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
    width: Math.min(height * 0.50, 380),
    height: Math.min(height * 0.28, 220),
    marginBottom: theme.spacing.lg,
  },
  greetingWrap: { flex: 1, justifyContent: "center" },
  title: {
    textAlign: "center",
    color: theme.colors.text,
    fontSize: theme.type.heading.fontSize,
    fontWeight: theme.type.heading.fontWeight,
    lineHeight: theme.type.heading.lineHeight,
  },
  subtitle: {
    textAlign: "center",
    color: theme.colors.subtext,
    fontSize: 14,
    marginTop: 6,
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
    marginBottom: Math.max(theme.spacing.md, height * 0.06),
  },

  forgotWrap: { alignItems: "center", marginTop: 4 },
  forgotText: { color: theme.colors.subtext, textDecorationLine: "underline" },

  footer: {
    alignItems: "center",
    marginTop: theme.spacing.sm,
  },
  footerText: {
    color: theme.colors.subtext,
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

  // Forgot password UI
  fpBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
    padding: theme.spacing.lg,
  },
  fpCard: {
    backgroundColor: theme.colors.surface,
    width: "92%",
    maxWidth: 520,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    ...theme.shadow.soft,
  },
  fpTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.text,
    textAlign: "center",
  },
  fpHint: {
    fontSize: 13,
    color: theme.colors.subtext,
    textAlign: "center",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: theme.colors.surface,
  },
  input: {
    flex: 1,
    color: theme.colors.text,
  },
  fpButtons: {
    flexDirection: "row",
    justifyContent: "center",
    gap: theme.spacing.md,
    marginTop: 6,
  },
});
