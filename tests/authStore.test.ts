import { describe, it, expect, beforeEach } from 'vitest';
import { useAuthStore, MOCK_PERSONAS } from '../src/stores/authStore';
import { isUserAdmin, isUserMod, isUserCaptain } from '../src/types/user';

describe('AuthStore & Persona System', () => {
  beforeEach(async () => {
    // Reset store to spectator before each test
    useAuthStore.getState().setMockPersona('spectator');
  });

  it('initializes in spectator state when set to spectator', () => {
    const state = useAuthStore.getState();
    expect(state.userProfile).toBeNull();
    expect(state.isMockAuth).toBe(false);
    expect(state.mockPersonaKey).toBeNull();
    expect(isUserAdmin(state.userProfile)).toBe(false);
    expect(isUserMod(state.userProfile)).toBe(false);
    expect(isUserCaptain(state.userProfile)).toBe(false);
  });

  it('switches to Admin persona with proper roles and god_view mode', () => {
    useAuthStore.getState().setMockPersona('admin');
    const state = useAuthStore.getState();

    expect(state.userProfile).toBeDefined();
    expect(state.userProfile?.username).toBe('AdminZezima');
    expect(state.isMockAuth).toBe(true);
    expect(state.mockPersonaKey).toBe('admin');
    expect(state.privilegedViewMode).toBe('god_view');

    expect(isUserAdmin(state.userProfile)).toBe(true);
    expect(isUserMod(state.userProfile)).toBe(true);
    // Admins can manage any captain scope
    expect(isUserCaptain(state.userProfile, 'team_a')).toBe(true);
    expect(isUserCaptain(state.userProfile, 'team_b')).toBe(true);
  });

  it('switches to Moderator persona with mod role verification', () => {
    useAuthStore.getState().setMockPersona('mod');
    const state = useAuthStore.getState();

    expect(state.userProfile?.username).toBe('ModGielinor');
    expect(isUserAdmin(state.userProfile)).toBe(false);
    expect(isUserMod(state.userProfile)).toBe(true);
    expect(isUserCaptain(state.userProfile, 'team_a')).toBe(false);
  });

  it('switches to Team Captain persona and enforces team boundary', () => {
    useAuthStore.getState().setMockPersona('captain_a');
    const state = useAuthStore.getState();

    expect(state.userProfile?.teamId).toBe('team_a');
    expect(isUserAdmin(state.userProfile)).toBe(false);
    expect(isUserMod(state.userProfile)).toBe(false);

    // Captain for team_a only
    expect(isUserCaptain(state.userProfile, 'team_a')).toBe(true);
    expect(isUserCaptain(state.userProfile, 'team_b')).toBe(false);
  });

  it('switches to Player persona and fails privileged role checks', () => {
    useAuthStore.getState().setMockPersona('player_a');
    const state = useAuthStore.getState();

    expect(state.userProfile?.teamId).toBe('team_a');
    expect(isUserAdmin(state.userProfile)).toBe(false);
    expect(isUserMod(state.userProfile)).toBe(false);
    expect(isUserCaptain(state.userProfile, 'team_a')).toBe(false);
  });

  it('toggles privileged view mode between competitor and god_view', async () => {
    useAuthStore.getState().setMockPersona('admin');
    expect(useAuthStore.getState().privilegedViewMode).toBe('god_view');

    await useAuthStore.getState().togglePrivilegedViewMode();
    expect(useAuthStore.getState().privilegedViewMode).toBe('competitor');

    await useAuthStore.getState().togglePrivilegedViewMode();
    expect(useAuthStore.getState().privilegedViewMode).toBe('god_view');
  });

  it('updates display name correctly', async () => {
    useAuthStore.getState().setMockPersona('player_a');
    await useAuthStore.getState().updateDisplayName('NewDisplayNameRS');

    const state = useAuthStore.getState();
    expect(state.userProfile?.displayName).toBe('NewDisplayNameRS');
    expect(state.userProfile?.hasSetDisplayName).toBe(true);
  });

  it('clears state on logout', async () => {
    useAuthStore.getState().setMockPersona('admin');
    expect(useAuthStore.getState().userProfile).not.toBeNull();

    await useAuthStore.getState().logout();
    const state = useAuthStore.getState();
    expect(state.userProfile).toBeNull();
    expect(state.isMockAuth).toBe(false);
    expect(state.mockPersonaKey).toBeNull();
  });
});
