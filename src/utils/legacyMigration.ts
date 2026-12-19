import {
  makeLegacyAccountUid,
  type EventConfig,
  type EventMember,
  type EvidenceItem,
  type PackedTilesDoc,
  type StatusStyleDefinition,
  type Submission,
  type SubmissionChange,
  type SubmissionHistoryEntry,
  type TeamDefinition,
  type TeamProgress,
  type TeamRosterMember,
  type TileDefinition,
  type TileShape,
  type UserProfile,
} from '../types';
import { parsePrerequisites } from './prerequisites';
import { normalizeShapeName } from './styles';
import { createLogger } from './logger';

const log = createLogger('Migration');

/**
 * Parses legacy 1.0 style objects into modern StatusStyleDefinition mappings
 */
export function parseLegacyStyles(rawStyles: any): Record<string, StatusStyleDefinition> {
  const result: Record<string, StatusStyleDefinition> = {};
  if (!rawStyles || typeof rawStyles !== 'object') return result;

  const STATUS_NAME_MAP: Record<string, string> = {
    locked: 'locked',
    unlocked: 'unlocked',
    submitted: 'submitted',
    verified: 'verified',
    'requires action': 'needs_action',
    requiresaction: 'needs_action',
    'needs action': 'needs_action',
    needsaction: 'needs_action',
    'partially complete': 'partially_complete',
    partiallycomplete: 'partially_complete',
    'in progress': 'partially_complete',
    in_progress: 'partially_complete',
    rejected: 'needs_action',
  };

  const parseNum = (v: any, fallback: number): number => {
    if (typeof v === 'number' && !isNaN(v)) return v;
    if (typeof v === 'string') {
      const parsed = parseFloat(v.replace(/px|deg|%/gi, '').trim());
      return isNaN(parsed) ? fallback : parsed;
    }
    return fallback;
  };

  for (const [key, val] of Object.entries(rawStyles)) {
    if (!val || typeof val !== 'object') continue;
    const normalizedKey = STATUS_NAME_MAP[key.toLowerCase().trim()] || key.toLowerCase().trim();
    const styleObj = val as Record<string, any>;

    result[normalizedKey] = {
      color: styleObj.color || '#000000',
      opacity: parseNum(styleObj.opacity, 0.4),
      borderColor: styleObj.borderColor || 'transparent',
      borderWidth: parseNum(styleObj.borderWidth, 0),
      hoverBorderColor: styleObj.hoverBorderColor || '#00b8d4',
      hoverBorderWidth: parseNum(styleObj.hoverBorderWidth, 4),
      stampImageUrl: styleObj.stampImageUrl || null,
      stampScale: parseNum(styleObj.stampScale, 1),
      stampRotation: parseNum(styleObj.stampRotation, 0),
      stampPosition: styleObj.stampPosition || 'center',
      useStampByDefault: Boolean(styleObj.useStampByDefault),
      shape: styleObj.shape ? String(styleObj.shape).toLowerCase() : null,
    };
  }

  log.debug(`parseLegacyStyles: Parsed ${Object.keys(result).length} status styles.`);
  return result;
}

/**
 * RFC-4180 compliant CSV parser:
 * - Only double-quotes `"` delimit quoted fields (never apostrophes `'`, preserving OSRS names like `Osmumten's fang`)
 * - Doubled quotes `""` inside quoted fields unescape to a single `"`
 * - Embedded newlines inside quoted fields are preserved
 */
export function parseCSV(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentVal = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ''); // strip UTF-8 BOM if present

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentVal += '"';
          i++; // skip escaped quote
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

  // Flush final cell/row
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

const getFieldCI = (row: Record<string, any>, candidates: string[]): any => {
  for (const key of candidates) {
    if (row[key] !== undefined && row[key] !== '') return row[key];
  }
  const lowerEntries = Object.entries(row).map(([k, v]) => [k.toLowerCase().trim(), v] as const);
  for (const key of candidates) {
    const target = key.toLowerCase().trim();
    const found = lowerEntries.find(([k]) => k === target);
    if (found && found[1] !== undefined && found[1] !== '') return found[1];
  }
  return undefined;
};

const parseNumericClean = (val: any, fallback: number): number => {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'string') {
    const parsed = parseFloat(val.replace(/px|deg|%/gi, '').trim());
    return isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
};

const parseTimestampMs = (val: any, fallback: number): number => {
  if (!val) return fallback;
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1e6);
  }
  if (typeof val === 'string') {
    const num = Number(val);
    if (!isNaN(num) && val.trim() !== '') return num;
    const parsed = Date.parse(val);
    if (!isNaN(parsed)) return parsed;
  }
  return fallback;
};

export interface LegacyBoardConvertOptions {
  existingConfig?: EventConfig;
  virtualWidth?: number;
  virtualHeight?: number;
  eventId?: string;
}

/**
 * Converts a legacy 1.0 JSON or CSV board export into modern 2.0 schemas.
 * Supports importing config JSON and tiles CSV separately or together.
 */
export function convertLegacyBoardToModern2(
  rawInput: string | Record<string, any>,
  options: LegacyBoardConvertOptions = {}
): {
  config: EventConfig;
  packedTiles: PackedTilesDoc;
  hasConfig: boolean;
  hasTiles: boolean;
} {
  log.info('Converting legacy board data to modern 2.0 schema...');
  let legacyData: any = {};
  let isCsv = false;

  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        legacyData = JSON.parse(trimmed);
        log.debug('Input parsed as legacy JSON.');
      } catch (e: any) {
        log.error('JSON parse error during board migration:', e);
        throw new Error(`JSON parse error: ${e.message}`);
      }
    } else {
      isCsv = true;
      log.debug('Input treated as legacy CSV.');
      const parsedRows = parseCSV(trimmed);
      if (parsedRows.length === 0) {
        throw new Error('CSV input is empty or has no data rows.');
      }
      legacyData = {
        tiles: parsedRows,
      };
    }
  } else {
    legacyData = rawInput;
  }

  const base = options.existingConfig;
  const rawConfig = legacyData?.config || legacyData?.globalConfig || {};
  const hasConfig = !isCsv && (Boolean(legacyData?.config) || Boolean(legacyData?.globalConfig) || Boolean(legacyData?.styles));

  const virtualWidth = Number(
    options.virtualWidth || rawConfig.virtualWidth || base?.virtualWidth || 3000
  );
  const virtualHeight = Number(
    options.virtualHeight || rawConfig.virtualHeight || base?.virtualHeight || 2000
  );

  const parsedStyles = legacyData?.styles
    ? parseLegacyStyles(legacyData.styles)
    : rawConfig?.statusStyles
    ? parseLegacyStyles(rawConfig.statusStyles)
    : null;

  const statusStyles = parsedStyles || base?.statusStyles || null;

  const config: EventConfig = {
    id: options.eventId || rawConfig.id || base?.id || 'default',
    pageTitle: rawConfig.pageTitle || rawConfig.projectTitle || base?.pageTitle || 'Imported Clan Bingo',
    boardTitle: rawConfig.boardTitle || base?.boardTitle || 'Main Bingo Board',
    organizationName: rawConfig.organizationName || base?.organizationName || 'Community Platform',
    boardImageUrl:
      rawConfig.boardImageUrl !== undefined
        ? rawConfig.boardImageUrl || null
        : base?.boardImageUrl ?? null,
    virtualWidth,
    virtualHeight,
    boardVisibility:
      rawConfig.boardVisibility === 'private'
        ? 'private'
        : rawConfig.boardVisibility === 'public'
        ? 'public'
        : base?.boardVisibility || 'public',
    setupModeEnabled:
      rawConfig.setupModeEnabled !== undefined
        ? Boolean(rawConfig.setupModeEnabled)
        : base?.setupModeEnabled ?? false,
    censorTilesBeforeEvent:
      rawConfig.censorTilesBeforeEvent !== undefined
        ? Boolean(rawConfig.censorTilesBeforeEvent)
        : base?.censorTilesBeforeEvent ?? false,
    scoreOnVerifiedOnly:
      rawConfig.scoreOnVerifiedOnly !== undefined
        ? Boolean(rawConfig.scoreOnVerifiedOnly)
        : base?.scoreOnVerifiedOnly ?? true,
    unlockOnVerifiedOnly:
      rawConfig.unlockOnVerifiedOnly !== undefined
        ? Boolean(rawConfig.unlockOnVerifiedOnly)
        : base?.unlockOnVerifiedOnly ?? false,
    enableOverviewPage:
      rawConfig.enableOverviewPage !== undefined
        ? Boolean(rawConfig.enableOverviewPage)
        : base?.enableOverviewPage ?? true,
    adminPrivateViewPolicy:
      rawConfig.adminPrivateViewPolicy || base?.adminPrivateViewPolicy || 'allow_toggle',
    wikiApiUrl: rawConfig.wikiApiUrl || base?.wikiApiUrl || 'https://oldschool.runescape.wiki/api.php',
    startTime:
      rawConfig.startTime != null
        ? parseTimestampMs(rawConfig.startTime, 0) || null
        : base?.startTime ?? null,
    endTime:
      rawConfig.endTime != null
        ? parseTimestampMs(rawConfig.endTime, 0) || null
        : base?.endTime ?? null,
    showTileNames:
      rawConfig.showTileNames !== undefined
        ? Boolean(rawConfig.showTileNames)
        : base?.showTileNames ?? true,
    showScoreboard:
      rawConfig.showScoreboard !== undefined
        ? Boolean(rawConfig.showScoreboard)
        : base?.showScoreboard ?? true,
    maxPageWidth: rawConfig.maxPageWidth
      ? parseInt(String(rawConfig.maxPageWidth), 10) || 1600
      : base?.maxPageWidth || 1600,
    welcomeMessage:
      rawConfig.welcomeMessage !== undefined
        ? rawConfig.welcomeMessage || null
        : base?.welcomeMessage ?? null,
    evidenceFieldLabel:
      rawConfig.evidenceFieldLabel || base?.evidenceFieldLabel || 'Evidence links:',
    loadFirstTeamByDefault:
      rawConfig.loadFirstTeamByDefault !== undefined
        ? Boolean(rawConfig.loadFirstTeamByDefault)
        : base?.loadFirstTeamByDefault ?? false,
    promptForDisplayNameOnLogin:
      rawConfig.promptForDisplayNameOnLogin !== undefined
        ? Boolean(rawConfig.promptForDisplayNameOnLogin)
        : base?.promptForDisplayNameOnLogin ?? true,
    color: rawConfig.color || base?.color || '#a0a0a0',
    statusStyles,
    themeOverrides: rawConfig.themeOverrides || base?.themeOverrides || null,
    createdAt: parseTimestampMs(rawConfig.createdAt, base?.createdAt || Date.now()),
    updatedAt: Date.now(),
  };

  // Determine default shape from imported or existing statusStyles (e.g. Hexagon)
  const inheritedShapeRaw =
    statusStyles?.locked?.shape ||
    statusStyles?.unlocked?.shape ||
    statusStyles?.verified?.shape ||
    null;
  const defaultShape: TileShape = normalizeShapeName(inheritedShapeRaw, 'rectangle');

  const rawTilesList: any[] = Array.isArray(legacyData?.tiles)
    ? legacyData.tiles
    : Array.isArray(legacyData)
    ? legacyData
    : Object.values(legacyData?.tiles || {});

  const tilesRecord: Record<string, TileDefinition> = {};
  const tileOrder: string[] = [];

  rawTilesList.forEach((raw, idx) => {
    const rawId = getFieldCI(raw, ['TileID', 'id', 'tileID', 'docId']);
    const tileId = String(rawId || `tile_${idx + 1}`).trim();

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

    let overrides: Record<string, any> | null = null;
    const rawOverrides = getFieldCI(raw, ['Overrides (JSON)', 'overrides']);
    if (typeof rawOverrides === 'string' && rawOverrides.trim()) {
      try {
        overrides = JSON.parse(rawOverrides);
      } catch {
        overrides = null;
      }
    } else if (rawOverrides && typeof rawOverrides === 'object') {
      overrides = rawOverrides;
    }

    const rawPoints = getFieldCI(raw, ['Points', 'points']);
    let points = 1;
    if (Array.isArray(rawPoints) && rawPoints.length > 0) {
      points = parseNumericClean(rawPoints[0], 1);
    } else if (rawPoints !== undefined) {
      points = parseNumericClean(rawPoints, 1);
    }

    const rawRotation = getFieldCI(raw, ['Rotation', 'rotation']);
    const rotation = parseNumericClean(rawRotation, 0);

    const rawPrereqs = getFieldCI(raw, ['Prerequisites', 'prerequisites']);

    const tileDef: TileDefinition = {
      id: tileId,
      docId: String(raw.docId || tileId),
      name: String(getFieldCI(raw, ['Name', 'title', 'name']) || `Tile ${tileId}`),
      description: String(getFieldCI(raw, ['Description', 'description']) || ''),
      points,
      shape,
      polygonPoints: Array.isArray(raw.polygonPoints) ? raw.polygonPoints : [],
      bounds: { x, y, width, height },
      rotation,
      prerequisites: parsePrerequisites(rawPrereqs),
      overrides,
      iconUrl: raw.iconUrl || raw.stampImageUrl || null,
      wikiUrl: raw.wikiUrl || raw.wiki || null,
      tier: raw.tier || null,
      category: raw.category || null,
      isCensored: Boolean(raw.isCensored),
      customStyles: raw.customStyles || null,
    };

    tilesRecord[tileId] = tileDef;
    tileOrder.push(tileId);
  });

  const packedTiles: PackedTilesDoc = {
    eventId: config.id,
    tiles: tilesRecord,
    tileOrder,
    version: 2,
    updatedAt: Date.now(),
  };

  log.info(
    `convertLegacyBoardToModern2: Packed ${tileOrder.length} tiles for "${config.pageTitle}" (defaultShape=${defaultShape}).`
  );

  return {
    config,
    packedTiles,
    hasConfig,
    hasTiles: tileOrder.length > 0,
  };
}

/**
 * Rescales existing tile Y positions & heights when virtualHeight changes to match a background image.
 */
export function rescaleTilesToVirtualHeight(
  tiles: Record<string, TileDefinition>,
  oldHeight: number,
  newHeight: number
): Record<string, TileDefinition> {
  if (!oldHeight || !newHeight || oldHeight === newHeight) return tiles;
  const ratio = newHeight / oldHeight;
  const rescaled: Record<string, TileDefinition> = {};
  Object.entries(tiles).forEach(([id, tile]) => {
    rescaled[id] = {
      ...tile,
      bounds: {
        ...tile.bounds,
        y: Math.round(tile.bounds.y * ratio),
        height: Math.max(24, Math.round(tile.bounds.height * ratio)),
      },
    };
  });
  return rescaled;
}

function parseLegacyEvidence(rawEvidence: any): EvidenceItem[] {
  if (!rawEvidence) return [];
  if (Array.isArray(rawEvidence)) {
    return rawEvidence.map((item: any, idx: number) => ({
      id: `ev_${idx + 1}`,
      label: String(item?.name || item?.label || `Evidence ${idx + 1}`),
      url: String(item?.link || item?.url || ''),
    }));
  }
  if (typeof rawEvidence === 'string') {
    const trimmed = rawEvidence.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item: any, idx: number) => ({
            id: `ev_${idx + 1}`,
            label: String(item?.name || item?.label || `Evidence ${idx + 1}`),
            url: String(item?.link || item?.url || ''),
          }));
        }
      } catch {
        // fall through
      }
    }
    return [{ id: 'ev_1', label: 'Evidence 1', url: trimmed }];
  }
  return [];
}

function parseLegacyHistory(rawHistory: any, fallbackTs: number): SubmissionHistoryEntry[] {
  let list: any[] = [];
  if (Array.isArray(rawHistory)) {
    list = rawHistory;
  } else if (typeof rawHistory === 'string' && rawHistory.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
  }

  return list.map((entry) => {
    const ts = parseTimestampMs(entry?.timestamp, fallbackTs);
    const changes: SubmissionChange[] = Array.isArray(entry?.changes)
      ? entry.changes.map((c: any) => ({
          field: String(c?.field || 'Update'),
          from: String(c?.from ?? ''),
          to: String(c?.to ?? ''),
        }))
      : [];
    return {
      timestamp: ts,
      action: String(entry?.action || 'Legacy Update'),
      actorId: String(entry?.user?.uid || entry?.user?.id || entry?.actorId || 'legacy_import'),
      actorName: String(entry?.user?.name || entry?.actorName || 'Legacy User'),
      notes: entry?.notes ? String(entry.notes) : null,
      changes,
    };
  });
}

const TEAM_PALETTE = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#06b6d4', '#ec4899'];

export interface LegacySubmissionsResult {
  submissions: Submission[];
  teamProgress: Record<string, TeamProgress>;
  teams: Record<string, TeamDefinition>;
  legacyUsers: Record<string, UserProfile>;
  eventMembers: Record<string, EventMember>;
}

/**
 * Converts legacy submission arrays / CSV exports into modern 2.0 Submissions,
 * TeamProgress, auto-created Teams, and unclaimable `legacy_*` user accounts.
 */
export function convertLegacySubmissionsToModern2(
  rawInput: string | any[],
  eventId: string = 'default',
  tilesMap: Record<string, TileDefinition> = {},
  scoreOnVerifiedOnly: boolean = true
): LegacySubmissionsResult {
  log.info(`Converting legacy submissions for event [${eventId}]...`);
  let legacySubmissions: any[] = [];
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('[')) {
      try {
        legacySubmissions = JSON.parse(trimmed);
      } catch (err: any) {
        log.error('Failed to parse submissions JSON:', err);
        throw err;
      }
    } else {
      legacySubmissions = parseCSV(trimmed);
    }
  } else {
    legacySubmissions = rawInput;
  }

  const submissions: Submission[] = [];
  const teamProgressMap: Record<string, TeamProgress> = {};
  const teamsMap: Record<string, TeamDefinition> = {};
  const legacyUsersMap: Record<string, UserProfile> = {};
  const eventMembersMap: Record<string, EventMember> = {};
  const now = Date.now();

  const ensureLegacyUserAndTeam = (playerName: string, teamId: string) => {
    const uid = makeLegacyAccountUid(playerName);
    if (!legacyUsersMap[uid]) {
      legacyUsersMap[uid] = {
        uid,
        discordId: uid,
        isLegacyAccount: true,
        hasLoggedIn: false,
        isSiteAdmin: false,
        preJoinName: playerName,
        discordUsername: null,
        discordDisplayName: null,
        discordGuildNickname: null,
        userDisplayNameOverride: null,
        adminDisplayNameOverride: null,
        username: '',
        displayName: playerName,
        avatarUrl: null,
        isNameLocked: true,
        hasSetDisplayName: true,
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

  legacySubmissions.forEach((raw, idx) => {
    const subId = String(raw.docId || raw.submissionId || `sub_legacy_${idx + 1}`).trim();
    const teamId = String(raw.Team || raw.teamId || 'unknown_team').trim();
    const tileId = String(raw.id || raw.tileId || 'unknown_tile').trim();

    if (!teamsMap[teamId]) {
      const color = TEAM_PALETTE[Object.keys(teamsMap).length % TEAM_PALETTE.length];
      teamsMap[teamId] = {
        id: teamId,
        name: raw.teamName ? String(raw.teamName) : teamId,
        color,
        captainId: null,
        captainName: null,
        avatarUrl: null,
        members: [],
        roster: [],
        createdAt: now,
        updatedAt: now,
      };
    }

    const isVerified =
      raw.AdminVerified === true ||
      raw.AdminVerified === 'true' ||
      raw.status === 'Verified' ||
      raw.status === 'verified' ||
      raw.status === 'approved';
    const isNeedsAction =
      raw.RequiresAction === true ||
      raw.RequiresAction === 'true' ||
      raw.status === 'needs_action' ||
      raw.status === 'Requires Action' ||
      raw.status === 'rejected';
    const isComplete =
      raw.IsComplete === true ||
      raw.IsComplete === 'true' ||
      raw.status === 'Submitted' ||
      raw.status === 'submitted';

    let status: Submission['status'] = 'partially_complete';
    if (isVerified) status = 'verified';
    else if (isNeedsAction) status = 'needs_action';
    else if (isComplete) status = 'submitted';

    const submittedAt = parseTimestampMs(raw.Timestamp || raw.submittedAt, now);
    const completedAt =
      status === 'verified' || status === 'submitted'
        ? parseTimestampMs(raw.CompletionTimestamp || raw.completedAt, submittedAt)
        : null;

    const rawNamesStr = raw.PlayerNames ?? raw.AdditionalPlayerNames;
    const players: string[] = rawNamesStr
      ? String(rawNamesStr)
          .split(/[,;]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : Array.isArray(raw.contributingPlayers)
      ? raw.contributingPlayers.map((s: any) => String(s).trim()).filter(Boolean)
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
      tileName: tile?.name || raw.tileName || null,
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
      notes: raw.Notes || raw.notes || null,
      status,
      adminFeedback: raw.AdminFeedback || raw.adminFeedback || null,
      reviewedBy: isVerified
        ? { discordId: 'legacy_admin', displayName: 'Legacy Admin' }
        : null,
      reviewedAt: isVerified ? completedAt || submittedAt : null,
      submittedAt,
      completedAt,
      isArchived,
      history,
    };

    submissions.push(sub);

    if (isArchived) return;

    if (!teamProgressMap[teamId]) {
      teamProgressMap[teamId] = {
        teamId,
        tileStates: {},
        totalScore: 0,
        completedTileCount: 0,
        lastSubmissionTime: null,
        lastVerificationTime: null,
        lastCompletionTime: null,
        tieBreakers: {
          totalCompletionTimeMs: 0,
          hardTilesCompleted: 0,
          mvpPlayerId: null,
          firstToFinalTileTime: null,
        },
        updatedAt: now,
      };
    }

    const prog = teamProgressMap[teamId];
    const tilePoints = tile?.points ?? 1;
    const isScored = scoreOnVerifiedOnly
      ? status === 'verified'
      : status === 'verified' || status === 'submitted';

    prog.tileStates[tileId] = {
      status,
      timestamp: submittedAt,
      completedAt,
      verifiedAt: isVerified ? completedAt || submittedAt : null,
      verifiedBy: isVerified ? 'Legacy Admin' : null,
      playerIds,
      players,
      pointsAwarded: isScored ? tilePoints : 0,
      evidence,
      evidenceUrl: primaryUrl,
      submissionId: subId,
      adminFeedback: sub.adminFeedback ?? null,
    };

    prog.lastSubmissionTime = Math.max(prog.lastSubmissionTime || 0, submittedAt);
    if (isVerified) {
      prog.lastVerificationTime = Math.max(prog.lastVerificationTime || 0, completedAt || submittedAt);
    }
  });

  // Recalculate totals accurately per team
  Object.values(teamProgressMap).forEach((prog) => {
    let totalScore = 0;
    let completedCount = 0;
    let lastComp: number | null = null;
    let hardCount = 0;

    Object.entries(prog.tileStates).forEach(([tid, ts]) => {
      if (ts.pointsAwarded > 0) {
        totalScore += ts.pointsAwarded;
        completedCount += 1;
        const compTs = ts.verifiedAt || ts.completedAt || ts.timestamp;
        if (compTs && (!lastComp || compTs > lastComp)) {
          lastComp = compTs;
        }
        const t = tilesMap[tid];
        if (t?.tier === 'hard' || t?.tier === 'elite' || t?.tier === 'master') {
          hardCount += 1;
        }
      }
    });

    prog.totalScore = totalScore;
    prog.completedTileCount = completedCount;
    prog.lastCompletionTime = lastComp;
    prog.tieBreakers.hardTilesCompleted = hardCount;
  });

  log.info(
    `convertLegacySubmissionsToModern2: Converted ${submissions.length} submissions across ${Object.keys(teamsMap).length} teams and ${Object.keys(legacyUsersMap).length} legacy accounts.`
  );

  return {
    submissions,
    teamProgress: teamProgressMap,
    teams: teamsMap,
    legacyUsers: legacyUsersMap,
    eventMembers: eventMembersMap,
  };
}
