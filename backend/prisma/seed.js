import bcrypt from "bcrypt";
import { prisma } from "../src/config/prisma.js";
import { env } from "../src/config/env.js";

const people = [
  ["Professor Rao", "professor", "ADMIN"],
  ["Professor Nair", "nair", "ADMIN"],
  ["Asha Verma", "asha", "STUDENT"],
  ["Ravi Kumar", "ravi", "STUDENT"],
  ["Meera Patel", "meera", "STUDENT"],
  ["Kabir Shah", "kabir", "STUDENT"],
  ["Neha Joshi", "neha", "STUDENT"],
].map(([name, alias, role], index) => ({
  id: `da000000-0000-4000-8000-00000000000${index + 1}`,
  name,
  email: `${alias}@assignflow.example`,
  role,
}));

const demoCourses = [
  {
    code: "CS301",
    title: "Database Systems",
    description:
      "Relational modeling, normalization, SQL querying, indexing, and transactions.",
    joinCode: "DBS3X7K9",
    ownerIndex: 0,
  },
  {
    code: "CS302",
    title: "Web Engineering",
    description:
      "Full-stack architecture, REST APIs, authentication, and responsive UI design.",
    joinCode: "WEB4M8P2",
    ownerIndex: 0,
  },
  {
    code: "CS303",
    title: "Operating Systems",
    description:
      "Processes, scheduling, concurrency, memory management, and file systems.",
    joinCode: "OPS5N6Q3",
    ownerIndex: 1,
  },
];

async function seed() {
  const url = new URL(env.DATABASE_URL);
  if (
    env.NODE_ENV !== "development" ||
    url.pathname !== "/assignflow_dev" ||
    !["localhost", "127.0.0.1", "db"].includes(url.hostname) ||
    url.search
  ) {
    throw new Error("The demo seed requires a local assignflow_dev database.");
  }

  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error(
      "Set DEMO_PASSWORD to a local-only password of 12 to 72 ASCII characters."
    );
  }

  const existingUsers = await prisma.user.findMany({
    where: { id: { in: people.map((person) => person.id) } },
    select: { id: true, email: true },
  });
  const existingCourses = await prisma.course.findMany({
    where: { code: { in: demoCourses.map((course) => course.code) } },
    select: { code: true },
  });

  if (existingUsers.length || existingCourses.length) {
    const allUsersMatch = people.every((person) =>
      existingUsers.some(
        (user) => user.id === person.id && user.email === person.email
      )
    );
    const allCoursesMatch = demoCourses.every((course) =>
      existingCourses.some((row) => row.code === course.code)
    );

    if (allUsersMatch && allCoursesMatch) {
      console.log(
        "Round 2 demo data already exists. Data and passwords left unchanged."
      );
      return;
    }

    throw new Error(
      "Partial demo data detected. Inspect assignflow_dev before retrying."
    );
  }

  const hashes = await Promise.all(people.map(() => bcrypt.hash(password, 12)));
  const [profRao, profNair, asha, ravi, meera, kabir, neha] = people;

  const now = Date.now();
  const daysFromNow = (days) => new Date(now + days * 86_400_000);
  const daysAgo = (days) => new Date(now - days * 86_400_000);
  const hoursAgo = (hours) => new Date(now - hours * 3_600_000);

  // Syntactically valid placeholder that passes validLink().
  // Clearly labeled [DEMO] — replace with a real read-only OneDrive folder before recording if available.
  const oneDriveUrl = "https://onedrive.live.com/?cid=demo-placeholder";

  await prisma.$transaction(async (tx) => {
    // 1. Users (2 professors + 5 students).
    await tx.user.createMany({
      data: people.map((person, index) => ({
        ...person,
        passwordHash: hashes[index],
      })),
    });

    // 2. Courses (cross-professor ownership).
    const cs301 = await tx.course.create({
      data: {
        code: demoCourses[0].code,
        title: demoCourses[0].title,
        description: demoCourses[0].description,
        joinCode: demoCourses[0].joinCode,
        professorId: profRao.id,
      },
    });
    const cs302 = await tx.course.create({
      data: {
        code: demoCourses[1].code,
        title: demoCourses[1].title,
        description: demoCourses[1].description,
        joinCode: demoCourses[1].joinCode,
        professorId: profRao.id,
      },
    });
    const cs303 = await tx.course.create({
      data: {
        code: demoCourses[2].code,
        title: demoCourses[2].title,
        description: demoCourses[2].description,
        joinCode: demoCourses[2].joinCode,
        professorId: profNair.id,
      },
    });

    // 3. Enrollments.
    //    Kabir & Neha are intentionally NOT enrolled in CS302 yet (demo join code WEB4M8P2).
    const enrolledAt = daysAgo(25);
    await tx.enrollment.createMany({
      data: [
        { courseId: cs301.id, studentId: asha.id, enrolledAt },
        { courseId: cs301.id, studentId: ravi.id, enrolledAt },
        { courseId: cs301.id, studentId: meera.id, enrolledAt },
        { courseId: cs301.id, studentId: kabir.id, enrolledAt },
        { courseId: cs301.id, studentId: neha.id, enrolledAt },
        { courseId: cs302.id, studentId: asha.id, enrolledAt },
        { courseId: cs302.id, studentId: ravi.id, enrolledAt },
        { courseId: cs302.id, studentId: meera.id, enrolledAt },
        { courseId: cs303.id, studentId: asha.id, enrolledAt },
      ],
    });

    // 4. Per-course StudyGroups (Ravi is a member in CS301 and Group Leader in CS302).
    const schemaBuilders = await tx.studyGroup.create({
      data: {
        courseId: cs301.id,
        name: "Schema Builders",
        creatorId: asha.id,
        createdAt: daysAgo(21),
      },
    });
    const queryNinjas = await tx.studyGroup.create({
      data: {
        courseId: cs301.id,
        name: "Query Ninjas",
        creatorId: meera.id,
        createdAt: daysAgo(20),
      },
    });
    const frontendCrew = await tx.studyGroup.create({
      data: {
        courseId: cs302.id,
        name: "Frontend Crew",
        creatorId: ravi.id,
        createdAt: daysAgo(15),
      },
    });

    // 5. Memberships.
    //    Neha joins Schema Builders 1 day ago (AFTER Asha's ack 2 days ago) to showcase late-joiner tracking.
    await tx.membership.createMany({
      data: [
        {
          courseId: cs301.id,
          groupId: schemaBuilders.id,
          studentId: asha.id,
          joinedAt: daysAgo(21),
        },
        {
          courseId: cs301.id,
          groupId: schemaBuilders.id,
          studentId: ravi.id,
          joinedAt: daysAgo(18),
        },
        {
          courseId: cs301.id,
          groupId: schemaBuilders.id,
          studentId: neha.id,
          joinedAt: daysAgo(1),
        },
        {
          courseId: cs301.id,
          groupId: queryNinjas.id,
          studentId: meera.id,
          joinedAt: daysAgo(20),
        },
        {
          courseId: cs302.id,
          groupId: frontendCrew.id,
          studentId: ravi.id,
          joinedAt: daysAgo(15),
        },
        {
          courseId: cs302.id,
          groupId: frontendCrew.id,
          studentId: asha.id,
          joinedAt: daysAgo(14),
        },
      ],
    });

    // 6. Invitations (accepted + pending across courses).
    await tx.invitation.createMany({
      data: [
        { groupId: schemaBuilders.id, studentId: ravi.id, status: "ACCEPTED" },
        { groupId: schemaBuilders.id, studentId: neha.id, status: "ACCEPTED" },
        { groupId: queryNinjas.id, studentId: kabir.id, status: "PENDING" },
        { groupId: frontendCrew.id, studentId: asha.id, status: "ACCEPTED" },
        { groupId: frontendCrew.id, studentId: meera.id, status: "PENDING" },
      ],
    });

    // 7. Assignments (7 total covering INDIVIDUAL/GROUP, ALL/GROUPS, and all statuses).
    const erDiagram = await tx.assignment.create({
      data: {
        courseId: cs301.id,
        professorId: profRao.id,
        title: "[DEMO] ER Diagram & Keys",
        description:
          "Demo resource placeholder. Upload an ER diagram explaining primary, composite, and foreign keys to the shared course OneDrive folder.",
        dueAt: daysFromNow(7),
        oneDriveUrl,
        audience: "ALL",
        submissionType: "INDIVIDUAL",
      },
    });

    const normalization = await tx.assignment.create({
      data: {
        courseId: cs301.id,
        professorId: profRao.id,
        title: "[DEMO] SQL Normalization Worksheet",
        description:
          "Demo resource placeholder. Normalize the provided invoice table through BCNF and justify each decomposition step.",
        dueAt: daysAgo(3),
        oneDriveUrl,
        audience: "ALL",
        submissionType: "INDIVIDUAL",
      },
    });

    const schemaMilestone = await tx.assignment.create({
      data: {
        courseId: cs301.id,
        professorId: profRao.id,
        title: "[DEMO] Schema Design Milestone",
        description:
          "Demo resource placeholder. Submit your team's finalized PostgreSQL schema and constraints. Only the group leader acknowledges submission.",
        dueAt: daysFromNow(5),
        oneDriveUrl,
        audience: "GROUPS",
        submissionType: "GROUP",
        targets: {
          create: [
            { groupId: schemaBuilders.id },
            { groupId: queryNinjas.id },
          ],
        },
      },
    });

    const indexingBench = await tx.assignment.create({
      data: {
        courseId: cs301.id,
        professorId: profRao.id,
        title: "[DEMO] Indexing Benchmark",
        description:
          "Demo resource placeholder. Compare EXPLAIN ANALYZE output before and after adding composite indexes. Only the group leader acknowledges submission.",
        dueAt: daysAgo(2),
        oneDriveUrl,
        audience: "GROUPS",
        submissionType: "GROUP",
        targets: {
          create: [
            { groupId: schemaBuilders.id },
            { groupId: queryNinjas.id },
          ],
        },
      },
    });

    await tx.assignment.create({
      data: {
        courseId: cs302.id,
        professorId: profRao.id,
        title: "[DEMO] Responsive Dashboard Prototype",
        description:
          "Demo resource placeholder. Deliver mobile, tablet, and desktop layouts with accessible focus states. Only the group leader acknowledges submission.",
        dueAt: daysFromNow(10),
        oneDriveUrl,
        audience: "GROUPS",
        submissionType: "GROUP",
        targets: {
          create: [{ groupId: frontendCrew.id }],
        },
      },
    });

    // Zero confirmations / acknowledgments — ready for testing safe guarded DELETE.
    await tx.assignment.create({
      data: {
        courseId: cs302.id,
        professorId: profRao.id,
        title: "[DEMO] REST API Spec Draft",
        description:
          "Demo resource placeholder. Draft endpoint contracts and error codes. Kept intentionally empty to demonstrate safe assignment deletion.",
        dueAt: daysFromNow(14),
        oneDriveUrl,
        audience: "ALL",
        submissionType: "INDIVIDUAL",
      },
    });

    // Owned by Professor Nair — verifies cross-professor isolation.
    await tx.assignment.create({
      data: {
        courseId: cs303.id,
        professorId: profNair.id,
        title: "[DEMO] Process Scheduling Essay",
        description:
          "Demo resource placeholder. Compare Round Robin, SRTF, and Multilevel Feedback Queue scheduling trade-offs.",
        dueAt: daysFromNow(6),
        oneDriveUrl,
        audience: "ALL",
        submissionType: "INDIVIDUAL",
      },
    });

    // 8. Individual confirmations (INDIVIDUAL assignments only).
    await tx.confirmation.createMany({
      data: [
        // ER Diagram (due +7d): Asha & Ravi CONFIRMED; Meera, Kabir, Neha PENDING.
        {
          assignmentId: erDiagram.id,
          studentId: asha.id,
          confirmedAt: daysAgo(2),
        },
        {
          assignmentId: erDiagram.id,
          studentId: ravi.id,
          confirmedAt: daysAgo(1),
        },
        // Normalization (due -3d): Asha CONFIRMED, Ravi LATE; Meera, Kabir, Neha OVERDUE.
        {
          assignmentId: normalization.id,
          studentId: asha.id,
          confirmedAt: daysAgo(5),
        },
        {
          assignmentId: normalization.id,
          studentId: ravi.id,
          confirmedAt: daysAgo(1),
        },
      ],
    });

    // 9. Group acknowledgments (GROUP assignments only — zero fake Confirmation rows).
    await tx.groupAcknowledgment.createMany({
      data: [
        // Schema Milestone (due +5d): Schema Builders ACKNOWLEDGED by Asha (-2d).
        // Neha joined -1d ago -> late joiner! Query Ninjas remains PENDING.
        {
          assignmentId: schemaMilestone.id,
          groupId: schemaBuilders.id,
          acknowledgedById: asha.id,
          confirmedAt: daysAgo(2),
        },
        // Indexing Benchmark (due -2d): Query Ninjas LATE (-6h). Schema Builders OVERDUE.
        {
          assignmentId: indexingBench.id,
          groupId: queryNinjas.id,
          acknowledgedById: meera.id,
          confirmedAt: hoursAgo(6),
        },
      ],
    });
  });

  console.log(
    "Round 2 demo created: 7 users (2 professors, 5 students), 3 courses, 9 enrollments, 3 groups, 6 memberships, 5 invitations, 7 assignments, 4 confirmations, 2 group acknowledgments."
  );
  console.log("Course join codes -> CS301: DBS3X7K9 | CS302: WEB4M8P2 | CS303: OPS5N6Q3");
}

try {
  await seed();
} finally {
  await prisma.$disconnect();
}