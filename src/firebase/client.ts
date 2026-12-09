import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, RecaptchaVerifier, getAuth } from 'firebase/auth';
import {
  CACHE_SIZE_UNLIMITED,
  Firestore,
  doc,
  enableIndexedDbPersistence,
  enableMultiTabIndexedDbPersistence,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  onSnapshotsInSync,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { FirebaseStorage, getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const firebaseApp = initializeApp(firebaseConfig);

export interface IndexedDbPersistenceStatus {
  enabled: boolean;
  mode: 'indexeddb-multi-tab' | 'indexeddb-single-tab' | 'memory-fallback';
  cacheSizeBytes: number;
  lastSyncedAt: string | null;
  errorCode?: string;
}

const persistenceStatus: IndexedDbPersistenceStatus = {
  enabled: false,
  mode: 'memory-fallback',
  cacheSizeBytes: CACHE_SIZE_UNLIMITED,
  lastSyncedAt: null,
};

let persistenceReadyPromise: Promise<IndexedDbPersistenceStatus> = Promise.resolve({
  ...persistenceStatus,
});

function createPersistentFirestore(): Firestore {
  try {
    const db = initializeFirestore(
      firebaseApp,
      {
        localCache: persistentLocalCache({
          cacheSizeBytes: CACHE_SIZE_UNLIMITED,
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
    persistenceStatus.enabled = true;
    persistenceStatus.mode = 'indexeddb-multi-tab';
    persistenceReadyPromise = Promise.resolve({ ...persistenceStatus });
    return db;
  } catch {
    const fallbackDb = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
    persistenceReadyPromise = enableMultiTabIndexedDbPersistence(fallbackDb)
      .then(() => {
        persistenceStatus.enabled = true;
        persistenceStatus.mode = 'indexeddb-multi-tab';
        return { ...persistenceStatus };
      })
      .catch((multiErr: { code?: string }) =>
        enableIndexedDbPersistence(fallbackDb)
          .then(() => {
            persistenceStatus.enabled = true;
            persistenceStatus.mode = 'indexeddb-single-tab';
            return { ...persistenceStatus };
          })
          .catch((singleErr: { code?: string }) => {
            const code = singleErr?.code || multiErr?.code || 'unknown';
            // If localCache was already configured on an existing instance, IndexedDB persistence is active
            if (code === 'failed-precondition' && typeof window !== 'undefined' && 'indexedDB' in window) {
              persistenceStatus.enabled = true;
              persistenceStatus.mode = 'indexeddb-multi-tab';
            } else {
              persistenceStatus.enabled = false;
              persistenceStatus.mode = 'memory-fallback';
            }
            persistenceStatus.errorCode = code;
            return { ...persistenceStatus };
          })
      );
    return fallbackDb;
  }
}

export const firestoreDb: Firestore = createPersistentFirestore();
export const indexedDbPersistenceReady: Promise<IndexedDbPersistenceStatus> =
  persistenceReadyPromise;

export function getIndexedDbPersistenceStatus(): IndexedDbPersistenceStatus {
  return { ...persistenceStatus };
}

export function subscribeSnapshotsInSync(onSync: (syncedAtIso: string) => void): () => void {
  try {
    return onSnapshotsInSync(firestoreDb, () => {
      const iso = new Date().toISOString();
      persistenceStatus.lastSyncedAt = iso;
      onSync(iso);
    });
  } catch {
    return () => {};
  }
}

export const firebaseAuth = getAuth(firebaseApp);
export const firebaseStorage: FirebaseStorage = getStorage(firebaseApp);
export const firebaseStorageBucket = firebaseConfig.storageBucket || '';
firebaseAuth.useDeviceLanguage();
export const googleProvider = new GoogleAuthProvider();

let activeRecaptcha: RecaptchaVerifier | null = null;

export function setFirebaseAuthLanguage(lang: 'ar' | 'en'): void {
  firebaseAuth.languageCode = lang;
}

export function createRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear();
    } catch {
      // ignore stale widget cleanup error
    }
    activeRecaptcha = null;
  }
  const container = document.getElementById(containerId);
  if (container) {
    container.innerHTML = '';
  }
  activeRecaptcha = new RecaptchaVerifier(firebaseAuth, containerId, {
    size: 'invisible',
  });
  return activeRecaptcha;
}

export function clearRecaptchaVerifier(): void {
  if (activeRecaptcha) {
    try {
      activeRecaptcha.clear();
    } catch {
      // ignore
    }
    activeRecaptcha = null;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const user = firebaseAuth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid,
      email: user?.email,
      emailVerified: user?.emailVerified,
      isAnonymous: user?.isAnonymous,
      tenantId: user?.tenantId,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<{ connected: boolean; offline: boolean }> {
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    return { connected: true, offline: false };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client is offline).');
      return { connected: false, offline: true };
    }
    // Permission denied or missing doc still confirms active server connectivity
    return { connected: true, offline: false };
  }
}

void testConnection();
