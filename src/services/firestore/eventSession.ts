import type { EventSessionGateway } from '../../domain/eventSession';
import {
  appRegistryDocRef,
  boardActivityDocRef,
  boardDocRef,
  boardTilesDocRef,
  eventConfigDocRef,
  eventPrivateConfigDocRef,
  eventsCollectionRef,
  standingsSummaryDocRef,
  teamAccessDocRef,
  teamProgressCollectionRef,
  teamProgressDocRef,
  teamsCollectionRef,
} from '../converters';
import { subscribeAdjustments } from './adjustments';
import { log, observeDoc, observeQuery } from './shared';

export const firestoreEventSessionGateway: EventSessionGateway = {
  subscribeAppRegistry(onUpdate, onError) {
    return observeDoc(appRegistryDocRef(), onUpdate, {
      onError,
      errorMessage: 'Error listening to app registry:',
    });
  },

  subscribeEvents(onUpdate, onError) {
    return observeQuery(
      eventsCollectionRef(),
      (snap) =>
        snap.docs
          .map((d) => d.data())
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
      onUpdate,
      {
        onError,
        errorMessage: 'Error listening to events list:',
      }
    );
  },

  subscribeEventConfig(eventId, onUpdate, onError) {
    log.debug(`Subscribing to event config [${eventId}]...`);
    return observeDoc(eventConfigDocRef(eventId), onUpdate, {
      onError,
      errorMessage: 'Error listening to event config:',
      onSnapshot: (snap) => {
        log.debug(
          `Event config snapshot [${eventId}] exists: ${snap.exists()}, fromCache: ${snap.metadata.fromCache}`
        );
      },
    });
  },

  subscribeEventPrivateConfig(eventId, onUpdate, onError) {
    return observeDoc(eventPrivateConfigDocRef(eventId), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Private config listener error [${eventId}]:`,
    });
  },

  subscribeBoardTiles(eventId, onUpdate, onError) {
    log.debug(`Subscribing to board tiles [${eventId}]...`);
    return observeDoc(boardTilesDocRef(eventId), onUpdate, {
      onError,
      errorMessage: 'Error listening to board tiles:',
      onSnapshot: (snap) => {
        const tileCount = snap.exists() ? Object.keys(snap.data()?.tiles || {}).length : 0;
        log.debug(
          `Board tiles snapshot [${eventId}] exists: ${snap.exists()}, count: ${tileCount}, fromCache: ${snap.metadata.fromCache}`
        );
      },
    });
  },

  subscribeTeams(eventId, onUpdate, onError) {
    return observeQuery(
      teamsCollectionRef(eventId),
      (snap) => snap.docs.map((d) => d.data()),
      onUpdate,
      {
        onError,
        errorMessage: 'Error listening to teams list:',
      }
    );
  },

  subscribeAllTeamProgress(eventId, onUpdate, onError) {
    return observeQuery(
      teamProgressCollectionRef(eventId),
      (snap) => snap.docs.map((d) => d.data()),
      onUpdate,
      {
        onError,
        errorMessage: 'Error listening to team progress collection:',
      }
    );
  },

  subscribeTeamProgressDoc(eventId, teamId, onUpdate, onError) {
    return observeDoc(teamProgressDocRef(eventId, teamId), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Error listening to team progress [${eventId}/${teamId}]:`,
    });
  },

  subscribeBoardDoc(eventId, boardId, onUpdate, onError) {
    return observeDoc(boardDocRef(eventId, boardId), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Error listening to board [${eventId}/${boardId}]:`,
    });
  },

  subscribeTeamAccess(eventId, teamId, onUpdate, onError) {
    return observeDoc(teamAccessDocRef(eventId, teamId), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Error listening to teamAccess [${eventId}/${teamId}]:`,
    });
  },

  subscribeStandingsSummary(eventId, onUpdate, onError) {
    return observeDoc(standingsSummaryDocRef(eventId), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Error listening to standings summary [${eventId}]:`,
    });
  },

  subscribeBoardActivity(eventId, boardId, onUpdate, onError) {
    return observeDoc(boardActivityDocRef(eventId, boardId), onUpdate, {
      onError,
      errorLevel: 'warn',
      errorMessage: `Error listening to boardActivity [${eventId}/${boardId}]:`,
    });
  },

  subscribeAdjustments(eventId, teamIdFilter, onUpdate, onError) {
    return subscribeAdjustments(eventId, teamIdFilter, onUpdate, onError);
  },
};
