import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { updateSiteSettings } from '@/services/firestore/eventLifecycle';
import { useUIStore } from '@/stores/uiStore';
import type { EventMeta } from '@/types';

interface SiteSettingsTabProps {
  events: EventMeta[];
  siteTitle: string;
  defaultSiteEventId: string;
  canManageSite: boolean;
}

export const SiteSettingsTab: React.FC<SiteSettingsTabProps> = ({
  events,
  siteTitle,
  defaultSiteEventId,
  canManageSite,
}) => {
  const addToast = useUIStore((s) => s.addToast);

  const [draftSiteTitle, setDraftSiteTitle] = useState(siteTitle);
  const [draftFeaturedEventId, setDraftFeaturedEventId] = useState(defaultSiteEventId);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  useEffect(() => {
    setDraftSiteTitle(siteTitle);
  }, [siteTitle]);

  useEffect(() => {
    setDraftFeaturedEventId(defaultSiteEventId);
  }, [defaultSiteEventId]);

  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSite) return;
    setIsSavingSettings(true);
    try {
      await updateSiteSettings({
        siteTitle: draftSiteTitle.trim() || 'OSRS Clan Bingo',
        activeEventId: draftFeaturedEventId || defaultSiteEventId,
      });
      addToast({
        type: 'success',
        title: 'Site Settings Saved',
        message: 'Updated global site title and featured event.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Unable to update site settings.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  return (
    <form
      className="card"
      onSubmit={(e) => void handleSaveSiteSettings(e)}
      style={{ maxWidth: '640px', display: 'flex', flexDirection: 'column', gap: '1rem' }}
    >
      <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Global Site Settings</h2>

      <div>
        <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
          Site Title (shown on Home Page &amp; Navbar)
        </label>
        <input
          type="text"
          className="input"
          required
          disabled={!canManageSite}
          value={draftSiteTitle}
          onChange={(e) => setDraftSiteTitle(e.target.value)}
        />
      </div>

      <div>
        <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
          Featured Event (Hero card on Home &amp; bare #board fallback)
        </label>
        <select
          className="input"
          disabled={!canManageSite}
          value={draftFeaturedEventId}
          onChange={(e) => setDraftFeaturedEventId(e.target.value)}
        >
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.title} ({ev.status}{ev.setupModeEnabled ? ', setup' : ''})
            </option>
          ))}
        </select>
        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
          If the pinned event is Draft, Setup Mode, or Hidden Archived, non-staff visitors automatically see the newest visible Active event instead.
        </div>
      </div>

      <div>
        <button type="submit" className="btn btn-primary" disabled={!canManageSite || isSavingSettings}>
          <Save size={15} />
          <span>{isSavingSettings ? 'Saving...' : 'Save Site Settings'}</span>
        </button>
      </div>
    </form>
  );
};
