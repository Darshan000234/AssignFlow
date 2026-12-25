BEGIN;

-- 1. New enum for explicit submission accountability (Round 1 rows default to INDIVIDUAL).
CREATE TYPE "SubmissionType" AS ENUM ('INDIVIDUAL', 'GROUP');

-- 2. New tables: Course, Enrollment, GroupAcknowledgment.
CREATE TABLE "Course" (
    "id" UUID NOT NULL,
    "code" VARCHAR(24) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "joinCode" VARCHAR(12) NOT NULL,
    "professorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Course_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Enrollment" (
    "courseId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "enrolledAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("courseId","studentId")
);

CREATE TABLE "GroupAcknowledgment" (
    "assignmentId" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "acknowledgedById" UUID NOT NULL,
    "confirmedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupAcknowledgment_pkey" PRIMARY KEY ("assignmentId","groupId")
);

-- 3. Expand existing tables with nullable courseId columns and default submissionType.
ALTER TABLE "StudyGroup" ADD COLUMN "courseId" UUID;
ALTER TABLE "Membership" ADD COLUMN "courseId" UUID;
ALTER TABLE "Assignment" ADD COLUMN "courseId" UUID;
ALTER TABLE "Assignment" ADD COLUMN "submissionType" "SubmissionType" NOT NULL DEFAULT 'INDIVIDUAL';

-- 4. Indexes & checks on new tables.
CREATE UNIQUE INDEX "Course_code_key" ON "Course"("code");
CREATE UNIQUE INDEX "Course_joinCode_key" ON "Course"("joinCode");
CREATE INDEX "Course_professorId_idx" ON "Course"("professorId");
CREATE INDEX "Enrollment_studentId_idx" ON "Enrollment"("studentId");
CREATE INDEX "GroupAcknowledgment_groupId_idx" ON "GroupAcknowledgment"("groupId");
CREATE INDEX "GroupAcknowledgment_acknowledgedById_idx" ON "GroupAcknowledgment"("acknowledgedById");

ALTER TABLE "Course" ADD CONSTRAINT "Course_code_normalized"
    CHECK ("code" <> '' AND "code" = upper(btrim("code")));

ALTER TABLE "Course" ADD CONSTRAINT "Course_joinCode_normalized"
    CHECK ("joinCode" ~ '^[A-Z0-9]{6,12}$');

ALTER TABLE "Course" ADD CONSTRAINT "Course_professorId_fkey"
    FOREIGN KEY ("professorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GroupAcknowledgment" ADD CONSTRAINT "GroupAcknowledgment_assignmentId_fkey"
    FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GroupAcknowledgment" ADD CONSTRAINT "GroupAcknowledgment_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "StudyGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GroupAcknowledgment" ADD CONSTRAINT "GroupAcknowledgment_acknowledgedById_fkey"
    FOREIGN KEY ("acknowledgedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Safe non-destructive backfill for existing Round 1 databases.
--    No-op on completely empty databases (e.g., fresh assignflow_test).
DO $$
DECLARE
    alphabet CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    has_assignments boolean;
    has_groups boolean;
    prof_rec record;
    seq integer := 0;
    legacy_course_id uuid;
    primary_course_id uuid := NULL;
    course_code text;
    join_code text;
    raw_bytes bytea;
    i integer;
BEGIN
    SELECT EXISTS (SELECT 1 FROM "Assignment") INTO has_assignments;
    SELECT EXISTS (SELECT 1 FROM "StudyGroup") INTO has_groups;

    IF NOT has_assignments AND NOT has_groups THEN
        RETURN;
    END IF;

    -- Create one legacy course per professor who already owns assignments,
    -- preserving strict per-professor ownership boundaries.
    IF has_assignments THEN
        FOR prof_rec IN
            SELECT DISTINCT "professorId"
            FROM "Assignment"
            ORDER BY "professorId"
        LOOP
            seq := seq + 1;
            legacy_course_id := gen_random_uuid();
            course_code := CASE
                WHEN seq = 1 THEN 'LEGACY-R1'
                ELSE 'LEGACY-R1-' || seq::text
            END;

            LOOP
                raw_bytes := decode(md5(gen_random_uuid()::text || clock_timestamp()::text), 'hex');
                join_code := '';
                FOR i IN 0..7 LOOP
                    join_code := join_code || substr(alphabet, (get_byte(raw_bytes, i) % 32) + 1, 1);
                END LOOP;
                EXIT WHEN NOT EXISTS (SELECT 1 FROM "Course" WHERE "joinCode" = join_code);
            END LOOP;

            INSERT INTO "Course" ("id", "code", "title", "description", "joinCode", "professorId", "createdAt", "updatedAt")
            VALUES (
                legacy_course_id,
                course_code,
                CASE
                    WHEN seq = 1 THEN 'General Course (Round 1)'
                    ELSE 'General Course (Round 1 - ' || seq::text || ')'
                END,
                'Automatically migrated coursework from AssignFlow Round 1.',
                join_code,
                prof_rec."professorId",
                CURRENT_TIMESTAMP,
                CURRENT_TIMESTAMP
            );

            IF primary_course_id IS NULL THEN
                primary_course_id := legacy_course_id;
            END IF;

            -- Enroll existing students so no Round 1 assignment loses visibility.
            INSERT INTO "Enrollment" ("courseId", "studentId", "enrolledAt")
            SELECT legacy_course_id, u."id", CURRENT_TIMESTAMP
            FROM "User" u
            WHERE u."role" = 'STUDENT'
            ON CONFLICT ("courseId", "studentId") DO NOTHING;

            UPDATE "Assignment"
            SET "courseId" = legacy_course_id
            WHERE "professorId" = prof_rec."professorId"
              AND "courseId" IS NULL;
        END LOOP;
    END IF;

    -- Fallback when groups exist without any assignments yet.
    IF has_groups AND primary_course_id IS NULL THEN
        SELECT u."id" INTO prof_rec
        FROM "User" u
        WHERE u."role" = 'ADMIN'
        ORDER BY u."createdAt" ASC, u."id" ASC
        LIMIT 1;

        IF prof_rec IS NULL THEN
            RAISE EXCEPTION 'Cannot backfill existing StudyGroup rows: no ADMIN (Professor) user exists.';
        END IF;

        primary_course_id := gen_random_uuid();
        LOOP
            raw_bytes := decode(md5(gen_random_uuid()::text || clock_timestamp()::text), 'hex');
            join_code := '';
            FOR i IN 0..7 LOOP
                join_code := join_code || substr(alphabet, (get_byte(raw_bytes, i) % 32) + 1, 1);
            END LOOP;
            EXIT WHEN NOT EXISTS (SELECT 1 FROM "Course" WHERE "joinCode" = join_code);
        END LOOP;

        INSERT INTO "Course" ("id", "code", "title", "description", "joinCode", "professorId", "createdAt", "updatedAt")
        VALUES (
            primary_course_id,
            'LEGACY-R1',
            'General Course (Round 1)',
            'Automatically migrated coursework from AssignFlow Round 1.',
            join_code,
            prof_rec."id",
            CURRENT_TIMESTAMP,
            CURRENT_TIMESTAMP
        );

        INSERT INTO "Enrollment" ("courseId", "studentId", "enrolledAt")
        SELECT primary_course_id, u."id", CURRENT_TIMESTAMP
        FROM "User" u
        WHERE u."role" = 'STUDENT'
        ON CONFLICT ("courseId", "studentId") DO NOTHING;
    END IF;

    -- Attach existing groups and memberships to the primary legacy course.
    IF has_groups THEN
        UPDATE "StudyGroup"
        SET "courseId" = primary_course_id
        WHERE "courseId" IS NULL;

        -- Guarantee composite FK targets exist for every existing creator and member.
        INSERT INTO "Enrollment" ("courseId", "studentId", "enrolledAt")
        SELECT sg."courseId", sg."creatorId", CURRENT_TIMESTAMP
        FROM "StudyGroup" sg
        ON CONFLICT ("courseId", "studentId") DO NOTHING;

        UPDATE "Membership" m
        SET "courseId" = sg."courseId"
        FROM "StudyGroup" sg
        WHERE m."groupId" = sg."id"
          AND m."courseId" IS NULL;

        INSERT INTO "Enrollment" ("courseId", "studentId", "enrolledAt")
        SELECT m."courseId", m."studentId", CURRENT_TIMESTAMP
        FROM "Membership" m
        ON CONFLICT ("courseId", "studentId") DO NOTHING;
    END IF;
END $$;

-- 6. Contract: enforce NOT NULL and replace global constraints with per-course composite constraints.
ALTER TABLE "StudyGroup" ALTER COLUMN "courseId" SET NOT NULL;
ALTER TABLE "Membership" ALTER COLUMN "courseId" SET NOT NULL;
ALTER TABLE "Assignment" ALTER COLUMN "courseId" SET NOT NULL;

-- Prisma created StudyGroup_creatorId_key as a UNIQUE INDEX (not a CONSTRAINT).
DROP INDEX "StudyGroup_creatorId_key";

CREATE UNIQUE INDEX "StudyGroup_courseId_creatorId_key" ON "StudyGroup"("courseId", "creatorId");
CREATE UNIQUE INDEX "StudyGroup_id_courseId_key" ON "StudyGroup"("id", "courseId");

ALTER TABLE "StudyGroup" ADD CONSTRAINT "StudyGroup_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StudyGroup" ADD CONSTRAINT "StudyGroup_courseId_creatorId_fkey"
    FOREIGN KEY ("courseId", "creatorId") REFERENCES "Enrollment"("courseId", "studentId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Membership" DROP CONSTRAINT "Membership_pkey";
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_groupId_fkey";

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_pkey" PRIMARY KEY ("courseId", "studentId");

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_courseId_studentId_fkey"
    FOREIGN KEY ("courseId", "studentId") REFERENCES "Enrollment"("courseId", "studentId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Membership" ADD CONSTRAINT "Membership_groupId_courseId_fkey"
    FOREIGN KEY ("groupId", "courseId") REFERENCES "StudyGroup"("id", "courseId") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "Assignment_courseId_dueAt_idx" ON "Assignment"("courseId", "dueAt");

ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;