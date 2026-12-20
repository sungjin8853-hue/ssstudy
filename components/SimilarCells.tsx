import React, { useMemo } from 'react';
import type { StudyLog } from '../types';
import type { NoteQuestion } from '../utils/reviewQuestions';
import { similarCellsForQuestion } from '../utils/similarCells';

type Owner = Parameters<typeof similarCellsForQuestion>[0];

/**
 * 12월 20일 "이후 문제를 낼 때 태그를 한 셀들도 조그맣게 보여주기": 문제 줄의 맨 앞 칸과 위치는 같고 글만 비슷한 줄(최대 3개).
 * 지금 문제의 정답이 든 줄은 정답을 확인한 뒤에 보인다. 없으면 아무것도 그리지 않는다.
 */
export const useSimilarCells = (owner: Owner | null | undefined, question: NoteQuestion | null | undefined, logs: readonly StudyLog[]) => useMemo(
  () => (owner && question ? similarCellsForQuestion(owner, question, logs) : []),
  [owner, question, logs]
);

export const SimilarCellsList: React.FC<{ items: ReturnType<typeof similarCellsForQuestion>; revealed: boolean }> = ({ items, revealed }) => {
  if (!items.length) return null;
  return (
    <section aria-label="비슷한 셀" data-testid="similar-cells" className="flex w-full max-w-3xl flex-col items-center gap-1 whitespace-normal text-center">
      {items.map(item => (
        <p key={item.key} data-similar-cell="true" data-similar-hidden={item.hidden && !revealed ? 'true' : undefined}
          className="max-w-full break-words text-[13px] font-medium leading-5 text-slate-500">
          <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-black text-slate-500">비슷한 셀</span>
          {item.hidden && !revealed ? <span className="text-slate-400">정답 확인 뒤 보여요</span> : item.text}
          {item.pages && <span className="ml-1.5 text-[12px] text-slate-400">{item.pages}</span>}
        </p>
      ))}
    </section>
  );
};

/** 문제 내용 밑에 비슷한 셀을 붙인다. 비슷한 셀이 없으면 문제 내용만 그대로 돌려준다(화면 모양이 바뀌지 않게) */
export const WithSimilarCells: React.FC<{
  owner: Owner | null | undefined;
  question: NoteQuestion | null | undefined;
  logs: readonly StudyLog[];
  revealed: boolean;
  children: React.ReactNode;
}> = ({ owner, question, logs, revealed, children }) => {
  const items = useSimilarCells(owner, question, logs);
  if (!items.length) return <>{children}</>;
  return (
    <div className="flex w-full flex-col items-center gap-4">
      {children}
      <SimilarCellsList items={items} revealed={revealed} />
    </div>
  );
};
