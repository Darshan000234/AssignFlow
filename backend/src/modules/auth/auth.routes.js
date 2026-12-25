import { Router } from "express";

import { env } from "../../config/env.js";

import {
  register,
  login,
} from "./auth.service.js";

import {
  setSession,
  clearSession,
  requireAuth,
} from "../../middleware/auth.js";

import { createRateLimiter } from "../../middleware/rateLimit.js";

const router = Router();

const skipInTest = () => env.NODE_ENV === "test";

const registerLimiter = createRateLimiter({
  name: "auth-register",
  windowMs: 60 * 60_000,
  max: 15,
  message: "Too many registration attempts. Please try again later.",
  skip: skipInTest,
});

const loginLimiter = createRateLimiter({
  name: "auth-login",
  windowMs: 15 * 60_000,
  max: 20,
  message: "Too many sign-in attempts. Please wait a few minutes and retry.",
  skip: skipInTest,
});

function sessionPayload(user) {
  const isProfessor = user.role === "ADMIN";
  return {
    user,
    roleLabel: isProfessor ? "Professor" : "Student",
    redirectTo: isProfessor ? "/admin" : "/student",
  };
}

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");

  next();
});

router.post("/register", registerLimiter, async (req, res) => {
  const user = await register(req.body);

  setSession(res, user.id);

  res.status(201).json(sessionPayload(user));
});

router.post("/login", loginLimiter, async (req, res) => {
  const user = await login(req.body);

  setSession(res, user.id);

  res.status(200).json(sessionPayload(user));
});

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json(sessionPayload(req.user));
});

router.post("/logout", (req, res) => {
  clearSession(res);

  res.sendStatus(204);
});

export default router;