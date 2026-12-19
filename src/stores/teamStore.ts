import { create } from 'zustand';
import type { TeamDefinition, TeamProgress } from '../types';
import {
  subscribeAllTeams,
  subscribeAllTeamProgress,
  getAllTeams,
  getAllTeamProgress,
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
  loadTeamsData: (eventId?: string) => Promise<void>;
  subscribeToTeams: (eventId?: string) => () => void;
  clearTeams: () => void;
}

export const useTeamStore = create<TeamState>((set, get) => ({
  teams: {},
  teamProgress: {},
  selectedTeamId: null,
  isLoading: false,
  error: null,

  setSelectedTeamId: (selectedTeamId) => set({ selectedTeamId }),

  clearTeams: () => set({ teams: {}, teamProgress: {}, selectedTeamId: null }),

  loadTeamsData: async (eventId = 'default') => {
    set({ isLoading: true, error: null });
    log.debug(`Loading teams and progress for [${eventId}]...`);
    try {
      const [teamsList, progressList] = await Promise.all([
        getAllTeams(eventId),
        getAllTeamProgress(eventId),
      ]);

      const teamsMap: Record<string, TeamDefinition> = {};
      teamsList.forEach((t) => {
        teamsMap[t.id] = t;
      });

      const progressMap: Record<string, TeamProgress> = {};
      progressList.forEach((p) => {
        progressMap[p.teamId] = p;
      });

      const teamIds = Object.keys(teamsMap);
      set({
        teams: teamsMap,
        teamProgress: progressMap,
        selectedTeamId:
          get().selectedTeamId && teamsMap[get().selectedTeamId!]
            ? get().selectedTeamId
            : teamIds[0] || null,
        isLoading: false,
      });
    } catch (err: any) {
      log.warn('Could not fetch teams from Firestore:', err);
      set({
        teams: {},
        teamProgress: {},
        selectedTeamId: null,
        isLoading: false,
      });
    }
  },

  subscribeToTeams: (eventId = 'default') => {
    log.debug(`Subscribing to teams and progress for [${eventId}]...`);
    set({ teams: {}, teamProgress: {}, selectedTeamId: null });

    const unsubTeams = subscribeAllTeams(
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
