import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

const server = app.listen(env.PORT, () => {
  console.log(`AssignFlow API listening on port ${env.PORT}`);
});

function shutdown() {
  server.close(async (error) => {
    await prisma.$disconnect();
    if (error) process.exitCode = 1;
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
