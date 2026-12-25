import { getDoc, setDoc, writeBatch, type WriteBatch } from 'firebase/firestore';
import { db } from '../firebase';
import {
  boardTilesDocRef,
  eventConfigDocRef,
  eventMemberDocRef,
  eventMetaDocRef,
  eventPrivateConfigDocRef,
  submissionDocRef,
  teamDocRef,
  teamProgressDocRef,
  userDocRef,
} from '../converters';
import {
  buildEventMetaFromConfig,
  projectBoardStorage,
} from '../../domain/eventLifecycle';
import type {
  BoardPersistenceAdapter,
  ImportLegacySubmissionsParams,
  LegacySubmissionsImportSummary,
  SaveBoardParams,
} from '../../domain/boardEditor';
import type { EventMeta } from '../../types';
import { updateSiteSettings } from './eventLifecycle';
import { recalculateAllEventProgress } from './submission';
import { commitInChunks, log } from './shared';

async function saveBoardAtomically(params: SaveBoardParams): Promise<void> {
  const { eventId, document, ensureEventMeta } = params;
  const now = params.updatedAt ?? Date.now();
  const { config, tiles, tileOrder } = document;

  log.info(
    `saveBoardAtomically [${eventId}] "${config.pageTitle}" (${tileOrder.length} tiles)`
  );

  let existingMeta: EventMeta | null = null;
  try {
    const metaSnap = await getDoc(eventMetaDocRef(eventId));
    existingMeta = metaSnap.exists() ? metaSnap.data() : null;
  } catch (err) {
    log.warn(`Could not check EventMeta for [${eventId}] before atomic save:`, err);
  }

  const effectiveStatus = existingMeta?.status ?? 'active';
  const projection = projectBoardStorage({
    config,
    status: effectiveStatus,
    now,
  });

  const batch = writeBatch(db);
  batch.set(eventPrivateConfigDocRef(eventId), projection.privateConfig);
  batch.set(
    eventConfigDocRef(eventId),
    {
      ...projection.publicConfig,
      id: eventId,
    },
    { merge: true }
  );
  batch.set(boardTilesDocRef(eventId), {
    eventId,
    tiles,
    tileOrder,
    version: 2,
    updatedAt: now,
  });

  if (existingMeta) {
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
  } else if (ensureEventMeta) {
    const createdMeta = buildEventMetaFromConfig({
      eventId,
      config,
      status: 'active',
      now,
    });
    batch.set(eventMetaDocRef(eventId), createdMeta, { merge: true });
  }

  await batch.commit();

  if (!existingMeta && ensureEventMeta?.setAsDefaultIfEmpty) {
    await updateSiteSettings({
      activeEventId: eventId,
      siteTitle: config.pageTitle || 'OSRS Clan Bingo',
    });
  }
}

async function importLegacySubmissionsBatch(
  params: ImportLegacySubmissionsParams
): Promise<LegacySubmissionsImportSummary> {
  const { eventId, result, ensureEventMeta } = params;
  const now = Date.now();

  if (ensureEventMeta) {
    const metaSnap = await getDoc(eventMetaDocRef(eventId));
    if (!metaSnap.exists()) {
      const meta = buildEventMetaFromConfig({
        eventId,
        config: ensureEventMeta.config,
        status: 'active',
        now,
      });
      await setDoc(eventMetaDocRef(eventId), meta, { merge: true });
      if (ensureEventMeta.setAsDefaultIfEmpty) {
        await updateSiteSettings({
          activeEventId: eventId,
          siteTitle: ensureEventMeta.config.pageTitle || 'OSRS Clan Bingo',
        });
      }
    }
  }

  const ops: Array<(batch: WriteBatch) => void> = [];

  for (const u of Object.values(result.legacyUsers)) {
    ops.push((batch) => batch.set(userDocRef(u.uid), u, { merge: true }));
  }
  for (const t of Object.values(result.teams)) {
    ops.push((batch) =>
      batch.set(teamDocRef(eventId, t.id), { ...t, updatedAt: now }, { merge: true })
    );
  }
  for (const m of Object.values(result.eventMembers)) {
    ops.push((batch) =>
      batch.set(eventMemberDocRef(eventId, m.uid), { ...m, updatedAt: now }, { merge: true })
    );
  }
  for (const s of result.submissions) {
    ops.push((batch) => batch.set(submissionDocRef(eventId, s.id), s));
  }
  for (const p of Object.values(result.teamProgress)) {
    ops.push((batch) =>
      batch.set(teamProgressDocRef(eventId, p.teamId), { ...p, updatedAt: now })
    );
  }

  await commitInChunks(ops);

  const summary: LegacySubmissionsImportSummary = {
    submissionCount: result.submissions.length,
    teamCount: Object.keys(result.teams).length,
    legacyUserCount: Object.keys(result.legacyUsers).length,
    memberCount: Object.keys(result.eventMembers).length,
    progressCount: Object.keys(result.teamProgress).length,
  };
  log.info(
    `importLegacySubmissionsBatch [${eventId}]: ${summary.submissionCount} subs, ${summary.teamCount} teams, ${summary.legacyUserCount} legacy users`
  );
  return summary;
}

export const firestoreBoardPersistence: BoardPersistenceAdapter = {
  saveBoard: saveBoardAtomically,
  importLegacySubmissions: importLegacySubmissionsBatch,
  recalculateEventProgress: recalculateAllEventProgress,
};
