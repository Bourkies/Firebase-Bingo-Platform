import React, { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  ShieldAlert,
  CalendarPlus,
  Users,
  Settings,
  Home,
} from 'lucide-react';
import { useEventStore } from '@/stores/eventStore';
import { useAuthStore } from '@/stores/authStore';
import { navigate } from '@/stores/navigation';
import { useEventAccessPolicy } from '@/hooks/useEventAccessPolicy';
import { useUsersStore } from '@/stores/usersStore';
import { subscribeEventMembers } from '@/services/firestore/roster';
import type { EventMember, EventMeta } from '@/types';
import { SiteEventsTab } from './SiteEventsTab';
import { SiteAdminsTab } from './SiteAdminsTab';
import { SiteSettingsTab } from './SiteSettingsTab';
import { EventStaffModal } from './EventStaffModal';

type SiteAdminTab = 'events' | 'admins' | 'settings';

export const SiteAdminPage: React.FC = () => {
  const userProfile = useAuthStore((s) => s.userProfile);
  const events = useEventStore((s) => s.events);
  const siteTitle = useEventStore((s) => s.siteTitle);
  const defaultSiteEventId = useEventStore((s) => s.defaultSiteEventId);
  const policy = useEventAccessPolicy();

  const canAccess = policy.siteAdmin.canAccess;
  const canManageSite = policy.siteAdmin.canManageSite;

  const [activeTab, setActiveTab] = useState<SiteAdminTab>('events');
  const users = useUsersStore((s) => s.users);
  const ensureUsersLoaded = useUsersStore((s) => s.ensureUsersLoaded);
  const [staffModalEvent, setStaffModalEvent] = useState<EventMeta | null>(null);
  const [staffMembers, setStaffMembers] = useState<EventMember[]>([]);

  useEffect(() => {
    if (!canAccess) return;
    void ensureUsersLoaded().catch(() => {});
  }, [canAccess, ensureUsersLoaded]);

  useEffect(() => {
    if (!canAccess || !staffModalEvent) {
      setStaffMembers([]);
      return;
    }
    const unsub = subscribeEventMembers(staffModalEvent.id, (list) => {
      setStaffMembers(list);
    });
    return () => unsub();
  }, [canAccess, staffModalEvent]);

  const nonLegacyUsers = useMemo(
    () =>
      users
        .filter((u) => !u.isLegacyAccount)
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users]
  );

  if (!canAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '720px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
          <ShieldAlert size={46} color="var(--danger)" />
          <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Site Admin Access Required</h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            Only global Site Admins can manage events, assign event staff, and configure site settings.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('home')}
          >
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '1.5rem',
        maxWidth: '1320px',
        margin: '0 auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
      }}
    >
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Shield size={24} color="var(--accent-primary)" />
            <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Site Administration</h1>
            {policy.isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0', fontSize: '0.88rem' }}>
            Create events, assign Event Admins &amp; Mods, manage global Site Admins, and configure site settings.
            Site Admins do not automatically receive Event Admin permissions inside events.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '4px',
            backgroundColor: 'var(--bg-surface-elevated)',
            padding: '4px',
            borderRadius: '8px',
          }}
        >
          {(
            [
              { id: 'events', label: 'Events', icon: <CalendarPlus size={14} /> },
              { id: 'admins', label: 'Site Admins', icon: <Users size={14} /> },
              { id: 'settings', label: 'Site Settings', icon: <Settings size={14} /> },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem' }}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'events' && (
        <SiteEventsTab
          events={events}
          defaultSiteEventId={defaultSiteEventId}
          currentUser={userProfile}
          nonLegacyUsers={nonLegacyUsers}
          canManageSite={canManageSite}
          onOpenStaffModal={setStaffModalEvent}
        />
      )}

      {activeTab === 'admins' && (
        <SiteAdminsTab
          actorUid={policy.uid}
          defaultSiteEventId={defaultSiteEventId}
          nonLegacyUsers={nonLegacyUsers}
          canManageSite={canManageSite}
          canToggleSiteAdmin={policy.siteAdmin.canToggleSiteAdmin}
        />
      )}

      {activeTab === 'settings' && (
        <SiteSettingsTab
          events={events}
          siteTitle={siteTitle}
          defaultSiteEventId={defaultSiteEventId}
          canManageSite={canManageSite}
        />
      )}

      <EventStaffModal
        event={staffModalEvent}
        staffMembers={staffMembers}
        users={nonLegacyUsers}
        canManage={canManageSite}
        onClose={() => setStaffModalEvent(null)}
      />
    </div>
  );
};
