import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  Trophy,
  Palette,
  Archive,
  Clock,
  Lock,
  EyeOff,
  Sparkles,
  Shield,
  Calendar,
  ArrowRight,
  Wrench,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useEventStore } from '@/stores/eventStore';
import { useAuthStore } from '@/stores/authStore';
import { navigate } from '@/stores/navigation';
import {
  isMemberEventAdmin,
  partitionHomeEvents,
} from '@/domain/eventLifecycle';
import type { EventMeta } from '@/types';

function formatShortDate(ts: number | null | undefined): string | null {
  if (!ts) return null;
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return null;
  }
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function getEventStatusBadges(
  ev: EventMeta,
  nowMs: number
): Array<{ label: string; className: string; icon?: React.ReactNode }> {
  const badges: Array<{ label: string; className: string; icon?: React.ReactNode }> = [];

  if (ev.status === 'draft') {
    badges.push({
      label: 'Draft',
      className: 'badge badge-partially-complete',
      icon: <Wrench size={11} />,
    });
  } else if (ev.status === 'archived') {
    badges.push({
      label: ev.isHiddenFromHome ? 'Archived · Hidden' : 'Archived',
      className: 'badge badge-locked',
      icon: ev.isHiddenFromHome ? <EyeOff size={11} /> : <Archive size={11} />,
    });
  } else if (ev.setupModeEnabled) {
    badges.push({
      label: 'Setup Mode',
      className: 'badge badge-needs-action',
      icon: <Wrench size={11} />,
    });
  } else if (ev.censorTilesBeforeEvent) {
    badges.push({
      label: 'Tiles Censored',
      className: 'badge badge-partially-complete',
      icon: <Lock size={11} />,
    });
  } else if (ev.endTime && nowMs >= ev.endTime) {
    badges.push({
      label: 'Ended',
      className: 'badge badge-locked',
      icon: <Clock size={11} />,
    });
  } else {
    badges.push({
      label: 'Live',
      className: 'badge badge-verified',
    });
  }

  return badges;
}

function getEventTimingText(ev: EventMeta, nowMs: number): string | null {
  if (ev.status === 'active' && ev.startTime && nowMs < ev.startTime) {
    return `Starts in ${formatCountdown(ev.startTime - nowMs)}`;
  }
  if (ev.status === 'active' && ev.endTime && nowMs < ev.endTime) {
    return `Ends in ${formatCountdown(ev.endTime - nowMs)}`;
  }
  const start = formatShortDate(ev.startTime);
  const end = formatShortDate(ev.endTime);
  if (start && end) return `${start} – ${end}`;
  if (start) return `Starts ${start}`;
  if (end) return `Ended ${end}`;
  return null;
}

interface EventCardProps {
  event: EventMeta;
  featured?: boolean;
  isAdmin: boolean;
  nowMs: number;
  onOpenBoard: (eventId: string) => void;
  onOpenScoreboard: (eventId: string) => void;
  onOpenDesigner: (eventId: string) => void;
}

export function hasTruncatedOverflow(scrollHeight: number, clientHeight: number): boolean {
  if (!Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight)) return false;
  return scrollHeight > clientHeight + 1;
}

const EventCard: React.FC<EventCardProps> = ({
  event,
  featured = false,
  isAdmin,
  nowMs,
  onOpenBoard,
  onOpenScoreboard,
  onOpenDesigner,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [isDescriptionTruncated, setIsDescriptionTruncated] = useState(false);
  const descriptionRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [event.previewImageUrl]);

  useEffect(() => {
    setIsDescriptionExpanded(false);
  }, [event.id]);

  useEffect(() => {
    if (isDescriptionExpanded) return;
    const el = descriptionRef.current;
    if (!el || !event.description) {
      setIsDescriptionTruncated(false);
      return;
    }

    const measure = () => {
      setIsDescriptionTruncated(hasTruncatedOverflow(el.scrollHeight, el.clientHeight));
    };
    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [event.description, featured, isDescriptionExpanded]);

  const badges = getEventStatusBadges(event, nowMs);
  const timing = getEventTimingText(event, nowMs);
  const showScoreboardBtn =
    event.enableOverviewPage !== false &&
    event.status !== 'draft' &&
    !event.setupModeEnabled &&
    !event.censorTilesBeforeEvent;

  const hasPreviewImage = Boolean(event.previewImageUrl && !imgFailed);

  const previewNode = (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: featured ? '100%' : '164px',
        minHeight: featured ? '220px' : undefined,
        overflow: 'hidden',
        borderRadius: featured ? 'var(--radius-md)' : 'var(--radius-sm)',
        background: hasPreviewImage
          ? 'var(--bg-surface-elevated)'
          : event.censorTilesBeforeEvent
            ? 'linear-gradient(135deg, rgba(56, 189, 248, 0.22) 0%, rgba(30, 41, 59, 0.95) 100%)'
            : event.status === 'archived'
              ? 'linear-gradient(135deg, rgba(100, 116, 139, 0.25) 0%, rgba(15, 23, 42, 0.95) 100%)'
              : 'linear-gradient(135deg, rgba(0, 210, 255, 0.22) 0%, rgba(58, 123, 213, 0.35) 55%, rgba(15, 23, 42, 0.95) 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid var(--border-subtle)',
      }}
    >
      {hasPreviewImage ? (
        <img
          src={event.previewImageUrl!}
          alt={event.title}
          onError={() => setImgFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.4rem',
            color: 'var(--text-secondary)',
            padding: '1rem',
            textAlign: 'center',
          }}
        >
          {event.censorTilesBeforeEvent ? (
            <>
              <Lock size={featured ? 36 : 28} color="#7dd3fc" />
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#7dd3fc' }}>
                Tiles Hidden Until Start
              </span>
            </>
          ) : event.status === 'draft' || event.setupModeEnabled ? (
            <>
              <Wrench size={featured ? 36 : 28} color="#fbbf24" />
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#fbbf24' }}>
                In Preparation
              </span>
            </>
          ) : (
            <>
              <LayoutGrid size={featured ? 40 : 30} color="var(--accent-primary)" />
              <span style={{ fontSize: '0.78rem', fontWeight: 500 }}>
                {event.organizationName}
              </span>
            </>
          )}
        </div>
      )}

      {featured && (
        <span
          className="badge"
          style={{
            position: 'absolute',
            top: '12px',
            left: '12px',
            background: 'rgba(13, 17, 23, 0.8)',
            borderColor: 'var(--accent-primary)',
            color: 'var(--accent-primary)',
            backdropFilter: 'blur(6px)',
          }}
        >
          <Sparkles size={11} />
          <span>Featured</span>
        </span>
      )}
    </div>
  );

  return (
    <article
      className="card"
      role="button"
      tabIndex={0}
      onClick={() => onOpenBoard(event.id)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenBoard(event.id);
        }
      }}
      style={{
        cursor: 'pointer',
        display: featured ? 'grid' : 'flex',
        gridTemplateColumns: featured ? 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))' : undefined,
        flexDirection: featured ? undefined : 'column',
        gap: featured ? '1.5rem' : '0.85rem',
        padding: featured ? '1.35rem' : '1rem',
        borderColor: featured ? 'var(--accent-glow)' : 'var(--border-subtle)',
        boxShadow: featured ? 'var(--shadow-glow)' : 'var(--shadow-sm)',
        transition: 'transform 0.16s ease, border-color 0.16s ease',
      }}
    >
      {previewNode}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flex: 1,
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {badges.map((b) => (
              <span key={b.label} className={b.className}>
                {b.icon}
                <span>{b.label}</span>
              </span>
            ))}
            {timing && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.75rem',
                  color: 'var(--text-muted)',
                }}
              >
                <Calendar size={12} />
                <span>{timing}</span>
              </span>
            )}
          </div>

          <div>
            <h2
              style={{
                fontSize: featured ? '1.55rem' : '1.1rem',
                margin: 0,
                lineHeight: 1.25,
                wordBreak: 'break-word',
              }}
            >
              {event.title}
            </h2>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              {event.organizationName}
            </div>
          </div>

          {event.description && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem' }}>
              <p
                ref={descriptionRef}
                className={
                  isDescriptionExpanded
                    ? 'home-event-description'
                    : 'home-event-description home-event-description--clamped'
                }
                style={
                  {
                    fontSize: featured ? '0.92rem' : '0.84rem',
                    '--desc-clamp-lines': featured ? 4 : 3,
                  } as React.CSSProperties & Record<'--desc-clamp-lines', number>
                }
              >
                {event.description}
              </p>
              {(isDescriptionTruncated || isDescriptionExpanded) && (
                <button
                  type="button"
                  aria-expanded={isDescriptionExpanded}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsDescriptionExpanded((prev) => !prev);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '2px 0',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--accent-primary)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                >
                  <span>{isDescriptionExpanded ? 'Show less' : 'Read more'}</span>
                  {isDescriptionExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
            marginTop: '0.25rem',
          }}
        >
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: featured ? '0.55rem 1.05rem' : '0.42rem 0.8rem', fontSize: '0.84rem' }}
            onClick={(e) => {
              e.stopPropagation();
              onOpenBoard(event.id);
            }}
          >
            <span>{event.status === 'archived' ? 'View Board' : 'Enter Board'}</span>
            <ArrowRight size={14} />
          </button>

          {showScoreboardBtn && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: featured ? '0.55rem 0.9rem' : '0.42rem 0.72rem', fontSize: '0.82rem' }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenScoreboard(event.id);
              }}
            >
              <Trophy size={14} />
              <span>Scoreboard</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: featured ? '0.55rem 0.8rem' : '0.42rem 0.68rem', fontSize: '0.82rem' }}
              onClick={(e) => {
                e.stopPropagation();
                onOpenDesigner(event.id);
              }}
            >
              <Palette size={14} />
              <span>Designer</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};

export const HomePage: React.FC = () => {
  const siteTitle = useEventStore((s) => s.siteTitle);
  const events = useEventStore((s) => s.events);
  const defaultSiteEventId = useEventStore((s) => s.defaultSiteEventId);
  const isEventsSettled = useEventStore((s) => s.isEventsSettled);

  const userProfile = useAuthStore((s) => s.userProfile);
  const userMemberships = useAuthStore((s) => s.userMemberships);
  const isAuthInitialized = useAuthStore((s) => s.isInitialized);
  const isMembershipsSettled = useAuthStore((s) => s.isMembershipsSettled);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const {
    featuredEvent,
    activeEvents,
    staffOnlyEvents,
    archivedEvents,
  } = useMemo(
    () => partitionHomeEvents(events, userMemberships, defaultSiteEventId),
    [events, userMemberships, defaultSiteEventId]
  );

  const openEventRoute = (eventId: string, route: 'board' | 'overview' | 'setup') => {
    navigate(route, { eventId });
  };

  const hasAnyVisible =
    Boolean(featuredEvent) ||
    activeEvents.length > 0 ||
    staffOnlyEvents.length > 0 ||
    archivedEvents.length > 0;

  const isWaitingForInitialEvents =
    !hasAnyVisible &&
    (!isEventsSettled ||
      !isAuthInitialized ||
      (userProfile !== null && !isMembershipsSettled));

  return (
    <div
      style={{
        padding: '1.75rem 1.5rem 2.5rem',
        maxWidth: '1320px',
        margin: '0 auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.75rem',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.9rem', margin: 0 }}>{siteTitle || 'OSRS Clan Bingo'}</h1>
          <p style={{ color: 'var(--text-secondary)', margin: '0.3rem 0 0', fontSize: '0.94rem' }}>
            Choose a live bingo event to compete in, or browse archived community boards.
          </p>
        </div>

        {userProfile?.isSiteAdmin && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('site-admin')}
          >
            <Shield size={15} color="var(--accent-primary)" />
            <span>Site Admin</span>
          </button>
        )}
      </div>

      {isWaitingForInitialEvents ? (
        <div
          className="card"
          style={{
            padding: '3.5rem 2rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.85rem',
          }}
        >
          <LayoutGrid size={42} color="var(--text-muted)" />
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.95rem' }}>
            Loading events...
          </p>
        </div>
      ) : !hasAnyVisible ? (
        <div
          className="card"
          style={{
            padding: '3.5rem 2rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.85rem',
          }}
        >
          <LayoutGrid size={42} color="var(--text-muted)" />
          <h2 style={{ margin: 0, fontSize: '1.35rem' }}>No Events Available Yet</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '460px', margin: 0 }}>
            {userProfile?.isSiteAdmin
              ? 'Open Site Admin to create your first bingo event and assign Event Admins.'
              : 'There are currently no published bingo events. Check back soon!'}
          </p>
          {userProfile?.isSiteAdmin && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('site-admin')}
            >
              <Shield size={15} />
              <span>Open Site Admin</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Featured Event Hero */}
          {featuredEvent && (
            <section aria-label="Featured Event">
              <EventCard
                event={featuredEvent}
                featured
                isAdmin={isMemberEventAdmin(userMemberships[featuredEvent.id])}
                nowMs={nowMs}
                onOpenBoard={(id) => openEventRoute(id, 'board')}
                onOpenScoreboard={(id) => openEventRoute(id, 'overview')}
                onOpenDesigner={(id) => openEventRoute(id, 'setup')}
              />
            </section>
          )}

          {/* Other Active Events */}
          {activeEvents.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <h2 style={{ fontSize: '1.2rem', margin: 0 }}>Active Events</h2>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(310px, 100%), 1fr))',
                  gap: '1rem',
                }}
              >
                {activeEvents.map((ev) => (
                  <EventCard
                    key={ev.id}
                    event={ev}
                    isAdmin={isMemberEventAdmin(userMemberships[ev.id])}
                    nowMs={nowMs}
                    onOpenBoard={(id) => openEventRoute(id, 'board')}
                    onOpenScoreboard={(id) => openEventRoute(id, 'overview')}
                    onOpenDesigner={(id) => openEventRoute(id, 'setup')}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Staff-Only Drafts & Hidden Events */}
          {staffOnlyEvents.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.2rem', margin: 0 }}>Your Drafts &amp; Hidden Events</h2>
                <span className="badge badge-partially-complete">Staff Only</span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(310px, 100%), 1fr))',
                  gap: '1rem',
                }}
              >
                {staffOnlyEvents.map((ev) => (
                  <EventCard
                    key={ev.id}
                    event={ev}
                    isAdmin={isMemberEventAdmin(userMemberships[ev.id])}
                    nowMs={nowMs}
                    onOpenBoard={(id) => openEventRoute(id, 'board')}
                    onOpenScoreboard={(id) => openEventRoute(id, 'overview')}
                    onOpenDesigner={(id) => openEventRoute(id, 'setup')}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Past / Archived Events */}
          {archivedEvents.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <h2 style={{ fontSize: '1.2rem', margin: 0 }}>Past &amp; Archived Events</h2>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(310px, 100%), 1fr))',
                  gap: '1rem',
                }}
              >
                {archivedEvents.map((ev) => (
                  <EventCard
                    key={ev.id}
                    event={ev}
                    isAdmin={isMemberEventAdmin(userMemberships[ev.id])}
                    nowMs={nowMs}
                    onOpenBoard={(id) => openEventRoute(id, 'board')}
                    onOpenScoreboard={(id) => openEventRoute(id, 'overview')}
                    onOpenDesigner={(id) => openEventRoute(id, 'setup')}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
