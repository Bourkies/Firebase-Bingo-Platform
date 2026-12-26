import React, { useEffect, useState } from 'react';
import { Award, Crown, Flame, Shield, Star, Users } from 'lucide-react';
import { ModalDialog } from '../ui/ModalDialog';
import { TeamIcon } from '../ui/TeamSwatch';
import { resolveTeamImageStyle } from '../../domain/teamColors';
import type { TeamScorecard } from '../../domain/scoring';

export interface TeamScorecardModalProps {
  isOpen: boolean;
  onClose: () => void;
  scorecard: TeamScorecard | null;
  rank?: number | null;
  teamScore?: number | null;
  teamTilesCompleted?: number | null;
  hidePoints: boolean;
  isSpoilerRestricted: boolean;
}

export const TeamScorecardModal: React.FC<TeamScorecardModalProps> = ({
  isOpen,
  onClose,
  scorecard,
  rank,
  teamScore,
  teamTilesCompleted,
  hidePoints,
  isSpoilerRestricted,
}) => {
  const [bannerFailed, setBannerFailed] = useState(false);

  useEffect(() => {
    setBannerFailed(false);
  }, [scorecard?.teamId, scorecard?.teamBannerUrl]);

  if (!scorecard) return null;

  const isSolid =
    scorecard.teamColor.toLowerCase() === scorecard.teamSecondaryColor.toLowerCase();

  const captainNames =
    scorecard.captains.length > 0
      ? scorecard.captains.map((c) => c.displayName).join(', ')
      : 'Unassigned';

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="720px"
      accentColors={{
        primary: scorecard.teamColor,
        secondary: scorecard.teamSecondaryColor,
        isSolid,
      }}
      title={
        <>
          <TeamIcon
            team={{
              name: scorecard.teamName,
              primaryColor: scorecard.teamColor,
              secondaryColor: scorecard.teamSecondaryColor,
              iconUrl: scorecard.teamIconUrl,
              iconCrop: scorecard.teamIconCrop,
            }}
            size={28}
          />
          <span style={{ color: 'var(--text-primary)' }}>{scorecard.teamName}</span>
          {rank !== null && rank !== undefined && (
            <span className="badge badge-unlocked">#{rank}</span>
          )}
        </>
      }
      subtitle={
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '0.2rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Users size={13} />
            {scorecard.members.filter((m) => m.isOnRoster).length} roster member(s)
          </span>
          {!isSpoilerRestricted && teamTilesCompleted !== null && teamTilesCompleted !== undefined && (
            <span>Tiles: <strong>{teamTilesCompleted}</strong></span>
          )}
          {!isSpoilerRestricted && !hidePoints && teamScore !== null && teamScore !== undefined && (
            <span>Score: <strong>{teamScore} pts</strong></span>
          )}
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {scorecard.teamBannerUrl && !bannerFailed && (
          <div
            style={{
              borderRadius: 'var(--radius-md)',
              overflow: 'hidden',
              border: `2px solid ${scorecard.teamColor}`,
              boxShadow: isSolid ? undefined : `0 0 0 1px ${scorecard.teamSecondaryColor}`,
              height: '108px',
              position: 'relative',
              backgroundColor: 'var(--bg-surface-elevated)',
            }}
          >
            <img
              src={scorecard.teamBannerUrl}
              alt={`${scorecard.teamName} banner`}
              onError={() => setBannerFailed(true)}
              style={{
                width: '100%',
                height: '100%',
                display: 'block',
                ...resolveTeamImageStyle(scorecard.teamBannerCrop),
              }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background:
                  'linear-gradient(to top, rgba(15, 23, 42, 0.72) 0%, rgba(15, 23, 42, 0.05) 65%)',
                pointerEvents: 'none',
              }}
            />
          </div>
        )}

        {/* Highlights Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
            gap: '8px',
          }}
        >
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              borderLeft: `3px solid ${scorecard.teamColor}`,
              fontSize: '0.8rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '0.72rem', marginBottom: '2px' }}>
              <Shield size={12} />
              <span>Captain(s)</span>
            </div>
            <strong>{captainNames}</strong>
          </div>

          {scorecard.votedMvps.length > 0 && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                fontSize: '0.8rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#fbbf24', fontSize: '0.72rem', marginBottom: '2px' }}>
                <Star size={12} />
                <span>Team Voted MVP</span>
              </div>
              <strong>{scorecard.votedMvps.map((m) => m.displayName).join(', ')}</strong>
            </div>
          )}

          {!isSpoilerRestricted && !hidePoints && scorecard.pointsMvpLeaders.length > 0 && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.8rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '0.72rem', marginBottom: '2px' }}>
                <Flame size={12} color="#f59e0b" />
                <span>Most Points ({scorecard.pointsMvpLeaders[0].value.toFixed(1)})</span>
              </div>
              <strong>{scorecard.pointsMvpLeaders.map((l) => l.name).join(', ')}</strong>
            </div>
          )}

          {!isSpoilerRestricted && scorecard.tilesMvpLeaders.length > 0 && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.8rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-muted)', fontSize: '0.72rem', marginBottom: '2px' }}>
                <Award size={12} color="var(--accent-primary)" />
                <span>Most Tiles ({scorecard.tilesMvpLeaders[0].value})</span>
              </div>
              <strong>{scorecard.tilesMvpLeaders.map((l) => l.name).join(', ')}</strong>
            </div>
          )}
        </div>

        {isSpoilerRestricted && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'rgba(100, 116, 139, 0.14)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
              fontSize: '0.8rem',
            }}
          >
            Individual tile and point contributions are hidden while this private board is in Standings Only mode.
          </div>
        )}

        {/* Scrollable Full Roster Table */}
        <div
          className="table-scroll-region"
          style={{
            maxHeight: '55vh',
            overflowY: 'auto',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <table className="sortable-table" style={{ minInlineSize: isSpoilerRestricted ? '260px' : '420px' }}>
            <thead>
              <tr>
                <th scope="col">Member</th>
                {!isSpoilerRestricted && (
                  <th scope="col" style={{ textAlign: 'right' }}>Tiles</th>
                )}
                {!isSpoilerRestricted && !hidePoints && (
                  <th scope="col" style={{ textAlign: 'right' }}>Split Points</th>
                )}
              </tr>
            </thead>
            <tbody>
              {scorecard.members.length === 0 ? (
                <tr>
                  <td
                    colSpan={isSpoilerRestricted ? 1 : hidePoints ? 2 : 3}
                    style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}
                  >
                    No members or contributions recorded yet.
                  </td>
                </tr>
              ) : (
                scorecard.members.map((m) => (
                  <tr key={m.uid}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {m.avatarUrl && (
                          <img
                            src={m.avatarUrl}
                            alt=""
                            style={{ width: '24px', height: '24px', borderRadius: '50%', flexShrink: 0 }}
                          />
                        )}
                        <strong style={{ fontSize: '0.88rem' }}>{m.displayName}</strong>
                        {m.isCaptain && (
                          <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            <Crown size={10} /> Captain
                          </span>
                        )}
                        {m.isVotedMvp && (
                          <span
                            className="badge"
                            style={{
                              fontSize: '0.62rem',
                              padding: '1px 6px',
                              backgroundColor: 'rgba(245, 158, 11, 0.2)',
                              borderColor: 'rgba(245, 158, 11, 0.45)',
                              color: '#fbbf24',
                            }}
                          >
                            <Star size={10} /> Team Voted MVP
                          </span>
                        )}
                        {!isSpoilerRestricted && !hidePoints && m.isPointsMvp && (
                          <span
                            className="badge"
                            style={{
                              fontSize: '0.62rem',
                              padding: '1px 6px',
                              backgroundColor: 'rgba(99, 102, 241, 0.18)',
                              borderColor: 'rgba(99, 102, 241, 0.4)',
                              color: 'var(--accent-primary)',
                            }}
                          >
                            Most Points
                          </span>
                        )}
                        {!isSpoilerRestricted && m.isTilesMvp && (
                          <span
                            className="badge"
                            style={{
                              fontSize: '0.62rem',
                              padding: '1px 6px',
                              backgroundColor: 'rgba(16, 185, 129, 0.16)',
                              borderColor: 'rgba(16, 185, 129, 0.4)',
                              color: '#34d399',
                            }}
                          >
                            Most Tiles
                          </span>
                        )}
                        {!m.isOnRoster && (
                          <span className="badge badge-locked" style={{ fontSize: '0.6rem', padding: '1px 5px' }}>
                            Former Member
                          </span>
                        )}
                      </div>
                    </td>
                    {!isSpoilerRestricted && (
                      <td style={{ textAlign: 'right', color: 'var(--text-secondary)', fontWeight: 600 }}>
                        {m.tilesCompleted}
                      </td>
                    )}
                    {!isSpoilerRestricted && !hidePoints && (
                      <td style={{ textAlign: 'right', color: 'var(--accent-primary)', fontWeight: 700 }}>
                        {m.splitPoints.toFixed(1)}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
