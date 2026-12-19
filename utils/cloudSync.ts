/**
 * 12월 19일 "컴터하고 패드하고 데이터를 공유": 기기 사이 동기화(서버와 상관없는 부분).
 *
 * 과목 · 기록 · 폴더는 하나하나를 서버의 문서 하나로 둔다(users/{uid}/{subjects|logs|tags}/{id}). 문서에는 기록을 JSON 글로 담고,
 * 지운 것은 json 없이 "지움" 표시만 남긴다(다른 기기도 지우도록). 그 밖의 저장값(세션 노트 · 설정)은 키마다 문서 하나(kv).
 *
 * 기준값(base): 이 기기가 마지막으로 본 서버 내용의 해시. 지금 값이 기준값과 다르면 이 기기에서 고친 것이다.
 *  - 서버에서 바뀐 것이 오면: 이 기기에서 안 고쳤으면 받아들이고, 고쳤으면 더 나중에 고친 쪽을 남긴다(고친 시각 · 서버 시각).
 *  - 이 기기에서 고친 것은 모아서 올린다(올리는 중인 것은 다시 올리지 않는다). 서버가 받았다고 하면 기준값을 바꾼다.
 *  - 처음 켜는 기기(기준값이 없다)는 서로 합친다: 한쪽에만 있는 것은 모두 남기고, 같은 것이 다르면 서버 쪽을 따른다.
 *
 * 서버 쪽(Firebase)은 CloudBackend로 받는다(시험에서는 가짜 서버).
 */

export type CloudCollection = 'subjects' | 'logs' | 'tags';
export const CLOUD_COLLECTIONS: readonly CloudCollection[] = ['subjects', 'logs', 'tags'];

/** 기기 사이에 함께 쓰는 저장값(세션 노트 · 기록류 · 설정). 타이머 끝 시각 · 접힘 같은 이 기기 화면 상태와 이사 표시는 뺀다 */
export const CLOUD_KV_KEYS: readonly string[] = [
  'swp_session_memos',
  'swp_session_memo_records_v1',
  'swp_note_practice_records_v1',
  'swp_note_merges_v1',
  'swp_review_style',
  'swp_combine_max',
  'swp_pomodoro_minutes',
  'swp_rest_minutes',
  'swp_note_shorthand',
  'swp_memo_colon_colors',
  'swp_review_edit_intake',
  'swp_review_run_notes_hidden'
];

/** 문서 하나에 담을 수 있는 크기보다 조금 작게(넘는 것은 올리지 않고 알린다) */
export const MAX_CLOUD_DOC_CHARS = 900_000;

export interface RemoteRecord {
  id: string;
  /** null = 지운 것 */
  json: string | null;
  /** 서버가 받은 시각(ms). 모르면 0 */
  updatedAt: number;
}

export interface RemoteKv {
  key: string;
  value: string | null;
  updatedAt: number;
}

export type CloudWrite =
  | { kind: 'record'; collection: CloudCollection; id: string; json: string | null }
  | { kind: 'kv'; key: string; value: string | null };

export interface CloudBackendHandlers {
  records: (collection: CloudCollection, changes: RemoteRecord[], initial: boolean) => void;
  kv: (changes: RemoteKv[], initial: boolean) => void;
  error: (error: unknown) => void;
  /** 서버와 이어졌는지(오프라인이면 false) */
  online?: (online: boolean) => void;
}

export interface CloudBackend {
  /** requireServer: 기기에 남은 사본(오프라인 캐시)만으로는 첫 내용을 주지 않고 서버 내용을 기다린다(처음 켜는 기기) */
  subscribe: (handlers: CloudBackendHandlers, options?: { requireServer?: boolean }) => () => void;
  /** 서버가 받으면 끝난다 */
  write: (writes: CloudWrite[]) => Promise<void>;
}

export interface CloudStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export type CloudStatus = 'connecting' | 'syncing' | 'synced' | 'offline' | 'error';

interface PersistState {
  /** 지금까지 한 번이라도 서버와 맞춰 봤는가(처음 켜는 기기와 구별) */
  synced: boolean;
  base: Record<CloudCollection, Record<string, string>>;
  kvBase: Record<string, string>;
  /** 이 기기에서 고쳤지만 아직 서버가 받지 않은 것의 고친 시각(ms). `subjects:id` · `kv:key` */
  changedAt: Record<string, number>;
}

/** 짧은 해시(FNV-1a 32비트 두 번, 16진수 16자). 같은 글인지만 본다 */
export const cloudHash = (text: string): string => {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a ^= code; a = Math.imul(a, 0x01000193);
    b ^= code + index; b = Math.imul(b, 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
};

const emptyState = (): PersistState => ({ synced: false, base: { subjects: {}, logs: {}, tags: {} }, kvBase: {}, changedAt: {} });

export const cloudStateKey = (uid: string) => `swp_cloud_state_${uid}`;

const readState = (storage: CloudStorage, uid: string): PersistState => {
  try {
    const raw = storage.getItem(cloudStateKey(uid));
    if (!raw) return emptyState();
    const value = JSON.parse(raw) as Partial<PersistState>;
    const state = emptyState();
    state.synced = Boolean(value.synced);
    CLOUD_COLLECTIONS.forEach(collection => { state.base[collection] = { ...(value.base?.[collection] || {}) }; });
    state.kvBase = { ...(value.kvBase || {}) };
    state.changedAt = { ...(value.changedAt || {}) };
    return state;
  } catch {
    return emptyState();
  }
};

type WithId = { id: string };

export interface CloudSyncOptions {
  uid: string;
  backend: CloudBackend;
  storage: CloudStorage;
  /** 서버에서 온 기록을 앱의 목록에 반영한다(앞 목록 → 새 목록, 같은 입력이면 같은 결과) */
  applyRecords: (collection: CloudCollection, update: (previous: WithId[]) => WithId[]) => void;
  onStatus?: (status: CloudStatus, detail?: string) => void;
  /** 저장값(kv)이 서버에서 바뀌어 이 기기에 썼을 때 */
  onKvApplied?: (keys: string[]) => void;
  now?: () => number;
  /** 고친 뒤 이만큼 조용하면 올린다(ms) */
  uploadDelay?: number;
  kvPollInterval?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

interface Decision { id: string; json: string | null; expect: string | null | undefined }

export class CloudSyncEngine {
  private state: PersistState;
  private local: Record<CloudCollection, WithId[] | null> = { subjects: null, logs: null, tags: null };
  private localJson: Record<CloudCollection, Map<string, string>> = { subjects: new Map(), logs: new Map(), tags: new Map() };
  private localHash: Record<CloudCollection, Map<string, string>> = { subjects: new Map(), logs: new Map(), tags: new Map() };
  /** 같은 항목(객체)은 다시 글로 바꾸지 않는다 */
  private textCache = new WeakMap<object, { text: string; hash: string }>();
  private initial: { records: Partial<Record<CloudCollection, RemoteRecord[]>>; kv: RemoteKv[] | null } = { records: {}, kv: null };
  private ready = false;
  private stopped = false;
  private unsubscribe: (() => void) | null = null;
  /** 올리는 중: 열쇠 → 올린 해시(null = 지움) */
  private inflight = new Map<string, string | null>();
  private uploadTimer: unknown = null;
  private kvTimer: unknown = null;
  private online = true;
  private lastError = '';
  private tooLarge = new Set<string>();
  private kvSeen = new Map<string, string | null>();

  constructor(private readonly options: CloudSyncOptions) {
    this.state = readState(options.storage, options.uid);
  }

  private get now() { return (this.options.now ?? Date.now)(); }
  private setTimer(callback: () => void, ms: number) { return (this.options.setTimer ?? ((fn, delay) => setTimeout(fn, delay)))(callback, ms); }
  private clearTimer(handle: unknown) { if (handle !== null && handle !== undefined) (this.options.clearTimer ?? (h => clearTimeout(h as ReturnType<typeof setTimeout>)))(handle); }

  private persist() {
    try { this.options.storage.setItem(cloudStateKey(this.options.uid), JSON.stringify(this.state)); } catch { /* 자리가 없으면 다음에 다시 */ }
  }

  private status(status: CloudStatus, detail?: string) { this.options.onStatus?.(status, detail); }

  private reportIdle() {
    if (this.stopped || !this.ready) return;
    if (this.lastError) { this.status('error', this.lastError); return; }
    if (!this.online) { this.status('offline'); return; }
    const pending = this.inflight.size > 0 || this.hasLocalChanges();
    this.status(pending ? 'syncing' : 'synced', this.tooLarge.size ? `너무 커서 못 올린 것 ${this.tooLarge.size}개` : undefined);
  }

  isReady() { return this.ready; }

  start() {
    this.status('connecting');
    this.unsubscribe = this.options.backend.subscribe({
      records: (collection, changes, initial) => this.onRemoteRecords(collection, changes, initial),
      kv: (changes, initial) => this.onRemoteKv(changes, initial),
      error: error => {
        this.lastError = describeCloudError(error);
        this.status('error', this.lastError);
      },
      online: online => { this.online = online; this.reportIdle(); }
    }, { requireServer: !this.state.synced });
  }

  stop() {
    this.stopped = true;
    this.unsubscribe?.();
    this.clearTimer(this.uploadTimer);
    this.clearTimer(this.kvTimer);
  }

  /** 앱의 목록이 바뀔 때마다 부른다 */
  private textOf(item: WithId) {
    const cached = this.textCache.get(item);
    if (cached) return cached;
    const text = JSON.stringify(item);
    const value = { text, hash: cloudHash(text) };
    this.textCache.set(item, value);
    return value;
  }

  private readList(collection: CloudCollection, list: WithId[]) {
    const json = new Map<string, string>();
    const hashes = new Map<string, string>();
    list.forEach(item => {
      if (!item || typeof item.id !== 'string') return;
      const { text, hash } = this.textOf(item);
      json.set(item.id, text);
      hashes.set(item.id, hash);
    });
    return { json, hashes };
  }

  /** 앱의 목록이 바뀔 때마다 부른다 */
  setLocal(collection: CloudCollection, list: WithId[]) {
    if (this.local[collection] === list) return;
    const previous = this.localHash[collection];
    const { json, hashes } = this.readList(collection, list);
    this.local[collection] = list;
    this.localJson[collection] = json;
    this.localHash[collection] = hashes;
    // 동기화가 시작된 뒤에 이 기기에서 고친 것만 고친 시각을 적는다(가장 나중에 고친 시각).
    // 시작 전에 달라져 있던 것은 언제 고쳤는지 모르므로, 서버도 고쳤으면 서버 쪽을 따른다
    if (this.ready) {
      const base = this.state.base[collection];
      const now = this.now;
      let marked = false;
      hashes.forEach((hash, id) => {
        if (previous.get(id) === hash || base[id] === hash) return;
        this.state.changedAt[`${collection}:${id}`] = now;
        marked = true;
      });
      previous.forEach((_, id) => {
        if (hashes.has(id) || base[id] === undefined) return;
        this.state.changedAt[`${collection}:${id}`] = now;
        marked = true;
      });
      if (marked) this.persist();
      this.scheduleUpload();
    }
  }

  private hasLocalChanges() {
    return CLOUD_COLLECTIONS.some(collection => this.pendingRecordWrites(collection).length > 0) || this.pendingKvWrites().length > 0;
  }

  /* ───────── 서버에서 온 것 ───────── */

  private onRemoteRecords(collection: CloudCollection, changes: RemoteRecord[], initial: boolean) {
    if (this.stopped) return;
    if (!this.ready) {
      if (initial || !this.initial.records[collection]) this.initial.records[collection] = changes;
      else this.initial.records[collection] = [...(this.initial.records[collection] || []), ...changes];
      this.tryBecomeReady();
      return;
    }
    if (this.mergeRecords(collection, changes)) this.scheduleUpload();
    this.reportIdle();
  }

  private onRemoteKv(changes: RemoteKv[], initial: boolean) {
    if (this.stopped) return;
    if (!this.ready) {
      this.initial.kv = initial || !this.initial.kv ? changes : [...this.initial.kv, ...changes];
      this.tryBecomeReady();
      return;
    }
    if (this.mergeKv(changes)) this.scheduleUpload();
    this.reportIdle();
  }

  private tryBecomeReady() {
    if (this.ready) return;
    if (!CLOUD_COLLECTIONS.every(collection => this.initial.records[collection]) || !this.initial.kv) return;
    // 앱이 아직 목록을 주지 않았으면(불러오는 중) 기다린다
    if (!CLOUD_COLLECTIONS.every(collection => this.local[collection])) return;
    this.ready = true;
    const first = !this.state.synced;
    CLOUD_COLLECTIONS.forEach(collection => this.mergeRecords(collection, this.initial.records[collection] || []));
    this.mergeKv(this.initial.kv || []);
    this.initial = { records: {}, kv: null };
    this.state.synced = true;
    this.persist();
    this.scheduleUpload(first ? 0 : undefined);
    this.startKvPolling();
    this.reportIdle();
  }

  /** 앱이 목록을 준 뒤(불러오기 끝) 부른다: 서버의 첫 내용이 먼저 와 있으면 그때 합친다 */
  localLoaded() { this.tryBecomeReady(); }

  private decide(key: string, localHash: string | null, base: string | undefined, remote: RemoteRecord | RemoteKv, remoteHash: string | null): 'accept' | 'keep' | 'same' {
    if (localHash === remoteHash) return 'same';
    // 내가 올린 것이 돌아온 것: 그사이 또 고쳤으면 그 고침을 남긴다
    if (this.inflight.has(key) && this.inflight.get(key) === remoteHash) return 'keep';
    const localDirty = localHash === null ? base !== undefined : localHash !== base;
    if (!localDirty) return 'accept';
    // 이 기기만 고쳤다(서버는 기준값 그대로)
    const remoteDirty = remoteHash === null ? base !== undefined : remoteHash !== base;
    if (!remoteDirty) return 'keep';
    // 둘 다 고쳤다: 더 나중에 고친 쪽(이 기기에서 고친 시각을 모르면 서버 쪽)
    const changedAt = this.state.changedAt[key];
    return changedAt !== undefined && changedAt > (remote.updatedAt || 0) ? 'keep' : 'accept';
  }

  private mergeRecords(collection: CloudCollection, changes: RemoteRecord[]): boolean {
    const base = this.state.base[collection];
    const localJson = this.localJson[collection];
    const localHash = this.localHash[collection];
    const decisions: Decision[] = [];
    let kept = false;
    changes.forEach(remote => {
      const key = `${collection}:${remote.id}`;
      const localText = localJson.get(remote.id);
      const remoteHash = remote.json === null ? null : cloudHash(remote.json);
      const verdict = this.decide(key, localHash.get(remote.id) ?? null, base[remote.id], remote, remoteHash);
      if (remoteHash === null) delete base[remote.id];
      else base[remote.id] = remoteHash;
      if (verdict === 'same') { if (!this.inflight.has(key)) delete this.state.changedAt[key]; return; }
      if (verdict === 'keep') { kept = true; return; }
      delete this.state.changedAt[key];
      decisions.push({ id: remote.id, json: remote.json, expect: localText === undefined ? null : localText });
    });
    this.persist();
    if (decisions.length) {
      // 반영한 뒤의 목록을 미리 알아 두어(다시 올리지 않게) 앱에 넘긴다
      const apply = (previous: WithId[]) => applyRecordDecisions(previous, decisions);
      const next = apply(this.local[collection] || []);
      const { json, hashes } = this.readList(collection, next);
      this.local[collection] = next;
      this.localJson[collection] = json;
      this.localHash[collection] = hashes;
      this.options.applyRecords(collection, apply);
    }
    return kept;
  }

  private readKv(key: string): string | undefined {
    try { return this.options.storage.getItem(key) ?? undefined; } catch { return undefined; }
  }

  private mergeKv(changes: RemoteKv[]): boolean {
    const applied: string[] = [];
    let kept = false;
    changes.forEach(remote => {
      if (!CLOUD_KV_KEYS.includes(remote.key)) return;
      const key = `kv:${remote.key}`;
      const localText = this.readKv(remote.key);
      const remoteHash = remote.value === null ? null : cloudHash(remote.value);
      const verdict = this.decide(key, localText === undefined ? null : cloudHash(localText), this.state.kvBase[remote.key], remote, remoteHash);
      if (remoteHash === null) delete this.state.kvBase[remote.key];
      else this.state.kvBase[remote.key] = remoteHash;
      if (verdict === 'same') { if (!this.inflight.has(key)) delete this.state.changedAt[key]; return; }
      if (verdict === 'keep') { kept = true; return; }
      delete this.state.changedAt[key];
      try {
        if (remote.value === null) this.options.storage.removeItem(remote.key);
        else this.options.storage.setItem(remote.key, remote.value);
        applied.push(remote.key);
      } catch { /* 자리가 없으면 그대로 */ }
    });
    this.persist();
    if (applied.length) this.options.onKvApplied?.(applied);
    return kept;
  }

  /* ───────── 올리기 ───────── */

  private pendingRecordWrites(collection: CloudCollection): CloudWrite[] {
    const base = this.state.base[collection];
    const json = this.localJson[collection];
    const hashes = this.localHash[collection];
    const writes: CloudWrite[] = [];
    json.forEach((text, id) => {
      const hash = hashes.get(id) as string;
      const key = `${collection}:${id}`;
      if (base[id] === hash || this.inflight.get(key) === hash) return;
      if (text.length > MAX_CLOUD_DOC_CHARS) { this.tooLarge.add(key); return; }
      this.tooLarge.delete(key);
      writes.push({ kind: 'record', collection, id, json: text });
    });
    Object.keys(base).forEach(id => {
      const key = `${collection}:${id}`;
      if (!json.has(id) && this.inflight.get(key) !== null) writes.push({ kind: 'record', collection, id, json: null });
    });
    return writes;
  }

  private pendingKvWrites(): CloudWrite[] {
    const writes: CloudWrite[] = [];
    CLOUD_KV_KEYS.forEach(name => {
      const value = this.readKv(name);
      const key = `kv:${name}`;
      const hash = value === undefined ? undefined : cloudHash(value);
      const base = this.state.kvBase[name];
      if (hash === base) return;
      if (value === undefined) {
        if (base !== undefined && this.inflight.get(key) !== null) writes.push({ kind: 'kv', key: name, value: null });
        return;
      }
      if (this.inflight.get(key) === hash) return;
      if (value.length > MAX_CLOUD_DOC_CHARS) { this.tooLarge.add(key); return; }
      writes.push({ kind: 'kv', key: name, value });
    });
    return writes;
  }

  private scheduleUpload(delay = this.options.uploadDelay ?? 1500) {
    if (this.stopped) return;
    this.clearTimer(this.uploadTimer);
    this.uploadTimer = this.setTimer(() => { this.uploadTimer = null; void this.flush(); }, delay);
  }

  private startKvPolling() {
    const interval = this.options.kvPollInterval ?? 3000;
    const tick = () => {
      if (this.stopped) return;
      const writes = this.pendingKvWrites();
      if (writes.length) {
        // 새로 고친 것이면(지난번에 본 값과 다르면) 고친 시각을 적는다
        writes.forEach(write => {
          if (write.kind !== 'kv') return;
          const hash = write.value === null ? null : cloudHash(write.value);
          if (this.kvSeen.get(write.key) === hash) return;
          this.kvSeen.set(write.key, hash);
          this.state.changedAt[`kv:${write.key}`] = this.now;
        });
        this.persist();
        this.scheduleUpload();
      }
      this.kvTimer = this.setTimer(tick, interval);
    };
    this.kvTimer = this.setTimer(tick, interval);
  }

  /** 지금 모인 고침을 바로 올린다 */
  async flush(): Promise<void> {
    if (!this.ready || this.stopped) return;
    const writes = [...CLOUD_COLLECTIONS.flatMap(collection => this.pendingRecordWrites(collection)), ...this.pendingKvWrites()];
    if (!writes.length) { this.reportIdle(); return; }
    const keyOf = (write: CloudWrite) => (write.kind === 'record' ? `${write.collection}:${write.id}` : `kv:${write.key}`);
    const hashOf = (write: CloudWrite) => {
      const text = write.kind === 'record' ? write.json : write.value;
      return text === null ? null : cloudHash(text);
    };
    writes.forEach(write => this.inflight.set(keyOf(write), hashOf(write)));
    this.status('syncing');
    // 한 번에 400개 · 글 400만 자까지(서버 한도: 500개 · 10MiB)
    const chunks: CloudWrite[][] = [];
    let current: CloudWrite[] = [];
    let size = 0;
    writes.forEach(write => {
      const length = (write.kind === 'record' ? write.json : write.value)?.length ?? 0;
      if (current.length && (current.length >= 400 || size + length > 4_000_000)) { chunks.push(current); current = []; size = 0; }
      current.push(write);
      size += length;
    });
    if (current.length) chunks.push(current);
    for (const chunk of chunks) {
      try {
        await this.options.backend.write(chunk);
        if (this.stopped) return;
        chunk.forEach(write => {
          const key = keyOf(write);
          const hash = hashOf(write);
          if (this.inflight.get(key) === hash) this.inflight.delete(key);
          if (write.kind === 'record') {
            if (hash === null) delete this.state.base[write.collection][write.id];
            else this.state.base[write.collection][write.id] = hash;
          } else if (hash === null) delete this.state.kvBase[write.key];
          else this.state.kvBase[write.key] = hash;
          // 올린 뒤에 다시 고치지 않았으면 고친 시각을 지운다
          const current = write.kind === 'record' ? (this.localHash[write.collection].get(write.id) ?? null) : (() => {
            const text = this.readKv(write.key);
            return text === undefined ? null : cloudHash(text);
          })();
          if (current === hash) delete this.state.changedAt[key];
        });
        this.lastError = '';
        this.persist();
      } catch (error) {
        chunk.forEach(write => this.inflight.delete(keyOf(write)));
        this.lastError = describeCloudError(error);
        this.status('error', this.lastError);
        // 잠시 뒤 다시
        this.scheduleUpload(15000);
        return;
      }
    }
    // 올리는 사이에 또 고친 것이 있으면 이어서
    if (this.hasLocalChanges()) this.scheduleUpload();
    this.reportIdle();
  }
}

/** 서버에서 정한 것을 목록에 반영한다: 바꾸기 · 더하기(맨 뒤) · 빼기. 앱 쪽 목록이 그사이 또 바뀌었으면(expect와 다르면) 그 항목은 두고 다음에 다시 맞춘다 */
export const applyRecordDecisions = <T extends WithId>(previous: T[], decisions: readonly Decision[]): T[] => {
  if (!decisions.length) return previous;
  const byId = new Map(decisions.map(decision => [decision.id, decision]));
  const seen = new Set<string>();
  const next: T[] = [];
  let changed = false;
  previous.forEach(item => {
    const decision = byId.get(item.id);
    if (!decision) { next.push(item); return; }
    seen.add(item.id);
    const current = JSON.stringify(item);
    if (decision.expect !== null && decision.expect !== undefined && decision.expect !== current) { next.push(item); return; }
    changed = true;
    if (decision.json === null) return;
    next.push(JSON.parse(decision.json) as T);
  });
  decisions.forEach(decision => {
    if (seen.has(decision.id) || decision.json === null) return;
    // 이 기기에 없던 것(또는 그사이 지운 것): expect가 null이면 없던 것이라 더한다
    if (decision.expect !== null && decision.expect !== undefined) return;
    changed = true;
    next.push(JSON.parse(decision.json) as T);
  });
  return changed ? next : previous;
};

/** 오류를 사람이 읽을 말로 */
export const describeCloudError = (error: unknown): string => {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code.includes('permission-denied')) return '권한이 없어요(Firestore 규칙을 확인해 주세요)';
  if (code.includes('unauthorized-domain')) return '이 주소는 로그인이 허용되지 않았어요(Authentication → 승인된 도메인)';
  if (code.includes('popup-blocked')) return '로그인 창이 막혔어요. 다시 눌러 주세요';
  if (code.includes('popup-closed') || code.includes('cancelled-popup')) return '로그인 창이 닫혔어요';
  if (code.includes('internal-error')) return '로그인 창을 열지 못했어요(인터넷 연결과 승인된 도메인을 확인해 주세요)';
  if (code.includes('operation-not-allowed')) return '구글 로그인이 꺼져 있어요(Authentication → 로그인 방법 → Google 사용 설정)';
  if (code.includes('network') || code.includes('unavailable')) return '인터넷에 연결되지 않았어요';
  if (code.includes('resource-exhausted')) return '오늘 무료 사용량을 넘었어요(내일 다시 이어져요)';
  if (code.includes('failed-precondition')) return 'Firestore 데이터베이스가 아직 없어요(Firestore Database → 데이터베이스 만들기)';
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message ? `동기화 오류: ${message.slice(0, 80)}` : '동기화 오류';
};
