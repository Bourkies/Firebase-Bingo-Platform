import {
  EventConfigSchema,
  EventMemberSchema,
  PackedTilesDocSchema,
  SubmissionSchema,
  TeamDefinitionSchema,
  TeamProgressSchema,
  UserProfileSchema,
  makeLegacyAccountUid,
  type EventConfig,
  type EventMember,
  type EvidenceItem,
  type PackedTilesDoc,
  type Submission,
  type SubmissionChange,
  type SubmissionHistoryEntry,
  type TeamDefinition,
  type TeamProgress,
  type TeamRosterMember,
  type TileDefinition,
  type TilePoint,
  type TileShape,
  type UserProfile,
} from '../types';
import {
  BoardEditorValidationError,
  clampVirtualDimension,
  diagnoseBoardPrerequisites,
  getNormalizedPrereqGroups,
  sanitizeTilePrerequisites,
  type BoardDocument,
  type BoardImportWarning,
  type BoardPersistenceAdapter,
  type LegacySubmissionsImportSummary,
} from './boardEditor';
import { buildDefaultEventConfig } from './eventLifecycle';
import { buildTeamProgress } from './scoring';
import { getLegacyAssignedColorPair } from './teamColors';
import {
  applyConfigShapeBackfill,
  getConfigDefaultShape,
  normalizeShapeName,
  normalizeStatusStylesMap,
  normalizeTileOverridesMap,
  resolveLegacySubmissionStatus,
} from './tileStyle';
import { parsePrerequisites } from '../utils/prerequisites';
import { createLogger } from '../utils/logger';

export type { BoardImportWarning } from './boardEditor';

const log = createLogger('BoardImport');

// ============================================================================
// Public Types
// ============================================================================

export type BoardImportFormat = 'modern_2_0' | 'legacy_1_0_json' | 'legacy_1_0_csv';

export interface BoardImportResult {
  document: BoardDocument;
  format: BoardImportFormat;
  hasConfig: boolean;
  hasTiles: boolean;
  tileCount: number;
  warnings: BoardImportWarning[];
}

export type DetectedImportKind =
  | 'modern_2_0_board'
  | 'legacy_1_0_config'
  | 'legacy_1_0_tiles'
  | 'legacy_1_0_submissions'
  | 'unknown';

export interface ClassifiedImportItem {
  name: string;
  rawInput: string;
  kind: DetectedImportKind;
  label: string;
  detail: string;
  error?: string;
}

export type ImportBatchInputItem =
  | { name: string; rawInput: string }
  | ClassifiedImportItem;

export interface LegacySubmissionsResult {
  submissions: Submission[];
  teamProgress: Record<string, TeamProgress>;
  teams: Record<string, TeamDefinition>;
  legacyUsers: Record<string, UserProfile>;
  eventMembers: Record<string, EventMember>;
}

export interface ExecuteBoardImportBatchParams {
  eventId: string;
  currentDocument: BoardDocument;
  items: ImportBatchInputItem[];
  isOnline: boolean;
  ensureEventMeta?: { setAsDefaultIfEmpty: boolean };
  persistence: BoardPersistenceAdapter;
}

export interface BoardImportBatchSummary {
  hasConfig: boolean;
  hasTiles: boolean;
  tileCount: number;
  pageTitle: string;
  submissionCount: number;
  teamCount: number;
  legacyUserCount: number;
  recalculated: boolean;
  warningCount: number;
}

export type BoardImportErrorCode =
  | 'empty'
  | 'invalid_item'
  | 'offline'
  | 'validation'
  | 'persistence';

export type ExecuteBoardImportBatchResult =
  | {
      ok: true;
      document: BoardDocument;
      boardChanged: boolean;
      boardSaved: boolean;
      hasConfig: boolean;
      hasTiles: boolean;
      warnings: BoardImportWarning[];
      summary: BoardImportBatchSummary;
    }
  | {
      ok: false;
      code: BoardImportErrorCode;
      title: string;
      error: string;
      boardSaved?: boolean;
      document?: BoardDocument;
      hasTiles?: boolean;
      warnings?: BoardImportWarning[];
    };

// ============================================================================
// Private Constants & Helpers
// ============================================================================

const IMPORT_KIND_PRIORITY: Record<DetectedImportKind, number> = {
  modern_2_0_board: 0,
  legacy_1_0_config: 1,
  legacy_1_0_tiles: 2,
  legacy_1_0_submissions: 3,
  unknown: 4,
};

const LEGACY_CONFIG_KEYS = new Set<string>([
  'defaultShape',
  'boardImage',
  'statusColors',
  'enablePrivateMode',
  'adminReviewMode',
  'allowSubmissionDeletion',
]);

const BOARD_CONFIG_OBJECT_KEYS = [
  'config',
  'globalConfig',
  'styles',
  'tiles',
  'tileOrder',
  'pageTitle',
  'boardTitle',
];

const TILE_SPECIFIC_KEYS = new Set([
  'tileid',
  'left (%)',
  'top (%)',
  'width (%)',
  'height (%)',
  'overrides (json)',
  'prerequisites',
]);

const TILE_BOARD_KEYS = new Set([...TILE_SPECIFIC_KEYS, 'bounds', 'points']);

const SUBMISSION_ONLY_KEYS = new Set([
  'team',
  'teamid',
  'evidence',
  'evidenceurl',
  'playernames',
  'additionalplayernames',
  'contributingplayers',
  'adminfeedback',
  'submissionid',
  'completiontimestamp',
]);

const RECOGNIZED_SUBMISSION_KEYS = new Set([
  'team',
  'teamid',
  'docid',
  'submissionid',
  'playernames',
  'additionalplayernames',
  'contributingplayers',
  'evidence',
  'evidenceurl',
  'status',
  'timestamp',
  'submittedat',
  'isverified',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function isClassifiedItem(item: ImportBatchInputItem): item is ClassifiedImportItem {
  return 'kind' in item && typeof item.kind === 'string';
}

function formatZodIssues(
  issues: Array<{ path: Array<string | number>; message: string }>
): string {
  return issues
    .slice(0, 5)
    .map((issue) =>
      issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
    )
    .join('; ');
}

function toStringOrNull(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val);
  return s.length > 0 ? s : null;
}

function toOptionalString(val: unknown): string | undefined {
  if (val === undefined || val === null) return undefined;
  const s = String(val);
  return s.length > 0 ? s : undefined;
}

function getFieldCI(row: Record<string, unknown>, candidates: string[]): unknown {
  for (const key of candidates) {
    const val = row[key];
    if (val !== undefined && val !== '') return val;
  }
  const lowerEntries = Object.entries(row).map(
    ([k, v]) => [k.toLowerCase().trim(), v] as const
  );
  for (const key of candidates) {
    const target = key.toLowerCase().trim();
    const found = lowerEntries.find(([k]) => k === target);
    if (found && found[1] !== undefined && found[1] !== '') return found[1];
  }
  return undefined;
}

function parseNumericClean(val: unknown, fallback: number): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val === 'string') {
    const parsed = parseFloat(val.replace(/px|deg|%/gi, '').trim());
    return Number.isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
}

function parseTimestampMs(val: unknown, fallback: number): number {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (isPlainObject(val) && typeof val.seconds === 'number') {
    const nanos = typeof val.nanoseconds === 'number' ? val.nanoseconds : 0;
    return val.seconds * 1000 + Math.floor(nanos / 1e6);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return fallback;
    const num = Number(trimmed);
    if (!Number.isNaN(num)) return num;
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallback;
}

function hasAnyKey(keys: Set<string>, candidates: Set<string>): boolean {
  for (const candidate of candidates) {
    if (keys.has(candidate)) return true;
  }
  return false;
}

function collectNormalizedKeys(rows: unknown[]): Set<string> {
  const keys = new Set<string>();
  const sample = rows.slice(0, 5);
  for (const row of sample) {
    if (isPlainObject(row)) {
      for (const key of Object.keys(row)) {
        keys.add(key.trim().toLowerCase());
      }
    }
  }
  return keys;
}

function classifyTabularRows(rows: unknown[]): 'tiles' | 'submissions' | 'unknown' {
  if (rows.length === 0) return 'unknown';
  const keys = collectNormalizedKeys(rows);
  if (hasAnyKey(keys, SUBMISSION_ONLY_KEYS) && !hasAnyKey(keys, TILE_BOARD_KEYS)) {
    return 'submissions';
  }
  if (hasAnyKey(keys, TILE_SPECIFIC_KEYS) && !hasAnyKey(keys, SUBMISSION_ONLY_KEYS)) {
    return 'tiles';
  }
  if (hasAnyKey(keys, RECOGNIZED_SUBMISSION_KEYS)) {
    return 'submissions';
  }
  if (hasAnyKey(keys, TILE_BOARD_KEYS)) {
    return 'tiles';
  }
  return 'unknown';
}

function isLegacyJsonPayload(parsed: unknown): boolean {
  if (Array.isArray(parsed)) return true;
  if (!isPlainObject(parsed)) return false;
  if ('globalConfig' in parsed || 'styles' in parsed) return true;
  if (Array.isArray(parsed.tiles)) return true;
  if (isPlainObject(parsed.config) && !('tileOrder' in parsed)) {
    const hasLegacyKey = Object.keys(parsed.config).some((k) => LEGACY_CONFIG_KEYS.has(k));
    if (hasLegacyKey && !isPlainObject(parsed.tiles)) return true;
  }
  return false;
}

function reconcileTileOrder(
  tiles: Record<string, TileDefinition>,
  rawOrder: string[]
): string[] {
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of rawOrder) {
    if (tiles[id] && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  for (const id of Object.keys(tiles)) {
    if (!seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  return order;
}

/**
 * RFC-4180 compliant CSV parser:
 * - Only double-quotes `"` delimit quoted fields (preserving OSRS apostrophes like `Osmumten's fang`)
 * - Doubled quotes `""` inside quoted fields unescape to a single `"`
 * - Embedded newlines inside quoted fields are preserved
 */
function parseCSV(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentVal = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentVal += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentVal += char;
      }
    } else {
      if (char === '"' && currentVal.length === 0) {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentVal.trim());
        currentVal = '';
      } else if (char === '\r' || char === '\n') {
        if (char === '\r' && nextChar === '\n') {
          i++;
        }
        currentRow.push(currentVal.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentVal = '';
      } else {
        currentVal += char;
      }
    }
  }

  currentRow.push(currentVal.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim());
  const records: Array<Record<string, string>> = [];

  for (let i = 1; i < rows.length; i++) {
    const rowValues = rows[i];
    const rowObj: Record<string, string> = {};
    headers.forEach((header, colIdx) => {
      if (header) {
        rowObj[header] = rowValues[colIdx] ?? '';
      }
    });
    records.push(rowObj);
  }

  log.debug(`parseCSV: Parsed ${records.length} rows with ${headers.length} headers.`);
  return records;
}

function parseEvidenceArray(items: unknown[]): EvidenceItem[] {
  return items.map((item, idx) => {
    if (isPlainObject(item)) {
      return {
        id: `ev_${idx + 1}`,
        label: String(item.name ?? item.label ?? `Evidence ${idx + 1}`),
        url: String(item.link ?? item.url ?? ''),
      };
    }
    return {
      id: `ev_${idx + 1}`,
      label: `Evidence ${idx + 1}`,
      url: typeof item === 'string' ? item : '',
    };
  });
}

function parseLegacyEvidence(rawEvidence: unknown): EvidenceItem[] {
  if (!rawEvidence) return [];
  if (Array.isArray(rawEvidence)) {
    return parseEvidenceArray(rawEvidence);
  }
  if (typeof rawEvidence === 'string') {
    const trimmed = rawEvidence.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parseEvidenceArray(parsed);
        }
      } catch {
        // Treat as plain URL string below
      }
    }
    return [{ id: 'ev_1', label: 'Evidence 1', url: trimmed }];
  }
  return [];
}

function parseLegacyHistory(rawHistory: unknown, fallbackTs: number): SubmissionHistoryEntry[] {
  let list: unknown[] = [];
  if (Array.isArray(rawHistory)) {
    list = rawHistory;
  } else if (typeof rawHistory === 'string' && rawHistory.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  return list.map((entry) => {
    const record = isPlainObject(entry) ? entry : {};
    const userObj = isPlainObject(record.user) ? record.user : {};
    const ts = parseTimestampMs(record.timestamp, fallbackTs);
    const changes: SubmissionChange[] = Array.isArray(record.changes)
      ? record.changes.map((c) => {
          const change = isPlainObject(c) ? c : {};
          return {
            field: String(change.field ?? 'Update'),
            from: String(change.from ?? ''),
            to: String(change.to ?? ''),
          };
        })
      : [];
    return {
      timestamp: ts,
      action: String(record.action ?? 'Legacy Update'),
      actorId: String(userObj.uid ?? userObj.id ?? record.actorId ?? 'legacy_import'),
      actorName: String(userObj.name ?? record.actorName ?? 'Legacy User'),
      notes: record.notes ? String(record.notes) : null,
      changes,
    };
  });
}

function parsePolygonPoints(raw: unknown): TilePoint[] {
  if (!Array.isArray(raw)) return [];
  const points: TilePoint[] = [];
  for (const pt of raw) {
    if (isPlainObject(pt) && typeof pt.x === 'number' && typeof pt.y === 'number') {
      points.push({ x: pt.x, y: pt.y });
    } else if (Array.isArray(pt) && pt.length >= 2 && typeof pt[0] === 'number' && typeof pt[1] === 'number') {
      points.push({ x: pt[0], y: pt[1] });
    }
  }
  return points;
}

function parseOptionalRecord(raw: unknown): Record<string, unknown> | null {
  return isPlainObject(raw) ? raw : null;
}

function parseCustomStyles(raw: unknown): Record<string, string> | null {
  if (!isPlainObject(raw)) return null;
  const styles: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined && v !== null) {
      styles[k] = String(v);
    }
  }
  return Object.keys(styles).length > 0 ? styles : null;
}

function convertLegacyBoardToModern2(
  rawInput: string | Record<string, unknown> | unknown[],
  options: {
    existingConfig?: EventConfig;
    virtualWidth?: number;
    virtualHeight?: number;
    eventId: string;
  }
): {
  config: EventConfig;
  packedTiles: PackedTilesDoc;
  hasConfig: boolean;
  hasTiles: boolean;
} {
  log.info('Converting legacy board data to modern 2.0 schema...');
  let legacyData: Record<string, unknown> = {};
  let isCsv = false;

  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new BoardEditorValidationError(`JSON parse error: ${message}`);
      }
      if (Array.isArray(parsed)) {
        legacyData = { tiles: parsed };
      } else if (isPlainObject(parsed)) {
        legacyData = parsed;
      } else {
        throw new BoardEditorValidationError(
          'Invalid JSON structure: expected an object or array.'
        );
      }
    } else {
      isCsv = true;
      const parsedRows = parseCSV(trimmed);
      if (parsedRows.length === 0) {
        throw new BoardEditorValidationError('CSV input is empty or has no data rows.');
      }
      legacyData = { tiles: parsedRows };
    }
  } else if (Array.isArray(rawInput)) {
    legacyData = { tiles: rawInput };
  } else {
    legacyData = rawInput;
  }

  const candidateBoardRows: unknown[] | null = Array.isArray(legacyData.tiles)
    ? legacyData.tiles
    : null;

  if (isCsv && candidateBoardRows && candidateBoardRows.length > 0) {
    const rowKeys = collectNormalizedKeys(candidateBoardRows);
    if (hasAnyKey(rowKeys, SUBMISSION_ONLY_KEYS) && !hasAnyKey(rowKeys, TILE_BOARD_KEYS)) {
      throw new BoardEditorValidationError(
        'This looks like a Legacy Submissions file, not a Board Tiles export. Use the unified import batch to import submissions.'
      );
    }
  }

  const now = Date.now();
  const base =
    options.existingConfig ??
    buildDefaultEventConfig({
      id: options.eventId,
      pageTitle: 'Imported Clan Bingo',
      boardTitle: 'Main Bingo Board',
      createdAt: now,
      updatedAt: now,
    });

  const rawConfig = isPlainObject(legacyData.config)
    ? legacyData.config
    : isPlainObject(legacyData.globalConfig)
      ? legacyData.globalConfig
      : {};
  const hasConfig =
    !isCsv &&
    (isPlainObject(legacyData.config) ||
      isPlainObject(legacyData.globalConfig) ||
      isPlainObject(legacyData.styles));

  const rawVirtualWidth = Number(
    options.virtualWidth ?? rawConfig.virtualWidth ?? base.virtualWidth ?? 3000
  );
  const rawVirtualHeight = Number(
    options.virtualHeight ?? rawConfig.virtualHeight ?? base.virtualHeight ?? 2000
  );
  const virtualWidth = clampVirtualDimension(rawVirtualWidth, 3000);
  const virtualHeight = clampVirtualDimension(rawVirtualHeight, 2000);

  const parsedStyles = isPlainObject(legacyData.styles)
    ? normalizeStatusStylesMap(legacyData.styles)
    : rawConfig.statusStyles !== undefined
      ? normalizeStatusStylesMap(rawConfig.statusStyles)
      : null;

  const statusStyles = parsedStyles ?? base.statusStyles ?? null;

  const rawMaxPageWidth =
    rawConfig.maxPageWidth !== undefined
      ? parseInt(String(rawConfig.maxPageWidth), 10)
      : base.maxPageWidth;

  const candidateConfig: Record<string, unknown> = {
    ...base,
    id: options.eventId || toOptionalString(rawConfig.id) || base.id || 'default',
    pageTitle:
      toOptionalString(rawConfig.pageTitle) ||
      toOptionalString(rawConfig.projectTitle) ||
      base.pageTitle ||
      'Imported Clan Bingo',
    boardTitle: toOptionalString(rawConfig.boardTitle) || base.boardTitle || 'Main Bingo Board',
    organizationName:
      toOptionalString(rawConfig.organizationName) || base.organizationName || 'Community Platform',
    description:
      rawConfig.description !== undefined ? toStringOrNull(rawConfig.description) : base.description,
    rulesUrl:
      rawConfig.rulesUrl !== undefined ? toStringOrNull(rawConfig.rulesUrl) : base.rulesUrl,
    rulesLabel:
      rawConfig.rulesLabel !== undefined ? toStringOrNull(rawConfig.rulesLabel) : base.rulesLabel,
    showRulesWhenCensored:
      rawConfig.showRulesWhenCensored !== undefined
        ? Boolean(rawConfig.showRulesWhenCensored)
        : base.showRulesWhenCensored,
    coverImageUrl:
      rawConfig.coverImageUrl !== undefined
        ? toStringOrNull(rawConfig.coverImageUrl)
        : base.coverImageUrl,
    censoredBoardImageUrl:
      rawConfig.censoredBoardImageUrl !== undefined
        ? toStringOrNull(rawConfig.censoredBoardImageUrl)
        : base.censoredBoardImageUrl,
    boardImageUrl:
      rawConfig.boardImageUrl !== undefined
        ? toStringOrNull(rawConfig.boardImageUrl)
        : base.boardImageUrl,
    virtualWidth,
    virtualHeight,
    boardVisibility:
      rawConfig.boardVisibility === 'private'
        ? 'private'
        : rawConfig.boardVisibility === 'public'
          ? 'public'
          : base.boardVisibility,
    setupModeEnabled:
      rawConfig.setupModeEnabled !== undefined
        ? Boolean(rawConfig.setupModeEnabled)
        : base.setupModeEnabled,
    censorTilesBeforeEvent:
      rawConfig.censorTilesBeforeEvent !== undefined
        ? Boolean(rawConfig.censorTilesBeforeEvent)
        : base.censorTilesBeforeEvent,
    scoreOnVerifiedOnly:
      rawConfig.scoreOnVerifiedOnly !== undefined
        ? Boolean(rawConfig.scoreOnVerifiedOnly)
        : base.scoreOnVerifiedOnly,
    unlockOnVerifiedOnly:
      rawConfig.unlockOnVerifiedOnly !== undefined
        ? Boolean(rawConfig.unlockOnVerifiedOnly)
        : base.unlockOnVerifiedOnly,
    enableOverviewPage:
      rawConfig.enableOverviewPage !== undefined
        ? Boolean(rawConfig.enableOverviewPage)
        : base.enableOverviewPage,
    adminPrivateViewPolicy:
      rawConfig.adminPrivateViewPolicy !== undefined
        ? rawConfig.adminPrivateViewPolicy
        : base.adminPrivateViewPolicy,
    wikiApiUrl:
      toOptionalString(rawConfig.wikiApiUrl) ||
      base.wikiApiUrl ||
      'https://oldschool.runescape.wiki/api.php',
    startTime:
      rawConfig.startTime !== undefined && rawConfig.startTime !== null
        ? parseTimestampMs(rawConfig.startTime, 0) || null
        : base.startTime,
    endTime:
      rawConfig.endTime !== undefined && rawConfig.endTime !== null
        ? parseTimestampMs(rawConfig.endTime, 0) || null
        : base.endTime,
    showTileNames:
      rawConfig.showTileNames !== undefined ? Boolean(rawConfig.showTileNames) : base.showTileNames,
    defaultTileLabelMode:
      rawConfig.defaultTileLabelMode === 'name' ||
      rawConfig.defaultTileLabelMode === 'id' ||
      rawConfig.defaultTileLabelMode === 'both' ||
      rawConfig.defaultTileLabelMode === 'none'
        ? rawConfig.defaultTileLabelMode
        : rawConfig.defaultTileLabelMode === null
          ? null
          : base.defaultTileLabelMode ?? null,
    showTilePointsBadge:
      rawConfig.showTilePointsBadge !== undefined
        ? Boolean(rawConfig.showTilePointsBadge)
        : base.showTilePointsBadge ?? true,
    tileLabelFontSize:
      rawConfig.tileLabelFontSize === null
        ? null
        : typeof rawConfig.tileLabelFontSize === 'number' &&
            Number.isFinite(rawConfig.tileLabelFontSize)
          ? Math.max(8, Math.min(120, rawConfig.tileLabelFontSize))
          : base.tileLabelFontSize ?? null,
    showScoreboard:
      rawConfig.showScoreboard !== undefined
        ? Boolean(rawConfig.showScoreboard)
        : base.showScoreboard,
    maxPageWidth: Number.isNaN(rawMaxPageWidth) ? 1600 : rawMaxPageWidth || 1600,
    welcomeMessage:
      rawConfig.welcomeMessage !== undefined
        ? toStringOrNull(rawConfig.welcomeMessage)
        : base.welcomeMessage,
    evidenceFieldLabel:
      toOptionalString(rawConfig.evidenceFieldLabel) ||
      base.evidenceFieldLabel ||
      'Evidence links:',
    loadFirstTeamByDefault:
      rawConfig.loadFirstTeamByDefault !== undefined
        ? Boolean(rawConfig.loadFirstTeamByDefault)
        : base.loadFirstTeamByDefault,
    discordGuildId:
      rawConfig.discordGuildId !== undefined
        ? toStringOrNull(rawConfig.discordGuildId)
        : base.discordGuildId,
    displayNamePreference:
      rawConfig.displayNamePreference === 'admin'
        ? 'admin'
        : rawConfig.displayNamePreference === 'discord'
          ? 'discord'
          : base.displayNamePreference,
    color: toOptionalString(rawConfig.color) || base.color || '#a0a0a0',
    statusStyles,
    themeOverrides:
      rawConfig.themeOverrides !== undefined
        ? parseOptionalRecord(rawConfig.themeOverrides)
        : base.themeOverrides,
    createdAt: parseTimestampMs(rawConfig.createdAt, base.createdAt || now),
    updatedAt: now,
  };

  const configCheck = EventConfigSchema.safeParse(candidateConfig);
  if (!configCheck.success) {
    throw new BoardEditorValidationError(
      `Invalid legacy config: ${formatZodIssues(configCheck.error.issues)}`
    );
  }
  const config = configCheck.data;

  const defaultShape: TileShape = getConfigDefaultShape(config) || 'rectangle';

  const rawTilesList: unknown[] = Array.isArray(legacyData.tiles)
    ? legacyData.tiles
    : isPlainObject(legacyData.tiles)
      ? Object.values(legacyData.tiles)
      : [];

  const tilesRecord: Record<string, TileDefinition> = {};
  const tileOrder: string[] = [];

  rawTilesList.forEach((rawEntry, idx) => {
    const raw = isPlainObject(rawEntry) ? rawEntry : {};
    const rawId = getFieldCI(raw, ['TileID', 'id', 'tileID', 'docId']);
    const tileId = String(rawId ?? `tile_${idx + 1}`).trim();

    const leftPct = parseNumericClean(getFieldCI(raw, ['Left (%)', 'left', 'Left']), 10);
    const topPct = parseNumericClean(getFieldCI(raw, ['Top (%)', 'top', 'Top']), 10);
    const widthPct = parseNumericClean(getFieldCI(raw, ['Width (%)', 'width', 'Width']), 10);
    const heightPct = parseNumericClean(getFieldCI(raw, ['Height (%)', 'height', 'Height']), 10);

    const x = Math.round((leftPct / 100) * virtualWidth);
    const y = Math.round((topPct / 100) * virtualHeight);
    const width = Math.max(24, Math.round((widthPct / 100) * virtualWidth));
    const height = Math.max(24, Math.round((heightPct / 100) * virtualHeight));

    const rawShape = getFieldCI(raw, ['Shape', 'shape']);
    const shape: TileShape = rawShape
      ? normalizeShapeName(String(rawShape), defaultShape)
      : defaultShape;

    let overrides: Record<string, Record<string, unknown>> | null = null;
    const rawOverrides = getFieldCI(raw, ['Overrides (JSON)', 'overrides']);
    if (typeof rawOverrides === 'string' && rawOverrides.trim()) {
      try {
        const parsedOverrides: unknown = JSON.parse(rawOverrides);
        overrides = normalizeTileOverridesMap(parsedOverrides);
      } catch {
        overrides = null;
      }
    } else if (isPlainObject(rawOverrides)) {
      overrides = normalizeTileOverridesMap(rawOverrides);
    }

    const rawPoints = getFieldCI(raw, ['Points', 'points']);
    let points = 1;
    if (Array.isArray(rawPoints) && rawPoints.length > 0) {
      points = parseNumericClean(rawPoints[0], 1);
    } else if (rawPoints !== undefined) {
      points = parseNumericClean(rawPoints, 1);
    }

    const rotation = parseNumericClean(getFieldCI(raw, ['Rotation', 'rotation']), 0);
    const rawPrereqs = getFieldCI(raw, ['Prerequisites', 'prerequisites']);

    const tileDef: TileDefinition = {
      id: tileId,
      docId: toOptionalString(raw.docId) || tileId,
      name: String(getFieldCI(raw, ['Name', 'title', 'name']) ?? `Tile ${tileId}`),
      description: String(getFieldCI(raw, ['Description', 'description']) ?? ''),
      points,
      shape,
      polygonPoints: parsePolygonPoints(raw.polygonPoints),
      bounds: { x, y, width, height },
      rotation,
      prerequisites: parsePrerequisites(rawPrereqs),
      overrides,
      iconUrl: toStringOrNull(raw.iconUrl) || toStringOrNull(raw.stampImageUrl),
      wikiUrl: toStringOrNull(raw.wikiUrl) || toStringOrNull(raw.wiki),
      tier: toStringOrNull(raw.tier),
      category: toStringOrNull(raw.category),
      isCensored: Boolean(raw.isCensored),
      customStyles: parseCustomStyles(raw.customStyles),
    };

    tilesRecord[tileId] = tileDef;
    tileOrder.push(tileId);
  });

  const packedCheck = PackedTilesDocSchema.safeParse({
    eventId: config.id,
    tiles: tilesRecord,
    tileOrder,
    version: 2,
    updatedAt: now,
  });
  if (!packedCheck.success) {
    throw new BoardEditorValidationError(
      `Invalid legacy tiles: ${formatZodIssues(packedCheck.error.issues)}`
    );
  }

  log.info(
    `convertLegacyBoardToModern2: Packed ${tileOrder.length} tiles for "${config.pageTitle}" (defaultShape=${defaultShape}).`
  );

  return {
    config,
    packedTiles: packedCheck.data,
    hasConfig,
    hasTiles: tileOrder.length > 0,
  };
}

function parseLegacySubmissionRows(rawInput: string): Record<string, unknown>[] {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new BoardEditorValidationError('No submissions data provided.');
  }

  let rows: unknown[];
  if (trimmed.startsWith('{')) {
    let parsedObj: unknown;
    try {
      parsedObj = JSON.parse(trimmed);
    } catch (err) {
      throw new BoardEditorValidationError(
        `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (
      isPlainObject(parsedObj) &&
      BOARD_CONFIG_OBJECT_KEYS.some((key) => key in parsedObj)
    ) {
      throw new BoardEditorValidationError(
        'This looks like a Board/Config JSON file, not a Legacy Submissions export. Classify it as a board import instead.'
      );
    }

    throw new BoardEditorValidationError(
      'Legacy Submissions JSON must be an array of submission objects (starting with "["), not a JSON object.'
    );
  }

  if (trimmed.startsWith('[')) {
    let parsedArray: unknown;
    try {
      parsedArray = JSON.parse(trimmed);
    } catch (err) {
      throw new BoardEditorValidationError(
        `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    if (!Array.isArray(parsedArray) || parsedArray.length === 0) {
      throw new BoardEditorValidationError('Submissions JSON array is empty or invalid.');
    }
    rows = parsedArray;
  } else {
    rows = parseCSV(trimmed);
    if (rows.length === 0) {
      throw new BoardEditorValidationError('Submissions CSV is empty or has no data rows.');
    }
  }

  const subKeys = collectNormalizedKeys(rows);
  if (hasAnyKey(subKeys, TILE_SPECIFIC_KEYS) && !hasAnyKey(subKeys, SUBMISSION_ONLY_KEYS)) {
    throw new BoardEditorValidationError(
      'This looks like a Legacy Tiles CSV/JSON file, not a Submissions export. Classify it as a tiles import instead.'
    );
  }
  if (!hasAnyKey(subKeys, RECOGNIZED_SUBMISSION_KEYS)) {
    throw new BoardEditorValidationError(
      'Unrecognized submissions format. Expected columns such as Team, id/tileId, Status, PlayerNames, or Evidence.'
    );
  }

  return rows.map((row) => (isPlainObject(row) ? row : {}));
}

function convertLegacySubmissionsBatch(
  rawInputs: string[],
  eventId: string,
  tilesMap: Record<string, TileDefinition>,
  scoreOnVerifiedOnly: boolean
): LegacySubmissionsResult {
  log.info(
    `Converting ${rawInputs.length} legacy submission file(s) for event [${eventId}]...`
  );

  // Parse and validate every file before building the merged dataset
  const allRows: Record<string, unknown>[] = [];
  for (const rawInput of rawInputs) {
    allRows.push(...parseLegacySubmissionRows(rawInput));
  }

  const submissionsById = new Map<string, Submission>();
  const teamProgressMap: Record<string, TeamProgress> = {};
  const teamsMap: Record<string, TeamDefinition> = {};
  const legacyUsersMap: Record<string, UserProfile> = {};
  const eventMembersMap: Record<string, EventMember> = {};
  const now = Date.now();

  const ensureLegacyUserAndTeam = (playerName: string, teamId: string): string => {
    const uid = makeLegacyAccountUid(playerName);
    if (!legacyUsersMap[uid]) {
      legacyUsersMap[uid] = {
        uid,
        discordId: uid,
        isLegacyAccount: true,
        hasLoggedIn: false,
        isSiteAdmin: false,
        discordUsername: null,
        discordDisplayName: null,
        discordGuildProfiles: {},
        username: '',
        displayName: playerName,
        avatarUrl: null,
        privilegedViewMode: 'competitor',
        createdForEventId: eventId,
        createdAt: now,
        updatedAt: now,
      };
    }

    if (!eventMembersMap[uid]) {
      eventMembersMap[uid] = {
        uid,
        discordId: uid,
        eventId,
        role: 'player',
        teamId,
        isCaptain: false,
        adminName: playerName,
        forceAdminName: true,
        displayName: playerName,
        avatarUrl: null,
        updatedAt: now,
      };
    }

    const team = teamsMap[teamId];
    if (team && !team.roster.some((r) => r.uid === uid)) {
      const rosterEntry: TeamRosterMember = {
        uid,
        discordId: uid,
        displayName: playerName,
        avatarUrl: null,
        isCaptain: false,
        isLegacyAccount: true,
        hasLoggedIn: false,
      };
      team.roster.push(rosterEntry);
      if (!team.members.includes(playerName)) {
        team.members.push(playerName);
      }
    }
    return uid;
  };

  allRows.forEach((raw, idx) => {
    const subId = String(raw.docId ?? raw.submissionId ?? `sub_legacy_${idx + 1}`).trim();
    const teamId = String(raw.Team ?? raw.teamId ?? 'unknown_team').trim();
    const tileId = String(raw.id ?? raw.tileId ?? 'unknown_tile').trim();

    if (!teamsMap[teamId]) {
      const pair = getLegacyAssignedColorPair(Object.keys(teamsMap).length);
      teamsMap[teamId] = {
        id: teamId,
        name: toOptionalString(raw.teamName) || teamId,
        primaryColor: pair.primaryColor,
        secondaryColor: pair.secondaryColor,
        color: pair.primaryColor,
        captainId: null,
        captainName: null,
        iconUrl: null,
        bannerUrl: null,
        members: [],
        roster: [],
        votedMvpIds: [],
        createdAt: now,
        updatedAt: now,
      };
    }

    const status = resolveLegacySubmissionStatus(raw);
    const isVerified = status === 'verified';
    const submittedAt = parseTimestampMs(raw.Timestamp ?? raw.submittedAt, now);
    const completedAt =
      status === 'verified' || status === 'submitted'
        ? parseTimestampMs(raw.CompletionTimestamp ?? raw.completedAt, submittedAt)
        : null;

    const rawNamesStr = raw.PlayerNames ?? raw.AdditionalPlayerNames;
    const players: string[] =
      rawNamesStr !== undefined && rawNamesStr !== null && String(rawNamesStr).trim() !== ''
        ? String(rawNamesStr)
            .split(/[,;]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : Array.isArray(raw.contributingPlayers)
          ? raw.contributingPlayers.map((s) => String(s).trim()).filter(Boolean)
          : [];

    const playerIds = players.map((p) => ensureLegacyUserAndTeam(p, teamId));
    const evidence = parseLegacyEvidence(raw.Evidence ?? raw.evidence ?? raw.evidenceUrl);
    const primaryUrl = evidence.find((e) => e.url)?.url || null;

    const parsedHistory = parseLegacyHistory(raw.history, submittedAt);
    const history: SubmissionHistoryEntry[] =
      parsedHistory.length > 0
        ? parsedHistory
        : [
            {
              timestamp: submittedAt,
              action: 'Legacy Import',
              actorId: 'legacy_import',
              actorName: 'Legacy Import',
              notes: 'Imported from legacy dataset',
              changes: [],
            },
          ];

    const submitterName = players[0] || history[0]?.actorName || 'Legacy Player';
    const submitterUid = playerIds[0] || makeLegacyAccountUid(submitterName);

    const tile = tilesMap[tileId];
    const isArchived = raw.IsArchived === true || raw.IsArchived === 'true';

    const sub: Submission = {
      id: subId,
      eventId,
      tileId,
      tileName: tile?.name || toStringOrNull(raw.tileName),
      teamId,
      teamName: teamsMap[teamId].name,
      submittedBy: {
        uid: submitterUid,
        discordId: submitterUid,
        displayName: submitterName,
        avatarUrl: null,
      },
      contributingPlayerIds: playerIds,
      contributingPlayers: players,
      evidence,
      evidenceUrl: primaryUrl,
      notes: toStringOrNull(raw.Notes) ?? toStringOrNull(raw.notes),
      status,
      adminFeedback: toStringOrNull(raw.AdminFeedback) ?? toStringOrNull(raw.adminFeedback),
      reviewedBy: isVerified
        ? { discordId: 'legacy_admin', displayName: 'Legacy Admin' }
        : null,
      reviewedAt: isVerified ? completedAt ?? submittedAt : null,
      submittedAt,
      completedAt,
      isArchived,
      history,
    };

    submissionsById.set(subId, sub);
  });

  const submissions = Array.from(submissionsById.values());

  const activeTeamIds = new Set<string>();
  for (const sub of submissions) {
    if (!sub.isArchived) {
      activeTeamIds.add(sub.teamId);
    }
  }
  for (const teamId of activeTeamIds) {
    teamProgressMap[teamId] = buildTeamProgress({
      teamId,
      submissions,
      tiles: tilesMap,
      rules: { scoreOnVerifiedOnly },
      updatedAt: now,
    });
  }

  // Runtime Zod validation across all generated records
  for (const user of Object.values(legacyUsersMap)) {
    const check = UserProfileSchema.safeParse(user);
    if (!check.success) {
      throw new BoardEditorValidationError(
        `Invalid legacy user "${user.uid}": ${formatZodIssues(check.error.issues)}`
      );
    }
  }
  for (const team of Object.values(teamsMap)) {
    const check = TeamDefinitionSchema.safeParse(team);
    if (!check.success) {
      throw new BoardEditorValidationError(
        `Invalid legacy team "${team.id}": ${formatZodIssues(check.error.issues)}`
      );
    }
  }
  for (const member of Object.values(eventMembersMap)) {
    const check = EventMemberSchema.safeParse(member);
    if (!check.success) {
      throw new BoardEditorValidationError(
        `Invalid legacy member "${member.uid}": ${formatZodIssues(check.error.issues)}`
      );
    }
  }
  for (const sub of submissions) {
    const check = SubmissionSchema.safeParse(sub);
    if (!check.success) {
      throw new BoardEditorValidationError(
        `Invalid legacy submission "${sub.id}": ${formatZodIssues(check.error.issues)}`
      );
    }
  }
  for (const progress of Object.values(teamProgressMap)) {
    const check = TeamProgressSchema.safeParse(progress);
    if (!check.success) {
      throw new BoardEditorValidationError(
        `Invalid team progress "${progress.teamId}": ${formatZodIssues(check.error.issues)}`
      );
    }
  }

  log.info(
    `convertLegacySubmissionsBatch: Merged ${submissions.length} submissions across ${Object.keys(teamsMap).length} teams and ${Object.keys(legacyUsersMap).length} legacy accounts.`
  );

  return {
    submissions,
    teamProgress: teamProgressMap,
    teams: teamsMap,
    legacyUsers: legacyUsersMap,
    eventMembers: eventMembersMap,
  };
}

function sanitizeAndDiagnoseTiles(
  tiles: Record<string, TileDefinition>
): { sanitizedTiles: Record<string, TileDefinition>; warnings: BoardImportWarning[] } {
  const warnings: BoardImportWarning[] = [];
  const sanitizedTiles: Record<string, TileDefinition> = {};
  for (const [id, tile] of Object.entries(tiles)) {
    const clean = sanitizeTilePrerequisites(id, getNormalizedPrereqGroups(tile));
    if (clean.strippedSelfRefs > 0) {
      warnings.push({
        code: 'self_reference_stripped',
        tileId: id,
        message: `Removed ${clean.strippedSelfRefs} self-referencing prerequisite(s) from tile "${id}".`,
      });
    }
    if (clean.strippedEmptyGroups > 0) {
      warnings.push({
        code: 'empty_group_stripped',
        tileId: id,
        message: `Removed ${clean.strippedEmptyGroups} empty prerequisite group(s) from tile "${id}".`,
      });
    }
    sanitizedTiles[id] = {
      ...tile,
      id,
      docId: tile.docId || id,
      prerequisites: clean.prerequisites,
    };
  }
  warnings.push(...diagnoseBoardPrerequisites(sanitizedTiles));
  return { sanitizedTiles, warnings };
}

// ============================================================================
// Public Interface
// ============================================================================

export function classifyImportPayload(
  rawInput: string,
  name: string = 'Pasted Input'
): ClassifiedImportItem {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      name,
      rawInput,
      kind: 'unknown',
      label: 'Empty Input',
      detail: '',
      error: 'Input is empty.',
    };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      return {
        name,
        rawInput,
        kind: 'unknown',
        label: 'Invalid JSON',
        detail: '',
        error: err instanceof Error ? err.message : 'Unable to parse JSON.',
      };
    }

    if (Array.isArray(parsed)) {
      const rowKind = classifyTabularRows(parsed);
      if (rowKind === 'submissions') {
        return {
          name,
          rawInput,
          kind: 'legacy_1_0_submissions',
          label: 'Legacy 1.0 Submissions JSON',
          detail: `${parsed.length} rows`,
        };
      }
      if (rowKind === 'tiles') {
        return {
          name,
          rawInput,
          kind: 'legacy_1_0_tiles',
          label: 'Legacy 1.0 Tiles JSON',
          detail: `${parsed.length} tiles`,
        };
      }
      return {
        name,
        rawInput,
        kind: 'unknown',
        label: 'Unrecognized JSON Array',
        detail: '',
        error: 'Array items do not match tile or submission columns.',
      };
    }

    if (isPlainObject(parsed)) {
      if (isLegacyJsonPayload(parsed)) {
        const parts: string[] = [];
        const rawConfig = isPlainObject(parsed.config)
          ? parsed.config
          : isPlainObject(parsed.globalConfig)
            ? parsed.globalConfig
            : null;
        if (rawConfig && typeof rawConfig.pageTitle === 'string' && rawConfig.pageTitle.trim()) {
          parts.push(`"${rawConfig.pageTitle.trim()}"`);
        }
        if (isPlainObject(parsed.styles)) {
          parts.push(`${Object.keys(parsed.styles).length} styles`);
        }
        const tileCount = Array.isArray(parsed.tiles)
          ? parsed.tiles.length
          : isPlainObject(parsed.tiles)
            ? Object.keys(parsed.tiles).length
            : 0;
        if (tileCount > 0) {
          parts.push(`${tileCount} tiles`);
        }
        return {
          name,
          rawInput,
          kind: 'legacy_1_0_config',
          label: 'Legacy 1.0 Config JSON',
          detail: parts.length > 0 ? parts.join(' · ') : 'config / styles',
        };
      }

      if (isPlainObject(parsed.tiles) || isPlainObject(parsed.config)) {
        const parts: string[] = [];
        if (isPlainObject(parsed.config)) {
          parts.push('config');
        }
        if (isPlainObject(parsed.tiles)) {
          parts.push(`${Object.keys(parsed.tiles).length} tiles`);
        }
        return {
          name,
          rawInput,
          kind: 'modern_2_0_board',
          label: 'Modern 2.0 Board JSON',
          detail: parts.length > 0 ? parts.join(' · ') : 'board export',
        };
      }
    }

    return {
      name,
      rawInput,
      kind: 'unknown',
      label: 'Unrecognized JSON',
      detail: '',
      error: 'Expected 2.0 Board JSON (config/tiles) or Legacy 1.0 Config JSON (config/styles).',
    };
  }

  let rows: Array<Record<string, string>>;
  try {
    rows = parseCSV(trimmed);
  } catch (err) {
    return {
      name,
      rawInput,
      kind: 'unknown',
      label: 'Invalid CSV',
      detail: '',
      error: err instanceof Error ? err.message : 'Unable to parse CSV.',
    };
  }

  const csvKind = classifyTabularRows(rows);
  if (csvKind === 'submissions') {
    return {
      name,
      rawInput,
      kind: 'legacy_1_0_submissions',
      label: 'Legacy 1.0 Submissions CSV',
      detail: `${rows.length} rows`,
    };
  }
  if (csvKind === 'tiles') {
    return {
      name,
      rawInput,
      kind: 'legacy_1_0_tiles',
      label: 'Legacy 1.0 Tiles CSV',
      detail: `${rows.length} tiles`,
    };
  }

  return {
    name,
    rawInput,
    kind: 'unknown',
    label: 'Unrecognized CSV',
    detail: '',
    error:
      'CSV headers do not match Legacy Tiles (TileID, Left (%), ...) or Legacy Submissions (Team, PlayerNames, Evidence, ...).',
  };
}

export function orderImportItems<T extends { kind: DetectedImportKind }>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const diff = IMPORT_KIND_PRIORITY[a.item.kind] - IMPORT_KIND_PRIORITY[b.item.kind];
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map((entry) => entry.item);
}

export function importBoardPayload(
  rawInput: string,
  currentDoc: BoardDocument,
  eventId: string
): BoardImportResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new BoardEditorValidationError(
      'No import data provided. Choose a JSON or CSV file or paste its contents first.'
    );
  }

  let format: BoardImportFormat;
  let hasConfig = false;
  let hasTiles = false;
  let nextConfig: EventConfig = { ...currentDoc.config, id: eventId };
  let nextTiles: Record<string, TileDefinition> = { ...currentDoc.tiles };
  let nextOrder: string[] = [...currentDoc.tileOrder];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new BoardEditorValidationError(
        `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (isLegacyJsonPayload(parsed)) {
      format = 'legacy_1_0_json';
      const migrated = convertLegacyBoardToModern2(
        Array.isArray(parsed) ? parsed : (parsed as Record<string, unknown>),
        {
          existingConfig: currentDoc.config,
          eventId,
        }
      );
      hasConfig = migrated.hasConfig;
      hasTiles = migrated.hasTiles;
      nextConfig = { ...migrated.config, id: eventId };
      if (migrated.hasTiles) {
        nextTiles = migrated.packedTiles.tiles;
        nextOrder = reconcileTileOrder(nextTiles, migrated.packedTiles.tileOrder);
      }
    } else if (
      isPlainObject(parsed) &&
      (isPlainObject(parsed.tiles) || isPlainObject(parsed.config))
    ) {
      format = 'modern_2_0';

      if (isPlainObject(parsed.config)) {
        const mergedConfig = {
          ...currentDoc.config,
          ...parsed.config,
          id: eventId,
        };
        const configCheck = EventConfigSchema.safeParse(mergedConfig);
        if (!configCheck.success) {
          throw new BoardEditorValidationError(
            `Invalid 2.0 config: ${formatZodIssues(configCheck.error.issues)}`
          );
        }
        nextConfig = {
          ...configCheck.data,
          id: eventId,
          virtualWidth: clampVirtualDimension(configCheck.data.virtualWidth, 3000),
          virtualHeight: clampVirtualDimension(configCheck.data.virtualHeight, 2000),
        };
        hasConfig = true;
      }

      if (isPlainObject(parsed.tiles)) {
        const tileKeys = Object.keys(parsed.tiles);
        const candidateOrder = Array.isArray(parsed.tileOrder)
          ? parsed.tileOrder.map(String)
          : tileKeys;
        const packedCheck = PackedTilesDocSchema.safeParse({
          eventId,
          tiles: parsed.tiles,
          tileOrder: candidateOrder,
          version: typeof parsed.version === 'number' ? parsed.version : 2,
          updatedAt: Date.now(),
        });
        if (!packedCheck.success) {
          throw new BoardEditorValidationError(
            `Invalid 2.0 tiles: ${formatZodIssues(packedCheck.error.issues)}`
          );
        }
        nextTiles = packedCheck.data.tiles;
        nextOrder = reconcileTileOrder(nextTiles, packedCheck.data.tileOrder);
        hasTiles = true;
      } else if (Array.isArray(parsed.tileOrder)) {
        nextOrder = reconcileTileOrder(nextTiles, parsed.tileOrder.map(String));
      }
    } else {
      throw new BoardEditorValidationError(
        'Invalid JSON structure: expected a 2.0 board export (with "tiles" and/or "config") or a Legacy 1.0 export (with "config" / "styles").'
      );
    }
  } else {
    format = 'legacy_1_0_csv';
    const migrated = convertLegacyBoardToModern2(trimmed, {
      existingConfig: currentDoc.config,
      eventId,
    });
    hasConfig = migrated.hasConfig;
    hasTiles = migrated.hasTiles;
    nextConfig = { ...migrated.config, id: eventId };
    if (migrated.hasTiles) {
      nextTiles = migrated.packedTiles.tiles;
      nextOrder = reconcileTileOrder(nextTiles, migrated.packedTiles.tileOrder);
    }
  }

  // Shared config-only shape backfill (upgrades default 'rectangle' tiles)
  if (!hasTiles && hasConfig && nextOrder.length > 0) {
    nextTiles = applyConfigShapeBackfill(nextTiles, nextConfig);
  }

  const { sanitizedTiles, warnings } = sanitizeAndDiagnoseTiles(nextTiles);

  return {
    document: {
      config: { ...nextConfig, id: eventId },
      tiles: sanitizedTiles,
      tileOrder: nextOrder,
    },
    format,
    hasConfig,
    hasTiles,
    tileCount: nextOrder.length,
    warnings,
  };
}

export function serializeBoardExport(doc: BoardDocument): string {
  return JSON.stringify(
    {
      config: doc.config,
      tiles: doc.tiles,
      tileOrder: doc.tileOrder,
    },
    null,
    2
  );
}

export async function executeBoardImportBatch(
  params: ExecuteBoardImportBatchParams
): Promise<ExecuteBoardImportBatchResult> {
  const { eventId, currentDocument, items, isOnline, ensureEventMeta, persistence } = params;

  const nonEmpty = items.filter((item) => item.rawInput.trim().length > 0);
  if (nonEmpty.length === 0) {
    return {
      ok: false,
      code: 'empty',
      title: 'No Import Data Provided',
      error: 'Choose one or more JSON/CSV files or paste contents before importing.',
    };
  }

  const classified = orderImportItems(
    nonEmpty.map((item) =>
      isClassifiedItem(item) ? item : classifyImportPayload(item.rawInput, item.name)
    )
  );

  const invalid = classified.find((item) => item.kind === 'unknown');
  if (invalid) {
    return {
      ok: false,
      code: 'invalid_item',
      title: `Unrecognized File: ${invalid.name}`,
      error: invalid.error || 'Format not recognized.',
    };
  }

  const boardItems = classified.filter((item) => item.kind !== 'legacy_1_0_submissions');
  const submissionItems = classified.filter((item) => item.kind === 'legacy_1_0_submissions');

  // All-or-nothing offline guard: reject any batch containing submissions upfront
  if (submissionItems.length > 0 && !isOnline) {
    return {
      ok: false,
      code: 'offline',
      title: 'Offline',
      error:
        boardItems.length > 0
          ? 'Importing submissions requires an active Firebase connection. Remove submission files to import the board offline, or reconnect.'
          : 'Importing submissions requires an active Firebase connection.',
    };
  }

  // Upfront in-memory transformation & validation across the entire ordered batch
  let workingDoc = currentDocument;
  let hasConfig = false;
  let hasTiles = false;
  const sanitizationWarningsByTile = new Map<string, BoardImportWarning[]>();

  try {
    for (const item of boardItems) {
      const res = importBoardPayload(item.rawInput, workingDoc, eventId);
      workingDoc = res.document;
      hasConfig = hasConfig || res.hasConfig;
      hasTiles = hasTiles || res.hasTiles;

      if (res.hasTiles) {
        sanitizationWarningsByTile.clear();
      }
      for (const warning of res.warnings) {
        if (
          warning.code === 'self_reference_stripped' ||
          warning.code === 'empty_group_stripped'
        ) {
          const existing = sanitizationWarningsByTile.get(warning.tileId) ?? [];
          existing.push(warning);
          sanitizationWarningsByTile.set(warning.tileId, existing);
        }
      }
    }
  } catch (err) {
    return {
      ok: false,
      code: 'validation',
      title: 'Import Failed',
      error: err instanceof Error ? err.message : 'Board import failed.',
    };
  }

  const warnings: BoardImportWarning[] = [];
  if (boardItems.length > 0) {
    for (const [tileId, tileWarnings] of sanitizationWarningsByTile.entries()) {
      if (workingDoc.tiles[tileId]) {
        warnings.push(...tileWarnings);
      }
    }
    warnings.push(...diagnoseBoardPrerequisites(workingDoc.tiles));
  }

  let mergedSubmissions: LegacySubmissionsResult | null = null;
  if (submissionItems.length > 0) {
    try {
      mergedSubmissions = convertLegacySubmissionsBatch(
        submissionItems.map((item) => item.rawInput),
        eventId,
        workingDoc.tiles,
        workingDoc.config.scoreOnVerifiedOnly
      );
    } catch (err) {
      return {
        ok: false,
        code: 'validation',
        title: 'Import Failed',
        error: err instanceof Error ? err.message : 'Submissions import failed.',
      };
    }
  }

  // Offline board-only path: return updated document for local draft without persistence writes
  if (!isOnline) {
    return {
      ok: true,
      document: workingDoc,
      boardChanged: true,
      boardSaved: false,
      hasConfig,
      hasTiles,
      warnings,
      summary: {
        hasConfig,
        hasTiles,
        tileCount: workingDoc.tileOrder.length,
        pageTitle: workingDoc.config.pageTitle,
        submissionCount: 0,
        teamCount: 0,
        legacyUserCount: 0,
        recalculated: false,
        warningCount: warnings.length,
      },
    };
  }

  let boardSaved = false;
  try {
    if (boardItems.length > 0) {
      await persistence.saveBoard({
        eventId,
        document: workingDoc,
        ensureEventMeta,
      });
      boardSaved = true;
    }

    let submissionSummary: LegacySubmissionsImportSummary | null = null;
    if (mergedSubmissions) {
      submissionSummary = await persistence.importLegacySubmissions({
        eventId,
        result: mergedSubmissions,
        ensureEventMeta: ensureEventMeta
          ? {
              config: workingDoc.config,
              setAsDefaultIfEmpty: ensureEventMeta.setAsDefaultIfEmpty,
            }
          : undefined,
      });
    }

    const scoreRuleChanged =
      workingDoc.config.scoreOnVerifiedOnly !== currentDocument.config.scoreOnVerifiedOnly;
    let recalculated = false;
    if (
      submissionItems.length === 0 &&
      (hasTiles || scoreRuleChanged) &&
      persistence.recalculateEventProgress
    ) {
      await persistence.recalculateEventProgress(eventId);
      recalculated = true;
    }

    return {
      ok: true,
      document: workingDoc,
      boardChanged: boardItems.length > 0,
      boardSaved,
      hasConfig,
      hasTiles,
      warnings,
      summary: {
        hasConfig,
        hasTiles,
        tileCount: workingDoc.tileOrder.length,
        pageTitle: workingDoc.config.pageTitle,
        submissionCount: submissionSummary?.submissionCount ?? 0,
        teamCount: submissionSummary?.teamCount ?? 0,
        legacyUserCount: submissionSummary?.legacyUserCount ?? 0,
        recalculated,
        warningCount: warnings.length,
      },
    };
  } catch (err) {
    return {
      ok: false,
      code: 'persistence',
      title: 'Import Failed',
      error: err instanceof Error ? err.message : 'Error importing files.',
      boardSaved,
      document: boardSaved ? workingDoc : undefined,
      hasTiles: boardSaved ? hasTiles : undefined,
      warnings: boardSaved ? warnings : undefined,
    };
  }
}
