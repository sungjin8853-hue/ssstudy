import type { Subject } from '../types';
import { getActiveSubjectStage, getRecommendedRanges } from './schedule';
/**
 * 과목마다 "페이지"를 부르는 글자를 정할 수 있다. 기본은 P(위치는 p.). 예를 들어 n으로 바꾸면 화면의 P/h는 n/h, 분/P는 분/n,
 * 7P는 7n, p.31은 n.31이 된다. "회"나 "단원"처럼 한글도 된다.
 */
export const DEFAULT_PAGE_LABEL = 'P';
export const MAX_PAGE_LABEL_LENGTH = 6;

export const normalizePageLabel = (value?: string | null) => {
  const text = (value ?? '').replace(/\s+/g, '').slice(0, MAX_PAGE_LABEL_LENGTH);
  return text || DEFAULT_PAGE_LABEL;
};

/** 과목의 "페이지" 글자. 후행과목을 공부 중이고 그 후행과목에 글자를 정했으면 그 글자 */
export const getPageLabel = (subject?: { pageLabel?: string } | null) => {
  const full = subject as Subject | null | undefined;
  if (full && Array.isArray(full.followUpSubjects) && full.followUpSubjects.length > 0 && typeof full.totalPages === 'number') {
    const stage = getActiveSubjectStage(full);
    const followUp = stage?.isFollowUp ? full.followUpSubjects.find(item => item.id === stage.id) : undefined;
    if (followUp?.pageLabel) return normalizePageLabel(followUp.pageLabel);
  }
  return normalizePageLabel(subject?.pageLabel);
};

/** 위치("p.31")에 쓰는 글자: 기본은 소문자 p, 직접 정한 글자는 그대로 */
export const pagePositionLabel = (label: string) => (label === DEFAULT_PAGE_LABEL ? 'p' : label);

/** "페이지당", "푸는 페이지"처럼 낱말로 쓰는 자리: 기본이면 페이지, 직접 정한 글자면 그 글자 */
export const pageWord = (label: string) => (label === DEFAULT_PAGE_LABEL ? '페이지' : label);

/**
 * 오늘 권장 범위를 글로: 한 단계 안이면 "p.37~40", 후행과목으로 넘치면 "p.37~40 · 2회독 p.1~4"(15일).
 * 넘친 단계는 그 후행과목의 글자(정해 두었으면)로 쓴다.
 */
export const formatRecommendedRanges = (subject: Subject, start: number, pages: number, formatNumber: (value: number) => string) => (
  recommendedRangeParts(subject, start, pages, formatNumber).join(' · ')
);

/** 단계마다 한 덩이: ["p.37~40", "2회독 p.1~4"] (좁은 화면에서는 줄을 나눠 보인다) */
export const recommendedRangeParts = (subject: Subject, start: number, pages: number, formatNumber: (value: number) => string): string[] => {
  const ranges = getRecommendedRanges(subject, start, pages);
  const firstPos = pagePositionLabel(getPageLabel(subject));
  if (!ranges.length) return [`${firstPos}.${formatNumber(start)}~${formatNumber(start + Math.max(1, pages) - 1)}`];
  return ranges.map((range, index) => {
    const own = range.isFollowUp ? (subject.followUpSubjects || []).find(item => item.id === range.stageId)?.pageLabel : undefined;
    const pos = index === 0 ? firstPos : pagePositionLabel(normalizePageLabel(own ?? subject.pageLabel));
    const span = range.start === range.end ? `${pos}.${formatNumber(range.start)}` : `${pos}.${formatNumber(range.start)}~${formatNumber(range.end)}`;
    return index === 0 ? span : `${range.name} ${span}`;
  });
};

/**
 * 12월 20일 점검: 페이지 글자 뒤에 붙는 조사(받침이 있으면 앞 것, 없으면 뒤 것). "10단원이 차면" · "10P가 차면" · "문제를".
 * 한글은 받침으로, 숫자 · 영어 글자는 읽는 소리의 받침(엘 · 엠 · 엔 · 알, 영 · 일 · 삼 · 육 · 칠 · 팔)으로 고른다.
 */
export const pageJosa = (label: string, withFinal: string, withoutFinal: string) => {
  const last = (label.trim().slice(-1) || 'P').toUpperCase();
  const code = last.charCodeAt(0) - 0xac00;
  if (code >= 0 && code < 11172) return code % 28 ? withFinal : withoutFinal;
  return /[LMNR013678]/.test(last) ? withFinal : withoutFinal;
};
