import { onCall, HttpsError } from 'firebase-functions/v2/https';
import {
  resolveBoardImageUrlCore,
  type ResolveBoardImageUrlInput,
} from './core/imageUrlResolver';

/**
 * Authenticated, SSRF-safe helper that upgrades Postimg viewer/direct links
 * to their full-resolution `i.postimg.cc` original image URL (without `?dl=1`).
 */
export const resolveBoardImageUrl = onCall<ResolveBoardImageUrlInput>(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  return resolveBoardImageUrlCore(request.data || {});
});
