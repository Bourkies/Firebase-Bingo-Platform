import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, type Functions } from 'firebase/functions';

// Firebase configuration with environment variable fallbacks
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'fir-bingo-app.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'fir-bingo-app',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'fir-bingo-app.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '123456789',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:123456789:web:abcdef',
};

// Initialize or reuse Firebase App
export const app: FirebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore with Multi-Tab Local Persistence (Zero-Waste Offline Caching)
export const db: Firestore = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

// Initialize Auth
export const auth: Auth = getAuth(app);

// Initialize Functions
export const functions: Functions = getFunctions(app);

// Check if running against local Firebase Emulators
const isBrowser = typeof window !== 'undefined';
const useEmulators =
  import.meta.env.VITE_USE_EMULATORS === 'true' ||
  (import.meta.env.DEV && isBrowser && window.location.hostname === 'localhost');

if (isBrowser && useEmulators && !(window as any).__FIREBASE_EMULATORS_INITIALIZED__) {
  try {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, 'localhost', 8080);
    connectFunctionsEmulator(functions, 'localhost', 5001);
    (window as any).__FIREBASE_EMULATORS_INITIALIZED__ = true;
    console.info('Connected to Firebase Local Emulators (Auth: 9099, Firestore: 8080, Functions: 5001)');
  } catch (err) {
    console.warn('Firebase emulator connection note:', err);
  }
}
