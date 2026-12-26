import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Flag,
  Layers,
  ListOrdered,
  Plus,
  RotateCcw,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import {
  buildRankingConfigFromPreset,
  getDefaultTieBreakers,
  rankingConfigUsesMetric,
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveUseTilePoints,
} from '../../domain/conditions';
import type { BoardEditorCommand } from '../../domain/boardEditor';
import type {
  EventConfig,
  ProgressionTier,
  RankingConfig,
  RankingMetric,
  RankingPreset,
  RankingSlot,
  RankingTieBreaker,
  ScoringMode,
  TileDefinition,
} from '../../types';
import { ConditionBuilder } from './ConditionBuilder';

interface ScoringTabProps {
  config: EventConfig;
  tiles: Record<string, TileDefinition>;
  tileOrder: string[];
  isReadOnly: boolean;
  onDispatch: (command: BoardEditorCommand) => void;
}

const TIE_BREAKER_LABELS: Record<RankingTieBreaker, string> = {
  earliest_time: 'Earliest Time Reached',
  tier_tile_count: 'More Tiles in Highest Tier',
  furthest_board_points: 'Furthest Board Points',
  furthest_board_tiles: 'Furthest Board Tiles',
  total_points: 'Total Points',
  tile_count: 'Total Tiles Completed',
  hard_tiles: 'Hard / Elite / Master Tiles',
  last_completion_time: 'Earliest Overall Last Completion',
};

const TIE_BREAKER_DESCRIPTIONS: Record<RankingTieBreaker, string> = {
  furthest_board_points:
    "Highest points earned strictly on that team's furthest unlocked board (closest to that board's threshold when tied on the same board).",
  furthest_board_tiles:
    "Most scored tiles completed strictly on that team's furthest unlocked board.",
  earliest_time:
    'Earliest timestamp reaching the winning milestone (Race Finish time for Board Progression, highest Ladder tier time for Tile Progression, or overall last completion otherwise).',
  last_completion_time:
    "Earliest timestamp of the team's most recent scored tile across all boards. Note: completing a leftover tile on an earlier board later updates this time.",
  total_points:
    'Highest cumulative points across all boards (tile points + bonus tiles + manual adjustments).',
  tile_count: 'Most scored tiles completed across all boards.',
  tier_tile_count:
    "More validly completed tiles inside the team's highest reached Tile Progression Ladder tier.",
  hard_tiles: 'Most completed tiles tagged as Hard, Elite, or Master tier.',
};

const ALL_TIE_BREAKERS: RankingTieBreaker[] = [
  'earliest_time',
  'tier_tile_count',
  'furthest_board_points',
  'furthest_board_tiles',
  'total_points',
  'tile_count',
  'hard_tiles',
  'last_completion_time',
];

function deriveLegacyScoringMode(
  ranking: RankingConfig,
  useTilePoints: boolean
): ScoringMode {
  if (rankingConfigUsesMetric(ranking, 'board_progression')) return 'board_race';
  if (!useTilePoints && !rankingConfigUsesMetric(ranking, 'tile_progression')) {
    return 'tile_count';
  }
  return 'total_points';
}

function makeUniqueTierId(existing: ProgressionTier[]): string {
  const used = new Set(existing.map((t) => t.id));
  let idx = existing.length + 1;
  while (used.has(`tier_${idx}`)) idx += 1;
  return `tier_${idx}`;
}

export const ScoringTab: React.FC<ScoringTabProps> = ({
  config,
  tiles,
  tileOrder,
  isReadOnly,
  onDispatch,
}) => {
  const useTilePoints = resolveUseTilePoints(config);
  const effectiveRanking = useMemo(
    () => resolveEffectiveRankingConfig(config),
    [config]
  );
  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;
  const showBoardPoints = resolveShowBoardPoints(config, isMultiBoard);
  const showTotalPoints = resolveShowTotalPoints(config, isMultiBoard);
  const activePreset: RankingPreset = effectiveRanking.preset ?? 'total_points';
  const usesTileProgression = rankingConfigUsesMetric(
    effectiveRanking,
    'tile_progression'
  );
  const usesBoardProgression = rankingConfigUsesMetric(
    effectiveRanking,
    'board_progression'
  );

  const allSlots = useMemo(
    () => [...effectiveRanking.slots, effectiveRanking.remainingRule],
    [effectiveRanking.slots, effectiveRanking.remainingRule]
  );
  const hiddenMetricConflicts = useMemo(() => {
    const warnings: string[] = [];
    if (useTilePoints && isMultiBoard && !showTotalPoints) {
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
    if (useTilePoints && isMultiBoard && !showBoardPoints) {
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
  }, [useTilePoints, isMultiBoard, showTotalPoints, showBoardPoints, allSlots]);

  const [expandedTieBreakers, setExpandedTieBreakers] = useState<Record<string, boolean>>({});
  const [showLadderManual, setShowLadderManual] = useState(false);
  const [tierAddSelection, setTierAddSelection] = useState<Record<string, string>>({});

  const preservePointDisplayFlags = (ranking: RankingConfig): RankingConfig => {
    const next: RankingConfig = { ...ranking };
    if (effectiveRanking.showBoardPoints !== undefined && next.showBoardPoints === undefined) {
      next.showBoardPoints = effectiveRanking.showBoardPoints;
    }
    if (effectiveRanking.showTotalPoints !== undefined && next.showTotalPoints === undefined) {
      next.showTotalPoints = effectiveRanking.showTotalPoints;
    }
    return next;
  };

  const commitRanking = (
    nextRanking: RankingConfig,
    nextUseTilePoints: boolean = useTilePoints
  ) => {
    onDispatch({
      type: 'update_config',
      partial: {
        useTilePoints: nextUseTilePoints,
        rankingConfig: nextRanking,
        scoringMode: deriveLegacyScoringMode(nextRanking, nextUseTilePoints),
      },
    });
  };

  const handleTogglePointDisplay = (
    field: 'showBoardPoints' | 'showTotalPoints',
    nextVal: boolean
  ) => {
    commitRanking({
      ...effectiveRanking,
      [field]: nextVal,
    });
  };

  const handleToggleUseTilePoints = (nextEnabled: boolean) => {
    const normalizeMetric = (m: RankingMetric): RankingMetric =>
      !nextEnabled && m === 'total_points' ? 'tile_count' : m;

    const nextRanking: RankingConfig =
      activePreset !== 'custom'
        ? preservePointDisplayFlags(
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

    commitRanking(nextRanking, nextEnabled);
  };

  const handlePresetChange = (preset: RankingPreset) => {
    if (preset === 'custom') {
      commitRanking({ ...effectiveRanking, preset: 'custom' });
      return;
    }
    const nextUsePoints =
      preset === 'tile_count'
        ? false
        : preset === 'total_points'
          ? true
          : useTilePoints;
    const nextRanking = preservePointDisplayFlags(
      buildRankingConfigFromPreset(
        preset,
        nextUsePoints,
        effectiveRanking.progressionTiers
      )
    );
    commitRanking(nextRanking, nextUsePoints);
  };

  const updateSlot = (index: number | 'remaining', patch: Partial<RankingSlot>) => {
    if (index === 'remaining') {
      commitRanking({
        ...effectiveRanking,
        preset: 'custom',
        remainingRule: { ...effectiveRanking.remainingRule, ...patch },
      });
      return;
    }
    const nextSlots = effectiveRanking.slots.map((s, i) =>
      i === index ? { ...s, ...patch } : s
    );
    commitRanking({ ...effectiveRanking, preset: 'custom', slots: nextSlots });
  };

  const addRankSlot = () => {
    const defaultMetric: RankingMetric = usesTileProgression
      ? 'tile_progression'
      : usesBoardProgression
        ? 'board_progression'
        : useTilePoints
          ? 'total_points'
          : 'tile_count';
    commitRanking({
      ...effectiveRanking,
      preset: 'custom',
      slots: [...effectiveRanking.slots, { metric: defaultMetric }],
    });
  };

  const removeRankSlot = (index: number) => {
    commitRanking({
      ...effectiveRanking,
      preset: 'custom',
      slots: effectiveRanking.slots.filter((_, i) => i !== index),
    });
  };

  const tieBreakerGuide = useMemo(
    () => (
      <div className="help-tip-guide">
        <div className="help-tip-guide-title">How Tie-Breakers Work</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Evaluated strictly in order (<strong>1 → 2 → 3…</strong>) only when teams are tied on the primary ranking criterion above.
        </div>
        <div className="help-tip-guide-section">Available Tie-Breakers</div>
        <ul className="help-tip-guide-list">
          {ALL_TIE_BREAKERS.map((tb) => (
            <li key={tb}>
              <strong>{TIE_BREAKER_LABELS[tb]}:</strong> {TIE_BREAKER_DESCRIPTIONS[tb]}
            </li>
          ))}
        </ul>
        <div className="help-tip-guide-note">
          <strong>Final fallback:</strong> If teams remain tied after every listed tie-breaker, the engine checks{' '}
          {showTotalPoints ? (
            <>
              <strong>Total Points</strong>, then{' '}
            </>
          ) : null}
          <strong>earliest overall completion</strong>, then <strong>total tiles completed</strong>.
        </div>
      </div>
    ),
    [showTotalPoints]
  );

  const rankingStructureGuide = useMemo(
    () => (
      <div className="help-tip-guide">
        <div className="help-tip-guide-title">How Ranking Structure Works</div>
        <div className="help-tip-guide-section">Evaluation Order</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Rank slots (<strong>#1, #2, …</strong>) are awarded top-to-bottom. Once a team wins a slot, they are excluded from every lower rank. <strong>Remaining Ranks</strong> sorts all leftover teams — leave Rank Slots empty if every team uses the same rule.
        </div>
        <div className="help-tip-guide-section">Ranking Criteria</div>
        <ul className="help-tip-guide-list">
          <li>
            <strong>Board Progression (Multi-Board):</strong> Fastest team to satisfy the <strong>Race Finish Condition</strong> wins. If nobody has finished, ranks by furthest unlocked board first, then tie-breakers.
          </li>
          <li>
            <strong>Tile Progression (Ladder):</strong> Ranks by highest milestone tier reached on the ordered <strong>Tile Progression Ladder</strong> (requires an unbroken chain of scored prerequisites back to starting tiles).
          </li>
          <li>
            <strong>Total Points:</strong> Ranks by highest cumulative score across all boards (tile points + bonus tiles + manual adjustments). Falls back to Tile Count if <em>Use Tile Points</em> is off.
          </li>
          <li>
            <strong>Tile Count:</strong> Ranks by total scored tiles completed across all boards.
          </li>
        </ul>
        <div className="help-tip-guide-note">
          <strong>Timing note:</strong> All timestamps compare submission <code>completedAt</code> (editable by moderators during review), never moderator approval latency.
        </div>
      </div>
    ),
    []
  );

  const toggleTieBreakerKey = (key: string) =>
    setExpandedTieBreakers((prev) => ({ ...prev, [key]: !prev[key] }));

  const renderTieBreakerDrawer = (
    slotKey: string,
    slot: RankingSlot,
    slotIndex: number | 'remaining'
  ) => {
    const isExpanded = Boolean(expandedTieBreakers[slotKey]);
    const hasCustom = Boolean(slot.tieBreakers && slot.tieBreakers.length > 0);
    const activeList = hasCustom
      ? slot.tieBreakers!
      : getDefaultTieBreakers(slot.metric, useTilePoints, {
          showBoardPoints,
          showTotalPoints,
        });
    const availableToAdd = ALL_TIE_BREAKERS.filter(
      (tb) =>
        !activeList.includes(tb) &&
        (tb !== 'total_points' || showTotalPoints) &&
        (tb !== 'furthest_board_points' || (useTilePoints && showBoardPoints))
    );

    const setTieBreakers = (next: RankingTieBreaker[] | undefined) => {
      updateSlot(slotIndex, { tieBreakers: next });
    };

    return (
      <div style={{ marginTop: '4px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '2px 6px', fontSize: '0.72rem', color: 'var(--text-secondary)' }}
            onClick={() => toggleTieBreakerKey(slotKey)}
          >
            {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            <span>
              {hasCustom ? 'Custom tie-breakers' : 'Customize tie-breakers'}
            </span>
          </button>
          <HelpTip
            label="How tie-breakers work"
            size="wide"
            content={tieBreakerGuide}
          />
        </div>

        {isExpanded && (
          <div
            style={{
              marginTop: '6px',
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: 'rgba(0, 0, 0, 0.2)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {hasCustom ? 'Custom order:' : 'Default order:'}
              </span>
              {hasCustom && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={isReadOnly}
                  style={{ padding: '2px 6px', fontSize: '0.7rem' }}
                  onClick={() => setTieBreakers(undefined)}
                >
                  <RotateCcw size={11} />
                  <span>Use Defaults</span>
                </button>
              )}
            </div>

            {activeList.map((tb, idx) => (
              <div
                key={tb}
                title={TIE_BREAKER_DESCRIPTIONS[tb]}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  fontSize: '0.75rem',
                  padding: '3px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <span>
                  {idx + 1}. {TIE_BREAKER_LABELS[tb]}
                </span>
                <div style={{ display: 'flex', gap: '2px' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    disabled={isReadOnly || idx === 0}
                    style={{ padding: '2px' }}
                    title="Move tie-breaker up"
                    onClick={() => {
                      const next = [...activeList];
                      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                      setTieBreakers(next);
                    }}
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    disabled={isReadOnly || idx >= activeList.length - 1}
                    style={{ padding: '2px' }}
                    title="Move tie-breaker down"
                    onClick={() => {
                      const next = [...activeList];
                      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                      setTieBreakers(next);
                    }}
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    disabled={isReadOnly || activeList.length <= 1}
                    style={{ padding: '2px', color: 'var(--danger)' }}
                    title="Remove tie-breaker"
                    onClick={() => setTieBreakers(activeList.filter((item) => item !== tb))}
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
            ))}

            {availableToAdd.length > 0 && (
              <select
                className="input"
                disabled={isReadOnly}
                style={{ fontSize: '0.74rem', padding: '4px 8px' }}
                value=""
                onChange={(e) => {
                  const chosen = e.target.value as RankingTieBreaker;
                  if (!chosen) return;
                  setTieBreakers([...activeList, chosen]);
                }}
              >
                <option value="">+ Add tie-breaker...</option>
                {availableToAdd.map((tb) => (
                  <option key={tb} value={tb}>
                    {TIE_BREAKER_LABELS[tb]}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSlotMetricOptions = (currentMetric: RankingMetric) => (
    <>
      <option value="tile_progression">Tile Progression (Ladder)</option>
      {(isMultiBoard || currentMetric === 'board_progression') && (
        <option value="board_progression">Board Progression (Multi-Board)</option>
      )}
      {(useTilePoints || currentMetric === 'total_points') && (
        <option value="total_points">
          {useTilePoints ? 'Total Points' : 'Total Points (uses Tiles)'}
        </option>
      )}
      <option value="tile_count">Tile Count</option>
    </>
  );

  // Tile Progression Ladder helpers
  const tiers = effectiveRanking.progressionTiers || [];
  const usedTileIds = useMemo(() => {
    const set = new Set<string>();
    for (const tier of tiers) {
      for (const tid of tier.tileIds) set.add(tid);
    }
    return set;
  }, [tiers]);

  const updateTiers = (nextTiers: ProgressionTier[]) => {
    commitRanking({ ...effectiveRanking, progressionTiers: nextTiers });
  };

  const addTier = () => {
    updateTiers([
      ...tiers,
      { id: makeUniqueTierId(tiers), label: null, tileIds: [] },
    ]);
  };

  const showLadderCard =
    usesTileProgression || tiers.length > 0 || showLadderManual;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Card 1: Points & Verification Rules */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Trophy size={16} color="var(--accent-primary)" />
          <span>Points &amp; Verification</span>
        </h2>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            cursor: isReadOnly ? 'not-allowed' : 'pointer',
            padding: '10px 12px',
            backgroundColor: 'var(--bg-surface-elevated)',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div>
            <div style={{ fontSize: '0.84rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span>Use Tile Points</span>
              <HelpTip
                label="About Use Tile Points"
                text="Turn off for tile-count or pure progression bingos. Hides tile point inputs, corner badges, and Scoreboard point columns everywhere."
              />
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {useTilePoints
                ? 'Tiles carry point values; adjust badge visibility under Event Rules → Board Tile Display.'
                : 'Points are hidden everywhere; rankings and charts track completed tiles.'}
            </div>
          </div>
          <input
            type="checkbox"
            disabled={isReadOnly}
            checked={useTilePoints}
            onChange={(e) => handleToggleUseTilePoints(e.target.checked)}
            style={{ width: '18px', height: '18px' }}
          />
        </label>

        {useTilePoints && isMultiBoard && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
              paddingLeft: '0.85rem',
              borderLeft: '2px solid var(--border-subtle)',
              marginLeft: '0.25rem',
            }}
          >
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                cursor: isReadOnly ? 'not-allowed' : 'pointer',
                padding: '9px 12px',
                backgroundColor: 'var(--bg-surface-elevated)',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>Show Board Points</span>
                  <HelpTip
                    label="About Show Board Points"
                    text="Displays per-board points and auto-detected unlock/finish thresholds (e.g. Board: 2 / 10 pts) on Board headers, board switcher tabs, and the Scoreboard Board Pts column. Turn off to hide per-board points and remove Furthest Board Points from default tie-breakers."
                  />
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                  Show per-board score &amp; threshold progress (e.g. 2 / 10 pts).
                </div>
              </div>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={showBoardPoints}
                onChange={(e) =>
                  handleTogglePointDisplay('showBoardPoints', e.target.checked)
                }
                style={{ width: '17px', height: '17px' }}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                cursor: isReadOnly ? 'not-allowed' : 'pointer',
                padding: '9px 12px',
                backgroundColor: 'var(--bg-surface-elevated)',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span>Show Total Points</span>
                  <HelpTip
                    label="About Show Total Points"
                    text="Displays cumulative cross-board Total Points on Board headers, the Scoreboard Total Score column, Progress Chart, and Team Scorecards. Turn off when points only track progress toward each board's threshold."
                  />
                </div>
                <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                  Show cumulative cross-board total points across all boards.
                </div>
              </div>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={showTotalPoints}
                onChange={(e) =>
                  handleTogglePointDisplay('showTotalPoints', e.target.checked)
                }
                style={{ width: '17px', height: '17px' }}
              />
            </label>

            {hiddenMetricConflicts.length > 0 && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.45)',
                  color: '#fbbf24',
                  fontSize: '0.74rem',
                  lineHeight: 1.4,
                }}
              >
                {hiddenMetricConflicts.map((msg) => (
                  <div key={msg} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>{msg}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '12px',
            backgroundColor: 'var(--bg-surface-elevated)',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              cursor: isReadOnly ? 'not-allowed' : 'pointer',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.84rem', fontWeight: 600 }}>
              <span>Score On Verified Only</span>
              <HelpTip
                label="About Score On Verified Only"
                text="Only count tiles, points, and progression milestones after moderator verification. Timing always uses completedAt (editable on approval)."
              />
            </div>
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={config.scoreOnVerifiedOnly !== false}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { scoreOnVerifiedOnly: e.target.checked },
                })
              }
              style={{ width: '18px', height: '18px' }}
            />
          </label>

          {isMultiBoard && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                cursor: isReadOnly ? 'not-allowed' : 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.84rem', fontWeight: 600 }}>
                <span>Board Unlocks Require Verified</span>
                <HelpTip
                  label="About Board Unlocks Require Verified"
                  text="Prevents unverified submissions from unlocking hidden next boards. Recommended ON."
                />
              </div>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={config.boardUnlockOnVerifiedOnly !== false}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: { boardUnlockOnVerifiedOnly: e.target.checked },
                  })
                }
                style={{ width: '18px', height: '18px' }}
              />
            </label>
          )}
        </div>
      </div>

      {/* Card 2: Ranking Structure (Presets + Rank Slots + Remaining Ranks) */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ListOrdered size={16} color="var(--accent-primary)" />
          <span>Ranking Structure</span>
          <HelpTip
            label="How Ranking Structure works"
            size="wide"
            content={rankingStructureGuide}
          />
        </h2>

        <div>
          <label
            htmlFor="ranking-preset-select"
            style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
          >
            Ranking Preset
          </label>
          <select
            id="ranking-preset-select"
            className="input"
            disabled={isReadOnly}
            value={activePreset}
            onChange={(e) => handlePresetChange(e.target.value as RankingPreset)}
          >
            <option value="total_points">Standard Total Points</option>
            <option value="tile_count">Tile Count Only</option>
            <option value="tile_progression_race">Tile Progression Race (1st–2nd Prog, 3rd+ Pts/Tiles)</option>
            <option value="board_race">Multi-Board Race (1st–2nd Board, 3rd+ Pts/Tiles)</option>
            <option value="custom">Custom Slots</option>
          </select>
        </div>

        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
          Evaluated top-to-bottom — once a team claims a rank slot, they are excluded from all lower ranks.
        </div>

        {/* Specific Rank Slots */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {effectiveRanking.slots.map((slot, idx) => (
            <div
              key={`slot_${idx}`}
              style={{
                padding: '10px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--accent-primary)' }}>
                  Rank #{idx + 1}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  disabled={isReadOnly}
                  title={`Remove Rank #${idx + 1} slot`}
                  style={{ padding: '2px', color: 'var(--danger)' }}
                  onClick={() => removeRankSlot(idx)}
                >
                  <Trash2 size={13} />
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '6px' }}>
                <select
                  aria-label={`Rank ${idx + 1} criterion`}
                  className="input"
                  disabled={isReadOnly}
                  style={{ fontSize: '0.8rem' }}
                  value={slot.metric}
                  onChange={(e) =>
                    updateSlot(idx, {
                      metric: e.target.value as RankingMetric,
                      tieBreakers: undefined,
                    })
                  }
                >
                  {renderSlotMetricOptions(slot.metric)}
                </select>
                <input
                  type="text"
                  className="input"
                  disabled={isReadOnly}
                  style={{ fontSize: '0.78rem' }}
                  placeholder="Badge label (auto)"
                  value={slot.label || ''}
                  onChange={(e) =>
                    updateSlot(idx, { label: e.target.value || null })
                  }
                />
              </div>

              {renderTieBreakerDrawer(`slot_${idx}`, slot, idx)}
            </div>
          ))}

          <button
            type="button"
            className="btn btn-secondary"
            disabled={isReadOnly}
            style={{ fontSize: '0.78rem', padding: '5px 10px', alignSelf: 'flex-start' }}
            onClick={addRankSlot}
          >
            <Plus size={14} />
            <span>Add Rank Slot (#{effectiveRanking.slots.length + 1})</span>
          </button>
        </div>

        {/* Remaining Ranks */}
        <div
          style={{
            padding: '10px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-strong)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
            Remaining Ranks (#{effectiveRanking.slots.length + 1}+)
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '6px' }}>
            <select
              aria-label="Remaining ranks criterion"
              className="input"
              disabled={isReadOnly}
              style={{ fontSize: '0.8rem' }}
              value={effectiveRanking.remainingRule.metric}
              onChange={(e) =>
                updateSlot('remaining', {
                  metric: e.target.value as RankingMetric,
                  tieBreakers: undefined,
                })
              }
            >
              {renderSlotMetricOptions(effectiveRanking.remainingRule.metric)}
            </select>
            <input
              type="text"
              className="input"
              disabled={isReadOnly}
              style={{ fontSize: '0.78rem' }}
              placeholder="Badge label (auto)"
              value={effectiveRanking.remainingRule.label || ''}
              onChange={(e) =>
                updateSlot('remaining', { label: e.target.value || null })
              }
            />
          </div>
          {renderTieBreakerDrawer('remaining', effectiveRanking.remainingRule, 'remaining')}
        </div>
      </div>

      {/* Card 3: Tile Progression Ladder */}
      {showLadderCard ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Layers size={16} color="var(--accent-primary)" />
              <span>Tile Progression Ladder</span>
              <HelpTip
                label="About Tile Progression Ladder"
                text="List only the top milestone tiers from highest (Tier 1) to lowest. Multiple tiles in the same tier are treated as equivalent; earliest completion time breaks ties by default."
              />
            </h2>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={isReadOnly}
              style={{ padding: '4px 9px', fontSize: '0.75rem' }}
              onClick={addTier}
            >
              <Plus size={13} />
              <span>Add Tier</span>
            </button>
          </div>

          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
            Out-of-order protection is automatic: a tile only counts toward progression when its prerequisite chain is also scored.
          </div>

          {tiers.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '8px 0' }}>
              No tiers added yet. Click <strong>Add Tier</strong> and start from your final tile (e.g. V1).
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {tiers.map((tier, idx) => {
                const candidateIds = tileOrder.filter(
                  (tid) => !usedTileIds.has(tid) && Boolean(tiles[tid])
                );
                const selectedToAdd = tierAddSelection[tier.id] || '';
                return (
                  <div
                    key={tier.id}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span
                        className="badge badge-unlocked"
                        style={{ fontSize: '0.7rem', flexShrink: 0 }}
                      >
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        className="input"
                        disabled={isReadOnly}
                        style={{ fontSize: '0.78rem', padding: '4px 8px' }}
                        placeholder={`Tier ${idx + 1}`}
                        value={tier.label || ''}
                        onChange={(e) => {
                          const next = tiers.map((t, i) =>
                            i === idx ? { ...t, label: e.target.value || null } : t
                          );
                          updateTiers(next);
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly || idx === 0}
                        style={{ padding: '3px' }}
                        title="Move tier higher"
                        onClick={() => {
                          const next = [...tiers];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          updateTiers(next);
                        }}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly || idx >= tiers.length - 1}
                        style={{ padding: '3px' }}
                        title="Move tier lower"
                        onClick={() => {
                          const next = [...tiers];
                          [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                          updateTiers(next);
                        }}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly}
                        style={{ padding: '3px', color: 'var(--danger)' }}
                        title="Delete tier"
                        onClick={() => updateTiers(tiers.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {/* Tile chips */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                      {tier.tileIds.map((tid) => (
                        <span
                          key={tid}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 7px',
                            borderRadius: '9999px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-strong)',
                            fontSize: '0.73rem',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          <span>
                            {tid}
                            {tiles[tid]?.name ? ` (${tiles[tid].name})` : ''}
                          </span>
                          {!isReadOnly && (
                            <button
                              type="button"
                              aria-label={`Remove ${tid} from tier`}
                              onClick={() => {
                                const next = tiers.map((t, i) =>
                                  i === idx
                                    ? { ...t, tileIds: t.tileIds.filter((id) => id !== tid) }
                                    : t
                                );
                                updateTiers(next);
                              }}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                color: 'var(--danger)',
                                display: 'inline-flex',
                                padding: 0,
                              }}
                            >
                              <X size={11} />
                            </button>
                          )}
                        </span>
                      ))}
                    </div>

                    {/* Add tile selector */}
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <select
                        className="input"
                        disabled={isReadOnly || candidateIds.length === 0}
                        style={{ fontSize: '0.76rem', padding: '4px 8px' }}
                        value={selectedToAdd}
                        onChange={(e) =>
                          setTierAddSelection((prev) => ({ ...prev, [tier.id]: e.target.value }))
                        }
                      >
                        <option value="">
                          {candidateIds.length === 0
                            ? 'All tiles assigned'
                            : 'Select tile to add...'}
                        </option>
                        {candidateIds.map((tid) => (
                          <option key={tid} value={tid}>
                            {tid} — {tiles[tid]?.name || 'Unnamed'}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={isReadOnly || !selectedToAdd}
                        style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                        onClick={() => {
                          if (!selectedToAdd) return;
                          const next = tiers.map((t, i) =>
                            i === idx
                              ? { ...t, tileIds: [...t.tileIds, selectedToAdd] }
                              : t
                          );
                          updateTiers(next);
                          setTierAddSelection((prev) => ({ ...prev, [tier.id]: '' }));
                        }}
                      >
                        Add
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-ghost"
          style={{ alignSelf: 'flex-start', fontSize: '0.78rem' }}
          onClick={() => setShowLadderManual(true)}
        >
          <Plus size={13} />
          <span>Configure Tile Progression Ladder</span>
        </button>
      )}

      {/* Card 4: Race Finish Condition (Board Progression) */}
      {(usesBoardProgression || config.scoringMode === 'board_race') && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Flag size={16} color="var(--accent-primary)" />
            <span>Race Finish Condition</span>
            <HelpTip
              label="About Race Finish Condition"
              text="When a team satisfies this condition, their Race Finish timestamp is recorded to lock in top Board Progression slots."
            />
          </h2>
          <ConditionBuilder
            value={config.raceFinishConditions || []}
            boards={boards}
            tiles={tiles}
            tileOrder={tileOrder}
            scoringMode={useTilePoints ? 'board_race' : 'tile_count'}
            isReadOnly={isReadOnly}
            emptyLabel="No finish condition set (teams rank by furthest board & tie-breakers)."
            onChange={(next) =>
              onDispatch({
                type: 'update_config',
                partial: { raceFinishConditions: next },
              })
            }
          />
        </div>
      )}
    </div>
  );
};
