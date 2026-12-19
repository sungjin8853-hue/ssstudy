import React, { useLayoutEffect, useRef } from 'react';
import type { SubjectChapter } from '../types';
import { chapterKey } from '../utils/subjectChapters';

/**
 * 12월 19일 "단위 범위를 넣잖아 거기서 해당 범위에서 노트 처음에 무엇을 넣을지 미리 지정할 수 있게":
 * 단원 범위마다 그 범위를 공부하기 시작할 때 정리노트 맨 앞에 써 둘 글. 비우면 아무것도 넣지 않는다.
 * 한 쪽짜리 범위는 `1`처럼 한 숫자로 보인다(`1~1`로 쓰지 않아도 된다).
 */
export const ChapterIntroFields: React.FC<{
  chapters: readonly SubjectChapter[];
  intros: Readonly<Record<string, string>>;
  onChange: (next: Record<string, string>) => void;
  word: string;
  testIdPrefix?: string;
}> = ({ chapters, intros, onChange, word, testIdPrefix = 'chapter-intro' }) => {
  if (!chapters.length) return null;
  return (
    <div data-testid={`${testIdPrefix}-list`} className="mt-1.5 space-y-1.5 rounded-xl border border-slate-200 bg-white p-2"
      onClick={event => event.stopPropagation()}>
      <p className="px-1 text-[12px] font-bold text-slate-500">범위마다 노트 처음에 쓸 글 · 선택 (그 범위를 시작할 때 노트 맨 앞에 들어가요)</p>
      <div className="max-h-64 space-y-1.5 overflow-y-auto">
        {chapters.map(chapter => {
          const key = chapterKey(chapter);
          const label = chapter.startPage === chapter.endPage ? `${chapter.startPage}` : key;
          return (
            <label key={key} className="flex items-start gap-2">
              <span className="mt-1.5 w-[6.5rem] shrink-0 rounded-md bg-indigo-50 px-2 py-1 text-center text-[13px] font-black text-indigo-700">{label} {word}</span>
              <GrowingTextarea testId={`${testIdPrefix}-${key}`} value={intros[key] ?? ''}
                onChange={value => onChange({ ...intros, [key]: value })} />
            </label>
          );
        })}
      </div>
    </div>
  );
};

/** 쓴 만큼 늘어나는 칸(줄바꿈 · 좁은 화면에서 접힌 줄까지). 12월 19일 점검: 폰에서 긴 주소가 접히면 칸 안에서 위가 잘려 보였다 */
const GrowingTextarea: React.FC<{ testId: string; value: string; onChange: (value: string) => void }> = ({ testId, value, onChange }) => {
  const field = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea ref={field} data-testid={testId} rows={1} value={value} placeholder="예: 1단원 세포의 구조"
      onChange={event => onChange(event.target.value)}
      className="min-h-[2.25rem] w-full resize-none overflow-hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[15px] font-bold text-slate-800 outline-none focus:ring-4 focus:ring-indigo-500/10" />
  );
};
