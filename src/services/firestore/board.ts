import { deleteDoc, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import {
  boardDocRef,
  boardsCollectionRef,
  boardTilesDocRef,
  eventConfigDocRef,
  eventMetaDocRef,
  eventPrivateConfigDocRef,
  teamAccessDocRef,
} from '../converters';
import {
  buildEventMetaFromConfig,
  projectBoardStorage,
} from '../../domain/eventLifecycle';
import {
  computeBoardSavePlan,
  filterBoardTiles,
  getBoardCanvasMeta,
  type BoardPersistenceAdapter,
  type SaveBoardParams,
} from '../../domain/boardEditor';
import { resolveEventBoards } from '../../domain/conditions';
import { DEFAULT_BOARD_ID, type BoardDoc, type EventMeta, type TeamAccessDoc } from '../../types';
import { updateSiteSettings } from './eventLifecycle';
import { recalculateAllEventProgress } from './submission';
import { log, observeDoc } from './shared';

async function saveBoardAtomically(params: SaveBoardParams): Promise<void> {
  const { eventId, document, previousDocument, ensureEventMeta } = params;
  const now = params.updatedAt ?? Date.now();
  const { config, tiles, tileOrder } = document;

  log.info(
    `saveBoardAtomically [${eventId}] "${config.pageTitle}" (${tileOrder.length} tiles)`
  );

  let existingMeta: EventMeta | null = null;
  if (params.existingEventMeta !== undefined) {
    existingMeta = params.existingEventMeta;
  } else {
    try {
      const metaSnap = await getDoc(eventMetaDocRef(eventId));
      existingMeta = metaSnap.exists() ? metaSnap.data() : null;
    } catch (err) {
      log.warn(`Could not check EventMeta for [${eventId}] before atomic save:`, err);
    }
  }

  const effectiveStatus = existingMeta?.status ?? 'active';
  const projection = projectBoardStorage({
    config,
    status: effectiveStatus,
    now,
  });

  const plan = computeBoardSavePlan(previousDocument, document, {
    existingMetaExists: Boolean(existingMeta),
  });

  const batch = writeBatch(db);
  let opCount = 0;

  if (plan.writePrivateConfig) {
    batch.set(eventPrivateConfigDocRef(eventId), projection.privateConfig);
    opCount += 1;
  }
  if (plan.writePublicConfig) {
    batch.set(
      eventConfigDocRef(eventId),
      {
        ...projection.publicConfig,
        id: eventId,
      },
      { merge: true }
    );
    opCount += 1;
  }
  if (plan.writeLegacyTiles) {
    batch.set(boardTilesDocRef(eventId), {
      eventId,
      tiles,
      tileOrder,
      version: 2,
      updatedAt: now,
    });
    opCount += 1;
  }

  const changedBoardSet = new Set(plan.changedBoardIds);

  // Write only changed per-board documents so Firestore rules can spoiler-gate locked boards
  // without amplifying every Designer auto-save across all boards.
  if (config.boards && config.boards.length > 1) {
    const orderedBoards = resolveEventBoards(config.boards, config.boardTitle || 'Main Board');
    const keepIds = new Set(orderedBoards.map((b) => b.id));
    for (const board of orderedBoards) {
      if (!changedBoardSet.has(board.id)) continue;
      const slice = filterBoardTiles(document, board.id);
      const meta = getBoardCanvasMeta(document, board.id);
      batch.set(boardDocRef(eventId, board.id), {
        id: board.id,
        eventId,
        order: board.order,
        title: board.title,
        boardImageUrl: meta.boardImageUrl,
        boardImageLowResUrl: meta.boardImageLowResUrl ?? null,
        canvasBackgroundColor: meta.canvasBackgroundColor ?? null,
        virtualWidth: meta.virtualWidth,
        virtualHeight: meta.virtualHeight,
        tiles: slice.tiles,
        tileOrder: slice.tileOrder,
        version: 3,
        updatedAt: now,
      });
      opCount += 1;
    }
    if (plan.pruneRemovedBoards) {
      try {
        const existingBoardsSnap = await getDocs(boardsCollectionRef(eventId));
        for (const docSnap of existingBoardsSnap.docs) {
          if (!keepIds.has(docSnap.id)) {
            batch.delete(docSnap.ref);
            opCount += 1;
          }
        }
      } catch (err) {
        log.debug(`Could not prune removed board docs for [${eventId}]:`, err);
      }
    }
  } else {
    const primaryBoardId = config.boards?.[0]?.id || DEFAULT_BOARD_ID;
    const primaryBoardTitle = config.boards?.[0]?.title || config.boardTitle || 'Main Board';
    if (changedBoardSet.has(primaryBoardId)) {
      batch.set(boardDocRef(eventId, primaryBoardId), {
        id: primaryBoardId,
        eventId,
        order: 0,
        title: primaryBoardTitle,
        boardImageUrl: projection.publicConfig.boardImageUrl ?? null,
        boardImageLowResUrl: projection.publicConfig.boardImageLowResUrl ?? null,
        canvasBackgroundColor: null,
        virtualWidth: config.virtualWidth || 3000,
        virtualHeight: config.virtualHeight || 2000,
        tiles,
        tileOrder,
        version: 3,
        updatedAt: now,
      });
      opCount += 1;
    }
    if (plan.pruneRemovedBoards) {
      try {
        const existingBoardsSnap = await getDocs(boardsCollectionRef(eventId));
        for (const docSnap of existingBoardsSnap.docs) {
          if (docSnap.id !== primaryBoardId) {
            batch.delete(docSnap.ref);
            opCount += 1;
          }
        }
      } catch (err) {
        log.debug(`Could not prune removed board docs for [${eventId}]:`, err);
      }
    }
  }

  if (existingMeta) {
    if (plan.writeEventMeta) {
      batch.update(eventMetaDocRef(eventId), {
        title: config.pageTitle,
        organizationName: config.organizationName,
        description: config.description ?? null,
        coverImageUrl: config.coverImageUrl ?? null,
        previewImageUrl: projection.previewImageUrl,
        setupModeEnabled: Boolean(config.setupModeEnabled),
        censorTilesBeforeEvent: Boolean(config.censorTilesBeforeEvent),
        enableOverviewPage: config.enableOverviewPage !== false,
        startTime: config.startTime ?? null,
        endTime: config.endTime ?? null,
        updatedAt: now,
      });
      opCount += 1;
    }
  } else if (ensureEventMeta) {
    const createdMeta = buildEventMetaFromConfig({
      eventId,
      config,
      status: 'active',
      now,
    });
    batch.set(eventMetaDocRef(eventId), createdMeta, { merge: true });
    opCount += 1;
  }

  if (opCount > 0) {
    await batch.commit();
  }

  if (!existingMeta && ensureEventMeta?.setAsDefaultIfEmpty) {
    await updateSiteSettings({
      activeEventId: eventId,
      siteTitle: config.pageTitle || 'OSRS Clan Bingo',
    });
  }
}

export async function saveBoardDoc(eventId: string, boardDoc: BoardDoc): Promise<void> {
  const now = Date.now();
  await setDoc(boardDocRef(eventId, boardDoc.id), {
    ...boardDoc,
    eventId,
    updatedAt: now,
  });
  log.info(`saveBoardDoc [${eventId}/${boardDoc.id}] (${boardDoc.tileOrder.length} tiles)`);
}

export async function deleteBoardDoc(eventId: string, boardId: string): Promise<void> {
  await deleteDoc(boardDocRef(eventId, boardId));
  log.info(`deleteBoardDoc [${eventId}/${boardId}]`);
}

export async function listBoardDocs(eventId: string): Promise<BoardDoc[]> {
  const snap = await getDocs(boardsCollectionRef(eventId));
  return snap.docs.map((d) => d.data()).sort((a, b) => a.order - b.order);
}

export function subscribeTeamAccessDoc(
  eventId: string,
  teamId: string,
  onUpdate: (access: TeamAccessDoc | null) => void,
  onError?: (err: Error) => void
) {
  return observeDoc(teamAccessDocRef(eventId, teamId), onUpdate, {
    onError,
    errorLevel: 'warn',
    errorMessage: `Error listening to teamAccess [${eventId}/${teamId}]:`,
  });
}

export async function setTeamAccessOverride(
  eventId: string,
  teamId: string,
  overrides: {
    manualUnlockedBoardIds?: string[];
    manualLockedBoardIds?: string[];
  }
): Promise<void> {
  const ref = teamAccessDocRef(eventId, teamId);
  const snap = await getDoc(ref);
  const current = snap.exists() ? snap.data() : null;
  await setDoc(ref, {
    teamId,
    unlockedBoardIds: current?.unlockedBoardIds ?? [DEFAULT_BOARD_ID],
    manualUnlockedBoardIds:
      overrides.manualUnlockedBoardIds ?? current?.manualUnlockedBoardIds ?? [],
    manualLockedBoardIds:
      overrides.manualLockedBoardIds ?? current?.manualLockedBoardIds ?? [],
    updatedAt: Date.now(),
  });
  log.info(`Updated teamAccess override for [${eventId}/${teamId}]`);
}

export const firestoreBoardPersistence: BoardPersistenceAdapter = {
  saveBoard: saveBoardAtomically,
  recalculateEventProgress: recalculateAllEventProgress,
};
