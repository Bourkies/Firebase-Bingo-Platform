import type {
  TileDefinition,
  TileProgressState,
  TileProgressStatus,
  TilePrerequisites,
} from '../types';
import {
  evaluateCondition,
  getReferencedTileIds,
  type ConditionEvalContext,
} from '../domain/conditions';
import { isSubmissionStatus, normalizeTileStatus } from '../domain/tileStyle';

export interface PrerequisiteContext {
  teamTileStates: Record<string, TileProgressState>;
  unlockOnVerifiedOnly?: boolean;
  isCensored?: boolean;
  isAdminGodView?: boolean;
  conditionContext?: ConditionEvalContext;
}

/**
 * Checks if a tile's prerequisites are satisfied for a specific team.
 * Prerequisites are in Disjunctive Normal Form (DNF): (Group1 AND Group1_2) OR (Group2)
 */
export function arePrerequisitesMet(
  prerequisites: TilePrerequisites,
  teamTileStates: Record<string, TileProgressState>,
  unlockOnVerifiedOnly: boolean = false
): boolean {
  if (!prerequisites || prerequisites.length === 0) {
    return true;
  }

  return prerequisites.some((andGroup) => {
    if (!andGroup || andGroup.length === 0) return true;

    return andGroup.every((prereqId) => {
      const state = teamTileStates[prereqId];
      if (!state) return false;

      const canonical = normalizeTileStatus(state.status);
      if (unlockOnVerifiedOnly) {
        return canonical === 'verified';
      }
      return canonical === 'verified' || canonical === 'submitted';
    });
  });
}

/**
 * Resolves the computed visual and interactive status of a tile for a given team.
 */
export function computeTileStatus(
  tile: TileDefinition,
  context: PrerequisiteContext
): TileProgressStatus {
  const {
    teamTileStates,
    unlockOnVerifiedOnly = false,
    isAdminGodView = false,
    conditionContext,
  } = context;

  const teamState = teamTileStates[tile.id];

  if (teamState) {
    const canonical = normalizeTileStatus(teamState.status);
    if (isSubmissionStatus(canonical)) {
      return canonical;
    }
  }

  if (isAdminGodView) {
    return 'unlocked';
  }

  if (tile.unlockConditions && tile.unlockConditions.length > 0 && conditionContext) {
    const evalResult = evaluateCondition(tile.unlockConditions, {
      ...conditionContext,
      tileStates: teamTileStates,
      requireVerified: unlockOnVerifiedOnly,
    });
    return evalResult.satisfied ? 'unlocked' : 'locked';
  }

  const isSatisfied = arePrerequisitesMet(
    tile.prerequisites,
    teamTileStates,
    unlockOnVerifiedOnly
  );

  return isSatisfied ? 'unlocked' : 'locked';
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
