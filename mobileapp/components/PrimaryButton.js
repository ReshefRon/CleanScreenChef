// components/PrimaryButton.js
import React, { useRef, useMemo } from "react";
import {
  Pressable,
  Text,
  StyleSheet,
  Animated,
  Platform,
  View,
  ActivityIndicator,
} from "react-native";
import * as Haptics from "expo-haptics";
import theme from "../theme";

/**
 * Props:
 * - label: string
 * - onPress: () => void
 * - disabled?: boolean
 * - loading?: boolean
 * - iconLeft?: React.ReactNode
 * - iconRight?: React.ReactNode
 * - size?: "sm" | "md" | "lg" (default "md")
 * - fullWidth?: boolean
 * - haptics?: boolean (default true)
 * - testID?: string
 */
export default function PrimaryButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  iconLeft,
  iconRight,
  size = "md",
  fullWidth = false,
  haptics = true,
  testID,
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const dims = useMemo(() => {
    const map = {
      sm: { height: 44, fs: 14, lh: 18, hp: 14 },
      md: { height: 56, fs: 16, lh: 20, hp: 18 },
      lg: { height: 64, fs: 17, lh: 22, hp: 20 },
    };
    return map[size] || map.md;
  }, [size]);

  const pulse = (v) =>
    Animated.spring(scale, {
      toValue: v,
      useNativeDriver: true,
      friction: 5,
      tension: 200,
    }).start();

  const handlePress = () => {
      if (disabled || loading) return;
      if (haptics) Haptics.selectionAsync().catch(() => {});
      onPress?.();
  };

  const containerStyle = [
    styles.btn,
    {
      height: dims.height,
      paddingHorizontal: dims.hp,
      borderRadius: theme.radius.pill,
      backgroundColor: disabled
        ? theme.colors.primaryDisabled ?? "#9aa7ff"
        : theme.colors.primary,
      borderColor: theme.colors.accent,
    },
    fullWidth && { alignSelf: "stretch" },
  ];

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: loading }}
        android_ripple={{
          color: "rgba(255,255,255,0.18)",
          borderless: false,
        }}
        onPressIn={() => (!disabled && !loading ? pulse(0.98) : null)}
        onPressOut={() => pulse(1)}
        onPress={handlePress}
        disabled={disabled || loading}
        style={({ pressed }) => [
          containerStyle,
          pressed && !disabled && !loading && { backgroundColor: theme.colors.primaryDark },
          Platform.OS === "ios" && styles.iosShadow,
        ]}
      >
        <View style={styles.contentRow}>
          {iconLeft ? <View style={styles.iconLeft}>{iconLeft}</View> : null}
          <Text
            style={[
              styles.text,
              {
                fontSize: dims.fs,
                lineHeight: dims.lh,
                fontWeight: theme.type?.button?.fontWeight || "700",
                opacity: loading ? 0.0 : 1.0, // hide text while spinner shows
              },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {iconRight ? <View style={styles.iconRight}>{iconRight}</View> : null}

          {loading ? (
            <View style={styles.loaderOverlay} pointerEvents="none">
              <ActivityIndicator size="small" color="#fff" />
            </View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  iosShadow: {
    // small, soft shadow that looks good under iOS
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  iconLeft: { marginRight: 4 },
  iconRight: { marginLeft: 4 },
  text: {
    color: "#fff",
    // fontSize / lineHeight set dynamically per size
  },
  loaderOverlay: {
    position: "absolute",
    right: 12,
  },
});
