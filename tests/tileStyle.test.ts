import { describe, it, expect } from 'vitest';
import {
  DEFAULT_STATUS_STYLES,
  TILE_STATUS_META,
  applyConfigShapeBackfill,
  applyShapeToBoardStylesAndTiles,
  getConfigDefaultShape,
  getStatusStyleDefinition,
  normalizeShapeName,
  normalizeStatusStylesMap,
  normalizeSubmissionStatus,
  normalizeTileOverridesMap,
  normalizeTileStatus,
  parseStyleBoolean,
  parseStyleNumber,
  resolveLegacySubmissionStatus,
  resolveTileStyle,
} from '../src/domain/tileStyle';
import {
  applyBoardCommand,
  createBoardEditorState,
} from '../src/domain/boardEditor';
import {
  EventConfigSchema,
  SubmissionStatusSchema,
  TileDefinitionSchema,
  TileProgressStatusSchema,
  type EventConfig,
  type TileDefinition,
  type TileProgressState,
} from '../src/types';
import { computeTileStatus } from '../src/utils/prerequisites';

function makeTile(overrides: Partial<TileDefinition> = {}): TileDefinition {
  return {
    id: 'tile_1',
    docId: 'tile_1',
    name: 'Test Tile',
    description: '',
    points: 5,
    shape: 'rectangle',
    polygonPoints: [],
    bounds: { x: 0, y: 0, width: 100, height: 100 },
    rotation: 0,
    prerequisites: [],
    overrides: null,
    iconUrl: null,
    wikiUrl: null,
    tier: null,
    category: null,
    isCensored: false,
    customStyles: null,
    ...overrides,
  };
}

function makeConfig(overrides: Partial<EventConfig> = {}): EventConfig {
  return EventConfigSchema.parse({
    id: 'evt_test',
    ...overrides,
  });
}

function makeProgressState(status: string): TileProgressState {
  return {
    status: status as TileProgressState['status'],
    timestamp: 1000,
    completedAt: null,
    verifiedAt: null,
    verifiedBy: null,
    playerIds: [],
    players: [],
    pointsAwarded: 0,
    evidence: [],
    evidenceUrl: null,
    submissionId: null,
    adminFeedback: null,
  };
}

describe('Canonical Status & Tile Style Resolution (src/domain/tileStyle.ts)', () => {
  it('normalizes tile status aliases case- and separator-insensitively and rejects unknown strings', () => {
    const cases: Array<[unknown, string | null]> = [
      ['locked', 'locked'],
      [' Locked ', 'locked'],
      ['unlocked', 'unlocked'],
      ['UNLOCKED', 'unlocked'],
      ['partially_complete', 'partially_complete'],
      ['Partially Complete', 'partially_complete'],
      ['PartiallyComplete', 'partially_complete'],
      ['partially-complete', 'partially_complete'],
      ['in_progress', 'partially_complete'],
      ['In Progress', 'partially_complete'],
      ['inprogress', 'partially_complete'],
      ['draft', 'partially_complete'],
      ['submitted', 'submitted'],
      ['Pending', 'submitted'],
      ['needs_action', 'needs_action'],
      ['Needs Action', 'needs_action'],
      ['NeedsAction', 'needs_action'],
      ['requires_action', 'needs_action'],
      ['Requires Action', 'needs_action'],
      ['RequiresAction', 'needs_action'],
      ['requires-action', 'needs_action'],
      ['rejected', 'needs_action'],
      ['verified', 'verified'],
      ['Approved', 'verified'],
      ['bogus_status', null],
      ['', null],
      [null, null],
      [42, null],
    ];

    for (const [input, expected] of cases) {
      expect(normalizeTileStatus(input)).toBe(expected);
    }

    expect(TileProgressStatusSchema.parse('Requires Action')).toBe('needs_action');
    expect(TileProgressStatusSchema.parse('in-progress')).toBe('partially_complete');
    expect(() => TileProgressStatusSchema.parse('not_a_real_status')).toThrow();
  });

  it('normalizes submission statuses and excludes locked/unlocked', () => {
    expect(normalizeSubmissionStatus('approved')).toBe('verified');
    expect(normalizeSubmissionStatus('pending')).toBe('submitted');
    expect(normalizeSubmissionStatus('Requires Action')).toBe('needs_action');
    expect(normalizeSubmissionStatus('draft')).toBe('partially_complete');
    expect(normalizeSubmissionStatus('locked')).toBeNull();
    expect(normalizeSubmissionStatus('unlocked')).toBeNull();
    expect(() => SubmissionStatusSchema.parse('locked')).toThrow();
    expect(() => SubmissionStatusSchema.parse('unlocked')).toThrow();
    expect(SubmissionStatusSchema.parse('In Progress')).toBe('partially_complete');
  });

  it('resolves legacy submission statuses with strict flag/status precedence', () => {
    expect(resolveLegacySubmissionStatus({ AdminVerified: true, RequiresAction: true, IsComplete: true })).toBe('verified');
    expect(resolveLegacySubmissionStatus({ AdminVerified: 'TRUE', status: 'rejected' })).toBe('verified');
    expect(resolveLegacySubmissionStatus({ RequiresAction: 'true', IsComplete: true })).toBe('needs_action');
    expect(resolveLegacySubmissionStatus({ status: 'Requires Action', IsComplete: true })).toBe('needs_action');
    expect(resolveLegacySubmissionStatus({ IsComplete: 'true' })).toBe('submitted');
    expect(resolveLegacySubmissionStatus({ status: 'pending' })).toBe('submitted');
    expect(resolveLegacySubmissionStatus({ status: 'approved' })).toBe('verified');
    expect(resolveLegacySubmissionStatus({})).toBe('partially_complete');
  });

  it('parses unit-suffixed numbers and booleans strictly', () => {
    expect(parseStyleNumber('201deg')).toBe(201);
    expect(parseStyleNumber('4px')).toBe(4);
    expect(parseStyleNumber('50%')).toBe(50);
    expect(parseStyleNumber('0.35')).toBe(0.35);
    expect(parseStyleNumber('')).toBeNull();
    expect(parseStyleNumber('abc')).toBeNull();
    expect(parseStyleNumber(NaN)).toBeNull();
    expect(parseStyleNumber(Infinity)).toBeNull();

    expect(parseStyleBoolean(true)).toBe(true);
    expect(parseStyleBoolean('TRUE')).toBe(true);
    expect(parseStyleBoolean('false')).toBe(false);
    expect(parseStyleBoolean('yes')).toBeNull();
  });

  it('eagerly canonicalizes statusStyles maps, drops unknown keys, and prefers canonical entries', () => {
    const normalized = normalizeStatusStylesMap({
      'Requires Action': { color: '#ff0000', borderWidth: '3px', shape: 'Hexagon' },
      Locked: { color: '#111111', opacity: '0.35', stampRotation: '45deg' },
      locked: { color: '#222222' },
      TotallyUnknown: { color: '#ffffff' },
    });

    expect(normalized).not.toBeNull();
    expect(Object.keys(normalized!).sort()).toEqual(['locked', 'needs_action']);
    expect(normalized!.needs_action.borderWidth).toBe(3);
    expect(normalized!.needs_action.shape).toBe('hexagon');
    // Canonical `locked` overrides alias `Locked`
    expect(normalized!.locked.color).toBe('#222222');
    expect(normalized!.locked.opacity).toBe(0.35);
    expect(normalized!.locked.stampRotation).toBe(45);

    const parsedConfig = EventConfigSchema.parse({
      statusStyles: {
        Unlocked: { shape: 'Diamond', opacity: '0.2' },
        BogusKey: { color: '#000' },
      },
    });
    expect(Object.keys(parsedConfig.statusStyles!)).toEqual(['unlocked']);
    expect(parsedConfig.statusStyles!.unlocked.shape).toBe('diamond');
    expect(parsedConfig.statusStyles!.unlocked.opacity).toBe(0.2);
  });

  it('eagerly canonicalizes tile.overrides maps, merges alias + canonical, and normalizes values', () => {
    const normalized = normalizeTileOverridesMap({
      Unlocked: { shape: 'Diamond', color: '#112233' },
      unlocked: { color: '#445566' },
      Locked: { stampRotation: '201deg', opacity: '0.35', useStampByDefault: 'false' },
      UnknownStatus: { color: '#fff' },
      'Needs Action': { stampScale: 'not-a-number' }, // becomes empty and dropped
    });

    expect(normalized).not.toBeNull();
    expect(Object.keys(normalized!).sort()).toEqual(['locked', 'unlocked']);
    expect(normalized!.unlocked).toEqual({ shape: 'diamond', color: '#445566' });
    expect(normalized!.locked).toEqual({
      stampRotation: 201,
      opacity: 0.35,
      useStampByDefault: false,
    });

    const parsedTile = TileDefinitionSchema.parse({
      id: 'T1',
      overrides: {
        Locked: { stampRotation: '201deg', opacity: '0.35' },
        Unlocked: { shape: 'Diamond' },
        Junk: { foo: 'bar' },
      },
    });
    expect(Object.keys(parsedTile.overrides!)).toEqual(['locked', 'unlocked']);
    expect(parsedTile.overrides!.locked.stampRotation).toBe(201);
    expect(parsedTile.overrides!.unlocked.shape).toBe('diamond');
  });

  it('resolves raw unparsed legacy keys & unit strings defensively in resolveTileStyle', () => {
    const rawConfig = {
      ...makeConfig(),
      statusStyles: {
        Locked: {
          color: '#102030',
          opacity: '0.5',
          borderColor: 'transparent',
          borderWidth: '0px',
          shape: 'Hexagon',
        },
      },
    } as unknown as EventConfig;

    const rawTile = makeTile({
      shape: 'rectangle',
      overrides: {
        Locked: {
          stampRotation: '201deg',
          stampScale: '1.25',
          shape: 'Diamond',
        },
      },
    });

    const style = resolveTileStyle(rawTile, 'locked', rawConfig);
    expect(style.shape).toBe('diamond');
    expect(style.fillOpacity).toBe(0.5);
    expect(style.strokeColor).toBe('transparent');
    expect(style.strokeWidth).toBe(0);
    expect(style.stampRotation).toBe(201);
    expect(style.stampScale).toBe(1.25);
    expect(style.textColor).toBe(TILE_STATUS_META.locked.textColor);

    // Non-zero transparent border still uses subtle visible stroke
    const rawVisibleBorder = {
      ...makeConfig(),
      statusStyles: {
        verified: {
          borderColor: 'transparent',
          borderWidth: 2,
        },
      },
    } as unknown as EventConfig;
    expect(resolveTileStyle(makeTile(), 'verified', rawVisibleBorder).strokeColor).toBe(
      'rgba(100, 116, 139, 0.4)'
    );

    // Default Level 1 fallback lookup
    const def = getStatusStyleDefinition('Requires Action', null);
    expect(def).toEqual(DEFAULT_STATUS_STYLES.needs_action);
  });

  it('preserves 3-tier shape precedence and centralizes board-wide shape backfill/apply', () => {
    const hexConfig = makeConfig({
      statusStyles: {
        Locked: { shape: 'Hexagon' },
      },
    });
    expect(getConfigDefaultShape(hexConfig)).toBe('hexagon');
    expect(normalizeShapeName('Tri-Down')).toBe('triangle-down');

    const tiles: Record<string, TileDefinition> = {
      rect: makeTile({ id: 'rect', shape: 'rectangle' }),
      tri: makeTile({ id: 'tri', shape: 'triangle' }),
    };

    const backfilled = applyConfigShapeBackfill(tiles, hexConfig);
    expect(backfilled.rect.shape).toBe('hexagon');
    expect(backfilled.tri.shape).toBe('triangle');

    const applied = applyShapeToBoardStylesAndTiles(hexConfig, tiles, 'circle');
    expect(Object.keys(applied.statusStyles).sort()).toEqual([
      'locked',
      'needs_action',
      'partially_complete',
      'submitted',
      'unlocked',
      'verified',
    ]);
    expect(applied.statusStyles.verified.shape).toBe('circle');
    expect(applied.tiles.rect.shape).toBe('circle');
    expect(applied.tiles.tri.shape).toBe('circle');
  });

  it('normalizes legacy status aliases inside prerequisites.ts', () => {
    const tile = makeTile({ prerequisites: [['A']] });
    expect(
      computeTileStatus(tile, {
        teamTileStates: { A: makeProgressState('approved') },
        unlockOnVerifiedOnly: true,
      })
    ).toBe('unlocked');
    expect(
      computeTileStatus(tile, {
        teamTileStates: { A: makeProgressState('pending') },
        unlockOnVerifiedOnly: false,
      })
    ).toBe('unlocked');
    expect(
      computeTileStatus(tile, {
        teamTileStates: { A: makeProgressState('pending') },
        unlockOnVerifiedOnly: true,
      })
    ).toBe('locked');

    expect(
      computeTileStatus(tile, { teamTileStates: { tile_1: makeProgressState('Requires Action') } })
    ).toBe('needs_action');
    expect(
      computeTileStatus(tile, { teamTileStates: { tile_1: makeProgressState('in_progress') } })
    ).toBe('partially_complete');
    expect(
      computeTileStatus(tile, { teamTileStates: { tile_1: makeProgressState('approved') } })
    ).toBe('verified');
  });

  it('prevents duplicate shadow keys in boardEditor status style and tile override commands', () => {
    const rawTile = makeTile({
      id: 't1',
      overrides: {
        Unlocked: { shape: 'Diamond', color: '#111111' },
      },
    });
    const rawConfig = {
      ...makeConfig(),
      statusStyles: {
        Locked: { color: '#101010', shape: 'Hexagon' },
      },
    } as unknown as EventConfig;

    let state = createBoardEditorState('evt_test', {
      config: rawConfig,
      tiles: { t1: rawTile },
      tileOrder: ['t1'],
    });

    // Update status style using canonical key -> collapses legacy `Locked`
    const styleRes = applyBoardCommand(state, {
      type: 'update_status_style',
      status: 'locked',
      updates: { color: '#202020' },
    });
    expect(styleRes.ok).toBe(true);
    state = styleRes.state;
    expect(Object.keys(state.document.config.statusStyles!)).toEqual(['locked']);
    expect(state.document.config.statusStyles!.locked.color).toBe('#202020');
    expect(state.document.config.statusStyles!.locked.shape).toBe('hexagon');

    // Set tile override with unit-suffixed rotation and shape -> collapses legacy `Unlocked`
    const setRot = applyBoardCommand(state, {
      type: 'set_tile_override',
      tileId: 't1',
      status: 'unlocked',
      prop: 'stampRotation',
      rawValue: '135deg',
    });
    expect(setRot.ok).toBe(true);
    state = setRot.state;
    expect(Object.keys(state.document.tiles.t1.overrides!)).toEqual(['unlocked']);
    expect(state.document.tiles.t1.overrides!.unlocked).toEqual({
      shape: 'diamond',
      color: '#111111',
      stampRotation: 135,
    });

    // Reject invalid boolean/number values
    expect(
      applyBoardCommand(state, {
        type: 'set_tile_override',
        tileId: 't1',
        status: 'unlocked',
        prop: 'useStampByDefault',
        rawValue: 'maybe',
      }).ok
    ).toBe(false);
    expect(
      applyBoardCommand(state, {
        type: 'set_tile_override',
        tileId: 't1',
        status: 'unlocked',
        prop: 'opacity',
        rawValue: 'nope',
      }).ok
    ).toBe(false);

    // Remove override cleanly
    const remRes = applyBoardCommand(state, {
      type: 'remove_tile_override',
      tileId: 't1',
      status: 'unlocked',
      prop: 'stampRotation',
    });
    expect(remRes.ok).toBe(true);
    expect(remRes.state.document.tiles.t1.overrides!.unlocked).toEqual({
      shape: 'diamond',
      color: '#111111',
    });
  });

  it('shows a Level 3 stampImageUrl on unlocked tiles even when Level 1 defaults disable stamps or set stampScale: 0', () => {
    const legacyConfig = makeConfig({
      statusStyles: {
        unlocked: {
          color: '#000000',
          opacity: 0,
          useStampByDefault: false,
          stampImageUrl: null,
          stampScale: 0,
        },
      },
    });

    // Default unlocked tile without a Level 3 stampImageUrl stays stampless
    const plainTile = makeTile({ id: 'plain' });
    const plainStyle = resolveTileStyle(plainTile, 'unlocked', legacyConfig);
    expect(plainStyle.useStamp).toBe(false);

    // Tile with only Unlocked.stampImageUrl renders the stamp at safe scale 1
    const stampedTile = makeTile({
      id: 'bounty',
      overrides: {
        unlocked: {
          stampImageUrl: 'https://i.postimg.cc/fWBN9T8v/dailystampnobg.png',
        },
      },
    });
    const stampedStyle = resolveTileStyle(stampedTile, 'unlocked', legacyConfig);
    expect(stampedStyle.useStamp).toBe(true);
    expect(stampedStyle.stampImageUrl).toBe('https://i.postimg.cc/fWBN9T8v/dailystampnobg.png');
    expect(stampedStyle.stampScale).toBe(1);

    // Explicit Level 3 stampScale (e.g. 0.6) is honored
    const scaledTile = makeTile({
      id: 'bounty_scaled',
      overrides: {
        unlocked: {
          stampImageUrl: 'https://i.postimg.cc/fWBN9T8v/dailystampnobg.png',
          stampScale: 0.6,
        },
      },
    });
    const scaledStyle = resolveTileStyle(scaledTile, 'unlocked', legacyConfig);
    expect(scaledStyle.useStamp).toBe(true);
    expect(scaledStyle.stampScale).toBe(0.6);

    // Explicit Level 3 useStampByDefault: false still suppresses the stamp
    const suppressedTile = makeTile({
      id: 'bounty_hidden',
      overrides: {
        unlocked: {
          stampImageUrl: 'https://i.postimg.cc/fWBN9T8v/dailystampnobg.png',
          useStampByDefault: false,
        },
      },
    });
    expect(resolveTileStyle(suppressedTile, 'unlocked', legacyConfig).useStamp).toBe(false);

    // boardEditor trims accidental whitespace around stampImageUrl overrides
    const editorState = createBoardEditorState('evt_test', {
      config: legacyConfig,
      tiles: { plain: plainTile },
      tileOrder: ['plain'],
    });
    const trimRes = applyBoardCommand(editorState, {
      type: 'set_tile_override',
      tileId: 'plain',
      status: 'unlocked',
      prop: 'stampImageUrl',
      rawValue: '  https://i.postimg.cc/fWBN9T8v/dailystampnobg.png  ',
    });
    expect(trimRes.ok).toBe(true);
    expect(trimRes.state.document.tiles.plain.overrides?.unlocked.stampImageUrl).toBe(
      'https://i.postimg.cc/fWBN9T8v/dailystampnobg.png'
    );
  });
});
