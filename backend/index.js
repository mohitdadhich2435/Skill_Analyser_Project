import 'dotenv/config.js';
import mongoose from "mongoose";
import app from "./app.js";
import { DB_Name } from "./utils/constants.js";
import { validateJwtSecrets } from "./lib/session.js";

const port = Number(process.env.PORT ?? 8080);
const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  throw new Error("MONGODB_URI must be configured before starting the backend");
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port");
}

validateJwtSecrets();

try {
  await mongoose.connect(`${mongoUri}/${DB_Name}`);
  app.listen(port, () => {
    console.log(`Backend listening on port ${port}`);
  });
} catch (error) {
  console.error("Failed to connect to MongoDB", error);
  process.exit(1);
}