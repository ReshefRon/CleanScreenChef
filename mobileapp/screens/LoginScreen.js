// mobileapp/screens/LoginScreen.js
import React, { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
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
  Alert,
  ActivityIndicator,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import theme from "../theme";
import PrimaryButton from "../components/PrimaryButton";
import AboutModal from "../components/AboutModal";

const { height, width } = Dimensions.get("window");

// Update this to your backend IP if needed
const API_BASE = "http://192.168.1.149:9000";

export default function LoginScreen() {
  // UI state
  const [aboutOpen, setAboutOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState(""); // shows returned OTP for dev convenience

  const navigation = useNavigation();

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

        {/* Lower: sheet with auth buttons */}
        <View style={styles.lowerHalf}>
          <View style={styles.sheet}>
            {/* Google (temporarily disabled) */}
            <PrimaryButton
              label="Login with Google account"
              onPress={() => {}}
              iconLeft={<AntDesign name="google" size={18} color="#fff" />}
              fullWidth
              testID="btn-google"
              disabled
            />

            {/* Apple (funny alert for now) */}
            <PrimaryButton
              label="Login with Apple account"
              onPress={() =>
                Alert.alert(
                  "Apple Sign-In",
                  "Looks like the app's developer is an Android user on a budget 😅. For the right fee, we'll unlock 'Sign in with Apple' too.",
                  [{ text: "😂 lol", style: "cancel" }]
                )
              }
              iconLeft={<AntDesign name="apple1" size={20} color="#fff" />}
              fullWidth
              testID="btn-apple"
            />

            {/* OTP entry point */}
            <TouchableOpacity onPress={() => setForgotOpen(true)} style={styles.forgotWrap}>
              <Text style={styles.forgotText}>Forgot Password?</Text>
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

      {/* OTP Login modal */}
      <Modal
        visible={forgotOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setForgotOpen(false)}
      >
        <View style={styles.fpBackdrop}>
          <View style={styles.fpCard}>
            <Text style={styles.fpTitle}>One-time login (OTP)</Text>
            <Text style={styles.fpHint}>
              Enter your email and we’ll send you a one-time code. For now this works for any email.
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

            {/* Send code */}
            <View style={styles.fpButtons}>
              <PrimaryButton
                label={codeSent ? "Resend code" : "Send code"}
                onPress={async () => {
                  if (!email?.includes("@")) {
                    return Alert.alert("Oops", "Please enter a valid email.");
                  }
                  setSending(true);
                  try {
                    const r = await fetch(`${API_BASE}/auth/otp/request`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ email }),
                    });
                    const data = await r.json();
                    if (!r.ok) {
                      Alert.alert("Failed", data?.detail || "Could not send code");
                    } else {
                      setCodeSent(true);
                      setDevCode(data?.dev_code || "");
                    }
                  } catch (e) {
                    Alert.alert("Network error", String(e?.message || e));
                  } finally {
                    setSending(false);
                  }
                }}
                size="sm"
              />
              <PrimaryButton label="Close" onPress={() => setForgotOpen(false)} size="sm" />
            </View>

            {sending ? (
              <View style={{ alignItems: "center", marginTop: 8 }}>
                <ActivityIndicator />
              </View>
            ) : null}

            {/* Dev helper: show code returned by server (dev only) */}
            {devCode ? (
              <Text style={[styles.fpHint, { marginTop: 6 }]}>
                Dev code:{" "}
                <Text style={{ fontWeight: "700", color: theme.colors.text }}>
                  {devCode}
                </Text>
              </Text>
            ) : null}

            {/* Code input + verify */}
            <View style={[styles.inputWrap, { marginTop: 8 }]}>
              <Ionicons name="key-outline" size={18} color={theme.colors.subtext} />
              <TextInput
                value={otpCode}
                onChangeText={setOtpCode}
                placeholder="6-digit code"
                placeholderTextColor={theme.colors.subtext}
                style={styles.input}
                keyboardType="number-pad"
              />
            </View>

            <View style={styles.fpButtons}>
              <PrimaryButton
                label={verifying ? "Verifying..." : "Verify & Continue"}
                onPress={async () => {
                  if (!email?.includes("@") || !otpCode) {
                    return Alert.alert("Oops", "Enter your email and the code.");
                  }
                  setVerifying(true);
                  try {
                    const r = await fetch(`${API_BASE}/auth/otp/verify`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ email, code: otpCode }),
                    });
                    const data = await r.json();
                    if (!r.ok) {
                      Alert.alert("Invalid", data?.detail || "Invalid or expired code");
                    } else {
                      // username = part before "@"
                      const authorName = (email.split("@")[0] || "guest").trim();
                      setForgotOpen(false);
                      // Navigate to Home and pass authorName as param
                      navigation.reset({
                        index: 0,
                        routes: [{ name: "Home", params: { authorName } }],
                      });
                    }
                  } catch (e) {
                    Alert.alert("Network error", String(e?.message || e));
                  } finally {
                    setVerifying(false);
                  }
                }}
                size="sm"
              />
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
    width: Math.min(height * 0.5, 380),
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

  // OTP modal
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
