// screens/HomeScreen.js
import React from "react";
import {
  SafeAreaView,
  StatusBar,
  View,
  Text,
  StyleSheet,
  Image,
  Alert,
  Dimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import theme from "../theme";
import { timeGreeting } from "../utils/greeting";
import PrimaryButton from "../components/PrimaryButton";

const { height, width } = Dimensions.get("window");

export default function HomeScreen({ navigation }) {
  // Keep the hardcoded user name as you originally set
  const userName = "Ron";

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      {/* Background gradient to match the kit's visual language */}
      <LinearGradient
        colors={[theme.colors.bgTop, theme.colors.bgBottom]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* Upper half: logo + centered greeting between logo and buttons */}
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

        {/* Lower half: rounded white “sheet” with three primary actions */}
        <View style={styles.lowerHalf}>
          <View style={styles.sheet}>
            <PrimaryButton
              label="Scan Recipe"
              onPress={() => Alert.alert("Coming soon", "Scan Recipe")}
            />
            <PrimaryButton
              label="Upload Recipe from URL"
              onPress={() => Alert.alert("Coming soon", "Upload from URL")}
            />
            <PrimaryButton
              label="Open Existing Recipe"
              onPress={() => navigation.navigate("Recipes")}
            />
          </View>
        </View>

        {/* Decorative bottom accent bar (subtle, curved) */}
        <View style={styles.bottomAccent} />
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  /* ===== Upper (logo + centered greeting) ===== */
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
  greetingWrap: {
    flex: 1,
    justifyContent: "center", // Vertically center greeting between logo and buttons
  },
  greeting: {
    textAlign: "center",
    color: theme.colors.text,
    fontSize: theme.type.heading.fontSize,
    fontWeight: theme.type.heading.fontWeight,
    lineHeight: theme.type.heading.lineHeight,
  },

  /* ===== Lower (sheet with buttons) ===== */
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

  /* Decorative curved bottom bar (optional) */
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
});
