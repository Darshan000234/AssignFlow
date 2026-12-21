# AssignFlow

Phase 0 sets up a React and Tailwind frontend, an Express API and a PostgreSQL connection through Prisma. The only screen checks connectivity. No users, roles, business models, migrations or authentication have been added.

## Local development on Windows

Use the latest patch of [Node.js 24.x](https://nodejs.org/dist/latest-v24.x/) with npm and [Docker Desktop](https://www.docker.com/products/docker-desktop/) running Linux containers. Alternatively use an existing local PostgreSQL instance as described below. Run commands in PowerShell. Start at the project root where compose.yaml is located.

### 1. Install once

```powershell
node --version
npm.cmd --version
docker compose version
if (-not (Test-Path backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
docker compose up -d --wait db
npm.cmd --prefix backend ci
npm.cmd --prefix backend run db:validate
npm.cmd --prefix backend run db:generate
npm.cmd --prefix frontend ci
```

The two lockfiles keep installations repeatable. Prisma generates its own files under backend/src/generated. All application source is JavaScript or JSX. Node 24 loads the generated client.ts. Do not manually edit the generated code. Regenerate the client after changing the Prisma schema.

### 2. Start the servers

In the first terminal at the project root, run

```powershell
npm.cmd --prefix backend run dev
```

In another terminal at the same root, run

```powershell
npm.cmd --prefix frontend run dev
```

Open [the development page](http://127.0.0.1:5173). A successful request through Vite to Express and PostgreSQL shows **API and database connected**. Use Ctrl+C in each terminal to stop the servers. Use `docker compose stop db` to stop the development database. Start it again with `docker compose up -d --wait db`.

### 3. Check the setup

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/health
npm.cmd --prefix backend test
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
```

Both URLs should return HTTP 200 with `{"api":"up","database":"up"}`. The API runs SELECT 1, so no application tables are needed. The automated tests mock dependencies. The two live requests verify the actual connections.

## Other ways to run

- **Existing local PostgreSQL.** Skip the Docker commands. In pgAdmin create a new, empty database named assignflow_dev. Update the copied backend/.env with your actual username, URL-encoded password, host and port. The Compose host port is 5433. A normal local installation often uses 5432. Keep existing development and test databases separate.
- **Full Docker stack.** Stop local Vite and Express first. From this directory run `docker compose up --build`. The images install dependencies and generate the client. No local .env is required in this mode. Use `docker compose ps` and `docker compose logs backend` to inspect startup. Use `docker compose down` to stop the stack and keep the named volume. Rebuild after changes because source is copied into the images.
- **Production.** The frontend Dockerfile serves Vite for development. Deployment, HTTPS, a production API proxy, private credentials and session configuration belong to a later phase. Never use the local Compose password on a hosted database.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Cannot load generated client | Run `npm.cmd --prefix backend run db:generate` from the root using Node 24. |
| API up, database down | Check db health, database name and the port in backend/.env. A shell-level DATABASE_URL takes precedence over the file. |
| Direct API works, Vite fails | Check API_PROXY_TARGET and port 5000. Restart Vite after changing the proxy. No frontend .env is needed locally. |
| Port conflict | Stop the other service or update both sides. For example, change the published database port and backend/.env together. |
| A test intentionally reports a failed database check in the logs | The API test suite includes a simulated outage. Look at the test summary. |

## Development boundaries

Keep backend/src/app.js free of listen calls so Supertest can import it. Add routes above the final 404 and error middleware. Use the existing Axios client with relative paths like /health. API requests already include /api. The browser only talks to Vite during local development.

Commit both package-lock.json files, .env.example and future Prisma migrations. Exclude .env, generated client files, node_modules and build output. The first real migration belongs to the database design phase.
