# AssignFlow • Phase 1 database setup

## 1. Install the change

For an existing Phase 0 project, extract the download outside your project. In PowerShell, run the included apply-phase1.mjs with the path to your existing project root. It merges the package scripts, checks the initial schema and configuration, and adds the migration, seed and database tests. It leaves the frontend, .env, existing lockfiles and Git history alone. Stop and review if the updater reports conflicting changes.

For a fresh project, use the complete AssignFlow folder in the ZIP. Run the README installation steps and use the included .env.example as the basis for backend/.env. The existing Phase 0 dependencies are sufficient.

## 2. Apply the first migration

Start Docker Desktop. Stop any local Node watch processes before regenerating the client. The following commands assume Windows, Node 24 and the original Compose database. If you already use local PostgreSQL, skip the Docker commands and make sure your database exists.

```powershell
Set-Location D:\AssignFlow
docker compose up -d --wait db
Set-Location backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm.cmd run db:validate
npm.cmd run db:generate
npm.cmd run db:deploy
```

Run one command at a time and stop on an error. If node_modules is missing, install dependencies first using npm.cmd ci with the included lockfile. Check that DATABASE_URL points to your intended development database before applying the migration. A shell-level variable overrides .env. The local starter uses assignflow_dev on 127.0.0.1 port 5433. Containers use db on port 5432.

The migration already exists. Do not generate a second initial migration, use db push or reset an existing database. For future schema edits, generate a new named development migration and explicitly regenerate the client.

## 3. Seed disposable development data

Set DEMO_PASSWORD in your local backend/.env using a unique disposable password of 12–72 ASCII characters. Keep .env out of Git. Alternatively use the following PowerShell block once to append a random local password if the key is absent. Read the result from .env when you need it. The demo seed is restricted to the local assignflow_dev database in development mode. It uses the same local demo password with separately salted bcrypt hashes.

```powershell
if (-not (Select-String -Path .env -Pattern '^\s*DEMO_PASSWORD\s*=' -Quiet)) {
    $secret = node -p "require('node:crypto').randomBytes(18).toString('hex')"
    if ($LASTEXITCODE -ne 0) { throw "Could not generate a demo password." }
    Add-Content -Path .env -Value "`nDEMO_PASSWORD=$secret" -Encoding utf8
}
npm.cmd run db:seed
npm.cmd run test:db
npm.cmd test
npm.cmd run db:studio
```

Inspect the tables in Prisma Studio. If a local .env is stored in another encoding, add DEMO_PASSWORD in your editor instead. A second seed run retains existing records, dates and password hashes. It does not repair a manually edited roster. An incomplete set of demo accounts triggers a warning and stops the seed. The OneDrive URLs open the OneDrive home page. Use real submission links before recording a demo. There is no login endpoint yet.

| Account | Role and roster |
| --- | --- |
| professor@assignflow.example | ADMIN, owns both assignments |
| asha@assignflow.example | STUDENT, Alpha creator |
| ravi@assignflow.example | STUDENT, Alpha member |
| meera@assignflow.example | STUDENT, Beta creator |
| kabir@assignflow.example | STUDENT, ungrouped with a pending invitation from Beta |

**Expected result on a clean development database** — 5 users, 2 groups, 3 memberships, 2 invitations, 2 assignments, 1 assignment target and 3 confirmations. PostgreSQL also contains Prisma's migration bookkeeping table.

| Assignment | Eligible students | Confirmed students | Fully confirmed groups |
| --- | --- | --- | --- |
| Database design, ALL | 4 | 2 | 1 of 2 |
| API design, Alpha only | 2 | 1 | 0 of 1 |

## 4. Understand the design

```mermaid
erDiagram
    User ||--o| StudyGroup : creates
    User ||--o| Membership : holds
    StudyGroup ||--o{ Membership : includes
    User ||--o{ Invitation : receives
    StudyGroup ||--o{ Invitation : issues
    User ||--o{ Assignment : publishes
    Assignment ||--o{ AssignmentGroup : targets
    StudyGroup ||--o{ AssignmentGroup : receives
    User ||--o{ Confirmation : makes
    Assignment ||--o{ Confirmation : records
```

| Model | What the database enforces |
| --- | --- |
| User | UUID key, unique email, default STUDENT. The SQL migration rejects blank, mixed-case and outer-space email addresses. Normalize in the application before storing. |
| StudyGroup | Each creator owns at most one group. This design assumes a single classroom. |
| Membership | studentId is the primary key. Two groups cannot both register the same student. Index groupId for roster queries. |
| Invitation | A group and student have one invitation record. Reuse the row for a new invitation. Index studentId and status for the inbox. |
| Assignment | Required audience, professor reference, title, description, due time and link. Index common professor and audience queries by due date. |
| AssignmentGroup | A composite primary key prevents targeting the same group twice. The reverse index supports group-specific lookups. |
| Confirmation | A composite key prevents two confirmations for one student and assignment. The server stores the confirmation time. Group totals are derived from the eligible roster. |

**Rules for later services.** Resolve student and professor identity from authentication. Check roles and ownership, ensure creators are also members in the same transaction, close competing invitations, validate OneDrive hosts and restrict confirmations to eligible students. ALL requires zero targets. GROUPS requires at least one. Foreign keys alone do not enforce those cross-table rules. Calculate late status from the saved timestamp and the current due date. Use a conflict-safe insert on retries to preserve the timestamp.

## 5. Keep test data separate

The test runner uses test.env.example by default. With custom local credentials or ports, copy that file to .env.test and update only the connection details. Keep the name assignflow_test. Use a local PostgreSQL account that can connect to postgres and create a database, or create assignflow_test manually first with the correct owner.

```powershell
Copy-Item test.env.example .env.test
```

Only run that copy command if .env.test does not exist. The runner checks the URL, creates assignflow_test if missing, applies committed migrations and runs Vitest in its own child process. Tests verify current_database() before writing. UUID fixtures are removed by ID after the run. No database reset or unfiltered cleanup is needed. Run npm.cmd test for the four mocked setup tests and npm.cmd run test:db for the ten PostgreSQL checks.

## 6. Review and commit

From the project root, inspect the diff. Include the SQL migration, schema, metadata, tests and seed. Keep passwords and generated client files out of the commit. If the old README still describes Phase 0, update it to link to this file.

```powershell
git status --short
git add backend/package.json backend/prisma.config.js backend/prisma/schema.prisma backend/prisma/migrations backend/prisma/seed.js
git add backend/scripts/test-db.js backend/test.env.example backend/vitest.database.config.js backend/tests/database/schema.db.js backend/PHASE1.md
git diff --cached --stat
git commit -m "feat: add assignment schema, initial migration, demo seed and isolated database tests"
```

Phase 2 adds authentication, session management and role checks.
