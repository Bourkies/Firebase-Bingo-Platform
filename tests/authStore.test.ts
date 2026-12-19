import { describe, it, expect, beforeEach } from 'vitest';
import { useAuthStore } from '../src/stores/authStore';
import { isSiteAdmin, isEventAdmin, isEventMod, isEventCaptain } from '../src/types/user';

describe('AuthStore & Multi-Event Persona System', () => {
  beforeEach(async () => {
    await useAuthStore.getState().setMockPersona('spectator');
  });

  it('initializes in spectator state when set to spectator', () => {
    const state = useAuthStore.getState();
    expect(state.userProfile).toBeNull();
    expect(state.eventMember).toBeNull();
    expect(isSiteAdmin(state.userProfile)).toBe(false);
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventCaptain(state.userProfile, state.eventMember)).toBe(false);
  });

  it('switches to Site Admin persona with god_view mode', async () => {
    await useAuthStore.getState().setMockPersona('site_admin', 'ev_test');
    const state = useAuthStore.getState();

    expect(state.userProfile?.displayName).toBe('Zezima');
    expect(state.privilegedViewMode).toBe('god_view');
    expect(isSiteAdmin(state.userProfile)).toBe(true);
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(true);
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(true);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_saradomin')).toBe(true);
  });

  it('switches to Event Admin persona (non-site-admin) for active event', async () => {
    await useAuthStore.getState().setMockPersona('event_admin', 'ev_test');
    const state = useAuthStore.getState();

    expect(isSiteAdmin(state.userProfile)).toBe(false);
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(true);
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(true);
  });

  it('switches to Event Mod persona with mod role verification', async () => {
    await useAuthStore.getState().setMockPersona('event_mod', 'ev_test');
    const state = useAuthStore.getState();

    expect(isSiteAdmin(state.userProfile)).toBe(false);
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(true);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_zamorak')).toBe(false);
  });

  it('switches to Team Captain persona and enforces team boundary', async () => {
    await useAuthStore.getState().setMockPersona('captain_zamorak', 'ev_test');
    const state = useAuthStore.getState();

    expect(state.eventMember?.teamId).toBe('team_zamorak');
    expect(isEventAdmin(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_zamorak')).toBe(true);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_saradomin')).toBe(false);
  });

  it('switches to Player persona and fails privileged role checks', async () => {
    await useAuthStore.getState().setMockPersona('player_zamorak', 'ev_test');
    const state = useAuthStore.getState();

    expect(state.eventMember?.teamId).toBe('team_zamorak');
    expect(isEventMod(state.userProfile, state.eventMember)).toBe(false);
    expect(isEventCaptain(state.userProfile, state.eventMember, 'team_zamorak')).toBe(false);
  });

  it('toggles privileged view mode between competitor and god_view', async () => {
    await useAuthStore.getState().setMockPersona('site_admin', 'ev_test');
    expect(useAuthStore.getState().privilegedViewMode).toBe('god_view');

    await useAuthStore.getState().togglePrivilegedViewMode();
    expect(useAuthStore.getState().privilegedViewMode).toBe('competitor');

    await useAuthStore.getState().togglePrivilegedViewMode();
    expect(useAuthStore.getState().privilegedViewMode).toBe('god_view');
  });

  it('updates userDisplayNameOverride and respects name lock', async () => {
    await useAuthStore.getState().setMockPersona('player_zamorak', 'ev_test');
    await useAuthStore.getState().updateDisplayName('NewDisplayNameRS', 'ev_test');

    const state = useAuthStore.getState();
    expect(state.userProfile?.userDisplayNameOverride).toBe('NewDisplayNameRS');
    expect(state.userProfile?.displayName).toBe('NewDisplayNameRS');
    expect(state.userProfile?.hasSetDisplayName).toBe(true);
  });
});
