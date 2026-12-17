import express from "express";
import authRouter from "./routes/auth.js";
import organizationsRouter from "./routes/organizations.js";

const app = express();

app.disable("x-powered-by");

app.use((req, res, next) => {
  const allowedOrigin = process.env.CLIENT_ORIGIN?.replace(/\/$/, "");
  const origin = req.get("Origin");

  if (origin && allowedOrigin && origin !== allowedOrigin) {
    return res.status(403).json({ error: "Origin is not allowed" });
  }
  if (origin && allowedOrigin) {
    res.set("Access-Control-Allow-Origin", allowedOrigin);
    res.set("Access-Control-Allow-Credentials", "true");
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token");
    res.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.use(express.json({ limit: "20kb" }));

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRouter);
app.use("/api/organizations", organizationsRouter);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.code === 11000) {
    return res.status(409).json({ error: "An account or record with those details already exists" });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must contain valid JSON" });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ error: "Request contains invalid data" });
  }

  console.error(error);
  res.status(500).json({ error: "Internal server error" });
});

export default app;