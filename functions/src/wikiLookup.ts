import { onCall, HttpsError } from 'firebase-functions/v2/https';
import {
  lookupOsrsWikiIconCore,
  type LookupOsrsWikiIconInput,
} from './core/osrsWikiLookup';

/**
 * Authenticated, SSRF-safe OSRS Wiki icon search and File: thumbnail resolver
 * for Event Admins designing tile identity emblems.
 */
export const lookupOsrsWikiIcon = onCall<LookupOsrsWikiIconInput>(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const data = request.data;
  if (!data || (data.mode !== 'search' && data.mode !== 'file')) {
    throw new HttpsError('invalid-argument', 'Valid lookup mode ("search" | "file") required.');
  }
  return lookupOsrsWikiIconCore(data);
});
