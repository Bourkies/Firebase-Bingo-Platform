import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Eye,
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
import { resolveScoreboardVisibility } from '../../domain/accessPolicy';
import {
  getDefaultTieBreakers,
  rankingConfigUsesMetric,
  resolveEffectiveRankingConfig,
  resolveEventBoards,
  resolveShowBoardPoints,
  resolveShowTotalPoints,
  resolveUseTilePoints,
  resolveVisibilityConfig,
} from '../../domain/conditions';
import {
  diagnoseRankingHiddenMetricConflicts,
  type RankingEditorAction,
} from '../../domain/rankingEditor';
import type { BoardEditorCommand } from '../../domain/boardEditor';
import type {
  AdminPrivateViewPolicy,
  BoardVisibility,
  EventConfig,
  RankingMetric,
  RankingPreset,
  RankingSlot,
  RankingTieBreaker,
  ScoreboardVisibility,
  StandingsScope,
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

  const hiddenMetricConflicts = useMemo(
    () => diagnoseRankingHiddenMetricConflicts(config, isMultiBoard),
    [config, isMultiBoard]
  );

  const [expandedTieBreakers, setExpandedTieBreakers] = useState<Record<string, boolean>>({});
  const [showLadderManual, setShowLadderManual] = useState(false);
  const [tierAddSelection, setTierAddSelection] = useState<Record<string, string>>({});

  const dispatchRanking = (action: RankingEditorAction) => {
    onDispatch({ type: 'update_ranking', action });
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
                  onClick={() =>
                    dispatchRanking({
                      type: 'set_slot_tie_breakers',
                      index: slotIndex,
                      tieBreakers: undefined,
                    })
                  }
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
                    onClick={() =>
                      dispatchRanking({
                        type: 'move_slot_tie_breaker',
                        index: slotIndex,
                        fromIndex: idx,
                        toIndex: idx - 1,
                        isMultiBoard,
                      })
                    }
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    disabled={isReadOnly || idx >= activeList.length - 1}
                    style={{ padding: '2px' }}
                    title="Move tie-breaker down"
                    onClick={() =>
                      dispatchRanking({
                        type: 'move_slot_tie_breaker',
                        index: slotIndex,
                        fromIndex: idx,
                        toIndex: idx + 1,
                        isMultiBoard,
                      })
                    }
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    disabled={isReadOnly || activeList.length <= 1}
                    style={{ padding: '2px', color: 'var(--danger)' }}
                    title="Remove tie-breaker"
                    onClick={() =>
                      dispatchRanking({
                        type: 'remove_slot_tie_breaker',
                        index: slotIndex,
                        tieBreaker: tb,
                        isMultiBoard,
                      })
                    }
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
                  dispatchRanking({
                    type: 'add_slot_tie_breaker',
                    index: slotIndex,
                    tieBreaker: chosen,
                    isMultiBoard,
                  });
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

  const showLadderCard =
    usesTileProgression || tiers.length > 0 || showLadderManual;
  const scoreboardVisibility: ScoreboardVisibility = resolveScoreboardVisibility(config);
  const visibilityConfig = resolveVisibilityConfig(config.visibilityConfig);
  const showPanelsConfig =
    scoreboardVisibility !== 'disabled' && scoreboardVisibility !== 'own_team_only';

  const visibilitySummary = useMemo(() => {
    const boardLabel =
      config.boardVisibility === 'private'
        ? 'Private boards'
        : config.boardVisibility === 'members_only'
          ? 'Members-only boards'
          : 'Public boards';
    if (scoreboardVisibility === 'disabled') return `${boardLabel} • Scoreboard disabled (staff only).`;
    if (scoreboardVisibility === 'own_team_only') return `${boardLabel} • Full fog-of-war (own team only).`;
    const parts: string[] = [
      `${visibilityConfig.standingsScope === 'top_3' ? 'Top 3 (+ own)' : 'All teams'} standings`,
    ];
    if (visibilityConfig.showProgressChart) {
      parts.push(visibilityConfig.showRivalScores ? 'Timeline' : 'Timeline (own only)');
    }
    if (visibilityConfig.showActivityFeed) {
      parts.push(
        `Activity Feed${
          isMultiBoard && config.boardVisibility === 'private' && visibilityConfig.maskLockedBoardActivity
            ? ' (later boards masked)'
            : ''
        }${visibilityConfig.showActivityContributors ? '' : ' (no names)'}`
      );
    }
    return `${boardLabel} • ${scoreboardVisibility === 'members_only' ? 'Members' : 'Public'} scoreboard: ${parts.join(', ')}.`;
  }, [config.boardVisibility, scoreboardVisibility, visibilityConfig, isMultiBoard]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Card 0: Visibility & Privacy (moved from Event Rules, decoupled Scoreboard panels) */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Eye size={16} color="var(--accent-primary)" />
          <span>Visibility &amp; Privacy</span>
        </h2>

        <div>
          <label
            htmlFor="scoring-board-visibility"
            style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
          >
            Board Visibility
            <HelpTip
              label="About Board Visibility"
              text="Public lets everyone view every team's board progress. Private isolates each team to their own board in Firestore rules."
            />
          </label>
          <select
            id="scoring-board-visibility"
            className="input"
            disabled={isReadOnly}
            value={config.boardVisibility}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { boardVisibility: e.target.value as BoardVisibility },
              })
            }
          >
            <option value="public">Public (All teams visible)</option>
            <option value="members_only">Members Only (All teams visible to members)</option>
            <option value="private">Private (Teams only see own progress)</option>
          </select>
        </div>

        {config.boardVisibility === 'private' && (
          <div>
            <label
              htmlFor="admin-private-view-policy"
              style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Admin Private Board View Policy
            </label>
            <select
              id="admin-private-view-policy"
              className="input"
              disabled={isReadOnly}
              value={config.adminPrivateViewPolicy || 'allow_toggle'}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: {
                    adminPrivateViewPolicy: e.target.value as AdminPrivateViewPolicy,
                  },
                })
              }
            >
              <option value="allow_toggle">Allow Toggle (Fair Play ↔ God View)</option>
              <option value="force_own_team_if_player">Force Own Team If Admin Is Playing</option>
              <option value="all_teams">Always Show All Teams To Admins</option>
            </select>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Applies to Event Admins only. Event Mods always view only their own team on private boards.
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="scoreboard-visibility-select"
            style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
          >
            Scoreboard Visibility
            <HelpTip
              label="About Scoreboard Visibility"
              text="Even when boards are private, Public and Members Only can independently show Standings, Timeline, and Activity Feed via the 1-read server-projected summary."
            />
          </label>
          <select
            id="scoreboard-visibility-select"
            className="input"
            disabled={isReadOnly}
            value={scoreboardVisibility}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { scoreboardVisibility: e.target.value as ScoreboardVisibility },
              })
            }
          >
            {config.boardVisibility === 'private' ? (
              <>
                <option value="public">Public (Everyone — Decoupled Panels)</option>
                <option value="members_only">Event Members Only (Decoupled Panels)</option>
                <option value="own_team_only">Own Team Only (Full Fog-of-War)</option>
                <option value="disabled">Disabled (Staff / God View Only)</option>
              </>
            ) : (
              <>
                <option value="public">Public (Everyone)</option>
                <option value="members_only">Event Members Only</option>
                <option value="disabled">Disabled (Staff / God View Only)</option>
              </>
            )}
          </select>
        </div>

        {showPanelsConfig && (
          <div
            style={{
              padding: '0.75rem',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-elevated)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span>Standings &amp; Scoreboard Panels</span>
              <HelpTip
                label="About Decoupled Scoreboard Panels"
                text="These toggles work independently of Board Visibility. On private boards, hidden fields and locked-board tiles are stripped server-side before saving standings/summary."
              />
            </div>

            <div>
              <label
                htmlFor="standings-scope-select"
                style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}
              >
                Standings Scope
              </label>
              <select
                id="standings-scope-select"
                className="input"
                disabled={isReadOnly}
                value={visibilityConfig.standingsScope}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      visibilityConfig: {
                        ...visibilityConfig,
                        standingsScope: e.target.value as StandingsScope,
                      },
                    },
                  })
                }
              >
                <option value="all">All Teams</option>
                <option value="top_3">Top 3 Only (+ Own Team)</option>
              </select>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                Applies consistently to Standings, Activity Feed, and Timeline.
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={visibilityConfig.showRivalStage}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      visibilityConfig: {
                        ...visibilityConfig,
                        showRivalStage: e.target.checked,
                      },
                    },
                  })
                }
              />
              <span>Show Rival Current Stage / Board</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={visibilityConfig.showRivalScores}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      visibilityConfig: {
                        ...visibilityConfig,
                        showRivalScores: e.target.checked,
                      },
                    },
                  })
                }
              />
              <span>Show Rival Scores &amp; Tile Counts</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={visibilityConfig.showProgressChart}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      visibilityConfig: {
                        ...visibilityConfig,
                        showProgressChart: e.target.checked,
                      },
                    },
                  })
                }
              />
              <span>Show Timeline Chart</span>
            </label>
            {visibilityConfig.showProgressChart && !visibilityConfig.showRivalScores && (
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '24px', marginTop: '-4px' }}>
                Rival scores are hidden, so Timeline displays own team only.
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', cursor: isReadOnly ? 'not-allowed' : 'pointer' }}>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={visibilityConfig.showActivityFeed}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      visibilityConfig: {
                        ...visibilityConfig,
                        showActivityFeed: e.target.checked,
                      },
                    },
                  })
                }
              />
              <span>Show Activity Feed</span>
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.78rem',
                marginLeft: '18px',
                opacity: visibilityConfig.showActivityFeed ? 1 : 0.5,
                cursor: isReadOnly || !visibilityConfig.showActivityFeed ? 'not-allowed' : 'pointer',
              }}
            >
              <input
                type="checkbox"
                disabled={isReadOnly || !visibilityConfig.showActivityFeed}
                checked={visibilityConfig.showActivityContributors}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      visibilityConfig: {
                        ...visibilityConfig,
                        showActivityContributors: e.target.checked,
                      },
                    },
                  })
                }
              />
              <span>Show Contributor Names</span>
            </label>

            {isMultiBoard && config.boardVisibility === 'private' && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  fontSize: '0.78rem',
                  marginLeft: '18px',
                  opacity: visibilityConfig.showActivityFeed || visibilityConfig.showProgressChart ? 1 : 0.5,
                  cursor:
                    isReadOnly || (!visibilityConfig.showActivityFeed && !visibilityConfig.showProgressChart)
                      ? 'not-allowed'
                      : 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  style={{ marginTop: '2px' }}
                  disabled={
                    isReadOnly || (!visibilityConfig.showActivityFeed && !visibilityConfig.showProgressChart)
                  }
                  checked={visibilityConfig.maskLockedBoardActivity}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_config',
                      partial: {
                        visibilityConfig: {
                          ...visibilityConfig,
                          maskLockedBoardActivity: e.target.checked,
                        },
                      },
                    })
                  }
                />
                <span>
                  Mask Locked Board Tiles
                  <span style={{ display: 'block', fontSize: '0.69rem', color: 'var(--text-muted)' }}>
                    Server-side masking: non-starter board completions appear as &ldquo;Board N Tile&rdquo; with no tile ID or icon.
                  </span>
                </span>
              </label>
            )}
          </div>
        )}

        <div
          style={{
            padding: '0.55rem 0.75rem',
            borderRadius: '6px',
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.4,
          }}
        >
          <strong style={{ color: 'var(--text-primary)' }}>Summary:</strong> {visibilitySummary}
        </div>
      </div>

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
            onChange={(e) =>
              dispatchRanking({
                type: 'toggle_use_tile_points',
                enabled: e.target.checked,
              })
            }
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
                  dispatchRanking({
                    type: 'toggle_point_display',
                    field: 'showBoardPoints',
                    enabled: e.target.checked,
                  })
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
                  dispatchRanking({
                    type: 'toggle_point_display',
                    field: 'showTotalPoints',
                    enabled: e.target.checked,
                  })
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
            onChange={(e) =>
              dispatchRanking({
                type: 'set_preset',
                preset: e.target.value as RankingPreset,
              })
            }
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
                  onClick={() => dispatchRanking({ type: 'remove_slot', index: idx })}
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
                    dispatchRanking({
                      type: 'update_slot',
                      index: idx,
                      patch: {
                        metric: e.target.value as RankingMetric,
                        tieBreakers: undefined,
                      },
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
                    dispatchRanking({
                      type: 'update_slot',
                      index: idx,
                      patch: { label: e.target.value || null },
                    })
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
            onClick={() => dispatchRanking({ type: 'add_slot' })}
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
                dispatchRanking({
                  type: 'update_slot',
                  index: 'remaining',
                  patch: {
                    metric: e.target.value as RankingMetric,
                    tieBreakers: undefined,
                  },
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
                dispatchRanking({
                  type: 'update_slot',
                  index: 'remaining',
                  patch: { label: e.target.value || null },
                })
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
              onClick={() => dispatchRanking({ type: 'add_tier' })}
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
                        onChange={(e) =>
                          dispatchRanking({
                            type: 'update_tier_label',
                            tierIndex: idx,
                            label: e.target.value || null,
                          })
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly || idx === 0}
                        style={{ padding: '3px' }}
                        title="Move tier higher"
                        onClick={() =>
                          dispatchRanking({
                            type: 'move_tier',
                            fromIndex: idx,
                            toIndex: idx - 1,
                          })
                        }
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly || idx >= tiers.length - 1}
                        style={{ padding: '3px' }}
                        title="Move tier lower"
                        onClick={() =>
                          dispatchRanking({
                            type: 'move_tier',
                            fromIndex: idx,
                            toIndex: idx + 1,
                          })
                        }
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        disabled={isReadOnly}
                        style={{ padding: '3px', color: 'var(--danger)' }}
                        title="Delete tier"
                        onClick={() =>
                          dispatchRanking({ type: 'delete_tier', tierIndex: idx })
                        }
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
                              onClick={() =>
                                dispatchRanking({
                                  type: 'remove_tile_from_tier',
                                  tierIndex: idx,
                                  tileId: tid,
                                })
                              }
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
                          dispatchRanking({
                            type: 'add_tile_to_tier',
                            tierIndex: idx,
                            tileId: selectedToAdd,
                          });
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
