import React from 'react';
import { PagedSheet } from './NoteTab';
import { ReviewNoteSummary } from './ReviewNoteSummary';

export interface ReviewNotePageItem {
  key: string;
  /** 기록 범위(예: 1~10) */
  range: string;
  /** 바로 뒤의 풀지 않은 곳(있으면) */
  unsolved?: string | null;
  memo: string;
  /** 가릴 문제 열쇠(이번에 물어본 답 · 복습 간격이 8일에 닿은 답) */
  maskedKeys: string[];
}

/**
 * 12월 19일 "복습 문제를 다 푼 뒤 나오는 노트 내용은 일렬로 나열하지 말고 측정 중이 아닌 정리노트 보기 같이 페이지로":
 * 복습한 기록들의 노트를 정리노트 보기처럼 격자 종이 위에 한 쪽씩 넘겨 본다(아래 쪽 넘김 줄).
 * 가린 답은 그대로 가려 두고, 누르면 보인다.
 */
export const ReviewNotePages: React.FC<{ items: ReviewNotePageItem[]; positionLabel: string; rows?: number }> = ({ items, positionLabel, rows = 16 }) => {
  if (!items.length) return null;
  return (
    <div data-testid="review-note-pages" className="overflow-hidden rounded-xl border border-rose-100 bg-white p-2.5">
      <PagedSheet rows={rows} grid label="복습한 정리노트" resetKey={items.map(item => item.key).join('|')}>
        {items.map((item, index) => (
          // 모든 줄이 격자 한 칸(28px)씩이라 쪽 경계에서 줄이 잘리지 않는다(12월 19일 점검)
          <section key={item.key} data-review-note-page-item={item.key}>
            {index > 0 && <div aria-hidden="true" className="h-7" />}
            <h4 className="flex h-7 items-center gap-2 text-[15px] font-black text-slate-800">
              <span className="rounded-md bg-indigo-700 px-2 py-0.5 text-xs font-black text-white">정리노트</span>
              {item.range}
            </h4>
            <p data-testid="review-pages" className="flex flex-wrap items-center gap-x-2 text-sm font-bold leading-7 text-slate-600">
              복습한 곳 {positionLabel}.{item.range}
              {item.unsolved && <span data-testid="review-unsolved" className="my-0.5 rounded-md bg-amber-100 px-2 leading-6 text-amber-900">풀지 않은 곳 {item.unsolved}</span>}
            </p>
            <ReviewNoteSummary memo={item.memo} maskedKeys={item.maskedKeys} flat />
          </section>
        ))}
      </PagedSheet>
    </div>
  );
};
