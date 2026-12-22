import "dotenv/config";

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.js",
  },

  datasource: {
    url:
      process.env.NODE_ENV === "production"
        ? process.env.DATABASE_URL_UNPOOLED
        : process.env.DATABASE_URL,
  },
});