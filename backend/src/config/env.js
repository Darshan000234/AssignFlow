import "dotenv/config";
import { z } from "zod";

const settings = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  JWT_SECRET: z.string().min(32),

  APP_ORIGIN: z.url().optional(),

  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(5000),

  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
});

const result = settings.safeParse(process.env);

if (!result.success) {
  const fields = result.error.issues.map(
    (issue) => issue.path.join(".")
  );

  throw new Error(
    `Check backend/.env settings for ${fields.join(", ")}`
  );
}

export const env = result.data;