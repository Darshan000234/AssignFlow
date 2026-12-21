import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email();

const password = z
  .string()
  .min(12)
  .max(72)
  .refine(
    (value) => Buffer.byteLength(value, "utf8") <= 72,
    "Password cannot exceed 72 UTF-8 bytes"
  );

const loginSchema = z.strictObject({
  email,
  password,
});

const registerSchema = loginSchema.extend({
  name: z.string().trim().min(2).max(100),
});

export const publicFields = {
  id: true,
  name: true,
  email: true,
  role: true,
};

// Perform a password comparison even when the email is unknown.
const dummyHash = bcrypt.hash(randomUUID(), 12);

function parse(schema, body) {
  const result = schema.safeParse(body);

  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path[0] ?? "body";

    throw new AppError(
      400,
      "INVALID_INPUT",
      `${field}: ${issue.message}`
    );
  }

  return result.data;
}

export async function register(body) {
  const { name, email, password } = parse(
    registerSchema,
    body
  );

  const passwordHash = await bcrypt.hash(password, 12);

  try {
    return await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: "STUDENT",
      },

      select: publicFields,
    });

  } catch (error) {
    if (error.code === "P2002") {
      throw new AppError(
        409,
        "EMAIL_TAKEN",
        "Email already registered"
      );
    }

    throw error;
  }
}

export async function login(body) {
  const { email, password } = parse(
    loginSchema,
    body
  );

  const user = await prisma.user.findUnique({
    where: {
      email,
    },

    select: {
      ...publicFields,
      passwordHash: true,
    },
  });

  const valid = await bcrypt.compare(
    password,
    user?.passwordHash ?? await dummyHash
  );

  if (!user || !valid) {
    throw new AppError(
      401,
      "INVALID_CREDENTIALS",
      "Invalid email or password"
    );
  }

  const { passwordHash, ...profile } = user;

  return profile;
}