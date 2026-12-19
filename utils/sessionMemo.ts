export const SESSION_MEMO_KEY = 'swp_session_memos';
export const SESSION_MEMO_RECORDS_KEY = 'swp_session_memo_records_v1';

export interface SessionMemoRecord {
  /** 2 = `**…**` 안만 능력적 집합(분류기준)으로 읽는 글(12월 19일). 1 = 예전 글(첫 `[ ]`를 읽던 것) */
  version: 1 | 2;
  text: string;
  classificationCriterion: string | null;
}

type MemoStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * 예전 규칙: 글에서 맨 처음 나오는 `[ ]` 하나(와 `:` `;` `<`로 바로 이어 쓴 `[ ]`들)를 분류기준으로 읽는다.
 * 지금은 `**…**` 안에서만 이 규칙을 쓰고, 예전 글을 옮길 때 그 자리를 알려 준다(start ~ end).
 */
export const legacySessionCriterion = (text: string): { criterion: string; start: number; end: number } | null => {
  let depth = 0;
  let start = -1;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '[') {
      if (depth === 0) start = index;
      depth += 1;
    } else if (text[index] === ']' && depth > 0) {
      depth -= 1;
      if (depth > 0) continue;
      const content = text.slice(start + 1, index).trim();
      if (!content) continue;
      // `[a]:[b];[c]`처럼 칸마다 괄호를 쓴 꼴도 `[a:b;c]`와 같다(29일: 세션의 `[a]:[b]`가 `a`만 읽히던 것)
      let joined = content;
      let at = index + 1;
      for (;;) {
        let next = at;
        while (next < text.length && /[^\S\n]/.test(text[next])) next += 1;
        if (!/[:;<]/.test(text[next] ?? '')) break;
        const mark = text[next];
        next += 1;
        while (next < text.length && /[^\S\n]/.test(text[next])) next += 1;
        if (text[next] !== '[') break;
        const close = text.indexOf(']', next);
        const inner = close > next ? text.slice(next + 1, close).trim() : '';
        if (!inner || inner.includes('[') || inner.includes('\n')) break;
        joined += `${mark}${inner}`;
        at = close + 1;
      }
      return { criterion: joined, start, end: at };
    }
  }
  return null;
};

/** `**…**`로 감싼 곳들(안쪽 글과 자리). 닫는 `**`가 없는 것은 감싼 것이 아니다 */
export const sessionStarSpans = (text: string): Array<{ start: number; end: number; inner: string }> => {
  const spans: Array<{ start: number; end: number; inner: string }> = [];
  let from = 0;
  for (;;) {
    const open = text.indexOf('**', from);
    if (open < 0) break;
    const close = text.indexOf('**', open + 2);
    if (close < 0) break;
    spans.push({ start: open, end: close + 2, inner: text.slice(open + 2, close) });
    from = close + 2;
  }
  return spans;
};

/**
 * 12월 19일 "세션 노트에 ** 안에 있는 것만 능력적 집합으로 하고 나머지는 그냥 노트로": `**[개념:정의]**`(또는 `**개념:정의**`)처럼
 * `**` 안에 쓴 것만 분류기준이다. 안에 `[ ]`가 있으면 예전처럼 그 `[ ]`를 읽고, 없으면 안쪽 글 그대로. 밖에 쓴 글 · 링크 · `[ ]`는 그냥 메모다.
 */
const starCriterion = (inner: string): string | null => {
  const trimmed = inner.trim();
  if (!trimmed) return null;
  return trimmed.includes('[') ? legacySessionCriterion(trimmed)?.criterion ?? null : trimmed;
};

export const createSessionMemoRecord = (text: string): SessionMemoRecord => {
  // 12월 19일 점검: 기준처럼 생긴 것(`[ ]`나 `:` `;` `<`가 든 것)을 먼저 고른다 — 앞에 강조로 쓴 `**중요**`가 기준을 가로채지 않게.
  // 그런 것이 없으면 맨 처음 `**` 안의 글
  const criteria = sessionStarSpans(text).map(span => ({ inner: span.inner, criterion: starCriterion(span.inner) })).filter(item => item.criterion);
  const shaped = criteria.find(item => item.inner.includes('[') || /[:;<]/.test(item.inner));
  return { version: 2, text, classificationCriterion: (shaped ?? criteria[0])?.criterion ?? null };
};

/** 예전 글을 옮긴다: `**`가 없고 예전 규칙으로 기준이 있던 글은 그 `[ ]`를 `**`로 감싸서 같은 기준이 계속 걸리게 한다 */
export const migrateLegacySessionMemo = (text: string): string => {
  const legacy = legacySessionCriterion(text);
  if (!legacy) return text;
  // 이미 새 규칙으로 같은 기준이 읽히면 그대로(예: 벌써 `**[개념:정의]**`로 쓴 글)
  if (createSessionMemoRecord(text).classificationCriterion === legacy.criterion) return text;
  const wrapped = `${text.slice(0, legacy.start)}**${text.slice(legacy.start, legacy.end)}**${text.slice(legacy.end)}`;
  if (createSessionMemoRecord(wrapped).classificationCriterion === legacy.criterion) return wrapped;
  // 12월 19일 점검: 글에 짝이 안 맞는 `**`가 있어 감싼 자리가 어긋나면, 기준을 맨 앞 줄에 따로 적어 같은 기준이 걸리게 한다
  return `**[${legacy.criterion}]**\n${text}`;
};

const readMap = (storage: MemoStorage, key: string): Record<string, unknown> => {
  try {
    const value = JSON.parse(storage.getItem(key) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
};

export const readSessionMemoRecords = (storage: MemoStorage = localStorage): Record<string, SessionMemoRecord> => {
  const legacy = readMap(storage, SESSION_MEMO_KEY);
  const saved = readMap(storage, SESSION_MEMO_RECORDS_KEY);
  const records: Record<string, SessionMemoRecord> = {};
  let migrated = false;
  for (const id of new Set([...Object.keys(saved), ...Object.keys(legacy)])) {
    const record = saved[id] as Partial<SessionMemoRecord> | undefined;
    const stored = typeof legacy[id] === 'string' ? legacy[id] as string
      : (record?.version === 1 || record?.version === 2) && typeof record.text === 'string' ? record.text : undefined;
    if (stored === undefined) continue;
    // 새 규칙(version 2)으로 저장한 적이 없는 글은 한 번 옮긴다(예전 기준 `[ ]`를 `**`로 감싼다)
    const text = record?.version === 2 ? stored : migrateLegacySessionMemo(stored);
    if (text !== stored) migrated = true;
    records[id] = createSessionMemoRecord(text);
  }
  const serialized = JSON.stringify(records);
  if (storage.getItem(SESSION_MEMO_RECORDS_KEY) !== serialized) storage.setItem(SESSION_MEMO_RECORDS_KEY, serialized);
  if (migrated) {
    storage.setItem(SESSION_MEMO_KEY, JSON.stringify(Object.fromEntries(Object.entries(records).map(([key, item]) => [key, item.text]))));
  }
  return records;
};

export const readSessionMemos = (storage: MemoStorage = localStorage): Record<string, string> => (
  Object.fromEntries(Object.entries(readSessionMemoRecords(storage)).map(([id, record]) => [id, record.text]))
);

export const writeSessionMemo = (subjectId: string, memo: string, storage: MemoStorage = localStorage) => {
  const id = subjectId || 'global';
  const records = readSessionMemoRecords(storage);
  records[id] = createSessionMemoRecord(memo);
  storage.setItem(SESSION_MEMO_RECORDS_KEY, JSON.stringify(records));
  storage.setItem(SESSION_MEMO_KEY, JSON.stringify(Object.fromEntries(
    Object.entries(records).map(([key, record]) => [key, record.text])
  )));
};
