# AssignFlow

AssignFlow is a full-stack academic coursework, group coordination, and submission-tracking application built for the Joineazy Full Stack Developer Internship (Round 2).

Professors create courses, enroll students (by email or join code), publish individual or group assignments linked to external OneDrive folders, and monitor live submission progress with status filters. Students enroll in courses, form course-scoped teams, invite classmates, and record individual confirmations or leader-verified group acknowledgments.

## Links

- **Live application:** https://assign-flow-nine.vercel.app/login
- **GitHub repository:** https://github.com/Darshan000234/AssignFlow
- **Round 2 demo video:** [Watch the Round 2 demo](https://drive.google.com/file/d/1i2hzWWf9Yq6AjeqxAckpThWKIf_PUWKU/view?usp=sharing)

> **Evaluator access:** Register a new student account or use the demo credentials provided in the submission PDF. The first request may take longer while the hosted backend and database wake up.

---

## Engineering Highlights

- 83 automated tests (6 backend unit, 55 database integration, 22 frontend) and 9 live end-to-end scenarios reported passing.
- Course-scoped authorization and database-enforced group membership constraints.
- Transactional row locking for submission and deletion races, with idempotent acknowledgments.
- Separate individual and group submission workflows, including late-joiner detection.

---

## Problem Statement

Course teams frequently upload deliverables to shared external folders (such as OneDrive or SharePoint) without a reliable record of who has actually submitted, which groups are complete, or who joined a team after an acknowledgment was recorded. AssignFlow separates **external file upload** from **authoritative submission acknowledgment** so students and professors share a single, course-scoped source of truth.

---

## Screenshots

| View | Screenshot |
|---|---|
| Login & registration | ![Auth screen](docs/screenshots/01-login-register.png) |
| Student dashboard | ![Student dashboard](docs/screenshots/02-student-dashboard.png) |
| Student course workspace | ![Student course workspace](docs/screenshots/03-student-course.png) |
| Individual assignment confirmation | ![Individual assignment](docs/screenshots/04-individual-assignment.png) |
| Group leader two-step acknowledgment | ![Group leader ack](docs/screenshots/05-group-leader-ack.png) |
| Late-joiner acknowledgment warning | ![Late joiner view](docs/screenshots/06-late-joiner-view.png) |
| Professor dashboard & analytics | ![Professor dashboard](docs/screenshots/07-professor-dashboard.png) |
| Professor course & assignment modal | ![Professor assignment modal](docs/screenshots/08-professor-assignment-management.png) |
| Professor report & status filters | ![Professor report](docs/screenshots/09-professor-report-filters.png) |
| Mobile responsive layout (`375px`) | ![Mobile layout](docs/screenshots/10-mobile-student-group.png) |

---

## Round 1 to Round 2 Improvements

| Area | Round 1 | Round 2 |
|---|---|---|
| **Domain model** | Global groups and global assignments (no courses) | Normalized `Course`, `Enrollment`, course-scoped `StudyGroup`/`Membership`, `SubmissionType` (`INDIVIDUAL` / `GROUP`), and `GroupAcknowledgment` |
| **Accountability** | Individual confirmations only | Explicit `GROUP` assignments where only the Group Leader can acknowledge, reflected across all group members with zero fabricated individual rows |
| **Late joiners** | Not tracked | Detected dynamically when `Membership.joinedAt > GroupAcknowledgment.confirmedAt` and flagged in both student and professor views |
| **Onboarding** | Registration redirected to login; no course join | Auto-login on student registration, empty-state guidance, professor email enrollment, and rotatable 8-character CSPRNG course join codes |
| **Professor CRUD** | Create and edit assignments only | Course creation and editing + assignment create, edit (preserving unchanged overdue deadlines), and guarded delete (`409 ASSIGNMENT_HAS_ACTIVITY`) |
| **Reporting** | Unfiltered report view | Live status filtering (`ALL`, `PENDING`, `CONFIRMED`, `ACKNOWLEDGED`, `LATE`, `OVERDUE`) while keeping KPIs and group completion unfiltered |
| **Auth hardening** | Session cookies and origin checks | Adds lightweight in-memory rate limiting on auth routes and explicit `roleLabel`/`redirectTo` session responses |
| **UI/UX** | Basic prototype CSS and legacy views | Complete Light Academic SaaS redesign in Tailwind CSS v4 (Inter font, KPI grids, progress bars, semantic icon badges, skeletons, toasts, responsive layouts, accessible modals) |
| **Testing** | 47 automated tests | 83 automated tests (6 unit, 55 DB integration, 22 frontend) covering constraints, races, RBAC, and UI flows |

---

## Features

### Students
- Self-registration (auto-login, student role only, 12-character / 72-byte UTF-8 password validation) and login/logout.
- Responsive **My courses** dashboard with real KPIs (`Enrolled courses`, `Pending work`, `Completed`, `Overdue`) and join-by-code onboarding.
- Course-scoped **Group management**: create one group per course, invite enrolled classmates by email or copyable Student ID, and accept or decline invitations.
- Dedicated assignment detail view displaying instructions, deadline, relative urgency, `submissionType`, `audience`, external OneDrive link, and progress bar.
- Two-step confirmation modal with loading lock, error recovery (`Check saved status` without duplicate sends), and subtle completion feedback respecting `prefers-reduced-motion`.
- Read-only status with clear leader notice for non-leader group members, plus explicit amber warnings for late joiners.

### Professors
- Responsive **Courses taught** dashboard with real slot analytics (`StackedProgressBar`: on time, late, pending, overdue) and student counts.
- Course creation, editing, student roster enrollment by email, group inspection, and confirmable join-code rotation.
- Assignment creation, editing (only modified fields sent via `PATCH`), and guarded deletion (blocked when confirmations or acknowledgments exist).
- Creating a `GROUP` assignment automatically enforces `audience: GROUPS` and scopes selectable groups to that course.
- Assignment monitoring report separating **individual student coverage** from **group submission slots**, displaying acknowledgment actor/timestamp, late-joiner flags, and status filter chips that preserve unfiltered summary KPIs.

---

## Individual vs Group Assignment Workflows

- **`INDIVIDUAL` assignments** (`audience: ALL` or `GROUPS`): every eligible student submits their own `Confirmation` record. Progress counts 1 slot per eligible student.
- **`GROUP` assignments** (`audience: GROUPS` enforced in both UI and backend): only the group creator (`Group Leader`) may acknowledge submission. One `GroupAcknowledgment` row keyed by `(assignmentId, groupId)` is the authoritative source of truth — **no individual `Confirmation` rows are fabricated for teammates**.
- **Reflection & isolation:** Leader acknowledgment is reflected in subsequent status reads for members of that group only, leaving unrelated groups, assignments, and courses untouched.
- **Late joiners:** Students who join a group after `GroupAcknowledgment.confirmedAt` see the completed group status alongside an explicit `Joined after acknowledgment` notice stating it does not record a personal submission from them.
- **Late vs Overdue:** Records submitted after `dueAt` are marked `LATE` (amber), count toward completion, and remain flagged for professors. Unsubmitted past-due tasks are marked `OVERDUE` (red).

---

## UI/UX Design Rationale

AssignFlow follows a clean **Light Academic SaaS** design language inspired by Linear and Notion, chosen to keep dense coursework data calm, scannable, and distraction-free:

- **Color tokens** (`frontend/src/index.css`): Indigo `#4F46E5` primary actions, `#F8FAFC` canvas, `#FFFFFF` cards, `#0F172A` primary text, `#64748B` secondary text, `#E2E8F0` hairline borders, `#10B981` success, `#F59E0B` warning/late, `#DC2626` overdue/danger.
- **Accessible status signaling:** Every badge pairs an icon and text label with color — status is never communicated by color alone. `LATE` uses amber to stay visually distinct from red `OVERDUE`.
- **Typography & motion:** Inter font with `tabular-nums` for deadlines, percentages, and counts; subtle fade/pop/toast animations wrapped with `prefers-reduced-motion: reduce`.
- **Responsive layout:** Mobile-first grids tested at `375px`, `768px`, and `1440px` with collapsible mobile navigation, tabbed course sections on narrow screens, and `min-w-0` grid constraints to prevent horizontal overflow.
- **No fabricated stats:** Every KPI, progress bar, and report count is computed from live PostgreSQL records.

---

## Technology Stack

| Layer | Technology (from `package.json`) |
|---|---|
| Frontend | React `^19.3.1`, React Router `^7.18.8`, Tailwind CSS `^4.3.5` (`@tailwindcss/vite`), Axios `^1.22.0`, Lucide React `^1.94.0`, Vite `^8.4.5` |
| Backend | Node.js `>=24 <25`, Express `^5.3.0`, Zod `^4.6.7`, bcrypt `^6.0.0`, jsonwebtoken `^9.0.3`, cookie-parser `^1.4.7`, helmet `^8.3.1`, dotenv `^17.4.2` |
| Database & ORM | PostgreSQL `17-bookworm` (Docker local) / Neon PostgreSQL (prod), Prisma `^7.10.1` (`@prisma/adapter-pg`, `pg` `^8.23.1`) |
| Testing | Vitest `^4.1.12`, Supertest `^7.3.2`, React Testing Library `^16.3.3`, `@testing-library/user-event` `^14.6.15`, jsdom `^28.1.0` |
| Deployment | Vercel (frontend + `/api` rewrite), Render (Docker backend), Neon (PostgreSQL) |

---

## Architecture

```mermaid
flowchart TD
    UI[React SPA - Vite / Vercel] --> Proxy["/api Proxy (Vite dev / Vercel prod)"]
    Proxy --> Express[Express 5 API - Render Docker]
    Express --> MW["Helmet, Cookie Parser, Origin Check, Rate Limit"]
    MW --> Auth["JWT Cookie Auth & Role Checks"]
    Auth --> Services["Course, Group, Assignment & Submission Services"]
    Services --> Prisma["Prisma 7 ORM (@prisma/adapter-pg)"]
    Prisma --> PG[(PostgreSQL - Docker / Neon)]
    UI -. external upload .-> OD[OneDrive / SharePoint]
```

### Frontend Component Structure

```text
App.jsx
├── AuthProvider (session boot, role normalization, 401 expiry handling)
├── ToastProvider (accessible live notifications)
└── Layout (sticky header, mobile menu, copyable Student ID modal)
    ├── /login, /register → AuthPage
    ├── /student → StudentDashboard (KPIs, invitations, StudentCourseCard grid, JoinCourseModal)
    ├── /student/courses/:courseId → StudentCourse (filtered tasks, GroupPanel)
    ├── /student/assignments/:id → StudentAssignment (details, OneDrive link, ConfirmModal)
    ├── /admin → AdminDashboard (KPIs, ProfessorCourseCard grid, CourseModal)
    ├── /admin/courses/:courseId → AdminCourse (join code, Assignments/Students/Groups tabs, AssignmentModal, ConfirmModal)
    └── /admin/assignments/:id → AdminReport (unfiltered KPIs, coverage vs group slots, status filters)
```

---

## Repository Structure

```text
AssignFlow/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   │   ├── ...                                    # Round 1 migrations
│   │   │   └── 20261224193000_round2_courses_groups_ack/
│   │   ├── schema.prisma
│   │   └── seed.js                                    # Local-only Round 2 demo seed
│   ├── scripts/
│   │   └── test-db.js                                 # Isolated assignflow_test runner
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js
│   │   │   └── prisma.js
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   ├── errorHandler.js
│   │   │   └── rateLimit.js
│   │   ├── modules/
│   │   │   ├── auth/          (auth.routes.js, auth.service.js)
│   │   │   ├── courses/       (course.routes.js, course.service.js, course.validation.js)
│   │   │   ├── groups/        (group.routes.js, group.service.js)
│   │   │   └── assignments/   (assignment.routes.js, assignment.service.js, assignment.validation.js, submission.service.js)
│   │   ├── utils/AppError.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   ├── database/          (schema, auth, courses, assignments, groups, submissions .db.js)
│   │   ├── health.test.js
│   │   └── rateLimit.test.js
│   ├── .env.example
│   ├── Dockerfile
│   ├── package.json
│   ├── prisma.config.js
│   ├── test.env.example
│   └── vitest.database.config.js
├── frontend/
│   ├── src/
│   │   ├── api/client.js
│   │   ├── components/        (AssignmentModal, ConfirmModal, CourseCard, CourseModal, Layout, ui)
│   │   ├── context/AuthContext.jsx
│   │   ├── hooks/             (useAction.js, useAsyncData.js)
│   │   ├── pages/             (AdminCourse, AdminDashboard, AdminReport, AuthPage, StudentAssignment, StudentCourse, StudentDashboard)
│   │   ├── tests/             (Admin, AdminAssignments, App, Auth, Student, StudentAssignment .test.jsx, setup.js)
│   │   ├── utils/format.js
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── Dockerfile
│   ├── index.html
│   ├── package.json
│   ├── vercel.json
│   └── vite.config.js
├── docs/
│   └── screenshots/
├── compose.yaml
└── README.md
```

---

## Database Schema & Relationships

```mermaid
erDiagram
    USER ||--o{ COURSE : teaches
    USER ||--o{ ENROLLMENT : enrolls
    COURSE ||--o{ ENROLLMENT : has
    ENROLLMENT ||--o| STUDY_GROUP : leads
    COURSE ||--o{ STUDY_GROUP : scopes
    ENROLLMENT ||--o| MEMBERSHIP : holds
    STUDY_GROUP ||--|{ MEMBERSHIP : contains
    STUDY_GROUP ||--o{ INVITATION : sends
    USER ||--o{ INVITATION : receives
    COURSE ||--o{ ASSIGNMENT : owns
    USER ||--o{ ASSIGNMENT : publishes
    ASSIGNMENT ||--o{ ASSIGNMENT_GROUP : targets
    STUDY_GROUP ||--o{ ASSIGNMENT_GROUP : receives
    ASSIGNMENT ||--o{ CONFIRMATION : records
    USER ||--o{ CONFIRMATION : submits
    ASSIGNMENT ||--o{ GROUP_ACKNOWLEDGMENT : tracks
    STUDY_GROUP ||--o{ GROUP_ACKNOWLEDGMENT : submits
    USER ||--o{ GROUP_ACKNOWLEDGMENT : acknowledges

    USER {
        uuid id PK
        string name
        string email UK
        string passwordHash
        enum role "STUDENT | ADMIN"
    }
    COURSE {
        uuid id PK
        string code UK
        string title
        string description
        string joinCode UK
        uuid professorId FK
    }
    ENROLLMENT {
        uuid courseId PK
        uuid studentId PK
        datetime enrolledAt
    }
    STUDY_GROUP {
        uuid id PK
        uuid courseId FK
        string name
        uuid creatorId FK
    }
    MEMBERSHIP {
        uuid courseId PK
        uuid studentId PK
        uuid groupId FK
        datetime joinedAt
    }
    INVITATION {
        uuid id PK
        uuid groupId FK
        uuid studentId FK
        enum status "PENDING | ACCEPTED | DECLINED | CANCELLED"
    }
    ASSIGNMENT {
        uuid id PK
        uuid courseId FK
        uuid professorId FK
        string title
        string description
        datetime dueAt
        string oneDriveUrl
        enum audience "ALL | GROUPS"
        enum submissionType "INDIVIDUAL | GROUP"
    }
    ASSIGNMENT_GROUP {
        uuid assignmentId PK
        uuid groupId PK
    }
    CONFIRMATION {
        uuid assignmentId PK
        uuid studentId PK
        datetime confirmedAt
    }
    GROUP_ACKNOWLEDGMENT {
        uuid assignmentId PK
        uuid groupId PK
        uuid acknowledgedById FK
        datetime confirmedAt
    }
```

### Key Constraints
- **Per-course group limit:** `Membership` uses composite PK `(courseId, studentId)` and composite FKs to `Enrollment(courseId, studentId)` and `StudyGroup(id, courseId)` — allowing a student to join different groups in different courses while preventing cross-course or multi-group membership at the database level.
- **Enrolled leader:** `StudyGroup` enforces `@@unique([courseId, creatorId])` and a composite FK to `Enrollment`.
- **Single acknowledgment source:** `GroupAcknowledgment` uses composite PK `(assignmentId, groupId)`, and `Confirmation` uses `(assignmentId, studentId)`.
- **Safe Round 1 migration:** `20261224193000_round2_courses_groups_ack` preserves legacy data by backfilling per-professor `LEGACY-R1*` courses, enrolling existing students, and attaching existing groups without destructive drops.

---

## Important Engineering Decisions

1. **Internal `Role.ADMIN` mapped to UI `"Professor"`:** Existing `Role.ADMIN` enum values, `/api/admin/*` routes, and `/admin` paths were intentionally preserved to avoid a risky enum/route migration during Round 2. Auth endpoints return `roleLabel: "Professor"` and `redirectTo: "/admin"`, and every professor endpoint enforces `professorId === req.user.id` ownership checks (foreign access returns `404`).
2. **Authentication & Origin Security:** Passwords use bcrypt (cost 12) with a precomputed dummy hash comparison for unknown emails. JWTs (`HS256`, `issuer`, `audience`, 30-minute expiry) sit in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies scoped to `/api`. The backend reloads the user's current role from PostgreSQL on every request and checks exact `Origin` matching on state-changing requests.
3. **Concurrency & Guarded Deletion:** Group creation and invitation acceptance lock the student row (`FOR UPDATE`). Assignment deletion (`deleteAssignment`) and submission/acknowledgment (`confirmSubmission`) share a single assignment-level row lock (`lockAssignment` `FOR UPDATE`), eliminating delete-vs-submit/ack races so submitted student work cannot be silently removed (`409 ASSIGNMENT_HAS_ACTIVITY`).
4. **Idempotency & Analytics Consistency:** Both individual confirmations and group acknowledgments use `createMany({ skipDuplicates: true })` to preserve the original timestamp and actor under concurrent clicks or retries. Course analytics and report views run inside `RepeatableRead` transactions and compute counts from a single timestamp (`now`).
5. **Cold-Start Resilience:** `backend/src/config/prisma.js` uses `connectionTimeoutMillis: 10000` (with `statement_timeout: 3000`) to tolerate serverless database wake-ups while keeping query execution bounded. The frontend Axios client uses a 90s timeout in production with a cold-start boot screen.
6. **Lightweight Rate Limiting:** Zero-dependency fixed-window in-memory limiting protects `/api/auth/register` (15/hr) and `/api/auth/login` (20/15m), bypassed when `NODE_ENV=test`, with `trust proxy: 1` enabled in production.

---

## Local Setup

### Prerequisites
- Node.js 24.x and npm
- Docker Desktop (with Docker Compose)
- Git

### 1. Clone and Configure Environment

```powershell
git clone https://github.com/Darshan000234/AssignFlow.git
cd AssignFlow
Copy-Item backend\.env.example backend\.env
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Update `backend\.env` with placeholders replaced locally (never commit `.env`):

```env
DATABASE_URL=postgresql://assignflow:assignflow_local@127.0.0.1:5433/assignflow_dev
PORT=5000
NODE_ENV=development
JWT_SECRET=<generated-64-byte-hex-secret>
DEMO_PASSWORD=<local-demo-password-12-to-72-ascii-chars>
```

### 2. Start PostgreSQL & Run Services

**Option A — Full stack with Docker Compose:**
```powershell
docker compose up -d --build --wait
docker compose exec backend npm run db:seed
```

**Option B — Local Node processes + Docker PostgreSQL:**
```powershell
docker compose up -d --wait db

# Terminal 1 — Backend
cd backend
npm ci
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev

# Terminal 2 — Frontend
cd frontend
npm ci
npm run dev
```

- Frontend: http://localhost:5173
- Backend health: http://localhost:5000/api/health

`backend/prisma/seed.js` strictly refuses to run unless `NODE_ENV=development` and `DATABASE_URL` points to a local `assignflow_dev` database. It creates 2 professors, 5 students, 3 courses (`CS301`, `CS302`, `CS303`), 9 enrollments, 3 per-course groups, 5 invitations, 7 `[DEMO]` assignments (using clearly labeled placeholder URLs), 4 confirmations, and 2 group acknowledgments (including a late-joiner scenario).

### Local Seeded Accounts (use your configured `DEMO_PASSWORD`)

| Role | Email | Key Demo State |
|---|---|---|
| Professor | `professor@assignflow.example` | Owns `CS301` & `CS302` |
| Professor | `nair@assignflow.example` | Owns `CS303` (cross-professor isolation) |
| Student | `asha@assignflow.example` | Leader in `CS301` (`Schema Builders`), member in `CS302` (`Frontend Crew`), ungrouped in `CS303` |
| Student | `ravi@assignflow.example` | Member in `CS301`, leader in `CS302` |
| Student | `meera@assignflow.example` | Leader in `CS301` (`Query Ninjas`), pending invite in `CS302` |
| Student | `kabir@assignflow.example` | Enrolled in `CS301` only, ungrouped with pending invite to `Query Ninjas` |
| Student | `neha@assignflow.example` | Enrolled in `CS301`, joined `Schema Builders` after Asha's acknowledgment (late joiner) |

---

## API Overview

All routes are prefixed with `/api`. Mutating requests require a trusted `Origin` header.

| Group | Method | Endpoint | Access | Purpose |
|---|---|---|---|---|
| **Auth** | `POST` | `/auth/register` | Public (rate-limited) | Register student & set session cookie |
| | `POST` | `/auth/login` | Public (rate-limited) | Authenticate & return `roleLabel`/`redirectTo` |
| | `GET` | `/auth/me` | Authenticated | Current user session & live role |
| | `POST` | `/auth/logout` | Authenticated | Clear session cookie |
| **Courses** | `GET` / `POST` | `/admin/courses` | Professor | List own courses with analytics / create course |
| | `GET` / `PATCH` | `/admin/courses/:courseId` | Professor (owner) | Course details, students, groups, assignments / edit |
| | `POST` | `/admin/courses/:courseId/enrollments` | Professor (owner) | Enroll existing student by email |
| | `POST` | `/admin/courses/:courseId/join-code` | Professor (owner) | Rotate course join code |
| | `GET` | `/courses` | Student | List enrolled courses with progress |
| | `POST` | `/courses/join` | Student | Self-enroll using join code |
| | `GET` | `/courses/:courseId` | Student (enrolled) | Course assignments & current group |
| **Groups** | `POST` | `/courses/:courseId/groups` | Student (enrolled) | Create per-course group (creator = leader) |
| | `GET` | `/courses/:courseId/groups/me` | Student (enrolled) | Retrieve current group in course |
| | `GET` | `/courses/:courseId/groups/me/progress` | Student (enrolled) | Course-scoped group completion summary |
| | `POST` | `/groups/:id/invitations` | Group leader | Invite enrolled classmate by email or Student ID |
| | `GET` | `/invitations` | Student | List pending invitations across courses |
| | `PATCH` | `/invitations/:id` | Recipient student | `ACCEPT` or `DECLINE` invitation |
| **Assignments** | `GET` | `/admin/groups` | Professor | List groups across owned courses |
| | `GET` | `/admin/courses/:courseId/groups` | Professor (owner) | List groups in a specific course |
| | `POST` | `/admin/assignments` | Professor (owner) | Create assignment (`GROUP` requires `GROUPS`) |
| | `PATCH` | `/admin/assignments/:id` | Professor (owner) | Edit title, description, deadline, or OneDrive URL |
| | `DELETE` | `/admin/assignments/:id` | Professor (owner) | Delete only when zero activity (`409` otherwise) |
| | `GET` | `/admin/assignments/:id/report?status=` | Professor (owner) | Filtered report with unfiltered summary KPIs |
| | `GET` | `/assignments` | Auth (`?courseId=`) | List accessible assignments |
| | `GET` | `/assignments/:id` | Auth | Assignment details & submission/group state |
| | `PUT` | `/assignments/:id/confirmation` | Student | Confirm individual or leader-acknowledge group |
| **System** | `GET` | `/health` | Public | API and PostgreSQL connectivity check |

---

## Testing

### Backend (from the repository root)
```powershell
cd backend
npm ci
npm run db:generate
npm test
npm run test:db
```
Database integration tests automatically create and target an isolated local database named `assignflow_test` (never `assignflow_dev` or production).

### Frontend (from the repository root)
```powershell
cd frontend
npm ci
npm test
npm run build
```

### Verified Coverage (83 Automated Tests + 9 Live E2E Scenarios)

| Suite | Tests | Scope |
|---|---:|---|
| Backend unit (`health.test.js`, `rateLimit.test.js`) | 6 | Health check safety, 404/JSON errors, rate-limit window/429 |
| Backend DB integration (`tests/database/*.db.js`) | 55 | Schema constraints, auth/auto-login, courses/analytics, CRUD/ownership, per-course groups/races, leader-only ack, late joiners, delete-vs-ack races, status filtering |
| Frontend Vitest (`src/tests/*.test.jsx`) | 22 | Auth validation & redirect, student dashboard/join, professor dashboard/course CRUD, `ConfirmModal`, leader/non-leader assignment states, overdue edit, report filter invariance |
| **Total automated tests** | **83** | **All passing, 0 skipped** |

An isolated live E2E walkthrough (`E2E401`) also verified registration/auto-login/RBAC, course edit & join-code rotation, email enrollment & cross-professor `404` isolation, invite decline/re-invite/accept, CRUD & guarded delete, individual confirm, leader-only group ack reflection, late-joiner warning, and refresh persistence (`9/9` passed).

---

## Deployment Architecture

- **Frontend (Vercel):** Serves the Vite production build (`dist/`) and rewrites `/api/:path*` to the Render backend (`frontend/vercel.json`) so browser requests stay same-origin for cookie handling.
- **Backend (Render Docker):** Builds `backend/Dockerfile` (`node:24-bookworm`), generates the Prisma client, verifies/applies pending migrations (`npm run db:deploy`), and starts Express (`src/server.js`).
- **Database (Neon PostgreSQL):** Pooled connection (`DATABASE_URL`) serves runtime traffic; direct connection (`DATABASE_URL_UNPOOLED`) is selected by `prisma.config.js` when `NODE_ENV=production` for migrations.

| Variable | Service | Purpose |
|---|---|---|
| `NODE_ENV` | Render | Set to `production` |
| `DATABASE_URL` | Render | Neon pooled PostgreSQL connection string |
| `DATABASE_URL_UNPOOLED` | Render | Neon direct connection string (used by `npm run db:deploy`) |
| `JWT_SECRET` | Render | Random 32+ character secret for signing session tokens |
| `APP_ORIGIN` | Render | Exact HTTPS Vercel origin (e.g., `https://assign-flow-nine.vercel.app`) |
| `PORT` | Render | Provided by platform (defaults to `5000`) |

---

## Known Limitations & Deferred Work

- **External file upload:** Deliverables are uploaded directly to OneDrive/SharePoint; AssignFlow records student confirmations and leader acknowledgments without verifying uploaded files via Microsoft Graph APIs.
- **Demo resource links:** Seeded `[DEMO]` records use clearly labeled OneDrive placeholder URLs (`https://onedrive.live.com/?cid=demo-placeholder`).
- **In-memory rate limiting:** Designed for a single backend instance; counters reset on restarts/cold starts and are not shared across multiple replicas. A shared store such as Redis would be needed for distributed rate limiting.
- **Group lifecycle features deferred:** Member removal, leaving a group, ownership transfer, and outgoing invitation cancellation were intentionally deferred to keep scope focused.
- **Query optimization note:** `listStudentCourses` currently fetches assignments per enrolled course inside a loop (fast for typical student course loads; batching via `courseId IN (...)` would be the next step at larger scale).
- **Free-tier cold starts:** Render and Neon free tiers may pause after inactivity and take several seconds to wake on the first request.

## Author

Darshan Desale