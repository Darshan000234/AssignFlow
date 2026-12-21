import { z } from "zod";
import jwt from "jsonwebtoken";

import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";

import { AppError } from "../utils/AppError.js";

import { publicFields } from "../modules/auth/auth.service.js";

const production = env.NODE_ENV === "production";

if (production && !env.APP_ORIGIN?.startsWith("https://")) {
  throw new Error("Set APP_ORIGIN to the HTTPS frontend origin");
}

const origins = env.APP_ORIGIN
  ? [new URL(env.APP_ORIGIN).origin]
  : ["http://127.0.0.1:5173", "http://localhost:5173"];

export function checkOrigin(req, res, next) {
  const safeMethods = ["GET", "HEAD", "OPTIONS"];

  if (safeMethods.includes(req.method)) {
    return next();
  }

  if (!origins.includes(req.get("Origin"))) {
    throw new AppError(403, "BAD_ORIGIN", "Untrusted request origin");
  }

  next();
}

const cookieName = "assignflow_session";

const cookie = {
  httpOnly: true,
  secure: production,
  sameSite: "lax",
  path: "/api",
};

const claims = {
  issuer: "assignflow-api",
  audience: "assignflow-web",
};

const ttl = 30 * 60;

export function setSession(res, id) {
  const token = jwt.sign(
    {
      sub: id,
    },

    env.JWT_SECRET,

    {
      ...claims,
      algorithm: "HS256",
      expiresIn: ttl,
    },
  );

  res.cookie(cookieName, token, {
    ...cookie,
    maxAge: ttl * 1000,
  });
}

export function clearSession(res) {
  res.clearCookie(cookieName, cookie);
}

export async function requireAuth(req, res, next) {
  const token = req.cookies?.[cookieName];

  const unauthorized = new AppError(401, "UNAUTHORIZED", "Please log in again");

  if (!token) {
    throw unauthorized;
  }

  let payload;

  try {
    payload = jwt.verify(token, env.JWT_SECRET, {
      ...claims,
      algorithms: ["HS256"],
    });
  } catch {
    throw unauthorized;
  }

  if (!z.uuid().safeParse(payload.sub).success || !payload.exp) {
    throw unauthorized;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: payload.sub,
    },

    select: publicFields,
  });

  if (!user) {
    throw unauthorized;
  }

  req.user = user;

  next();
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      throw new AppError(401, "UNAUTHORIZED", "Login required");
    }

    if (!roles.includes(req.user.role)) {
      throw new AppError(403, "FORBIDDEN", "Permission denied");
    }

    next();
  };
}
