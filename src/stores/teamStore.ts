import { create } from 'zustand';
import type {
  ScoreAdjustment,
  TeamAccessDoc,
  TeamDefinition,
  TeamProgress,
} from '../types';
import type { EventSessionGateway } from '../domain/eventSession';
import { firestoreEventSessionGateway } from '../services/firestore/eventSession';
import { createLogger } from '../utils/logger';

const log = createLogger('Teams');

export type TeamProgressScope = 'all' | 'own_team' | 'none';

export interface SubscribeTeamsOptions {
  progressScope?: TeamProgressScope;
  ownTeamId?: string | null;
}

export interface SubscribeAdjustmentsOptions {
  scope: TeamProgressScope;
  ownTeamId?: string | null;
}

export interface TeamState {
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  adjustments: ScoreAdjustment[];
  teamAccessByTeam: Record<string, TeamAccessDoc>;
  selectedTeamId: string | null;
  isLoading: boolean;
  error: string | null;

  setSelectedTeamId: (teamId: string | null) => void;
  subscribeTeamsList: (eventId?: string) => () => void;
  subscribeTeamProgress: (
    eventId?: string,
    options?: SubscribeTeamsOptions
  ) => () => void;
  subscribeEventAdjustments: (
    eventId: string,
    options: SubscribeAdjustmentsOptions
  ) => () => void;
  ensureTeamAccessSubscription: (eventId: string, teamId: string) => void;
  clearTeamAccessSubscriptions: () => void;
  subscribeToTeams: (eventId?: string, options?: SubscribeTeamsOptions) => () => void;
}

export function createTeamStore(gateway: EventSessionGateway) {
  let teamsListGeneration = 0;
  let progressGeneration = 0;
  let adjustmentsGeneration = 0;
  let teamAccessGeneration = 0;
  let activeTeamAccessEventId: string | null = null;
  const teamAccessUnsubs = new Map<string, () => void>();

  const teardownTeamAccessListeners = () => {
    teamAccessGeneration += 1;
    activeTeamAccessEventId = null;
    for (const unsub of teamAccessUnsubs.values()) {
      unsub();
    }
    teamAccessUnsubs.clear();
  };

  return create<TeamState>((set, get) => ({
    teams: {},
    teamProgress: {},
    adjustments: [],
    teamAccessByTeam: {},
    selectedTeamId: null,
    isLoading: false,
    error: null,

    setSelectedTeamId: (selectedTeamId) => set({ selectedTeamId }),

    subscribeTeamsList: (eventId = 'default') => {
      const gen = ++teamsListGeneration;
      if (activeTeamAccessEventId && activeTeamAccessEventId !== eventId) {
        teardownTeamAccessListeners();
        set({ teamAccessByTeam: {} });
      }
      log.debug(`Subscribing to teams list for [${eventId}]...`);
      set({ teams: {}, selectedTeamId: null, error: null });

      const unsubTeams = gateway.subscribeTeams(
        eventId,
        (teamsList: TeamDefinition[]) => {
          if (gen !== teamsListGeneration) return;
          const teamsMap: Record<string, TeamDefinition> = {};
          teamsList.forEach((t: TeamDefinition) => {
            teamsMap[t.id] = t;
          });
          const teamIds = Object.keys(teamsMap);
          log.debug(`Teams snapshot updated: ${teamIds.length} teams`);
          const currentSelected = get().selectedTeamId;
          set({
            teams: teamsMap,
            selectedTeamId:
              currentSelected && teamsMap[currentSelected]
                ? currentSelected
                : teamIds[0] || null,
          });
        },
        (err: Error) => {
          if (gen !== teamsListGeneration) return;
          log.warn('Teams subscription error:', err);
          set({ error: err.message });
        }
      );

      return () => {
        log.debug(`Cleaning up teams list subscription for [${eventId}]`);
        if (gen === teamsListGeneration) {
          teamsListGeneration += 1;
        }
        unsubTeams();
      };
    },

    subscribeTeamProgress: (eventId = 'default', options?: SubscribeTeamsOptions) => {
      const gen = ++progressGeneration;
      const progressScope: TeamProgressScope = options?.progressScope ?? 'all';
      const ownTeamId = options?.ownTeamId ?? null;
      log.debug(`Subscribing to team progress (${progressScope}) for [${eventId}]...`);
      set({ teamProgress: {} });

      let unsubProgress: () => void = () => {};
      if (progressScope === 'all') {
        unsubProgress = gateway.subscribeAllTeamProgress(
          eventId,
          (progressList: TeamProgress[]) => {
            if (gen !== progressGeneration) return;
            const progressMap: Record<string, TeamProgress> = {};
            progressList.forEach((p: TeamProgress) => {
              progressMap[p.teamId] = p;
            });
            log.debug(
              `Team progress snapshot updated: ${Object.keys(progressMap).length} progress docs`
            );
            set({ teamProgress: progressMap });
          },
          (err: Error) => {
            if (gen !== progressGeneration) return;
            log.warn('Progress subscription error:', err);
            set({ error: err.message });
          }
        );
      } else if (
        progressScope === 'own_team' &&
        ownTeamId &&
        gateway.subscribeTeamProgressDoc
      ) {
        unsubProgress = gateway.subscribeTeamProgressDoc(
          eventId,
          ownTeamId,
          (doc: TeamProgress | null) => {
            if (gen !== progressGeneration) return;
            log.debug(
              `Own-team progress snapshot updated [${ownTeamId}]: exists=${Boolean(doc)}`
            );
            set({ teamProgress: doc ? { [doc.teamId]: doc } : {} });
          },
          (err: Error) => {
            if (gen !== progressGeneration) return;
            log.warn('Progress subscription error:', err);
            set({ error: err.message });
          }
        );
      }

      return () => {
        log.debug(`Cleaning up team progress subscription for [${eventId}]`);
        if (gen === progressGeneration) {
          progressGeneration += 1;
        }
        unsubProgress();
      };
    },

    subscribeEventAdjustments: (eventId, options) => {
      const gen = ++adjustmentsGeneration;
      const { scope, ownTeamId = null } = options;

      if (scope === 'none' || (scope === 'own_team' && !ownTeamId) || !gateway.subscribeAdjustments) {
        set({ adjustments: [] });
        return () => {
          if (gen === adjustmentsGeneration) {
            adjustmentsGeneration += 1;
          }
        };
      }

      const teamIdFilter = scope === 'own_team' ? ownTeamId : null;
      log.debug(
        `Subscribing to adjustments (${scope}${teamIdFilter ? `:${teamIdFilter}` : ''}) for [${eventId}]...`
      );
      set({ adjustments: [] });

      const unsub = gateway.subscribeAdjustments(
        eventId,
        teamIdFilter,
        (items) => {
          if (gen !== adjustmentsGeneration) return;
          set({ adjustments: items });
        },
        (err) => {
          if (gen !== adjustmentsGeneration) return;
          log.warn(`Adjustments subscription error [${eventId}]:`, err);
          set({ adjustments: [] });
        }
      );

      return () => {
        log.debug(`Cleaning up adjustments subscription for [${eventId}]`);
        if (gen === adjustmentsGeneration) {
          adjustmentsGeneration += 1;
        }
        unsub();
      };
    },

    ensureTeamAccessSubscription: (eventId, teamId) => {
      if (!eventId || !teamId || !gateway.subscribeTeamAccess) return;
      if (activeTeamAccessEventId && activeTeamAccessEventId !== eventId) {
        teardownTeamAccessListeners();
        set({ teamAccessByTeam: {} });
      }
      activeTeamAccessEventId = eventId;
      const cacheKey = `${eventId}::${teamId}`;
      if (teamAccessUnsubs.has(cacheKey)) return;
      const gen = teamAccessGeneration;

      const unsub = gateway.subscribeTeamAccess(
        eventId,
        teamId,
        (doc) => {
          if (gen !== teamAccessGeneration || activeTeamAccessEventId !== eventId) return;
          set((state) => {
            if (doc) {
              return {
                teamAccessByTeam: {
                  ...state.teamAccessByTeam,
                  [teamId]: doc,
                },
              };
            }
            if (!(teamId in state.teamAccessByTeam)) return state;
            const next = { ...state.teamAccessByTeam };
            delete next[teamId];
            return { teamAccessByTeam: next };
          });
        },
        (err) => {
          if (gen !== teamAccessGeneration || activeTeamAccessEventId !== eventId) return;
          log.warn(`teamAccess [${eventId}/${teamId}] unavailable:`, err);
          const unsubCurrent = teamAccessUnsubs.get(cacheKey);
          if (unsubCurrent) {
            unsubCurrent();
            teamAccessUnsubs.delete(cacheKey);
          }
        }
      );

      teamAccessUnsubs.set(cacheKey, unsub);
    },

    clearTeamAccessSubscriptions: () => {
      teardownTeamAccessListeners();
      if (Object.keys(get().teamAccessByTeam).length > 0) {
        set({ teamAccessByTeam: {} });
      }
    },

    subscribeToTeams: (eventId = 'default', options?: SubscribeTeamsOptions) => {
      const unsubTeams = get().subscribeTeamsList(eventId);
      const unsubProgress = get().subscribeTeamProgress(eventId, options);
      return () => {
        unsubTeams();
        unsubProgress();
      };
    },
  }));
}

export const useTeamStore = createTeamStore(firestoreEventSessionGateway);
