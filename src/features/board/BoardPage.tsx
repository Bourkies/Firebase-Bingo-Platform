import React, { useEffect, useState, useMemo } from 'react';
import {
  Users,
  Eye,
  Sparkles,
  Lock,
  Clock,
  AlertTriangle,
  Archive,
  Home,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { VirtualCanvas } from '../../components/board/VirtualCanvas';
import { SvgTile } from '../../components/board/SvgTile';
import { TeamIcon } from '../../components/ui/TeamSwatch';
import { resolveTeamColors } from '../../domain/teamColors';
import { resolveBoardBackgroundImageUrl } from '../../domain/eventLifecycle';
import { SubmissionModal } from './SubmissionModal';
import { computeTileStatus, getDirectPrerequisiteIds } from '../../utils/prerequisites';
import {
  BOARD_FILTER_STATUS_ORDER,
  CANONICAL_TILE_STATUSES,
  TILE_STATUS_META,
} from '../../domain/tileStyle';
import type { TileDefinition } from '../../types';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

export const BoardPage: React.FC = () => {
  const {
    config,
    privateBoardImageUrl,
    tiles,
    tileOrder,
    selectedTileId,
    setSelectedTileId,
  } = useEventStore();
  const { teams, teamProgress, selectedTeamId, setSelectedTeamId } = useTeamStore();
  const togglePrivilegedViewMode = useAuthStore((s) => s.togglePrivilegedViewMode);
  const setCurrentRoute = useUIStore((s) => s.setCurrentRoute);
  const policy = useEventAccessPolicy();

  const isArchived = policy.isArchived;
  const isAdminGodView = policy.godView.isActive;

  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [hoveredTile, setHoveredTile] = useState<TileDefinition | null>(null);
  const [submissionModalTile, setSubmissionModalTile] = useState<TileDefinition | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [bannerFailed, setBannerFailed] = useState(false);

  // Tick countdown clock once per second when startTime/endTime is active
  useEffect(() => {
    if (!config.startTime && !config.endTime) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [config.startTime, config.endTime]);

  const userTeamId = policy.userTeamId;
  const isTeamLockedToOwn = policy.board.isTeamLockedToOwn;

  // Enforce default/private team selection
  useEffect(() => {
    if (isTeamLockedToOwn) {
      if (userTeamId && selectedTeamId !== userTeamId) {
        setSelectedTeamId(userTeamId);
      }
      return;
    }
    if (userTeamId && !selectedTeamId && teams[userTeamId]) {
      setSelectedTeamId(userTeamId);
    }
  }, [isTeamLockedToOwn, userTeamId, selectedTeamId, teams, setSelectedTeamId]);

  const effectiveTeamId = policy.board.resolveEffectiveTeamId(selectedTeamId);
  const activeTeam = effectiveTeamId ? teams[effectiveTeamId] ?? null : null;
  const activeTeamColors = resolveTeamColors(activeTeam);
  const visibleTeams = useMemo(
    () => policy.board.filterVisibleTeams(teams),
    [policy, teams]
  );

  useEffect(() => {
    setBannerFailed(false);
  }, [activeTeam?.id, activeTeam?.bannerUrl]);

  const currentProgress = effectiveTeamId ? teamProgress[effectiveTeamId] : null;
  const teamTileStates = currentProgress?.tileStates || {};

  const isCensored = policy.board.isCensored;
  const unlockOnVerifiedOnly = Boolean(config.unlockOnVerifiedOnly);

  const computedTiles = useMemo(() => {
    return tileOrder
      .map((id) => tiles[id])
      .filter(Boolean)
      .map((tile) => {
        const status = computeTileStatus(tile, {
          teamTileStates,
          unlockOnVerifiedOnly,
        });
        return { tile, status };
      });
  }, [tileOrder, tiles, teamTileStates, unlockOnVerifiedOnly]);

  const filteredTiles = useMemo(() => {
    if (activeFilter === 'all') return computedTiles;
    return computedTiles.filter(({ status }) => status === activeFilter);
  }, [computedTiles, activeFilter]);

  const hoveredPrereqIds = useMemo(() => {
    if (!hoveredTile) return new Set<string>();
    return new Set(getDirectPrerequisiteIds(hoveredTile));
  }, [hoveredTile]);

  // Direct-access gate for Draft or Hidden Archived events (non-staff)
  if (policy.eventAccess.isBlocked) {
    const isDraft = policy.eventAccess.blockedReason === 'draft';
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '720px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <Lock size={40} color="var(--text-muted)" />
          <h2 style={{ fontSize: '1.5rem', margin: 0 }}>
            {isDraft ? 'Event Not Published Yet' : 'Archived Event Hidden'}
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '460px', margin: 0, lineHeight: 1.6 }}>
            {isDraft
              ? 'This bingo event is still a draft and only accessible to assigned event staff.'
              : 'This archived bingo event has been hidden from public viewing by its organizers.'}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCurrentRoute('home')}
          >
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  // Setup mode gate for anyone not in effective God View
  if (policy.board.isBlockedBySetupMode) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Sparkles size={32} color="#f59e0b" />
          </div>
          <h2 style={{ fontSize: '1.6rem', margin: 0 }}>Event Under Preparation</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', margin: 0, lineHeight: 1.6 }}>
            The bingo board is currently in Setup Mode and being prepared by event organizers. Check back soon when the event goes live!
          </p>
          {policy.board.canBypassGatesWithGodView && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={togglePrivilegedViewMode}
            >
              <Eye size={16} />
              <span>Switch to God View</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Empty board cold start
  if (tileOrder.length === 0) {
    return (
      <div style={{ padding: '2rem 1.5rem', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <div
          className="card"
          style={{
            textAlign: 'center',
            padding: '3.5rem 2rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1rem',
            border: '1px solid var(--accent-glow)',
          }}
        >
          <h2 style={{ fontSize: '1.6rem', margin: 0 }}>No Board Layout Found</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '500px', margin: 0, lineHeight: 1.6 }}>
            {policy.designer.canAccess
              ? 'This event does not have any board tiles yet. Open the Designer to import a legacy board CSV/JSON or place new tiles.'
              : 'No tiles have been published for this event yet.'}
          </p>
          {policy.designer.canAccess && (
            <button className="btn btn-primary" onClick={() => setCurrentRoute('setup')}>
              Open Board Designer
            </button>
          )}
        </div>
      </div>
    );
  }

  const handleTileClick = (tile: TileDefinition) => {
    setSelectedTileId(tile.id);

    const status = computeTileStatus(tile, {
      teamTileStates,
      unlockOnVerifiedOnly,
    });

    if (policy.board.canOpenTileModal(status)) {
      setSubmissionModalTile(tile);
    }
  };

  // Countdown calculation
  let countdownBanner: { label: string; value: string; tone: string } | null = null;
  if (config.startTime && nowMs < config.startTime) {
    countdownBanner = {
      label: 'Event Starts In',
      value: formatCountdown(config.startTime - nowMs),
      tone: '#f59e0b',
    };
  } else if (config.endTime && nowMs < config.endTime) {
    countdownBanner = {
      label: 'Event Ends In',
      value: formatCountdown(config.endTime - nowMs),
      tone: '#10b981',
    };
  } else if (config.endTime && nowMs >= config.endTime) {
    countdownBanner = {
      label: 'Event Window',
      value: 'Ended',
      tone: '#94a3b8',
    };
  }

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1600px', margin: '0 auto', width: '100%' }}>
      {/* Admin Setup Mode Warning */}
      {policy.board.showSetupModeWarning && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid #f59e0b',
            color: '#fbbf24',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 700,
            fontSize: '0.95rem',
          }}
        >
          <AlertTriangle size={18} />
          <span>SETUP MODE IS ON — Board is hidden from non-God-View users.</span>
        </div>
      )}

      {/* Archived Event Banner */}
      {isArchived && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(100, 116, 139, 0.16)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.88rem',
          }}
        >
          <Archive size={16} />
          <span>
            <strong>Archived Event:</strong> This board is preserved in read-only mode for historical viewing.
          </span>
        </div>
      )}

      {/* Censored Banner */}
      {isCensored && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            color: '#7dd3fc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '0.88rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Lock size={16} />
            <span>Tile details are censored until the event begins. Submissions are paused.</span>
          </span>
          {policy.board.canBypassGatesWithGodView && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
              onClick={togglePrivilegedViewMode}
            >
              <Eye size={14} />
              <span>Switch to God View</span>
            </button>
          )}
        </div>
      )}

      {/* Team Banner (Optional) */}
      {activeTeam?.bannerUrl && !bannerFailed && (
        <div
          style={{
            marginBottom: '1rem',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            border: `2px solid ${activeTeamColors.primary}`,
            boxShadow: activeTeamColors.isSolid
              ? 'none'
              : `0 0 0 2px ${activeTeamColors.secondary}`,
            position: 'relative',
            maxHeight: '180px',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <img
            src={activeTeam.bannerUrl}
            alt={`${activeTeam.name} banner`}
            onError={() => setBannerFailed(true)}
            style={{ width: '100%', height: '160px', objectFit: 'cover', display: 'block' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(to top, rgba(15, 23, 42, 0.85) 0%, rgba(15, 23, 42, 0.1) 60%)',
              display: 'flex',
              alignItems: 'flex-end',
              padding: '0.85rem 1rem',
              gap: '0.65rem',
            }}
          >
            <TeamIcon team={activeTeam} size={32} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#f8fafc', lineHeight: 1.2 }}>
                {activeTeam.name}
              </div>
              {activeTeam.captainName && (
                <div style={{ fontSize: '0.76rem', color: 'rgba(248, 250, 252, 0.8)' }}>
                  Captain: {activeTeam.captainName}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Board Controls & Team Selector Bar */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.2rem' }}>
            <h2 style={{ fontSize: '1.25rem', margin: 0 }}>{config.boardTitle || config.pageTitle}</h2>
            {isAdminGodView && (
              <span className="badge badge-verified" style={{ display: 'inline-flex', gap: '4px' }}>
                <Eye size={12} /> God View
              </span>
            )}
            {countdownBanner && (
              <span
                className="badge"
                style={{
                  borderColor: countdownBanner.tone,
                  color: countdownBanner.tone,
                  backgroundColor: 'rgba(15, 23, 42, 0.4)',
                }}
              >
                <Clock size={12} />
                {countdownBanner.label}: {countdownBanner.value}
              </span>
            )}
          </div>
          {config.welcomeMessage && (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', margin: 0 }}>
              {config.welcomeMessage}
            </p>
          )}
        </div>

        {/* Team Selector & Filters */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label
              htmlFor="team-selector"
              style={{
                fontSize: '0.85rem',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <Users size={14} />
              <span>Team:</span>
            </label>
            <TeamIcon team={activeTeam} size={22} />
            <select
              id="team-selector"
              className="input"
              style={{ minWidth: '200px', padding: '6px 12px', width: 'auto' }}
              value={effectiveTeamId || ''}
              disabled={isTeamLockedToOwn}
              onChange={(e) => setSelectedTeamId(e.target.value)}
            >
              {isTeamLockedToOwn && !userTeamId && (
                <option value="">No Team Assigned (Private Board)</option>
              )}
              {Object.values(visibleTeams).map((team) => {
                const isMine = team.id === userTeamId;
                return (
                  <option key={team.id} value={team.id}>
                    {team.name}
                    {isMine ? ' (Your Team)' : ''} ({teamProgress[team.id]?.totalScore || 0} pts)
                  </option>
                );
              })}
            </select>
          </div>

          {/* Filter Pills */}
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: 'All' },
              ...BOARD_FILTER_STATUS_ORDER.map((st) => ({
                id: st,
                label: TILE_STATUS_META[st].filterLabel,
              })),
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`btn ${activeFilter === f.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                onClick={() => setActiveFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Virtual Canvas with Scalable SVG Polygon Tiles */}
      <VirtualCanvas
        virtualWidth={config.virtualWidth || 3000}
        virtualHeight={config.virtualHeight || 2000}
        backgroundImageUrl={resolveBoardBackgroundImageUrl({
          config,
          privateBoardImageUrl,
          isCensored,
          canUsePrivateBoardImage: policy.isEventMod,
        })}
      >
        {filteredTiles.map(({ tile, status }) => (
          <SvgTile
            key={tile.id}
            tile={tile}
            status={status}
            eventConfig={config}
            isSelected={selectedTileId === tile.id}
            isPrereqHighlighted={hoveredPrereqIds.has(tile.id)}
            isCensored={isCensored}
            allowLockedClick={policy.board.canClickLockedTiles}
            onClick={handleTileClick}
            onMouseEnter={(_, t) => setHoveredTile(t)}
            onMouseLeave={() => setHoveredTile(null)}
          />
        ))}
      </VirtualCanvas>

      {/* Bottom Status Legend & Hovered Tile Details */}
      <div
        className="card"
        style={{
          marginTop: '1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          padding: '12px 20px',
        }}
      >
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Legend:
          </span>
          {CANONICAL_TILE_STATUSES.map((st) => (
            <span key={st} className={`badge ${TILE_STATUS_META[st].badgeClass}`}>
              {TILE_STATUS_META[st].shortLabel}
            </span>
          ))}
        </div>

        {hoveredTile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', flexWrap: 'wrap' }}>
            <Sparkles size={14} color="var(--accent-primary)" />
            <strong>{isCensored ? 'Censored Tile' : `${hoveredTile.id}: ${hoveredTile.name}`}</strong>
            {!isCensored && (
              <>
                <span style={{ color: 'var(--text-secondary)' }}>({hoveredTile.points} pts)</span>
                {hoveredTile.description && (
                  <span style={{ color: 'var(--text-muted)' }}>— {hoveredTile.description}</span>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Submission Dialog */}
      {submissionModalTile && effectiveTeamId && (
        <SubmissionModal
          tile={submissionModalTile}
          teamId={effectiveTeamId}
          status={computeTileStatus(submissionModalTile, {
            teamTileStates,
            unlockOnVerifiedOnly,
          })}
          isOpen={Boolean(submissionModalTile)}
          onClose={() => setSubmissionModalTile(null)}
        />
      )}
    </div>
  );
};
