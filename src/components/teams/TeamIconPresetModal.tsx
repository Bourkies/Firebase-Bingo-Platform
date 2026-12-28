import React, { useMemo, useState } from 'react';
import { Dices, Search } from 'lucide-react';
import { ModalDialog } from '../ui/ModalDialog';
import {
  TEAM_ICON_CATEGORIES,
  TEAM_ICON_EXPRESSION_META,
  TeamMascotSvg,
  getTeamIconPresetMeta,
  type TeamIconCategory,
} from '../ui/TeamSwatch';
import {
  DEFAULT_EXEMPT_TEAM_ICON,
  type ClaimedTeamIconInfo,
} from '@/domain/roster';
import type { ResolvedTeamColors } from '@/domain/teamColors';
import type { TeamIconExpression } from '@/types/team';

export interface TeamIconPresetModalProps {
  isOpen: boolean;
  onClose: () => void;
  value: TeamIconExpression;
  onChange: (next: TeamIconExpression) => void;
  colors: ResolvedTeamColors;
  teamName?: string;
  claimedIcons?: ReadonlyMap<TeamIconExpression, ClaimedTeamIconInfo>;
  selectionDisabledReason?: string | null;
}

const CATEGORY_LABELS: Record<TeamIconCategory, string> = Object.fromEntries(
  TEAM_ICON_CATEGORIES.map((c) => [c.id, c.label])
) as Record<TeamIconCategory, string>;

export const TeamIconPresetModal: React.FC<TeamIconPresetModalProps> = ({
  isOpen,
  onClose,
  value,
  onChange,
  colors,
  teamName,
  claimedIcons,
  selectionDisabledReason = null,
}) => {
  const isReadOnlyBrowse = Boolean(selectionDisabledReason);
  const [categoryFilter, setCategoryFilter] = useState<'all' | TeamIconCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredId, setHoveredId] = useState<TeamIconExpression | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<TeamIconCategory, number> = {
      face: 0,
      shape: 0,
      osrs: 0,
      rpg: 0,
      nature: 0,
      badge: 0,
    };
    for (const preset of TEAM_ICON_EXPRESSION_META) {
      counts[preset.category] += 1;
    }
    return counts;
  }, []);

  const availableTotal = useMemo(() => {
    return TEAM_ICON_EXPRESSION_META.filter(
      (p) => p.id === DEFAULT_EXEMPT_TEAM_ICON || !claimedIcons?.has(p.id)
    ).length;
  }, [claimedIcons]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TEAM_ICON_EXPRESSION_META.filter((preset) => {
      if (categoryFilter !== 'all' && preset.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        preset.label.toLowerCase().includes(q) ||
        preset.id.toLowerCase().includes(q) ||
        CATEGORY_LABELS[preset.category].toLowerCase().includes(q) ||
        preset.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [categoryFilter, searchQuery]);

  const previewPreset = getTeamIconPresetMeta(hoveredId ?? value);
  const previewOwner =
    previewPreset.id !== DEFAULT_EXEMPT_TEAM_ICON
      ? claimedIcons?.get(previewPreset.id) ?? null
      : null;

  const handlePickRandom = () => {
    if (isReadOnlyBrowse) return;
    const unclaimed = filteredPresets.filter(
      (p) => p.id === DEFAULT_EXEMPT_TEAM_ICON || !claimedIcons?.has(p.id)
    );
    const nonClassic = unclaimed.filter((p) => p.id !== DEFAULT_EXEMPT_TEAM_ICON);
    const poolBase = nonClassic.length > 0 ? nonClassic : unclaimed;
    if (poolBase.length === 0) return;
    const pool =
      poolBase.length > 1 ? poolBase.filter((p) => p.id !== value) : poolBase;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) onChange(pick.id);
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="720px"
      accentColors={colors}
      title="Choose Default Team Icon"
      subtitle={
        teamName
          ? `${availableTotal} of ${TEAM_ICON_EXPRESSION_META.length} available · Dual-color emblems for ${teamName}`
          : `${availableTotal} of ${TEAM_ICON_EXPRESSION_META.length} available · Classic can always be shared`
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        {isReadOnlyBrowse && (
          <div
            role="note"
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              backgroundColor: 'rgba(56, 189, 248, 0.1)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: 'var(--text-secondary)',
              fontSize: '0.78rem',
            }}
          >
            <strong style={{ color: 'var(--text-primary)' }}>Browse only:</strong>{' '}
            {selectionDisabledReason}
          </div>
        )}

        {/* Live multi-size preview strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '10px 14px',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <TeamMascotSvg
              primary={colors.primary}
              secondary={colors.secondary}
              expression={previewPreset.id}
              size={52}
            />
            <TeamMascotSvg
              primary={colors.primary}
              secondary={colors.secondary}
              expression={previewPreset.id}
              size={28}
            />
            <TeamMascotSvg
              primary={colors.primary}
              secondary={colors.secondary}
              expression={previewPreset.id}
              size={20}
            />
          </div>

          <div style={{ textAlign: 'right', minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
              {previewPreset.label}
            </div>
            <div style={{ fontSize: '0.74rem', color: previewOwner ? 'var(--danger)' : 'var(--text-muted)' }}>
              {CATEGORY_LABELS[previewPreset.category]}
              {previewPreset.id === DEFAULT_EXEMPT_TEAM_ICON
                ? ' · Always available'
                : previewOwner
                  ? ` · Used by ${previewOwner.teamName}`
                  : isReadOnlyBrowse
                    ? ' · Preview only'
                    : hoveredId && hoveredId !== value
                      ? ' · Previewing'
                      : ' · Selected'}
            </div>
          </div>
        </div>

        {/* Category tabs & search */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn ${categoryFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '4px 10px', fontSize: '0.74rem' }}
              onClick={() => setCategoryFilter('all')}
            >
              All ({TEAM_ICON_EXPRESSION_META.length})
            </button>
            {TEAM_ICON_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`btn ${categoryFilter === cat.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '4px 10px', fontSize: '0.74rem' }}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label} ({categoryCounts[cat.id]})
              </button>
            ))}
          </div>

          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              color="var(--text-muted)"
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              className="input"
              aria-label="Search default team icons"
              placeholder="Search icons (e.g. sword, krillion, crown, fire...)"
              style={{ paddingLeft: '32px', fontSize: '0.82rem' }}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Scrollable preset grid */}
        <div
          style={{
            maxHeight: '50vh',
            overflowY: 'auto',
            padding: '2px',
          }}
        >
          {filteredPresets.length === 0 ? (
            <div
              style={{
                padding: '2rem 1rem',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.85rem',
              }}
            >
              No default icons match &ldquo;{searchQuery.trim()}&rdquo;.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))',
                gap: '8px',
              }}
            >
              {filteredPresets.map((preset) => {
                const selected = value === preset.id;
                const owner =
                  preset.id !== DEFAULT_EXEMPT_TEAM_ICON
                    ? claimedIcons?.get(preset.id) ?? null
                    : null;
                const isTaken = Boolean(owner);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isTaken}
                    aria-pressed={selected}
                    title={
                      owner
                        ? `Used by ${owner.teamName}`
                        : isReadOnlyBrowse
                          ? `${preset.label} (${CATEGORY_LABELS[preset.category]}) — Clear Custom Icon URL to select`
                          : preset.id === DEFAULT_EXEMPT_TEAM_ICON
                            ? `${preset.label} (Always available for any team)`
                            : `${preset.label} (${CATEGORY_LABELS[preset.category]}) — Double-click to select & close`
                    }
                    onMouseEnter={() => setHoveredId(preset.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onFocus={() => setHoveredId(preset.id)}
                    onBlur={() => setHoveredId(null)}
                    onClick={() => {
                      if (!isTaken && !isReadOnlyBrowse) onChange(preset.id);
                    }}
                    onDoubleClick={() => {
                      if (!isTaken && !isReadOnlyBrowse) {
                        onChange(preset.id);
                        onClose();
                      }
                    }}
                    style={{
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '8px 4px',
                      borderRadius: '8px',
                      cursor: isTaken ? 'not-allowed' : isReadOnlyBrowse ? 'default' : 'pointer',
                      opacity: isTaken ? 0.38 : 1,
                      backgroundColor: selected
                        ? 'color-mix(in srgb, var(--accent-primary) 16%, var(--bg-surface-elevated))'
                        : 'var(--bg-surface-elevated)',
                      border: selected
                        ? '1.5px solid var(--accent-primary)'
                        : '1px solid var(--border-subtle)',
                      color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontSize: '0.7rem',
                      fontWeight: selected ? 700 : 500,
                      transition: 'border-color 0.12s ease, background-color 0.12s ease',
                    }}
                  >
                    {isTaken && (
                      <span
                        style={{
                          position: 'absolute',
                          top: '3px',
                          right: '3px',
                          fontSize: '0.55rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          padding: '1px 3px',
                          borderRadius: '3px',
                          backgroundColor: 'var(--bg-app)',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--border-subtle)',
                          lineHeight: 1,
                        }}
                      >
                        Taken
                      </span>
                    )}
                    <TeamMascotSvg
                      primary={colors.primary}
                      secondary={colors.secondary}
                      expression={preset.id}
                      size={36}
                    />
                    <span
                      style={{
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        textDecoration: isTaken ? 'line-through' : 'none',
                      }}
                    >
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            paddingTop: '0.6rem',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isReadOnlyBrowse || filteredPresets.length === 0}
            title={selectionDisabledReason || undefined}
            onClick={handlePickRandom}
            style={{ fontSize: '0.8rem', padding: '6px 12px' }}
          >
            <Dices size={14} />
            <span>Random</span>
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {isReadOnlyBrowse
                ? 'Preview only · Clear Custom Icon URL to select'
                : 'Click to preview · Remember to Save Branding'}
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onClose}
              style={{ fontSize: '0.8rem', padding: '6px 16px' }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
