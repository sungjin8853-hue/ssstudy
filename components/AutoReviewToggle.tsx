import React from 'react';
import { DEFAULT_AUTO_REVIEW_PAGES } from '../utils/autoReview';
import { DEFAULT_PAGE_LABEL, pageJosa, pageWord } from '../utils/pageLabel';

/**
 * 23일 "자동복습 끄고 키는 거는 학습 설정에서 과목을 처음 만들때 설정가능하게, 혹은 학습설정에서 수정으로":
 * 켜면 "복습에 넣기"를 누르지 않아도 공부를 저장하면 모인 공부가 한 묶음으로 복습에 들어간다.
 * 모을 시간(autoReviewHours)은 그대로 자동 복습 설정 창에서 고친다.
 */
export const AutoReviewToggle: React.FC<{
  value: boolean; onChange: (value: boolean) => void;
  /** 23일: 복습 하나에 모을 공부 시간(자동 복습을 켰을 때만 보인다). 학습 실행에 있던 설정을 여기로 옮겼다 */
  hours?: number; onHoursChange?: (hours: number) => void;
  /** 12월 20일 "모을 공부시간 페이지로도": 시간 대신 페이지로 모을 수도 있다(onByChange가 있을 때만 고르는 단추가 보인다) */
  by?: 'hours' | 'pages'; onByChange?: (by: 'hours' | 'pages') => void;
  pages?: number; onPagesChange?: (pages: number) => void;
  /** 과목의 페이지 글자(기본 P → "페이지") */
  pageLabel?: string;
  dark?: boolean; testId?: string;
}> = ({ value, onChange, hours, onHoursChange, by = 'hours', onByChange, pages, onPagesChange, pageLabel = DEFAULT_PAGE_LABEL, dark = false, testId = 'auto-review-register' }) => {
  const byPages = by === 'pages' && Boolean(onPagesChange);
  const word = pageWord(pageLabel);
  const unitButton = (on: boolean) => `h-10 min-w-[56px] px-3 text-sm font-black transition-colors ${on
    ? 'bg-indigo-600 text-white' : dark ? 'bg-slate-900 text-slate-300' : 'bg-slate-50 text-slate-600'}`;
  return (
  <div className="flex flex-col gap-2">
  <button type="button" role="switch" aria-checked={value} data-testid={testId}
    onClick={event => { event.preventDefault(); event.stopPropagation(); onChange(!value); }}
    onMouseDown={event => event.stopPropagation()}
    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${dark
      ? value ? 'border-indigo-500 bg-indigo-900/40' : 'border-slate-700 bg-slate-800'
      : value ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
    <span className="min-w-0">
      <span className={`block text-sm font-black ${dark ? 'text-white' : 'text-slate-800'}`}>자동 복습 넣기</span>
      <span className={`block text-[12px] font-bold ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
        {value ? '"복습에 넣기"를 누르지 않아도 모인 공부를 한 묶음으로 복습에 넣어요' : '"복습에 넣기"를 누를 때만 복습에 들어가요'}
      </span>
    </span>
    <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${value ? 'bg-indigo-500' : dark ? 'bg-slate-600' : 'bg-slate-300'}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${value ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
  </button>
  {value && onHoursChange && (
    <div data-testid={`${testId}-hours`} data-auto-review-by={byPages ? 'pages' : 'hours'} className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 ${dark ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'}`}>
      <span className={`w-full text-sm font-black ${dark ? 'text-white' : 'text-slate-800'}`}>{byPages ? `복습 하나에 모을 공부 ${word}` : '복습 하나에 모을 공부 시간'}</span>
      {onByChange && onPagesChange && (
        <span role="group" aria-label="모을 양을 세는 단위" className={`flex overflow-hidden rounded-xl border ${dark ? 'border-slate-600' : 'border-slate-300'}`}>
          <button type="button" aria-pressed={!byPages} data-testid={`${testId}-by-hours`} className={unitButton(!byPages)}
            onClick={event => { event.preventDefault(); event.stopPropagation(); onByChange('hours'); }} onMouseDown={event => event.stopPropagation()}>시간</button>
          <button type="button" aria-pressed={byPages} data-testid={`${testId}-by-pages`} className={unitButton(byPages)}
            onClick={event => { event.preventDefault(); event.stopPropagation(); onByChange('pages'); }} onMouseDown={event => event.stopPropagation()}>{word}</button>
        </span>
      )}
      {byPages ? (
        <input type="number" inputMode="numeric" min={0} step={1} value={pages ?? DEFAULT_AUTO_REVIEW_PAGES} aria-label={`복습 하나에 모을 ${word} 수`}
          data-testid={`${testId}-pages-input`}
          onChange={event => onPagesChange!(Math.max(0, Math.round(Number(event.target.value) || 0)))}
          onClick={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}
          className={`h-10 w-20 rounded-xl border px-2 text-right text-base font-black outline-none ${dark ? 'border-slate-600 bg-slate-900 text-white' : 'border-slate-300 bg-slate-50 text-slate-900'}`} />
      ) : (
        <input type="number" inputMode="decimal" min={0} step={0.5} value={hours ?? 1} aria-label="복습 하나에 모을 공부 시간"
          onChange={event => onHoursChange(Math.max(0, Number(event.target.value) || 0))}
          onClick={event => event.stopPropagation()} onMouseDown={event => event.stopPropagation()}
          className={`h-10 w-20 rounded-xl border px-2 text-right text-base font-black outline-none ${dark ? 'border-slate-600 bg-slate-900 text-white' : 'border-slate-300 bg-slate-50 text-slate-900'}`} />
      )}
      <span className={`text-sm font-black ${dark ? 'text-slate-300' : 'text-slate-700'}`}>{byPages ? word : '시간'}</span>
      <span className={`w-full text-[12px] font-bold ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
        {byPages
          ? ((pages ?? DEFAULT_AUTO_REVIEW_PAGES) <= 0 ? `0${word}${pageJosa(word, '이면', '면')} 공부를 저장할 때마다 넣어요.` : `이만큼 ${word}${pageJosa(word, '을', '를')} 공부하면 한 묶음으로 복습에 넣어요.`)
          : (hours ?? 1) <= 0 ? '0시간이면 공부를 저장할 때마다 넣어요.' : '이만큼 공부가 모이면 한 묶음으로 복습에 넣어요.'}
      </span>
    </div>
  )}
  </div>
  );
};
