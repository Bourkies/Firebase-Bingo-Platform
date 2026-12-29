import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  connectFirestoreEmulator,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator, type Functions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'fir-bingo-test.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'fir-bingo-test',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'fir-bingo-test.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '123456789',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:123456789:web:abcdef',
};

const isNewApp = getApps().length === 0;
export const app: FirebaseApp = isNewApp ? initializeApp(firebaseConfig) : getApp();

function createFirestore(): Firestore {
  if (!isNewApp) {
    return getFirestore(app);
  }
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    return getFirestore(app);
  }
}

export const db: Firestore = createFirestore();
export const auth: Auth = getAuth(app);
export const functions: Functions = getFunctions(app);

const isBrowser = typeof window !== 'undefined';

const isLocalHostname =
  isBrowser &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '0.0.0.0' ||
    window.location.hostname.startsWith('192.168.') ||
    window.location.hostname.startsWith('10.') ||
    window.location.hostname.startsWith('100.') ||
    window.location.hostname.startsWith('172.') ||
    window.location.hostname.endsWith('.local'));

const urlParams = isBrowser ? new URLSearchParams(window.location.search) : null;
const forceEmulator =
  urlParams?.get('emulators') === 'true' ||
  (isBrowser && localStorage.getItem('USE_FIREBASE_EMULATORS') === 'true');
const forceProduction =
  urlParams?.get('emulators') === 'false' ||
  (isBrowser && localStorage.getItem('USE_FIREBASE_EMULATORS') === 'false');

export const isUsingEmulators: boolean =
  !forceProduction &&
  (forceEmulator ||
    import.meta.env.VITE_USE_EMULATORS === 'true' ||
    (import.meta.env.DEV && isBrowser && isLocalHostname));

const win = isBrowser ? (window as unknown as Record<string, unknown>) : null;

if (win && isUsingEmulators && !win.__FIREBASE_EMULATORS_INITIALIZED__) {
  try {
    const emulatorHost =
      window.location.hostname && window.location.hostname !== '0.0.0.0'
        ? window.location.hostname
        : '127.0.0.1';
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, emulatorHost, 8080);
    connectFunctionsEmulator(functions, emulatorHost, 5001);
    win.__FIREBASE_EMULATORS_INITIALIZED__ = true;
    console.info(
      `Connected to Firebase Local Emulators at ${emulatorHost} (Auth: 9099, Firestore: 8080, Functions: 5001)`
    );
  } catch (err) {
    console.warn('Firebase emulator connection note:', err);
  }
}
