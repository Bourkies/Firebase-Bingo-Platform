import {
  buildRankingConfigFromPreset,
  getDefaultTieBreakers,
  rankingConfigUsesMetric,
  resolveEffectiveRankingConfig,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveUseTilePoints,
} from './conditions';
import type {
  EventConfig,
  ProgressionTier,
  RankingConfig,
  RankingMetric,
  RankingPreset,
  RankingSlot,
  RankingTieBreaker,
  ScoringMode,
} from '../types';

export type RankingSlotTarget = number | 'remaining';

export type RankingEditorAction =
  | { type: 'set_preset'; preset: RankingPreset }
  | { type: 'toggle_use_tile_points'; enabled: boolean }
  | {
      type: 'toggle_point_display';
      field: 'showBoardPoints' | 'showTotalPoints';
      enabled: boolean;
    }
  | { type: 'add_slot' }
  | { type: 'remove_slot'; index: number }
  | { type: 'update_slot'; index: RankingSlotTarget; patch: Partial<RankingSlot> }
  | {
      type: 'set_slot_tie_breakers';
      index: RankingSlotTarget;
      tieBreakers: RankingTieBreaker[] | undefined;
    }
  | {
      type: 'add_slot_tie_breaker';
      index: RankingSlotTarget;
      tieBreaker: RankingTieBreaker;
      isMultiBoard: boolean;
    }
  | {
      type: 'remove_slot_tie_breaker';
      index: RankingSlotTarget;
      tieBreaker: RankingTieBreaker;
      isMultiBoard: boolean;
    }
  | {
      type: 'move_slot_tie_breaker';
      index: RankingSlotTarget;
      fromIndex: number;
      toIndex: number;
      isMultiBoard: boolean;
    }
  | { type: 'add_tier' }
  | { type: 'update_tier_label'; tierIndex: number; label: string | null }
  | { type: 'move_tier'; fromIndex: number; toIndex: number }
  | { type: 'delete_tier'; tierIndex: number }
  | { type: 'add_tile_to_tier'; tierIndex: number; tileId: string }
  | { type: 'remove_tile_from_tier'; tierIndex: number; tileId: string };

export function deriveLegacyScoringMode(
  ranking: RankingConfig,
  useTilePoints: boolean
): ScoringMode {
  if (rankingConfigUsesMetric(ranking, 'board_progression')) return 'board_race';
  if (!useTilePoints && !rankingConfigUsesMetric(ranking, 'tile_progression')) {
    return 'tile_count';
  }
  return 'total_points';
}

export function diagnoseRankingHiddenMetricConflicts(
  config: EventConfig,
  isMultiBoard: boolean
): string[] {
  const useTilePoints = resolveUseTilePoints(config);
  if (!useTilePoints || !isMultiBoard) return [];

  const effectiveRanking = resolveEffectiveRankingConfig(config);
  const showBoardPoints = resolveShowBoardPoints(config, isMultiBoard);
  const showTotalPoints = resolveShowTotalPoints(config, isMultiBoard);
  const allSlots = [...effectiveRanking.slots, effectiveRanking.remainingRule];
  const warnings: string[] = [];

  if (!showTotalPoints) {
    const usesTotalSlot = allSlots.some((s) => s.metric === 'total_points');
    const usesTotalTieBreaker = allSlots.some((s) =>
      s.tieBreakers?.includes('total_points')
    );
    if (usesTotalSlot || usesTotalTieBreaker) {
      warnings.push(
        'Show Total Points is off, but at least one rank slot or custom tie-breaker still references Total Points.'
      );
    }
  }

  if (!showBoardPoints) {
    const usesBoardPtsTieBreaker = allSlots.some((s) =>
      s.tieBreakers?.includes('furthest_board_points')
    );
    if (usesBoardPtsTieBreaker) {
      warnings.push(
        'Show Board Points is off, but a custom tie-breaker still references Furthest Board Points.'
      );
    }
  }

  return warnings;
}

function makeUniqueTierId(existing: ProgressionTier[]): string {
  const used = new Set(existing.map((t) => t.id));
  let idx = existing.length + 1;
  while (used.has(`tier_${idx}`)) idx += 1;
  return `tier_${idx}`;
}

function preservePointDisplayFlags(
  source: RankingConfig,
  target: RankingConfig
): RankingConfig {
  const next: RankingConfig = { ...target };
  if (source.showBoardPoints !== undefined && next.showBoardPoints === undefined) {
    next.showBoardPoints = source.showBoardPoints;
  }
  if (source.showTotalPoints !== undefined && next.showTotalPoints === undefined) {
    next.showTotalPoints = source.showTotalPoints;
  }
  return next;
}

function commitRanking(
  nextRanking: RankingConfig,
  nextUseTilePoints: boolean
): Partial<EventConfig> {
  return {
    useTilePoints: nextUseTilePoints,
    rankingConfig: nextRanking,
    scoringMode: deriveLegacyScoringMode(nextRanking, nextUseTilePoints),
  };
}

function getSlotByTarget(
  ranking: RankingConfig,
  target: RankingSlotTarget
): RankingSlot | undefined {
  return target === 'remaining' ? ranking.remainingRule : ranking.slots[target];
}

function updateSlotByTarget(
  ranking: RankingConfig,
  target: RankingSlotTarget,
  patch: Partial<RankingSlot>
): RankingConfig {
  if (target === 'remaining') {
    const merged: RankingSlot = { ...ranking.remainingRule, ...patch };
    if ('tieBreakers' in patch && patch.tieBreakers === undefined) {
      delete merged.tieBreakers;
    }
    return {
      ...ranking,
      preset: 'custom',
      remainingRule: merged,
    };
  }
  if (target < 0 || target >= ranking.slots.length) {
    return ranking;
  }
  return {
    ...ranking,
    preset: 'custom',
    slots: ranking.slots.map((slot, idx) => {
      if (idx !== target) return slot;
      const merged: RankingSlot = { ...slot, ...patch };
      if ('tieBreakers' in patch && patch.tieBreakers === undefined) {
        delete merged.tieBreakers;
      }
      return merged;
    }),
  };
}

function getActiveTieBreakers(
  config: EventConfig,
  slot: RankingSlot,
  useTilePoints: boolean,
  isMultiBoard: boolean
): RankingTieBreaker[] {
  if (slot.tieBreakers && slot.tieBreakers.length > 0) {
    return [...slot.tieBreakers];
  }
  return [
    ...getDefaultTieBreakers(slot.metric, useTilePoints, {
      showBoardPoints: resolveShowBoardPoints(config, isMultiBoard),
      showTotalPoints: resolveShowTotalPoints(config, isMultiBoard),
    }),
  ];
}

export function applyRankingEditorAction(
  config: EventConfig,
  action: RankingEditorAction
): Partial<EventConfig> {
  const useTilePoints = resolveUseTilePoints(config);
  const effectiveRanking = resolveEffectiveRankingConfig(config);
  const activePreset: RankingPreset = effectiveRanking.preset ?? 'total_points';
  const tiers = effectiveRanking.progressionTiers || [];

  switch (action.type) {
    case 'set_preset': {
      if (action.preset === 'custom') {
        return commitRanking(
          { ...effectiveRanking, preset: 'custom' },
          useTilePoints
        );
      }
      const nextUsePoints =
        action.preset === 'tile_count'
          ? false
          : action.preset === 'total_points'
            ? true
            : useTilePoints;
      const nextRanking = preservePointDisplayFlags(
        effectiveRanking,
        buildRankingConfigFromPreset(
          action.preset,
          nextUsePoints,
          effectiveRanking.progressionTiers
        )
      );
      return commitRanking(nextRanking, nextUsePoints);
    }

    case 'toggle_use_tile_points': {
      const nextEnabled = action.enabled;
      const normalizeMetric = (m: RankingMetric): RankingMetric =>
        !nextEnabled && m === 'total_points' ? 'tile_count' : m;

      const nextRanking: RankingConfig =
        activePreset !== 'custom'
          ? preservePointDisplayFlags(
              effectiveRanking,
              buildRankingConfigFromPreset(
                activePreset === 'tile_count' && nextEnabled
                  ? 'total_points'
                  : activePreset === 'total_points' && !nextEnabled
                    ? 'tile_count'
                    : activePreset,
                nextEnabled,
                effectiveRanking.progressionTiers
              )
            )
          : {
              ...effectiveRanking,
              slots: effectiveRanking.slots.map((s) => ({
                ...s,
                metric: normalizeMetric(s.metric),
              })),
              remainingRule: {
                ...effectiveRanking.remainingRule,
                metric: normalizeMetric(effectiveRanking.remainingRule.metric),
              },
            };

      return commitRanking(nextRanking, nextEnabled);
    }

    case 'toggle_point_display': {
      return commitRanking(
        {
          ...effectiveRanking,
          [action.field]: action.enabled,
        },
        useTilePoints
      );
    }

    case 'add_slot': {
      const usesTileProgression = rankingConfigUsesMetric(
        effectiveRanking,
        'tile_progression'
      );
      const usesBoardProgression = rankingConfigUsesMetric(
        effectiveRanking,
        'board_progression'
      );
      const defaultMetric: RankingMetric = usesTileProgression
        ? 'tile_progression'
        : usesBoardProgression
          ? 'board_progression'
          : useTilePoints
            ? 'total_points'
            : 'tile_count';
      return commitRanking(
        {
          ...effectiveRanking,
          preset: 'custom',
          slots: [...effectiveRanking.slots, { metric: defaultMetric }],
        },
        useTilePoints
      );
    }

    case 'remove_slot': {
      return commitRanking(
        {
          ...effectiveRanking,
          preset: 'custom',
          slots: effectiveRanking.slots.filter((_, i) => i !== action.index),
        },
        useTilePoints
      );
    }

    case 'update_slot': {
      return commitRanking(
        updateSlotByTarget(effectiveRanking, action.index, action.patch),
        useTilePoints
      );
    }

    case 'set_slot_tie_breakers': {
      return commitRanking(
        updateSlotByTarget(effectiveRanking, action.index, {
          tieBreakers: action.tieBreakers,
        }),
        useTilePoints
      );
    }

    case 'add_slot_tie_breaker': {
      const slot = getSlotByTarget(effectiveRanking, action.index);
      if (!slot) return {};
      const current = getActiveTieBreakers(
        config,
        slot,
        useTilePoints,
        action.isMultiBoard
      );
      if (current.includes(action.tieBreaker)) return {};
      return commitRanking(
        updateSlotByTarget(effectiveRanking, action.index, {
          tieBreakers: [...current, action.tieBreaker],
        }),
        useTilePoints
      );
    }

    case 'remove_slot_tie_breaker': {
      const slot = getSlotByTarget(effectiveRanking, action.index);
      if (!slot) return {};
      const current = getActiveTieBreakers(
        config,
        slot,
        useTilePoints,
        action.isMultiBoard
      );
      if (current.length <= 1) return {};
      return commitRanking(
        updateSlotByTarget(effectiveRanking, action.index, {
          tieBreakers: current.filter((tb) => tb !== action.tieBreaker),
        }),
        useTilePoints
      );
    }

    case 'move_slot_tie_breaker': {
      const slot = getSlotByTarget(effectiveRanking, action.index);
      if (!slot) return {};
      const current = getActiveTieBreakers(
        config,
        slot,
        useTilePoints,
        action.isMultiBoard
      );
      if (
        action.fromIndex < 0 ||
        action.fromIndex >= current.length ||
        action.toIndex < 0 ||
        action.toIndex >= current.length ||
        action.fromIndex === action.toIndex
      ) {
        return {};
      }
      const next = [...current];
      [next[action.fromIndex], next[action.toIndex]] = [
        next[action.toIndex],
        next[action.fromIndex],
      ];
      return commitRanking(
        updateSlotByTarget(effectiveRanking, action.index, {
          tieBreakers: next,
        }),
        useTilePoints
      );
    }

    case 'add_tier': {
      const nextTiers: ProgressionTier[] = [
        ...tiers,
        { id: makeUniqueTierId(tiers), label: null, tileIds: [] },
      ];
      return commitRanking(
        { ...effectiveRanking, progressionTiers: nextTiers },
        useTilePoints
      );
    }

    case 'update_tier_label': {
      const nextTiers = tiers.map((t, idx) =>
        idx === action.tierIndex ? { ...t, label: action.label } : t
      );
      return commitRanking(
        { ...effectiveRanking, progressionTiers: nextTiers },
        useTilePoints
      );
    }

    case 'move_tier': {
      if (
        action.fromIndex < 0 ||
        action.fromIndex >= tiers.length ||
        action.toIndex < 0 ||
        action.toIndex >= tiers.length ||
        action.fromIndex === action.toIndex
      ) {
        return {};
      }
      const nextTiers = [...tiers];
      [nextTiers[action.fromIndex], nextTiers[action.toIndex]] = [
        nextTiers[action.toIndex],
        nextTiers[action.fromIndex],
      ];
      return commitRanking(
        { ...effectiveRanking, progressionTiers: nextTiers },
        useTilePoints
      );
    }

    case 'delete_tier': {
      const nextTiers = tiers.filter((_, idx) => idx !== action.tierIndex);
      return commitRanking(
        { ...effectiveRanking, progressionTiers: nextTiers },
        useTilePoints
      );
    }

    case 'add_tile_to_tier': {
      const cleanId = action.tileId.trim();
      if (!cleanId) return {};
      const nextTiers = tiers.map((t, idx) =>
        idx === action.tierIndex && !t.tileIds.includes(cleanId)
          ? { ...t, tileIds: [...t.tileIds, cleanId] }
          : t
      );
      return commitRanking(
        { ...effectiveRanking, progressionTiers: nextTiers },
        useTilePoints
      );
    }

    case 'remove_tile_from_tier': {
      const nextTiers = tiers.map((t, idx) =>
        idx === action.tierIndex
          ? { ...t, tileIds: t.tileIds.filter((id) => id !== action.tileId) }
          : t
      );
      return commitRanking(
        { ...effectiveRanking, progressionTiers: nextTiers },
        useTilePoints
      );
    }
  }
}
