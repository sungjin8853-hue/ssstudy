import React, { forwardRef, useLayoutEffect, useRef, useState } from 'react';
import { findWebLinks } from '../utils/reviewQuote';
import type { WebLinkRange } from '../utils/reviewQuote';
import { openWebLink } from './LinkText';
import { getReviewMemoColonColor, getReviewMemoLogicColor, getReviewMemoOperatorColor, markReviewMemoLogicWords, markReviewMemoOperators, splitReviewMemoColonColors } from '../utils/reviewMemoColors';
import type { MemoColorPart } from '../utils/reviewMemoColors';
import { GHOST_CONTINUE, GHOST_MARK } from '../utils/noteGhost';
import { sessionStarSpans } from '../utils/sessionMemo';
import type { GhostInsert } from '../utils/noteGhost';

interface Props extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  colorColons: boolean;
  dark?: boolean;
  wrapperClassName?: string;
  fieldOverrides?: ReadonlyMap<number, string>;
  /** 이 글이 시작하는 칸 번호(끝이 열린 토글 제목 아래 줄은 제목 뒤에서 시작) */
  fieldBase?: number;
  /** 토글 제목 칸(줄 끝 `:{이름}`이 칸 이름표) */
  titleField?: boolean;
  /**
   * 줄 맨 앞에 글자처럼 끼워 넣은 위치 `[..B]`. 이때 value는 끼운 글이 들어간 보이는 글이고, storedValue는 끼우기 전의 저장하는 글이다.
   * 색은 저장하는 글로 정해 끼운 글이 색칠에 끼어들지 않고, 끼운 글만 어두운 점선 밑줄로 보인다(글자 폭은 그대로).
   */
  ghosts?: readonly GhostInsert[];
  storedValue?: string;
  /** 12월 19일: 세션 노트 — `**…**` 안만 논리어 색을 칠한다(밖은 그냥 메모 글) */
  logicOnlyInStars?: boolean;
}

const GHOST_LIGHT = '#475569';
const GHOST_DARK = '#e2e8f0';

/** 색 조각을 끼운 글 자리에서 나누어 끼운 글 조각을 넣는다 */
const withGhostParts = (text: string, parts: MemoColorPart[], ghosts: readonly GhostInsert[]): Array<MemoColorPart & { ghost?: string }> => {
  const starts = new Map<number, string>();
  let offset = 0;
  text.split('\n').forEach((line, at) => {
    const label = ghosts.find(item => item.line === at)?.label;
    if (label !== undefined) starts.set(offset, label);
    offset += line.length + 1;
  });
  const cuts = [...starts.keys()].sort((a, b) => a - b);
  const result: Array<MemoColorPart & { ghost?: string }> = [];
  let at = 0;
  let next = 0;
  const pushGhost = (cut: number) => result.push({ text: `${GHOST_MARK}${starts.get(cut)} ${GHOST_MARK}`, ghost: starts.get(cut) });
  parts.forEach(part => {
    let rest = part.text;
    while (next < cuts.length && cuts[next] < at + rest.length) {
      const cut = cuts[next];
      if (cut > at) { result.push({ ...part, text: rest.slice(0, cut - at) }); rest = rest.slice(cut - at); at = cut; }
      pushGhost(cut);
      next += 1;
    }
    if (rest) result.push({ ...part, text: rest });
    at += rest.length;
  });
  while (next < cuts.length) { pushGhost(cuts[next]); next += 1; }
  return result;
};

/** 12월 19일: 색 조각을 웹 주소 자리에서 나누어 주소 조각에 link 표시를 붙인다(밑줄만 더하고 색 · 글자 폭은 그대로) */
const withLinkParts = <T extends MemoColorPart & { ghost?: string }>(text: string, parts: T[]): Array<T & { link?: boolean }> => {
  const links = findWebLinks(text);
  if (!links.length) return parts;
  const result: Array<T & { link?: boolean }> = [];
  let at = 0;
  parts.forEach(part => {
    if (part.ghost !== undefined) { result.push(part); return; }
    let rest = part.text;
    while (rest) {
      const inside = links.find(link => at >= link.start && at < link.end);
      const nextEdge = inside ? inside.end : Math.min(...links.filter(link => link.start > at).map(link => link.start), Infinity);
      const take = Math.max(1, Math.min(rest.length, nextEdge - at));
      result.push({ ...part, text: rest.slice(0, take), ...(inside ? { link: true } : {}) });
      rest = rest.slice(take);
      at += take;
    }
  });
  return result;
};

export const MemoColorTextarea = forwardRef<HTMLTextAreaElement, Props>(function MemoColorTextarea({
  value, colorColons, dark = false, wrapperClassName = '', fieldOverrides, fieldBase = 0, titleField = false, ghosts, storedValue, logicOnlyInStars = false, ...props
}, ref) {
  const mirror = useRef<HTMLDivElement | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  // 12월 19일: 커서가 웹 주소 위에 있으면 "링크 열기" 단추를 띄운다(글 칸 위의 글자는 눌러도 열리지 않으므로)
  const [caretLink, setCaretLink] = useState<WebLinkRange | null>(null);
  const checkCaret = (element: HTMLTextAreaElement | null) => {
    if (!element) return;
    const { selectionStart: start, selectionEnd: end } = element;
    const link = start === end ? findWebLinks(element.value).find(range => start >= range.start && start <= range.end) ?? null : null;
    setCaretLink(previous => (previous?.start === link?.start && previous?.href === link?.href ? previous : link));
  };
  // 12월 19일 점검: 링크 열기 단추는 그 주소 바로 아래에 띄운다(긴 노트에서 맨 위 오른쪽에 뜨면 폰에서는 화면 밖이라 안 보였다)
  const [linkPos, setLinkPos] = useState<{ top: number; left: number } | null>(null);
  const placeLinkButton = () => {
    const box = mirror.current;
    if (!caretLink || !box) { setLinkPos(null); return; }
    const span = Array.from(box.querySelectorAll<HTMLElement>('[data-web-link-at]'))
      .find(element => { const at = Number(element.dataset.webLinkAt); return at >= caretLink.start && at < caretLink.end; });
    if (!span) { setLinkPos(null); return; }
    const width = field.current?.offsetWidth ?? 0;
    setLinkPos({
      top: span.offsetTop - box.scrollTop + span.offsetHeight + 2,
      left: Math.max(0, Math.min(span.offsetLeft - box.scrollLeft, width - 230))
    });
  };
  const hasGhosts = !!ghosts?.length && storedValue !== undefined;
  const showColors = (colorColons || hasGhosts) && !!value;
  const syncMirror = () => {
    if (!field.current || !mirror.current) return;
    const style = getComputedStyle(field.current);
    const border = parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const scrollbar = Math.max(0, field.current.offsetWidth - field.current.clientWidth - border);
    mirror.current.style.paddingRight = `${parseFloat(style.paddingRight) + scrollbar}px`;
    mirror.current.scrollTop = field.current.scrollTop;
    mirror.current.scrollLeft = field.current.scrollLeft;
  };
  useLayoutEffect(() => { placeLinkButton(); }, [caretLink, value]);
  useLayoutEffect(() => {
    syncMirror();
    if (!field.current || !showColors) return;
    const observer = new ResizeObserver(syncMirror);
    observer.observe(field.current);
    return () => observer.disconnect();
  }, [value, showColors]);
  const mirrorText = hasGhosts ? storedValue! : String(value);
  const mirrorParts: Array<MemoColorPart & { ghost?: string; link?: boolean }> = !showColors ? [] : (() => {
    const paint = (text: string) => markReviewMemoOperators(text, markReviewMemoLogicWords(text, splitReviewMemoColonColors(text, fieldOverrides, fieldBase, titleField), titleField), titleField);
    const colored: MemoColorPart[] = !colorColons ? [{ text: mirrorText }] : !logicOnlyInStars ? paint(mirrorText) : (() => {
      // `**` 안만 칠하고 밖은 그냥 글. `**` 표시는 논리어 색
      const parts: MemoColorPart[] = [];
      let cursor = 0;
      sessionStarSpans(mirrorText).forEach(span => {
        if (span.start > cursor) parts.push({ text: mirrorText.slice(cursor, span.start) });
        parts.push({ text: '**', logic: true });
        if (span.inner) parts.push(...paint(span.inner));
        parts.push({ text: '**', logic: true });
        cursor = span.end;
      });
      if (cursor < mirrorText.length) parts.push({ text: mirrorText.slice(cursor) });
      return parts;
    })();
    return withLinkParts(mirrorText, hasGhosts ? withGhostParts(mirrorText, colored, ghosts!) : colored);
  })();
  return <div className={`relative ${wrapperClassName}`}>
    <textarea {...props} ref={element => {
      field.current = element;
      if (typeof ref === 'function') ref(element);
      else if (ref) ref.current = element;
    }} value={value} className={`block ${props.className || ''}`}
      style={showColors ? { ...props.style, color: 'transparent', caretColor: dark ? '#fff1f2' : '#1e293b' } : props.style}
      onScroll={event => {
        syncMirror();
        placeLinkButton();
        props.onScroll?.(event);
      }}
      onSelect={event => { checkCaret(event.currentTarget); props.onSelect?.(event); }}
      onKeyUp={event => { checkCaret(event.currentTarget); props.onKeyUp?.(event); }}
      onClick={event => { checkCaret(event.currentTarget); props.onClick?.(event); }}
      onBlur={event => { setCaretLink(null); props.onBlur?.(event); }} />
    {caretLink && (
      <button type="button" data-testid="open-web-link" title={caretLink.href}
        onMouseDown={event => event.preventDefault()}
        onClick={event => { event.stopPropagation(); openWebLink(caretLink.href); }}
        style={linkPos ? { top: linkPos.top, left: linkPos.left } : undefined}
        className={`absolute z-20 flex max-w-[70%] items-center gap-1 rounded-lg border border-indigo-300 bg-white/95 px-2.5 py-1 text-xs font-black text-indigo-800 shadow-sm hover:bg-indigo-50 ${linkPos ? '' : 'right-1.5 top-1.5'}`}>
        <span aria-hidden="true">↗</span>
        <span className="truncate">링크 열기 · {caretLink.url.replace(/^https?:\/\//i, '').split('/')[0]}</span>
      </button>
    )}
    {showColors && (
      <div ref={mirror} aria-hidden="true" className={`${props.className || ''} pointer-events-none absolute inset-0 whitespace-pre-wrap break-words`}
        style={{ ...props.style, height: '100%', width: '100%', margin: 0, background: 'transparent', borderColor: 'transparent', overflow: 'hidden', overflowWrap: 'break-word', resize: 'none' }}>
        {(() => {
          let offset = 0;
          return mirrorParts.map((part, index) => {
            const at = offset;
            offset += part.text.length;
            const node = drawPart(part, index);
            return part.link ? <span key={index} data-web-link-mark="true" data-web-link-at={at} style={{ textDecoration: 'underline', textDecorationColor: dark ? '#a5b4fc' : '#6366f1', textUnderlineOffset: 3 }}>{node}</span> : node;
          });
        })()}
        {'\u200b'}
      </div>
    )}
  </div>;
  function drawPart(part: MemoColorPart & { ghost?: string }, index: number) {
          // 끼운 위치는 글자 폭을 그대로 두고 색(어둡게)과 점선 밑줄만 다르게 보인다
          if (part.ghost !== undefined) return <span key={index} data-note-ghost={part.ghost} style={part.ghost === GHOST_CONTINUE ? { color: dark ? GHOST_DARK : GHOST_LIGHT, opacity: 0.7 } : { color: dark ? GHOST_DARK : GHOST_LIGHT, textDecoration: 'underline dotted', textUnderlineOffset: 4 }}>{part.text}</span>;
          // 논리어(`[ ]` 덩어리)는 안쪽의 `:` 같은 기호까지 논리어 색 하나로 쓴다
          if (part.logic) return <span key={index} data-logic-word="true" style={{ color: getReviewMemoLogicColor(dark) }}>{part.text}</span>;
          // 한 칸 안의 논리어(`,` 그리고 · `-` 다음 · `=` 같음)는 종류마다 색이 달라, 글자 폭은 그대로 두고 색만 바뀐다
          if (part.operator) return <span key={index} data-logic-operator={part.operator} style={{ color: getReviewMemoOperatorColor(part.operator, dark) }}>{part.text}</span>;
          return part.colonIndex === undefined
            ? <React.Fragment key={index}>{part.text}</React.Fragment>
            : <span key={index} data-colon-index={part.colonIndex + 1} style={{ color: getReviewMemoColonColor(part.colonIndex, dark) }}>{part.text}</span>;
  }
});
