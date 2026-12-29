import type { AppRoute } from '@/types/ui';
import type { MockPersonaKey } from './personas';
import {
  MULTI_BOARD_SEED_EVENT_ID,
  STANDARD_SEED_EVENT_ID,
} from './seedFirestore';

export type QaCheckStatus = 'pending' | 'pass' | 'fail' | 'skip';

export interface QaCheckItem {
  id: string;
  section: string;
  title: string;
  instructions: string;
  preset: 'standard' | 'multiboard' | 'any';
  targetEventId?: string;
  persona?: MockPersonaKey;
  route?: AppRoute;
  rateUx?: boolean;
}

export interface QaItemResult {
  status: QaCheckStatus;
  rating: number | null;
  notes: string;
  updatedAt: number;
}

export interface QaChecklistState {
  items: Record<string, QaItemResult>;
  generalNotes: string;
}

export const QA_CHECKLIST_STORAGE_KEY = 'bingo_dev_qa_checklist_v1';

export const SMOKE_TEST_ITEMS: QaCheckItem[] = [
  // Section 1: Multi-Board Race & Permissions
  {
    id: 'mb_captain_only_guard',
    section: 'Multi-Board Race & Permissions',
    title: 'Captain-only submission guard blocks regular players',
    instructions:
      'Open any unlocked tile on Lumbridge Foothills as BloodMage (regular player) and confirm submissions are blocked with a clear message.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'player_zamorak',
    route: 'board',
  },
  {
    id: 'mb_spoiler_lock',
    section: 'Multi-Board Race & Permissions',
    title: 'Locked boards hide spoilers and show LockedBoardView',
    instructions:
      'As Saradomin captain (HolyPaladin), and also as Event Mod or Fair-Play Event Admin, switch to Morytania Depths and Wilderness Summit tabs and verify titles/tiles stay spoiler-protected until unlocked or God View is enabled.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'player_saradomin',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'mb_approve_gate_unlock',
    section: 'Multi-Board Race & Permissions',
    title: 'Approving gate tile unlocks Tier 2 and awards auto-bonus',
    instructions:
      'As Event Mod, open Review Queue, approve Zamorak\'s Expedition Gate I (test optional completedAt datetime override), then check Zamorak\'s board.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'event_mod',
    route: 'admin',
    rateUx: true,
  },
  {
    id: 'mb_standings_only',
    section: 'Multi-Board Race & Permissions',
    title: 'Standings Only scoreboard stays spoiler-free',
    instructions:
      'As Saradomin captain, open #overview (Scoreboard) on the private race event. Verify Guthix Druids lead cleanly without leaking tile states or player names.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'player_saradomin',
    route: 'overview',
    rateUx: true,
  },
  {
    id: 'mb_adjustments_revoke',
    section: 'Multi-Board Race & Permissions',
    title: 'Manual Score Adjustment add & revoke updates standings',
    instructions:
      'In #admin -> Score Adjustments, add a +2 event bonus for Zamorak, confirm it appears on #scoreboard, then revoke it with a reason.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'admin',
    rateUx: true,
  },
  {
    id: 'mb_relock_on_revert',
    section: 'Multi-Board Race & Permissions',
    title: 'Reverting gate tile re-locks Morytania Depths live',
    instructions:
      'As Event Mod in #admin, revert Zamorak\'s Expedition Gate I from verified to needs_action, then check #board as Zamorak captain to verify Tier 2 re-locks.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'event_mod',
    route: 'admin',
  },

  // Section 2: Board Designer & Setup
  {
    id: 'setup_rules_helptips',
    section: 'Board Designer & Setup',
    title: 'Event Rules controls & HelpTip (?) popovers feel clear',
    instructions:
      'Open #setup -> Event Rules as Event Admin. Test scoring mode, scoreboard visibility, Board Tile Display (Default Tile Labels, Auto vs Fixed font size, Show Tile Points Badge), Virtual Width/Height editing, and click several (?) HelpTip buttons for clarity.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'setup_multiboard_strip',
    section: 'Board Designer & Setup',
    title: 'Multi-Board strip & Condition Builder are intuitive',
    instructions:
      'Switch between Lumbridge Foothills, Morytania Depths, and Wilderness Summit in #setup; inspect unlock conditions, F_BONUS auto-bonus settings, per-board backdrop colour picker (with Auto theme default fallback), and confirm invalid/Postimg artwork URLs show an inline warning or auto-upgrade cleanly without bleeding across boards.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'setup_tile_editor_drag',
    section: 'Board Designer & Setup',
    title: 'Tile Editor, drag unlock & Undo/Redo save cleanly',
    instructions:
      'Unlock tile dragging in #setup, nudge a tile, press Undo then Redo, and verify sync badge returns to All Synced without errors. Also confirm a Level 3 Unlocked stampImageUrl renders on the tile, no grid lines overlay board artwork, and the Designer sidebar scrolls independently while aligned with the canvas.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },

  // Section 3: Standard Board, Teams & Moderation
  {
    id: 'std_resubmit_feedback',
    section: 'Standard Board, Teams & Moderation',
    title: 'Needs Action feedback banner, cross-board jump & resubmit loop works',
    instructions:
      'Open Saradomin\'s flagged tile on Gielinor Championship 2026 (or a multi-board event with Needs Action on a different board). Verify the banner count totals across all boards only when viewing your own team (hidden on rival boards), the board selector pill shows a dot and per-board red count badge, clicking the banner jumps/cycles to flagged board(s) without filtering or changing zoom and pulses a tile-fill-colored ring around the Needs Action tile(s), moderator feedback shows, and resubmitting works.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'player_saradomin',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'std_teams_multi_captain',
    section: 'Standard Board, Teams & Moderation',
    title: 'Multi-captain teams, plural labels & co-captain permissions work',
    instructions:
      'In #teams as Event Admin, toggle the Crown button ON for a second member on a team (and test toggling OFF). Confirm plural "Captains:" lists all co-captains on #teams, #board banner, #overview podium card, hover tooltip, and Team Scorecard modal, and confirm co-captains retain captainOnlySubmissions, branding, and Voted MVP permissions.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'teams',
  },
  {
    id: 'std_teams_branding',
    section: 'Standard Board, Teams & Moderation',
    title: 'Captain team colorway, dual-tone accents & icon/banner framing work',
    instructions:
      'Open #teams as Zamorak captain, tweak team colorway/name, click Browse Icons (108) to test the Default Team Icon modal (6 category tabs incl. RuneScape, keyword search, Random skipping taken icons, Taken/Used-by disabling with Classic exempt, hover multi-size preview, double-click select), verify setting a custom Icon URL resets default icon to Classic and frees it for other teams, add a Banner URL, test the Frame (Narrow & Wide) editor (unused-area darkening, outer box moves both, inner box adjusts independently), Narrow (3.6:1) / Medium (5.2:1) / Wide (6.8:1) preview tabs, zoom, Reset Framing, and 5:1 (~1500×300px) hints. Confirm the dual-tone TeamIcon ring, Board responsive banner, Standings row color bars, Team Scorecard banner hero, and SubmissionModal accent bar reflect both colors cleanly across Dark/Light/Aussie themes.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'captain_zamorak',
    route: 'teams',
    rateUx: true,
  },
  {
    id: 'std_users_admin_name',
    section: 'Standard Board, Teams & Moderation',
    title: 'Users hub is event-scoped with search-or-ID add & removal',
    instructions:
      'Open #users as Event Admin, verify only members of this event appear (no unrelated legacy accounts), verify role labels show None / Event Mod / Event Admin and unassigned team shows Spectator (No Team), test adding by Discord-linked search or snowflake ID, editing Admin Name / Force Admin Name, and removing a member via confirmation modal.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'users',
  },

  // Section 4: Lifecycle, Views & Responsive UX
  {
    id: 'ux_archived_readonly',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Archived event locks down writes cleanly',
    instructions:
      'Open Winter Bingo 2025 (Archive) from Home, verify read-only badges appear, and try toggling lifecycle status back/forth cleanly.',
    preset: 'standard',
    targetEventId: 'event_2025_archive',
    persona: 'event_admin',
    route: 'setup',
  },
  {
    id: 'ux_home_themes_mobile',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Home cards, themes & narrow viewport look crisp',
    instructions:
      'Check Home, Board, and Scoreboard across Dark/Light/Aussie themes and both wide desktop (verify Points Over Time chart stretches full width and Recent Scored Activity fills its card height) and narrow mobile width. Note any overflow or spacing issues.',
    preset: 'any',
    persona: 'spectator',
    route: 'home',
    rateUx: true,
  },
  {
    id: 'ux_mobile_navbar_drawer',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Mobile compact navbar (< 1024px), auto-hide & hamburger drawer',
    instructions:
      'On desktop (>= 1024px), verify the duplicate Home button and Event Switcher dropdown are gone, the event brand subtitle shows "← <Org>" (hover tooltip "Back to All Events"), the short 2-unit event timer pill sits beside the brand with exact countdown & local dates on hover (hidden when archived, always green while live), non-active Draft/Archived events show a staff badge next to God View, and connection status shows a dot-only indicator (Connected/Disconnected on hover). Resize below 1024px (e.g. 375px phone). Verify the navbar shows the 2-line brand with compact timer sub-line + avatar/Login + hamburger button, hides smoothly on scroll down, and reappears on a slight scroll up. Open the right-side drawer (verify exact timer & Start/End dates card, Draft/Archived badge if applicable, Board/Scoreboard/Rules/Home (All Events) with no Event Switcher dropdown, Connected/Disconnected footer status, and Event Staff · Desktop Tools with God View & View As), test Escape/backdrop close, test the avatar profile popover, and confirm ViewAsBanner scrolls away (non-sticky) on mobile.',
    preset: 'any',
    persona: 'event_admin',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'ux_progressive_board_artwork',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Progressive board artwork & Low-Res Boards toggle work',
    instructions:
      'In Board Designer, check a Postimg artwork URL saves both full-res and low-res preview links (and auto-save errors show a toast instead of failing silently). On #board, verify full-res stays cached across board switches and toggling Low-Res Boards (profile menu when signed in, gauge icon when signed out) persists across reloads.',
    preset: 'any',
    persona: 'event_admin',
    route: 'board',
  },
  {
    id: 'site_admin_debug_logs_toggle',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Site Admin Debug Logs toggle in profile menu works immediately',
    instructions:
      'Sign in as a Site Admin, open the top-right profile menu, and confirm Debug Logs appears below Low-Res Boards (hidden for non-Site-Admins and logged-out spectators). Toggle Debug Logs ON/OFF and verify DEBUG console messages start/stop immediately without reload and the state persists across page reloads via BINGO_LOG_LEVEL.',
    preset: 'any',
    persona: 'site_admin',
    route: 'home',
  },
  {
    id: 'setup_scoring_mixed_ranks',
    section: 'Board Designer & Setup',
    title: 'Scoring tab, progression ladder & below-board filter card',
    instructions:
      'Open #setup -> Scoring, toggle Use Tile Points on/off, select the Tile Progression Race preset, add top milestone tiers (e.g. final tile -> tier 2), optionally expand Customize tie-breakers on a rank slot, confirm Scoreboard shows Ranked By badges & Progression column with no duplicate team ranks, and test the below-board Filters/Labels/Points card + Reset to Default button on #board.',
    preset: 'any',
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'board_markdown_descriptions',
    section: 'Board Designer & Setup',
    title: 'Markdown tile descriptions, unclamped tooltip & image lightbox',
    instructions:
      'In #setup -> Tile Editor, test the auto-growing Description & Rules field with Edit/Preview toggle, Insert Link, and Insert Image (Postimg auto-resolve). On #board, hover a tile to confirm line breaks, formatting, and inline images display without 4-line cutoff (plus the below-board Tooltip Images: On/Off toggle). Click an unlocked, locked, or no-team tile (when uncensored) to open the Tile Modal, click links in a new tab, and click images to zoom in the lightbox.',
    preset: 'any',
    persona: 'event_admin',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'event_rules_doc_modal',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Event Rules document embeds in modal, persists on Draft/Censor & shows save errors',
    instructions:
      'In #setup -> Event Rules, add a Google Doc URL on a Draft or Censored event, wait for auto-save (3.5s) and verify the URL stays populated instead of clearing itself. Confirm clicking Preview Rules Modal opens the read-only /preview embed + Open in New Tab, toggling Show Rules link during Censor Mode hides/shows the button for non-God-View users, and any Firestore quota/permission error shows a persistent red banner with Retry/Dismiss (plus global Quota banner when resource-exhausted occurs).',
    preset: 'any',
    persona: 'event_admin',
    route: 'setup',
  },
  {
    id: 'teams_searchable_picker_layout',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Teams page card order, searchable event-aware picker & pending states',
    instructions:
      'Open #teams as Event Admin. Confirm selected team Branding & Roster cards appear directly below Managing Team (with Create New Team below them). Search the Add existing user combobox and verify event members appear first with effective event names (e.g. forced Admin Name) and team/Spectator badges, followed by Other Site Users. Verify Create/Add/Pre-Join/Delete buttons disable with spinners during mutations.',
    preset: 'any',
    persona: 'event_admin',
    route: 'teams',
  },
  {
    id: 'progress_reset_and_archived_queue',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Typed-confirm reset/delete modals & Show Archived in Review Queue',
    instructions:
      'On #teams as Event Admin, test Reset Progress and Delete Team typed confirmation modals (default Archive/Revoke vs optional Hard Delete; verify Active events revoke adjustments rather than deleting). In #setup -> Event Rules, verify Danger Zone whole-event reset is enabled only in Draft status. In #admin -> Review Queue, toggle Show Archived and confirm archived submissions display read-only with full evidence & audit history.',
    preset: 'any',
    persona: 'event_admin',
    route: 'admin',
  },
  {
    id: 'scoreboard_team_scorecard_mvps',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Clickable Team Scorecard modal, hover preview & Voted MVPs',
    instructions:
      'On #teams as Event Admin or Team Captain, toggle the Star button on one or more roster members to mark Team Voted MVP(s). On #overview (Scoreboard), confirm the bottom MVP card is removed, hover a team name in the podium or standings table to inspect Captain + MVPs, and click to open the full Team Scorecard modal (Captains pinned top, full roster scrollable, ties highlighted; rival stats hidden on private Standings-Only boards).',
    preset: 'any',
    persona: 'event_admin',
    route: 'overview',
    rateUx: true,
  },
  {
    id: 'scoreboard_chart_tooltip_zoom',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Scoreboard chart floating tooltip, zoom, pan & reset',
    instructions:
      'On #overview (Scoreboard), hover a dot on the Points/Tiles Over Time chart and confirm a floating tooltip shows team, tile/adjustment, new total (+delta), contributors, and timestamp without shifting the page below. Test +/−/Reset buttons, Ctrl+scroll zoom (confirm normal wheel still scrolls page), double-click zoom, drag-to-pan, and mobile 375px fit + touch pinch/tap.',
    preset: 'any',
    persona: 'spectator',
    route: 'overview',
    rateUx: true,
  },
  {
    id: 'board_non_team_privacy_and_activity_feed',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Non-team tile modal privacy & no evidence links in activity feed',
    instructions:
      'Switch to a rival team (or spectator) on #board, hover a needs_action tile to confirm moderator feedback is hidden, and open any tile modal to confirm only status, tile name/description, and credited contributor pills show (no evidence inputs/thumbs, moderator feedback, notes, or full roster). Confirm Event Admin in God View still sees full details, and check #overview Recent Scored Activity has no evidence link button.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'player_saradomin',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'setup_tile_identity_icons',
    section: 'Board Designer & Setup',
    title: 'Tile Identity Icon composer & player-facing placements (P2 / R4C / P5 / P6)',
    instructions:
      'In #setup -> Tile Editor, open Tile Identity Icon -> Add Icon. Test polite cached Wiki Search, Wiki File: URL thumbnail scaling (96/160/240px), and Direct/GIF/Postimg URL (prefers low-res). Add 2+ layers and confirm existing layers never reset on add; test drag, scale, rotate, flip, layer reorder, and explicit Arrange presets. Confirm the emblem appears in the Tile Modal (64px), Recent Scored Activity R4C (44px right, Team Icon 44px left, inline contributors), Board Tooltip (44px), and Chart Tooltip (36px) — and tiles without icons show zero blank boxes.',
    preset: 'any',
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'admin_view_as_preview',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Event Admin View As read-only preview mode & sticky banner',
    instructions:
      'As Event Admin, open View As from the Navbar or Preview (View As) in #setup. Confirm the sticky VIEW AS PREVIEW banner appears directly under the Navbar with Role (Spectator, Player, Captain, Event Mod), Team (No Team or any team, including teams without a real captain), and State (Current Settings, Simulate Live, Simulate Censored). Verify exact Navbar tab visibility, private/draft art & Rules preview under Simulate Live vs Simulate Censored, Standings-Only fallback on private Draft events, and that submitting/saving/moderating shows "Preview Mode: No changes were saved" without writing to Firestore. Click Exit Preview to return to your starting route.',
    preset: 'any',
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'submission_no_auto_select_contributors',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'New submission does not auto-select submitter & warns on empty contributors',
    instructions:
      'Open an untouched unlocked tile on #board and confirm no team member is pre-selected under Contributing Team Members. Enter an evidence URL and click Submit for Verification with 0 members selected — confirm the warning modal offers Back, Continue, and Select All (N) & Continue. Also confirm Save Draft does not prompt.',
    preset: 'any',
    route: 'board',
  },
  {
    id: 'multiboard_point_display_toggles',
    section: 'Board Designer & Setup',
    title: 'Multi-board Show Board Points & Show Total Points toggles + threshold progress',
    instructions:
      'On a multi-board event with Use Tile Points ON, open #setup -> Scoring and test toggling Show Board Points and Show Total Points (confirm inline warning if a rank slot/tie-breaker references a hidden metric). With Show Total Points OFF and Show Board Points ON, confirm #board shows "Board: X / Y pts" in the header pill, board tabs, and team dropdown, and #overview hides Total Score, switches the progress chart to Tiles Over Time, and hides split points in Team Scorecards while keeping Board Pts with thresholds.',
    preset: 'multiboard',
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'setup_v21_checkpoint_export_import',
    section: 'Board Designer & Setup',
    title: 'v2.1 Event Checkpoint export & selective Merge/Replace import',
    instructions:
      'Open #setup -> Import / Export on a multi-board event. Confirm Export defaults to Full Checkpoint (all 5 sections) with Board Template preset and works even on Archived events. Export a checkpoint, load it back into a draft/test event, test toggling individual sections, staff-role auto-toggle (same vs cross-event), live dry-run diff preview, Merge vs Replace (confirm TypedConfirmModal fires when records would be removed/revoked), and verify multi-board artwork, team crops, voted MVPs, and active/revoked adjustments restore intact.',
    preset: 'multiboard',
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'visibility_controls_and_recap_modal',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Granular visibility controls, hidden board title masking & Presentation modal',
    instructions:
      'In #setup -> Scoring & Visibility, test Board Visibility = Members Only (blocked for logged-out spectators, open to event members), Rival Standings & Scoreboard Panels (Show Rival Stage/Scores, decoupled Timeline Chart & Activity Feed on Private Boards, Show Contributor Names, Mask Locked Board Tiles shown for all multi-board events), and verify the single-source-of-truth Who Sees What matrix (Spectator | Own Team | Rival Team) matches runtime + rules alongside Live Scoreboard Preview (Live Event Data vs Sample Data (15), Desktop vs Mobile 390px, Viewing As). Also verify Presentation / Recap modal rules.',
    preset: 'multiboard',
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'scoreboard_polish_and_2d_timeline',
    section: 'Lifecycle, Views & Responsive UX',
    title: 'Scoreboard gradient frames, Activity Feed polish, TeamPicker & 2D Timeline',
    instructions:
      'On #overview (Scoreboard), verify card-free "Championship Scoreboard" header (no subtitle), static "Standings" / "Activity Feed" / "Timeline" headings with icons, Gradient Frame borders on podium & activity cards (both solid and multi-color teams), B2 dual-color wash for your own team (no "YOU" badge), dashed rank-gap divider in Top 3 (+ Own Team) mode, and Popover TeamPicker truncation on 390px mobile with your team pinned at top. On multi-board events, verify Board Pts shows "current / target" (e.g. 7 / 30) for boards with a point target even before the viewer unlocks them, while boards without a single-board point target show just the number. In Private multi-board Activity Feed, verify Team 2 sees unmasked rival Board 2 completions/icons/tooltips while Board 3 stays masked, and Team 3 sees both Board 2 & 3 masked. In Activity Feed, verify uniform 55/45 grid with hairline divider (switches uniformly to 2-row stacked at <= 470px feed width), strong team-colored clickable/hoverable team name & icon opening Team Scorecard, themed accent tile name with status-free visibility-aware hover tooltip (no VERIFIED/SUBMITTED badge; locked boards stay masked), smart timestamps (Just now / Xm / Xh Ym / Xh / short date), and individual contributor pills collapsing dynamically into an overlapping "N members" avatar stack popover. Test Timeline 2D X+Y zoom/pan on desktop (Ctrl+scroll, double-click, drag when zoomed) and confirm mobile touch devices let the page scroll/zoom natively (dot taps and +/-/Reset buttons still work, desktop hint hidden). Test the expandable "Teams & Legend (X/Y)" checklist panel.',
    preset: 'any',
    persona: 'player_saradomin',
    route: 'overview',
    rateUx: true,
  },
  {
    id: 'teams_default_mascot_expressions',
    section: 'Standard Board, Teams & Moderation',
    title: 'Default team icon presets (8 faces & 8 shapes) & unified gradient borders',
    instructions:
      'On #teams as Captain or Event Admin, clear the custom Icon URL and test both Faces (Classic, Happy, Grin, Wink, Cool, Focused, Surprised, Chill) and Shapes (Star, Diamond, Shield, Crown, Heart, Bolt, Hex, Triangle). Confirm the uniform 2px 135deg gradient outline (5% fixed corner zone) and top-to-bottom vertical bar gradient render consistently across #board header & banner, #overview Podium/Standings/Activity Feed (including on hover!), TeamPicker, hover tooltip, and Team Scorecard modal.',
    preset: 'standard',
    persona: 'captain_zamorak',
    route: 'teams',
    rateUx: true,
  },
  {
    id: 'board_page_polish_hero_canvas',
    section: 'Board Page & Mobile UX',
    title: 'Edge-feather hero, 900px icon collapse, Ctrl+scroll & 2-row footer',
    instructions:
      'Open #board on both desktop (>900px) and mobile touch (<=900px, real phone or mobile emulation). Verify fluid banner height transitions smoothly with no abrupt jump at 900px, mobile collapses into the frameless Team Icon (opens details + switcher) + score chip + bottom-aligned Board Picker pill. On desktop: bare scroll wheel scrolls the page freely while Ctrl+scroll zooms, Auto/Compact/Tall height presets & Expand fullscreen work. On mobile touch: inline board renders at natural aspect ratio with zero overlapping overlays and uses 100% native page scroll & pinch-zoom (tapping tiles never leaves stuck hover tooltips); tap "Open Interactive Board" below the board to launch the full-screen interactive view with 1-finger pan, 2-finger pinch-zoom, double-tap Fit <-> 2x, soft edge clamping, and one-row toolbar with Exit. Session remembers viewed team/board/zoom on return within the same tab, and the single 2-row footer filters by status swatch. Test Find tile... search: confirm typing keeps board tiles visible, searches ID/Name/Description/Status across all unlocked boards in an upward dropdown, hovering highlights on-board, clicking opens the tile modal, and clicking Locate switches/scrolls to the tile and pulses it in its style color.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'player_zamorak',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'player_pages_cross_theme_polish',
    section: 'Cross-Theme & Player Polish',
    title: 'Light/Dark/Aussie contrast, modals, locked progress bars & mobile micro-polish',
    instructions:
      'Cycle Dark, Light, and Australian themes across #home, #board, #overview, Submission Modal, Team Scorecard Modal, and a Locked Board. Verify: Home cards lift on hover, use 16:9 theme-aware thumbnails and show Playing/Staff pills; Submission Modal has a 2-tier header, uniform avatars (including fallback initials), inline All/Clear, and no duplicate Close button; Team Scorecard shows edge-feather hero (test with/without banner), matching left-bar highlight cards, and aligned roster names; Locked Board renders progress bars for point/tile unlock thresholds; Chart legend shows TeamIcons & smart 24h tooltip times; Toasts fit 375px width; Footer dot reflects Connected/Disconnected status.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'player_zamorak',
    route: 'home',
    rateUx: true,
  },
  {
    id: 'archived_presentation_shortcut_and_nav',
    section: 'Archived Events & Navigation',
    title: 'Post-archive Presentation save, Home shortcut to Scoreboard & Navbar order',
    instructions:
      'Archive an event, open Designer → Event Rules, and verify the Event Presentation / Recap card stays editable with a Save Presentation button (while all other settings stay read-only). Save a Google Slides link with Archived Only visibility, confirm Presentation appears on desktop Navbar between Rules and Review Queue, then return to #home and click Presentation on the archived event card to verify it opens Scoreboard with the presentation modal open.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'markdown_editor_and_welcome_popup',
    section: 'Markdown & Announcements',
    title: 'Shared Markdown help tip, Discord timestamps, Home description & Welcome popup',
    instructions:
      'Open Designer → Event Rules and Tile Editor. Verify the wide "?" Markdown help tip (incl. <t:unix:R>) appears on Tile Description, Event Description (no Image button), and Welcome Announcement (with Preview Popup). Click the Time button to pick a date/time (+1h/+24h), preview all 7 Discord styles, copy tag, and insert <t:unix:R> into Markdown; confirm Preview, Home cards, tile tooltips/modals, and Welcome popup render localized <time> pills with full-date hover tooltips and live ticking relative text. Save a Welcome Announcement with an image on an active event, visit #board to confirm it auto-opens once, dismiss with Got it, reload to confirm it stays dismissed, reopen via the Navbar Megaphone button (or mobile drawer Announcement), then edit the text to verify it auto-opens again.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'player_zamorak',
    route: 'board',
    rateUx: true,
  },
  {
    id: 'submissions_tab_and_evidence_validation',
    section: 'Submissions & Link Validation',
    title: 'Dedicated Submissions Designer tab & live evidence link validation',
    instructions:
      'Open Designer → Submissions. Confirm Evidence Field Label and Captain-Only Submissions moved out of Event Rules while the main Event Discord Server (Guild) ID stayed in Event Rules. Test Quick Presets (Discord Only, Discord + Images, Discord + Images + Clips, Any Valid Link), Discord server restriction with comma-separated Override Server IDs, Trusted vs Any-domain images + gallery toggle, Video & Clip chips (incl. Kick), and Custom Domains. Use the Live Submission Modal Preview (Desktop & 375px Mobile) and the separate Quick Link Tester below it. Then open a tile Submission Modal as a player: confirm the dynamic "?" Accepted Evidence Links tip matches settings, inline ✓/✕ badges appear (no broken thumbnail for Discord jump links), Save Draft succeeds with a warning on invalid URLs, and Submit blocks invalid URLs (including https://sgfsdg) with a clear error.',
    preset: 'standard',
    targetEventId: STANDARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
  {
    id: 'tile_override_studio_and_bulk_apply',
    section: 'Board Designer & Overrides',
    title: 'Pop-out Tile Override Studio, JSON copy/paste, search bulk apply & 9 stamp positions',
    instructions:
      'Open Designer → Tile Editor, select a tile, and verify the compact Level 3 Visual Overrides card shows Base vs With Override mini previews with Open Override Studio, Copy JSON, and Paste. Open the studio: test side-by-side Without vs With Override preview with Simulate Hover and the 6-status filmstrip, edit visual sliders/pickers (confirm Inherited vs Overridden badges & Reset), test Stamp URL + all 9 positions (incl. Top/Bottom/Left/Right Center — also in Tile Status tab), try Copy JSON + Import / Paste JSON (Replace vs Merge), Copy From Tile…, and Apply to Other Tiles… search/board/filter picker with persistent selected chips. Confirm Undo reverts a bulk apply in one step.',
    preset: 'multiboard',
    targetEventId: MULTI_BOARD_SEED_EVENT_ID,
    persona: 'event_admin',
    route: 'setup',
    rateUx: true,
  },
];

const DEFAULT_ITEM_RESULT: QaItemResult = {
  status: 'pending',
  rating: null,
  notes: '',
  updatedAt: 0,
};

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function clampRating(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  return Math.max(1, Math.min(5, Math.round(raw)));
}

function isValidStatus(value: unknown): value is QaCheckStatus {
  return value === 'pending' || value === 'pass' || value === 'fail' || value === 'skip';
}

export function createEmptyQaChecklistState(): QaChecklistState {
  return { items: {}, generalNotes: '' };
}

export function loadQaChecklistState(
  storage: Storage | null = getDefaultStorage()
): QaChecklistState {
  if (!storage) return createEmptyQaChecklistState();
  try {
    const raw = storage.getItem(QA_CHECKLIST_STORAGE_KEY);
    if (!raw) return createEmptyQaChecklistState();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyQaChecklistState();
    }
    const obj = parsed as Record<string, unknown>;
    const items: Record<string, QaItemResult> = {};
    if (typeof obj.items === 'object' && obj.items !== null && !Array.isArray(obj.items)) {
      for (const [id, value] of Object.entries(obj.items as Record<string, unknown>)) {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
        const entry = value as Record<string, unknown>;
        items[id] = {
          status: isValidStatus(entry.status) ? entry.status : 'pending',
          rating: typeof entry.rating === 'number' ? clampRating(entry.rating) : null,
          notes: typeof entry.notes === 'string' ? entry.notes : '',
          updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
        };
      }
    }
    return {
      items,
      generalNotes: typeof obj.generalNotes === 'string' ? obj.generalNotes : '',
    };
  } catch {
    return createEmptyQaChecklistState();
  }
}

export function saveQaChecklistState(
  state: QaChecklistState,
  storage: Storage | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(QA_CHECKLIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing write failures in dev helper
  }
}

export function applyQaItemPatch(
  state: QaChecklistState,
  itemId: string,
  patch: Partial<Pick<QaItemResult, 'status' | 'rating' | 'notes'>>,
  now: number = Date.now()
): QaChecklistState {
  const prev = state.items[itemId] ?? DEFAULT_ITEM_RESULT;
  const next: QaItemResult = {
    status: patch.status !== undefined ? patch.status : prev.status,
    rating: patch.rating !== undefined ? clampRating(patch.rating) : prev.rating,
    notes: patch.notes !== undefined ? patch.notes : prev.notes,
    updatedAt: now,
  };
  return {
    ...state,
    items: {
      ...state.items,
      [itemId]: next,
    },
  };
}

let currentState: QaChecklistState = loadQaChecklistState();
const listeners = new Set<() => void>();

function emit(): void {
  saveQaChecklistState(currentState);
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Prevent listener errors from breaking sibling subscribers
    }
  });
}

export function getQaChecklistState(): QaChecklistState {
  return currentState;
}

export function subscribeQaChecklist(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateQaCheckItem(
  itemId: string,
  patch: Partial<Pick<QaItemResult, 'status' | 'rating' | 'notes'>>
): void {
  currentState = applyQaItemPatch(currentState, itemId, patch);
  emit();
}

export function setQaGeneralNotes(generalNotes: string): void {
  currentState = { ...currentState, generalNotes };
  emit();
}

export function resetQaChecklist(): void {
  currentState = createEmptyQaChecklistState();
  emit();
}

const STATUS_LABEL: Record<QaCheckStatus, string> = {
  pass: '[PASS]',
  fail: '[FAIL]',
  skip: '[SKIP]',
  pending: '[ ]',
};

export function formatQaMarkdownReport(
  state: QaChecklistState,
  opts?: {
    errorCount?: number;
    warnCount?: number;
    activeEventId?: string;
    items?: QaCheckItem[];
  }
): string {
  const items = opts?.items ?? SMOKE_TEST_ITEMS;
  let pass = 0;
  let fail = 0;
  let skip = 0;
  let pending = 0;
  const ratings: number[] = [];

  for (const item of items) {
    const res = state.items[item.id] ?? DEFAULT_ITEM_RESULT;
    if (res.status === 'pass') pass += 1;
    else if (res.status === 'fail') fail += 1;
    else if (res.status === 'skip') skip += 1;
    else pending += 1;
    if (res.rating !== null) ratings.push(res.rating);
  }

  const avgRating =
    ratings.length > 0
      ? `${(ratings.reduce((sum, n) => sum + n, 0) / ratings.length).toFixed(1)} / 5 (${ratings.length} rated)`
      : 'None yet';

  const lines: string[] = [
    '### Local QA Smoke Test Report',
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Summary:** ${pass} Pass · ${fail} Fail · ${skip} Skip · ${pending} Pending (of ${items.length})`,
    `- **Average UX Rating:** ${avgRating}`,
  ];
  if (opts?.activeEventId) {
    lines.push(`- **Active Event:** ${opts.activeEventId}`);
  }
  if (opts?.errorCount !== undefined || opts?.warnCount !== undefined) {
    lines.push(
      `- **Dev Log Health:** ${opts.errorCount ?? 0} error(s), ${opts.warnCount ?? 0} warning(s)`
    );
  }

  const sections = new Map<string, QaCheckItem[]>();
  for (const item of items) {
    const group = sections.get(item.section);
    if (group) group.push(item);
    else sections.set(item.section, [item]);
  }

  for (const [section, sectionItems] of sections.entries()) {
    lines.push('', `#### ${section}`);
    for (const item of sectionItems) {
      const res = state.items[item.id] ?? DEFAULT_ITEM_RESULT;
      const ratingText = res.rating !== null ? ` _(UX: ${res.rating}/5)_` : '';
      lines.push(`- ${STATUS_LABEL[res.status]} **${item.title}**${ratingText}`);
      const trimmedNotes = res.notes.trim();
      if (trimmedNotes) {
        lines.push(`  - Notes: ${trimmedNotes}`);
      }
    }
  }

  const general = state.generalNotes.trim();
  if (general) {
    lines.push('', '#### Overall UX & Polish Notes', general);
  }

  return lines.join('\n');
}
