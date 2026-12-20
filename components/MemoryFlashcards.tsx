import React, { useMemo, useState } from 'react';
import type { NoteQuestion } from '../utils/reviewQuestions';
import { ReviewQuestionContent } from './ReviewQuestionContent';
import { WithSimilarCells } from './SimilarCells';
import type { StudyLog } from '../types';

/**
 * 12월 18일 "학습을 완료 버튼을 누르면 … 노트 문제가 바로 암기 플래시 카드가 나오면 좋겠어(fsrs아님)
 * 그리고 플래시카드 까지 끝내야만 학습이 끝난 거야":
 * 방금 쓴 정리노트의 문제를 카드로 한 바퀴 돈다. 외우는 용도라 정오답을 매기지 않고 복습 일정도 건드리지 않는다.
 * 모든 카드를 한 번씩 뒤집어 봐야 학습을 끝낼 수 있다.
 */
export const MemoryFlashcards: React.FC<{
  questions: NoteQuestion[];
  criterion?: string | null;
  memo: string;
  /** 같은 과목의 노트 글들(`[ ]` 집합 추천에 쓴다) */
  setMemos?: readonly string[];
  /** 비슷한 셀(12월 20일): 이 노트(저장 전)와 같은 과목 기록들 */
  similar?: { owner: React.ComponentProps<typeof WithSimilarCells>['owner']; logs: readonly StudyLog[] } | null;
  /** 카드를 다 보고 학습을 끝낸다 */
  onDone: () => void;
  /** 노트를 고치러 정리 화면으로 돌아간다(측정 시간은 그대로) */
  onEditNote?: () => void;
}> = ({ questions, criterion, memo, setMemos, similar, onDone, onEditNote }) => {
  const [at, setAt] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [seen, setSeen] = useState<Record<number, true>>({});
  const total = questions.length;
  const question = questions[Math.min(at, total - 1)];
  const left = useMemo(() => questions.reduce((count, _, index) => count + (seen[index] ? 0 : 1), 0), [questions, seen]);
  const move = (step: number) => {
    setAt(previous => Math.min(total - 1, Math.max(0, previous + step)));
    setRevealed(false);
  };
  const reveal = () => {
    setRevealed(true);
    setSeen(previous => ({ ...previous, [at]: true }));
  };
  if (!question) return null;
  return (
    <section data-testid="memory-flashcards" aria-label="암기 플래시카드" className="flex w-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-indigo-600 px-3 py-1 text-[13px] font-black text-white">암기 플래시카드</span>
          <span data-testid="flash-progress" className="text-sm font-black text-slate-700">{at + 1} / {total}</span>
        </div>
        {onEditNote && (
          <button type="button" data-testid="flash-edit-note" onClick={onEditNote}
            className="h-10 rounded-xl border-2 border-slate-300 bg-white px-3 text-[13px] font-black text-slate-700 hover:bg-slate-50">노트 고치기</button>
        )}
      </div>

      <div className="rounded-2xl border-2 border-indigo-200 bg-white p-4 shadow-sm">
        <p className="mb-2 text-sm font-bold text-slate-500">{revealed ? '정답' : '머릿속으로 먼저 떠올려 보세요'}</p>
        <WithSimilarCells owner={similar?.owner} question={question} logs={similar?.logs ?? []} revealed={revealed}>
          <ReviewQuestionContent question={question} criterion={criterion} revealed={revealed} memo={memo} setMemos={setMemos} />
        </WithSimilarCells>
      </div>

      <div className="flex flex-col gap-3">
        {revealed ? (
          <button type="button" data-testid="flash-hide" onClick={() => setRevealed(false)}
            className="h-12 rounded-2xl border-2 border-slate-300 bg-white text-sm font-black text-slate-700 hover:bg-slate-50">정답 다시 가리기</button>
        ) : (
          <button type="button" data-testid="flash-reveal" onClick={reveal}
            className="h-[68px] rounded-2xl bg-indigo-700 text-xl font-black text-white shadow-[0_4px_0_#312E81] hover:bg-indigo-800">정답 확인</button>
        )}
        <div className="flex items-center justify-between gap-2">
          <button type="button" data-testid="flash-prev" onClick={() => move(-1)} disabled={at <= 0}
            className="h-12 rounded-xl border-2 border-indigo-300 bg-white px-4 text-base font-black text-indigo-900 disabled:opacity-40 enabled:hover:bg-indigo-50">◀ 이전</button>
          <span className="text-center text-xs font-bold text-slate-500">
            {left > 0 ? `아직 안 본 카드 ${left}장` : '카드를 모두 봤어요'}
          </span>
          <button type="button" data-testid="flash-next" onClick={() => move(1)} disabled={at >= total - 1}
            className="h-12 rounded-xl border-2 border-indigo-300 bg-white px-4 text-base font-black text-indigo-900 disabled:opacity-40 enabled:hover:bg-indigo-50">다음 ▶</button>
        </div>
        <button type="button" data-testid="flash-done" onClick={onDone} disabled={left > 0}
          className="h-14 rounded-2xl bg-rose-500 text-[17px] font-black text-white shadow-[0_4px_0_#9F1239] disabled:opacity-40 enabled:hover:bg-rose-600">
          {left > 0 ? `카드 ${left}장을 더 봐야 끝나요` : '학습 끝내기'}
        </button>
      </div>
    </section>
  );
};
