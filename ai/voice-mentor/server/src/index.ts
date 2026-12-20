import { app } from "./app.ts";
import { config } from "./config.ts";

app.listen(config.port, "0.0.0.0", () => {
  console.log(`Token server ready on port ${config.port}`);
});
