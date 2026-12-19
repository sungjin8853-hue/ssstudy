/**
 * 12월 19일: 기기 사이 동기화의 서버 쪽(Firebase: 구글 로그인 + Firestore).
 * Firebase 코드는 필요할 때만 불러온다(앱을 처음 여는 속도는 그대로). 로그인 모듈은 미리 불러 두어야
 * 버튼을 누른 그 순간에 로그인 창을 열 수 있다(사파리는 누른 뒤 기다렸다 여는 창을 막는다).
 *
 * 저장 위치: users/{uid}/subjects|logs|tags/{id}, users/{uid}/kv/{key}. 문서 = { id, json(지우면 null), deleted, updatedAt }.
 * Firestore 규칙은 users/{uid} 아래를 본인만 읽고 쓰게 한다.
 */
import type { CloudBackend, CloudCollection, CloudWrite, RemoteKv, RemoteRecord } from './cloudSync';
import { CLOUD_COLLECTIONS } from './cloudSync';

// Firebase 웹 설정값은 앱 안에 그대로 들어가는 공개용 값이다(실제로 막는 것은 Firestore 규칙)
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBbOZfWQzOTPphhE6E693p32pFty_zSd54',
  authDomain: 'hell-study-1ff93.firebaseapp.com',
  projectId: 'hell-study-1ff93',
  storageBucket: 'hell-study-1ff93.firebasestorage.app',
  messagingSenderId: '121894157007',
  appId: '1:121894157007:web:cac24e1ce26ee07ac195ba'
};

export interface CloudUser { uid: string; name: string }

/**
 * 로그인이 허용된 주소에서만 동기화 단추를 보인다(Firebase "승인된 도메인"과 같게: GitHub Pages · 내 컴퓨터).
 * 다른 주소(예: 미리보기 페이지)에서는 로그인 창이 막히므로 보이지 않는다
 */
export const isCloudHostAllowed = (hostname = typeof window !== 'undefined' ? window.location.hostname : '') =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.github.io')
  || hostname.endsWith('.firebaseapp.com') || hostname.endsWith('.web.app');

/** 화면 시험용 가짜 서버(window.__swpFakeCloud). 실제 앱에서는 없다 */
interface FakeCloud {
  watch: (callback: (user: CloudUser | null) => void) => () => void;
  signIn: () => Promise<unknown>;
  signOut: () => Promise<void>;
  backend: (uid: string) => CloudBackend;
}
const fakeCloud = (): FakeCloud | undefined => (typeof window !== 'undefined' ? (window as unknown as { __swpFakeCloud?: FakeCloud }).__swpFakeCloud : undefined);

type AppModule = typeof import('firebase/app');
type AuthModule = typeof import('firebase/auth');
type StoreModule = typeof import('firebase/firestore');

let appModule: AppModule | null = null;
let authModule: AuthModule | null = null;
let authLoading: Promise<AuthModule> | null = null;
let storeLoading: Promise<StoreModule> | null = null;

const getApp = () => {
  if (!appModule) throw new Error('firebase app not loaded');
  return appModule.getApps()[0] ?? appModule.initializeApp(FIREBASE_CONFIG);
};

/** 로그인 모듈을 불러 둔다(버튼이 보일 때 미리) */
export const loadCloudAuth = (): Promise<AuthModule> => {
  if (!authLoading) {
    authLoading = Promise.all([import('firebase/app'), import('firebase/auth')]).then(([app, auth]) => {
      appModule = app;
      authModule = auth;
      return auth;
    });
    authLoading.catch(() => { authLoading = null; });
  }
  return authLoading;
};

const toUser = (user: { uid: string; displayName: string | null } | null): CloudUser | null => (user ? { uid: user.uid, name: user.displayName || '구글 계정' } : null);

export const watchCloudUser = async (callback: (user: CloudUser | null) => void): Promise<() => void> => {
  const fake = fakeCloud();
  if (fake) return fake.watch(callback);
  const auth = await loadCloudAuth();
  return auth.onAuthStateChanged(auth.getAuth(getApp()), user => callback(toUser(user)));
};

/** 로그인 창을 연다. 모듈이 아직 없으면(첫 순간) 불러온 뒤 연다 */
export const signInCloud = (): Promise<unknown> => {
  const fake = fakeCloud();
  if (fake) return fake.signIn();
  if (authModule && appModule) {
    const provider = new authModule.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return authModule.signInWithPopup(authModule.getAuth(getApp()), provider);
  }
  return loadCloudAuth().then(() => signInCloud());
};

export const signOutCloud = async () => {
  const fake = fakeCloud();
  if (fake) { await fake.signOut(); return; }
  const auth = await loadCloudAuth();
  await auth.signOut(auth.getAuth(getApp()));
};

const loadStore = (): Promise<StoreModule> => {
  if (!storeLoading) {
    storeLoading = Promise.all([loadCloudAuth(), import('firebase/firestore')]).then(([, store]) => store);
    storeLoading.catch(() => { storeLoading = null; });
  }
  return storeLoading;
};

let firestore: ReturnType<StoreModule['getFirestore']> | null = null;
const getStore = (store: StoreModule) => {
  if (firestore) return firestore;
  const app = getApp();
  try {
    // 기기에 사본을 둔다: 오프라인에서도 열리고, 다시 열 때 바뀐 것만 받는다
    firestore = store.initializeFirestore(app, { localCache: store.persistentLocalCache({ tabManager: store.persistentMultipleTabManager() }) });
  } catch {
    firestore = store.getFirestore(app);
  }
  return firestore;
};

/** 문서 이름에 쓸 수 없는 글자(/ . 등)는 바꿔 쓴다. 원래 id는 문서 안의 id */
const docId = (id: string) => {
  const encoded = encodeURIComponent(id).replace(/\./g, '%2E');
  return /^__.*__$/.test(encoded) ? `_${encoded}` : encoded || '_';
};

const millis = (value: unknown): number => {
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
};

export const createFirestoreBackend = async (uid: string): Promise<CloudBackend> => {
  const fake = fakeCloud();
  if (fake) return fake.backend(uid);
  const store = await loadStore();
  const db = getStore(store);
  const path = (name: string) => store.collection(db, 'users', uid, name);
  return {
    subscribe(handlers, options) {
      const requireServer = Boolean(options?.requireServer);
      const stops: Array<() => void> = [];
      let onlineCount = -1;
      const onlineFlags = new Map<string, boolean>();
      const reportOnline = (name: string, online: boolean) => {
        onlineFlags.set(name, online);
        const next = [...onlineFlags.values()].every(Boolean) ? 1 : 0;
        if (next !== onlineCount) { onlineCount = next; handlers.online?.(next === 1); }
      };
      const listen = <T,>(name: string, map: (data: Record<string, unknown>, fallbackId: string) => T, deliver: (items: T[], initial: boolean) => void) => {
        let sentInitial = false;
        stops.push(store.onSnapshot(path(name), { includeMetadataChanges: true }, snapshot => {
          reportOnline(name, !snapshot.metadata.fromCache);
          if (!sentInitial) {
            if (requireServer && snapshot.metadata.fromCache) return;
            sentInitial = true;
            deliver(snapshot.docs.map(item => map(item.data(), item.id)), true);
            return;
          }
          const changes = snapshot.docChanges({ includeMetadataChanges: false })
            .filter(change => !change.doc.metadata.hasPendingWrites)
            .map(change => (change.type === 'removed' ? map({ deleted: true }, change.doc.id) : map(change.doc.data(), change.doc.id)));
          if (changes.length) deliver(changes, false);
        }, error => handlers.error(error)));
      };
      CLOUD_COLLECTIONS.forEach(collection => listen<RemoteRecord>(collection, (data, fallbackId) => ({
        id: typeof data.id === 'string' ? data.id : decodeURIComponent(fallbackId),
        json: data.deleted || typeof data.json !== 'string' ? null : data.json,
        updatedAt: millis(data.updatedAt)
      }), (items, initial) => handlers.records(collection as CloudCollection, items, initial)));
      listen<RemoteKv>('kv', (data, fallbackId) => ({
        key: typeof data.key === 'string' ? data.key : decodeURIComponent(fallbackId),
        value: data.deleted || typeof data.value !== 'string' ? null : data.value,
        updatedAt: millis(data.updatedAt)
      }), (items, initial) => handlers.kv(items, initial));
      return () => stops.forEach(stop => stop());
    },
    async write(writes: CloudWrite[]) {
      const batch = store.writeBatch(db);
      writes.forEach(write => {
        if (write.kind === 'record') {
          batch.set(store.doc(db, 'users', uid, write.collection, docId(write.id)), {
            id: write.id, json: write.json, deleted: write.json === null, updatedAt: store.serverTimestamp()
          });
        } else {
          batch.set(store.doc(db, 'users', uid, 'kv', docId(write.key)), {
            key: write.key, value: write.value, deleted: write.value === null, updatedAt: store.serverTimestamp()
          });
        }
      });
      await batch.commit();
    }
  };
};
