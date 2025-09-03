// mobileapp/screens/LoginScreen.js
import React, { useEffect, useRef, useState } from "react";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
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
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import theme from "../theme";
import PrimaryButton from "../components/PrimaryButton";
import AboutModal from "../components/AboutModal";
import ComingSoonModal from "../components/ComingSoonModal";

const { height, width } = Dimensions.get("window");

// Backend base URL (update if needed)
const API_BASE = "http://192.168.1.149:9000";

// Validators (same as backend)
const USERNAME_OK = (v) => /^[a-zA-Z0-9._-]{3,20}$/.test(v || "");
const EMAIL_OK = (v) => /^\S+@\S+\.\S+$/.test(v || "");
const PASSWORD_HAS_LEN = (v) => (v || "").length >= 8;
const PASSWORD_HAS_LETTER = (v) => /[A-Za-z]/.test(v || "");
const PASSWORD_HAS_DIGIT = (v) => /\d/.test(v || "");
const PASSWORD_OK = (v) =>
  PASSWORD_HAS_LEN(v) && PASSWORD_HAS_LETTER(v) && PASSWORD_HAS_DIGIT(v);

// Small checklist UI (used only in Sign up)
function RuleItem({ ok, label }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
      <Ionicons name={ok ? "checkmark-circle" : "close-circle"} size={14} color={ok ? "#2e7d32" : "#b00020"} />
      <Text style={{ fontSize: 12, color: ok ? "#2e7d32" : "#b00020" }}>{label}</Text>
    </View>
  );
}
function PasswordChecklist({ value }) {
  return (
    <View style={{ marginTop: 4 }}>
      <RuleItem ok={PASSWORD_HAS_LEN(value)} label="At least 8 characters" />
      <RuleItem ok={PASSWORD_HAS_LETTER(value)} label="Contains a letter (A–Z or a–z)" />
      <RuleItem ok={PASSWORD_HAS_DIGIT(value)} label="Contains a digit (0–9)" />
    </View>
  );
}

export default function LoginScreen() {
  // safe-area insets
  const insets = useSafeAreaInsets();
  // UI state
  const [aboutOpen, setAboutOpen] = useState(false);
  const [comingOpen, setComingOpen] = useState(false); // ComingSoonModal
  const [helpOpen, setHelpOpen] = useState(null); // "username" | "password" | null

  // auth mode
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const isLogin = mode === "login";


  // Scroll / sticky header helpers
  const scrollRef = useRef(null);
  const [sheetH, setSheetH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const [showScrollHint, setShowScrollHint] = useState(false);

  useEffect(() => {
  requestAnimationFrame(() => scrollRef.current?.scrollTo?.({ y: 0, animated: true }));
}, [mode]);

  // (ד) separate form states (no leakage between tabs)
  // Login form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPwd, setShowLoginPwd] = useState(false);
  const [errorsLogin, setErrorsLogin] = useState({ email: undefined, password: undefined });

  // Sign up form
  const [signupEmail, setSignupEmail] = useState("");
  const [signupUsername, setSignupUsername] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupConfirm, setSignupConfirm] = useState("");
  const [showSignupPwd, setShowSignupPwd] = useState(false);
  const [showSignupConfirm, setShowSignupConfirm] = useState(false);
  const [errorsSignup, setErrorsSignup] = useState({
    email: undefined,
    username: undefined,
    password: undefined,
    confirm: undefined,
  });

  // loading
  const [submitting, setSubmitting] = useState(false);

  const navigation = useNavigation();

  const doLogin = async () => {
    setErrorsLogin({});
    let has = false;
    const nextErr = {};
    if (!EMAIL_OK(loginEmail)) {
      has = true;
      nextErr.email = "Please enter a valid email.";
    }
    if (!loginPassword) {
      has = true;
      nextErr.password = "Please enter your password.";
    }
    if (has) return setErrorsLogin(nextErr);

    setSubmitting(true);
    try {
      const r = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await r.json();
      if (!r.ok) {
        Alert.alert("Login failed", data?.detail || "Invalid email or password. Please try again.");
        return;
        }
      const authorName = data?.user?.username || (loginEmail.split("@")[0] || "guest");
      navigation.reset({ index: 0, routes: [{ name: "Home", params: { authorName } }] });
    } catch (e) {
      Alert.alert("Network error", String(e?.message || e));
    } finally {
      setSubmitting(false);
    }
  };

  const doSignup = async () => {
    setErrorsSignup({});
    let has = false;
    const nextErr = {};
    if (!EMAIL_OK(signupEmail)) {
      has = true;
      nextErr.email = "Please enter a valid email.";
    }
    if (!USERNAME_OK(signupUsername)) {
      has = true;
      nextErr.username = "3–20 chars; letters/digits . _ - only.";
    }
    if (!PASSWORD_OK(signupPassword)) {
      has = true;
      nextErr.password = "At least 8 chars, include letters and digits.";
    }
    if (signupConfirm !== signupPassword) {
      has = true;
      nextErr.confirm = "Passwords do not match.";
    }
    if (has) return setErrorsSignup(nextErr);

    setSubmitting(true);
    try {
      const r = await fetch(`${API_BASE}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: signupEmail,
          username: signupUsername,
          password: signupPassword,
          confirm_password: signupConfirm,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        Alert.alert("Sign up failed", data?.detail || "Registration failed.");
        return;
      }
      const authorName = data?.user?.username || signupUsername || (signupEmail.split("@")[0] || "guest");
      navigation.reset({ index: 0, routes: [{ name: "Home", params: { authorName } }] });
    } catch (e) {
      Alert.alert("Network error", String(e?.message || e));
    } finally {
      setSubmitting(false);
    }
  };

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
        <View style={[styles.upperHalf, { paddingTop: insets.top + 2 }]}>
          <Image source={require("../assets/logo.png")} style={styles.logo} resizeMode="contain" />
          <View style={styles.greetingWrap}>
            <Text style={styles.title} numberOfLines={2}>Welcome to CleanScreenChef!</Text>
            <Text style={styles.subtitle} numberOfLines={2}>Sign in to start cooking distraction-free</Text>
          </View>
        </View>

        {/* Lower: sheet with auth UI (g: keyboard avoiding) */}
          <KeyboardAvoidingView
          style={[styles.lowerHalf, { marginTop: -120}]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={[
       styles.sheet,
       isLogin ? styles.sheetLogin : styles.sheetSignup,
       { marginBottom: Math.max(insets.bottom, 16) }
     ]}
            onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}
          >

            <View style={styles.toggleFixedWrap}>
              <View style={styles.toggleRow}>
                <TouchableOpacity
                  style={[styles.toggleBtn, isLogin && styles.toggleActive]}
                  onPress={() => {
                    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
                    setMode("login");
                  }}
                  accessibilityLabel="Switch to login"
                >
                  <Text style={[styles.toggleText, isLogin && styles.toggleTextActive]}>Log in</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.toggleBtn, !isLogin && styles.toggleActive]}
                  onPress={() => {
                    scrollRef.current?.scrollTo?.({ y: 0, animated: false });
                    setMode("signup");
                  }}
                  accessibilityLabel="Switch to sign up"
                >
                  <Text style={[styles.toggleText, !isLogin && styles.toggleTextActive]}>Sign up</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              ref={scrollRef}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={[styles.sheetContent, { paddingTop: 10 }]}
              onContentSizeChange={(_, h) => {
                setContentH(h);
                setShowScrollHint(h > sheetH + 8);
              }}
              onScroll={({ nativeEvent }) => {
                const y = nativeEvent.contentOffset?.y || 0;
                if (y > 2 && showScrollHint) setShowScrollHint(false);
              }}
              scrollEventThrottle={16}
            >
              

              {isLogin ? (
                <>
                  {/* Email */}
                  <View style={styles.inputWrap}>
                    <Ionicons name="mail-outline" size={18} color={theme.colors.subtext} />
                    <TextInput
                      value={loginEmail}
                      onChangeText={(v) => { setLoginEmail(v); if (errorsLogin.email) setErrorsLogin({ ...errorsLogin, email: undefined }); }}
                      placeholder="Email"
                      placeholderTextColor={theme.colors.subtext}
                      style={styles.input}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      returnKeyType="next"
                    />
                  </View>
                  {errorsLogin.email ? <Text style={styles.errorText}>{errorsLogin.email}</Text> : null}

                  {/* Password (no help header in Login by request) */}
                  <View style={styles.inputWrap}>
                    <Ionicons name="lock-closed-outline" size={18} color={theme.colors.subtext} />
                    <TextInput
                      value={loginPassword}
                      onChangeText={(v) => { setLoginPassword(v); if (errorsLogin.password) setErrorsLogin({ ...errorsLogin, password: undefined }); }}
                      placeholder="Password"
                      placeholderTextColor={theme.colors.subtext}
                      style={styles.input}
                      secureTextEntry={!showLoginPwd}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={doLogin}
                    />
                    <TouchableOpacity onPress={() => setShowLoginPwd((x) => !x)} accessibilityLabel="Show or hide password">
                      <Ionicons name={showLoginPwd ? "eye-off-outline" : "eye-outline"} size={18} color={theme.colors.subtext} />
                    </TouchableOpacity>
                  </View>
                  {errorsLogin.password ? <Text style={styles.errorText}>{errorsLogin.password}</Text> : null}

                  <PrimaryButton label={submitting ? "Please wait…" : "Log in"} onPress={doLogin} disabled={submitting} fullWidth />

                  {/* Forgot password → Coming Soon for now */}
                  <TouchableOpacity onPress={() => setComingOpen(true)} style={styles.forgotWrap}>
                    <Text style={styles.forgotText}>Forgot password?</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  {/* Email */}
                  <View style={styles.inputWrap}>
                    <Ionicons name="mail-outline" size={18} color={theme.colors.subtext} />
                    <TextInput
                      value={signupEmail}
                      onChangeText={(v) => { setSignupEmail(v); if (errorsSignup.email) setErrorsSignup({ ...errorsSignup, email: undefined }); }}
                      placeholder="Email"
                      placeholderTextColor={theme.colors.subtext}
                      style={styles.input}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      returnKeyType="next"
                    />
                  </View>
                  {errorsSignup.email ? <Text style={styles.errorText}>{errorsSignup.email}</Text> : null}

                  {/* Field header with help icon (Sign up > Username) */}
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: theme.colors.subtext }}>Username</Text>
                    <TouchableOpacity onPress={() => setHelpOpen("username")} accessibilityLabel="Username rules">
                      <Ionicons name="help-circle-outline" size={18} color={theme.colors.subtext} />
                    </TouchableOpacity>
                  </View>

                  {/* Username */}
                  <View style={styles.inputWrap}>
                    <Ionicons name="person-outline" size={18} color={theme.colors.subtext} />
                    <TextInput
                      value={signupUsername}
                      onChangeText={(v) => { setSignupUsername(v); if (errorsSignup.username) setErrorsSignup({ ...errorsSignup, username: undefined }); }}
                      placeholder="Username"
                      placeholderTextColor={theme.colors.subtext}
                      style={styles.input}
                      autoCapitalize="none"
                      returnKeyType="next"
                    />
                  </View>
                  {errorsSignup.username ? <Text style={styles.errorText}>{errorsSignup.username}</Text> : null}

                  {/* Field header with help icon (Sign up > Password) */}
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: theme.colors.subtext }}>Password</Text>
                    <TouchableOpacity onPress={() => setHelpOpen("password")} accessibilityLabel="Password rules">
                      <Ionicons name="help-circle-outline" size={18} color={theme.colors.subtext} />
                    </TouchableOpacity>
                  </View>

                  {/* Password */}
                  <View style={styles.inputWrap}>
                    <Ionicons name="lock-closed-outline" size={18} color={theme.colors.subtext} />
                    <TextInput
                      value={signupPassword}
                      onChangeText={(v) => { setSignupPassword(v); if (errorsSignup.password) setErrorsSignup({ ...errorsSignup, password: undefined }); }}
                      placeholder="Password"
                      placeholderTextColor={theme.colors.subtext}
                      style={styles.input}
                      secureTextEntry={!showSignupPwd}
                      autoCapitalize="none"
                      returnKeyType="next"
                    />
                    <TouchableOpacity onPress={() => setShowSignupPwd((x) => !x)} accessibilityLabel="Show or hide password">
                      <Ionicons name={showSignupPwd ? "eye-off-outline" : "eye-outline"} size={18} color={theme.colors.subtext} />
                    </TouchableOpacity>
                  </View>
                  <PasswordChecklist value={signupPassword} />
                  {errorsSignup.password ? <Text style={styles.errorText}>{errorsSignup.password}</Text> : null}

                  {/* Confirm */}
                  <View style={styles.inputWrap}>
                    <Ionicons name="checkmark-done-outline" size={18} color={theme.colors.subtext} />
                    <TextInput
                      value={signupConfirm}
                      onChangeText={(v) => { setSignupConfirm(v); if (errorsSignup.confirm) setErrorsSignup({ ...errorsSignup, confirm: undefined }); }}
                      placeholder="Confirm password"
                      placeholderTextColor={theme.colors.subtext}
                      style={styles.input}
                      secureTextEntry={!showSignupConfirm}
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={doSignup}
                    />
                    <TouchableOpacity onPress={() => setShowSignupConfirm((x) => !x)} accessibilityLabel="Show or hide confirm password">
                      <Ionicons name={showSignupConfirm ? "eye-off-outline" : "eye-outline"} size={18} color={theme.colors.subtext} />
                    </TouchableOpacity>
                  </View>
                  {errorsSignup.confirm ? <Text style={styles.errorText}>{errorsSignup.confirm}</Text> : null}

                  <PrimaryButton label={submitting ? "Please wait…" : "Create account"} onPress={doSignup} disabled={submitting} fullWidth />
                </>
              )}

              {/* Divider */}
              <View style={styles.dividerRow}>
                <View style={styles.divider} />
                <Text style={styles.dividerText}>or continue with</Text>
                <View style={styles.divider} />
              </View>

              {/* Google → Coming Soon for now */}
              <PrimaryButton
                label="Continue with Google"
                onPress={() => setComingOpen(true)}
                iconLeft={<AntDesign name="google" size={18} color="#fff" />}
                fullWidth
                testID="btn-google"
              />
            </ScrollView>
          </View>

         
          {showScrollHint ? (
            <View style={styles.scrollHint}>
              <Ionicons name="chevron-down-outline" size={20} color={theme.colors.subtext} />
            </View>
          ) : null}

          {/* Footer credit under the block */}
        </KeyboardAvoidingView>
      </LinearGradient>
      
      {/* Watermark on background */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>© 2025 Ron Reshef – All rights reserved</Text>
      </View>

      {/* About modal */}
      <AboutModal visible={aboutOpen} onClose={() => setAboutOpen(false)} />

      {/* Help modal for Username/Password rules (b: raise a bit) */}
      <Modal visible={!!helpOpen} transparent animationType="fade" onRequestClose={() => setHelpOpen(null)}>
        <View style={styles.fpBackdrop}>
          <View style={styles.fpCard}>
            <Text style={styles.fpTitle}>
              {helpOpen === "username" ? "Username rules" : "Password rules"}
            </Text>
            {helpOpen === "username" ? (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.fpHint}>Use 3–20 characters.</Text>
                <Text style={styles.fpHint}>Allowed: letters, digits, dot (.), underscore (_), hyphen (-).</Text>
                <Text style={styles.fpHint}>No spaces or special symbols.</Text>
              </View>
            ) : (
              <View style={{ marginTop: 8 }}>
                <Text style={styles.fpHint}>At least 8 characters.</Text>
                <Text style={styles.fpHint}>Must include at least one letter (A–Z or a–z).</Text>
                <Text style={styles.fpHint}>Must include at least one digit (0–9).</Text>
              </View>
            )}
            <PrimaryButton label="Got it" onPress={() => setHelpOpen(null)} />
          </View>
        </View>
      </Modal>

      {/* Shared Coming Soon modal */}
      <ComingSoonModal visible={comingOpen} onClose={() => setComingOpen(false)} />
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
    paddingTop: theme.spacing.xs,
    paddingHorizontal: theme.spacing.lg,
  },
  logo: {
    alignSelf: "center",
    width: Math.min(height * 0.5, 380),
    height: Math.min(height * 0.18, 140),
    marginBottom: 6,
  },
  greetingWrap: { flex: 1, justifyContent: "flex-start" },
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
    marginTop: 4,
  },

  lowerHalf: {
    flex: 1,
    justifyContent: "flex-start",
    paddingHorizontal: theme.spacing.lg,
  },

  sheet: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: theme.spacing.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    ...theme.shadow.soft,
    // (ג) fixed max-height + internal scroll
     maxHeight: Math.min(height * 0.56, 500),
    minHeight: 360,
  },
  sheetLogin: {
    maxHeight: Math.min(height * 0.48, 370),
  },
  sheetSignup: {
    maxHeight: Math.min(height * 0.60, 300),
  },
  sheetContent: {
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  toggleFixedWrap: {
    backgroundColor: theme.colors.surface,
    paddingTop: 2,
    paddingBottom: 6,
    marginBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.border,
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

  // (א) removed bottomAccent from LoginScreen

  // Modal / inputs reused styles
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
    // (ב) raise help modal slightly above Android bottom bar
    marginBottom: 24,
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
  toggleRow: {
    flexDirection: "row",
    backgroundColor: theme.colors.card || "#fff",
    borderRadius: theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  toggleBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
  },
  toggleActive: {
    backgroundColor: "#00000010",
  },
  toggleText: {
    color: theme.colors.subtext,
    fontWeight: "600",
  },
  toggleTextActive: {
    color: theme.colors.text,
  },
  errorText: {
    color: "#d33",
    fontSize: 12,
    marginTop: -6,
    marginBottom: 6,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  divider: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: theme.colors.border,
  },
  dividerText: {
    color: theme.colors.subtext,
    fontSize: 12,
  },
  scrollHint: {
    position: "absolute",
    bottom: 10,
    left: 0,
    right: 0,
    alignItems: "center",
    pointerEvents: "none",
  },
});
