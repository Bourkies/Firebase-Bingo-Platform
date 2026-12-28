import React, { useMemo, useState } from 'react';
import { Eye, Monitor, Shield, Smartphone } from 'lucide-react';
import { resolveEventAccessPolicy, resolveScoreboardVisibility } from '../../domain/accessPolicy';
import { resolveVisibilityConfig } from '../../domain/conditions';
import {
  projectScoreboardView,
  resolveViewerUnlockedBoardIds,
} from '../../domain/visibilityProjection';
import { ScoreboardView } from '../../components/scoreboard/ScoreboardView';
import { TeamPicker } from '../../components/ui/TeamPicker';
import { buildSamplePreviewDataset } from './visibilityPreviewSampleData';
import type {
  BoardIndexEntry,
  EventConfig,
  EventMember,
  EventMeta,
  EventStatus,
  ScoreAdjustment,
  TeamDefinition,
  TeamProgress,
  TileDefinition,
  UserProfile,
} from '../../types';

export interface VisibilityPreviewPaneProps {
  eventId: string;
  eventMeta?: EventMeta;
  eventStatus: EventStatus;
  config: EventConfig;
  boards: BoardIndexEntry[];
  tiles: Record<string, TileDefinition>;
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  adjustments: ScoreAdjustment[];
}

type MatrixTone = 'ok' | 'warn' | 'muted' | 'locked';

interface MatrixCell {
  label: string;
  tone: MatrixTone;
}

interface MatrixRow {
  surface: string;
  spectator: MatrixCell;
  ownTeam: MatrixCell;
  rivalTeam: MatrixCell;
}

const MATRIX_PILL_STYLES: Record<MatrixTone, React.CSSProperties> = {
  ok: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    color: '#34d399',
    border: '1px solid rgba(16, 185, 129, 0.35)',
  },
  warn: {
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    color: '#fbbf24',
    border: '1px solid rgba(245, 158, 11, 0.35)',
  },
  locked: {
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    color: '#7dd3fc',
    border: '1px solid rgba(56, 189, 248, 0.32)',
  },
  muted: {
    backgroundColor: 'var(--bg-surface-elevated)',
    color: 'var(--text-muted)',
    border: '1px solid var(--border-subtle)',
  },
};

const Pill: React.FC<{ cell: MatrixCell }> = ({ cell }) => (
  <span
    style={{
      display: 'inline-block',
      padding: '2px 7px',
      borderRadius: '999px',
      fontSize: '0.68rem',
      fontWeight: 700,
      whiteSpace: 'nowrap',
      ...MATRIX_PILL_STYLES[cell.tone],
    }}
  >
    {cell.label}
  </span>
);

export const VisibilityPreviewPane: React.FC<VisibilityPreviewPaneProps> = ({
  eventId,
  eventMeta,
  eventStatus,
  config,
  boards,
  tiles,
  teams,
  teamProgress,
  adjustments,
}) => {
  const isMultiBoard = boards.length > 1;
  const [dataSource, setDataSource] = useState<'live' | 'sample'>('sample');
  const [previewWidth, setPreviewWidth] = useState<'desktop' | 'mobile'>('desktop');
  const [viewerMode, setViewerMode] = useState<'spectator' | 'team' | 'god'>('team');
  const [liveViewerTeamId, setLiveViewerTeamId] = useState<string>('');
  const [sampleViewerTeamId, setSampleViewerTeamId] = useState<string>('sample_6');
  const [selectedFilterTeam, setSelectedFilterTeam] = useState<string>('all');

  const sampleDataset = useMemo(() => buildSamplePreviewDataset(isMultiBoard), [isMultiBoard]);

  const activeDataset = useMemo(() => {
    if (dataSource === 'sample') {
      return {
        boards: sampleDataset.boards,
        tiles: sampleDataset.tiles,
        teams: sampleDataset.teams,
        teamProgress: sampleDataset.teamProgress,
        adjustments: [] as ScoreAdjustment[],
      };
    }
    return {
      boards,
      tiles,
      teams,
      teamProgress,
      adjustments,
    };
  }, [dataSource, sampleDataset, boards, tiles, teams, teamProgress, adjustments]);

  const activeTeamsList = useMemo(
    () => Object.values(activeDataset.teams),
    [activeDataset.teams]
  );

  const effectiveViewerTeamId = useMemo(() => {
    if (viewerMode !== 'team') return null;
    const chosen = dataSource === 'sample' ? sampleViewerTeamId : liveViewerTeamId;
    if (chosen && activeDataset.teams[chosen]) return chosen;
    if (dataSource === 'sample') return sampleDataset.defaultViewerTeamId;
    return activeTeamsList[0]?.id ?? null;
  }, [
    viewerMode,
    dataSource,
    sampleViewerTeamId,
    liveViewerTeamId,
    activeDataset.teams,
    sampleDataset.defaultViewerTeamId,
    activeTeamsList,
  ]);

  const previewConfig = useMemo<EventConfig>(
    () => ({
      ...config,
      boards: activeDataset.boards,
      setupModeEnabled: false,
      censorTilesBeforeEvent: false,
    }),
    [config, activeDataset.boards]
  );

  const syntheticPolicy = useMemo(() => {
    const baseUser: UserProfile = {
      uid: 'preview_user',
      discordId: '000000000000000001',
      username: 'preview',
      isLegacyAccount: false,
      isSiteAdmin: false,
      hasLoggedIn: true,
      displayName: 'Preview Viewer',
      avatarUrl: null,
      discordUsername: 'preview',
      discordDisplayName: 'Preview Viewer',
      discordGuildProfiles: {},
      privilegedViewMode: viewerMode === 'god' ? 'god_view' : 'competitor',
      createdForEventId: null,
      createdAt: 0,
      updatedAt: 0,
    };

    const member: EventMember | null =
      viewerMode === 'spectator'
        ? null
        : {
            uid: baseUser.uid,
            discordId: baseUser.discordId,
            eventId,
            role: viewerMode === 'god' ? 'event_admin' : 'player',
            teamId: viewerMode === 'team' ? effectiveViewerTeamId : null,
            isCaptain: false,
            adminName: null,
            forceAdminName: false,
            displayName: baseUser.displayName,
            avatarUrl: null,
            updatedAt: 0,
          };

    return resolveEventAccessPolicy({
      userProfile: viewerMode === 'spectator' ? null : baseUser,
      eventMember: member,
      userMemberships: member ? { [eventId]: member } : {},
      privilegedViewMode: viewerMode === 'god' ? 'god_view' : 'competitor',
      viewAs: null,
      config: previewConfig,
      eventMeta: eventMeta ?? { status: 'active', isHiddenFromHome: false },
      eventStatus: eventStatus === 'draft' ? 'active' : eventStatus,
      isOnline: true,
      isDbConnected: true,
    });
  }, [viewerMode, effectiveViewerTeamId, eventId, previewConfig, eventMeta, eventStatus]);

  const viewerUnlockedBoardIds = useMemo(
    () =>
      resolveViewerUnlockedBoardIds({
        boards: activeDataset.boards,
        unmaskAll: syntheticPolicy.board.canBypassBoardLocks || syntheticPolicy.isArchived,
        ownProgressUnlockedBoardIds: effectiveViewerTeamId
          ? activeDataset.teamProgress[effectiveViewerTeamId]?.unlockedBoardIds ?? null
          : null,
      }),
    [
      activeDataset.boards,
      activeDataset.teamProgress,
      syntheticPolicy.board.canBypassBoardLocks,
      syntheticPolicy.isArchived,
      effectiveViewerTeamId,
    ]
  );

  // Build preview projection (uses preview mode fallback on private boards so Admin sees live redacted feed!)
  const previewPolicy = useMemo(
    () => ({
      ...syntheticPolicy,
      preview: {
        ...syntheticPolicy.preview,
        isActive: true,
      },
    }),
    [syntheticPolicy]
  );

  const projection = useMemo(
    () =>
      projectScoreboardView({
        eventId: `${eventId}_${dataSource}_preview`,
        policy: previewPolicy,
        config: previewConfig,
        boards: activeDataset.boards,
        teams: activeDataset.teams,
        teamProgress: activeDataset.teamProgress,
        tiles: activeDataset.tiles,
        adjustments: activeDataset.adjustments,
        standingsSummary: null,
        viewerUnlockedBoardIds,
        selectedFilterTeam:
          selectedFilterTeam === 'all' || activeDataset.teams[selectedFilterTeam]
            ? selectedFilterTeam
            : 'all',
        activityLimit: 40,
      }),
    [
      eventId,
      dataSource,
      previewPolicy,
      previewConfig,
      activeDataset,
      viewerUnlockedBoardIds,
      selectedFilterTeam,
    ]
  );

  // Generic, team-agnostic Visibility Matrix rows
  const matrixRows = useMemo<MatrixRow[]>(() => {
    const boardVis = config.boardVisibility;
    const sbVis = resolveScoreboardVisibility(config);
    const vis = resolveVisibilityConfig(config.visibilityConfig);
    const sbPublic = sbVis === 'public';
    const sbMembers = sbVis === 'members_only';
    const sbOwnOnly = sbVis === 'own_team_only';
    const sbDisabled = sbVis === 'disabled';

    const boardCell = (role: 'spectator' | 'own' | 'rival'): MatrixCell => {
      if (boardVis === 'public') return { label: 'Visible', tone: 'ok' };
      if (boardVis === 'members_only') {
        return role === 'spectator'
          ? { label: 'Sign-In', tone: 'muted' }
          : { label: 'Visible', tone: 'ok' };
      }
      return role === 'own'
        ? { label: 'Own Only', tone: 'ok' }
        : { label: 'Hidden', tone: 'muted' };
    };

    const sbScopeCell = (role: 'spectator' | 'own' | 'rival'): MatrixCell => {
      if (sbDisabled) return { label: 'Hidden', tone: 'muted' };
      if (sbMembers && role === 'spectator') return { label: 'Sign-In', tone: 'muted' };
      if (sbOwnOnly) {
        return role === 'own'
          ? { label: 'Own Only', tone: 'ok' }
          : { label: 'Hidden', tone: 'muted' };
      }
      if (vis.standingsScope === 'top_3') {
        return role === 'own'
          ? { label: 'Top 3 + Own', tone: 'warn' }
          : { label: 'Top 3 Only', tone: 'warn' };
      }
      return { label: 'All Teams', tone: 'ok' };
    };

    const rivalScoreCell = (role: 'spectator' | 'own' | 'rival'): MatrixCell => {
      if (sbDisabled || (sbMembers && role === 'spectator')) return { label: 'Hidden', tone: 'muted' };
      if (sbOwnOnly) {
        return role === 'own' ? { label: 'Visible', tone: 'ok' } : { label: 'Hidden', tone: 'muted' };
      }
      if (role === 'own') return { label: 'Visible', tone: 'ok' };
      if (vis.showRivalScores && vis.showRivalStage) return { label: 'Visible', tone: 'ok' };
      if (vis.showRivalScores && !vis.showRivalStage) return { label: 'Scores Only', tone: 'warn' };
      if (!vis.showRivalScores && vis.showRivalStage) return { label: 'Stage Only', tone: 'warn' };
      return { label: 'Hidden', tone: 'muted' };
    };

    const chartCell = (role: 'spectator' | 'own' | 'rival'): MatrixCell => {
      if (sbDisabled || (sbMembers && role === 'spectator') || !vis.showProgressChart) {
        return { label: 'Hidden', tone: 'muted' };
      }
      if (sbOwnOnly || !vis.showRivalScores) {
        return role === 'own'
          ? { label: 'Own Only', tone: 'warn' }
          : { label: 'Hidden', tone: 'muted' };
      }
      return vis.standingsScope === 'top_3'
        ? { label: role === 'own' ? 'Top 3 + Own' : 'Top 3 Only', tone: 'warn' }
        : { label: 'Visible', tone: 'ok' };
    };

    const feedCell = (role: 'spectator' | 'own' | 'rival'): MatrixCell => {
      if (sbDisabled || (sbMembers && role === 'spectator') || !vis.showActivityFeed) {
        return { label: 'Hidden', tone: 'muted' };
      }
      if (sbOwnOnly) {
        return role === 'own' ? { label: 'Own Only', tone: 'warn' } : { label: 'Hidden', tone: 'muted' };
      }
      if (isMultiBoard && boardVis === 'private' && vis.maskLockedBoardActivity && role !== 'own') {
        return { label: 'Masked', tone: 'locked' };
      }
      return vis.standingsScope === 'top_3'
        ? { label: role === 'own' ? 'Top 3 + Own' : 'Top 3 Only', tone: 'warn' }
        : { label: 'Visible', tone: 'ok' };
    };

    const contribCell = (role: 'spectator' | 'own' | 'rival'): MatrixCell => {
      if (sbDisabled || (sbMembers && role === 'spectator') || !vis.showActivityFeed) {
        return { label: 'Hidden', tone: 'muted' };
      }
      if (role === 'own') return { label: 'Visible', tone: 'ok' };
      return vis.showActivityContributors
        ? { label: 'Visible', tone: 'ok' }
        : { label: 'Hidden', tone: 'muted' };
    };

    const rows: MatrixRow[] = [
      {
        surface: 'Board & Tiles',
        spectator: boardCell('spectator'),
        ownTeam: boardCell('own'),
        rivalTeam: boardCell('rival'),
      },
    ];

    if (isMultiBoard) {
      rows.push({
        surface: 'Locked Later Boards',
        spectator:
          boardVis === 'private' && vis.maskLockedBoardActivity
            ? { label: 'Masked', tone: 'locked' }
            : boardVis === 'public'
              ? { label: 'Visible', tone: 'ok' }
              : { label: 'Locked', tone: 'locked' },
        ownTeam: { label: 'Until Unlocked', tone: 'locked' },
        rivalTeam:
          boardVis === 'private'
            ? vis.maskLockedBoardActivity
              ? { label: 'Masked', tone: 'locked' }
              : { label: 'Hidden', tone: 'muted' }
            : { label: 'Until Unlocked', tone: 'locked' },
      });
    }

    rows.push(
      {
        surface: `Standings${sbPublic ? '' : sbMembers ? ' (Members)' : ''}`,
        spectator: sbScopeCell('spectator'),
        ownTeam: sbScopeCell('own'),
        rivalTeam: sbScopeCell('rival'),
      },
      {
        surface: 'Rival Scores & Stage',
        spectator: rivalScoreCell('spectator'),
        ownTeam: rivalScoreCell('own'),
        rivalTeam: rivalScoreCell('rival'),
      },
      {
        surface: 'Timeline Chart',
        spectator: chartCell('spectator'),
        ownTeam: chartCell('own'),
        rivalTeam: chartCell('rival'),
      },
      {
        surface: 'Activity Feed',
        spectator: feedCell('spectator'),
        ownTeam: feedCell('own'),
        rivalTeam: feedCell('rival'),
      },
      {
        surface: 'Contributor Names',
        spectator: contribCell('spectator'),
        ownTeam: contribCell('own'),
        rivalTeam: contribCell('rival'),
      }
    );

    return rows;
  }, [config, isMultiBoard]);

  const sbBlockedReason = previewPolicy.scoreboard.blockedReason;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0 }}>
      {/* Card 1: Generic Live "Who Sees What" Visibility Matrix */}
      <div className="card">
        <h2
          style={{
            fontSize: '1.05rem',
            margin: '0 0 0.65rem 0',
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
          }}
        >
          <Shield size={16} color="var(--accent-primary)" />
          <span>Who Sees What</span>
        </h2>
        <div className="table-scroll-region" role="region" aria-label="Visibility Matrix">
          <table className="designer-matrix-table">
            <thead>
              <tr>
                <th scope="col">Surface / Data</th>
                <th scope="col">Spectator</th>
                <th scope="col">Own Team</th>
                <th scope="col">Rival Team</th>
              </tr>
            </thead>
            <tbody>
              {matrixRows.map((row) => (
                <tr key={row.surface}>
                  <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{row.surface}</td>
                  <td>
                    <Pill cell={row.spectator} />
                  </td>
                  <td>
                    <Pill cell={row.ownTeam} />
                  </td>
                  <td>
                    <Pill cell={row.rivalTeam} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Card 2: Embedded Live Scoreboard Preview */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.6rem',
          }}
        >
          <h2
            style={{
              fontSize: '1.05rem',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
            }}
          >
            <Eye size={16} color="var(--accent-primary)" />
            <span>Live Scoreboard Preview</span>
          </h2>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {/* Data source toggle */}
            <div
              style={{
                display: 'inline-flex',
                gap: '2px',
                padding: '2px',
                borderRadius: '7px',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                className={`btn ${dataSource === 'live' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                onClick={() => {
                  setDataSource('live');
                  setSelectedFilterTeam('all');
                }}
              >
                Live Event Data
              </button>
              <button
                type="button"
                className={`btn ${dataSource === 'sample' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '3px 8px', fontSize: '0.73rem' }}
                onClick={() => {
                  setDataSource('sample');
                  setSelectedFilterTeam('all');
                }}
              >
                Sample Data (15)
              </button>
            </div>

            {/* Desktop / Mobile width toggle */}
            <div
              style={{
                display: 'inline-flex',
                gap: '2px',
                padding: '2px',
                borderRadius: '7px',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <button
                type="button"
                className={`btn ${previewWidth === 'desktop' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '3px 7px', fontSize: '0.73rem' }}
                onClick={() => setPreviewWidth('desktop')}
                title="Desktop preview"
              >
                <Monitor size={13} />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                className={`btn ${previewWidth === 'mobile' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '3px 7px', fontSize: '0.73rem' }}
                onClick={() => setPreviewWidth('mobile')}
                title="Mobile 390px preview"
              >
                <Smartphone size={13} />
                <span>Mobile</span>
              </button>
            </div>
          </div>
        </div>

        {/* Viewing As perspective bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            flexWrap: 'wrap',
            padding: '0.5rem 0.65rem',
            borderRadius: '7px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Viewing As:
          </span>
          <select
            className="input"
            style={{ width: 'auto', padding: '4px 8px', fontSize: '0.78rem' }}
            value={viewerMode}
            onChange={(e) => setViewerMode(e.target.value as 'spectator' | 'team' | 'god')}
          >
            <option value="spectator">Spectator (Signed Out)</option>
            <option value="team">Team Member</option>
            <option value="god">Event Admin (God View)</option>
          </select>

          {viewerMode === 'team' && activeTeamsList.length > 0 && (
            <TeamPicker
              ariaLabel="Preview viewing as team"
              teams={activeTeamsList}
              value={effectiveViewerTeamId || ''}
              onChange={(tid) => {
                if (dataSource === 'sample') setSampleViewerTeamId(tid);
                else setLiveViewerTeamId(tid);
              }}
              ownTeamId={effectiveViewerTeamId}
              maxTriggerWidth="220px"
            />
          )}
        </div>

        {/* Embedded Scoreboard Frame (no CSS width transition so ResizeObserver measures crisply) */}
        <div className={`designer-preview-frame${previewWidth === 'mobile' ? ' is-mobile' : ''}`}>
          {sbBlockedReason !== null ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)' }}>
              <strong>Scoreboard Hidden for This Viewer</strong>
              <div style={{ fontSize: '0.8rem', marginTop: '4px', color: 'var(--text-muted)' }}>
                {sbBlockedReason === 'disabled'
                  ? 'Scoreboard is disabled (visible to Event Admins in God View only).'
                  : sbBlockedReason === 'auth_required'
                    ? 'Sign-in required: spectators cannot view a Members Only scoreboard.'
                    : 'Blocked by current visibility settings.'}
              </div>
            </div>
          ) : (
            <ScoreboardView
              eventId={`${eventId}_${dataSource}_preview`}
              policy={previewPolicy}
              projection={projection}
              teams={activeDataset.teams}
              selectedFilterTeam={selectedFilterTeam}
              onFilterTeamChange={setSelectedFilterTeam}
              showSetupBanner={false}
              isPreviewEmbed
            />
          )}
        </div>
      </div>
    </div>
  );
};
