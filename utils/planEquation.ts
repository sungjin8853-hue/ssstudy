import { getLocalDateKey, parseStudyDate } from './schedule';

/**
 * 12월 19일 "계획에서 내가 학습날 마다 몇 페이지씩 할 것인지 쓸 수 있는 칸을 만들고 나머지 요소들 간 정량적 관계를
 * 분석하여 방정식이 성립되면 나머지 값이 자동으로 설정":
 *
 *   공부할 페이지 수 N = 학습일당 페이지 p × 학습일 수 K
 *   K = 시작 날짜(오늘보다 앞이면 오늘)부터 목표 완료 날짜까지(그날 포함) 고른 학습 요일의 날 수
 *
 * 둘을 알면 나머지 하나가 정해진다. 페이지는 나누어떨어지지 않으므로 p = ⌈N ÷ K⌉,
 * 마감은 ⌈N ÷ p⌉번째 학습일, 끝 페이지는 시작 + p × K − 1(단원이 없을 때만).
 */

const MAX_DAYS = 365 * 30;

const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/** 계획을 세기 시작하는 날: 시작 날짜가 오늘보다 뒤면 그날, 아니면 오늘 */
export const planCountFrom = (startDateKey: string, today = new Date()) => {
  const todayKey = getLocalDateKey(today);
  return startDateKey && startDateKey > todayKey ? startDateKey : todayKey;
};

/** from부터 to까지(둘 다 포함) 학습 요일의 날 수 */
export const countStudyDays = (fromKey: string, toKey: string, weekdays: readonly number[]) => {
  if (!fromKey || !toKey || toKey < fromKey || !weekdays.length) return 0;
  const from = parseStudyDate(fromKey);
  let count = 0;
  for (let offset = 0; offset <= MAX_DAYS; offset += 1) {
    const day = addDays(from, offset);
    if (getLocalDateKey(day) > toKey) break;
    if (weekdays.includes(day.getDay())) count += 1;
  }
  return count;
};

/** from부터 세어 n번째 학습일(1부터)의 날짜 */
export const nthStudyDate = (fromKey: string, n: number, weekdays: readonly number[]): string | null => {
  if (!fromKey || !(n >= 1) || !weekdays.length) return null;
  const from = parseStudyDate(fromKey);
  let count = 0;
  for (let offset = 0; offset <= MAX_DAYS; offset += 1) {
    const day = addDays(from, offset);
    if (!weekdays.includes(day.getDay())) continue;
    count += 1;
    if (count >= n) return getLocalDateKey(day);
  }
  return null;
};

export type PlanSolveField = 'perDay' | 'date' | 'end';

export interface PlanSolveInput {
  /** 계획을 세는 첫날(planCountFrom) */
  fromKey: string;
  weekdays: readonly number[];
  /** 공부할 페이지 수(단원이 있으면 단원 안의 페이지만) */
  pages: number;
  /** 시작 페이지(끝 페이지를 구할 때) */
  startPage: number;
  deadline: string;
  perDay: number | null;
  /** 정해 줄 값 */
  solve: PlanSolveField;
}

export interface PlanSolveResult {
  field: PlanSolveField;
  /** 학습일 수 */
  studyDays: number;
  pages: number;
  perDay: number;
  deadline: string;
  endPage: number;
}

export const solvePlan = (input: PlanSolveInput): PlanSolveResult | null => {
  const { fromKey, weekdays, startPage, solve } = input;
  const perDay = input.perDay !== null && input.perDay > 0 ? Math.ceil(input.perDay) : null;
  if (solve === 'perDay') {
    const studyDays = countStudyDays(fromKey, input.deadline, weekdays);
    if (!(input.pages >= 1) || studyDays < 1) return null;
    return { field: solve, studyDays, pages: input.pages, perDay: Math.ceil(input.pages / studyDays), deadline: input.deadline, endPage: startPage + input.pages - 1 };
  }
  if (solve === 'date') {
    if (!(input.pages >= 1) || perDay === null) return null;
    const studyDays = Math.ceil(input.pages / perDay);
    const deadline = nthStudyDate(fromKey, studyDays, weekdays);
    if (!deadline) return null;
    return { field: solve, studyDays, pages: input.pages, perDay, deadline, endPage: startPage + input.pages - 1 };
  }
  const studyDays = countStudyDays(fromKey, input.deadline, weekdays);
  if (perDay === null || studyDays < 1) return null;
  const pages = perDay * studyDays;
  return { field: solve, studyDays, pages, perDay, deadline: input.deadline, endPage: startPage + pages - 1 };
};

/**
 * 어느 값을 정해 줄지: 끝 페이지를 비웠고(단원 없음) 날짜 · 학습일당 페이지를 모두 썼으면 끝 페이지.
 * 아니면 학습일당 페이지와 목표 완료 날짜 중 덜 최근에 고친 쪽(한 번도 안 고쳤으면 학습일당 페이지).
 */
export const pickSolveField = (state: {
  hasDeadline: boolean;
  hasPerDay: boolean;
  endEmpty: boolean;
  canSolveEnd: boolean;
  deadlineEditedAt: number;
  perDayEditedAt: number;
}): PlanSolveField | null => {
  if (state.canSolveEnd && state.endEmpty && state.hasDeadline && state.hasPerDay) return 'end';
  if (state.hasDeadline && !state.hasPerDay) return 'perDay';
  if (state.hasPerDay && !state.hasDeadline) return 'date';
  if (!state.hasPerDay && !state.hasDeadline) return null;
  return state.perDayEditedAt > state.deadlineEditedAt ? 'date' : 'perDay';
};
