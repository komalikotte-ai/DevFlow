# DevFlow – Collaborative Developer Workspace

Project management for dev teams: projects, Kanban boards, sprints, GitHub commits/PRs, code reviews,
comments, real-time notifications and a team productivity dashboard.

| Layer | Tech |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router, Tailwind CSS, Lucide, Axios, Socket.IO client |
| Backend | Node 20, Express, TypeScript, Socket.IO, Zod, Helmet, JWT, Argon2 |
| Data | PostgreSQL 16 + Prisma, Redis (dashboard cache + rate limiting; falls back to memory if unavailable) |
| Tests | Vitest, Supertest, React Testing Library, Playwright |
| DevOps | Docker Compose, GitHub Actions |

## Quick start (Docker)

```bash
cp .env.example .env        # optional: set JWT_SECRET
docker compose up --build
# app: http://localhost:8080   api: http://localhost:4000/api/health
docker compose exec server npx tsx prisma/seed.ts   # optional demo data
```
Demo login after seeding: `alice@devflow.dev` / `Password123!`

## Local development

```bash
docker compose up -d postgres redis
npm run install:all
cd server && cp .env.example .env
npx prisma generate && npx prisma db push && npm run db:seed
npm run dev                  # API on :4000
cd ../client && npm run dev  # UI on :5173 (proxies /api and /socket.io)
```
For versioned migrations, run `npx prisma migrate dev --name init` once and commit `server/prisma/migrations`
(then switch the server Dockerfile/CI from `db push` to `prisma migrate deploy`).

## Testing

```bash
npm test                          # server (Vitest + RTL) and client (Vitest + RTL)
cd client && npx playwright install chromium && npm run e2e
```
Server tests run without a database (validation, auth guard, JWT, webhook signature). Add DB-backed
integration tests against the CI Postgres service as the project grows.

## Features
- **Auth**: register/login, Argon2 hashing, JWT, rate-limited auth endpoints
- **Projects & roles**: OWNER / MAINTAINER / DEVELOPER / VIEWER with server-side enforcement; project listing supports name/key search, sorting, and bounded pagination
- **Tasks**: Kanban board with drag & drop, priorities, points, due dates, assignees, comments, searchable project-scoped task labels (up to 10 per task), task dependencies with cycle detection, task watchers with update/comment notifications, and `KEY-n` references
- **Sprints**: plan, start (one active per project), complete (unfinished work returns to backlog), progress
- **GitHub**: manual sync via REST API; webhook (`POST /api/webhooks/github`, HMAC-SHA256 verified) for push and pull_request events.
  Mentioning `DF-12` in a commit/PR moves the task to *In Review*; a merged PR moves it to *Done*.
- **Code reviews**: approve / request changes / comment on synced pull requests
- **Realtime**: Socket.IO pushes board updates, GitHub updates and notifications
- **Dashboard**: status breakdown, 7-day velocity, my tasks, active sprints, recent commits, top contributors (cached in Redis for 30s)

## GitHub webhook setup
Project → GitHub tab → set `owner/repo` and a webhook secret. In the GitHub repo: Settings → Webhooks →
payload URL `https://<your-host>/api/webhooks/github`, content type `application/json`, same secret, events *Push* and *Pull requests*.
(Use a tunnel such as ngrok for local testing.)

## API overview
`/api/auth/*` · `/api/users` · `/api/projects[/:id[/members]]` (list query: `q`, `page`, `pageSize` 1–50, `sort` = `createdAt|name|key`, `order` = `asc|desc`; response includes `pagination`) · `/api/projects/:id/tasks` (supports a `label` filter; create/update accepts `labels`) · `/api/tasks/:id[/comments]` ·
`/api/tasks/:id/dependencies` (GET and POST; DELETE `/api/tasks/:id/dependencies/:dependencyId`) ·
`/api/projects/:id/sprints` · `/api/sprints/:id` · `/api/projects/:id/github/{sync,commits,pulls}` · `/api/pulls/:id/reviews` ·
`/api/tasks/:id/watchers` (GET; POST/DELETE `/watchers/me`) · `/api/notifications` · `/api/dashboard` · `/api/webhooks/github`

## Task dependency behavior
A dependency means the current task is waiting for another task to finish. The task detail panel lists both
its blockers ("Blocked by") and the tasks it is blocking ("Blocking"). Dependencies are restricted to the
same project, duplicate and self-links are rejected, and the API checks the dependency graph before writing
so a new edge cannot create a cycle. Deleting either task automatically removes its dependency records.

## Team workflow
1. `main` is protected; work on `feature/<short-name>` or `fix/<short-name>` branches.
2. Reference tasks in commits/PRs (`DF-12`), open a PR using the template, request a review.
3. CI (typecheck, tests, build, e2e) must pass before merge.

## Integrating with SkillSync and TestPilot
Each project keeps its own repo; integrate through DevFlow's REST API and JWTs (share `JWT_SECRET` only if you
want single sign-on), or add them as DevFlow projects with their GitHub repos connected.

## Project layout
```
server/  prisma/schema.prisma, src/{routes,services,middleware,lib,config}, tests/
client/  src/{pages,components,context,api}, e2e/
```


## Task watchers
Any project member can follow or unfollow a task independently of assignment. Watcher subscriptions are unique per task/user pair and are removed automatically when either record is deleted. Watchers receive notifications for task updates and comments; the actor and existing assignee/reporter recipients are excluded to prevent duplicate alerts. Use GET /api/tasks/:id/watchers to list watchers and inspect the current user's subscription, POST /api/tasks/:id/watchers/me to follow, and DELETE /api/tasks/:id/watchers/me to unfollow.


## Project activity timeline
The Activity tab records task creation, updates, deletion, and comments with actor, event type, timestamp, and relevant metadata. The API is project-role scoped and uses cursor pagination (up to 50 records per request): `GET /api/projects/:projectId/activity?limit=25&cursor=<event-id>`. Activity events are retained independently of the task record so task deletion does not erase its history.


## Notification preferences
Users can configure task updates, comments, assignments, code reviews, and GitHub activity independently from the Notifications page. Preferences are stored per user and applied at notification creation time. Read or update them through `GET /api/notifications/preferences` and `PATCH /api/notifications/preferences`.


## Reusable task templates
Project maintainers can create, edit, and delete reusable task templates. Templates preserve a task description, priority, point estimate, and normalized labels. Developers can instantiate a template into a new task; the server allocates its project task number transactionally and scopes templates to the selected project. API: `GET/POST /api/projects/:projectId/task-templates`, `PATCH/DELETE /api/task-templates/:id`, and `POST /api/projects/:projectId/tasks/from-template/:templateId`.


## GitHub sync reliability
Manual repository sync reads up to five pages of 100 commits and pull requests, rather than silently stopping at the first 30 records. Requests use a 12-second timeout and bounded retries for transient server/rate-limit responses. Configure `GITHUB_TOKEN` for private repositories and higher API quotas; repeated rate limiting returns a clear 429 response.


## Saved task views
Each user can save named Kanban views per project. Saved views are private to their creator, validated, and support board mode plus optional status, priority, assignee, label, and backlog criteria. API: `GET/POST /api/projects/:projectId/saved-views` and `DELETE /api/saved-views/:id`.


## Project calendar
The Calendar tab combines task due dates, project milestone targets, and sprint start/end dates into a single monthly schedule. The API supports optional `from`, `to`, and comma-separated `types` filters and enforces project membership.


## Task time tracking
Project members can log work sessions against tasks with a duration and description. Entries are visible to project members; authors can remove their own entries, while project maintainers can moderate entries. The task panel shows the total logged time.


## Project goals and key results
Maintainers can define measurable project objectives with a target, current value, unit, due date, and health status. Members can view progress and percentage completion; all writes are protected by project maintainer permissions.


## Release planning
Project maintainers can create versioned releases, add a short release summary and target date, and move releases through planned, in-progress, released, and cancelled states. Release versions are unique within a project.


## Sprint retrospectives
Each sprint has a shared retrospective with three structured sections: what went well, what to improve, and action items. Members can read the notes; project maintainers can create and update them. Notes are saved per sprint and removed when the sprint is deleted.


## Task attachments
Attach external design documents, specifications, and evidence links to tasks. Only HTTP/HTTPS URLs are accepted. Project members can view links; the uploader or a project maintainer can remove them. DevFlow stores link metadata rather than accepting arbitrary file uploads.


## Team workload analytics
The Workload tab summarizes open tasks, completed tasks, open story points, overdue work, and unassigned tasks by project member. It is a current-state view and deliberately does not claim to represent working hours or a fixed capacity target.


## Project knowledge base
The Docs tab provides lightweight project pages for onboarding notes, architecture decisions, setup instructions, and runbooks. Pages are project-scoped; developers can create and edit their own pages, while maintainers can moderate pages created by others.


## Project risk register
Track project risks with likelihood, impact, mitigation notes, review dates, and lifecycle state. Project members can read the register; developers can report risks, while reporters and maintainers can update or close them.


## Project response-time policies
Maintainers can configure response targets in hours for critical, high, medium, and low priority tasks. The SLA overview compares open task age against the matching target and flags breached items. This is an age-based operational indicator, not an external uptime or contractual SLA guarantee.


## Project data exports
The Exports tab downloads CSV snapshots for tasks, time entries, milestones, releases, and risks. The API enforces project membership, escapes CSV values (including commas, quotes, and line breaks), and streams a dataset-specific attachment.


## Task checklists
Each task supports an ordered checklist with completion state. Project members can view checklist progress; developers and above can add, complete, reorder, and remove checklist items. Checklist records are deleted with their parent task.


## Project announcements
Maintainers can publish project-wide announcements, pin important updates, and set optional expiry dates. Active announcements are visible to project members and are automatically hidden after expiry.


## Architecture decision records
The Decisions tab stores numbered ADRs with context, decision, consequences, author, and lifecycle status. Authors can maintain their own records; project maintainers can moderate records across the project.


## Task approval requests
Developers can request sign-off from a project owner or maintainer. Reviewers can approve or reject a pending request, with requester notifications and a visible decision history in task details. Approval requests are an explicit sign-off record; they do not silently change task status.


## Sprint scope history
Sprint scope changes are recorded when tasks enter or leave a sprint, including task deletion. Each record keeps a task number/title snapshot and actor so historical scope remains understandable after a task is removed. The Sprints tab exposes the most recent 100 changes per sprint.


## Team availability
Project members can record their own time off, limited availability, and focus periods. Overlapping periods for the same member are rejected. Maintainers can remove any entry; members can remove their own entries. The planner is project-scoped and visible to all project members.


## Shared project labels
Maintainers can define a project label catalog with color and description. The catalog reports current task usage counts and provides a consistent naming reference alongside the existing flexible task-label field.


## Task aging report
The project task aging endpoint highlights inactive and overdue open work, with summaries by task status and assignee. It excludes completed tasks, supports a configurable stale threshold (1–365 days) and caps each response at 500 tasks. Example: `GET /api/projects/:projectId/task-aging?staleDays=7&limit=100`. The response includes task age, inactivity duration, overdue/stale flags, and grouped totals. Access requires project membership.

## Task flow analytics
The project task flow endpoint summarizes recorded status transitions, daily transition volume, completed-task throughput, and average elapsed time from task creation to its first recorded completion. It defaults to the latest 30 days and accepts an optional `from` and `to` ISO date range capped at 90 days. Example: `GET /api/projects/:projectId/task-flow?from=2026-12-01&to=2026-12-31`. Access requires project membership. Cycle time is calculated from available status-history records and is not a work-hours metric.



## Task flow throughput semantics
The task-flow report counts every recorded status transition in its transition totals. Completed-task throughput is different: each task contributes exactly once, on the date of its earliest recorded `DONE` transition in the requested window. Repeated `DONE` events therefore remain visible as transitions but do not inflate daily completed-task throughput or the cycle-time sample.
