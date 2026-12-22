# AssignFlow

AssignFlow is a role-based student, group and assignment management
application built for the Joineazy Full Stack Intern technical assessment.

Students can create groups, invite classmates, access assignment
submission links and confirm submissions. Professors can publish
assignments and monitor student and group completion.

## Live demonstration

- Application: (https://assign-flow-nine.vercel.app/login)
- Demo video: (https://drive.google.com/file/d/1byjPHtnWGDxbBaBTozbL4IA0NLvwVbB3/view?usp=drive_link)
- Repository: https://github.com/Darshan000234/AssignFlow

## Features

### Students

- Registration and login
- Group creation and membership
- Invitations through student email or ID
- Invitation acceptance and rejection
- Assignment visibility based on audience
- External OneDrive submission links
- Two-step submission confirmation
- Individual submission tracking
- Group completion progress

### Professors

- Assignment creation and editing
- Assignment distribution to all students or selected groups
- Student-level confirmation reports
- Group-level completion reports
- Pending, overdue and late submission analytics

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Routing | React Router |
| HTTP client | Axios |
| Backend | Node.js, Express |
| Database | PostgreSQL |
| ORM | Prisma |
| Authentication | JWT with HTTP-only cookies |
| Validation | Zod |
| Testing | Vitest, Supertest, React Testing Library |
| Containers | Docker and Docker Compose |
| Deployment | Vercel, Render and Neon |

## Architecture

```mermaid
flowchart TD
    A[React Client] --> B[API Proxy]
    B --> C[Express Routes]
    C --> D[Authentication and Authorization]
    D --> E[Application Services]
    E --> F[Prisma ORM]
    F --> G[(PostgreSQL)]
    A --> H[External OneDrive Submission]
```

The frontend sends requests through the `/api` path.

Vite proxies API requests during development. Vercel forwards API
requests to the deployed Express backend in production.

The backend validates input, authenticates users, enforces role and
resource permissions and performs database operations through Prisma.

## Project structure

```text
AssignFlow/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   ├── schema.prisma
│   │   └── seed.js
│   ├── scripts/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── groups/
│   │   │   └── assignments/
│   │   ├── utils/
│   │   ├── app.js
│   │   └── server.js
│   └── tests/
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── tests/
│   │   ├── Admin.jsx
│   │   ├── Student.jsx
│   │   ├── App.jsx
│   │   └── ui.jsx
│   └── vercel.json
└── compose.yaml
```

## Prerequisites

- Node.js 24
- npm
- Docker Desktop with Docker Compose
- Git

## Local setup

Clone the repository.

```bash
git clone https://github.com/Darshan000234/AssignFlow.git
cd AssignFlow
```

Create `backend/.env` using `backend/.env.example`.

PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env
```

Generate a local JWT secret.

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Configure the environment file.

```env
DATABASE_URL=postgresql://assignflow:assignflow_local@127.0.0.1:5433/assignflow_dev
PORT=5000
NODE_ENV=development
JWT_SECRET=REPLACE_WITH_GENERATED_SECRET
DEMO_PASSWORD=REPLACE_WITH_LOCAL_DEMO_PASSWORD
```

Use a local demonstration password containing 12–72 ASCII characters.

Environment files must remain outside version control.

## Run with Docker Compose

```bash
docker compose up -d --build --wait
```

Create the optional local demonstration data.

```bash
docker compose exec backend npm run db:seed
```

Open http://localhost:5173.

The API health endpoint is available at
http://localhost:5000/api/health.

Stop the services.

```bash
docker compose down
```

## Run with local Node.js processes

Start PostgreSQL.

```bash
docker compose up -d --wait db
```

Start the backend.

```bash
cd backend
npm ci
npm run db:generate
npm run db:deploy
npm run db:seed
npm run dev
```

Start the frontend in another terminal from the repository root.

```bash
cd frontend
npm ci
npm run dev
```

## Local demonstration accounts

| Role | Email |
|---|---|
| Professor | professor@assignflow.example |
| Group owner | asha@assignflow.example |
| Group member | ravi@assignflow.example |
| Group owner | meera@assignflow.example |
| Ungrouped student | kabir@assignflow.example |

The local accounts use the DEMO_PASSWORD configured before seeding.

The development seed is restricted to the local development database.

The seed uses placeholder OneDrive URLs. Replace them through the
professor dashboard to demonstrate external file submission.

## API endpoints

All endpoints use the `/api` prefix.

### Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /auth/register | Register a student |
| POST | /auth/login | Authenticate and set session cookie |
| GET | /auth/me | Retrieve the current user |
| POST | /auth/logout | Clear session cookie |

### Groups and invitations

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /groups | Create a group |
| GET | /groups/me | Retrieve current group |
| POST | /groups/:id/invitations | Invite a student |
| GET | /invitations | Retrieve pending invitations |
| PATCH | /invitations/:id | Accept or decline an invitation |
| GET | /groups/me/progress | Retrieve group completion |

### Assignments

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /assignments | List accessible assignments |
| GET | /assignments/:id | Retrieve an assignment |
| PUT | /assignments/:id/confirmation | Confirm submission |

### Professor endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /admin/groups | Retrieve available groups |
| POST | /admin/assignments | Create an assignment |
| PATCH | /admin/assignments/:id | Edit an assignment |
| GET | /admin/assignments/:id/report | Retrieve submission analytics |

### System

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /health | Verify API and database availability |

## Example request bodies

### Create a group

```json
{
  "name": "Alpha"
}
```

### Invite a student

```json
{
  "email": "ravi@assignflow.example"
}
```

### Accept an invitation

```json
{
  "action": "ACCEPT"
}
```

### Create an assignment

```json
{
  "title": "Database Design",
  "description": "Prepare an ER diagram.",
  "dueAt": "2030-12-30T12:00:00.000Z",
  "oneDriveUrl": "https://1drv.ms/f/example",
  "audience": "ALL",
  "groupIds": []
}
```

Replace the example OneDrive URL with a working sharing link.

For selected groups, use the GROUPS audience and provide group UUIDs
in groupIds.

### Confirm a submission

```json
{
  "confirmed": true
}
```

## Database design

```mermaid
erDiagram
    USER ||--o| STUDY_GROUP : creates
    USER ||--o| MEMBERSHIP : holds
    STUDY_GROUP ||--|{ MEMBERSHIP : contains
    USER ||--o{ INVITATION : receives
    STUDY_GROUP ||--o{ INVITATION : sends
    USER ||--o{ ASSIGNMENT : publishes
    ASSIGNMENT ||--o{ ASSIGNMENT_GROUP : targets
    STUDY_GROUP ||--o{ ASSIGNMENT_GROUP : receives
    ASSIGNMENT ||--o{ CONFIRMATION : records
    USER ||--o{ CONFIRMATION : submits

    USER {
        uuid id PK
        string name
        string email UK
        string passwordHash
        enum role
    }

    STUDY_GROUP {
        uuid id PK
        string name
        uuid creatorId FK
    }

    MEMBERSHIP {
        uuid studentId PK
        uuid groupId FK
        datetime joinedAt
    }

    INVITATION {
        uuid id PK
        uuid studentId FK
        uuid groupId FK
        enum status
    }

    ASSIGNMENT {
        uuid id PK
        uuid professorId FK
        string title
        string description
        datetime dueAt
        string oneDriveUrl
        enum audience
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
```

### Database constraints

- Email addresses are unique.
- A student can belong to one group at a time.
- A student can create one group.
- Each group and student pair has one invitation record.
- Each assignment and group pair has one targeting record.
- Each student can confirm an assignment once.

## Key design decisions

### Authentication and authorization

Passwords are hashed using bcrypt.

JWT sessions are stored in HTTP-only cookies. Production cookies use
the Secure flag.

The backend loads the authenticated user's current role and enforces
authorization before accessing protected resources.

Public registration creates student accounts only.

### Group membership consistency

Group creation and invitation acceptance use database transactions
and student-level row locking to coordinate concurrent membership
operations.

Database uniqueness constraints provide additional protection.

### Assignment visibility

Assignments can target all students or selected groups.

Student access is determined by the backend using the assignment
audience and current group membership.

Professors manage their own assignments.

### Submission confirmation

Students upload their work externally through OneDrive.

The application records confirmation after a two-step user interaction.

A composite primary key prevents duplicate confirmation records.

Repeated confirmation requests preserve the original confirmation
timestamp.

### Analytics

Reports start from eligible students so that students who have not
confirmed their submissions are included.

Student statuses include pending, confirmed, overdue and late.

Group statuses include pending, partial and complete.

A group is complete when every eligible member has confirmed.

Late confirmations count toward completion and remain identifiable.

### Assignment editing

The frontend sends only modified fields when editing assignments.

The audience remains fixed after publication to preserve the chosen
assignment distribution.

## Testing

Run backend tests.

```bash
cd backend
npm ci
npm run db:generate
npm test
npm run test:db
```

Database integration tests use a dedicated local PostgreSQL database
named assignflow_test.

Run frontend tests and production build.

```bash
cd frontend
npm ci
npm test
npm run build
```

### Test coverage

| Suite | Tests |
|---|---:|
| Backend health and error handling | 4 |
| Database integration | 38 |
| Frontend behaviour | 5 |
| Total | 47 |

Tests cover authentication, authorization, database constraints,
group membership, assignment visibility, submission confirmations,
concurrent operations and frontend behaviour.

## Deployment

### Frontend

The React application is deployed on Vercel.

Vercel forwards `/api` requests to the Render backend and serves
the React entry page for client-side routes.

### Backend

The Express API runs on Render using Docker.

The container applies pending Prisma migrations before starting
the server.

### Database

Neon PostgreSQL stores production data.

Application queries use a pooled database connection. Prisma
migrations use a direct connection.

### Production environment variables

| Variable | Purpose |
|---|---|
| NODE_ENV | Production runtime configuration |
| DATABASE_URL | Pooled database connection |
| DATABASE_URL_UNPOOLED | Direct migration connection |
| JWT_SECRET | Session signing secret |
| APP_ORIGIN | Allowed frontend origin |

Production credentials are configured through the hosting platform.

## Limitations

- OneDrive uploads are performed externally.
- The application records student confirmations without verifying
  the uploaded files through Microsoft's APIs.
- Group analytics reflect current group membership.
- Dashboard data updates after actions, refreshes and navigation.
- Free hosting services may experience cold starts.

## Author

Darshan Desale