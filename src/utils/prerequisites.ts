import type {
  TileDefinition,
  TileProgressState,
  TileProgressStatus,
} from '../types';
import {
  evaluateCondition,
  getEffectiveTileConditions,
  getReferencedTileIds,
  type ConditionEvalContext,
} from '../domain/conditions';
import { isSubmissionStatus, normalizeTileStatus } from '../domain/tileStyle';

export interface PrerequisiteContext {
  teamTileStates: Record<string, TileProgressState>;
  unlockOnVerifiedOnly?: boolean;
  conditionContext?: ConditionEvalContext;
}

/**
 * Resolves the computed visual and interactive status of a tile for a given team.
 * Delegates all DNF / unified condition evaluation to `evaluateCondition`.
 */
export function computeTileStatus(
  tile: TileDefinition,
  context: PrerequisiteContext
): TileProgressStatus {
  const {
    teamTileStates,
    unlockOnVerifiedOnly = false,
    conditionContext,
  } = context;

  const teamState = teamTileStates[tile.id];

  if (teamState) {
    const canonical = normalizeTileStatus(teamState.status);
    if (isSubmissionStatus(canonical)) {
      return canonical;
    }
  }

  const effectiveConditions = getEffectiveTileConditions(tile);
  if (effectiveConditions.length === 0) {
    return 'unlocked';
  }

  const evalContext: ConditionEvalContext = conditionContext
    ? {
        ...conditionContext,
        tileStates: teamTileStates,
        requireVerified: unlockOnVerifiedOnly,
      }
    : {
        tileStates: teamTileStates,
        tiles: {},
        boards: [],
        boardScores: {},
        boardTileCounts: {},
        requireVerified: unlockOnVerifiedOnly,
      };

  return evaluateCondition(effectiveConditions, evalContext).satisfied
    ? 'unlocked'
    : 'locked';
}

/**
 * Flatten all direct prerequisite tile IDs referenced by a tile (for hover highlighting).
 */
export function getDirectPrerequisiteIds(tile?: TileDefinition | null): string[] {
  if (!tile) return [];
  const ids = new Set<string>();

  if (Array.isArray(tile.prerequisites)) {
    tile.prerequisites.forEach((group) => {
      if (Array.isArray(group)) {
        group.forEach((id) => {
          if (id) ids.add(String(id));
        });
      } else if (group) {
        ids.add(String(group));
      }
    });
  }

  if (tile.unlockConditions && tile.unlockConditions.length > 0) {
    for (const id of getReferencedTileIds(tile.unlockConditions)) {
      ids.add(id);
    }
  }

  return Array.from(ids);
}

/**
 * Normalizes any legacy string prerequisite into a clean `string[][]` structure.
 */
export function parsePrerequisites(raw: unknown): string[][] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => (Array.isArray(item) ? item.map(String) : [String(item)]));
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => (Array.isArray(item) ? item.map(String) : [String(item)]));
      }
    } catch {
      return [trimmed.split(/[,;]/).map((s) => s.trim()).filter(Boolean)];
    }
  }
  return [];
}
