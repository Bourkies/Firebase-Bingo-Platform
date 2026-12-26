"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveBoardImageUrl = void 0;
const https_1 = require("firebase-functions/v2/https");
const imageUrlResolver_1 = require("./core/imageUrlResolver");
/**
 * Authenticated, SSRF-safe helper that upgrades Postimg viewer/direct links
 * to their full-resolution `i.postimg.cc` original image URL (without `?dl=1`).
 */
exports.resolveBoardImageUrl = (0, https_1.onCall)(async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError('unauthenticated', 'Authentication required.');
    }
    return (0, imageUrlResolver_1.resolveBoardImageUrlCore)(request.data || {});
});
//# sourceMappingURL=imageResolver.js.map