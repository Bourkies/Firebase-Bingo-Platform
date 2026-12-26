# Events Home Page, Site Admin Decoupling, and Spoiler-Safe Previews

The platform now separates **site-level administration** (`#site-admin`), **event discovery** (`#` / `#home`), and **per-event workspaces** (`#event/<eventId>/<route>`), and removes automatic `isSiteAdmin → isEventAdmin` privilege inheritance.

## Considered Options

- **Keep Multi-Event Manager in Designer and `isSiteAdmin` in Users & Roles**: rejected because creating events and granting global permissions inside one event's workspace blurs site vs. event boundaries and forces new event discovery into a small Navbar dropdown.
- **Let Site Admins automatically inherit Event Admin powers inside every event**: rejected for Fair Play — a Site Admin who wants to play in someone else's bingo should experience that event as a regular Player unless explicitly assigned `event_admin` or `event_mod`.
- **Keep `boardImageUrl` on publicly readable `config/main` during Censor Mode**: rejected because tech-savvy players could inspect Firestore traffic to see the uncensored board artwork URL before launch.
- **Use a separate sanitized `board/tiles_censored` doc for Censor Mode**: deferred in favor of protecting `boardImageUrl` in staff-only `config/private` and masking tile names/descriptions in the UI (keeping zero duplicate tile docs).

## Consequences

- **Clean Routing & Adaptive Navbar**: `#` / `#home` renders the Events Directory (`HomePage`), `#site-admin` renders `SiteAdminPage`, and `#event/<eventId>/<route>` opens shareable event URLs (bare `#board`/`#overview` fall back to the featured/active event). Navbar switches between site-level links and event-level tabs + Home button + Event Switcher, displaying event-scoped role badges inside events and a `Site Admin` shortcut in the profile menu for Site Admins.
- **Strict Site Admin ↔ Event Admin Decoupling**: `isEventAdmin(profile, member)` and `firestore.rules` `isEventAdmin(eventId)` require explicit `events/{eventId}/members/{uid}.role == 'event_admin'`. Site Admins create events (starting in `draft` + `setupModeEnabled: true`, optional initial Event Admins, unchecked self-assign option), manage staff on any event, hard-delete `draft` events only, manage global `isSiteAdmin` flags, and configure site settings (`siteTitle`, featured `activeEventId`).
- **Event Admin Lifecycle & Hidden Archived Events**: Event Admins manage `draft` / `active` / `archived` and `isHiddenFromHome` (when archived) inside **Designer → Event Rules**. `archived` events allow toggling `isHiddenFromHome` or unarchiving (with confirmation) while keeping all board/team/submission data read-only. Hidden archived, draft, and setup-mode events are hidden from Home/Switcher and blocked on direct links + `firestore.rules` for non-staff.
- **Spoiler-Safe Preview Pipeline**: Added optional `description`, `coverImageUrl`, and `censoredBoardImageUrl`. Home preview resolves `coverImageUrl` → `censoredBoardImageUrl` (during Censor Mode) → `boardImageUrl` (only when active/archived & uncensored) → placeholder. `saveBoardAtomically` stores the real `boardImageUrl` in staff-only `events/{eventId}/config/private` (`allow read: if isEventMod(eventId)`) and strips it from `events/{eventId}` and `config/main` while `draft`, `setupModeEnabled`, or `censorTilesBeforeEvent` is active.
- **Draft Cleanup Read Access**: `firestore.rules` grants `isSiteAdmin() && isEventDraft(eventId)` read access on draft `submissions` and `progress` specifically so client-side draft deletion can enumerate and purge all subdocuments without leaving orphans, while keeping `board/tiles` and `config/private` staff-only and preserving Fair-Play UI restrictions for playing Site Admins.

## Post-Launch Update (2026-12-26)

1. **Extended `config/private` Spoiler Protection**: `events/{eventId}/config/private` now also stores `boardImageLowResUrl` and `rulesUrl` whenever protected (`draft`, `setupModeEnabled`, or `censorTilesBeforeEvent` — with `rulesUrl` additionally gated by `showRulesWhenCensored: false` so rules documents containing tile lists do not leak before launch), restoring them to `config/main` on un-censor or archive.
2. **Draft-Only Event Admin Adjustment Cleanup**: `firestore.rules` grants `(isSiteAdmin() || isEventAdmin(eventId)) && isEventDraft(eventId)` delete access on `events/{eventId}/adjustments/{adjId}` to enable spotless Draft-only whole-event test progress resets (`src/domain/progressReset.ts`), while preserving revocation-only audit integrity on `active` and `archived` events.
