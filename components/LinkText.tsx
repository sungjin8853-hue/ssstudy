import React from 'react';
import { findWebLinks } from '../utils/reviewQuote';

/**
 * 12월 19일 "노트에 웹 링크가 작동할 수 있게": 글 속 웹 주소(`https://…`, `www.…`)를 눌러 새 탭으로 연다.
 * 읽기만 하는 화면(복습 노트 · 문제 · 관계도 · 암기 카드)에서 쓴다. 누른 것이 카드 뒤집기 같은 바깥 동작으로 번지지 않는다.
 */
export const openWebLink = (href: string) => {
  try { window.open(href, '_blank', 'noopener,noreferrer'); } catch { /* 막힌 환경이면 아무것도 하지 않는다 */ }
};

export const LinkText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const links = findWebLinks(text);
  if (!links.length) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let cursor = 0;
  links.forEach(link => {
    if (link.start > cursor) out.push(text.slice(cursor, link.start));
    out.push(
      <a key={`${link.start}:${link.href}`} href={link.href} target="_blank" rel="noopener noreferrer" data-web-link="true"
        onClick={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}
        className={className ?? 'break-all font-semibold text-indigo-700 underline decoration-indigo-400 underline-offset-2 hover:text-indigo-900'}>
        {link.url}
      </a>
    );
    cursor = link.end;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return <>{out}</>;
};
