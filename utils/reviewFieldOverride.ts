import { isReviewSlash } from './reviewSlash';
import { isRelationMark } from './noteShorthand';
import { findWebLinks, reviewQuoteMarks } from './reviewQuote';
export interface ReviewFieldOverride {
  label: string;
  start: number;
  end: number;
}

// Only a complete, same-line brace label immediately after a relation separator is metadata.
/**
 * endIsLabel: 줄이 끝나는 `{X}`(`A :{X}`)를 칸 이름표로 읽는가. 토글 제목은 이름표다(아래 줄이 그 이름 칸을 채운다).
 * 8일: 노트의 보통 줄에서는 값이다(`사과 : {빨강}` = 사과 → 빨강). 보통 줄은 false로 부른다.
 */
export const readReviewFieldOverride = (text: string, from: number, to = text.length, endIsLabel = true): ReviewFieldOverride | undefined => {
  // 따옴표 `'…'` 안의 `:` `;` `<`는 칸을 나누는 기호가 아니라서 뒤의 `{이름}`도 이름표가 아니다.
  if (from > 0 && reviewQuoteMarks(text).has(from - 1)) return undefined;
  let start = from;
  while (start < to && /[^\S\r\n]/.test(text[start])) start += 1;
  if (text[start] !== '{') return undefined;
  let depth = 0;
  for (let index = start; index < to; index += 1) {
    if (text[index] === '\r' || text[index] === '\n') return undefined;
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') {
      depth -= 1;
      if (depth === 0) {
        // 7일: 뒤 칸 `[ ]`와 `{ }`를 합쳤다 — `{X}` 바로 뒤가 논리어(`-` `=` `,`)나 다음 연결어면 칸 이름표가 아니라 칸의 값(키워드)이다:
        // `; {원소}-{원소};` · `: {A},{B}`. 뒤에 글이 오거나(`:{기능} 보호`) 줄이 끝나면(토글 제목 `> A :{이름}`) 전처럼 이름표다.
        let next = index + 1;
        // 칸 끝(to)에 걸린 다음 연결어도 본다(`: {빨강} : 달다`에서 칸은 `{빨강}`까지다)
        while (next < text.length && /[^\S\r\n]/.test(text[next])) next += 1;
        if (next < text.length && /[-=,:;<]/.test(text[next])) return undefined;
        if (!endIsLabel && (next >= text.length || /[\r\n]/.test(text[next]) || (text[next] === '/' && text[next + 1] === '/'))) return undefined;
        return { label: text.slice(start + 1, index).trim(), start, end: index + 1 };
      }
    }
  }
  return undefined;
};

export const stripReviewFieldOverrides = (text: string): string => {
  let result = '';
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== ':' && text[index] !== ';' && text[index] !== '<') continue;
    const override = readReviewFieldOverride(text, index + 1);
    if (!override) continue;
    result += text.slice(start, override.start);
    start = override.end;
    index = override.end - 1;
  }
  return result + text.slice(start);
};

/**
 * 묶음 괄호는 `( )`다. `[ ]`는 분류 기준이라서 새로 쓰는 묶음에는 쓰지 않지만,
 * 예전에 `[ ]`로 묶어 쓴 노트가 깨지지 않게 계속 묶음으로 읽는다(제목의 분류 기준 `[개념:정의]`는 따로 가려낸다).
 */
export const isReviewGroupOpen = (character: string | undefined): boolean => character === '(' || character === '[';
export const isReviewGroupClose = (character: string | undefined): boolean => character === ')' || character === ']';

export interface ReviewGroups {
  /** 짝이 맞는 묶음: 여는 위치 → 닫는 위치 */
  closed: ReadonlyMap<number, number>;
  /** 건너뛸 곳: 여는 위치 → 묶음이 끝나는 위치. 닫지 않은 괄호는 그 줄 끝까지 묶음으로 본다(쓰던 중에 흔들리지 않게). */
  skip: ReadonlyMap<number, number>;
}

let cachedGroupText: string | undefined;
let cachedGroups: ReviewGroups = { closed: new Map(), skip: new Map() };

/**
 * 묶음 괄호를 짝지어 읽는다. `(`는 `)`와, `[`는 `]`와만 짝이 되고, 줄이 바뀌면 열려 있던 것은 닫히지 않은 채로 남는다.
 */
export const reviewGroups = (text: string): ReviewGroups => {
  if (cachedGroupText === text) return cachedGroups;
  const closed = new Map<number, number>();
  const skip = new Map<number, number>();
  let stack: number[] = [];
  // 12월 19일 점검: 웹 주소 속 괄호(`…/세포_(생물학)`)는 묶음 괄호가 아니다
  const linkEnd = new Map(findWebLinks(text).map(link => [link.start, link.end]));
  const endLine = (at: number) => {
    const lineEnd = text.indexOf('\n', at);
    stack.forEach(open => skip.set(open, (lineEnd < 0 ? text.length : lineEnd) - 1));
    stack = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const link = linkEnd.get(index);
    if (link !== undefined) { index = link - 1; continue; }
    const character = text[index];
    const override = character === ':' || character === ';' || character === '<' ? readReviewFieldOverride(text, index + 1) : undefined;
    if (override) { index = override.end - 1; continue; }
    if (character === '\n') endLine(index);
    else if (isReviewGroupOpen(character)) stack.push(index);
    else if (isReviewGroupClose(character)) {
      const open = character === ')' ? '(' : '[';
      const at = stack.map(position => text[position]).lastIndexOf(open);
      if (at >= 0) { closed.set(stack[at], index); skip.set(stack[at], index); stack.length = at; }
    }
  }
  endLine(text.length);
  cachedGroupText = text;
  cachedGroups = { closed, skip };
  return cachedGroups;
};

/** `base`: 이 글이 시작하는 칸 번호(`> 제목 :` 아래 줄은 제목 칸 수만큼 뒤에서 시작한다). 덮어쓴 이름은 처음부터 센 칸 번호로 담는다. */
export const getReviewFieldOverrides = (text: string, inherited: ReadonlyMap<number, string> = new Map(), base = 0): ReadonlyMap<number, string> => {
  const result = new Map(inherited);
  const quoted = reviewQuoteMarks(text);
  let depth = 0;
  let field = base;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted.has(index)) continue;
    if (isRelationMark(character)) {
      const override = readReviewFieldOverride(text, index + 1);
      if (depth === 0) {
        field += 1;
        if (override) result.set(field, override.label);
      }
      if (override) index = override.end - 1;
    } else if (character === '\n') { depth = 0; field = base; }
    else if (isReviewSlash(text, index) && depth === 0) field = base;
    else if (isReviewGroupOpen(character)) depth += 1;
    else if (isReviewGroupClose(character)) depth = Math.max(0, depth - 1);
  }
  return result;
};
