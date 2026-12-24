import { create } from 'zustand';
import type { TeamDefinition, TeamProgress } from '../types';
import {
  subscribeTeams,
  subscribeAllTeamProgress,
} from '../services/firestore';
import { createLogger } from '../utils/logger';

const log = createLogger('Teams');

interface TeamState {
  teams: Record<string, TeamDefinition>;
  teamProgress: Record<string, TeamProgress>;
  selectedTeamId: string | null;
  isLoading: boolean;
  error: string | null;

  setSelectedTeamId: (teamId: string | null) => void;
  subscribeToTeams: (eventId?: string) => () => void;
}

export const useTeamStore = create<TeamState>((set, get) => ({
  teams: {},
  teamProgress: {},
  selectedTeamId: null,
  isLoading: false,
  error: null,

  setSelectedTeamId: (selectedTeamId) => set({ selectedTeamId }),

  subscribeToTeams: (eventId = 'default') => {
    log.debug(`Subscribing to teams and progress for [${eventId}]...`);
    set({ teams: {}, teamProgress: {}, selectedTeamId: null });

    const unsubTeams = subscribeTeams(
      eventId,
      (teamsList: TeamDefinition[]) => {
        const teamsMap: Record<string, TeamDefinition> = {};
        teamsList.forEach((t: TeamDefinition) => {
          teamsMap[t.id] = t;
        });
        const teamIds = Object.keys(teamsMap);
        log.debug(`Teams snapshot updated: ${teamIds.length} teams`);
        set({
          teams: teamsMap,
          selectedTeamId:
            get().selectedTeamId && teamsMap[get().selectedTeamId!]
              ? get().selectedTeamId
              : teamIds[0] || null,
        });
      },
      (err: Error) => log.warn('Teams subscription error:', err)
    );

    const unsubProgress = subscribeAllTeamProgress(
      eventId,
      (progressList: TeamProgress[]) => {
        const progressMap: Record<string, TeamProgress> = {};
        progressList.forEach((p: TeamProgress) => {
          progressMap[p.teamId] = p;
        });
        log.debug(`Team progress snapshot updated: ${Object.keys(progressMap).length} progress docs`);
        set({ teamProgress: progressMap });
      },
      (err: Error) => log.warn('Progress subscription error:', err)
    );

    return () => {
      log.debug(`Cleaning up teams subscriptions for [${eventId}]`);
      unsubTeams();
      unsubProgress();
    };
  },
}));
