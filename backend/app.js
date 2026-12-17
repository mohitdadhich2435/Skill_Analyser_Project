import express from "express";
import authRouter from "./routes/auth.js";
import organizationsRouter from "./routes/organizations.js";
import helmet from "helmet";
import cors from "cors";
import skillsRouter from "./routes/skills.js";
import jobsRouter from "./routes/jobs.js";
import profileRouter from "./routes/profile.js";
import matchesRouter from "./routes/matches.js";
import applicationsRouter from "./routes/applications.js";
import manageRouter from "./routes/manage.js";

const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || process.env.CLIENT_ORIGIN || "http://localhost:5173",
  credentials: true,
}));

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
app.use("/api/skills", skillsRouter);
app.use("/api/jobs", jobsRouter);
app.use("/api/profile", profileRouter);
app.use("/api", matchesRouter);
app.use("/api", applicationsRouter);
app.use("/api", manageRouter);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));

app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.code === 11000) {
    return res.status(409).json({ error: { code: "CONFLICT", message: "An account or record with those details already exists" } });
  }
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Request body must contain valid JSON" } });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Request contains invalid data" } });
  }
  if (error?.status) {
    return res.status(error.status).json({ error: { code: error.codeName || "ERROR", message: error.message } });
  }

  console.error(error);
  res.status(500).json({ error: "Internal server error" });
});

export default app;