// components/AboutModal.js
import React from "react";
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Image,
  ScrollView,
} from "react-native";
import { AntDesign, FontAwesome } from "@expo/vector-icons";
import theme from "../theme";

export default function AboutModal({ visible, onClose }) {
  const open = async (url) => {
    try {
      await Linking.openURL(url);
    } catch {}
  };

  return (
    <Modal visible={visible} animationType="fade" transparent>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>About</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeGlyph}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Scrollable content */}
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            {/* Logo */}
            <Image
              source={require("../assets/logo.png")}
              style={styles.logo}
              resizeMode="contain"
            />

            <Text style={styles.appName}>CleanScreenChef</Text>
            <Text style={styles.version}>Version 0.1.0</Text>

            <View style={{ height: theme.spacing.md }} />

            <Text style={styles.paragraph}>
              CleanScreenChef is an interactive cooking assistant that guides you
              step by step through recipes. It was born after the creator’s
              repeated frustration while cooking from messy online recipes full of
              ads, pop-ups, and endless scrolling. Here, the focus stays on
              simple, clear instructions — so you can enjoy cooking without
              distractions.
            </Text>

            <Text style={styles.paragraph}>
              Developed by <Text style={styles.bold}>Ron Reshef</Text>, Automation
              developer at Amazon and Computer Science student. Passionate about
              blending technology with everyday life.
            </Text>

            <Text style={[styles.paragraph, styles.favorite]}>
              Favorite dish to cook: <Text style={styles.italic}>Green Curry Noodles 🍜</Text>
            </Text>

      
            {/* Icon links */}
            <View style={styles.iconRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open GitHub profile"
                onPress={() => open("https://github.com/ReshefRon")}
                style={styles.iconBtn}
              >
                <AntDesign name="github" size={26} color={theme.colors.text} />
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Open LinkedIn profile"
                onPress={() =>
                  open("https://www.linkedin.com/in/ron-reshef-31327b19a/")
                }
                style={styles.iconBtn}
              >
                <AntDesign name="linkedin-square" size={26} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

          
            {/* Credits at bottom */}
            <View style={styles.credits}>
              <Text style={styles.subtle}>© 2025 Ron Reshef. All rights reserved.</Text>
            </View>

            {/* Acknowledgements (concise) */}
            <View style={styles.ackWrap}>
              <Text style={styles.ackText}>
                Recipes and data provided by TheMealDB; step illustrations generated with the OpenAI API. This is an independent project, not endorsed by either service.
              </Text>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    padding: theme.spacing.lg,
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderRadius: theme.radius.xl,
    ...theme.shadow.soft,
    alignSelf: "center",
    width: "92%",
    maxWidth: 520,
    maxHeight: "90%",
  },
  scroll: {
    maxHeight: "100%",
  },
  scrollContent: {
    paddingBottom: theme.spacing.md,
  },
  header: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: theme.spacing.sm,
  },
  title: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  closeBtn: {
    position: "absolute",
    right: 0,
    padding: theme.spacing.xs,
  },
  closeGlyph: { fontSize: 20, color: theme.colors.text },

  logo: {
    alignSelf: "center",
    width: 120,
    height: 70,
    marginBottom: theme.spacing.xs,
  },

  appName: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  version: {
    color: theme.colors.muted,
    fontSize: 13,
    textAlign: "center",
    marginTop: 4,
  },
  paragraph: {
    color: theme.colors.text,
    fontSize: 15,
    lineHeight: 22,
    marginTop: theme.spacing.md,
  },
  bold: { fontWeight: "700" },
  italic: { fontStyle: "italic" },

  favorite: {
    marginTop: theme.spacing.sm,
  },

  iconRow: {
    marginTop: theme.spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
  },
  iconBtn: {
    padding: 6,
    borderRadius: 999,
  },

  credits: {
    marginTop: theme.spacing.lg,
    alignItems: "center",
    gap: 2,
  },
  subtle: {
    color: theme.colors.muted,
    fontSize: 12,
  },
  ackWrap: {
    marginTop: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    alignItems: "center",
  },
  ackText: {
    fontSize: 12,
    color: theme.colors.muted,
    textAlign: "center",
  },
});
