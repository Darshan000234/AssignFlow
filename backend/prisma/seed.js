import bcrypt from "bcrypt";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

const people = [
  ["Professor Rao", "professor", "ADMIN"],
  ["Asha", "asha", "STUDENT"],
  ["Ravi", "ravi", "STUDENT"],
  ["Meera", "meera", "STUDENT"],
  ["Kabir", "kabir", "STUDENT"],
].map(([name, alias, role], index) => ({
  id: `da000000-0000-4000-8000-00000000000${index + 1}`,
  name, email: `${alias}@assignflow.example`, role,
}));

async function seed() {
  const url = new URL(env.DATABASE_URL);
  if (env.NODE_ENV !== "development" || url.pathname !== "/assignflow_dev" ||
      !["localhost", "127.0.0.1", "db"].includes(url.hostname) || url.search) {
    throw new Error("The demo seed requires a local assignflow_dev database.");
  }

  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error("Set DEMO_PASSWORD to a local-only password of 12 to 72 ASCII characters.");
  }

  const existing = await prisma.user.findMany({
    where: { id: { in: people.map((person) => person.id) } },
    select: { id: true, email: true },
  });
  if (existing.length) {
    if (people.every((p) => existing.some((u) => u.id === p.id && u.email === p.email))) {
      console.log("Demo accounts already exist. Data and passwords left unchanged.");
      return;
    }
    throw new Error("Partial demo roster detected. Inspect it before retrying.");
  }

  const hashes = await Promise.all(people.map(() => bcrypt.hash(password, 12)));
  const [professor, asha, ravi, meera, kabir] = people;
  const dueInDays = (days) => new Date(Date.now() + days * 86_400_000);
  // This placeholder opens OneDrive. Replace it with a real submission link before the demo.
  const oneDriveUrl = "https://onedrive.live.com/";

  await prisma.$transaction(async (tx) => {
    await tx.user.createMany({
      data: people.map((person, index) => ({ ...person, passwordHash: hashes[index] })),
    });
    const alpha = await tx.studyGroup.create({
      data: { name: "Alpha", creatorId: asha.id },
    });
    const beta = await tx.studyGroup.create({
      data: { name: "Beta", creatorId: meera.id },
    });
    await tx.membership.createMany({ data: [
      { groupId: alpha.id, studentId: asha.id },
      { groupId: alpha.id, studentId: ravi.id },
      { groupId: beta.id, studentId: meera.id },
    ] });
    await tx.invitation.createMany({ data: [
      { groupId: alpha.id, studentId: ravi.id, status: "ACCEPTED" },
      { groupId: beta.id, studentId: kabir.id, status: "PENDING" },
    ] });
    const shared = await tx.assignment.create({ data: {
      professorId: professor.id, audience: "ALL", title: "Database design",
      description: "Submit an ER diagram and explain the keys.", dueAt: dueInDays(7), oneDriveUrl,
    } });
    const targeted = await tx.assignment.create({ data: {
      professorId: professor.id, audience: "GROUPS", title: "API design",
      description: "Document the group endpoints and authorization rules.",
      dueAt: dueInDays(10), oneDriveUrl, targets: { create: { groupId: alpha.id } },
    } });
    await tx.confirmation.createMany({ data: [
      { assignmentId: shared.id, studentId: asha.id },
      { assignmentId: shared.id, studentId: ravi.id },
      { assignmentId: targeted.id, studentId: asha.id },
    ] });
  });
  console.log("Demo created. 5 users, 2 groups, 2 assignments and 3 confirmations.");
}

try {
  await seed();
} finally {
  await prisma.$disconnect();
}
