# PROJECT_SCOPE.md — Site Pending Works Tracker

## 1. Objective
Build a minimal, fast, single-page web application for tracking 57 site execution tasks across 13 construction disciplines. Logged-in team members can view overall progress KPIs, filter/search tasks, update task statuses via dropdowns, upload site photos to Google Cloud Storage (GCS), and view all photos uploaded by any team member with uploader attribution and timestamps.

## 2. Tech Stack
- **Frontend:** React 18 + Vite (TypeScript or JavaScript), standard CSS (no heavy UI component libraries)
- **Backend:** Node.js + Express
- **Database:** Neon PostgreSQL (`pg` connection pool with SSL)
- **File Storage:** Google Cloud Storage (`@google-cloud/storage` + `multer` memory storage)
- **Authentication:** Email + password login using `bcrypt` and `jsonwebtoken` (JWT)

## 3. Strict Scope Boundaries (Do Not Add)
- **NO** user self-registration / signup screen (users are seeded directly in the database).
- **NO** `item_number` or manual serial number column in the `tasks` database table.
- **NO** photo captions, comments, likes, tags, or EXIF metadata displays—photo previews show **only** the image, uploader name, and upload timestamp.
- **NO** task creation, editing, or deletion UI (the 57 tasks are fixed and pre-seeded).
- **NO** modern UI flourishes (no gradients, shadows, glassmorphism, dark mode toggles, charts, or animations).

## 4. Repository Structure
```text
site-pending-works/
├── PROJECT_SCOPE.md
├── .agent/skills/site-tracker-builder/SKILL.md
├── db/
│   └── seed.sql
├── server/
│   ├── package.json
│   ├── .env.example
│   └── src/
│       ├── index.js
│       ├── db.js
│       ├── gcs.js
│       ├── middleware/auth.js
│       └── routes/
│           ├── auth.js
│           └── tasks.js
└── client/
    ├── package.json
    ├── .env.example
    └── src/
        ├── App.jsx
        ├── api.js
        ├── styles.css
        └── components/
            ├── Login.jsx
            ├── Dashboard.jsx
            └── PhotoModal.jsx