// App.js
import React, { useEffect } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import HomeScreen from "./screens/HomeScreen";
import MealDBScreen from "./screens/MealDBScreen";
import RecipesScreen from "./screens/RecipesScreen";
import StepScreen from "./screens/StepScreen";
import LoginScreen from "./screens/LoginScreen";


// Preload random loader GIFs once on app start
import { Asset } from "expo-asset";
import { LOADER_SOURCES } from "./components/RandomLoader";

const Stack = createNativeStackNavigator();

export default function App() {
  // Warm up loader GIFs so the first show is instant
  useEffect(() => {
    Asset.loadAsync(LOADER_SOURCES).catch(() => {
      // ignore preload errors; runtime will still try to load on demand
    });
  }, []);

  return (
    <NavigationContainer>
      {/* Keep headers hidden; StepScreen has its own floating back button */}
      <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName="Login">
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="Home" component={HomeScreen} />
        <Stack.Screen name="MealDB" component={MealDBScreen} options={{ title: "TheMealDB" }} />
        <Stack.Screen name="Recipes" component={RecipesScreen} />
        <Stack.Screen name="Step" component={StepScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
