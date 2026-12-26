import * as admin from 'firebase-admin';

// Initialize Firebase Admin SDK
if (admin.apps.length === 0) {
  admin.initializeApp();
}

export { exchangeDiscordCode } from './auth';
export { resolveBoardImageUrl } from './imageResolver';
export { lookupOsrsWikiIcon } from './wikiLookup';
export { onUserProfileUpdated, onEventConfigUpdated } from './sync';
export {
  onSubmissionWritten,
  onAdjustmentWritten,
  onBoardWritten,
  onTeamAccessOverrideUpdated,
} from './progression';

// Only expose devSignInAsPersona when running inside Firebase Local Emulators
if (process.env.FUNCTIONS_EMULATOR === 'true') {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  exports.devSignInAsPersona = require('./devAuth').devSignInAsPersona;
}
