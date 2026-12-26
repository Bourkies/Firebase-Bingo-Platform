export type FirestoreErrorKind =
  | 'quota_exceeded'
  | 'permission_denied'
  | 'unavailable'
  | 'schema_invalid'
  | 'unknown';

export interface ClassifiedFirestoreError {
  kind: FirestoreErrorKind;
  code: string;
  title: string;
  message: string;
  isQuotaExceeded: boolean;
}

export function extractFirestoreErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const rawCode = (err as { code?: unknown }).code;
    if (typeof rawCode === 'string' && rawCode.trim()) {
      return rawCode.trim().toLowerCase().replace(/^firestore\//, '');
    }
  }

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';
  const msg = rawMessage.toLowerCase();
  if (!msg) return '';

  if (msg.includes('resource-exhausted') || msg.includes('quota exceeded')) {
    return 'resource-exhausted';
  }
  if (
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  ) {
    return 'permission-denied';
  }
  if (msg.includes('unavailable')) {
    return 'unavailable';
  }
  if (msg.includes('deadline-exceeded')) {
    return 'deadline-exceeded';
  }

  return '';
}

export function classifyFirestoreError(err: unknown): ClassifiedFirestoreError {
  const code = extractFirestoreErrorCode(err);

  if (code === 'resource-exhausted') {
    return {
      kind: 'quota_exceeded',
      code,
      title: 'Firestore Daily Quota Reached',
      message:
        'Firebase Firestore rejected this request because the daily free-tier read/write quota was exceeded (or billing is inactive on the Firebase project). Quotas reset at midnight Pacific Time, or billing can be enabled in Firebase Console.',
      isQuotaExceeded: true,
    };
  }

  if (code === 'permission-denied') {
    return {
      kind: 'permission_denied',
      code,
      title: 'Firestore Permission Denied',
      message:
        'Firestore rejected this save due to security rules or missing permissions. If you are testing a preview build, new fields require the latest firestore.rules to be deployed.',
      isQuotaExceeded: false,
    };
  }

  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return {
      kind: 'unavailable',
      code,
      title: 'Firestore Temporarily Unavailable',
      message:
        'Could not reach Firebase Firestore. Check your internet connection or ad-blocker/privacy shield settings.',
      isQuotaExceeded: false,
    };
  }

  if (err instanceof Error && err.name === 'FirestoreSchemaError') {
    return {
      kind: 'schema_invalid',
      code: code || 'schema-invalid',
      title: 'Data Validation Error',
      message: err.message,
      isQuotaExceeded: false,
    };
  }

  return {
    kind: 'unknown',
    code: code || 'unknown',
    title: 'Firestore Sync Error',
    message:
      err instanceof Error && err.message
        ? err.message
        : 'An unexpected Firestore error occurred.',
    isQuotaExceeded: false,
  };
}
