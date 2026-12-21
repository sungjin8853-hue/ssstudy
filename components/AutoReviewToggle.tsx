import React from 'react';

/**
 * 23일 "자동복습 끄고 키는 거는 학습 설정에서 과목을 처음 만들때 설정가능하게, 혹은 학습설정에서 수정으로":
 * 켜면 "복습에 넣기"를 누르지 않아도 공부를 저장하면 모인 공부가 한 묶음으로 복습에 들어간다.
 * 12월 21일부터 넣는 때는 단위가 끝나면 · 항상 둘 중에서 고른다(시간 · 페이지로 모으기는 없앴다).
 */
export const AutoReviewToggle: React.FC<{
  value: boolean; onChange: (value: boolean) => void;
  /**
   * 12월 21일 "자동복습 켜기에 두개만 남기자, 페이지랑 시간은 없애고": 단위가 끝나면 넣기(unit) · 항상 넣기(always).
   * onModeChange가 있을 때 자동 복습을 켜면 고르는 단추가 보인다. 이어서 풀기로 저장한 것은 어느 쪽이든 넣지 않는다
   */
  mode?: 'unit' | 'always'; onModeChange?: (mode: 'unit' | 'always') => void;
  /** 12월 21일 점검: 단원이 없는 과목이면 "단위가 끝나면"은 과목을 다 끝낼 때 넣는다고 알린다 */
  hasUnits?: boolean;
  dark?: boolean; testId?: string;
}> = ({ value, onChange, mode = 'unit', onModeChange, hasUnits = true, dark = false, testId = 'auto-review-register' }) => {
  const modeButton = (on: boolean) => `h-10 flex-1 px-3 text-sm font-black transition-colors ${on
    ? 'bg-indigo-600 text-white' : dark ? 'bg-slate-900 text-slate-300' : 'bg-slate-50 text-slate-600'}`;
  const pick = (next: 'unit' | 'always') => (event: React.MouseEvent) => { event.preventDefault(); event.stopPropagation(); onModeChange?.(next); };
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
  {value && onModeChange && (
    <div data-testid={`${testId}-mode`} data-auto-review-mode={mode} className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 ${dark ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'}`}>
      <span className={`text-sm font-black ${dark ? 'text-white' : 'text-slate-800'}`}>언제 복습에 넣을까요</span>
      <span role="group" aria-label="자동 복습에 넣는 때" className={`flex overflow-hidden rounded-xl border ${dark ? 'border-slate-600' : 'border-slate-300'}`}>
        <button type="button" aria-pressed={mode === 'unit'} data-testid={`${testId}-mode-unit`} className={modeButton(mode === 'unit')}
          onClick={pick('unit')} onMouseDown={event => event.stopPropagation()}>단위가 끝나면</button>
        <button type="button" aria-pressed={mode === 'always'} data-testid={`${testId}-mode-always`} className={modeButton(mode === 'always')}
          onClick={pick('always')} onMouseDown={event => event.stopPropagation()}>항상</button>
      </span>
      <span className={`text-[12px] font-bold ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
        {mode === 'unit'
          ? (hasUnits ? '단원 끝 페이지까지 공부하면 그때까지의 기록을 한 묶음으로 넣어요.' : '이 과목은 단원이 없어서 과목을 다 끝낼 때 한 번에 넣어요.')
          : '공부를 저장할 때마다 넣어요.'} 이어서 풀기로 저장한 것은 끝까지 풀고 저장할 때 함께 넣어요.
      </span>
    </div>
  )}
  </div>
  );
};
