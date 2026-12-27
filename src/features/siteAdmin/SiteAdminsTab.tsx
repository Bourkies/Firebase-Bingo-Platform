import React, { useMemo, useState } from 'react';
import { UserPlus, Search } from 'lucide-react';
import { preRegisterUser, setUserSiteAdmin } from '@/services/firestore/eventLifecycle';
import { useUIStore } from '@/stores/uiStore';
import { useUsersStore } from '@/stores/usersStore';
import { isValidDiscordSnowflake, type UserProfile } from '@/types';

interface SiteAdminsTabProps {
  actorUid: string | null;
  defaultSiteEventId: string;
  nonLegacyUsers: UserProfile[];
  canManageSite: boolean;
  canToggleSiteAdmin: (targetUser: Pick<UserProfile, 'uid' | 'isLegacyAccount'>) => boolean;
}

export const SiteAdminsTab: React.FC<SiteAdminsTabProps> = ({
  actorUid,
  defaultSiteEventId,
  nonLegacyUsers,
  canManageSite,
  canToggleSiteAdmin,
}) => {
  const addToast = useUIStore((s) => s.addToast);
  const upsertUser = useUsersStore((s) => s.upsertUser);
  const patchUser = useUsersStore((s) => s.patchUser);

  const [adminSearch, setAdminSearch] = useState('');
  const [preRegSiteAdminId, setPreRegSiteAdminId] = useState('');
  const [isPromotingSiteAdmin, setIsPromotingSiteAdmin] = useState(false);

  const filteredSiteAdminUsers = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return nonLegacyUsers;
    return nonLegacyUsers.filter((u) =>
      `${u.displayName} ${u.discordId} ${u.discordUsername || ''}`.toLowerCase().includes(q)
    );
  }, [nonLegacyUsers, adminSearch]);

  const handlePreRegisterSiteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSite) return;
    const cleanId = preRegSiteAdminId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Discord ID',
        message: 'Discord snowflake must be 17–20 digits.',
      });
      return;
    }

    setIsPromotingSiteAdmin(true);
    try {
      const created = await preRegisterUser({
        discordId: cleanId,
        createdForEventId: defaultSiteEventId || 'default',
        isSiteAdmin: true,
      });
      upsertUser(created);
      setPreRegSiteAdminId('');
      addToast({
        type: 'success',
        title: 'Site Admin Added',
        message: `Discord ID ${cleanId} now has global Site Admin access.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed',
        message: err instanceof Error ? err.message : 'Unable to grant Site Admin.',
      });
    } finally {
      setIsPromotingSiteAdmin(false);
    }
  };

  const handleToggleSiteAdmin = async (targetUser: UserProfile, nextValue: boolean) => {
    if (!actorUid || !canToggleSiteAdmin(targetUser)) return;
    try {
      await setUserSiteAdmin({
        actorUid,
        targetUser,
        isSiteAdmin: nextValue,
      });
      patchUser(targetUser.uid, { isSiteAdmin: nextValue });
      addToast({
        type: 'success',
        title: 'Site Admin Updated',
        message: `${targetUser.displayName} is ${nextValue ? 'now a Site Admin' : 'no longer a Site Admin'}.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update Site Admin status.',
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <form
        className="card"
        onSubmit={(e) => void handlePreRegisterSiteAdmin(e)}
        style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}
      >
        <div style={{ flex: '1 1 240px' }}>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Grant Site Admin by Discord ID (Pre-Register or Existing)
          </label>
          <input
            type="text"
            className="input"
            disabled={!canManageSite}
            placeholder="17–20 digit Discord snowflake"
            value={preRegSiteAdminId}
            onChange={(e) => setPreRegSiteAdminId(e.target.value)}
            required
          />
        </div>
        <button type="submit" className="btn btn-primary" disabled={!canManageSite || isPromotingSiteAdmin}>
          <UserPlus size={15} />
          <span>{isPromotingSiteAdmin ? 'Granting...' : 'Grant Site Admin'}</span>
        </button>
      </form>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Global Site Admin Permissions</h2>
          <div style={{ position: 'relative', width: '260px' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search users..."
              value={adminSearch}
              onChange={(e) => setAdminSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="table-scroll-region" role="region" tabIndex={0}>
          <table className="sortable-table">
            <thead>
              <tr>
                <th scope="col">User</th>
                <th scope="col">Discord ID</th>
                <th scope="col">Status</th>
                <th scope="col">Site Admin</th>
              </tr>
            </thead>
            <tbody>
              {filteredSiteAdminUsers.map((u) => {
                const isSelf = u.uid === actorUid;
                const toggleAllowed = canToggleSiteAdmin(u);
                return (
                  <tr key={u.uid}>
                    <td style={{ fontWeight: 600 }}>{u.displayName}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {u.discordId}
                    </td>
                    <td>
                      {u.hasLoggedIn ? (
                        <span className="badge badge-verified">Discord Linked</span>
                      ) : (
                        <span className="badge badge-partially-complete">Pre-Join</span>
                      )}
                    </td>
                    <td>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: toggleAllowed ? 'pointer' : 'not-allowed' }}>
                        <input
                          type="checkbox"
                          checked={u.isSiteAdmin}
                          disabled={!toggleAllowed}
                          title={isSelf ? 'Cannot remove your own Site Admin status' : 'Toggle Site Admin'}
                          onChange={(e) => void handleToggleSiteAdmin(u, e.target.checked)}
                        />
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                          {isSelf ? 'You (locked)' : u.isSiteAdmin ? 'Enabled' : 'Disabled'}
                        </span>
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
