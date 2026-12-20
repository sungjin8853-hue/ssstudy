import { readReviewFieldOverride, reviewGroups } from './reviewFieldOverride';
import { isReviewSlash } from './reviewSlash';
import { REVIEW_MEMO_TOGGLE_END, REVIEW_MEMO_TOGGLE_START } from './reviewMemo';
import { blankTitleCriteria, noteCriterionOf, parseCriterionLabels, splitTitleCriteria, topLevelCuts } from './noteDiagram';
import { isNoteShorthandOn, relationMarks, trailingRelation } from './noteShorthand';
import { findWebLinks, reviewQuotes } from './reviewQuote';
import { hasLogicMark } from './noteLogicMarks';
import { matchingBracket } from './setExpression';
import { openTailOf } from './noteOpenTail';
import { expandSlashLinesMapped, nestRowsOf } from './noteNest';
import { isTemplateLine } from './noteTemplate';
import { fillFrame, isFrameTitle, subFrameOf, unfillFrame } from './noteFrame';

/**
 * 연결·첨가 합치기.
 *
 * 나중 페이지에 쓴 줄(S)이 이전 페이지의 같은 속성(토글 경로) 안에 있는 줄(E)과 이름이 겹치면 E에 합친다.
 *  - 겹치는 칸이 둘 이상이면 "연결": S의 새 칸을 겹친 칸 뒤에 이어 붙인다(뒤에 이미 같은 위치의 칸이 있으면 그 칸에 `,`로, 3일).
 *  - 겹치는 칸이 S의 맨 앞 하나뿐이면 "첨가": 같은 위치(칸 번호 · 칸 이름 · `[ ]`)인데 내용만 다르면 그 칸에 `,`로 더하고(칸이 둘 이상이면 `,(B:C)`, 3일),
 *    위치가 다르게 `[ ]`를 붙여 쓴 칸은 새 `:` 칸으로 붙인다.
 *    겹친 칸이 E의 맨 앞이 아니면 그 칸을 `(D:K)`로 묶는다(앞에서 K로만 갈 수 있다).
 *  - `,` 목록은 합집합, `-` 순서는 겹친 앞부분 뒤로 이어 붙인다.
 *  - 한 칸 안의 논리어(`,` `-` `=`)로 이은 낱말도 그 칸과 똑같이 겹침으로 본다: S의 맨 앞 칸이 E의 한 칸 안 낱말과 같으면 그 낱말을 `(C:D)`로 묶어 잇는다.
 *    칸 전체와 겹치는 합치기가 있으면 그쪽이 먼저다.
 * 겹치는 칸은 칸 번호(분류기준 위치)가 같아야 한다: 칸 번호는 줄 안에서 `:` `;` `<`를 센 번호이고, 같은 기호를 붙여 쓴 `::` `;;` `<<`는 칸 하나를 건너뛴다.
 *  - 쓴 칸마다 번호가 같으면 줄 전체를 다 쓰지 않아도 된다: E `[A] B:[D] C`에 S `[A] B:[D] C:[K] L`도, S `[A:D] B :: [K] L`도 `[A] B:[D] C:[K] L`이 된다.
 *  - 이름은 같은데 칸 번호가 다르면(E `a:b:c`의 c는 3번째, S `a:c:d`의 c는 2번째) 합치지 않는다. 줄의 맨 앞 칸만 어느 칸이든 겹칠 수 있다(아래 묶기).
 * 이미 들어 있는 글(S의 모든 칸이 E에 있음)은 바꾸지 않는다: 같은 글을 다시 합쳐도 결과가 같다.
 * 위치가 같아야 합친다(21:09 "위치가 같아야 합치는 건데 분류기준도 위치에 해당되는 값이야"):
 *  - 토글 경로가 같아야 하고, 겹치는 칸은 칸의 위치(그 칸 번호의 분류기준 칸 이름 · 칸에 붙인 `[ ]` · `:{이름}`)도 같아야 한다.
 *    분류기준은 가까운 것부터 줄 앞 `[개념:정의]` → 토글 제목의 기준 → 노트 맨 위 기준이다. 한쪽에만 기준이 있어도 위치가 다르다.
 *  - 같은 칸에 붙일 때도 그 칸의 위치가 같아야 한다(`[인물:업적] 세종:한글`에 `[인물:출생] 세종:1397년`은 합치지 않는다).
 *  - 새로 붙는 칸이 E에서 다른 칸 이름을 받게 되거나 `( )` 안으로 들어가 이름을 잃으면 원래 이름을 `:{이름}`으로 적어 위치를 그대로 둔다.
 */
export type NoteMergeKind = 'link' | 'add' | 'group';

/**
 * labels: 줄 앞에 기준이 없을 때 이 줄의 칸 번호마다 이어받은 칸 이름(토글 제목 · 노트 맨 위 분류기준, 열린 제목의 칸 수만큼 당긴 것).
 */
export interface NoteStatement { line: number; start: number; end: number; text: string; path: string[]; labels?: string[];
  /** 형식 토글(`> A:#:V:#`) 밑 줄(4일): text는 형식에 넣은 글이고, 고칠 때는 이 형식으로 다시 아래 줄 글(original)로 돌린다 */
  frame?: { text: string; original: string } }

/** 합칠 때 칸의 위치를 비교하는 바깥 정보. null이면 위치를 보지 않는다(같은 줄에서 만든 글을 다시 합칠 때). */
export interface MergePositions {
  existing?: readonly string[];
  incoming?: readonly string[];
  /** 가장 안쪽 토글 이름: 줄 앞 `[이름]`이 이것과 같으면 따로 쓴 위치가 아니다 */
  existingScope?: string;
  incomingScope?: string;
}
export interface MergeSource { id: string; memo: string }
export interface MergeUpdate {
  logId: string;
  before: string;
  after: string;
  steps: { statement: string; kind: NoteMergeKind }[];
}

/** 비교용 글: 공백을 뺀다. 영문 대소문자는 구별한다(`Co` 코발트와 `CO` 일산화탄소가 다르다 — 대소문자를 같게 볼지는 결정이 필요). */
const norm = (text: string) => text.replace(/\s+/g, '');
const CRITERION_PREFIX = /^(\[[^\]\n]*\]\s*)+/;
const stripCriterion = (text: string) => text.trim().replace(CRITERION_PREFIX, '');
const hasCriterion = (text: string) => CRITERION_PREFIX.test(text.trim());
const nameOf = (field: string) => norm(stripCriterion(field));

/** 칸 글 맨 앞의 `[ ]`들(안쪽에 `[ ]`가 겹쳐도 짝이 맞는 것 하나씩) */
const leadingMarks = (field: string): string[] => {
  let rest = field.trim();
  const marks: string[] = [];
  for (let end = matchingBracket(rest, 0); end > 0; end = matchingBracket(rest, 0)) {
    marks.push(rest.slice(1, end).trim());
    rest = rest.slice(end + 1).trimStart();
  }
  return marks.filter(Boolean);
};
/** 분류기준 `[개념:정의]`인 `[ ]` 안 글인가(칸이 둘 이상이고 집합식이 아니다) */
const isCriterionMark = (mark: string) => topLevelCuts(mark, ':;<').length > 0 && !/[\[\]().,%]/.test(mark);
/** 줄 앞 칸의 분류기준(안쪽 글) */
const headCriterionOf = (chain: Chain) => leadingMarks(chain.fields[0]).filter(isCriterionMark).at(-1);
/** 칸 j가 스스로 적은 위치: 붙인 `[ ]`(기준이 아닌 것), 그다음 연결어 뒤 `{이름}`. 없으면 undefined. */
const ownPositionOf = (chain: Chain, j: number, scope?: string): string | undefined => {
  const own = leadingMarks(chain.fields[j]).filter(mark => !isCriterionMark(mark) && !(j === 0 && scope && norm(mark) === norm(scope)));
  if (own.length) return own.join('.');
  const override = j > 0 ? /\{([^{}\n]*)\}/.exec(chain.seps[j - 1] ?? '')?.[1]?.trim() : undefined;
  return override || undefined;
};
/** 칸 번호 col의 기준 칸 이름: 줄 앞 기준(또는 늘어난 기준)이 있으면 그것, 없으면 이어받은 이름 */
const columnLabelsOf = (chain: Chain, inherited: readonly string[] | undefined, criterion = headCriterionOf(chain)) => {
  const labels = criterion ? parseCriterionLabels(criterion) : inherited ?? [];
  return (col: number) => (labels[col] ?? '').trim();
};
const samePosition = (a: string, b: string) => norm(a) === norm(b);
/** 연결어에 칸 이름 `{이름}`을 붙인다(이미 이름이 있으면 그대로) */
const namedSeparator = (sep: string, label: string) => (label && !/\{[^{}\n]*\}/.test(sep) ? `${sep}{${label}}` : sep);

/** cols: 칸 번호(맨 앞 칸 0). 같은 기호를 붙여 쓴 `::`는 칸 하나를 건너뛰어 다음 칸의 번호가 둘 늘어난다. */
interface Chain { fields: string[]; seps: string[]; cols: number[] }

/** 붙여 쓴 같은 연결어의 길이(`::` → 2). 뒤에 붙은 `{이름}`은 세지 않는다. */
const runLength = (sep: string) => {
  let count = 0;
  while (count < sep.length && sep[count] === sep[0]) count += 1;
  return count;
};
/** 연결어를 `columns`칸 건너가는 길이로 다시 쓴다(같은 기호, 최소 1). */
const retimeSeparator = (sep: string, columns: number) => `${sep[0].repeat(Math.max(1, columns))}${sep.slice(runLength(sep))}`;

/** 관계 기호(`: ; <`)로 자른다(`=`는 칸 안의 논리어라 자르지 않는다). `:`/`;` 바로 뒤 `{이름}`은 기호의 일부로 둔다. */
export const parseNoteChain = (text: string): Chain => {
  const cuts = topLevelCuts(text, relationMarks());
  if (!cuts.length) return { fields: [text.trim()], seps: [], cols: [0] };
  const fields: string[] = [text.slice(0, cuts[0]).trim()];
  const seps: string[] = [];
  const cols: number[] = [0];
  let run = 1;
  cuts.forEach((cut, index) => {
    // 붙여 쓴 같은 기호(`::`)는 마지막 기호에서 칸을 자르고, 앞의 기호만큼 칸을 건너뛴다
    if (index + 1 < cuts.length && cuts[index + 1] === cut + 1 && text[cut + 1] === text[cut]) { run += 1; return; }
    const end = index + 1 < cuts.length ? cuts[index + 1] : text.length;
    const override = readReviewFieldOverride(text, cut + 1, end);
    seps.push(`${text[cut].repeat(run)}${override ? text.slice(override.start, override.end) : ''}`);
    fields.push(text.slice(override ? override.end : cut + 1, end).trim());
    cols.push(cols[cols.length - 1] + run);
    run = 1;
  });
  while (fields.length > 1 && !fields[fields.length - 1]) { fields.pop(); seps.pop(); cols.pop(); }
  return { fields, seps, cols };
};

const chainText = (chain: Pick<Chain, 'fields' | 'seps'>) => chain.fields.reduce((text, field, index) => (index === 0 ? field : `${text}${chain.seps[index - 1]}${field}`), '');

const splitTop = (text: string, delimiter: string): string[] => {
  // 단축어를 끄면 `-`와 `=`는 논리어가 아니라 글자라서 자르지 않는다
  if ((delimiter === '-' || delimiter === '=') && !isNoteShorthandOn()) return [text.trim()];
  const cuts = topLevelCuts(text, delimiter);
  const bounds = [-1, ...cuts, text.length];
  return bounds.slice(1).map((end, index) => text.slice(bounds[index] + 1, end).trim());
};

/** 글 전체가 짝이 맞는 `( )` 하나인가(`(B:A),(O:V)`는 아니다: 앞뒤 괄호가 서로 짝이 아니다, 3일 점검) */
const wholeGroup = (text: string) => text.length > 2 && text[0] === '(' && reviewGroups(text).closed.get(0) === text.length - 1;
/** 칸 안의 낱말들(괄호로 묶은 칸은 안쪽까지, `,`·`-`로 나뉜 칸은 낱낱이) */
const atomsOf = (field: string): string[] => {
  const text = stripCriterion(field);
  if (wholeGroup(text)) {
    const inner = text.slice(1, -1);
    return parseNoteChain(inner).fields.flatMap(atomsOf);
  }
  // `,`·`-`·`=`로 나뉜 낱말이 괄호 묶음이면 그 안쪽 낱말까지 푼다(`R=(B:C)`의 B·C)
  return splitTop(text, ',').flatMap(part => splitTop(part, '-')).flatMap(part => splitTop(part, '='))
    .flatMap(part => (wholeGroup(part) ? atomsOf(part) : groupedAtoms(part) ?? [norm(part)])).filter(Boolean);
};
/** 글 사이에 낀 `( )`(`(A:B) 안녕`)가 있는 낱말: 괄호 안의 낱말들과 괄호를 뺀 나머지 글이 모두 이 칸의 낱말이다. 괄호가 없으면 null. */
const groupedAtoms = (part: string): string[] | null => {
  const closed = reviewGroups(part).closed;
  const atoms: string[] = [];
  let rest = '';
  let cursor = 0;
  for (let at = 0; at < part.length; at += 1) {
    if (part[at] === '[') { const bracket = closed.get(at); if (bracket !== undefined) at = bracket; continue; }
    const close = part[at] === '(' ? closed.get(at) : undefined;
    // 빈 괄호 `()`(`[수열]()` 등)는 낱말이 없다: 그대로 두면 같은 글을 끝없이 다시 읽는다(3일 점검)
    if (close === undefined || close === at + 1) continue;
    atoms.push(...atomsOf(part.slice(at, close + 1)));
    rest += part.slice(cursor, at);
    cursor = close + 1;
    at = close;
  }
  if (!cursor) return null;
  rest += part.slice(cursor);
  return [...atoms, ...(norm(rest) ? [norm(rest)] : [])];
};
const chainAtoms = (chain: Chain) => chain.fields.flatMap(atomsOf);

const joinList = (items: string[], like: string, delimiter: string) => (
  items.join(delimiter === ',' && /,\s/.test(like) ? ', ' : delimiter)
);

/** 같은 자리의 두 `,` 목록을 한 칸으로(합집합). `=` `-`로 쓴 칸은 그대로 두므로 합치지 않는다(null). 이미 들어 있으면 같은 글. */
const mergeField = (existing: string, incoming: string): string | null => {
  const eItems = splitTop(existing, ',');
  const sItems = splitTop(incoming, ',');
  if (eItems.length > 1 || sItems.length > 1) {
    if (!sItems.some(item => eItems.some(other => norm(other) === norm(item)))) return null;
    const added = sItems.filter(item => !eItems.some(other => norm(other) === norm(item)));
    return added.length ? joinList([...eItems, ...added], existing, ',') : existing;
  }
  // 3일: `=` `-`로 쓴 칸은 내용 그대로다. 겹치는 낱말이 있어도 하나로 합치지 않는다(`F=G`와 `H=G`에서 F=H를 만들지 않는다).
  // 같은 위치에 내용만 다른 값이면 그 칸에 `,`로 그대로 더한다(아래 addToCell).
  return null;
};

/**
 * from번째 칸부터 끝까지를 한 덩어리로(`(B:C)`). `( )` 안의 `:`는 위의 기준과 이어지지 않으므로(18:16),
 * 위치 이름이 있던 안쪽 칸은 연결어에 `{이름}`을 붙여 그 이름을 그대로 둔다(positions[j]: 칸 j의 위치, 스스로 적은 것은 이미 글에 있다).
 */
const wrapTail = (chain: Chain, from: number, carry?: (j: number) => string): string => {
  const seps = chain.seps.slice(from).map((sep, offset) => (carry ? namedSeparator(sep, carry(from + offset + 1)) : sep));
  const tail = { fields: chain.fields.slice(from), seps };
  return tail.fields.length > 1 ? `(${chainText(tail)})` : tail.fields[0];
};

export interface ChainMerge { text: string; kind: NoteMergeKind; overlap: number }

/** 한 칸 안의 논리어: 단축어를 끄면 `-`·`=`는 글자라서 `,`만 남는다 */
const cellDelimiters = () => (isNoteShorthandOn() ? ',-=' : ',');

/**
 * S의 맨 앞 칸이 E의 어느 칸 안 낱말(`B,C`의 C · `p-q`의 q · `F=G`의 G)과 같고 칸 전체와는 겹치지 않을 때:
 * 그 낱말 하나만 `(C:D)`로 묶어 S의 나머지를 잇는다. 같은 낱말이 둘 이상이면 어디인지 알 수 없어 합치지 않는다.
 */
const mergeIntoCell = (e: Chain, s: Chain, existingText: string, fieldFits: (field: number) => boolean = () => true,
  carry?: (j: number) => string): ChainMerge | null => {
  const head = nameOf(s.fields[0]);
  if (!head || hasCriterion(s.fields[0])) return null;
  const hits: { field: number; start: number; end: number }[] = [];
  /**
   * 한 칸(또는 `( )` 안쪽)에서 head와 같은 낱말의 글자 범위를 모은다. `( )` 묶음 안은 `:` `;` `<`로 나뉜 값도 낱말이다(`A:(B,C)`의 B).
   * 묶음 안 전체가 그 낱말이면 괄호까지 한 덩어리로 본다(`(B)` → `(B:D)`).
   */
  const collect = (field: string, offset: number, group?: { start: number; end: number }) => {
    const delimiters = group ? `${cellDelimiters()}${relationMarks()}` : cellDelimiters();
    const cuts = topLevelCuts(field, delimiters);
    const bounds = [-1, ...cuts, field.length];
    const edges = reviewQuotes(field).edges;
    const closed = reviewGroups(field).closed;
    bounds.slice(1).forEach((end, order) => {
      // 따옴표 `'…'` 칸 가장자리의 따옴표 글자는 낱말이 아니다.
      let start = bounds[order] + 1;
      let stop = end;
      while (start < stop && (/\s/.test(field[start]) || edges.has(start))) start += 1;
      while (stop > start && (/\s/.test(field[stop - 1]) || edges.has(stop - 1))) stop -= 1;
      if (start >= stop) return;
      if (field[start] === '(' && closed.get(start) === stop - 1) {
        collect(field.slice(start + 1, stop - 1), offset + start + 1, { start: offset + start, end: offset + stop });
        return;
      }
      // 글 사이에 낀 `( )`(`(A:B) 안녕`)도 같은 칸 같은 위치의 값이라서 안쪽 낱말을 그 칸의 낱말과 똑같이 본다
      for (let at = start; at < stop; at += 1) {
        if (field[at] === '[') { const bracket = closed.get(at); if (bracket !== undefined) at = bracket; continue; }
        const close = field[at] === '(' ? closed.get(at) : undefined;
        if (close === undefined || close >= stop) continue;
        collect(field.slice(at + 1, close), offset + at + 1, { start: offset + at, end: offset + close + 1 });
        at = close;
      }
      // 맨 위 칸이 낱말 하나뿐이면 칸 전체와 겹치는 합치기가 먼저 읽는다
      if (!group && !cuts.length) return;
      if (norm(field.slice(start, stop)) !== head) return;
      const whole = group && cuts.length === 0;
      hits.push({ field: fieldIndexNow, start: whole ? group.start : offset + start, end: whole ? group.end : offset + stop });
    });
  };
  let fieldIndexNow = 0;
  e.fields.forEach((field, fieldIndex) => {
    fieldIndexNow = fieldIndex;
    // 그 낱말이 든 칸의 위치가 S 맨 앞 칸의 위치와 같아야 한다
    if (fieldFits(fieldIndex)) collect(field, 0);
  });
  if (hits.length !== 1) return null;
  const hit = hits[0];
  const sepAt = (j: number) => (carry ? namedSeparator(s.seps[j - 1], carry(j)) : s.seps[j - 1]);
  const tail = s.fields.slice(1).reduce((text, field, offset) => (offset === 0 ? field : `${text}${sepAt(offset + 1)}${field}`), '');
  const group = `(${s.fields[0].trim()}${sepAt(1)}${tail})`;
  const fields = [...e.fields];
  fields[hit.field] = `${fields[hit.field].slice(0, hit.start)}${group}${fields[hit.field].slice(hit.end)}`;
  const text = chainText({ fields, seps: e.seps });
  // 칸 전체와 겹치는 합치기(1 이상)보다 뒤에 오도록 겹침을 0.5로 둔다
  return text === existingText.trim() ? null : { text, kind: 'group', overlap: 0.5 };
};

/** S의 모든 낱말이 E에 이미 있고 맨 앞 칸 이름도 같은가(같은 글을 다시 쓴 것). 이 경우 S는 다른 줄에 합치지 않는다. */
export const noteChainContains = (existingText: string, incomingText: string, positions: MergePositions | null = {}): boolean => {
  const e = parseNoteChain(existingText);
  const s = parseNoteChain(incomingText);
  if (e.fields.length < 2 || s.fields.length < 2) return false;
  if (!nameOf(s.fields[0]) || nameOf(e.fields[0]) !== nameOf(s.fields[0])) return false;
  // 맨 앞 칸의 위치가 다르면 같은 글이 아니다(다른 자리에 쓴 같은 낱말)
  if (positions && !samePosition(ownPositionOf(e, 0, positions.existingScope) ?? columnLabelsOf(e, positions.existing)(0),
    ownPositionOf(s, 0, positions.incomingScope) ?? columnLabelsOf(s, positions.incoming)(0))) return false;
  const eAtoms = new Set(chainAtoms(e));
  return chainAtoms(s).every(atom => eAtoms.has(atom));
};

/**
 * E에 S를 합친 결과. 합칠 수 없거나 바꿀 것이 없으면 null.
 * positions: 칸의 위치를 비교할 바깥 정보(이어받은 칸 이름 · 토글 이름). 생략하면 줄에 쓴 것(줄 앞 기준 · 칸의 `[ ]` · `:{이름}`)만 본다. null이면 위치를 보지 않는다.
 */
export const mergeNoteChains = (existingText: string, incomingText: string, positions: MergePositions | null = {}): ChainMerge | null => {
  const e = parseNoteChain(existingText);
  const s = parseNoteChain(incomingText);
  if (e.fields.length < 2 || s.fields.length < 2) return null;
  const eAtoms = new Set(chainAtoms(e));
  if (chainAtoms(s).every(atom => eAtoms.has(atom))) return null;

  // E의 칸들: field(글) · before(앞 칸과 이은 기호) · col(칸 번호). 새 칸은 칸 번호에 맞는 자리에 끼운다.
  interface Cell { field: string; before: string; col: number }
  const cells: Cell[] = e.fields.map((field, i) => ({ field, before: i ? e.seps[i - 1] : '', col: e.cols[i] }));
  const original = [...cells];
  const textOf = () => cells.reduce((text, cell, i) => (i === 0 ? cell.field : `${text}${cell.before}${cell.field}`), '');
  /** 칸 번호 col에 새 칸을 끼운다: 맨 뒤면 그만큼 건너뛰어 잇고, E가 건너뛴 자리(E의 `::`)면 그 자리를 채운다. */
  const place = (field: string, col: number, mark: string, label = '') => {
    const last = cells[cells.length - 1];
    if (col > last.col) { cells.push({ field, before: namedSeparator(retimeSeparator(mark, col - last.col), label), col }); return; }
    const at = cells.findIndex(cell => cell.col > col);
    const previous = cells[at - 1];
    cells.splice(at, 0, { field, before: namedSeparator(retimeSeparator(cells[at].before, col - previous.col), label), col });
    cells[at + 1].before = retimeSeparator(cells[at + 1].before, cells[at + 1].col - col);
  };
  const hasGap = (col: number) => !cells.some(cell => cell.col === col) && col < cells[cells.length - 1].col;

  // 칸의 위치: 칸이 스스로 적은 위치(`[ ]` · `:{이름}`) → 그 칸 번호의 기준 칸 이름(줄 앞 기준 → 이어받은 기준).
  // E의 줄 앞 기준이 S의 것으로 늘어나면(`[개념:정의]` → `[개념:정의;예시]`) 합친 줄은 늘어난 기준을 쓴다.
  const check = positions !== null;
  const grown = grownCriterion(e.fields[0], s.fields[0]);
  const eColumn = columnLabelsOf(e, positions?.existing, grown ? grown.slice(1, -1) : undefined);
  const sColumn = columnLabelsOf(s, positions?.incoming);
  const ePosition = new Map<Cell, string>(original.map((cell, i) => [cell, ownPositionOf(e, i, positions?.existingScope) ?? eColumn(cell.col)]));
  const sOwn = s.fields.map((_, j) => ownPositionOf(s, j, positions?.incomingScope));
  const sPosition = s.fields.map((_, j) => sOwn[j] ?? sColumn(s.cols[j]));
  const fits = (cell: Cell | undefined, j: number) => !check || (!!cell && samePosition(ePosition.get(cell) ?? '', sPosition[j]));
  /** S의 칸 j를 E의 칸 번호 col에 새 칸으로 둘 때 연결어에 붙일 이름: 그 번호의 칸 이름이 S의 위치와 같으면 ''(붙일 것 없음), 다르면 S의 이름. 이름이 없어 위치를 지킬 수 없으면 null. */
  const labelFor = (j: number, col: number): string | null => {
    if (!check || sOwn[j] !== undefined || samePosition(eColumn(col), sPosition[j])) return '';
    return sPosition[j] || null;
  };
  /** `( )` 안으로 들어가는 S의 칸 j(맨 앞 다음 칸부터)는 위 기준과 이어지지 않으므로 위치 이름을 `{이름}`으로 남긴다 */
  const carry = (j: number) => (check && sOwn[j] === undefined ? sPosition[j] : '');
  /** E 칸의 `( )` 안으로 들어갈 때 위치 이름을 `{이름}`으로 남긴다 */
  const carryE = (cell: Cell) => {
    const i = original.indexOf(cell);
    return check && i >= 0 && ownPositionOf(e, i, positions?.existingScope) === undefined ? (ePosition.get(cell) ?? '') : '';
  };
  /**
   * 3일: 같은 위치(칸 번호 · 칸 이름 · `[ ]`)인데 내용만 다른 값은 그 칸에 `,`로 더한다. 칸 글의 `=` `-` `,`는 내용 그대로 붙인다.
   * S의 from번째부터 to 앞까지 칸을 더한다(둘 이상이면 `( )`로 묶는다: `C,(V:O)`). 같은 `[ ]`는 한 번만 쓴다(`[N] C,V`).
   * keepAfter가 아니면 E의 그 칸 뒤 칸들은 그 칸과 함께 묶어 둔다(`A:C:z` + `A:V` → `A:(C:z),V`: z는 V에 붙지 않는다).
   */
  const addToCell = (target: Cell, from: number, to: number, keepAfter: boolean) => {
    const own = leadingMarks(target.field).map(item => `[${item}]`).join('');
    const first = own && hasCriterion(s.fields[from]) ? stripCriterion(s.fields[from]) : s.fields[from].trim();
    const added = { fields: [first, ...s.fields.slice(from + 1, to)], seps: s.seps.slice(from, to - 1).map((sep, offset) => namedSeparator(sep, carry(from + offset + 1))) };
    const addedText = added.fields.length > 1 ? `(${chainText(added)})` : added.fields[0];
    const at = cells.indexOf(target);
    const after = keepAfter ? [] : cells.slice(at + 1);
    const base = own ? stripCriterion(target.field) : target.field.trim();
    // 새 값이 그 칸 내용을 그대로 품고 `=` `-`로 더 쓴 것이면(`B` → `B=Z`, `F-D` → `F-D-W`) 새로 쓴 내용으로 바꾼다(같은 내용을 두 번 쓰지 않는다)
    if (added.fields.length === 1 && isNoteShorthandOn()) {
      const cut = topLevelCuts(first, '=-').find(index => norm(first.slice(0, index)) === norm(base));
      if (cut !== undefined) { target.field = `${own ? `${own} ` : ''}${first}`; return; }
    }
    const ownText = after.length ? `(${[base, ...after.map(cell => `${namedSeparator(cell.before, carryE(cell))}${cell.field}`)].join('')})` : base;
    if (!keepAfter) cells.splice(at + 1);
    target.field = `${own ? `${own} ` : ''}${joinList([ownText, addedText], target.field, ',')}`;
  };

  // S의 각 칸이 E의 몇 번째 칸과 같은지: 칸 번호가 같아야 한다(맨 앞 칸만 어느 칸이든 겹칠 수 있다). 같은 자리의 목록·순서 칸은 합쳐서 같은 칸으로 본다.
  // 이름이 같아도 위치(분류기준 칸 이름 · `[ ]`)가 다르면 다른 칸이다.
  const index: number[] = [];
  let previous = -1;
  let conflict = false;
  s.fields.forEach((field, j) => {
    const column = s.cols[j];
    let found = cells.findIndex((other, i) => i > previous && (j === 0 || other.col === column) && nameOf(other.field) === nameOf(field) && nameOf(field) !== '' && fits(other, j));
    if (found < 0 && j > 0 && previous >= 0 && !hasCriterion(field)) {
      const target = cells.findIndex(other => other.col === column);
      if (target > previous && fits(cells[target], j)) {
        const merged = mergeField(cells[target].field, field);
        if (merged !== null) { cells[target].field = merged; found = target; }
      }
    }
    if (found < 0 && nameOf(field) !== '' && cells.some(other => nameOf(other.field) === nameOf(field))) conflict = true;
    if (j === 0 && found < 0) { index.push(-1); return; }
    index.push(found);
    if (found >= 0) previous = found;
  });
  if (index[0] < 0) {
    return conflict || index.some(item => item >= 0) ? null
      : mergeIntoCell(e, s, existingText, field => fits(original[field], 0), carry);
  }
  if (conflict) return null;
  const matched = index.map((i, j) => ({ i, j })).filter(item => item.i >= 0);
  if (matched.some((item, order) => order > 0 && item.i <= matched[order - 1].i)) return null;
  // 맨 앞 칸이 E의 뒤쪽 칸과 겹치면 그 칸에 묶는 합치기뿐이다(다른 칸까지 겹치면 칸 번호가 어긋난 것)
  if (index[0] > 0 && matched.length >= 2) return null;

  const anchor = matched[matched.length - 1];
  const tailStart = anchor.j + 1;
  const hasTail = tailStart < s.fields.length;
  const innerNew = s.fields.map((field, j) => ({ field, j })).filter(item => item.j < anchor.j && index[item.j] < 0);
  let kind: NoteMergeKind = matched.length >= 2 ? 'link' : 'add';
  const mark = s.seps[anchor.j] ?? ':';
  const lastCell = cells[cells.length - 1];
  const tailCol = hasTail ? s.cols[tailStart] : 0;
  /** 꼬리 칸들을 S가 쓴 기호 그대로 맨 뒤에 잇는다(첫 칸은 E의 마지막 칸 번호에서 건너뛴 만큼). 위치를 지킬 수 없으면 false. */
  const appendTail = (): boolean => s.fields.slice(tailStart).every((field, offset) => {
    const last = cells[cells.length - 1];
    const written = offset === 0 ? retimeSeparator(mark, s.cols[tailStart] - last.col) : s.seps[anchor.j + offset];
    const col = last.col + runLength(written);
    const label = labelFor(tailStart + offset, col);
    if (label === null) return false;
    cells.push({ field, before: namedSeparator(written, label), col });
    return true;
  });
  /** 꼬리를 한 덩어리로 칸 번호 자리에 붙인다: 그 번호의 칸이 있으면 그 칸에 `,`로(위치가 같을 때만), 없으면 번호에 맞게 끼운다 */
  const joinTail = (): boolean => {
    const text = wrapTail(s, tailStart, carry);
    const target = original.find(cell => cell.col === tailCol && cells.includes(cell));
    if (target) {
      if (!fits(target, tailStart)) return false;
      addToCell(target, tailStart, s.fields.length, false);
      return true;
    }
    if (tailCol > lastCell.col || hasGap(tailCol)) {
      const label = labelFor(tailStart, tailCol);
      if (label === null) return false;
      place(text, tailCol, mark, label);
      return true;
    }
    return false;
  };

  if (matched.length >= 2) {
    if (hasTail) {
      if (anchor.i === original.length - 1) { if (!appendTail()) return null; }
      else if (!joinTail()) return null;
    }
    // 사이에 낀 새 칸은 같은 번호의 칸에 `,`로 붙이고, 그 번호의 칸이 없으면(E가 건너뛴 자리) 그 자리에 끼운다
    for (const item of innerNew) {
      const target = original.find(cell => cell.col === s.cols[item.j]);
      if (target) {
        if (!fits(target, item.j)) return null;
        // 뒤 칸도 S에 함께 쓰여 있으니(겹친 칸) 그 칸 뒤는 그대로 둔다: `A:b:c` + `A:x:c` → `A:b,x:c`
        addToCell(target, item.j, item.j + 1, true);
      } else if (hasGap(s.cols[item.j])) {
        const label = labelFor(item.j, s.cols[item.j]);
        if (label === null) return null;
        place(item.field, s.cols[item.j], mark, label);
      } else return null;
    }
  } else if (anchor.i === 0) {
    if (!hasTail) return null;
    const labelled = s.fields.slice(tailStart).some(hasCriterion);
    const sibling = original.find(cell => cell.col === tailCol && cells.includes(cell));
    if (sibling && fits(sibling, tailStart)) {
      // 같은 위치인데 내용만 다른 값: 그 칸에 `,`로 더한다(`[B] A:[N] C` + `[B] A:[N] V` → `[B] A:[N] C,V`, `[B] A:C` + `[B] A:V` → `[B] A:C,V`)
      addToCell(sibling, tailStart, s.fields.length, false);
    } else if (labelled) {
      // `[ ]`를 붙여 쓴 칸은 새 `:` 칸이다: E에 그 번호의 칸이 이미 있으면 맨 뒤에 새 칸으로 잇고, 없으면(E가 건너뛴 자리) 그 번호에 끼운다
      if (hasGap(tailCol) && s.fields.length - tailStart === 1) place(s.fields[tailStart], tailCol, mark);
      else if (!appendTail()) return null;
    } else if (cells.length > 1) { if (!joinTail()) return null; } else if (!appendTail()) return null;
  } else {
    if (!hasTail) return null;
    kind = 'group';
    const hit = original[anchor.i];
    const sepAt = (j: number) => namedSeparator(s.seps[j - 1], carry(j));
    hit.field = `(${hit.field}${sepAt(tailStart)}${s.fields.slice(tailStart).reduce((text, field, offset) => (offset === 0 ? field : `${text}${sepAt(tailStart + offset)}${field}`), '')})`;
  }
  // 새 줄의 줄 앞 분류기준이 기존 것을 늘린 것(`[개념:정의]` → `[개념:정의;예시]`)이면 합친 줄도 늘어난 기준을 쓴다: 이어 붙은 셋째 칸에 이름이 있어야 한다
  if (grown) cells[0].field = `${grown} ${stripCriterion(cells[0].field)}`;
  const text = textOf();
  return text === existingText.trim() ? null : { text, kind, overlap: matched.length };
};

/** 줄 앞 `[ ]` 기준 글(`[개념:정의]`). 없으면 ''. */
const criterionPrefixOf = (field: string) => (CRITERION_PREFIX.exec(field.trim()) ?? [''])[0].trim();
/** 새 칸의 기준이 기존 칸의 기준으로 시작하면서 더 길면(칸 이름이 더 많으면) 그 새 기준, 아니면 null */
const grownCriterion = (existingField: string, incomingField: string): string | null => {
  const before = criterionPrefixOf(existingField);
  const after = criterionPrefixOf(incomingField);
  // 둘 다 칸 이름이 둘 이상인 분류기준(`[개념:정의]`)일 때만: `[A]`(집합)와 `[A:D]`(위치 표시)는 기준이 아니다
  const labelsOf = (text: string) => (text ? text.slice(1, -1).split(/[:;<]/).length : 0);
  if (!after || !before || labelsOf(before) < 2 || labelsOf(after) <= labelsOf(before)) return null;
  if (!norm(after).startsWith(norm(before).replace(/\]$/, ''))) return null;
  return after;
};

const toggleName = (title: string) => norm(splitTitleCriteria(title).head.replace(/\{[^{}\n]*\}/g, '').replace(trailingRelation(), ''));

/** 노트 글의 줄(`//`로 나눈 칸 포함)을 속성(토글 경로)과 함께 찾는다. 관계 기호가 없는 줄은 건너뛴다. */
export const scanNoteStatements = (memo: string): NoteStatement[] => {
  const statements: NoteStatement[] = [];
  const path: string[] = [];
  // 칸 이름의 바탕: 노트 맨 위 분류기준. 토글 제목에 기준이 있으면 그 안은 그 기준, 끝이 열린 제목(`자동차 :`)은 아래 줄의 칸 번호를 그만큼 민다.
  const top = noteCriterionOf(memo);
  const scopes: { labels: string[]; offset: number }[] = [{ labels: top ? parseCriterionLabels(top) : [], offset: 0 }];
  const enter = (title: string) => {
    path.push(toggleName(title));
    const parent = scopes[scopes.length - 1];
    const own = splitTitleCriteria(title).criteria.at(-1);
    const blank = blankTitleCriteria(title);
    const open = openTailOf(blank);
    const before = open?.connector ? parseNoteChain(blank.slice(0, open.start)) : null;
    scopes.push({ labels: own ? parseCriterionLabels(own) : parent.labels, offset: parent.offset + (before && before.fields[0] ? before.cols[before.cols.length - 1] + 1 : 0) });
  };
  const leave = () => { path.pop(); if (scopes.length > 1) scopes.pop(); };
  /** `X > Y`로 밑에 쓴 행(3일): 앞의 행들은 토글 제목처럼 속성 경로가 된다. lead는 첫 `>` 앞 `//` 앞의 보통 칸 */
  const rowsOf = (text: string, base: number, title: boolean) => {
    const split = nestRowsOf(text, title);
    if (!split) return { lead: null, rows: [{ start: base, text }] };
    const shift = (row: { start: number; text: string }) => ({ start: base + row.start, text: row.text });
    // 17일: 마지막 행 뒤 `//` 뒤(tail)는 따로 쓴 줄이다
    return { lead: split.lead && split.lead.text ? shift(split.lead) : null, rows: split.rows.map(shift),
      tail: split.tailFrom >= 0 ? { start: base + split.tailFrom, text: text.slice(split.tailFrom) } : null };
  };
  /** 열린 토글마다: 그 토글이 연 경로 수, 그 토글이 형식이면 (겹친) 형식 글 */
  const opened: Array<{ entered: number; frame: string | null }> = [];
  /** 형식 토글 밑에서 끝이 열린 줄(`B:`) 바로 밑 줄이 쓸 형식(`A:B:V:#`) */
  let pendingFrame: string | null = null;
  const currentFrame = () => pendingFrame ?? opened.at(-1)?.frame ?? null;
  const scanRow = (row: { start: number; text: string }, lineIndex: number) => {
    const body = row.text;
    const frame = currentFrame();
    const cuts = topLevelCuts(body, '/').filter(cut => isReviewSlash(body, cut));
    const bounds = [-1, ...cuts, body.length];
    bounds.slice(1).forEach((end, index) => {
      const raw = body.slice(bounds[index] + 1, end);
      const written = raw.trim();
      // 형식 토글 밑 줄은 형식에 넣은 글로 읽는다(4일: 연결 · 첨가가 펼친 줄로 일어난다)
      const text = frame && written && !written.includes('#') ? fillFrame(frame, written) ?? written : written;
      if (!text || topLevelCuts(text, relationMarks()).length === 0) return;
      // 17일 "문제를 만드는 로직이지 실제 논리가 아니야 · 특히 연결 첨가에서": `{ }` 틀 줄은 문제를 만드는 틀이라 이어 붙이지 않는다
      // (틀 줄을 이전 쪽에 연결 · 첨가하지 않고, 이전 쪽의 틀 줄에 새 줄을 붙이지도 않는다. `{ }` 안의 `-` `=` `,`는 실제 순서 · 같음 · 그리고가 아니다)
      if (isTemplateLine(text)) return;
      const lead = raw.length - raw.trimStart().length;
      const start = row.start + bounds[index] + 1 + lead;
      const scope = scopes[scopes.length - 1];
      statements.push({ line: lineIndex, start, end: start + written.length, text, path: [...path], labels: scope.labels.slice(scope.offset),
        ...(frame && text !== written ? { frame: { text: frame, original: written } } : {}) });
    });
  };
  // 17일: `//`는 엔터와 같다: 조각마다 줄로 읽고, 자리는 원래 줄 기준으로 돌려 적는다
  const originalLines = memo.split('\n');
  const slashed = expandSlashLinesMapped(originalLines);
  slashed.lines.forEach((line, slashedIndex) => {
    const from = slashed.origin[slashedIndex];
    const lineIndex = from.line;
    // 원래 줄에서 이 조각 글이 시작하는 자리(토글 제목에서 나온 조각은 제목 글 기준이라 토글 표시 길이를 더한다)
    const shift = !from.split ? 0 : from.start + (originalLines[lineIndex].startsWith(REVIEW_MEMO_TOGGLE_START) ? REVIEW_MEMO_TOGGLE_START.length : 0)
      - (line.startsWith(REVIEW_MEMO_TOGGLE_START) ? REVIEW_MEMO_TOGGLE_START.length : 0);
    if (line.startsWith(REVIEW_MEMO_TOGGLE_START)) {
      pendingFrame = null;
      const title = line.slice(REVIEW_MEMO_TOGGLE_START.length);
      const frame = currentFrame();
      // 형식 토글은 경로가 아니다: 아래 줄이 형식에 넣은 글이 된다(밑의 형식 토글은 겹쳐 쓴다)
      const sub = subFrameOf(blankTitleCriteria(title), frame);
      if (sub) {
        opened.push({ entered: 0, frame: sub });
        return;
      }
      const { rows } = rowsOf(title, REVIEW_MEMO_TOGGLE_START.length + shift, true);
      // 형식 토글 밑의 하위 토글 제목은 형식에 넣은 글이 경로다
      if (frame && rows.length === 1) enter(fillFrame(frame, rows[0].text) ?? rows[0].text);
      else rows.forEach(row => enter(row.text));
      opened.push({ entered: rows.length, frame: null });
      return;
    }
    if (line === REVIEW_MEMO_TOGGLE_END) { pendingFrame = null; const closing = opened.pop(); for (let count = 0; count < (closing?.entered ?? 1); count += 1) leave(); return; }
    if (!line.trim()) return;
    // 형식 토글 밑의 끝이 열린 줄(`B:`)은 바로 밑 줄과 한 줄이다(4일 점검): 그 줄은 따로 읽지 않고 밑 줄이 `A:B:V:#` 형식으로 읽힌다
    const openFrame = opened.at(-1)?.frame && !pendingFrame ? subFrameOf(line.trim(), opened.at(-1)!.frame) : null;
    if (openFrame && !isFrameTitle(line.trim())) { pendingFrame = openFrame; return; }
    const scanLine = (text: string, base: number) => {
      const { lead, rows, tail } = rowsOf(text, base, false);
      if (lead) scanRow(lead, lineIndex);
      rows.slice(0, -1).forEach(row => enter(row.text));
      scanRow(rows[rows.length - 1], lineIndex);
      rows.slice(0, -1).forEach(() => leave());
      if (tail) scanLine(tail.text, tail.start);
    };
    scanLine(line, shift);
    pendingFrame = null;
  });
  return statements;
};

const replaceStatement = (memo: string, statement: NoteStatement, text: string) => {
  const lines = memo.split('\n');
  lines[statement.line] = lines[statement.line].slice(0, statement.start) + text + lines[statement.line].slice(statement.end);
  return lines.join('\n');
};

/**
 * 8일: 합친 글은 이전 줄의 띄어쓰기 버릇을 따른다(`가 : 1`에 합치면 `가:1,2`가 아니라 `가 : 1, 2`). 괄호 · 따옴표 안은 그대로 둔다.
 */
const restyleLike = (existing: string, merged: string): string => {
  const spacedConnector = /\s[:;<]\s/.test(existing);
  const spacedComma = /,\s/.test(existing) || spacedConnector;
  if (!spacedConnector && !spacedComma) return merged;
  let out = '';
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < merged.length; index += 1) {
    const char = merged[index];
    if (char === "'") quoted = !quoted;
    if (!quoted && '([{'.includes(char)) depth += 1;
    if (!quoted && ')]}'.includes(char)) depth = Math.max(0, depth - 1);
    const top = !quoted && depth === 0;
    if (top && spacedConnector && ':;<'.includes(char) && merged[index + 1] !== char && merged[index - 1] !== char) { out = `${out.replace(/\s+$/, '')} ${char} `; while (merged[index + 1] === ' ') index += 1; continue; }
    if (top && spacedComma && char === ',') { out = `${out.replace(/\s+$/, '')}, `; while (merged[index + 1] === ' ') index += 1; continue; }
    out += char;
  }
  return out.trim();
};

/**
 * 새로 쓴 노트를 이전 노트들(오래된 것부터)에 합친다. 새 노트의 글은 그대로 두고, 바뀐 이전 노트만 돌려준다.
 * 같은 속성 경로에서 맨 앞 칸 이름이 같은 줄을 찾고, 겹침이 가장 많은 줄(같으면 가장 오래된 줄)에 합친다.
 */
export const mergeNoteIntoEarlier = (newMemo: string, earlier: MergeSource[]): MergeUpdate[] => {
  const current = new Map(earlier.map(source => [source.id, source.memo]));
  const steps = new Map<string, MergeUpdate['steps']>();
  scanNoteStatements(newMemo).forEach(incoming => {
    const incomingKey = incoming.path.join('\u0001');
    let best: { id: string; statement: NoteStatement; merge: ChainMerge } | null = null;
    // 같은 속성 안에 같은 글(맨 앞 칸이 같고 낱말이 모두 들어 있는 줄)이 이미 있으면 다른 줄에 합치지 않는다: 같은 글을 다시 써도 결과가 같다.
    const positionsWith = (existing: NoteStatement): MergePositions => ({
      existing: existing.labels, incoming: incoming.labels, existingScope: existing.path.at(-1), incomingScope: incoming.path.at(-1)
    });
    const alreadyThere = earlier.some(source => scanNoteStatements(current.get(source.id) ?? '')
      .some(existing => existing.path.join('\u0001') === incomingKey && noteChainContains(existing.text, incoming.text, positionsWith(existing))));
    if (alreadyThere) return;
    earlier.forEach(source => {
      scanNoteStatements(current.get(source.id) ?? '').forEach(existing => {
        if (existing.path.join('\u0001') !== incomingKey) return;
        const merge = mergeNoteChains(existing.text, incoming.text, positionsWith(existing));
        // 형식 토글 밑 줄에 합치면 아래 줄 글로 되돌려 쓴다. 형식의 고정 칸이 바뀌는 합치기는 하지 않는다(그 토글의 모든 줄이 바뀌므로)
        const written = merge && existing.frame ? unfillFrame(existing.frame.text, merge.text, existing.frame.original) : merge ? restyleLike(existing.text, merge.text) : undefined;
        if (merge && written && (!best || merge.overlap > best.merge.overlap)) best = { id: source.id, statement: existing, merge: { ...merge, text: written } };
      });
    });
    if (!best) return;
    const target = best as { id: string; statement: NoteStatement; merge: ChainMerge };
    current.set(target.id, replaceStatement(current.get(target.id) ?? '', target.statement, target.merge.text));
    steps.set(target.id, [...(steps.get(target.id) ?? []), { statement: incoming.text, kind: target.merge.kind }]);
  });
  return earlier.flatMap(source => {
    const after = current.get(source.id) ?? source.memo;
    return after === source.memo ? [] : [{ logId: source.id, before: source.memo, after, steps: steps.get(source.id) ?? [] }];
  });
};

/**
 * 12월 20일 "기존 합치기를 변형하여 비슷한 것은 해당 위치에 태그" · "위치는 정확히 같을 때 텍스트만 유사할 때 태그":
 * 합치기는 맨 앞 칸 이름이 같아야 한다. 위치(토글 경로 · 맨 앞 칸의 위치 = 붙인 `[ ]` · 분류기준 칸 이름)는 똑같은데
 * 맨 앞 칸 글만 비슷하고(같지 않고) 다른 줄 짝을 찾아 태그로 남긴다. 노트 글은 바꾸지 않는다.
 */
export interface SimilarCellTag {
  /** 이 기록 줄의 맨 앞 칸 글 */
  cell: string;
  /** 비슷한 칸이 있는 기록(같은 기록이면 자기 id) */
  otherLogId: string;
  otherCell: string;
}

const editDistance = (a: string, b: string) => {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const kept = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = kept;
    }
  }
  return row[b.length];
};

/**
 * 글이 비슷한가(같으면 아니다 — 같은 것은 합치기가 맡는다). 공백을 빼고 영문은 대소문자를 같게 본다.
 * 두 글자 이상이고, 고칠 글자 수가 긴 쪽의 3분의 1 이하(최소 1)이거나, 한쪽이 다른 쪽에 들어 있고 길이가 60% 이상 비슷하면.
 * 예: 세포막 · 세포벽, DNA · RNA, 미토콘드리아 · 미토콘드리야, 광합성 · 광합성작용
 */
export const isSimilarCellText = (left: string, right: string): boolean => {
  const a = norm(left).toLowerCase();
  const b = norm(right).toLowerCase();
  if (!a || !b || a === b) return false;
  const shorter = Math.min(a.length, b.length);
  const longer = Math.max(a.length, b.length);
  if (shorter < 2) return false;
  if (editDistance(a, b) <= Math.max(1, Math.floor(longer / 3))) return true;
  return (a.includes(b) || b.includes(a)) && shorter / longer >= 0.6;
};

/** 줄의 맨 앞 칸 이름(비교용)과 글 */
export const statementHead = (text: string): { name: string; cell: string } => {
  const chain = parseNoteChain(text);
  return { name: nameOf(chain.fields[0]), cell: stripCriterion(chain.fields[0]).trim() };
};

/** 줄의 모든 칸 이름(비교용) */
export const statementCells = (text: string): string[] => parseNoteChain(text).fields.map(nameOf);

/** 새 노트(selfId)의 줄과 이전 노트 · 같은 노트의 다른 줄 사이의 비슷한 셀 태그 */
export const findSimilarCellTags = (newMemo: string, earlier: readonly MergeSource[], selfId: string, limit = 40): SimilarCellTag[] => {
  const incoming = scanNoteStatements(newMemo).map(statement => ({ statement, chain: parseNoteChain(statement.text) }))
    .filter(item => item.chain.fields.length >= 2);
  const tags: SimilarCellTag[] = [];
  const seen = new Set<string>();
  const positionOf = (statement: NoteStatement, chain: Chain) => ownPositionOf(chain, 0, statement.path.at(-1)) ?? columnLabelsOf(chain, statement.labels)(0);
  const consider = (s: { statement: NoteStatement; chain: Chain }, e: { statement: NoteStatement; chain: Chain }, otherLogId: string) => {
    if (tags.length >= limit) return;
    if (s.statement.path.join('\u0001') !== e.statement.path.join('\u0001')) return;
    const sName = nameOf(s.chain.fields[0]);
    const eName = nameOf(e.chain.fields[0]);
    if (!sName || !eName || sName === eName) return;
    // 복습에서 뺀 줄(`[!]`, 논리에 안 맞는 값)은 견주지 않는다
    if (hasLogicMark(s.statement.text) || hasLogicMark(e.statement.text)) return;
    // 웹 링크 칸은 주소 글자가 비슷할 뿐이라 태그하지 않는다
    if (findWebLinks(s.chain.fields[0]).length || findWebLinks(e.chain.fields[0]).length) return;
    if (!samePosition(positionOf(s.statement, s.chain), positionOf(e.statement, e.chain))) return;
    if (!isSimilarCellText(sName, eName)) return;
    const key = `${sName}\u0000${otherLogId}\u0000${eName}`;
    if (seen.has(key)) return;
    seen.add(key);
    tags.push({ cell: stripCriterion(s.chain.fields[0]).trim(), otherLogId, otherCell: stripCriterion(e.chain.fields[0]).trim() });
  };
  const sources = earlier.filter(source => source.id !== selfId).map(source => ({ id: source.id,
    statements: scanNoteStatements(source.memo).map(statement => ({ statement, chain: parseNoteChain(statement.text) }))
      .filter(item => item.chain.fields.length >= 2) }));
  incoming.forEach((s, index) => {
    sources.forEach(source => source.statements.forEach(e => consider(s, e, source.id)));
    // 같은 노트 안의 다른 줄도(서로 떨어져 있을 수 있다)
    incoming.slice(index + 1).forEach(e => consider(s, e, selfId));
  });
  return tags;
};
