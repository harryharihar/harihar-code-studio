import type { ImageSourcePropType } from "react-native";

export const PRODUCT_IMAGES: Record<string, ImageSourcePropType> = {
  "starter-kit": require("../assets/products/starter-kit.jpg"),
  "tee-chai": require("../assets/products/tee-chai.jpg"),
  "hoodie-works": require("../assets/products/hoodie-works.jpg"),
  "mug-chai": require("../assets/products/mug-chai.jpg"),
  "stickers-dev": require("../assets/products/stickers-dev.jpg"),
  "sleeve-ship": require("../assets/products/sleeve-ship.jpg"),
  "cap-push": require("../assets/products/cap-push.jpg"),
};
export const LOGO: ImageSourcePropType = require("../assets/logo.png");
