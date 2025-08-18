import React, { useRef } from "react";
import { Pressable, Text, StyleSheet, Animated } from "react-native";
import theme from "../theme"; // <-- default import

export default function PrimaryButton({ label, onPress, disabled = false }) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (to) =>
    Animated.spring(scale, {
      toValue: to,
      useNativeDriver: true,
      friction: 5,
      tension: 200,
    }).start();

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={disabled}
        onPressIn={() => animateTo(0.98)}
        onPressOut={() => animateTo(1)}
        onPress={onPress}
        style={({ pressed }) => [
          styles.btn,
          pressed && { backgroundColor: theme.colors.primaryDark },
          disabled && { opacity: 0.6 },
        ]}
      >
        <Text style={styles.text}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 56,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  text: {
    color: "#fff",
    fontSize: theme.type.button.fontSize,
    fontWeight: theme.type.button.fontWeight,
    lineHeight: theme.type.button.lineHeight,
  },
});
