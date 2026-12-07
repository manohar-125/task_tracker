---
name: site-tracker-builder
description: Enforces a classic utilitarian UI that adapts cleanly from desktop tables to zero-horizontal-scroll mobile task blocks for the Site Pending Works web app.
---

# Site Tracker Builder Skill

## 1. Visual & UI Rules (Classic Utilitarian Style)
- **No Modern Visual Fluff:** Do NOT use gradients, drop shadows, glassmorphism, blur effects, rounded pill badges, toast notification libraries, or CSS animations.
- **Color Palette:**
  - Page background: `#f4f5f7`
  - Surface / card / table background: `#ffffff`
  - Table header / subtle zebra striping: `#f8fafc`
  - Borders: `1px solid #cbd5e1` (crisp square corners or `2px` radius max)
  - Primary text: `#0f172a`; Secondary text (location/metadata): `#475569`
  - Primary action button: `#1e3a8a` (solid navy) with `#ffffff` text
  - Status left-border accents (`4px solid`): Pending `#94a3b8`, In Progress `#d97706`, Completed `#15803d`
- **Iconography (Monochrome Utilitarian Standard):**
  - Use crisp monochrome `1.5px`–`2px` stroke icons (`1.75px` inline SVGs or `lucide-react`) styled in `#0f172a`, `#475569`, or `#ffffff`.
  - Never use colorful emojis, filled decorative icons, or animations.
  - Always include `title` and `aria-label` attributes on every icon-only button.
  - Replace repetitive UI text with icons where space-saving and unambiguous (user/logout in header, search + clear + filter in filter bar, map-pin before location, camera for photo upload, eye + count for viewing photos, `×` close in modal headers, user + clock before photo uploader/timestamp).
  - Keep explicit readable text (do NOT force icons) on KPI labels, Discipline names, Task descriptions, and Status `<select>` options (`Pending`, `In Progress`, `Completed`).
- **Typography & Viewport Safety:**
  - System sans-serif (`-apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`), tabular numbers (`font-variant-numeric: tabular-nums`).
  - Enforce `box-sizing: border-box` globally and `overflow-x: hidden` on `html, body` so no horizontal scrollbar appears on any phone width (`360px` to `430px`).
  - Set `<input>`, `<select>`, and `<textarea>` font-size to `16px` on mobile (`<= 768px`) to prevent mobile browser auto-zoom.

## 2. Desktop vs. Mobile Responsive Layout
1. **Top Header Bar:**
   - Left: `Site Pending Works`
   - Right: Small user icon + logged-in user name and a monochrome exit/logout icon button (`title="Logout"`, `aria-label="Logout"`), staying in a compact single row on both mobile and desktop.
2. **KPI Summary Strip (3 Equal Columns on ALL Screen Sizes):**
   - Use `display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));` so all 3 KPIs stay in one compact horizontal row even on `360px` phones.
   - Color-coded stat cards showing a bold large `tabular-nums` count on top (`26px` desktop / `22px` mobile) and a small `12px` label directly below (`Completed`, `Pending`, `In Progress`).
   - Recalculate live in frontend state immediately on status change.
3. **Sticky Search & Filter Bar (50/50 Split with Outer Padding):**
   - Sticks cleanly (`position: sticky; top: 0; z-index: 10; background: #ffffff; border: 1px solid #cbd5e1; padding: 10px;`) below the KPI strip when scrolling down the checklist, keeping padding outside the Search and Discipline borders.
   - Search input includes a left magnifying-glass icon and an internal `×` clear icon button when text is entered; Discipline `<select>` includes a filter/funnel icon.
   - Both desktop and mobile (`<= 768px`) keep `Search task name...` on the left (`50%`) and `Discipline` `<select>` on the right (`50%`) in the same row (`grid-template-columns: 1fr 1fr`, `44px` tall on mobile).
4. **Task List (Adaptive Desktop Table -> Mobile Stacked Blocks):**
   - **Desktop (`> 768px`):** Full-width bordered HTML `<table>` with columns: `Discipline & Location` (with map-pin icon before location), `Task Name`, compact `Status` dropdown (with contained custom chevron), `Photos` (camera upload icon button + eye icon with numeric count, showing `0` when empty), and `Last Activity`.
   - **Mobile (`<= 768px`):** Transform each task row into a full-width bordered block (`border: 1px solid #cbd5e1`, `border-left: 4px solid <status-color>`, `background: #ffffff`, `padding: 12px`) with `DISCIPLINE` + `[MapPin] Location` header, task description, optional last-activity summary, and a thumb-friendly bottom row (`44px` tap targets) containing a compact Status `<select>`, camera icon button, and `[Eye] N` button (disabled with `0` when no photos exist).
5. **Photo Preview Modal (Mobile-Friendly):**
   - Full-screen or `95vw` centered white dialog with `1px solid #cbd5e1` border, sticky top header (`Task Name` + `×` close icon button with `40px`–`44px` tap target), and scrollable vertical image list.
   - Below each image, show optional comment note (if present), small user icon + uploader name, small clock icon + formatted timestamp (`DD MMM YYYY, hh:mm A`), and soft-delete controls.

## 3. Engineering Guardrails
- Use parameterized SQL queries (`$1, $2...`) with `pg` and Neon SSL (`ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false }`).
- Wire photo upload inputs with `accept="image/*"` so mobile browsers allow direct camera capture or gallery selection, showing `"Uploading..."` inline on the button while in flight.
