import React, { useEffect, useId, useState } from 'react';
import { Award, Crown, Flame, Shield, Star, Users, X } from 'lucide-react';
import { buildTeamVerticalBarGradient, resolveTeamImageStyle } from '../../domain/teamColors';
import { ModalDialog } from '../ui/ModalDialog';
import { PlayerAvatar } from '../ui/PlayerAvatar';
import { StatusBanner } from '../ui/StatusBanner';
import { TeamIcon } from '../ui/TeamSwatch';
import type { TeamScorecard } from '../../domain/scoring';
import type { ScorecardRestrictionReason } from '../../domain/visibilityProjection';

export interface TeamScorecardModalProps {
  isOpen: boolean;
  onClose: () => void;
  scorecard: TeamScorecard | null;
  rank?: number | null;
  teamScore?: number | null;
  teamTilesCompleted?: number | null;
  hidePoints: boolean;
  isSpoilerRestricted: boolean;
  restrictionReason?: ScorecardRestrictionReason;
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
  restrictionReason = null,
}) => {
  const titleId = useId();
  const [bannerFailed, setBannerFailed] = useState(false);

  const trimmedBannerUrl = scorecard?.teamBannerUrl?.trim() || '';
  useEffect(() => {
    setBannerFailed(false);
  }, [trimmedBannerUrl]);

  if (!scorecard) return null;

  const isSolid =
    scorecard.teamColor.toLowerCase() === scorecard.teamSecondaryColor.toLowerCase();
  const showBanner = Boolean(trimmedBannerUrl && !bannerFailed);
  const bannerImgStyle = resolveTeamImageStyle(scorecard.teamBannerCrop);

  const captainNames =
    scorecard.captains.length > 0
      ? scorecard.captains.map((c) => c.displayName).join(', ')
      : 'Unassigned';

  const rosterCount = scorecard.members.filter((m) => m.isOnRoster).length;

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="720px"
      hideHeader
      ariaLabelledBy={titleId}
      accentColors={{
        primary: scorecard.teamColor,
        secondary: scorecard.teamSecondaryColor,
        isSolid,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* Edge-Feather Hero Header (matches BoardPage style; graceful tint when no banner) */}
        <div
          className={`sc-hero${showBanner ? '' : ' sc-hero--no-banner'}`}
          style={
            {
              '--sc-p': scorecard.teamColor,
              '--sc-s': scorecard.teamSecondaryColor,
            } as React.CSSProperties
          }
        >
          {showBanner && (
            <>
              <img
                src={trimmedBannerUrl}
                alt=""
                onError={() => setBannerFailed(true)}
                className="sc-hero-img"
                style={bannerImgStyle}
              />
              <div aria-hidden="true" className="sc-hero-scrim" />
            </>
          )}

          <div className="sc-hero-content">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
              <TeamIcon
                team={{
                  name: scorecard.teamName,
                  primaryColor: scorecard.teamColor,
                  secondaryColor: scorecard.teamSecondaryColor,
                  iconUrl: scorecard.teamIconUrl,
                  iconExpression: scorecard.teamIconExpression,
                  iconCrop: scorecard.teamIconCrop,
                }}
                size={40}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <h1
                    id={titleId}
                    style={{
                      margin: 0,
                      fontSize: '1.22rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      lineHeight: 1.2,
                    }}
                  >
                    {scorecard.teamName}
                  </h1>
                  {rank !== null && rank !== undefined && (
                    <span className="badge badge-unlocked">#{rank}</span>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: '0.75rem',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    marginTop: '0.25rem',
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Users size={13} />
                    {rosterCount} member{rosterCount === 1 ? '' : 's'}
                  </span>
                  {!isSpoilerRestricted && teamTilesCompleted !== null && teamTilesCompleted !== undefined && (
                    <span>
                      Tiles: <strong style={{ color: 'var(--text-primary)' }}>{teamTilesCompleted}</strong>
                    </span>
                  )}
                  {!isSpoilerRestricted && !hidePoints && teamScore !== null && teamScore !== undefined && (
                    <span>
                      Score: <strong style={{ color: 'var(--text-primary)' }}>{teamScore} pts</strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={onClose}
              aria-label="Close dialog"
              style={{
                flexShrink: 0,
                backgroundColor: 'var(--bg-surface-glass)',
                backdropFilter: 'blur(6px)',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Unified Left-Bar Highlights Strip */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(155px, 100%), 1fr))',
            gap: '8px',
          }}
        >
          <div
            className="sc-highlight-card"
            style={
              {
                '--hl-bar': buildTeamVerticalBarGradient({
                  primary: scorecard.teamColor,
                  secondary: scorecard.teamSecondaryColor,
                  isSolid,
                }),
              } as React.CSSProperties
            }
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)', fontSize: '0.72rem', fontWeight: 600, marginBottom: '2px' }}>
              <Shield size={12} />
              <span>{scorecard.captains.length > 1 ? 'Captains' : 'Captain'}</span>
            </div>
            <strong>{captainNames}</strong>
          </div>

          {scorecard.votedMvps.length > 0 && (
            <div
              className="sc-highlight-card"
              style={{ '--hl-bar': 'var(--status-partially-complete-border)' } as React.CSSProperties}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--status-partially-complete-text)', fontSize: '0.72rem', fontWeight: 600, marginBottom: '2px' }}>
                <Star size={12} />
                <span>Team Voted MVP</span>
              </div>
              <strong>{scorecard.votedMvps.map((m) => m.displayName).join(', ')}</strong>
            </div>
          )}

          {!isSpoilerRestricted && !hidePoints && scorecard.pointsMvpLeaders.length > 0 && (
            <div
              className="sc-highlight-card"
              style={{ '--hl-bar': 'var(--accent-gradient)' } as React.CSSProperties}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--accent-primary)', fontSize: '0.72rem', fontWeight: 600, marginBottom: '2px' }}>
                <Flame size={12} />
                <span>Most Points ({scorecard.pointsMvpLeaders[0].value.toFixed(1)})</span>
              </div>
              <strong>{scorecard.pointsMvpLeaders.map((l) => l.name).join(', ')}</strong>
            </div>
          )}

          {!isSpoilerRestricted && scorecard.tilesMvpLeaders.length > 0 && (
            <div
              className="sc-highlight-card"
              style={{ '--hl-bar': 'var(--status-verified-border)' } as React.CSSProperties}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--status-verified-text)', fontSize: '0.72rem', fontWeight: 600, marginBottom: '2px' }}>
                <Award size={12} />
                <span>Most Tiles ({scorecard.tilesMvpLeaders[0].value})</span>
              </div>
              <strong>{scorecard.tilesMvpLeaders.map((l) => l.name).join(', ')}</strong>
            </div>
          )}
        </div>

        {isSpoilerRestricted && (
          <StatusBanner tone="neutral">
            {restrictionReason === 'rival_scores_hidden'
              ? 'Individual tile and point contributions are hidden while rival scores are masked.'
              : 'Individual tile and point contributions are hidden while this private board is in Standings Only mode.'}
          </StatusBanner>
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
                        <PlayerAvatar name={m.displayName} avatarUrl={m.avatarUrl} size={24} />
                        <strong style={{ fontSize: '0.88rem' }}>{m.displayName}</strong>
                        {m.isCaptain && (
                          <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            <Crown size={10} /> Captain
                          </span>
                        )}
                        {m.isVotedMvp && (
                          <span className="badge badge-partially-complete" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            <Star size={10} /> Team Voted MVP
                          </span>
                        )}
                        {!isSpoilerRestricted && !hidePoints && m.isPointsMvp && (
                          <span className="badge badge-submitted" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            Most Points
                          </span>
                        )}
                        {!isSpoilerRestricted && m.isTilesMvp && (
                          <span className="badge badge-verified" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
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
      </div>
    </ModalDialog>
  );
};
