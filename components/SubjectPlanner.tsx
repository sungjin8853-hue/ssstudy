import React, { useState } from 'react';
import { AlwaysBasicReviewToggle } from './AlwaysBasicReviewToggle';
import { AutoReviewToggle } from './AutoReviewToggle';
import { Subject, SubjectChapter } from '../types';
import { DEFAULT_GROWTH_PAGE_UNIT, getGrowthUnitSize } from '../utils/pageGrowth';
import { parseChapterText, withChapterIntros } from '../utils/subjectChapters';
import { pickSolveField, planCountFrom, solvePlan } from '../utils/planEquation';
import { ChapterIntroFields } from './ChapterIntroFields';
import { DEFAULT_AUTO_REVIEW_PAGES } from '../utils/autoReview';
import { DEFAULT_PAGE_LABEL, MAX_PAGE_LABEL_LENGTH, normalizePageLabel, pageWord } from '../utils/pageLabel';
import {
  freshWeekdayPagePlan,
  getLocalDateKey,
  WEEKDAYS
} from '../utils/schedule';
import { formatDuration } from '../utils/weekPlan';
import { PlanPriorityNote } from './SpeedPanels';

interface Props {
  onAddSubject: (s: Subject) => void;
}

// 12월 19일: 방정식으로 정해 준 칸 표시
const AutoBadge: React.FC<{ testId: string }> = ({ testId }) => (
  <span data-testid={testId} className="ml-1.5 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-black text-emerald-700">자동</span>
);
const autoFieldClass = 'border-emerald-300 bg-emerald-50/60 text-emerald-900';
const formatDateKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return year === new Date().getFullYear() ? `${month}월 ${day}일` : `${year}년 ${month}월 ${day}일`;
};

export const createNewStudyPlan = (name: string, startPage: number, endPage: number, targetDate: string,
  isRequired: boolean, scheduledWeekdays: number[], growthPageUnit = DEFAULT_GROWTH_PAGE_UNIT,
  pageLabel = DEFAULT_PAGE_LABEL, chapters: SubjectChapter[] = [], startDate = ''): Subject => {
  // 단원을 미리 정했으면 시작·끝 페이지는 첫 단원 시작과 마지막 단원 끝이다
  if (chapters.length > 0) {
    startPage = chapters[0].startPage;
    endPage = chapters[chapters.length - 1].endPage;
  }
  const normalizedStartPage = Math.max(1, Math.round(Number(startPage) || 1));
  const now = new Date();
  return {
    id: Math.random().toString(36).substr(2, 9), name,
    // 19일 "각 학습 과목마다 시작 날짜를 넣을 수 있게": 넣으면 그날부터 계획을 센다(안 넣으면 만든 날)
    createdAt: now.toISOString(), planResetDate: startDate || getLocalDateKey(now),
    startPage: normalizedStartPage,
    totalPages: Math.max(normalizedStartPage, Math.round(Number(endPage) || normalizedStartPage)),
    completedPages: normalizedStartPage - 1, targetDate, isRequired, scheduledWeekdays,
    // 0은 '단위 없음': 효율이 초기화되지 않고 계속 이어진다.
    growthPageUnit: getGrowthUnitSize(growthPageUnit),
    pageLabel: normalizePageLabel(pageLabel),
    ...(chapters.length > 0 ? { chapters: chapters.map(item => ({ ...item })) } : {})
  };
};

export const SubjectPlanner: React.FC<Props> = ({ onAddSubject }) => {
  const [name, setName] = useState('');
  const [startPage, setStartPage] = useState(1);
  const [pages, setPages] = useState(100);
  const [date, setDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  // 23일: 과목을 만들 때 자동 복습 넣기를 켤 수 있다(끄면 "복습에 넣기"를 누를 때만 들어간다)
  const [autoReviewRegister, setAutoReviewRegister] = useState(false);
  const [autoReviewHours, setAutoReviewHours] = useState(1);
  // 12월 20일: 모을 양을 페이지로도
  const [autoReviewBy, setAutoReviewBy] = useState<'hours' | 'pages'>('hours');
  const [autoReviewPages, setAutoReviewPages] = useState(DEFAULT_AUTO_REVIEW_PAGES);
  const [alwaysBasicReview, setAlwaysBasicReview] = useState(false);
  const [growthPageUnit, setGrowthPageUnit] = useState(DEFAULT_GROWTH_PAGE_UNIT);
  const [noPageUnit, setNoPageUnit] = useState(false);
  const [pageLabel, setPageLabel] = useState(DEFAULT_PAGE_LABEL);
  const [chapterText, setChapterText] = useState('');
  // 12월 19일: 범위(`1~10`)마다 노트 처음에 쓸 글
  const [chapterIntros, setChapterIntros] = useState<Record<string, string>>({});
  // 12월 19일: 학습일당 페이지. 목표 완료 날짜와 서로 정해 준다(덜 최근에 고친 쪽이 자동). 끝 페이지를 비우면 끝 페이지를 정해 준다
  const [perDayText, setPerDayText] = useState('');
  const [endText, setEndText] = useState('100');
  const [editClock, setEditClock] = useState({ date: 0, perDay: 0, tick: 0 });
  const touch = (field: 'date' | 'perDay') => setEditClock(current => ({ ...current, [field]: current.tick + 1, tick: current.tick + 1 }));
  // 측정 전 임시 장당 시간(분). 한 장이라도 재면 쓰지 않는다(재 둔 값이 있으면 언제나 그것이 먼저다)
  const [initialMinutes, setInitialMinutes] = useState('');
  const [scheduledWeekdays, setScheduledWeekdays] = useState<number[]>(WEEKDAYS.map(day => day.id));

  const toggleWeekday = (weekday: number) => {
    setScheduledWeekdays(current => {
      if (current.includes(weekday)) {
        if (current.length === 1) return current;
        return current.filter(day => day !== weekday);
      }

      return WEEKDAYS.map(day => day.id).filter(day => current.includes(day) || day === weekday);
    });
  };


  const chapterParse = parseChapterText(chapterText);
  const hasChapters = chapterParse.chapters.length > 0;
  const chaptersWithIntros = withChapterIntros(chapterParse.chapters, chapterIntros);

  // 학습일당 페이지 × 학습일 = 공부할 페이지: 둘을 알면 나머지 하나를 정한다
  const perDayValue = Number(perDayText);
  const hasPerDay = perDayText.trim() !== '' && Number.isFinite(perDayValue) && perDayValue > 0;
  const endEmpty = !hasChapters && endText.trim() === '';
  const solveField = chapterParse.error ? null : pickSolveField({
    hasDeadline: Boolean(date), hasPerDay, endEmpty, canSolveEnd: !hasChapters,
    deadlineEditedAt: editClock.date, perDayEditedAt: editClock.perDay
  });
  const countFrom = planCountFrom(startDate);
  const planPages = hasChapters
    ? chapterParse.chapters.reduce((sum, item) => sum + item.endPage - item.startPage + 1, 0)
    : Math.max(0, Math.round(pages) - Math.max(1, Math.round(startPage) || 1) + 1);
  const solved = solveField ? solvePlan({
    fromKey: countFrom, weekdays: scheduledWeekdays, pages: planPages, startPage: Math.max(1, Math.round(startPage) || 1),
    deadline: date, perDay: hasPerDay ? perDayValue : null, solve: solveField
  }) : null;
  // 화면과 저장에 쓰는 값: 자동으로 정한 칸은 계산한 값
  const effectiveDate = solved?.field === 'date' ? solved.deadline : date;
  const effectivePages = solved?.field === 'end' ? solved.endPage : pages;
  const shownPerDay = solved?.field === 'perDay' ? String(solved.perDay) : perDayText;

  const handleAdd = () => {
    if (!name || !effectiveDate || chapterParse.error) return;
    const date = effectiveDate;
    const nextSubject = createNewStudyPlan(name, startPage, effectivePages, date, isRequired, scheduledWeekdays,
      0, pageLabel, chaptersWithIntros, startDate);

    const initial = Number(initialMinutes);
    onAddSubject({
      ...nextSubject,
      ...(initialMinutes.trim() && Number.isFinite(initial) && initial > 0 ? { initialAverageTimePerPage: initial } : {}),
      ...(alwaysBasicReview ? { alwaysBasicReview: true } : {}),
      ...(autoReviewRegister ? { autoReviewRegister: true, autoReviewHours } : {}),
      ...(autoReviewRegister && autoReviewBy === 'pages' ? { autoReviewBy: 'pages' as const, autoReviewPages } : {}),
      // 12월 19일 점검: 시작 날짜가 뒤면 그날부터 나눈다(학습일당 페이지 칸의 계산과 같은 날 수)
      scheduledWeekdayPages: freshWeekdayPagePlan(nextSubject)
    });
    setName('');
    setStartPage(1);
    setPages(100);
    setDate('');
    setStartDate('');
    setIsRequired(false);
    setAlwaysBasicReview(false);
    setGrowthPageUnit(DEFAULT_GROWTH_PAGE_UNIT);
    setNoPageUnit(false);
    setPageLabel(DEFAULT_PAGE_LABEL);
    setChapterText('');
    setChapterIntros({});
    setPerDayText('');
    setEndText('100');
    setEditClock({ date: 0, perDay: 0, tick: 0 });
    setInitialMinutes('');
    setScheduledWeekdays(WEEKDAYS.map(day => day.id));
  };

  const word = pageWord(normalizePageLabel(pageLabel));
  // 계획은 시간으로 본다: 한 장당 시간(임시값)을 넣고 마감을 정하면 공부하는 날 하루 몇 시간인지 미리 보여 준다(실제 할당은 페이지)
  const initialValue = Number(initialMinutes);
  const previewPlan = (() => {
    if (!effectiveDate || chapterParse.error || !(initialValue > 0)) return null;
    const draft = createNewStudyPlan(name || '새 과목', startPage, effectivePages, effectiveDate, isRequired, scheduledWeekdays, 0, pageLabel, chapterParse.chapters, startDate);
    const plan = freshWeekdayPagePlan(draft);
    const days = scheduledWeekdays.filter(day => (plan[day] || 0) > 0);
    if (!days.length) return null;
    // 하루 시간은 그 과목을 직접 공부하는 시간(복습 제외)
    const week = days.reduce((sum, day) => sum + (plan[day] || 0), 0) * initialValue;
    return { perDay: week / days.length, week };
  })();
  const labelClass = 'ml-1 text-[13px] font-bold text-slate-500';
  const fieldClass = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-bold outline-none transition-all focus:ring-4 focus:ring-indigo-500/10';
  return (
    <div className="animate-fade-in">
      <h2 className="mb-3 flex items-center gap-2 text-xl font-black text-slate-800 md:text-2xl">
        <span className="h-6 w-2 rounded-full bg-indigo-600"></span>
        새 학습 계획 추가
      </h2>

      <div className="space-y-3">
        <div className="space-y-3 rounded-3xl border border-slate-100 bg-slate-50 p-4">
          {/* 입력칸은 가로로 나란히(넓은 화면 4칸, 좁으면 2칸) 놓아 세로로 길어지지 않게 한다 */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 md:grid-cols-4">
            <div className="col-span-2 space-y-1">
              <label htmlFor="new-plan-name" className={labelClass}>과목 명칭</label>
              <input
                id="new-plan-name"
                placeholder="예: 선형대수학, 토익 900"
                value={name}
                onChange={e => setName(e.target.value)}
                className={fieldClass}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-plan-start-date" className={labelClass}>시작 날짜</label>
              <input id="new-plan-start-date" type="date" value={startDate} max={effectiveDate || undefined}
                onChange={e => setStartDate(e.target.value)} className={fieldClass} />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-plan-date" className={labelClass}>목표 완료 날짜{solved?.field === 'date' && <AutoBadge testId="new-plan-date-auto" />}</label>
              <input id="new-plan-date" type="date" value={effectiveDate}
                onChange={e => { setDate(e.target.value); touch('date'); }} className={`${fieldClass} ${solved?.field === 'date' ? autoFieldClass : ''}`} />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-plan-start" className={labelClass}>시작 페이지</label>
              <input id="new-plan-start" type="number" min="1" step="1" value={hasChapters ? chapterParse.chapters[0].startPage : startPage} disabled={hasChapters}
                onChange={e => setStartPage(Number(e.target.value))} className={`${fieldClass} ${hasChapters ? 'opacity-40' : ''}`} />
            </div>
            <div className="space-y-1">
              <label htmlFor="new-plan-end" className={labelClass}>끝 페이지{solved?.field === 'end' && <AutoBadge testId="new-plan-end-auto" />}</label>
              <input id="new-plan-end" type="number" step="1" value={hasChapters ? chapterParse.chapters[chapterParse.chapters.length - 1].endPage : solved?.field === 'end' ? solved.endPage : endText} disabled={hasChapters}
                placeholder="비우면 자동"
                onChange={e => { setEndText(e.target.value); setPages(Number(e.target.value)); }} className={`${fieldClass} ${hasChapters ? 'opacity-40' : ''} ${solved?.field === 'end' ? autoFieldClass : ''}`} />
            </div>
            <div className="col-span-2 space-y-1">
              <label htmlFor="new-plan-chapters" className={labelClass}>단원 범위</label>
              <input id="new-plan-chapters" value={chapterText} placeholder="1~10, 20~30"
                onChange={event => setChapterText(event.target.value)} className={fieldClass} />
              {chapterParse.error && <p data-testid="new-plan-chapters-error" className="ml-1 text-[13px] font-bold text-rose-600">{chapterParse.error}</p>}
              {!chapterParse.error && <ChapterIntroFields chapters={chapterParse.chapters} intros={chapterIntros} onChange={setChapterIntros} word={word} testIdPrefix="new-plan-intro" />}
            </div>
            <div className="col-span-2 space-y-1 md:col-span-1">
              <label htmlFor="new-plan-per-day" className={labelClass}>학습일당 {word}{solved?.field === 'perDay' && <AutoBadge testId="new-plan-per-day-auto" />}</label>
              <input id="new-plan-per-day" data-testid="new-plan-per-day" type="number" min="1" step="1" inputMode="numeric" value={shownPerDay}
                placeholder="예: 10" onChange={event => { setPerDayText(event.target.value); touch('perDay'); }}
                className={`${fieldClass} ${solved?.field === 'perDay' ? autoFieldClass : ''}`} />
            </div>
            <div className="col-span-2 space-y-1 md:col-span-1">
              <label htmlFor="new-plan-page-label" className={labelClass}>단위 이름</label>
              <input id="new-plan-page-label" value={pageLabel} maxLength={MAX_PAGE_LABEL_LENGTH}
                placeholder={DEFAULT_PAGE_LABEL} onChange={event => setPageLabel(event.target.value)} className={fieldClass} />
            </div>
            <div className="col-span-2 space-y-1 md:col-span-1">
              <label htmlFor="new-plan-initial" className={labelClass}>한 {word}당 시간(분)</label>
              <input id="new-plan-initial" data-testid="new-plan-initial" type="number" min="0" step="0.1" inputMode="decimal" value={initialMinutes}
                placeholder="임시값 · 선택" onChange={event => setInitialMinutes(event.target.value)} className={fieldClass} />
              <p className="ml-1 text-[12px] font-bold text-slate-500">한 {word}라도 재면 쓰지 않아요</p>
            </div>
            <div className="col-span-2 space-y-1 md:col-span-1">
              <p className={labelClass}>중요도</p>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setIsRequired(true)}
                  className={`rounded-lg py-2 text-base font-black transition-all ${
                    isRequired
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-400 hover:bg-rose-50 hover:text-rose-500'
                  }`}
                >
                  필수
                </button>
                <button
                  type="button"
                  onClick={() => setIsRequired(false)}
                  className={`rounded-lg py-2 text-base font-black transition-all ${
                    !isRequired
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-400 hover:bg-indigo-50 hover:text-indigo-500'
                  }`}
                >
                  미필수
                </button>
              </div>
            </div>
          </div>
          <div className="space-y-1">
            <p className={labelClass}>학습 요일</p>
            <div className="grid grid-cols-7 gap-1 rounded-xl border border-slate-200 bg-white p-1">
              {WEEKDAYS.map(day => {
                const selected = scheduledWeekdays.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => toggleWeekday(day.id)}
                    className={`rounded-lg py-2 text-base font-black transition-all ${
                      selected
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-400 hover:bg-indigo-50 hover:text-indigo-500'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
          {solved && (
            <p data-testid="new-plan-equation" className="px-1 text-[14px] font-black text-slate-600">
              {solved.field === 'perDay' && <>{solved.pages}{word} ÷ 학습일 {solved.studyDays}일 → 학습일마다 {solved.perDay}{word}</>}
              {solved.field === 'date' && <>{solved.pages}{word} ÷ 하루 {solved.perDay}{word} → 학습일 {solved.studyDays}일 · {formatDateKey(solved.deadline)}까지</>}
              {solved.field === 'end' && <>하루 {solved.perDay}{word} × 학습일 {solved.studyDays}일 → {solved.pages}{word} ({Math.max(1, Math.round(startPage) || 1)}~{solved.endPage})</>}
            </p>
          )}
          {previewPlan && (
            <p data-testid="new-plan-time" className="px-1 text-[14px] font-black text-indigo-700">
              공부하는 날 하루 약 {formatDuration(previewPlan.perDay)} · 한 주 {formatDuration(previewPlan.week)} (복습 제외)
            </p>
          )}
          <AlwaysBasicReviewToggle value={alwaysBasicReview} onChange={setAlwaysBasicReview} testId="new-plan-always-basic-review" />
          <AutoReviewToggle value={autoReviewRegister} onChange={setAutoReviewRegister} hours={autoReviewHours} onHoursChange={setAutoReviewHours}
            by={autoReviewBy} onByChange={setAutoReviewBy} pages={autoReviewPages} onPagesChange={setAutoReviewPages} pageLabel={normalizePageLabel(pageLabel)} testId="new-plan-auto-review" />
          <PlanPriorityNote />
          <p className="px-1 text-[13px] font-bold text-slate-500">
            학습 측정 자동 선택에서는 필수가 먼저 나오고, 같은 그룹 안에서는 예상 시간이 짧은 과목부터 선택됩니다.
          </p>
          <label className="hidden">
            <div>
              <p className="font-black text-slate-700">복습 일정 사용</p>
              <p className="mt-1 text-xs font-medium text-slate-400">
                끄면 이 과목의 학습 기록은 복습 관리에 표시되지 않습니다.
              </p>
            </div>
            <input
              type="checkbox"
              className="h-6 w-6 shrink-0 accent-indigo-600"
            />
          </label>
        </div>
        <button
          onClick={handleAdd}
          className="w-full rounded-2xl bg-indigo-600 py-3 text-base font-black text-white shadow-xl shadow-indigo-100 transition-all hover:bg-indigo-700 active:scale-[0.98]"
        >
          계획 등록
        </button>
      </div>
      <p className="mt-3 text-center text-[13px] font-bold text-slate-400">
        * 등록된 계획은 실시간 데이터 분석을 통해 매일의 권장 학습량을 산출합니다.
      </p>
    </div>
  );
};
