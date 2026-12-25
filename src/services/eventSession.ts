import type { EventSessionGateway } from '../domain/eventSession';
import {
  subscribeAppRegistry,
  subscribeBoardTiles,
  subscribeEventConfig,
  subscribeEventPrivateConfig,
  subscribeEvents,
  subscribeTeams,
  subscribeAllTeamProgress,
} from './firestore';

export const firestoreEventSessionGateway: EventSessionGateway = {
  subscribeAppRegistry(onUpdate, onError) {
    return subscribeAppRegistry(onUpdate, onError);
  },

  subscribeEvents(onUpdate, onError) {
    return subscribeEvents(onUpdate, onError);
  },

  subscribeEventConfig(eventId, onUpdate, onError) {
    return subscribeEventConfig(eventId, onUpdate, onError);
  },

  subscribeEventPrivateConfig(eventId, onUpdate, onError) {
    return subscribeEventPrivateConfig(eventId, onUpdate, onError);
  },

  subscribeBoardTiles(eventId, onUpdate, onError) {
    return subscribeBoardTiles(eventId, onUpdate, onError);
  },

  subscribeTeams(eventId, onUpdate, onError) {
    return subscribeTeams(eventId, onUpdate, onError);
  },

  subscribeAllTeamProgress(eventId, onUpdate, onError) {
    return subscribeAllTeamProgress(eventId, onUpdate, onError);
  },
};
