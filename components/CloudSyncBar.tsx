import React, { useEffect, useRef, useState } from 'react';
import type { StudyLog, Subject, TagDefinition } from '../types';
import { CloudCollection, CloudStatus, CloudSyncEngine, describeCloudError } from '../utils/cloudSync';
// firebaseCloud는 작다(Firebase 본체는 그 안에서 필요할 때 불러온다). 바로 불러 두어야 로그인 창을 누른 순간에 연다
import { CloudUser, createFirestoreBackend, isCloudHostAllowed, signInCloud, signOutCloud, watchCloudUser } from '../utils/firebaseCloud';

/**
 * 12월 19일 "컴터하고 패드하고 데이터를 공유": 구글 계정으로 로그인하면 과목 · 기록 · 폴더 · 세션 노트 · 설정을 기기 사이에 맞춘다.
 * 로그인하지 않으면 전처럼 이 기기에만 저장한다. 로그아웃해도 이 기기의 기록은 그대로 남는다.
 */

type Setter<T> = (update: (previous: T[]) => T[]) => void;

export interface CloudSyncState {
  /** 이 주소에서 쓸 수 있는가(아니면 단추를 숨긴다) */
  available: boolean;
  user: CloudUser | null;
  /** 로그인 모듈을 아직 못 불렀거나 로그인 상태를 확인하는 중 */
  checking: boolean;
  status: CloudStatus | 'off';
  detail?: string;
  signIn: () => void;
  signOut: () => void;
  syncNow: () => void;
}

export const useCloudSync = ({ storageLoaded, subjects, logs, tags, setSubjects, setLogs, setTags }: {
  storageLoaded: boolean;
  subjects: Subject[];
  logs: StudyLog[];
  tags: TagDefinition[];
  setSubjects: Setter<Subject>;
  setLogs: Setter<StudyLog>;
  setTags: Setter<TagDefinition>;
}): CloudSyncState => {
  const [user, setUser] = useState<CloudUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [status, setStatus] = useState<CloudStatus | 'off'>('off');
  const [detail, setDetail] = useState<string | undefined>();
  const engine = useRef<CloudSyncEngine | null>(null);
  const latest = useRef({ subjects, logs, tags });
  latest.current = { subjects, logs, tags };
  const setters = useRef({ setSubjects, setLogs, setTags });
  setters.current = { setSubjects, setLogs, setTags };

  const available = isCloudHostAllowed();
  // 로그인 상태를 지켜본다(로그인 모듈은 이때 미리 불러 둔다)
  useEffect(() => {
    if (!available) return undefined;
    let stop: (() => void) | null = null;
    let cancelled = false;
    watchCloudUser(next => { setUser(next); setChecking(false); })
      .then(unsubscribe => { if (cancelled) unsubscribe(); else stop = unsubscribe; })
      .catch(error => { setChecking(false); setDetail(describeCloudError(error)); });
    return () => { cancelled = true; stop?.(); };
  }, [available]);

  // 로그인했고 이 기기 기록을 다 불러왔으면 동기화를 시작한다
  useEffect(() => {
    if (!user || !storageLoaded) { setStatus('off'); return undefined; }
    let cancelled = false;
    let current: CloudSyncEngine | null = null;
    setStatus('connecting');
    createFirestoreBackend(user.uid).then(backend => {
      if (cancelled) return;
      const apply = (collection: CloudCollection, update: (previous: Array<{ id: string }>) => Array<{ id: string }>) => {
        const { setSubjects: subjectsSetter, setLogs: logsSetter, setTags: tagsSetter } = setters.current;
        if (collection === 'subjects') subjectsSetter(previous => update(previous) as Subject[]);
        else if (collection === 'logs') logsSetter(previous => update(previous) as StudyLog[]);
        else tagsSetter(previous => update(previous) as TagDefinition[]);
      };
      current = new CloudSyncEngine({
        uid: user.uid,
        backend,
        storage: window.localStorage,
        applyRecords: apply,
        onStatus: (next, text) => { if (!cancelled) { setStatus(next); setDetail(text); } },
        onKvApplied: keys => window.dispatchEvent(new CustomEvent('swp-cloud-kv', { detail: keys }))
      });
      engine.current = current;
      current.start();
      current.setLocal('subjects', latest.current.subjects);
      current.setLocal('logs', latest.current.logs);
      current.setLocal('tags', latest.current.tags);
      current.localLoaded();
    }).catch(error => { if (!cancelled) { setStatus('error'); setDetail(describeCloudError(error)); } });
    return () => {
      cancelled = true;
      current?.stop();
      if (engine.current === current) engine.current = null;
    };
  }, [user, storageLoaded]);

  useEffect(() => { engine.current?.setLocal('subjects', subjects); }, [subjects]);
  useEffect(() => { engine.current?.setLocal('logs', logs); }, [logs]);
  useEffect(() => { engine.current?.setLocal('tags', tags); }, [tags]);

  // 화면을 떠날 때(다른 앱 · 탭) 남은 고침을 바로 올린다
  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden') void engine.current?.flush(); };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', flush); window.removeEventListener('pagehide', flush); };
  }, []);

  return {
    available,
    user,
    checking,
    status,
    detail,
    signIn: () => {
      setDetail(undefined);
      // 로그인 모듈은 처음 화면을 열 때 이미 불러 두었다: 누른 그 순간에 창을 연다
      signInCloud().catch(error => setDetail(describeCloudError(error)));
    },
    signOut: () => {
      engine.current?.stop();
      engine.current = null;
      signOutCloud().catch(error => setDetail(describeCloudError(error)));
    },
    syncNow: () => { void engine.current?.flush(); }
  };
};

const STATUS_TEXT: Record<CloudStatus | 'off', string> = {
  off: '동기화 꺼짐',
  connecting: '연결 중…',
  syncing: '맞추는 중…',
  synced: '동기화됨',
  offline: '오프라인 · 이어지면 올려요',
  error: '동기화 오류'
};

export const CloudSyncBar: React.FC<{ sync: CloudSyncState }> = ({ sync }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: MouseEvent | TouchEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); };
  }, [open]);

  if (!sync.available) return null;
  if (!sync.user) {
    return (
      <div className="flex flex-col items-start gap-1 md:items-end">
        <button type="button" data-testid="cloud-sign-in" disabled={sync.checking} onClick={sync.signIn}
          className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-xl border-2 border-indigo-200 bg-white px-4 text-[15px] font-black text-indigo-800 hover:bg-indigo-50 disabled:opacity-50">
          <span aria-hidden="true">☁️</span>{sync.checking ? '준비 중…' : '기기 동기화 켜기'}
        </button>
        {sync.detail && <p data-testid="cloud-detail" className="max-w-xs text-[13px] font-bold text-rose-700">{sync.detail}</p>}
      </div>
    );
  }

  const tone = sync.status === 'error' ? 'border-rose-300 bg-rose-50 text-rose-800'
    : sync.status === 'offline' ? 'border-amber-300 bg-amber-50 text-amber-900'
      : sync.status === 'synced' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
        : 'border-indigo-200 bg-indigo-50 text-indigo-800';
  return (
    <div ref={box} className="relative flex flex-col items-start gap-1 md:items-end">
      <button type="button" data-testid="cloud-status" data-status={sync.status} aria-expanded={open} onClick={() => setOpen(value => !value)}
        className={`inline-flex h-11 max-w-full items-center gap-2 whitespace-nowrap rounded-xl border-2 px-4 text-[15px] font-black ${tone}`}>
        <span aria-hidden="true">{sync.status === 'error' ? '⚠️' : '☁️'}</span>
        {STATUS_TEXT[sync.status]}
        <span className="truncate text-[13px] font-bold opacity-70">· {sync.user.name}</span>
      </button>
      {sync.detail && <p data-testid="cloud-detail" className="max-w-xs text-[13px] font-bold text-rose-700">{sync.detail}</p>}
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-40 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <p className="px-2 py-1.5 text-[13px] font-bold leading-snug text-slate-600">
            이 계정으로 로그인한 기기끼리 과목 · 기록 · 폴더 · 세션 노트 · 설정이 맞춰져요.
          </p>
          <button type="button" role="menuitem" data-testid="cloud-sync-now" onClick={() => { sync.syncNow(); setOpen(false); }}
            className="flex h-11 w-full items-center rounded-lg px-3 text-left text-[15px] font-black text-slate-800 hover:bg-slate-100">
            지금 맞추기
          </button>
          <button type="button" role="menuitem" data-testid="cloud-sign-out" onClick={() => { sync.signOut(); setOpen(false); }}
            className="flex h-11 w-full items-center rounded-lg px-3 text-left text-[15px] font-black text-rose-700 hover:bg-rose-50">
            이 기기 동기화 끄기(로그아웃)
          </button>
          <p className="px-2 pb-1 text-[12px] font-bold text-slate-500">꺼도 이 기기의 기록은 그대로 남아요.</p>
        </div>
      )}
    </div>
  );
};
