import { describe, expect, it } from 'vitest';
import { buildDefaultEventConfig } from '../src/domain/eventLifecycle';
import {
  applyRankingEditorAction,
  deriveLegacyScoringMode,
  diagnoseRankingHiddenMetricConflicts,
} from '../src/domain/rankingEditor';
import type { EventConfig } from '../src/types';

function makeConfig(overrides: Partial<EventConfig> = {}): EventConfig {
  return buildDefaultEventConfig({
    id: 'ev_rank',
    ...overrides,
  });
}

describe('rankingEditor pure module', () => {
  it('derives legacy scoringMode consistently from rankingConfig and useTilePoints', () => {
    expect(
      deriveLegacyScoringMode(
        {
          preset: 'board_race',
          slots: [{ metric: 'board_progression' }],
          remainingRule: { metric: 'total_points' },
        },
        true
      )
    ).toBe('board_race');

    expect(
      deriveLegacyScoringMode(
        {
          preset: 'tile_count',
          slots: [],
          remainingRule: { metric: 'tile_count' },
        },
        false
      )
    ).toBe('tile_count');

    expect(
      deriveLegacyScoringMode(
        {
          preset: 'tile_progression_race',
          slots: [{ metric: 'tile_progression' }],
          remainingRule: { metric: 'tile_count' },
        },
        false
      )
    ).toBe('total_points');
  });

  it('set_preset updates useTilePoints, preserves point display flags, and keeps progressionTiers', () => {
    const base = makeConfig({
      useTilePoints: true,
      rankingConfig: {
        preset: 'total_points',
        slots: [],
        remainingRule: { metric: 'total_points' },
        showBoardPoints: false,
        showTotalPoints: false,
        progressionTiers: [{ id: 'tier_1', label: 'Finals', tileIds: ['T1'] }],
      },
    });

    const tileCountPatch = applyRankingEditorAction(base, {
      type: 'set_preset',
      preset: 'tile_count',
    });
    expect(tileCountPatch.useTilePoints).toBe(false);
    expect(tileCountPatch.scoringMode).toBe('tile_count');
    expect(tileCountPatch.rankingConfig?.showBoardPoints).toBe(false);
    expect(tileCountPatch.rankingConfig?.showTotalPoints).toBe(false);
    expect(tileCountPatch.rankingConfig?.progressionTiers).toEqual([
      { id: 'tier_1', label: 'Finals', tileIds: ['T1'] },
    ]);

    const racePatch = applyRankingEditorAction(
      { ...base, ...tileCountPatch },
      { type: 'set_preset', preset: 'board_race' }
    );
    expect(racePatch.scoringMode).toBe('board_race');
    expect(racePatch.rankingConfig?.showBoardPoints).toBe(false);
    expect(racePatch.rankingConfig?.showTotalPoints).toBe(false);

    const customPatch = applyRankingEditorAction(
      { ...base, ...racePatch },
      { type: 'set_preset', preset: 'custom' }
    );
    expect(customPatch.rankingConfig?.preset).toBe('custom');
  });

  it('toggle_use_tile_points switches presets and downgrades custom total_points slots to tile_count', () => {
    const presetConfig = makeConfig({
      useTilePoints: true,
      rankingConfig: {
        preset: 'total_points',
        slots: [],
        remainingRule: { metric: 'total_points' },
        showBoardPoints: true,
        showTotalPoints: false,
      },
    });
    const turnedOff = applyRankingEditorAction(presetConfig, {
      type: 'toggle_use_tile_points',
      enabled: false,
    });
    expect(turnedOff.useTilePoints).toBe(false);
    expect(turnedOff.rankingConfig?.preset).toBe('tile_count');
    expect(turnedOff.rankingConfig?.showTotalPoints).toBe(false);

    const customConfig = makeConfig({
      useTilePoints: true,
      rankingConfig: {
        preset: 'custom',
        slots: [
          { metric: 'tile_progression', label: '1st' },
          { metric: 'total_points', label: '2nd' },
        ],
        remainingRule: { metric: 'total_points' },
      },
    });
    const customOff = applyRankingEditorAction(customConfig, {
      type: 'toggle_use_tile_points',
      enabled: false,
    });
    expect(customOff.useTilePoints).toBe(false);
    expect(customOff.rankingConfig?.slots[0].metric).toBe('tile_progression');
    expect(customOff.rankingConfig?.slots[1].metric).toBe('tile_count');
    expect(customOff.rankingConfig?.remainingRule.metric).toBe('tile_count');
  });

  it('toggle_point_display updates showBoardPoints and showTotalPoints independently', () => {
    const base = makeConfig();
    const p1 = applyRankingEditorAction(base, {
      type: 'toggle_point_display',
      field: 'showBoardPoints',
      enabled: false,
    });
    expect(p1.rankingConfig?.showBoardPoints).toBe(false);

    const p2 = applyRankingEditorAction(
      { ...base, ...p1 },
      { type: 'toggle_point_display', field: 'showTotalPoints', enabled: false }
    );
    expect(p2.rankingConfig?.showBoardPoints).toBe(false);
    expect(p2.rankingConfig?.showTotalPoints).toBe(false);
  });

  it('diagnoseRankingHiddenMetricConflicts warns only for multi-board point-enabled conflicts', () => {
    const conflicting = makeConfig({
      useTilePoints: true,
      rankingConfig: {
        preset: 'custom',
        slots: [
          {
            metric: 'board_progression',
            tieBreakers: ['furthest_board_points', 'earliest_time'],
          },
        ],
        remainingRule: { metric: 'total_points' },
        showBoardPoints: false,
        showTotalPoints: false,
      },
    });

    expect(diagnoseRankingHiddenMetricConflicts(conflicting, false)).toEqual([]);
    expect(
      diagnoseRankingHiddenMetricConflicts({ ...conflicting, useTilePoints: false }, true)
    ).toEqual([]);

    const warnings = diagnoseRankingHiddenMetricConflicts(conflicting, true);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('Show Total Points is off');
    expect(warnings[1]).toContain('Show Board Points is off');
  });

  it('handles slot CRUD and marks preset custom', () => {
    const base = makeConfig({
      useTilePoints: true,
      rankingConfig: {
        preset: 'total_points',
        slots: [],
        remainingRule: { metric: 'total_points' },
      },
    });

    const added = applyRankingEditorAction(base, { type: 'add_slot' });
    expect(added.rankingConfig?.preset).toBe('custom');
    expect(added.rankingConfig?.slots).toEqual([{ metric: 'total_points' }]);

    const updated = applyRankingEditorAction(
      { ...base, ...added },
      {
        type: 'update_slot',
        index: 0,
        patch: { metric: 'tile_progression', label: 'Champion', tieBreakers: undefined },
      }
    );
    expect(updated.rankingConfig?.slots[0]).toEqual({
      metric: 'tile_progression',
      label: 'Champion',
    });

    const addedSecond = applyRankingEditorAction(
      { ...base, ...updated },
      { type: 'add_slot' }
    );
    expect(addedSecond.rankingConfig?.slots[1]).toEqual({ metric: 'tile_progression' });

    const removed = applyRankingEditorAction(
      { ...base, ...addedSecond },
      { type: 'remove_slot', index: 0 }
    );
    expect(removed.rankingConfig?.slots).toEqual([{ metric: 'tile_progression' }]);
  });

  it('handles tie-breaker add, remove, move, and reset operating on defaults when custom is unset', () => {
    const base = makeConfig({
      useTilePoints: true,
      rankingConfig: {
        preset: 'custom',
        slots: [{ metric: 'board_progression' }],
        remainingRule: { metric: 'total_points' },
      },
    });

    const added = applyRankingEditorAction(base, {
      type: 'add_slot_tie_breaker',
      index: 0,
      tieBreaker: 'hard_tiles',
      isMultiBoard: true,
    });
    const listAfterAdd = added.rankingConfig?.slots[0].tieBreakers!;
    expect(listAfterAdd).toContain('hard_tiles');
    expect(listAfterAdd[listAfterAdd.length - 1]).toBe('hard_tiles');

    const moved = applyRankingEditorAction(
      { ...base, ...added },
      {
        type: 'move_slot_tie_breaker',
        index: 0,
        fromIndex: listAfterAdd.length - 1,
        toIndex: 0,
        isMultiBoard: true,
      }
    );
    expect(moved.rankingConfig?.slots[0].tieBreakers?.[0]).toBe('hard_tiles');

    const removed = applyRankingEditorAction(
      { ...base, ...moved },
      {
        type: 'remove_slot_tie_breaker',
        index: 0,
        tieBreaker: 'hard_tiles',
        isMultiBoard: true,
      }
    );
    expect(removed.rankingConfig?.slots[0].tieBreakers).not.toContain('hard_tiles');

    const reset = applyRankingEditorAction(
      { ...base, ...removed },
      { type: 'set_slot_tie_breakers', index: 0, tieBreakers: undefined }
    );
    expect(reset.rankingConfig?.slots[0].tieBreakers).toBeUndefined();
  });

  it('handles Tile Progression Ladder tier CRUD with unique IDs and duplicate tile guard', () => {
    const base = makeConfig({
      rankingConfig: {
        preset: 'tile_progression_race',
        slots: [{ metric: 'tile_progression' }],
        remainingRule: { metric: 'tile_count' },
        progressionTiers: [{ id: 'tier_2', label: 'Mid', tileIds: ['T1'] }],
      },
    });

    const added = applyRankingEditorAction(base, { type: 'add_tier' });
    expect(added.rankingConfig?.progressionTiers).toHaveLength(2);
    expect(added.rankingConfig?.progressionTiers?.[1].id).toBe('tier_3');

    const labeled = applyRankingEditorAction(
      { ...base, ...added },
      { type: 'update_tier_label', tierIndex: 1, label: 'Final Boss' }
    );
    expect(labeled.rankingConfig?.progressionTiers?.[1].label).toBe('Final Boss');

    const addedTile = applyRankingEditorAction(
      { ...base, ...labeled },
      { type: 'add_tile_to_tier', tierIndex: 1, tileId: 'T9' }
    );
    expect(addedTile.rankingConfig?.progressionTiers?.[1].tileIds).toEqual(['T9']);

    const dupTile = applyRankingEditorAction(
      { ...base, ...addedTile },
      { type: 'add_tile_to_tier', tierIndex: 1, tileId: 'T9' }
    );
    expect(dupTile.rankingConfig?.progressionTiers?.[1].tileIds).toEqual(['T9']);

    const moved = applyRankingEditorAction(
      { ...base, ...dupTile },
      { type: 'move_tier', fromIndex: 1, toIndex: 0 }
    );
    expect(moved.rankingConfig?.progressionTiers?.[0].id).toBe('tier_3');

    const removedTile = applyRankingEditorAction(
      { ...base, ...moved },
      { type: 'remove_tile_from_tier', tierIndex: 0, tileId: 'T9' }
    );
    expect(removedTile.rankingConfig?.progressionTiers?.[0].tileIds).toEqual([]);

    const deleted = applyRankingEditorAction(
      { ...base, ...removedTile },
      { type: 'delete_tier', tierIndex: 1 }
    );
    expect(deleted.rankingConfig?.progressionTiers).toHaveLength(1);
    expect(deleted.rankingConfig?.progressionTiers?.[0].id).toBe('tier_3');
  });
});
