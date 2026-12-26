import { create } from 'zustand';
import type { TeamDefinition, TeamProgress } from '../types';
import type { EventSessionGateway } from '../domain/eventSession';
import { firestoreEventSessionGateway } from '../services/firestore/eventSession';
import { createLogger } from '../utils/logger';

const log = createLogger('Teams');

export type TeamProgressScope = 'all' | 'own_team' | 'none';

export interface SubscribeTeamsOptions {
  progressScope?: TeamProgressScope;
  ownTeamId?: string | null;
}

export interface TeamState {
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  selectedTeamId: string | null;
  isLoading: boolean;
  error: string | null;

  setSelectedTeamId: (teamId: string | null) => void;
  subscribeToTeams: (eventId?: string, options?: SubscribeTeamsOptions) => () => void;
}

export function createTeamStore(gateway: EventSessionGateway) {
  let teamGeneration = 0;

  return create<TeamState>((set, get) => ({
    teams: {},
    teamProgress: {},
    selectedTeamId: null,
    isLoading: false,
    error: null,

    setSelectedTeamId: (selectedTeamId) => set({ selectedTeamId }),

    subscribeToTeams: (eventId = 'default', options?: SubscribeTeamsOptions) => {
      const gen = ++teamGeneration;
      const progressScope: TeamProgressScope = options?.progressScope ?? 'all';
      const ownTeamId = options?.ownTeamId ?? null;
      log.debug(`Subscribing to teams and progress (${progressScope}) for [${eventId}]...`);
      set({ teams: {}, teamProgress: {}, selectedTeamId: null, error: null });

      const unsubTeams = gateway.subscribeTeams(
        eventId,
        (teamsList: TeamDefinition[]) => {
          if (gen !== teamGeneration) return;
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
          if (gen !== teamGeneration) return;
          log.warn('Teams subscription error:', err);
          set({ error: err.message });
        }
      );

      let unsubProgress: () => void = () => {};
      if (progressScope === 'all') {
        unsubProgress = gateway.subscribeAllTeamProgress(
          eventId,
          (progressList: TeamProgress[]) => {
            if (gen !== teamGeneration) return;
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
            if (gen !== teamGeneration) return;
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
            if (gen !== teamGeneration) return;
            log.debug(
              `Own-team progress snapshot updated [${ownTeamId}]: exists=${Boolean(doc)}`
            );
            set({ teamProgress: doc ? { [doc.teamId]: doc } : {} });
          },
          (err: Error) => {
            if (gen !== teamGeneration) return;
            log.warn('Progress subscription error:', err);
            set({ error: err.message });
          }
        );
      }

      return () => {
        log.debug(`Cleaning up teams subscriptions for [${eventId}]`);
        if (gen === teamGeneration) {
          teamGeneration += 1;
        }
        unsubTeams();
        unsubProgress();
      };
    },
  }));
}

export const useTeamStore = createTeamStore(firestoreEventSessionGateway);
