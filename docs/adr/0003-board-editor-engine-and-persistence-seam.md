# Isolated Board Editor Engine and Atomic Persistence Seam

The board designer runs on an isolated pure draft engine ([`src/domain/boardEditor.ts`](../../src/domain/boardEditor.ts)) behind a two-adapter `BoardPersistenceAdapter` seam rather than mutating `eventStore` directly or calling Firestore from UI components.

## Considered Options

- **Keep mutating `useEventStore` directly from `SetupPage`**: rejected because incoming `onSnapshot` updates silently overwrite unsaved edits, undo history leaks across `eventId` switches, and editor logic cannot be unit-tested without React and Zustand.
- **Hard-reject imported boards containing dangling prerequisites or cycles**: rejected because legacy 1.0 CSVs and hand-edited JSONs can contain typos or out-of-order references; interactive edits block self-references and cycles strictly, while imports strip self-refs/empty groups and return non-fatal warnings.
- **Allow Site Admins to edit archived boards inline in Setup**: rejected in favor of keeping archived boards strictly read-only in the Board Designer UI; Site Admins can intentionally reopen an event by switching its status dropdown out of `archived` in the Multi-Event Manager.

## Consequences

- `useEventStore` is read-only from the editor's perspective (driven strictly by Firestore subscriptions), removing all 13 `useEventStore.setState` bypasses and moving `STARTER_TEMPLATE_TILES` into `src/domain/boardEditor.ts`.
- Remote `onSnapshot` updates reconcile via a deterministic signature that ignores volatile `config.updatedAt` so save echoes never trigger false conflict banners; dirty drafts surface a non-destructive **Load Latest / Keep My Draft** banner, and switching `eventId` flushes pending edits (when online and writable) before resetting undo/redo history.
- Tile deletion prunes the deleted ID from every AND-group and drops emptied groups so no dangling or silently-unlocking empty `[]` prerequisite remains; the UI keeps `+ OR Group` drafts local until a tile is picked.
- Format detection, legacy 1.0 JSON/CSV conversion, Modern 2.0 import/export, and ordered multi-file execution (`Config → Tiles → Submissions`) live in one deep module ([`src/domain/boardImport.ts`](../../src/domain/boardImport.ts)) over the existing `BoardPersistenceAdapter` seam with a strictly one-way runtime dependency (`boardImport` → `boardEditor`), zero `any` types, upfront fail-fast Zod validation, merged multi-file submission imports, all-or-nothing offline handling for batches containing submissions, and conditional progress recalculation (`hasTiles || scoreOnVerifiedOnly` changed). `boardEditor.ts` accepts already-parsed boards via `apply_imported_board` so each batch records one undo snapshot, while `src/utils/legacyMigration.ts` is removed. Board saves (`config/main` + `board/tiles` + `EventMeta`) commit atomically via Firestore `writeBatch`, and bulk submission imports/seeding commit in 450-op chunks.
- `SetupPage.tsx` becomes a lean view shell delegating to `useBoardEditor.ts` and four tab components (`EventRulesTab`, `TileEditorTab`, `StatusStylesTab`, `ImportExportTab`), with zero direct `firebase/firestore` or `services/converters` imports in `SetupPage` or `SandboxPage`.
