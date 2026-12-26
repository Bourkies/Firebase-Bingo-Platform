"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.onTeamAccessOverrideUpdated = exports.onBoardWritten = exports.onAdjustmentWritten = exports.onSubmissionWritten = exports.onEventConfigUpdated = exports.onUserProfileUpdated = exports.lookupOsrsWikiIcon = exports.resolveBoardImageUrl = exports.exchangeDiscordCode = void 0;
const admin = __importStar(require("firebase-admin"));
// Initialize Firebase Admin SDK
if (admin.apps.length === 0) {
    admin.initializeApp();
}
var auth_1 = require("./auth");
Object.defineProperty(exports, "exchangeDiscordCode", { enumerable: true, get: function () { return auth_1.exchangeDiscordCode; } });
var imageResolver_1 = require("./imageResolver");
Object.defineProperty(exports, "resolveBoardImageUrl", { enumerable: true, get: function () { return imageResolver_1.resolveBoardImageUrl; } });
var wikiLookup_1 = require("./wikiLookup");
Object.defineProperty(exports, "lookupOsrsWikiIcon", { enumerable: true, get: function () { return wikiLookup_1.lookupOsrsWikiIcon; } });
var sync_1 = require("./sync");
Object.defineProperty(exports, "onUserProfileUpdated", { enumerable: true, get: function () { return sync_1.onUserProfileUpdated; } });
Object.defineProperty(exports, "onEventConfigUpdated", { enumerable: true, get: function () { return sync_1.onEventConfigUpdated; } });
var progression_1 = require("./progression");
Object.defineProperty(exports, "onSubmissionWritten", { enumerable: true, get: function () { return progression_1.onSubmissionWritten; } });
Object.defineProperty(exports, "onAdjustmentWritten", { enumerable: true, get: function () { return progression_1.onAdjustmentWritten; } });
Object.defineProperty(exports, "onBoardWritten", { enumerable: true, get: function () { return progression_1.onBoardWritten; } });
Object.defineProperty(exports, "onTeamAccessOverrideUpdated", { enumerable: true, get: function () { return progression_1.onTeamAccessOverrideUpdated; } });
// Only expose devSignInAsPersona when running inside Firebase Local Emulators
if (process.env.FUNCTIONS_EMULATOR === 'true') {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    exports.devSignInAsPersona = require('./devAuth').devSignInAsPersona;
}
//# sourceMappingURL=index.js.map