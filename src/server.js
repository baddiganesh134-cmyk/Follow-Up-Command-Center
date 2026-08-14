import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import "./db.js";
import tasksRouter from "./routes/tasks.js";
import { CATEGORIES } from "./claude.js";
import { authEnabled, checkPassword, makeSessionCookie, clearSessionCookie, requireAuth } from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json());

app.get("/healthz", (req, res) => res.send("ok"));

app.get("/login.html", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "login.html"));
});

app.post("/api/login", (req, res) => {
  if (checkPassword(req.body && req.body.password)) {
    res.setHeader("Set-Cookie", makeSessionCookie());
    return res.json({ ok: true });
  }
  res.status(401).json({ error: "Incorrect password" });
});

app.post("/api/logout", (req, res) => {
  res.setHeader("Set-Cookie", clearSessionCookie());
  res.json({ ok: true });
});

app.use(requireAuth);
app.use(express.static(path.join(__dirname, "..", "public")));

app.use("/api/tasks", tasksRouter);

app.get("/api/meta/categories", (req, res) => {
  res.json({ categories: CATEGORIES });
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    anthropicKeyConfigured: !!process.env.ANTHROPIC_API_KEY,
    authEnabled: authEnabled(),
    model: process.env.CLAUDE_MODEL || "claude-haiku-4-5",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Follow-up command center running at http://localhost:${PORT}`);
});
