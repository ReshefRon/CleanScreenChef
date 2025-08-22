// data/assetsMap.js
export const ASSETS = {
  "assets/recipes/pancakes/cover.png": require("../assets/recipes/pancakes/cover.png"),
  "assets/recipes/chocolate_cake/cover.png": require("../assets/recipes/chocolate_cake/cover.png"),
  "assets/recipes/shakshuka/cover.png": require("../assets/recipes/shakshuka/cover.png"),
  "assets/recipes/caesar_salad/cover.png": require("../assets/recipes/caesar_salad/cover.png"),
  "assets/recipes/chicken_curry/cover.png": require("../assets/recipes/chicken_curry/cover.png"),
  "assets/recipes/apple_pie/cover.png": require("../assets/recipes/apple_pie/cover.png")
};
export const resolveAsset = (p) => ASSETS[p] ?? null;
