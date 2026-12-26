# ADR 0012: Progressive Board Artwork Caching & SSRF-Safe Postimg Resolver

- **Status:** Accepted
- **Date:** 2026-12-26
- **Context:** Large external Postimg board images causing slow loads, low-res preview links, and top-to-bottom repainting when switching boards.

## Context

Per Rule 4, board artwork uses external URLs only (no Firebase Storage uploads). Organizers frequently paste any of three Postimg link shapes (viewer page `postimg.cc/<code>`, compressed direct preview `i.postimg.cc/...`, or original download link with `?dl=1`). Browsers cannot read Postimg HTML pages directly because of CORS, while multi-megabyte full-resolution PNG/JPG originals decode slowly on mobile devices or repeated board switches.

## Decision

1. **SSRF-Safe Server-Side Postimg Resolver (`resolveBoardImageUrl`):**
   - Strictly validates Postimg hosts and token format (`parsePostimgUrl`) and only ever fetches `https://postimg.cc/<validatedToken>` (never arbitrary user-supplied URLs).
   - Extracts **both** the clean full-resolution original URL (`id="download"`, stripping `?dl=1`) and, when distinct, the fast compressed preview URL (`id="direct"` / `og:image`).
2. **Spoiler-Safe Storage & Backward Compatibility:**
   - Stores optional `boardImageLowResUrl` alongside `boardImageUrl` on `BoardDoc`, `EventConfig`, and `EventPrivateConfig`. When an event is Draft, Setup Mode, or Censor Mode, `projectBoardStorage` strips both URLs from public `config/main` and keeps them in staff-only `config/private`.
3. **Decoded LRU Cache, Progressive Upgrade & Opt-In Data Saver:**
   - `src/utils/boardImageCache.ts` holds up to 10 decoded `HTMLImageElement` instances in an in-memory LRU cache (deduplicating concurrent loads and never caching errors).
   - `VirtualCanvas` paints cached full-res immediately (never flashing low-res again once loaded), progressively displays fast low-res while decoding uncached full-res in the background, and respects a per-browser **Low-Res Boards (Data Saver)** toggle persisted in `localStorage` (`preferLowResBoardImages`).
   - Background coordinate grid lines render only on empty canvases (never overlaid on board artwork), and `VirtualCanvas` defaults to theme-aware CSS variables with optional event-level and per-board `canvasBackgroundColor` overrides.

## Considered Options

- **Client-side HTML fetch from `postimg.cc`:** Rejected because browsers block cross-origin HTML reads via CORS.
- **Fetch arbitrary user URLs on the server:** Rejected due to SSRF exposure.
- **Upload board artwork to Firebase Storage:** Rejected to keep external-link-only hosting consistent with Rule 4 and zero Storage billing.
- **Always load low-res or always block until multi-MB full-res completes:** Rejected in favor of progressive low-res → full-res loading with cached instant full-res and an opt-in Data Saver toggle.

## Consequences

- Existing live Postimg boards only need one click on **Check Full-Res** in Designer (after deploying `firestore.rules` and `resolveBoardImageUrl`) to backfill `boardImageLowResUrl`.
- `firestore.rules` validates optional `boardImageLowResUrl` (on `config/main`, `config/private`, and `boards/{boardId}`) and optional per-board `canvasBackgroundColor` (on `boards/{boardId}`).
