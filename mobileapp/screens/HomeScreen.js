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

const { height } = Dimensions.get("window");

export default function HomeScreen() {
  const userName = "Ron"; // temp until auth

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      <LinearGradient
        colors={[theme.colors.bgTop, theme.colors.bgBottom]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.container}
      >
        {/* Upper half: logo + greeting */}
        <View style={styles.upperHalf}>
          <Image
            source={require("../assets/logo.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={styles.greetingZone}>
            <Text style={styles.greeting} numberOfLines={3}>
              {timeGreeting(userName)}
            </Text>
          </View>
        </View>

        {/* Lower half: buttons */}
        <View style={styles.lowerHalf}>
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
            onPress={() =>
              Alert.alert("Not implemented yet", "Will navigate to Recipes")
            }
          />
        </View>

        <View style={{ height: theme.spacing.lg }} />
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  upperHalf: {
    flex: 1,
    paddingHorizontal: theme.spacing.lg,
    // push logo+greeting down slightly
    paddingTop: theme.spacing.xl,
  },

  logo: {
    alignSelf: "center",
    // increase size compared to before
    width: Math.min(height * 0.42, 320),
    height: Math.min(height * 0.22, 180),
    marginBottom: theme.spacing.lg,
  },

  greetingZone: {
    flex: 1,
    justifyContent: "center",
  },
  greeting: {
    textAlign: "center",
    color: theme.colors.text,
    fontSize: theme.type.heading.fontSize + 2,
    fontWeight: theme.type.heading.fontWeight,
    lineHeight: theme.type.heading.lineHeight + 2,
  },

  lowerHalf: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
  },
});
