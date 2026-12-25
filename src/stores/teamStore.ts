import { create } from 'zustand';
import type { TeamDefinition, TeamProgress } from '../types';
import type { EventSessionGateway } from '../domain/eventSession';
import { firestoreEventSessionGateway } from '../services/firestore/eventSession';
import { createLogger } from '../utils/logger';

const log = createLogger('Teams');

export interface TeamState {
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  selectedTeamId: string | null;
  isLoading: boolean;
  error: string | null;

  setSelectedTeamId: (teamId: string | null) => void;
  subscribeToTeams: (eventId?: string) => () => void;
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

    subscribeToTeams: (eventId = 'default') => {
      const gen = ++teamGeneration;
      log.debug(`Subscribing to teams and progress for [${eventId}]...`);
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

      const unsubProgress = gateway.subscribeAllTeamProgress(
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
