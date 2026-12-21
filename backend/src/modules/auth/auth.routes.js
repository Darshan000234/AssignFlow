import { Router } from "express";

import {
  register,
  login,
} from "./auth.service.js";

import {
  setSession,
  clearSession,
  requireAuth,
} from "../../middleware/auth.js";

const router = Router();

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");

  next();
});

router.post("/register", async (req, res) => {
  const user = await register(req.body);

  res.status(201).json({
    user,
  });
});

router.post("/login", async (req, res) => {
  const user = await login(req.body);

  setSession(res, user.id);

  res.status(200).json({
    user,
  });
});

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({
    user: req.user,
  });
});

router.post("/logout", (req, res) => {
  clearSession(res);

  res.sendStatus(204);
});

export default router;