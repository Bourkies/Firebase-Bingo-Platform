"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lookupOsrsWikiIcon = void 0;
const https_1 = require("firebase-functions/v2/https");
const osrsWikiLookup_1 = require("./core/osrsWikiLookup");
/**
 * Authenticated, SSRF-safe OSRS Wiki icon search and File: thumbnail resolver
 * for Event Admins designing tile identity emblems.
 */
exports.lookupOsrsWikiIcon = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    const data = request.data;
    if (!data || (data.mode !== 'search' && data.mode !== 'file')) {
        throw new https_1.HttpsError('invalid-argument', 'Valid lookup mode ("search" | "file") required.');
    }
    return (0, osrsWikiLookup_1.lookupOsrsWikiIconCore)(data);
});
//# sourceMappingURL=wikiLookup.js.map