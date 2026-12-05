---

### 2. `.agent/skills/site-tracker-builder/SKILL.md`

```markdown
---
name: site-tracker-builder
description: Enforces classic utilitarian administrative UI, strict scope discipline, and clean Neon PostgreSQL + GCS integration for the Site Pending Works web app.
---

# Site Tracker Builder Skill

## 1. Visual & UI Rules (Classic Utilitarian Style)
- **No Modern Visual Fluff:** Do NOT use gradients, drop shadows, glassmorphism, blur effects, rounded pill badges, toast notification libraries, or CSS animations/transitions.
- **Color Palette:**
  - Page background: `#f4f5f7`
  - Surface / table / KPI card background: `#ffffff`
  - Table header / subtle zebra striping: `#f8fafc`
  - Borders: `1px solid #cbd5e1` (crisp, square or `2px` border radius maximum)
  - Primary text: `#0f172a`; Secondary text (location/metadata): `#475569`
  - Primary action button: `#1e3a8a` (solid navy) with `#ffffff` text
- **Typography:** System sans-serif (`Arial, Helvetica, sans-serif` or `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`), `14px` base font size, clear tabular numbers (`font-variant-numeric: tabular-nums`) for KPIs and timestamps.

## 2. Exact Page Layout Hierarchy
1. **Top Header Bar:**
   - Left: App title `Site Pending Works`
   - Right: `Logged in as: <User Name>` and a plain `Logout` button.
2. **KPI Summary Strip (3 Equal Boxes):**
   - Box 1: `TOTAL TASKS` (total count, e.g., `57`)
   - Box 2: `COMPLETED` (`<count> (<percentage>%)`)
   - Box 3: `PENDING / IN PROGRESS` (remaining open count)
   - KPIs must recalculate immediately in frontend state whenever any task status dropdown changes.
3. **Filter & Search Row (Directly Below KPIs):**
   - Left: Text input (`Search task name...`) that filters tasks case-insensitively on `description`.
   - Right: Native HTML `<select>` dropdown (`All Disciplines` plus all unique disciplines from the loaded tasks).
4. **Task Table (Below Filter Row):**
   - Full-width bordered HTML `<table>` with columns:
     1. `Discipline & Location` (Discipline in bold, Location directly below in muted `#475569` text)
     2. `Task Name` (`description`)
     3. `Status` (Native `<select>` with options `Pending`, `In Progress`, `Completed`; triggers `PATCH` immediately on `onChange`)
     4. `Photos` (Contains `+ Upload` button linked to a hidden `<input type="file" accept="image/*" />`, and a `View (<count>)` button rendered **only** when `task.photos.length > 0`).
5. **Photo Preview Modal:**
   - Triggered by clicking `View (<count>)`.
   - Plain centered white box with a `1px solid #cbd5e1` border, header showing the task name and a `Close` button.
   - Displays all photos uploaded by any user for that task in a vertical or 2-column grid.
   - Below each image, render **only** two lines of plain text:
     - `Uploaded by: <uploaded_by>`
     - `Uploaded on: <DD MMM YYYY, hh:mm A>`

## 3. Engineering Guardrails
- Always use parameterized SQL queries (`$1, $2...`) with `pg`.
- Configure Neon SSL cleanly: `ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false }`.
- Handle mobile camera uploads cleanly (`accept="image/*"`) and show a simple inline `"Uploading..."` state on the row button while a photo upload is in flight.