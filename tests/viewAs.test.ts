import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PREVIEW_READ_ONLY_TOAST,
  VIEW_AS_COMPACT_EVENT_STATE_OPTIONS,
  VIEW_AS_EVENT_STATE_OPTIONS,
  VIEW_AS_ROLE_OPTIONS,
  applyViewAsUpdate,
  createPreviewWriteGuard,
  createViewAsSession,
  normalizeViewAsSelection,
  resolveDefaultViewAsEventState,
  resolveDefaultViewAsSelection,
  resolveViewAsExitRoute,
  resolveViewAsLifecycleAction,
  type ViewAsSession,
} from '../src/domain/viewAs';
import { useUIStore } from '../src/stores/uiStore';

describe('viewAs domain module', () => {
  it('exposes canonical option lists for roles and event states', () => {
    expect(VIEW_AS_ROLE_OPTIONS.map((o) => o.value)).toEqual([
      'spectator',
      'player',
      'captain',
      'event_mod',
    ]);
    expect(VIEW_AS_EVENT_STATE_OPTIONS.map((o) => o.value)).toEqual([
      'current',
      'simulate_live',
      'simulate_censored',
    ]);
    expect(VIEW_AS_COMPACT_EVENT_STATE_OPTIONS.map((o) => o.value)).toEqual([
      'current',
      'simulate_live',
      'simulate_censored',
    ]);
  });

  describe('resolveDefaultViewAsEventState', () => {
    it('defaults to simulate_live for draft events or setup mode', () => {
      expect(
        resolveDefaultViewAsEventState({ eventStatus: 'draft', setupModeEnabled: false })
      ).toBe('simulate_live');
      expect(
        resolveDefaultViewAsEventState({ eventStatus: 'active', setupModeEnabled: true })
      ).toBe('simulate_live');
      expect(
        resolveDefaultViewAsEventState({ eventStatus: 'draft', setupModeEnabled: true })
      ).toBe('simulate_live');
    });

    it('defaults to current for live or archived events without setup mode', () => {
      expect(
        resolveDefaultViewAsEventState({ eventStatus: 'active', setupModeEnabled: false })
      ).toBe('current');
      expect(
        resolveDefaultViewAsEventState({ eventStatus: 'archived', setupModeEnabled: false })
      ).toBe('current');
      expect(
        resolveDefaultViewAsEventState({ eventStatus: null, setupModeEnabled: false })
      ).toBe('current');
    });
  });

  describe('normalizeViewAsSelection', () => {
    it('always clears teamId for spectator regardless of team list', () => {
      expect(
        normalizeViewAsSelection(
          { role: 'spectator', teamId: 'team_a', eventState: 'current' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'spectator', teamId: null, eventState: 'current' });

      expect(
        normalizeViewAsSelection({
          role: 'spectator',
          teamId: 'team_a',
          eventState: 'simulate_live',
        })
      ).toEqual({ role: 'spectator', teamId: null, eventState: 'simulate_live' });
    });

    it('drops unknown teamId only when availableTeamIds is non-empty and auto-selects first team for captain', () => {
      expect(
        normalizeViewAsSelection(
          { role: 'player', teamId: 'missing', eventState: 'current' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'player', teamId: null, eventState: 'current' });

      expect(
        normalizeViewAsSelection(
          { role: 'captain', teamId: 'missing', eventState: 'current' },
          ['team_a', 'team_b']
        )
      ).toEqual({ role: 'captain', teamId: 'team_a', eventState: 'current' });

      expect(
        normalizeViewAsSelection(
          { role: 'captain', teamId: null, eventState: 'simulate_live' },
          []
        )
      ).toEqual({ role: 'captain', teamId: null, eventState: 'simulate_live' });

      expect(
        normalizeViewAsSelection({
          role: 'player',
          teamId: 'team_x',
          eventState: 'current',
        })
      ).toEqual({ role: 'player', teamId: 'team_x', eventState: 'current' });
    });
  });

  describe('resolveDefaultViewAsSelection', () => {
    it('defaults to player with preserved preferred team or first team and computed event state', () => {
      expect(
        resolveDefaultViewAsSelection({
          eventStatus: 'draft',
          setupModeEnabled: false,
          availableTeamIds: ['team_a', 'team_b'],
          preferredTeamId: 'team_b',
        })
      ).toEqual({ role: 'player', teamId: 'team_b', eventState: 'simulate_live' });

      expect(
        resolveDefaultViewAsSelection({
          eventStatus: 'active',
          setupModeEnabled: false,
          availableTeamIds: ['team_a', 'team_b'],
          preferredTeamId: 'stale_team',
        })
      ).toEqual({ role: 'player', teamId: 'team_a', eventState: 'current' });

      expect(
        resolveDefaultViewAsSelection({
          eventStatus: 'active',
          setupModeEnabled: false,
          availableTeamIds: [],
        })
      ).toEqual({ role: 'player', teamId: null, eventState: 'current' });

      expect(
        resolveDefaultViewAsSelection({
          eventStatus: 'active',
          setupModeEnabled: false,
          availableTeamIds: ['team_a'],
          role: 'spectator',
        })
      ).toEqual({ role: 'spectator', teamId: null, eventState: 'current' });
    });
  });

  describe('createViewAsSession & applyViewAsUpdate', () => {
    it('creates a normalized session', () => {
      const session = createViewAsSession({
        eventId: 'ev_1',
        returnRoute: 'setup',
        selection: { role: 'captain', teamId: null, eventState: 'simulate_live' },
        availableTeamIds: ['team_a', 'team_b'],
      });
      expect(session).toEqual({
        eventId: 'ev_1',
        returnRoute: 'setup',
        role: 'captain',
        teamId: 'team_a',
        eventState: 'simulate_live',
      });
    });

    it('updates and re-normalizes an existing session or returns null when inactive', () => {
      expect(applyViewAsUpdate(null, { role: 'player' }, ['team_a'])).toBeNull();

      const base: ViewAsSession = {
        eventId: 'ev_1',
        returnRoute: 'setup',
        role: 'player',
        teamId: 'team_b',
        eventState: 'current',
      };

      const asSpectator = applyViewAsUpdate(base, { role: 'spectator' }, ['team_a', 'team_b']);
      expect(asSpectator).toEqual({
        ...base,
        role: 'spectator',
        teamId: null,
      });

      const backToCaptain = applyViewAsUpdate(asSpectator, { role: 'captain' }, [
        'team_a',
        'team_b',
      ]);
      expect(backToCaptain).toEqual({
        ...base,
        role: 'captain',
        teamId: 'team_a',
      });

      const invalidTeam = applyViewAsUpdate(backToCaptain, { teamId: 'deleted' }, [
        'team_a',
        'team_b',
      ]);
      expect(invalidTeam?.teamId).toBe('team_a');

      const eventStateOnly = applyViewAsUpdate(
        base,
        { eventState: 'simulate_censored' },
        ['team_a', 'team_b']
      );
      expect(eventStateOnly).toEqual({
        ...base,
        eventState: 'simulate_censored',
      });
    });
  });

  describe('resolveViewAsExitRoute', () => {
    it('returns returnRoute only when non-null and different from currentRoute', () => {
      const session: ViewAsSession = {
        eventId: 'ev_1',
        returnRoute: 'setup',
        role: 'player',
        teamId: 'team_a',
        eventState: 'current',
      };
      expect(resolveViewAsExitRoute(session, 'board')).toBe('setup');
      expect(resolveViewAsExitRoute(session, 'setup')).toBeNull();
      expect(resolveViewAsExitRoute({ ...session, returnRoute: null }, 'board')).toBeNull();
      expect(resolveViewAsExitRoute(null, 'board')).toBeNull();
    });
  });

  describe('resolveViewAsLifecycleAction', () => {
    const baseSession: ViewAsSession = {
      eventId: 'ev_1',
      returnRoute: 'setup',
      role: 'player',
      teamId: 'team_a',
      eventState: 'current',
    };

    const playerNav = {
      designer: false,
      users: false,
      reviewQueue: false,
      teams: false,
    };

    it('returns none when viewAs is null', () => {
      expect(
        resolveViewAsLifecycleAction({
          viewAs: null,
          inEventView: true,
          activeEventId: 'ev_1',
          isEventLoaded: true,
          canUsePreview: true,
          isPreviewActive: false,
          currentRoute: 'board',
          nav: playerNav,
        })
      ).toEqual({ kind: 'none' });
    });

    it('clears preview when leaving event view, switching events, or losing permission once loaded', () => {
      expect(
        resolveViewAsLifecycleAction({
          viewAs: baseSession,
          inEventView: false,
          activeEventId: 'ev_1',
          isEventLoaded: true,
          canUsePreview: true,
          isPreviewActive: true,
          currentRoute: 'home',
          nav: playerNav,
        })
      ).toEqual({ kind: 'clear' });

      expect(
        resolveViewAsLifecycleAction({
          viewAs: baseSession,
          inEventView: true,
          activeEventId: 'ev_2',
          isEventLoaded: true,
          canUsePreview: true,
          isPreviewActive: true,
          currentRoute: 'board',
          nav: playerNav,
        })
      ).toEqual({ kind: 'clear' });

      expect(
        resolveViewAsLifecycleAction({
          viewAs: baseSession,
          inEventView: true,
          activeEventId: 'ev_1',
          isEventLoaded: true,
          canUsePreview: false,
          isPreviewActive: false,
          currentRoute: 'board',
          nav: playerNav,
        })
      ).toEqual({ kind: 'clear' });

      // While event is still loading, don't prematurely clear
      expect(
        resolveViewAsLifecycleAction({
          viewAs: baseSession,
          inEventView: true,
          activeEventId: 'ev_1',
          isEventLoaded: false,
          canUsePreview: false,
          isPreviewActive: false,
          currentRoute: 'board',
          nav: playerNav,
        })
      ).toEqual({ kind: 'none' });
    });

    it('redirects inaccessible staff routes to board while preview is active', () => {
      for (const route of ['setup', 'users', 'admin', 'teams'] as const) {
        expect(
          resolveViewAsLifecycleAction({
            viewAs: baseSession,
            inEventView: true,
            activeEventId: 'ev_1',
            isEventLoaded: true,
            canUsePreview: true,
            isPreviewActive: true,
            currentRoute: route,
            nav: playerNav,
          })
        ).toEqual({ kind: 'redirect', route: 'board' });
      }

      expect(
        resolveViewAsLifecycleAction({
          viewAs: baseSession,
          inEventView: true,
          activeEventId: 'ev_1',
          isEventLoaded: true,
          canUsePreview: true,
          isPreviewActive: true,
          currentRoute: 'admin',
          nav: { ...playerNav, reviewQueue: true },
        })
      ).toEqual({ kind: 'none' });

      expect(
        resolveViewAsLifecycleAction({
          viewAs: baseSession,
          inEventView: true,
          activeEventId: 'ev_1',
          isEventLoaded: true,
          canUsePreview: true,
          isPreviewActive: true,
          currentRoute: 'teams',
          nav: { ...playerNav, teams: true },
        })
      ).toEqual({ kind: 'none' });
    });
  });

  describe('createPreviewWriteGuard', () => {
    it('allows writes silently when not read-only and blocks with canonical toast when read-only', () => {
      const onBlocked = vi.fn();
      const allowGuard = createPreviewWriteGuard({ isReadOnly: false, onBlocked });
      expect(allowGuard()).toBe(false);
      expect(onBlocked).not.toHaveBeenCalled();

      const blockGuard = createPreviewWriteGuard({ isReadOnly: true, onBlocked });
      expect(blockGuard()).toBe(true);
      expect(onBlocked).toHaveBeenCalledTimes(1);
      expect(onBlocked).toHaveBeenCalledWith(PREVIEW_READ_ONLY_TOAST);
    });
  });

  describe('useUIStore View As actions', () => {
    beforeEach(() => {
      useUIStore.getState().clearViewAs();
    });

    it('normalizes startViewAs using optional availableTeamIds', () => {
      useUIStore.getState().startViewAs(
        {
          eventId: 'ev_1',
          returnRoute: 'setup',
          role: 'captain',
          teamId: null,
          eventState: 'simulate_live',
        },
        ['team_a', 'team_b']
      );
      expect(useUIStore.getState().viewAs).toEqual({
        eventId: 'ev_1',
        returnRoute: 'setup',
        role: 'captain',
        teamId: 'team_a',
        eventState: 'simulate_live',
      });

      useUIStore.getState().startViewAs(
        {
          eventId: 'ev_1',
          returnRoute: 'board',
          role: 'spectator',
          teamId: 'team_a',
          eventState: 'current',
        },
        ['team_a', 'team_b']
      );
      expect(useUIStore.getState().viewAs?.teamId).toBeNull();

      useUIStore.getState().startViewAs(
        {
          eventId: 'ev_1',
          returnRoute: 'board',
          role: 'player',
          teamId: 'missing',
          eventState: 'current',
        },
        ['team_a', 'team_b']
      );
      expect(useUIStore.getState().viewAs?.teamId).toBeNull();
    });

    it('normalizes updateViewAs and ignores updates while inactive', () => {
      useUIStore.getState().updateViewAs({ role: 'captain' }, ['team_a', 'team_b']);
      expect(useUIStore.getState().viewAs).toBeNull();

      useUIStore.getState().startViewAs(
        {
          eventId: 'ev_1',
          returnRoute: 'setup',
          role: 'spectator',
          teamId: null,
          eventState: 'current',
        },
        ['team_a', 'team_b']
      );

      useUIStore.getState().updateViewAs({ role: 'captain' }, ['team_a', 'team_b']);
      expect(useUIStore.getState().viewAs).toEqual({
        eventId: 'ev_1',
        returnRoute: 'setup',
        role: 'captain',
        teamId: 'team_a',
        eventState: 'current',
      });

      useUIStore.getState().updateViewAs({ role: 'spectator' }, ['team_a', 'team_b']);
      expect(useUIStore.getState().viewAs?.teamId).toBeNull();

      useUIStore.getState().clearViewAs();
      expect(useUIStore.getState().viewAs).toBeNull();
    });
  });
});
