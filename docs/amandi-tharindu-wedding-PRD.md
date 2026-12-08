# Product Requirements Document
## Amandi & Tharindu Wedding Website

---

> **FOR AI AGENTS:** This document is self-contained. Read it fully before writing any code.
> No additional explanation will be provided. All decisions, constraints, and acceptance criteria are defined below.
> Stack: Next.js 14 (App Router) · Supabase · Vercel · Resend
> Deadline: 35 days from project start. Wedding date: Monday, 14 December 2026.

---

## Project Overview

**Project Name:** Amandi & Tharindu Wedding Website

**What it does:** A guest-facing wedding website for Amandi Wijesundara and Tharindu Jayanetti's wedding on Monday, 14 December 2026. Guests access a personalized digital invitation using a unique code printed on their physical wedding card, RSVP with participant details, and explore wedding information. The couple's admin (groom/bride) manages the entire guest list, messaging, content, and theme through a private admin panel.

**Target Users:**
- **Primary:** ~350 family-unit guests receiving physical wedding cards with unique access codes
- **Secondary:** The couple (Amandi & Tharindu) as admins managing the site content, guest list, and communications

**Core Problem it Solves:** Eliminates the logistical chaos of manually tracking RSVPs for a 350-family-unit wedding. Replaces WhatsApp group chaos and spreadsheet tracking with a structured, automated system where guests self-serve their RSVP, the couple sees real-time headcounts, and automated reminders are sent to non-responders via WhatsApp/SMS/email.

---

## 1. Problem Statement

Managing RSVPs for a 350-family-unit wedding in Sri Lanka involves:
- No central tracking of who has confirmed attendance
- Manual follow-up via phone/WhatsApp for non-responders
- No accurate headcount for catering and venue planning
- Physical invitation cards give no feedback loop to the couple
- No way to notify guests of last-minute changes (venue, time, etc.)

This website solves all of the above with a personalized, code-gated RSVP system backed by a full admin dashboard and messaging center.

---

## 2. Goals & Success Metrics

### Goals
- Launch the website within 35 days
- Enable all 350 family units to RSVP digitally
- Give the admin couple full control over content, theme, and guest communication with no developer dependency after launch

### Success Metrics
| Metric | Target |
|---|---|
| RSVP response rate | ≥ 80% of invited family units before wedding day |
| Admin messaging delivery rate | ≥ 95% of sent WhatsApp/SMS messages delivered |
| Site uptime during peak RSVP period | 99.9% |
| Time for admin to add a new guest | < 2 minutes |
| Mobile usability | Full functionality on mobile browsers (iOS & Android) |
| Zero developer dependency post-launch | All content editable via admin panel |

---

## 3. User Personas

## Prototype Implementation Status

The project currently includes a runnable Express-based prototype used for early integration and UI validation. Public pages (Home, Our Story, Celebration, Gallery, Wishes) and the guest login flow (code + name, ambiguous name resolution) are implemented in the prototype for local testing. Key prototype notes:

- The public pages use a shared `pageWrapper` with a refreshed wedding-themed layout and responsive styles.
- Guest login by code/name, session cookie creation, CSRF protection, and basic RSVP persistence helpers are present in `src/` for local verification.
- Admin features, Supabase DB integration, messaging (wa.me WhatsApp links / Resend email), and production deploys remain in the PRD scope and are P0/P1 items to fully implement.

Use the prototype for local validation and UI polish; follow `HITL.md` for any actions that could affect production or guest data.

### Persona 1: The Wedding Guest (Nimal Silva, 45)
- Received a physical wedding card with a unique code (e.g., `SILVA-001`)
- Not very tech-savvy; uses a smartphone (Android, Sri Lanka)
- Visits the website by typing the URL from the card
- Enters his family's code or name, sees a beautiful personalized invitation
- RSVPs for himself + 3 family members
- Leaves a wish for the couple
- May change his RSVP closer to the date if plans change
- **Pain points:** Complicated forms, slow-loading pages, confusing navigation

### Persona 2: The Admin (Tharindu Jayanetti, Groom)
- Manages the entire guest list of ~350 family units
- Needs to know exactly who has/hasn't RSVPed at any time
- Sends reminder messages to non-responders in bulk
- Updates venue details, uploads photos, changes theme colors/fonts over time
- Approves guest wishes before they appear publicly
- Uses the site on both desktop (admin panel) and mobile
- **Pain points:** Needing a developer to make any content change, no visibility into RSVP status

---

## 4. Core Features

### Priority Definitions
- **P0:** Must have at launch. Site is non-functional without these.
- **P1:** Should have at launch. Core experience is incomplete without these.
- **P2:** Nice to have. Can be added post-launch if time allows.

---

### P0 — Must Have at Launch

| ID | Feature | Description |
|---|---|---|
| P0-01 | Guest Login via Code or Name | Guest enters their unique code (e.g., `SILVA-001`) OR their registered name to access the site. System looks up by code first, name second. Ambiguous name matches show a list to confirm. |
| P0-02 | Personalized Digital Invitation | After login, guest sees a personalized invitation page. Admin uploads a base invitation image (JPG/PNG). Guest's name is overlaid via DOM (absolutely positioned CSS, no server-side image manipulation). Admin configures name position, font, size, color via admin panel. |
| P0-03 | RSVP Form — Accept | Guest can accept with: number of participants (capped at their admin-assigned slot count), participant names, and optional WhatsApp number (first visit only). |
| P0-04 | RSVP Form — Decline | Guest can decline. System shows a warm thank-you message: acknowledges their decision graciously and thanks them for responding. RSVP marked as declined in DB. |
| P0-05 | RSVP Change / Update | Guest can change their RSVP at any time from the Invitation page (accept → decline or vice versa, or update participant names). Previous response overwritten. New confirmation message auto-sent. |
| P0-06 | Sticky RSVP Bar | After login, a sticky bar appears at the bottom of every page until the guest RSVPs. Shows: "Amandi & Tharindu are waiting for your response 💍 — Will you join us?" with Accept and Decline buttons. Disappears permanently once responded. "Change response" link remains on Invitation page. |
| P0-07 | Admin Guest Management | Admin can: add guests (name, relationship, slot count → auto-generates unique code), edit guests, soft-delete guests, view all guests with RSVP status, filter by status (pending/accepted/declined) and relationship group. |
| P0-08 | Admin RSVP Dashboard | Real-time stats: total invited, accepted (with headcount), declined, pending. Visual chart. Exportable as CSV. |
| P0-09 | Admin Auth | Single admin login via Supabase Auth (email + password). Only one admin account. Password reset via email. All `/admin/*` routes protected. |
| P0-10 | WhatsApp Number Capture | On first visit after login, guest is prompted (not forced) to enter their WhatsApp number. Stored against their guest record. Used for future admin messaging. |

---

### P1 — Should Have at Launch

| ID | Feature | Description |
|---|---|---|
| P1-01 | Homepage with Countdown | Public homepage showing: couple names (Amandi & Tharindu), wedding date (Monday, 14 December 2026), live countdown timer (days, hours, minutes, seconds), hero image, short welcome message, "Find your invitation" CTA button. |
| P1-02 | Our Story Page | Relationship timeline: admin adds milestones (date, title, short paragraph, optional photo). Childhood photo slideshows: two carousels side by side (Bride's / Groom's), photos uploaded by admin. All editable via admin panel. **Note (2026-09-20):** the childhood carousels were never built (the Our Story fold on the single-page homepage kept the milestones only). The owner agreed to build them **after launch** — see TASKS.md Next Action 51. |
| P1-03 | The Celebration Page | Event cards for each wedding event (e.g., ceremony, reception). Each card: event name, date+day, time, venue name, venue address, venue image, relevant icons. Clicking location opens Google Maps with directions. All events managed via admin panel. |
| P1-04 | Gallery Page | Photo gallery of couple photos uploaded by admin. Grid layout. Lightbox on click. Admin can add/delete/reorder photos. |
| P1-05 | Wishes Page | Guests leave a written wish for the couple. Admin approves/hides wishes before public display. Approved wishes shown in an elegant wall format. |
| P1-06 | Admin Messaging Center | Admin selects guest group (e.g., "all pending"), picks a message template, previews with placeholders filled, opens each as a `wa.me` WhatsApp link for the admin to send manually (no SMS/Email channel — no Twilio, decided against 2026-09-05). Message sends logged. **Interim slice shipped 2026-09-03:** single-guest (not group) RSVP reminder button on the guest list, one default template (not 4), no MessageLog persisted yet. Extending to bulk send + MessageLog is scoped as TASKS.md Next Action 4. See MEMORY.md 2026-09-03 and 2026-09-05. |
| P1-07 | Message Templates | 4 pre-built templates: Initial Invite, First Reminder, Final Reminder, Thank You After RSVP. Placeholders: `[Name]`, `[Code]`, `[Link]`, `[Date]`, `[Venue]`. Admin can edit template body. Channel: WhatsApp only, via `wa.me` link (no SMS/Email — no Twilio, decided against 2026-09-05). **Interim slice shipped 2026-09-03:** one editable RSVP-reminder template (`{name}`, `{link}`, `{code}` placeholders) in src/admin/messageTemplates.js. The other 3 templates are still unbuilt. |
| P1-08 | Auto Thank-You Message | On RSVP acceptance, auto-send thank-you message to guest via email (Resend). **Note (2026-09-05):** the WhatsApp half of this feature has no path to implementation under the wa.me approach — a `wa.me` link only pre-fills a message for a human to press Send, it cannot fire automatically on an RSVP event. A WhatsApp thank-you, if still wanted, would need to become an admin-visible prompt (e.g. a "send thank-you" button appearing after RSVP) rather than a true auto-send. **Note (2026-09-20): the email half is dropped by the owner** — no Resend account, key or guest email addresses are needed. Thank-yous stay on WhatsApp via a `wa.me` link the admin presses; an after-RSVP "send thank-you" prompt is planned **after launch** — see TASKS.md Next Action 53. |
| P1-09 | Admin Event Manager | Admin adds/edits/deletes celebration events: name, date, time, venue name, venue address (Google Maps URL), venue image upload, icon selection, display order. |
| P1-10 | Admin Theme Editor | Global site controls: primary/secondary/accent colors, font family, font style, hero image upload, invitation template upload + name overlay position config, layout/frame/pattern selection. Changes reflect site-wide instantly. **Interim slice shipped 2026-09-03, reconciled 2026-09-04:** colors (primary/secondary/accent) and font family/style only, applied site-wide via CSS custom properties. Font family is a curated set (Default, Cormorant Garamond, Playfair Display, Cinzel), self-hosted via `@font-face` (not `next/font/google`, and not free text). The richer `theme_settings` schema (palette/font-choice pickers, hero image, invitation overlay, couple/venue fields) exists in the DB but has no admin UI yet. Hero image, invitation template + overlay config, and layout/frame/pattern selection remain unbuilt — no Supabase Storage usage exists anywhere in this codebase yet. See MEMORY.md 2026-09-03 and 2026-09-04. |
| P1-11 | Admin Section Manager | Admin can add new custom content sections to any page (title, content, display order, visibility toggle). Enables couple to expand the site post-launch without a developer. |
| P1-12 | Sticky Navigation | Navigation bar fixed at top on all pages. Links: Home, Our Story, The Celebration, Gallery, Invitation, Wishes. Elegant font. Mobile hamburger menu. |
| P1-13 | Mobile Responsiveness | Full functionality on iOS and Android mobile browsers. All pages, forms, admin panel, and RSVP flow work on screens ≥ 320px wide. |
| P1-14 | Table Planning & Guest Categorization | Each Participant's Age Category (elder/adult/youth/child) is captured at RSVP time. Admin assigns individual Participants — not whole Guest family units — to numbered seating Tables, filterable by Age Category and RelationshipType, so people of a matching generation from different families/colleagues can be seated together. **Proposed 2026-09-03 — not yet built.** Full spec in §14. |
| P1-14B | Multi-Admin Accounts (Bride & Groom) | Two separate login accounts: bride (BRIDE_EMAIL + BRIDE_PASSWORD_HASH) and groom (GROOM_EMAIL + GROOM_PASSWORD_HASH). Each admin sees only their own invitees, manages only their own tables, sends WhatsApps from their own phone numbers. Session stores `party: 'bride'` or `party: 'groom'`. **Grill Me session 2026-09-20.** Acceptance criteria in this document. |
| P1-14D | Party-Specific Guest Management | Guests tagged `assigned_to_party` (bride\|groom) at creation. Each admin's `/admin/guests` list is auto-filtered by their party. Cannot reassign party after creation. Bulk import auto-tags guests with importing admin's party. Unique constraint: `(code, assigned_to_party)` — one family invited by only one party. |
| P1-14E | Party-Filtered RSVP Dashboard | Dashboard shows bride stats, groom stats, and collective total. Each admin sees their own party counts + grand total. Message event tracking per guest (checkboxes for: RSVP Reminder, Thank You, Table Details, Final Reminder). Admin ticks boxes after sending to track pending tasks. |
| P1-14F | Shared Message Templates with Personal Details | One template set (not per-party). Templates have placeholders: `[Name]`, `[Code]`, `[TableNumber]`, `[EventDate]`, `[EventTime]`, `[Venue]`, `[Link]`, `[Deadline]`, `[Greeting]`. At send time, placeholders fill with guest's personal info + sender's party greeting. |
| P1-14G | WhatsApp Send + Event Completion Tracking | Dropdown menu on guest card: select template → preview message → click "Send via WhatsApp" → opens `wa.me` link with pre-filled message. Admin sends manually in WhatsApp. After sending, admin ticks checkbox in dashboard: "✓ RSVP Reminder sent". Dashboard filters by completion status (pending vs completed). |
| P1-14H | Party-Specific Table Assignment | Bride admin `/admin/table-arrangement` shows only bride guests & bride tables. Groom admin sees only groom guests & groom tables. Cannot assign a bride guest to a table via groom's session (403 Forbidden). Table headcount shows only assigned guests from that party. **Note 2026-09-21: the 403 on seat assignment was never built — the assign route does not check the side, and the invitee and placeholder pickers are not filtered by side. See §20 and TASKS.md Action 68.** |
| P1-14I | Table Sides & Common Tables | Each table is created with a side — the logged-in admin's own side, or **Common** — and only that side's people can be seated there. Common tables hold the bride-side and groom-side leftovers after each side has filled its own tables; both admins see them, each seats only their own side's people. Table names become required and unique; guests see the name. **Grill Me session 2026-09-20.** Full spec in §20. |
| P1-15 | Pre-Login Site Gate & Invitation Reveal | Unauthenticated visitors see only a full-screen landing state (couple names, gold divider, invitation-code input — no nav, no content, no countdown). A valid code plays a ~2s envelope-opening animation before revealing the invitation and unlocking the full site (nav, all public pages, countdown, sticky RSVP bar). **Owner-confirmed 2026-08-29 — not yet built; rediscovered and logged 2026-09-05, see MEMORY.md.** Full spec in §15. |

---

### P2 — Nice to Have (Post-Launch)

| ID | Feature | Description |
|---|---|---|
| P2-01 | Accommodation Section | Admin-editable section listing nearby hotels for outstation guests (name, distance, booking link). |
| P2-02 | FAQ Page | Admin-editable FAQ section for common guest questions. |
| P2-03 | Scheduled Message Campaigns | Admin sets a date/time for a reminder message to auto-send to all pending guests. |
| P2-04 | ~~Guest WhatsApp Reply Tracking~~ | **Removed 2026-09-05 — not feasible.** Reply tracking needs a WhatsApp Business API (Twilio) webhook; the `wa.me` link approach has no API access to guest replies. No path to implementation as long as Twilio stays off the stack (decided against for cost, 2026-09-05). |
| P2-05 | Multi-language Support | Support for Sinhala language option for guests. |

---

## 5. Out of Scope

The following are explicitly NOT being built:

- Online gift registry or payment integration
- Live streaming of the wedding ceremony
- Photo booth or live photo upload by guests
- Google Sheets / Airtable integration
- Native mobile app (iOS or Android)
- Public-facing RSVP without code/name verification (open RSVPs)
- Automated RSVP reminders on a schedule (P2 — manual sends only at launch)
- Multi-language support at launch (Sinhala — P2 only)
- Social media sharing features
- Video uploads or video gallery
- Any payment or e-commerce functionality
- Third-party wedding planning integrations (venue booking, catering APIs)
- Print-ready invitation generation (couple handles physical cards themselves)

---

## 6. Technical Constraints & Assumptions

### Stack (Non-Negotiable)
```
Frontend:      Next.js 14 (App Router, TypeScript)
Database:      Supabase (Postgres + Auth + Storage)
Hosting:       Vercel (free tier sufficient for ~350 guests)
WhatsApp:      wa.me deep link (admin-initiated, manual send — no API account, no per-message cost)
SMS:           Not supported (dropped along with Twilio, decided against 2026-09-05)
Email:         Resend (free tier: 3,000 emails/month)
File Storage:  Supabase Storage (invitation templates, venue images, gallery photos)
```

### Constraints
- **Budget:** Near-zero running cost. All services on free tiers where possible.
- **Guest scale:** ~350 family units. Not expected to exceed 500 total individual RSVPs.
- **Timeline:** 35 days to production. No scope creep permitted until after launch.
- **Admin accounts:** Two separate accounts (bride and groom). Each has independent email, password, session. No shared admin account. Auth via environment variables: `BRIDE_EMAIL`, `BRIDE_PASSWORD_HASH`, `GROOM_EMAIL`, `GROOM_PASSWORD_HASH`. (**Added 2026-09-20** — originally scoped as one account; multi-admin added per Grill Me session.)
- **Invitation personalization:** Name overlay is DOM/CSS only — no server-side image generation. Admin configures overlay position/font/size via theme editor.
- **Physical cards:** Couple prints and distributes physical cards manually. Website generates unique codes only.
- **WhatsApp API:** No Twilio/WhatsApp Business API (decided against 2026-09-05 — costs money). Messaging uses `wa.me` deep links instead: no template pre-approval needed, but every send requires the admin to manually press Send inside WhatsApp — no bulk auto-send is possible.
- **No family unit grouping:** Each family unit gets exactly one unique code. They RSVP for their whole family under that one code.
- **Relationship categories:** Set by admin only (not guest-selectable). Options: Relations, Colleagues, Neighbours, Friends.
- **Guest soft delete:** Deleting a guest in admin performs a soft delete. RSVP data is preserved in the database.
- **Content updates:** All content (events, story, gallery, theme, sections) is managed via admin panel post-launch. No developer involvement required after handoff.

### Assumptions
- Couple has a Resend account (or will create one) for email
- Invitation template image (JPG/PNG) will be provided by a third-party designer and uploaded by admin
- Theme colors, fonts, and patterns are not finalized at launch — admin can change them at any time
- Wedding events (ceremony, reception) details will be entered by admin once finalized
- Google Maps links for venues will be standard `https://maps.google.com/?q=` URLs
- Website URL will be a custom domain (e.g., `amandi-tharindu.com`) — domain purchase is outside project scope

---

## 7. Database Schema

```sql
-- Guests (one record per family unit / invited party)
guests (
  id uuid PRIMARY KEY,
  code text NOT NULL,                  -- e.g., SILVA-001, auto-generated
  name text NOT NULL,                  -- Primary contact name
  relationship text NOT NULL,          -- Relations | Colleagues | Neighbours | Friends
  assigned_to_party text NOT NULL DEFAULT 'bride',  -- bride | groom (2026-09-20)
  slot_count integer NOT NULL,         -- Max participants allowed
  whatsapp_number text,                -- Captured on first visit (optional)
  email text,
  has_visited boolean DEFAULT false,
  rsvp_status text DEFAULT 'pending',  -- pending | accepted | declined
  is_deleted boolean DEFAULT false,    -- Soft delete
  created_at timestamptz DEFAULT now(),
  UNIQUE (code, assigned_to_party)     -- One family invited by only one party
)

-- RSVP Responses
rsvp_responses (
  id uuid PRIMARY KEY,
  guest_id uuid REFERENCES guests(id),
  attending boolean NOT NULL,
  participant_names text[],            -- Array of names, max = slot_count
  submitted_at timestamptz,
  updated_at timestamptz
)

-- Wedding Events (ceremony, reception, etc.)
events (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  event_date date NOT NULL,
  event_time time NOT NULL,
  venue_name text NOT NULL,
  venue_address text NOT NULL,
  google_maps_url text,
  venue_image_url text,
  icon text,                           -- Icon identifier for UI
  display_order integer DEFAULT 0
)

-- Story Timeline Milestones
story_milestones (
  id uuid PRIMARY KEY,
  title text NOT NULL,
  milestone_date date,
  description text,
  photo_url text,
  display_order integer DEFAULT 0
)

-- Childhood Photos (for slideshows)
childhood_photos (
  id uuid PRIMARY KEY,
  person text NOT NULL,                -- bride | groom
  photo_url text NOT NULL,
  caption text,
  display_order integer DEFAULT 0
)

-- Gallery Photos
gallery_photos (
  id uuid PRIMARY KEY,
  photo_url text NOT NULL,
  caption text,
  display_order integer DEFAULT 0
)

-- Guest Wishes
wishes (
  id uuid PRIMARY KEY,
  guest_id uuid REFERENCES guests(id),
  guest_name text NOT NULL,
  message text NOT NULL,
  is_approved boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
)

-- Message Templates
message_templates (
  id uuid PRIMARY KEY,
  name text NOT NULL,                  -- initial_invite | reminder_1 | reminder_2 | thank_you
  body text NOT NULL,                  -- With placeholders: [Name], [Code], [Link], [Date], [Venue]
  channel text NOT NULL                -- whatsapp | sms | email
)

-- Message Logs
message_logs (
  id uuid PRIMARY KEY,
  guest_id uuid REFERENCES guests(id),
  template_id uuid REFERENCES message_templates(id),
  channel text NOT NULL,
  sent_at timestamptz,
  status text NOT NULL                 -- sent | failed | pending
)

-- Message Event Tracking (2026-09-20)
message_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id uuid NOT NULL REFERENCES guests(id),
  event_name text NOT NULL,            -- e.g., "RSVP Reminder", "Thank You", "Table Details", "Final Reminder"
  sent_by_party text NOT NULL,         -- bride | groom
  sent_at timestamptz DEFAULT now(),
  is_completed boolean DEFAULT false
)

-- Global Theme Settings (single row)
theme_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_color text DEFAULT '#B8860B',
  secondary_color text DEFAULT '#FFF8DC',
  accent_color text DEFAULT '#8B0000',
  font_family text DEFAULT 'Cormorant Garamond',
  font_style text DEFAULT 'italic',
  hero_image_url text,
  invitation_template_url text,
  invitation_name_top text DEFAULT '45%',       -- CSS top % for name overlay
  invitation_name_left text DEFAULT '50%',      -- CSS left % for name overlay
  invitation_name_font_size text DEFAULT '2rem',
  invitation_name_color text DEFAULT '#5C3317',
  couple_names text DEFAULT 'Amandi & Tharindu',
  wedding_date date DEFAULT '2026-12-14',
  venue_name text,
  venue_address text,
  patterns text,
  custom_css text
)

-- Custom Site Sections
site_sections (
  id uuid PRIMARY KEY,
  page text NOT NULL,                  -- home | our-story | celebration | gallery | wishes
  section_type text NOT NULL,          -- text | image | gallery | custom
  title text,
  content text,
  display_order integer DEFAULT 0,
  is_visible boolean DEFAULT true
)
```

---

## 8. Site Structure & Routing

```
PUBLIC ROUTES
/                          → Home (countdown, couple names, hero, CTA)
/our-story                 → Story timeline + childhood slideshows
/the-celebration           → Event cards with venue details + Google Maps
/gallery                   → Photo gallery
/invitation                → Code/name entry → personalized invitation + RSVP
/wishes                    → Guest wish wall (approved only)

ADMIN ROUTES (all protected by Supabase Auth session)
/admin                     → Login
/admin/dashboard           → RSVP stats, headcount, charts, CSV export
/admin/guests              → Guest CRUD, code generation, RSVP status view
/admin/messages            → Messaging center (template send + logs)
/admin/events              → Celebration event management
/admin/story               → Timeline milestones + childhood photo management
/admin/gallery             → Couple photo management
/admin/wishes              → Wish approval/moderation
/admin/theme               → Global theme editor
/admin/sections            → Custom section manager
```

---

## 9. Acceptance Criteria for P0 Features

### P0-01 — Guest Login via Code or Name
- [ ] Guest enters code → exact match found → session created → redirected to `/invitation`
- [ ] Guest enters name → exact match → session created → redirected to `/invitation`
- [ ] Guest enters name → multiple matches → UI shows list of matches → guest selects → session created
- [ ] Guest enters invalid code or unrecognised name → friendly error shown → no session created
- [ ] Session persists across page navigation (sticky bar works across all pages)
- [ ] Soft-deleted guests cannot log in

### P0-02 — Personalized Digital Invitation
- [ ] Admin uploads a base invitation image via `/admin/theme`
- [ ] Image stored in Supabase Storage, URL saved in `theme_settings`
- [ ] On `/invitation/[code]`, base image renders as a background or full-width element
- [ ] Guest's name overlaid via absolute-positioned DOM element on top of the image
- [ ] Overlay position (top%, left%), font size, font family, and color are configurable by admin
- [ ] Changes to overlay config in admin panel reflect on invitation page without code changes
- [ ] Works correctly on mobile screens

### P0-03 — RSVP Form — Accept
- [ ] Accept button in sticky bar or invitation page opens RSVP modal/section
- [ ] Form shows: participant count selector (1 to slot_count max), participant name fields (one per count), WhatsApp field (pre-filled if already captured)
- [ ] Cannot submit more participants than admin-assigned slot count
- [ ] On submit: `rsvp_responses` row created/updated, `guests.rsvp_status` set to `accepted`
- [ ] Confirmation message shown to guest on success
- [ ] Sticky RSVP bar disappears after successful submission

### P0-04 — RSVP Form — Decline
- [ ] Decline button triggers confirmation step ("Are you sure?")
- [ ] On confirm: `rsvp_responses` created with `attending = false`, `guests.rsvp_status` set to `declined`
- [ ] Warm message displayed: acknowledges decision graciously, thanks guest for responding
- [ ] Sticky RSVP bar disappears after decline
- [ ] No participant name fields shown for declined RSVPs

### P0-05 — RSVP Change / Update
- [ ] After accepting or declining, guest sees "Change your response" link on `/invitation/[code]`
- [ ] Clicking re-opens the RSVP flow (accept or decline)
- [ ] Previous `rsvp_responses` record is updated (not duplicated), `updated_at` refreshed
- [ ] `guests.rsvp_status` updated accordingly
- [ ] New confirmation/thank-you message auto-sent if changed to accepted
- [ ] Sticky bar does NOT reappear after RSVP change (guest has responded)

### P0-06 — Sticky RSVP Bar
- [ ] Bar is NOT visible to guests who are not logged in
- [ ] Bar appears at bottom of every page immediately after guest logs in (if `rsvp_status = pending`)
- [ ] Bar text: "Amandi & Tharindu are waiting for your response 💍 — Will you join us?"
- [ ] Bar has two buttons: Accept (green) and Decline (muted/grey)
- [ ] Bar does not block scrollable content (padding applied to page bottom)
- [ ] Bar disappears permanently once guest submits any RSVP (accept or decline)
- [ ] "Change response" link on Invitation page is separate from the bar

### P0-07 — Admin Guest Management
- [ ] Admin can add a guest: name (required), relationship (dropdown), slot_count (number) → code auto-generated
- [x] Generated code format (changed 2026-09-03, per explicit request): `[CATEGORY]-[FIRST_NAME]-[random-3-digits]` e.g., `NEI-RU-628` (Neighbours, Ruwan, random). Replaces the originally specified `[SURNAME]-[3-digit-sequence]` (e.g. `SILVA-001`), which was sequential per surname and easy to enumerate. See MEMORY.md 2026-09-03 for the full reasoning. Relationship categories are now configurable via `GUEST_CATEGORIES` (src/admin/categories.js) rather than fixed to the four listed in P0-07's dropdown.
- [ ] Admin can edit any guest field (name, relationship, slot count)
- [ ] Admin can soft-delete a guest (hidden from guest-facing site, preserved in DB)
- [ ] Guest list shows: name, code, relationship, slot count, RSVP status, WhatsApp number, last updated
- [ ] Admin can filter by: RSVP status (all/pending/accepted/declined), relationship group
- [ ] Admin can search guests by name or code

### P0-08 — Admin RSVP Dashboard
- [ ] Dashboard shows: Total Invited, Total Accepted (families), Total Accepted (individual headcount), Total Declined, Total Pending
- [ ] Visual chart (bar or pie) of RSVP breakdown
- [ ] "Export CSV" button downloads full guest list with RSVP status and participant names
- [ ] Data is real-time (no manual refresh needed)

### P0-09 — Admin Auth
- [ ] `/admin/*` routes return 401/redirect to `/admin` if no valid session
- [ ] Admin logs in with email + password via Supabase Auth
- [ ] "Forgot password" link triggers Supabase password reset email
- [ ] Session persists across browser tabs
- [ ] Admin can log out

### P0-10 — WhatsApp Number Capture
- [ ] On first visit (after code/name login), a modal or inline prompt asks for WhatsApp number
- [ ] Field is optional — guest can skip
- [ ] If entered, stored in `guests.whatsapp_number`
- [ ] Prompt does NOT appear on subsequent visits if number already stored
- [ ] Prompt does NOT appear if guest has already RSVPed (show on first login before RSVP only)

---

## 10. Edge Cases & Failure Modes

### Edge Cases
| Scenario | Expected Behaviour |
|---|---|
| Guest enters wrong code/name | Friendly error: "We couldn't find your invitation. Please check the code on your card." |
| Duplicate guest names in DB | Show list of matches with relationship shown; guest selects correct one |
| Guest submits more participants than slot allows | Frontend caps the form; backend validates and rejects if exceeded |
| Guest RSVPs, then visits again | Shows current RSVP status + "Change response" option; no duplicate DB entry |
| Guest skips WhatsApp number | RSVP still works; excluded from WhatsApp campaigns; can add number later from invitation page |
| Admin deletes a guest who already RSVPed | Soft delete; guest cannot log in; RSVP data preserved in `rsvp_responses` |
| Admin uploads wrong invitation template | Re-upload via `/admin/theme`; URL replaced in `theme_settings` instantly |
| Guest changes RSVP from accepted to declined | `rsvp_responses.attending` updated to false; headcount adjusted in dashboard |
| Two guests submit simultaneously | Supabase handles concurrent writes; `updated_at` timestamp resolves latest state |
| Wish submitted by guest | Held for admin approval; not publicly visible until approved |

### Failure Modes & Rollback
| Failure | Recovery Strategy |
|---|---|
| Supabase service outage | Static pages (Home, Story, Celebration, Gallery) continue to serve via Vercel CDN. RSVP form shows "We'll be right back" message. No data loss. |
| wa.me link fails to open (e.g. WhatsApp not installed on the admin's device) | Admin sees an inline error; message text stays available to copy and send another way. No server-side retry needed since no server-side send occurs. |
| Resend email API failure | Message status logged as `failed` in `message_logs`; retry available in admin. |
| Vercel deployment failure | Vercel automatically preserves last successful deployment. Instant rollback available from Vercel dashboard. |
| Theme broken by bad CSS/color input | "Reset to defaults" button in `/admin/theme` restores `theme_settings` to defaults. |
| Admin locked out | Supabase Auth "Forgot password" sends reset email. No secondary admin account needed. |
| Invitation image upload fails | Error shown in admin with file size/format guidance. Previous template URL unchanged. |

---

## 11. Non-Functional Requirements

- **Performance:** Lighthouse score ≥ 85 on mobile. Images lazy-loaded. Next.js image optimization enabled.
- **Security:** All admin routes protected by Supabase RLS policies + Next.js middleware. Guest sessions are read-only (cannot access other guest data). No sensitive data (codes, WhatsApp numbers) exposed in client-side JS bundles.
- **Accessibility:** WCAG 2.1 AA compliance for all guest-facing pages. Proper alt text, keyboard navigation, sufficient color contrast.
- **SEO:** Public pages (Home, Our Story, Celebration, Gallery) have proper meta tags. Invitation/RSVP pages are noindex.
- **Mobile-first:** Designed mobile-first. All breakpoints: 320px, 768px, 1024px, 1440px.
- **Browser support:** Chrome, Safari, Firefox — latest 2 versions. Samsung Internet (common in Sri Lanka).

---

## 12. Message Template Defaults

These are pre-seeded into `message_templates` on first deploy:

**Initial Invite (WhatsApp/SMS)**
```
Dear [Name], you are cordially invited to the wedding of Amandi & Tharindu on [Date]. 
Please view your personal invitation and RSVP at [Link] using your code: [Code]. 
We look forward to celebrating with you! 💍
```

**First Reminder (WhatsApp/SMS)**
```
Dear [Name], this is a gentle reminder to RSVP for Amandi & Tharindu's wedding on [Date]. 
Your personal invitation: [Link] (Code: [Code]). 
We'd love to know if you can join us! 🎊
```

**Final Reminder (WhatsApp/SMS)**
```
Dear [Name], we're finalising our guest list for our wedding on [Date]. 
Could you please confirm your attendance at [Link]? 
Thank you so much — Amandi & Tharindu 💛
```

**Thank You After RSVP (WhatsApp/SMS)**
```
Dear [Name], thank you so much for confirming your attendance! 
We can't wait to celebrate with you on [Date] at [Venue]. 
With love, Amandi & Tharindu 💍🎊
```

---

## 13. Folder Structure (Next.js 14 App Router)

```
/
├── app/
│   ├── page.tsx                    # Home
│   ├── our-story/page.tsx
│   ├── the-celebration/page.tsx
│   ├── gallery/page.tsx
│   ├── invitation/page.tsx         # Code/name entry
│   ├── invitation/[code]/page.tsx  # Personalized invitation + RSVP
│   ├── wishes/page.tsx
│   └── admin/
│       ├── page.tsx                # Admin login
│       ├── dashboard/page.tsx
│       ├── guests/page.tsx
│       ├── messages/page.tsx
│       ├── events/page.tsx
│       ├── story/page.tsx
│       ├── gallery/page.tsx
│       ├── wishes/page.tsx
│       ├── theme/page.tsx
│       └── sections/page.tsx
├── components/
│   ├── guest/                      # StickyRsvpBar, InvitationCard, RsvpModal, WishForm
│   ├── admin/                      # GuestTable, MessageComposer, ThemeEditor, etc.
│   ├── public/                     # Countdown, EventCard, StoryTimeline, Gallery, etc.
│   └── ui/                         # Shared UI primitives
├── lib/
│   ├── supabase/                   # Client, server, middleware
│   ├── twilio/                     # WhatsApp + SMS send functions
│   ├── resend/                     # Email send functions
│   └── utils/                      # Code generator, placeholder replacer, etc.
├── middleware.ts                    # Protect /admin/* routes
└── supabase/
    └── migrations/                 # All DB migration SQL files
```

---

## 14. Table Planning & Seating Management (Proposed — Added 2026-09-03)

> Status: Not yet built — documentation only, so implementation can start later without re-deriving the requirement. See `TASKS.md` for the backlog entry and recommended Claude model.

### Problem
A Guest record represents one family unit under a single InvitationCode, but the people who actually attend span generations — grandparents, parents, young adults, and children. Today `rsvp_responses.participant_names` is a flat array of names with no per-person attributes, so the Admin cannot tell who is a child versus an elder, and has no way to seat individual attendees rather than whole family units.

### Requirement
1. **Guest-side — per-participant categorization at RSVP.** When a Guest accepts and enters participant names (already capped at `slot_count`, per P0-03), each name must now also get an Age Category selected from a small fixed set (e.g., Elder, Adult, Youth, Child), so the headcount-matching participant list captures *who* is coming, not just how many.
2. **Admin-side — table planning across families.** The Admin needs a seating/table-planning view where individual Participants (not whole Guest family units) can be assigned to a numbered Table. The Admin should be able to filter/sort participants by Age Category and by the Guest's RelationshipType (Relations/Colleagues/Neighbours/Friends), so that, e.g., elders from different families can be grouped at one table and children from different families at another — mirroring how seating is actually planned.
3. Tables have a capacity; the Admin should see remaining seats per table while assigning.

### Proposed Schema Changes
```sql
-- Replaces the flat rsvp_responses.participant_names array with structured rows.
-- Migration must preserve existing participant_names data (backfill into participants,
-- default age_category to 'adult' since no historical data distinguishes it) — HITL required.
participants (
  id uuid PRIMARY KEY,
  rsvp_response_id uuid REFERENCES rsvp_responses(id) ON DELETE CASCADE,
  guest_id uuid REFERENCES guests(id),        -- denormalized for fast table-planning queries
  name text NOT NULL,
  age_category text NOT NULL DEFAULT 'adult', -- elder | adult | youth | child
  table_id uuid REFERENCES seating_tables(id),
  created_at timestamptz DEFAULT now()
)

seating_tables (
  id uuid PRIMARY KEY,
  label text NOT NULL,                        -- e.g., "Table 1", admin-chosen
  capacity integer NOT NULL,
  notes text,
  display_order integer DEFAULT 0
)
```

### Acceptance Criteria (draft — refine before implementation)
- [ ] RSVP accept form: each participant name field has an adjacent Age Category selector; all names+categories submit together, still capped at `slot_count`.
- [ ] Existing accepted RSVPs (participant_names array, no category) are backfilled into `participants` with `age_category = 'adult'` and remain editable by the Guest afterwards.
- [ ] New admin page `/admin/tables`: list of Tables (create/edit/delete, set label/capacity), and an unassigned-participants pool filterable by Age Category and RelationshipType.
- [ ] Admin can assign/reassign a Participant to a Table; assignment persists immediately; a Table cannot exceed its capacity (UI blocks over-assignment, or warns clearly).
- [ ] Dashboard/CSV export (P0-08) gains an optional per-participant view (name, age category, table) alongside the existing per-family-unit view.
- [ ] Works on mobile (Admin may plan tables from a phone at the venue).

### Open Questions (resolve before implementation)
- Exact Age Category labels/count (Elder/Adult/Youth/Child vs. a numeric age input?) — decide with the couple.
- Should Table assignment happen automatically (suggested groupings) or purely manual drag/select? MVP should be manual only.
- Does this replace or sit alongside the existing `rsvp_responses.participant_names text[]` column? (Proposal above replaces it via migration; the alternative — keep the array and add a parallel `participants` table — is more duplication, so avoid unless a strong reason emerges during design.)

---

## 15. Pre-Login Site Gate & Invitation Reveal (Owner-confirmed 2026-08-29; open questions resolved 2026-09-10 — see Grill Me session below)

> Status: Owner-confirmed during a UI/UX "Grill Me" session on 2026-08-29, documented at the
> time in `docs/WEDDING_UI_UX_SPEC.md` §4 ("Site States") and §6 ("Envelope Animation"), and
> in `docs/MEMORY.md`'s 2026-08-29 entry. It was never carried into this PRD or `TASKS.md`
> when decided, so no session ever picked it up, and the site was built ungated instead —
> today every public page (Home, Our Story, Celebration, Gallery, Wishes) is visible to any
> visitor with no code required. Rediscovered 2026-09-05 when the user asked whether this
> feature existed; logged here and in `TASKS.md` so it has a real backlog entry this time.
> See `TASKS.md` for the recommended Claude model (not yet confirmed with the user).

### Problem
Guests currently browse the full public site before ever entering their invitation code. The owner's confirmed UX intent is a single cinematic "reveal": a guest should see nothing of the site until their code is entered, so their first real content is the personalized invitation itself, reached through a deliberate sequence rather than a login form followed by ordinary browsing.

### Requirement
1. **Pre-login gate (State 1).** For an unauthenticated visitor, every currently-public route (`/`, `/our-story`, `/the-celebration`, `/gallery`, `/wishes`) instead shows one full-screen landing state: no navigation, no footer, no page content, **no countdown**. Just the couple's names (staggered fade-in), a thin gold divider drawing in beneath them, and one input — "Enter your invitation code" (Great Vibes-styled placeholder example, e.g. "SILVA-001"). An invalid code shows an inline error below the field; no page reload.
2. **Post-login unlock (State 2).** Once a valid guest session exists, the full site unlocks exactly as it behaves today — nav, all public pages (countdown included, per P1-01), sticky RSVP bar, invitation page.
3. **Invitation reveal animation.** On successful login, before the invitation page renders, play a ~2s envelope-opening sequence: a sealed envelope graphic (ivory body, antique-gold border, burgundy wax seal) fills ~80% of viewport width → flap lifts (~0.8s) → invitation card slides out (~0.6s) → envelope fades → card scales to fill the viewport. Falls back to a styled HTML/CSS card in the same palette if no invitation template image is set.

### Open Questions (resolve before implementation)
- **Gating vs. shareability:** locking every public page behind a code makes them unindexable and unshareable (no link previews, no browsing before a guest has their card in hand). The site being built and shipped ungated may have been a deliberate later call, not just an oversight — confirm current intent with the user before building, rather than assuming the 2026-08-29 decision still stands as-is.
- **Code-only vs. name login:** the 2026-08-29 spec's other confirmed decisions (not built either) describe removing name-based login entirely in favor of QR-code-only entry. Today's actual login flow supports both code and name, including ambiguous-name recovery (Phase 2, Slices 2–3, still in active use). Decide whether this gate coexists with name login or requires removing it — a real behavior change for existing guests, not just a visual one.
- **Mechanism:** gate via a `middleware.ts`/`proxy.ts`-level redirect keyed on the guest session cookie, applied across the existing `app/(public)/` route group, vs. per-page checks — an architecture decision affecting every public route, not purely a UI change.

### Grill Me session — 2026-09-10 (owner answers; these supersede the open questions above)
| Question | Owner's answer |
|---|---|
| Lock the whole public site behind the code? | **Yes — show only the couple's names; everything else is locked.** "Locked" is to look like moving, faded, blurred content in the selected theme's colours, not a blank page. |
| Blurred real pages, or look-alike shapes? | **Look-alike shapes.** Blurred, slowly drifting shapes that resemble page sections (photo blocks, text lines, cards). Nothing real is sent to the browser, so nothing can be read out of the page source. (Blurred *real* pages were offered and declined: CSS blur hides nothing from browser developer tools.) |
| Name-based login? | **Remove it.** Code only. Name login let anyone who knows a guest's name — or a common surname — in, which would make the gate cosmetic. A guest who has lost their code asks the couple, who resend it from the admin panel. |
| What does the WhatsApp invitation link (`/invitation/CODE`) do? | **Opens the gate; the guest types the code themselves.** No auto-login from the link, no pre-filled field. |
| Envelope reveal after a correct code? | **Yes**, as specified in requirement 3. |
| Mechanism (engineering call, not an owner question) | A `proxy.ts` check on the signed `guest_session` cookie, rewriting every gated path to one gate route. A check in `app/(public)/layout.tsx` was rejected: per `node_modules/next/dist/docs/01-app/02-guides/authentication.md` ("Layouts and auth checks"), a layout does not stop a page's content from being rendered into the RSC payload. |

Consequences recorded so they are not rediscovered later:
- `/login` stops being a page. Old links to it land on the gate (signed out) or the guest's own invitation (signed in).
- The WhatsApp `reminder_2` template contains `[Link]` but not `[Code]` (see `migrations/005_create_messaging.sql`). Since the link no longer signs anyone in, a guest without their printed card who receives only that message cannot get past the gate. **Add `[Code]` to that template before sending it.**
- The legacy Express prototype (`src/server.js`) keeps its name login; it is not production and is only used by the test suite.

### Acceptance Criteria (updated 2026-09-10)
- [ ] A signed-out visit to any guest-facing route (`/`, `/our-story`, `/the-celebration`, `/gallery`, `/wishes`, `/invitation/*`, `/login`) renders only the gate: the couple's names, a gold divider, one code field, and a blurred look-alike background drifting in the theme's colours — no nav, no footer, no countdown, no page content anywhere in the HTML.
- [ ] `/admin/*`, `/api/*`, fonts and Next.js assets are not gated.
- [ ] Codes are matched case-insensitively (guests may type `silva-001`).
- [ ] A wrong code shows an inline error without a page reload; the existing 10-attempts-per-10-minutes limit applies, with its own message.
- [ ] Name login is rejected by `/api/guest/login`.
- [ ] A correct code plays the ~2s envelope reveal, then opens that guest's invitation page. The card uses the Theme Editor's invitation template image with the guest's name placed where the theme says, or a styled card in the theme colours if no template is set. With reduced motion switched on in the device settings, the animation is skipped.
- [ ] The sign-in lasts `GUEST_SESSION_TTL_DAYS` (default 30) instead of ending when the browser closes.
- [ ] Once signed in, every public page and the sticky RSVP bar behave as before.
- [ ] A signed-in guest who opens another guest's `/invitation/CODE` is sent to their own invitation instead.
- [ ] `/api/guest/rsvp` only accepts an RSVP for the signed-in guest. (Found 2026-09-10: it previously accepted any code from anyone, and had no attempt limit, so it could be used both to overwrite RSVPs and to test codes — a way around the gate and the login limit.)

---

## 16. Table Arrangement Dashboard & Probable Attendance (Owner-confirmed 2026-09-05 — Not Yet Built)

> Status: Scoped via a "Grill Me" session on 2026-09-05. Builds additively on the whole-Guest
> SeatingTable model actually shipped for P1-14 (see `SeatingTable`'s note in
> `UBIQUITOUS_LANGUAGE.md` — assigns whole Guests to seats, not individual Participants; the
> per-Participant/AgeCategory vision in §14 above is still unbuilt and unaffected by this).
> See `TASKS.md` (P1-16) for the recommended Claude model.

### Problem
`/admin/table-arrangement` today only shows per-table seat-fill counts ("7/10 filled"). It has
no RSVP-funnel view, so the Admin cannot see at a glance how many Guests still need a seat. Worse,
`listUnassignedGuests()` only returns Guests with `rsvp_status = 'accepted'` — a Guest who
declined or never responded cannot be selected in the seat-assignment dropdown at all, even
though weddings routinely have declined-RSVP or no-response Guests show up anyway, and the Admin
needs some way to plan table capacity for that possibility ahead of time.

### Requirement
1. **Headline dashboard** at the top of `/admin/table-arrangement`, computed from confirmed data
   only (mirrors the existing RSVP dashboard's `computeRsvpStats` pattern at `/admin/dashboard`,
   but scoped to seating rather than headcount):
   - **RSVP Accepted** — count of active (`is_deleted = false`) Guests with `rsvp_status = 'accepted'`.
   - **Table Arranged** — count of those Accepted Guests currently occupying a seat.
   - **BalanceToArrange** — Accepted minus Table Arranged (already computed today as
     `listUnassignedGuests()`'s length; this just surfaces it as a labeled stat).
   - **RSVP Not Accepted** — count of active Guests with `rsvp_status` in `declined` or `pending`,
     shown as one headline number with the two sub-counts underneath.
2. **Probable attendance buffer**, nested under the RSVP Not Accepted card, one row per bucket
   (Declined, Pending):
   - Shows the real Guest count in that bucket.
   - An Admin-editable number field — "Estimate likely to attend anyway" — defaulting to 0.
   - Saving a new value resizes that bucket's pool of `ProbableAttendee` placeholders to match.
     A ProbableAttendee is anonymous — no name, no link to any real Guest record — because these
     represent people the Admin cannot yet identify, only expects in aggregate ("just a buffer",
     confirmed 2026-09-05).
   - Shows how many of that bucket's ProbableAttendees are already seated vs. still unseated.
3. **Seat assignment** on an open seat offers two option groups in the picker: real unseated
   Accepted Guests (as today) and unseated ProbableAttendee placeholders, grouped and labeled by
   bucket (e.g. "Probable (Declined) #1").
4. **Shrinking a bucket's estimate** below its currently-seated ProbableAttendee count is
   rejected with a clear error — the Admin must unassign seats first, mirroring the existing
   `GUEST_ALREADY_SEATED`-style error handling in `tableArrangementRepo.js`.
5. **Export** (`buildTableArrangementExport`) includes ProbableAttendee-occupied seats using the
   same anonymous placeholder label in the Guest Name column — the Admin's printed entrance list
   is produced manually from this download; no separate printed-list feature is needed.
6. **`rsvp_status` is never overwritten by this feature.** A Guest's true Declined/Pending answer
   stays intact forever — ProbableAttendee is a wholly separate, anonymous construct layered on
   top for capacity planning, not a reclassification of any real Guest.

### Proposed Schema Changes
```sql
-- New migration (010), additive only.
CREATE TABLE IF NOT EXISTS probable_attendees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rsvp_bucket text NOT NULL CHECK (rsvp_bucket IN ('declined', 'pending')),
  slot_index integer NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(rsvp_bucket, slot_index)
);

ALTER TABLE table_seats
  ADD COLUMN IF NOT EXISTS probable_attendee_id uuid
    REFERENCES probable_attendees(id) ON DELETE SET NULL;

-- A seat holds at most one occupant, real or placeholder.
ALTER TABLE table_seats
  ADD CONSTRAINT chk_seat_single_occupant
  CHECK (NOT (guest_id IS NOT NULL AND probable_attendee_id IS NOT NULL));

-- Mirrors idx_table_seats_unique_guest: a ProbableAttendee occupies at most one seat.
CREATE UNIQUE INDEX IF NOT EXISTS idx_table_seats_unique_probable_attendee
  ON table_seats(probable_attendee_id)
  WHERE probable_attendee_id IS NOT NULL;
```
Resizing a bucket's estimate is application logic, not a schema feature: raising it inserts new
`probable_attendees` rows (next `slot_index`); lowering it deletes rows for that bucket starting
with unseated ones, and is rejected outright if the reduction would require deleting a seated row.

### Acceptance Criteria (draft — refine before implementation)
- [ ] `/admin/table-arrangement` shows the four headline stats plus the Declined/Pending
      probable-buffer sub-panel described above.
- [ ] Admin can set/change a bucket's estimate; shrinking below its seated count is rejected with
      a clear message, not a silent no-op or a crash.
- [ ] The seat-assignment picker offers both real unseated Accepted Guests and unseated
      ProbableAttendee placeholders, clearly grouped and labeled.
- [ ] A ProbableAttendee can be assigned/unassigned/reassigned exactly like a real Guest, using
      the same concurrency-safe partial-unique-index pattern already proven for `guest_id`.
- [ ] Export includes ProbableAttendee-occupied seats with their placeholder label, never a real
      Guest's name.
- [ ] `rsvp_status` on every Guest is provably untouched by this feature (existing RSVP tests
      still pass unmodified).
- [ ] Migration 010 is additive-only (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) —
      HITL approval required before applying to any database, per standing project policy.

### Open Questions (resolve before implementation)
- Exact placeholder label wording shown in the UI and export (e.g. "Probable (Declined) #1" vs.
  some other phrasing) — cosmetic, but should be decided once rather than churned during coding.
- Should ProbableAttendee resizing be available to both `GroomAdmin` and `BrideAdmin`, or
  `GroomAdmin` (super admin) only? ProbableAttendees aren't partitioned by `invited_by` the way
  Guests are, since they aren't linked to any Guest record — the existing GuestPartition RLS
  model doesn't naturally apply to them.
- Confirm the headline "Table Arranged"/"BalanceToArrange" pair stays strictly Accepted-Guest-only
  (current scope) rather than folding in seated ProbableAttendees — this matches the 2026-09-05
  session's explicit instruction to keep the probable/buffer numbers inside the "RSVP Not
  Accepted" area rather than mixed into the confirmed-Guest stats.

---

## 17. Bride & Groom Homepage Section (Owner-confirmed 2026-09-13 via Grill Me session)

> Status: Built 2026-09-13 — see TASKS.md Phase 6 for the implementation writeup.

### Problem
Phase 6's single-page homepage redesign (§ "Phase 6" in TASKS.md, reference: a Dribbble-style pitch screenshot) called for a "Bride & Groom / Family Details" section with individual portraits/bios, but the backlog item left three things undecided: who it covers, where the admin manages it, and what fields each profile needs.

### Grill Me session — 2026-09-13 (owner answers)
- **Scope:** Bride & Groom only — not parents or wider family. Two profiles, side by side.
- **Admin UI:** A new field group on the existing `/admin/theme` page (Theme Editor), not a
  dedicated new admin page — reuses the already-shipped `ImageUploadField`/Vercel Blob pattern
  exactly as the Hero Photo field did, no new nav item.
- **Fields per profile:** Name, photo, and a short bio only — no role/title label (unnecessary
  with just two fixed profiles) and no display-order field (only two profiles, fixed order:
  bride then groom).

### Requirement
1. `theme_settings` (single-row, admin-wide settings — same table as colors/fonts/hero image)
   gains six new optional fields: `brideName`/`bridePhotoUrl`/`brideBio` and
   `groomName`/`groomPhotoUrl`/`groomBio`. All optional — an unfilled field simply doesn't
   render, same convention as `heroImageUrl`.
2. Admin: a "Bride & Groom" section on `/admin/theme`, two sub-forms (name text input, photo
   upload via `ImageUploadField`, bio textarea), saved through the existing `PUT /api/admin/theme`
   route — no new route needed.
3. Guest-facing: a new `id="family-details"` section on the homepage, between Our Story and
   Event Details (matching the backlog's stated position), rendering each profile as a card
   (photo, name, bio) using the existing card visual language (`story-card`/`event-card`
   pattern). The section renders only when at least one of `brideName`/`groomName` is set —
   same "don't show an empty heading" rule the FAQ section already established.

### Proposed Schema Changes
```sql
-- Migration 015, additive only.
ALTER TABLE theme_settings
  ADD COLUMN IF NOT EXISTS bride_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS bride_photo_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS bride_bio text DEFAULT '',
  ADD COLUMN IF NOT EXISTS groom_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS groom_photo_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS groom_bio text DEFAULT '';
```

### Acceptance Criteria
- [x] `theme_settings` has six new columns, additive-only migration (015), HITL approval
      required before applying to any database, per standing project policy.
- [x] `/admin/theme` has a "Bride & Groom" section: name/photo/bio for each of two profiles.
- [x] Saving reuses the existing theme save path (`PUT /api/admin/theme`), which already busts
      the static-page cache (`revalidateAllPublicPages()`) — no new sync mechanism needed.
- [x] The homepage renders a `family-details` section with a card per named profile, positioned
      between Our Story and Event Details, and stays hidden entirely when neither name is set.

---

## 18. Homepage Background Image Enhancement (Grill Me session 2026-09-20)

Replace the current solid-color background with a refined, photorealistic image. The admin can upload custom backgrounds and/or select from a curated set. The overlay color adapts dynamically based on the image's dominant color for optimal text contrast.

### Grill Me session — 2026-09-20 (owner answers)

| Question | Answer |
|---|---|
| Scope of "background" | Hero/homepage background (currently solid color) |
| Image source & upload | Both: (1) custom upload, (2) curated set of refined backgrounds |
| Overlay treatment | Vary overlay opacity/color based on image's dominant color for text readability |
| Responsive behavior | Same image scaled down for mobile; prioritize quality over file size optimization |

### Acceptance Criteria
- [ ] `/admin/theme` gains a "Homepage Background" upload field reusing the existing `ImageUploadField`/Vercel Blob pattern
- [ ] Backend extracts the dominant color from uploaded images (via a library like `node-vibrant` or similar)
- [ ] The overlay (`rgba(0,0,0,X)`) opacity/color adjusts based on dominant color: light images get darker overlay, dark images get lighter overlay
- [ ] `.hero-panel--photo` is updated to apply the new background image with adaptive overlay
- [ ] Mobile: image is scaled down but maintains aspect ratio and quality (no aggressive compression)
- [ ] The curated set is configurable via a list in code or admin UI (owner decision on scope)

### Proposed Schema Changes
```sql
-- Migration 020 (proposed), additive only.
ALTER TABLE theme_settings
  ADD COLUMN IF NOT EXISTS background_image_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS background_dominant_color text DEFAULT '';
```

---

## 19. Invitation Page Envelope Animation (Grill Me session 2026-09-20)

A photorealistic 3D envelope animation plays when the guest first views their invitation card. The envelope flips open (showing the flap), then the invitation card slides out. Combines 3D flip + particle burst (confetti/envelope pieces) for visual polish. Full HD quality, canvas-based for realism.

### Grill Me session — 2026-09-20 (owner answers)

| Question | Answer |
|---|---|
| Context & trigger | On the invitation page when guest first views their card |
| Animation style | 3D flip to show open flap, then card slides out. If complexity is high, fallback to flip + particles (no full card slide). |
| Particle system | Both flip + particles; if 3D flip is too complex, simplify to flip + confetti burst. Decide based on implementation complexity. |
| Visual style | Photorealistic (detailed paper texture, shadows, realistic envelope) |
| Mobile behavior | Same animation (no simplification) |
| User control | Auto-play on page load; guest can replay animation on demand |
| Quality target | Full HD level animation, high polish, smooth performance |

### Acceptance Criteria
- [ ] Canvas-based animation (for realism and performance control)
- [ ] Envelope flips open (3D rotation) → flap reveals → invitation card slides out from inside
- [ ] Particle burst on open: confetti/envelope pieces scatter (optional enhancement if flip is simple enough)
- [ ] Auto-plays when guest lands on `/invitation/[code]` page
- [ ] Replay button available below the animation for guests to re-trigger it
- [ ] Photorealistic envelope: paper texture, subtle shadows, burgundy/gold or neutral envelope color (owner decides)
- [ ] Performance: smooth 60fps animation on desktop; acceptable to be 30fps on mobile, but no dropped frames
- [ ] Fallback: if full 3D flip becomes too complex during implementation, pivot to 2D flip + particle burst (simpler, still visually impressive)
- [ ] Full HD quality: crisp, smooth curves, no pixelation or jank

### Technical Considerations
- **Canvas library options:** Babylon.js (3D), Three.js (3D), Lottie (SVG-based, simpler), or custom Canvas API
- **File size:** keep animation data ≤500KB including any textures/sprites
- **Browser compatibility:** ES2020+ minimum (no IE11 support needed)

---

## 20. Table Sides & Common Tables (Grill Me session 2026-09-20)

Every table has a **side** — bride, groom or common. The side is chosen when the table is created, and only people from that side can be seated there. A **Common** table exists for the leftovers: after each side has filled its own tables, the bride-side and groom-side guests who remain (too few to fill a table of their own) sit together at Common tables.

> Status (2026-09-28): built and tested on the in-memory path, committed locally, not pushed — see TASKS.md Action 68 for what is verified and what is not. Migration 023 is written and not applied. Two departures from the text below, both recorded in MEMORY.md: a seat or person from the other side answers **404**, not 403 (Action 73's rule — 403 is used only for removing the other side's person from a Common table, which the admin can see); and the `[TableNumber]` placeholder did not exist before this work, so it was added rather than changed. Part of "What was true before" had already been fixed by Action 73 earlier the same day (the assign route's side check and the invitee picker's side filter).

### What was true before this work (found while preparing the session)
- Tables already carry `assigned_to_party` (migration 022), but it is set from the logged-in admin's session, never chosen in a form, and there is no `common` value.
- **Nothing enforces the side when seating.** The assign route (`.../seats/[seatId]/assign`) never checks it; the "403 for the wrong side" in P1-14H is not built. `listUnassignedInvitees()` and `listUnassignedProbableAttendees()` are not filtered by side, so a bride table can hold groom people today.
- Table numbers are unique per side, so "Table 1" can exist twice, while the guest's invitation page shows only "Table N".

### Grill Me session — 2026-09-20 (owner answers)

| Question | Answer |
|---|---|
| Who decides a table's side at creation? | The form offers **My side** (locked to whoever is logged in) **or Common**. Each admin can create only their own side's tables plus Common tables — the "each admin manages only their own tables" rule (P1-14B) stays. |
| Who can see and seat people at a Common table? | **Both admins see every Common table and who sits there. Each admin seats and removes only their own side's people on it.** Each side's full guest list stays private. |
| When are leftovers handled? | **Anytime**, with a **leftover summary** panel (each side's unseated count, free seats, the combined total and roughly how many Common tables are still needed). No locked "final step". |
| Table numbering | **Separate numbers per side** — bride 1, 2, 3…; groom 1, 2, 3…; Common 1, 2, 3…. |
| Table label for guests and the export | **Table names are required and unique** (e.g. "Rose Table"). Guests see the name; the side stays admin-only. |
| Probable-attendance placeholders (Declined/Pending buffer) | **One shared pool.** Either admin can place a placeholder on their own side's tables or on a Common table. |
| Can a table's side be changed after creation? | **Only while the table is empty.** Once anyone is seated the side is locked. |
| Existing data | **Only test data exists** — no backfill or retagging needed. |

### Assumptions made without asking (owner can overrule)
- A person's side is their party's side (`guests.assigned_to_party`); an invitee inherits it through `guest_id`.
- The table **number** is now shown to guests too (2026-10-27, Action 89): "Table N — Name" per seated person on the invitation, and "Table 5 (Rose)" in the `[TableNumber]` placeholder. The side is still never shown.
- A table name must be unique across the whole venue, compared without regard to capital letters. Existing tables with no name are left alone; the guest page falls back to "Table N" for them.
- The message placeholder `[TableNumber]` fills with the table **name** (the placeholder itself stays, so saved templates keep working).
- Deleting: an admin deletes their own side's tables as today; a Common table can be deleted only while empty (either admin).
- The leftover summary shows **counts only** — never the other side's names.
- The spreadsheet export shows each table's side and name.

### Acceptance Criteria
- [ ] The create-table form asks for a **name** (required), the size, and the side: "My side" or "Common". `POST /api/admin/table-arrangement` refuses a missing name and a duplicate name (400).
- [ ] `GET /api/admin/table-arrangement` returns the admin's own side's tables plus all Common tables, each labelled with its side. The other side's tables are never returned.
- [ ] **The server enforces the seating rule**, not just the picker: a person can be seated only on a table of their own side or a Common table, otherwise 403. A bride admin cannot seat anyone on a groom table or seat a groom person anywhere. Probable placeholders can go only on own-side or Common tables.
- [ ] The unassigned guests and unassigned invitees lists are filtered to the admin's own side (this fixes the current unfiltered invitee list).
- [ ] On a Common table each admin sees everyone seated but can remove only their own side's people.
- [ ] A **leftover summary** panel shows each side's unseated count and free seats, the combined leftover, the free seats on Common tables, and the rough number of Common tables still needed.
- [ ] A table's side can change only while it is empty (own side ↔ Common); a table with anyone seated refuses (409).
- [ ] Table headcount and dashboard stats count each admin's own-side people, including their own people seated at Common tables.
- [ ] The guest's `/invitation/[code]` page shows the table **name** (falling back to "Table N" for an unnamed table); the "with …" line is unchanged.
- [ ] `[TableNumber]` in message templates fills with the table name; the export shows side and name.
- [ ] Tests cover both sides and Common, and every rule is watched failing with the rule removed.

### Proposed Schema Changes
```sql
-- Migration 023 (proposed), additive only. The owner runs `npm run migrate`; push code after it has run.
ALTER TABLE seating_tables
  ADD CONSTRAINT seating_tables_side_check CHECK (assigned_to_party IN ('bride', 'groom', 'common'));

-- Unique table names, ignoring capital letters; tables with no name are exempt.
-- If this fails because two test tables share a name, rename or delete one first.
CREATE UNIQUE INDEX IF NOT EXISTS seating_tables_name_unique
  ON seating_tables (lower(table_name)) WHERE table_name IS NOT NULL;
```
The existing `UNIQUE (table_number, assigned_to_party)` from migration 022 already gives separate numbering per side, and Common becomes a third numbering line with no further change.

---

## 21. Table Arrangement: Sticky Summary Column (Grill Me sessions 2026-10-10, two rounds)

The owner found the top of the Table Arrangement page too tall: the stat cards, Probable attendance, Leftover seating and Add a table all sit above the tables, so the table details need a long scroll. The summary panels move into a left column that stays on screen while the tables scroll on the right. Layout only — no data, route or database change.

### Grill Me session — 2026-10-10 (owner answers)

| Question | Answer |
|---|---|
| Which panels go in the sticky left column? | **All four:** the stats, Leftover seating, Probable attendance and Add a table. |
| How does the column stay compact? | **No font shrinking.** Use a table layout where it helps. |
| Round 2: what does "table version" mean? | **Only the Stats become a table** (rows Accepted / Arranged / Balance / Not Accepted; columns Your Party / Overall). Leftover seating and Probable attendance stay as cards. |
| Add a table form | **Always open** as a compact form (name, size, side, Add). |
| Column taller than the screen | **The column scrolls on its own**, separate from the tables. |
| Phone / narrow window | **The summary becomes one collapsible bar at the top**, closed by default, scrolling away with the page. |
| Top of the page (title, description, hints) | **Left as it is.** The stat cards leaving the top is expected to shorten it; revisit only if it still feels too tall. |

### Acceptance Criteria
- [ ] On a wide screen the page has two columns; the left column is sticky and the tables scroll on the right.
- [ ] The left column holds the Stats table, Leftover seating, Probable attendance (Pending feedback above Declined) and the Add a table form.
- [ ] The Stats panel is one table: rows Accepted, Arranged, Balance, Not Accepted; columns Your Party and Overall. "Side assigned" is shown in that panel's heading. A single-admin view with no Overall data shows only the Your Party column.
- [ ] If the left column is taller than the screen it scrolls on its own, with the sticky offset clearing the admin header.
- [ ] On a narrow screen the same panels sit in one collapsible bar above the tables, closed by default.
- [ ] No behaviour change: every existing action (add table, seat, remove, change side, delete, set estimate) works as before.

---

## 22. Section Tint & Frosted-Glass Panels (Grill Me session 2026-10-11)

The owner re-did the hero photo and chose a new palette (burgundy / champagne / antique gold). The big homepage section panels should now pick up the hero photo's colour automatically and look like frosted glass with a soft shine, so the whole page feels like one design. Theme and styling only — no guest data, route or messaging change.

### Grill Me session — 2026-10-11 (owner answers)

| Question | Answer |
|---|---|
| Where does the tint colour come from? | **A blend of the hero photo and the palette.** 40% photo colour (the stored average, `hero_dominant_color`) + 60% Accent colour. The photo's plain average is a dark brown that would look muddy on light panels, so it is never used alone. |
| What does the "crystal reflection" look like? | **Frosted glass with a soft shine, no movement:** a translucent tinted panel, background blur, a thin bright edge and a faint diagonal light streak. |
| Which parts get it? | **All the big section panels** (Our Story, Family, Gallery, FAQ, Wishes, Event Details). The small cards inside stay plain Surface so text keeps its contrast. The photo hero is untouched. |
| Admin control? | **On/off switch plus a 0-100 strength slider** on the Theme page. |

### Acceptance Criteria
- [ ] The Theme page has a "Section Tint & Glass" switch and a 0-100 strength slider (steps of 5). The slider is greyed out while the switch is off.
- [ ] Switch on: the big section panels show a tint made from the hero photo colour blended with Accent, the frosted-glass blur, a bright edge and a soft diagonal shine. With no hero photo the tint is the Accent colour alone.
- [ ] Strength 0 keeps the glass look with no tint; 100 is the strongest tint. Switch off: the panels look exactly as they did before this feature.
- [ ] The small cards inside panels, the photo hero, header, footer and the admin pages do not change.
- [ ] Changing the hero photo or the palette changes the tint with no other step (read fresh from the saved theme; saving the theme already refreshes the homepage).
- [ ] Devices that ask for reduced transparency get solid panels (no blur).
- [ ] Defaults when nothing is saved yet: on, strength 60.
- [ ] An invalid strength (not a whole number 0-100) is refused with a clear message, never a server error.

### Schema Changes
- Migration `026_add_section_glass.sql`: `theme_settings.section_glass_enabled boolean NOT NULL DEFAULT true` and `section_glass_strength integer NOT NULL DEFAULT 60`.
- **HITL ordering:** the owner applies 026 to the live database **before** the code is merged. Reading is safe without it (defaults apply), but saving the Theme page writes both columns and fails until they exist.

### Round 2 — owner feedback 2026-10-11 (after seeing round 1 live)

Round 1 worked, but the tint read as a faint shadow. The owner asked for the hero photo's **actual colours** to be read automatically and applied to each section, "like crystal", in a well-matched layout. This replaces round 1's single blended tint:

- **Colours:** up to five real colours are read from the hero photo (`src/theme/paletteExtract.js`) when a photo is uploaded, or on demand from the saved photo ("Read colours from my hero photo" on the Theme page). Stored in `theme_settings.hero_palette` (migration 027).
- **Per section:** each big panel gets its own pair of those colours (Our Story, Family, Event Details, Gallery, FAQ, Wishes in a fixed rotation), washed into a crystal look: a colour-to-colour gradient, a bright diagonal sheen and a conic facet catching light in the corner.
- **Readability rule:** every wash is a mix of a photo colour and Surface, lightened until Base text reads on it at 8:1 or better (`src/theme/sectionPalette.js`). A deep wine swatch therefore becomes a pale rose wash, never a dark panel.
- **Slider:** 0-100 now sets how colourful the washes start (before the readability rule pulls dark ones back).
- **No palette yet:** falls back to washes made from the theme's own Accent, Main and hero colours.
- **Migration 027** (`hero_palette text NOT NULL DEFAULT ''`) must be applied by the owner before this code is merged, same rule as 025 and 026.
- **Not asked:** this round was owner feedback, not a new Grill Me. The five-colour count, the section-to-colour rotation, the 8:1 target and the facet styling are the designer's choices (single constants in `src/theme/` and `app/globals.css`).

### Round 3 — 3D depth (Grill Me session 2026-10-11)

After round 2 worked, the owner asked for the sections to feel 3D, in a crystal way, throughout the site.

| Question | Answer |
|---|---|
| What kind of 3D? | **Layered depth, no movement:** panels look like thick crystal slabs stacked on the page (bright top edge, solid thickness edge, layered shadows). No tilt, scroll reveal or animation. |
| How strong? | **Elegant and subtle.** |
| Inner cards? | **Yes, softly raised** (thin bright edge, a little thickness). |
| Devices / motion | **Mostly phones; respect reduced-motion.** Nothing moves, so there is nothing to disable. |

- [ ] Big panels and the photo hero show the slab look; the cards inside them (feature, event, gallery, wish, story, couple, FAQ items) look softly raised.
- [ ] Shadows, edges and highlights only: no colour or layout change, no `transform`, no `animation`.
- [ ] The same "Section tint & glass" switch turns it off; with the switch off the page looks as it did before.
- [ ] No schema change and no new setting.
- Assumed without asking: the exact shadow sizes and thickness (3px), and no overlap between sections (it risked covering text). Single block at the end of `app/globals.css`.

### Assumptions made without asking (owner can overrule)
- (Round 1, superseded by round 2 above for the tint colour) The 40/60 photo-to-Accent split, the blur size and the shine strength were chosen by the designer, not asked. They are single constants in `src/theme/sectionTint.js` and `app/globals.css`.
- The page background's fixed blue glow is replaced by a soft glow of the same tint while the switch is on, so the glass has something to refract.

## 23. Simpler Guest Codes, Renamed Name Field, Custom Groups (Grill Me session 2026-10-19)

Owner request: simplify guest codes, rename the name field, and let the owner add their own groups.

**Decisions**
- **Name field label** in the Admin guest form changes from "Full name" to "Guest person's name / Family's name / Couple name". The stored field is unchanged.
- **Code shape:** 5 characters, no dash. Letter 1 = first letter of the group; letter 2 = first letter of the name; then 3 random digits. Example: Friends + "Nimal Silva" gives `FN482`. Codes stay unique; a clash re-rolls the digits. Guests still type codes in any case (already normalised to upper case).
- **Custom groups:** the guest form's group list keeps Relations, Colleagues, Neighbours, Friends and gets an "Add new group..." option. A new group is saved for next time. No separate manage screen.
- **Old codes:** the owner first chose to replace all existing codes with a one-time "Regenerate all codes" button, then **removed that button the same day (2026-10-19)**: a bulk replace would break any code already sent to a guest, and the owner said codes had not been started. Existing codes keep working; only newly added guests get the 5-character format. If a bulk or per-guest code reset is wanted later, add it as a new, separately approved feature.

**Open points (designer's choice, not asked)**
- Two groups sharing a first letter (Friends/Family) share a letter; the digits keep codes unique.
- A name or group with no letters is refused with a clear message (not a fallback letter).
- **Built 2026-10-19 with no migration:** there is no groups table. The pick-list is the four built-in groups plus any group a guest already carries, so a custom group lives as long as one guest uses it. A group must start with a letter, 30 characters at most.

---

*Document version: 1.0 | Created: August 2026 | Wedding date: Monday, 14 December 2026*
*Couple: Amandi Wijesundara & Tharindu Jayanetti*
*For questions contact the project owner directly — this document is the single source of truth.*

## 24. WhatsApp Link-Preview Photo per Message Level (Grill Me session 2026-10-23)

**Problem.** A message sent through the Message Center shows a plain WhatsApp card: title, one-line description and domain, no picture (the site sets no `og:image`).

**Constraint found.** `wa.me` links carry text only, so a photo cannot be attached to the message. The only automatic route is the link preview card WhatsApp builds from the link's page.

**Owner decisions (2026-10-23):**
1. Method: link preview card, automatic. No clipboard copy.
2. One photo per message level (Main Invitation, RSVP Reminder, Table Details), the same for every guest in that level.
3. A level with no photo sends as today (plain card), with no site-wide default photo.
4. The link in each message gets a short level tag (e.g. `/s/reminder`). The invitation code is still never in the link. Opening it lands on the normal gate.
5. Card title and description are fixed wording per level, written by Claude, not editable in this build.
6. Any photo is accepted and cropped to 1200x630 automatically. Both admins can set it (templates are already shared by both sides).
7. After upload the Message Center shows the crop before anything is sent.
8. Out of scope: send preview mock, editable card text, per-guest photos, site-wide default card.
9. (Added 2026-10-23) Each level's upload area shows a ready-made image prompt for that level, with a Copy button. The admin pastes it into any AI image tool, then uploads the result there. The prompt is filled from live site data (couple names, wedding date, and the level's fixed card wording from decision 5), so it never goes stale. The prompt template is a fixed, saved text per level, not editable in this build. Target size 1200x630; keep text short and inside the centre 80%.

**Known limits.** The gate means WhatsApp can only read the share page, so every guest sees the same card per level and no guest data can leak into it. WhatsApp caches cards: messages already sent keep their old card, and a changed photo may take a while to show.

**Status:** built (commit 2621297), plus decision 9 prompt templates. Model: Sonnet 5 (proposed, unconfirmed).

## 25. Visual Hall Layout (Grill Me session 2026-11-26)

A colour map of the wedding hall on the admin Table Arrangement screen, starting from the hotel's plan (*14TH DECEMBER CAMELIA*).

**Decisions (owner).**
1. The admin enters the number of tables first (1 to 60); the map is then created. Missing table numbers are created as empty Common tables named "Table N" with 10 seats. Existing tables and seated guests are never changed; a lower number deletes nothing.
2. Tables 1 to 26 start where the hotel plan has them; extra tables take free spaces.
3. Areas from the plan start on the map: setyback, photography table, head table (drawing only, no guests), music stage, dancing floor, music table, elevator, 16 small tables, bar counter, entrance and exits.
4. A "Layout settings" pop-up (in "Add a table" and on the map) sets the table count, adds, edits and removes areas, removes empty tables, and resets the map.
5. One shared map. Either admin may move any table or area.
6. Tables show number and name and are coloured Bride, Groom or Common. Pointing at or tapping a table lists who sits there. The other side's own tables show no names.
7. Items move only after "Move items" is pressed, so scrolling on a phone cannot move them by accident. Each move saves itself. Works by mouse, finger or arrow keys.
8. Out of scope: printing, undo, live updates between two screens, anything on guest pages.
9. (Added 2026-11-26) At 100% zoom the whole hall fits the window. A "Large view" button opens the map alone over the whole screen; "Close large view" or Escape returns.
10. (Added 2026-11-26) An unseen grid (20 drawing units): moved items jump to the closest grid point, the starting plan sits on the grid, and "Align everything to the grid" in Layout settings tidies a saved map.
11. (Added 2026-11-26) "Rotate" turns the viewer's picture a quarter turn at a time. It is remembered on that device only; saved positions do not change. Names stay upright and shrink or wrap to fit their shape.
12. (Added 2026-11-26) Holding Space over the map and dragging moves the view, as in Photoshop.
13. (Added 2026-11-26) Every table shows "seats filled / all seats" under it (green when full, placeholders counted). Both admins see these counts for every table, the other side's too; guest names there stay hidden (this widens decision 6, owner's request).

**Status:** built 2026-11-26; needs migration 041 before it is pushed.

## 26. Send Confirmation Pop-up (Grill Me session 2026-12-08)

**Problem.** The admin has to remember to tick a message as sent after coming back from WhatsApp, so ticks get missed.

**Decisions (owner).**
1. Pressing "Open in WhatsApp" or "Copy message" records on that device that a send is waiting for confirmation. No database change; another device does not ask.
2. A full-window "Messaging in progress" animation shows for 3 seconds, then asks whether the message was sent: "Yes, sent" or "Not yet".
3. The question cannot be dismissed without an answer, and returns after a refresh or revisit.
4. "Not yet" closes it, leaves the level unticked, and does not ask again until Open or Copy is pressed again.
5. A message level already ticked is not asked about.
6. Only on the guest list and the Message Center.
7. In the Message Center, "Yes, sent" moves to the next guest; "Not yet" stays.
8. The tick box and the "Mark as sent" button are removed. (Claude's addition, for the owner to confirm: the guest list pop-up keeps a small "Undo tick" link on ticked messages, so a wrong "Yes" can be corrected.)

**Addition (owner, 2026-12-08).**
9. A guest who has fully answered needs no RSVP reminder: it counts as done ("Not needed"), cannot be opened or copied, and is left out of the reminder run. (Claude's reading, for the owner to confirm: "answered" includes people who declined.)
10. The per-guest message pop-up opens on the first message still to send.
11. (Owner approved 2026-12-09) A guest whose whole party declined needs no table number message, handled the same way as the reminder.
