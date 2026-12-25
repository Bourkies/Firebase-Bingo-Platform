import React, { useState } from 'react';
import {
  Plus,
  Users,
  Star,
  ExternalLink,
  Trash2,
  Wrench,
  Archive,
  EyeOff,
  Lock,
} from 'lucide-react';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { slugifyEventId } from '@/domain/eventLifecycle';
import {
  createEvent,
  deleteDraftEvent,
  updateSiteSettings,
} from '@/services/firestore';
import { useEventStore } from '@/stores/eventStore';
import { useUIStore } from '@/stores/uiStore';
import type { EventMeta, UserProfile } from '@/types';

interface SiteEventsTabProps {
  events: EventMeta[];
  defaultSiteEventId: string;
  currentUser: UserProfile | null;
  nonLegacyUsers: UserProfile[];
  canManageSite: boolean;
  onOpenStaffModal: (ev: EventMeta) => void;
}

export const SiteEventsTab: React.FC<SiteEventsTabProps> = ({
  events,
  defaultSiteEventId,
  currentUser,
  nonLegacyUsers,
  canManageSite,
  onOpenStaffModal,
}) => {
  const switchEvent = useEventStore((s) => s.switchEvent);
  const setCurrentRoute = useUIStore((s) => s.setCurrentRoute);
  const addToast = useUIStore((s) => s.addToast);

  const [newTitle, setNewTitle] = useState('');
  const [newId, setNewId] = useState('');
  const [idEditedManually, setIdEditedManually] = useState(false);
  const [newOrg, setNewOrg] = useState('Community Platform');
  const [newDescription, setNewDescription] = useState('');
  const [selectedInitialAdminUids, setSelectedInitialAdminUids] = useState<string[]>([]);
  const [assignSelfAsAdmin, setAssignSelfAsAdmin] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  const [deleteTargetEvent, setDeleteTargetEvent] = useState<EventMeta | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleTitleChange = (value: string) => {
    setNewTitle(value);
    if (!idEditedManually) {
      setNewId(slugifyEventId(value));
    }
  };

  const toggleInitialAdmin = (uid: string) => {
    setSelectedInitialAdminUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSite) return;

    const cleanId = slugifyEventId(newId || newTitle);
    if (!cleanId) {
      addToast({
        type: 'error',
        title: 'Invalid Event ID',
        message: 'Enter a valid title or slug ID (letters, numbers, dashes, underscores).',
      });
      return;
    }

    const initialAdminSet = new Set(selectedInitialAdminUids);
    if (assignSelfAsAdmin && currentUser) {
      initialAdminSet.add(currentUser.uid);
    }

    const initialAdmins = Array.from(initialAdminSet)
      .map((uid) => (uid === currentUser?.uid ? currentUser : nonLegacyUsers.find((u) => u.uid === uid)))
      .filter((u): u is UserProfile => Boolean(u))
      .map((u) => ({
        uid: u.uid,
        discordId: u.discordId,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl ?? null,
      }));

    setIsCreating(true);
    try {
      const created = await createEvent({
        id: cleanId,
        title: newTitle.trim() || cleanId,
        organizationName: newOrg.trim() || 'Community Platform',
        description: newDescription.trim() || null,
        status: 'draft',
        initialAdmins,
      });

      setNewTitle('');
      setNewId('');
      setIdEditedManually(false);
      setNewDescription('');
      setSelectedInitialAdminUids([]);
      setAssignSelfAsAdmin(false);

      addToast({
        type: 'success',
        title: 'Draft Event Created',
        message: `"${created.title}" created in Draft + Setup Mode (${initialAdmins.length} initial admin(s)).`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Create Event Failed',
        message: err instanceof Error ? err.message : 'Unable to create event.',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleSetFeatured = async (eventId: string, title: string) => {
    if (!canManageSite) return;
    try {
      await updateSiteSettings({ activeEventId: eventId });
      addToast({
        type: 'success',
        title: 'Featured Event Updated',
        message: `"${title}" is now pinned as the Featured Event on Home.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to set featured event.',
      });
    }
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deleteTargetEvent || !canManageSite) return;
    if (deleteConfirmText.trim() !== deleteTargetEvent.id) return;

    setIsDeleting(true);
    try {
      await deleteDraftEvent(deleteTargetEvent.id);
      addToast({
        type: 'success',
        title: 'Draft Deleted',
        message: `Permanently deleted draft event "${deleteTargetEvent.title}".`,
      });
      setDeleteTargetEvent(null);
      setDeleteConfirmText('');
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete draft event.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const otherUsers = nonLegacyUsers.filter((u) => u.uid !== currentUser?.uid);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <form
        className="card"
        onSubmit={(e) => void handleCreateEvent(e)}
        style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
      >
        <div>
          <h2 style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={17} color="var(--accent-primary)" />
            <span>Create New Bingo Event</span>
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            New events start in Draft + Setup Mode so Event Admins can configure tiles privately before launch.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Event Title *
            </label>
            <input
              type="text"
              className="input"
              required
              disabled={!canManageSite}
              placeholder="e.g. Summer Clan Bingo 2026"
              value={newTitle}
              onChange={(e) => handleTitleChange(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Event ID (URL slug) *
            </label>
            <input
              type="text"
              className="input"
              required
              disabled={!canManageSite}
              placeholder="summer_clan_bingo_2026"
              value={newId}
              onChange={(e) => {
                setIdEditedManually(true);
                setNewId(e.target.value);
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Organization / Clan Name
            </label>
            <input
              type="text"
              className="input"
              disabled={!canManageSite}
              placeholder="Community Platform"
              value={newOrg}
              onChange={(e) => setNewOrg(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Description (Optional — shown on Home Page event cards)
          </label>
          <textarea
            className="input"
            rows={2}
            disabled={!canManageSite}
            placeholder="Short overview of the event format, prizes, or dates..."
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
          />
        </div>

        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
            Initial Event Admins (Optional — you can also add/edit staff later)
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              maxHeight: '120px',
              overflowY: 'auto',
              padding: '8px',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-elevated)',
            }}
          >
            {otherUsers.length === 0 ? (
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                No other users registered yet — use &quot;Manage Staff&quot; after creating the event to pre-register by Discord ID.
              </span>
            ) : (
              otherUsers.map((u) => {
                const checked = selectedInitialAdminUids.includes(u.uid);
                return (
                  <label
                    key={u.uid}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 10px',
                      borderRadius: '999px',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      border: checked
                        ? '1px solid var(--accent-primary)'
                        : '1px solid var(--border-subtle)',
                      backgroundColor: checked ? 'rgba(0, 210, 255, 0.14)' : 'transparent',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!canManageSite}
                      onChange={() => toggleInitialAdmin(u.uid)}
                    />
                    <span>{u.displayName}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={assignSelfAsAdmin}
              disabled={!canManageSite}
              onChange={(e) => setAssignSelfAsAdmin(e.target.checked)}
            />
            <span>Also assign myself as Event Admin</span>
          </label>

          <button type="submit" className="btn btn-primary" disabled={!canManageSite || isCreating}>
            <Plus size={15} />
            <span>{isCreating ? 'Creating...' : 'Create Draft Event'}</span>
          </button>
        </div>
      </form>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <h2 style={{ fontSize: '1.1rem', margin: 0 }}>All Platform Events ({events.length})</h2>
        {events.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>No events created yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {events.map((ev) => {
              const isFeatured = ev.id === defaultSiteEventId;
              return (
                <div
                  key={ev.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.85rem',
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    border: isFeatured
                      ? '1px solid var(--accent-primary)'
                      : '1px solid var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface-elevated)',
                  }}
                >
                  <div style={{ minWidth: '220px', flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.98rem' }}>{ev.title}</strong>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {ev.id}
                      </span>
                      {ev.status === 'draft' && (
                        <span className="badge badge-partially-complete">
                          <Wrench size={11} />
                          <span>Draft</span>
                        </span>
                      )}
                      {ev.status === 'active' && (
                        <span className="badge badge-verified">Active</span>
                      )}
                      {ev.status === 'archived' && (
                        <span className="badge badge-locked">
                          {ev.isHiddenFromHome ? <EyeOff size={11} /> : <Archive size={11} />}
                          <span>{ev.isHiddenFromHome ? 'Archived · Hidden' : 'Archived'}</span>
                        </span>
                      )}
                      {ev.setupModeEnabled && ev.status !== 'draft' && (
                        <span className="badge badge-needs-action">Setup Mode</span>
                      )}
                      {ev.censorTilesBeforeEvent && (
                        <span className="badge badge-partially-complete">
                          <Lock size={11} />
                          <span>Censored</span>
                        </span>
                      )}
                      {isFeatured && (
                        <span className="badge" style={{ borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)' }}>
                          <Star size={11} />
                          <span>Featured</span>
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {ev.organizationName}
                      {ev.description ? ` — ${ev.description}` : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
                      onClick={() => onOpenStaffModal(ev)}
                    >
                      <Users size={14} />
                      <span>Manage Staff</span>
                    </button>

                    {!isFeatured && ev.status === 'active' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
                        disabled={!canManageSite}
                        onClick={() => void handleSetFeatured(ev.id, ev.title)}
                      >
                        <Star size={14} />
                        <span>Set Featured</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
                      onClick={() => {
                        switchEvent(ev.id);
                        setCurrentRoute('board', ev.id);
                      }}
                    >
                      <ExternalLink size={14} />
                      <span>Open</span>
                    </button>

                    {ev.status === 'draft' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{
                          padding: '0.38rem 0.7rem',
                          fontSize: '0.8rem',
                          color: 'var(--danger)',
                          borderColor: 'rgba(239, 68, 68, 0.35)',
                        }}
                        disabled={!canManageSite}
                        onClick={() => {
                          setDeleteTargetEvent(ev);
                          setDeleteConfirmText('');
                        }}
                      >
                        <Trash2 size={14} />
                        <span>Delete Draft</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ModalDialog
        isOpen={Boolean(deleteTargetEvent)}
        onClose={() => setDeleteTargetEvent(null)}
        maxWidth="480px"
        title={
          <>
            <Trash2 size={18} color="var(--danger)" />
            <span>Delete Draft Event</span>
          </>
        }
        subtitle="This permanently deletes the draft event, its config, board, members, teams, progress, and submissions."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Type <strong>{deleteTargetEvent?.id}</strong> to confirm permanent deletion of{' '}
            <strong>{deleteTargetEvent?.title}</strong>.
          </p>
          <input
            type="text"
            className="input"
            placeholder={deleteTargetEvent?.id}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeleteTargetEvent(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }}
              disabled={isDeleting || deleteConfirmText.trim() !== deleteTargetEvent?.id}
              onClick={() => void handleConfirmDeleteDraft()}
            >
              {isDeleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
