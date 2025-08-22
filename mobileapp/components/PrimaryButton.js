// components/PrimaryButton.js — tweak קטן (אם בא לך)
import React, { useRef } from "react";
import { Pressable, Text, StyleSheet, Animated } from "react-native";
import theme from "../theme";

export default function PrimaryButton({ label, onPress, disabled = false }) {
  const scale = useRef(new Animated.Value(1)).current;
  const pulse = (v) => Animated.spring(scale, { toValue: v, useNativeDriver: true, friction: 5, tension: 200 }).start();

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPressIn={() => pulse(0.98)}
        onPressOut={() => pulse(1)}
        onPress={onPress}
        disabled={disabled}
        style={({ pressed }) => [
          styles.btn,
          pressed && { backgroundColor: theme.colors.primaryDark }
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
    borderWidth: 1,                       // קונטור עדין
    borderColor: theme.colors.accent,
    shadowColor: "#000",
    shadowOpacity: 0.12,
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
