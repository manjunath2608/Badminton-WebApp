import { initializeApp, FirebaseApp } from 'firebase/app';
import { getDatabase, Database } from 'firebase/database';

let app: FirebaseApp | null = null;
let database: Database | null = null;

function getFirebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
}

export function isFirebaseConfigured(): boolean {
  const config = getFirebaseConfig();
  return !!(config.apiKey && config.databaseURL && config.projectId);
}

export function getFirebaseApp(): FirebaseApp | null {
  if (app) return app;
  if (!isFirebaseConfigured()) return null;
  try {
    app = initializeApp(getFirebaseConfig());
    return app;
  } catch (err) {
    console.error('Firebase initialization failed:', err);
    return null;
  }
}

export function getFirebaseDatabase(): Database | null {
  if (database) return database;
  const firebaseApp = getFirebaseApp();
  if (!firebaseApp) return null;
  try {
    database = getDatabase(firebaseApp);
    return database;
  } catch (err) {
    console.error('Firebase database initialization failed:', err);
    return null;
  }
}
