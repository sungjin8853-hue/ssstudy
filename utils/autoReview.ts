import type { StudyLog, Subject } from '../types';
import { getLogProgressPages, getLogStudyDate } from './schedule';
import { fsrsIntervalMs, fsrsReview } from './fsrs';
import { registerPendingLog } from './review';
import { retagAfterReplace } from './similarCells';
import { pendingChapterGroups } from './chapterReview';
import { pastSessions, previousUnitSpeed, recommendSubjectGrade, speedPerHour, SUBJECT_GRADE_RATING } from './subjectFeedback';
import type { SubjectGrade } from './subjectFeedback';

/**
 * 자동 복습 넣기(3일 요청, 4일 바꿈, 8일 다시 바꿈): 과목에서 켜 두면 "복습에 넣기"를 누르지 않아도 공부를 저장하면 바로 복습에 들어간다.
 *  - 8일 "일정 시간이 채워지면 복습하는 게 아니라 바로바로 복습으로 들어가게 하고 3시간 단위로 복습을 넣은 시간을 나누어 거의 동일 시각에 한 복습은
 *    동일한 때에 한 것으로": 저장할 때마다 넣는다. 아직 복습하지 않은 자동 묶음(같은 과목 · 같은 단계)의 넣은 때로부터 3시간 안에 넣는 공부는
 *    그 묶음에 들어가 같은 때(묶음의 처음 넣은 때)에 넣은 것으로 본다. 3시간이 지나면 새 묶음이다.
 *  - 앞 공부가 끝나고 1시간 안에 이어 한 공부는 한 기록으로 합쳐 저장한다(4일, 아직 복습하지 않은 앞 기록에만).
 *  - 묶음의 난도는 묶음 전체 속도(푼 장수 합 ÷ 걸린 시간 합)를 바로 앞에 공부한 단위(앞 묶음)의 속도와 견준 추천 난도다(앞 단위가 없으면 지난 공부 전체 평균, 그것도 없으면 보통).
 *    묶음에 공부가 더해질 때마다 묶음 전체를 다시 매기고, 기억(FSRS)은 묶음의 넣은 때에 평가한 것이다.
 */
export const DEFAULT_AUTO_REVIEW_HOURS = 1;
export const AUTO_REVIEW_SAME_TIME_MS = 60 * 60 * 1000;
/** 8일: 넣은 때가 이만큼 안이면 같은 때에 넣은 것으로 본다(3시간 단위) */
export const AUTO_REVIEW_GROUP_MS = 3 * 60 * 60 * 1000;

/** 복습 하나에 모을 공부 시간(시간). 0이면 저장할 때마다 넣는다 */
export const autoReviewHoursOf = (subject: Pick<Subject, 'autoReviewHours'> | undefined) => {
  const hours = Number(subject?.autoReviewHours);
  return Number.isFinite(hours) && hours >= 0 ? hours : DEFAULT_AUTO_REVIEW_HOURS;
};

/**
 * 12월 20일 "1복습 하나에 모을 공부시간 페이지로도": 모을 양을 시간 대신 페이지(진척 페이지 합)로도 정한다.
 * 시간은 기록의 공부 시간 합, 페이지는 기록의 진척 페이지 합(단원 사이 건너뜀을 뺀 것, 계획의 페이지와 같다). 0이면 둘 다 저장할 때마다 넣는다.
 */
export const DEFAULT_AUTO_REVIEW_PAGES = 10;
/**
 * 12월 21일 "단위가 끝나면 자동으로 넣는 것과 항상 넣는 것만": unit은 묶음의 단원이 끝났는지(unitDone)로, always는 늘 찼다.
 * hours · pages는 예전 설정(이제 화면에서 고르지 않는다. 시험 · 예전 기록 계산에만 남는다)
 */
export type AutoReviewGoal = { by: 'hours'; hours: number } | { by: 'pages'; pages: number } | { by: 'always' }
  | { by: 'unit'; unitDone: (group: readonly StudyLog[], logs: readonly StudyLog[]) => boolean };

export const autoReviewModeOf = (subject: Pick<Subject, 'autoReviewMode'> | undefined): 'unit' | 'always' => (subject?.autoReviewMode === 'unit' ? 'unit' : 'always');

/** 단원(단위)이 끝난 기다리는 묶음인가: 그 묶음 기록이 든 단원을 끝 페이지까지 공부했다(저장 화면 "여기서 단위가 끝나요"와 같은 계산) */
export const autoUnitDoneOf = (subject: Subject) => (group: readonly StudyLog[], logs: readonly StudyLog[]) => {
  const ids = new Set(group.map(log => log.id));
  return pendingChapterGroups(subject, logs).some(chapter => chapter.finished && chapter.number !== null && chapter.logs.some(log => ids.has(log.id)));
};

/** 과목의 자동 복습 기준(12월 21일부터 단위 · 항상 둘) */
export const autoReviewGoalFor = (subject: Subject): AutoReviewGoal => (
  autoReviewModeOf(subject) === 'unit' ? { by: 'unit', unitDone: autoUnitDoneOf(subject) } : { by: 'always' }
);

export const autoReviewPagesOf = (subject: Pick<Subject, 'autoReviewPages'> | undefined) => {
  const pages = Number(subject?.autoReviewPages);
  return Number.isFinite(pages) && pages >= 0 ? pages : DEFAULT_AUTO_REVIEW_PAGES;
};

export const autoReviewGoalOf = (subject: Pick<Subject, 'autoReviewBy' | 'autoReviewHours' | 'autoReviewPages'> | undefined): AutoReviewGoal => (
  subject?.autoReviewBy === 'pages' ? { by: 'pages', pages: autoReviewPagesOf(subject) } : { by: 'hours', hours: autoReviewHoursOf(subject) }
);

/** 숫자만 주면 시간(예전 부르는 법) */
const goalOf = (goal: number | AutoReviewGoal | undefined): AutoReviewGoal => (
  typeof goal === 'number' ? { by: 'hours', hours: goal } : goal ?? { by: 'hours', hours: DEFAULT_AUTO_REVIEW_HOURS }
);

/** 모은 공부: 시간(분) · 페이지 */
export const autoReviewCollected = (group: readonly StudyLog[]) => ({
  minutes: group.reduce((sum, log) => sum + (Number(log.timeSpentMinutes) || 0), 0),
  pages: group.reduce((sum, log) => sum + (Number(getLogProgressPages(log)) || 0), 0)
});

/** 모은 공부가 정한 양만큼 찼는가. 12월 21일: "이어서 풀기"로 저장한 기록이 든 묶음은 끝까지 풀 때까지 넣지 않는다 */
export const autoReviewFilled = (group: readonly StudyLog[], goal: number | AutoReviewGoal | undefined, logs: readonly StudyLog[] = group) => {
  if (group.some(log => log.continueLater)) return false;
  const target = goalOf(goal);
  if (target.by === 'always') return true;
  if (target.by === 'unit') return target.unitDone(group, logs);
  const { minutes, pages } = autoReviewCollected(group);
  return target.by === 'pages' ? pages >= target.pages - 1e-9 : minutes >= target.hours * 60 - 1e-9;
};

const isStudyLog = (log: StudyLog) => !log.isRepeatReview && !log.reviewParentSubjectId;
const stageOf = (log: StudyLog) => log.subjectStageId || log.subjectId;
const endMs = (log: StudyLog) => Date.parse(log.timestamp);
const startMs = (log: StudyLog) => endMs(log) - Math.max(0, Number(log.timeSpentMinutes) || 0) * 60000;
const sumOf = (a?: number, b?: number) => (a === undefined && b === undefined ? undefined : (Number(a) || 0) + (Number(b) || 0));

/** 자동 복습으로 모으는 중인(아직 넣지 않은) 기록 */
export const isAutoWaiting = (log: StudyLog) => Boolean(log.unitReviewPending && (log.autoReviewWaiting || log.autoReviewQueued));
/** 자동으로 넣었고 아직 한 번도 복습하지 않은 기록(묶음에 더하거나 합칠 수 있다) */
export const isFreshAutoRegistered = (log: StudyLog) => Boolean(log.autoReviewRegistered && log.reviewRegisteredAt && !log.unitReviewPending
  && !log.isReviewed && !(log.reviewStep ?? 0) && !(log.basicReviewTimeRecords?.length) && !log.reviewQuestionSchedules);

/** 앞 기록(earlier)에 바로 이어 한 기록(later)을 한 기록으로 합친다: 장수 · 시간은 더하고 범위는 앞 시작 ~ 뒤 끝, 노트는 차례로 잇는다 */
export const mergeStudyLogs = (earlier: StudyLog, later: StudyLog): StudyLog => {
  const contiguous = Number.isInteger(earlier.endPage) && later.startPage === earlier.endPage! + 1;
  const plainRange = contiguous && earlier.progressPages === undefined && later.progressPages === undefined
    && Boolean(earlier.pageCountIsExplicit) === Boolean(later.pageCountIsExplicit);
  const memos = [earlier.reviewMemo, later.reviewMemo].filter(memo => (memo ?? '').trim().length > 0) as string[];
  const concat = <T,>(a?: T[], b?: T[]) => (a?.length || b?.length ? [...(a ?? []), ...(b ?? [])] : undefined);
  return {
    ...earlier,
    pagesRead: (Number(earlier.pagesRead) || 0) + (Number(later.pagesRead) || 0),
    // 진척(장수)은 두 기록의 합 그대로다. 범위가 그대로 이어지지 않으면(단원 사이 건너뜀 등) 합을 따로 적어 둔다
    ...(plainRange ? {} : { progressPages: getLogProgressPages(earlier) + getLogProgressPages(later) }),
    endPage: later.endPage ?? earlier.endPage,
    timeSpentMinutes: (Number(earlier.timeSpentMinutes) || 0) + (Number(later.timeSpentMinutes) || 0),
    timeAttackMinutes: sumOf(earlier.timeAttackMinutes, later.timeAttackMinutes),
    organizationMinutes: sumOf(earlier.organizationMinutes, later.organizationMinutes),
    pomodoroSession: earlier.pomodoroSession || later.pomodoroSession,
    timestamp: later.timestamp,
    reviewMemo: memos.length ? memos.join('\n') : undefined,
    reviewMemoDocument: memos.length > 1 ? undefined : (earlier.reviewMemoDocument ?? later.reviewMemoDocument),
    basicReviewTimeRecords: concat(earlier.basicReviewTimeRecords, later.basicReviewTimeRecords),
    reviewSubjectTimeRecords: concat(earlier.reviewSubjectTimeRecords, later.reviewSubjectTimeRecords),
    autoReviewCut: earlier.autoReviewCut || later.autoReviewCut || undefined
  };
};

/**
 * 모으는 중인 앞 기록이 끝나고 1시간 안에 시작한 기록이면 앞 기록에 합친다. 합친 뒤의 기록 id를 돌려준다(합치지 않으면 그대로).
 * 같은 과목 · 같은 단계 · 같은 공부한 날 · 앞으로 이어지는 범위일 때만, 사진이 둘 다 있거나 직접 넣은 기록이면 합치지 않는다.
 */
export const simplifyAutoLog = (logs: StudyLog[], logId: string): { logs: StudyLog[]; id: string } => {
  const incoming = logs.find(log => log.id === logId);
  if (!incoming || !isStudyLog(incoming)) return { logs, id: logId };
  const before = logs
    .filter(log => log.id !== incoming.id && log.subjectId === incoming.subjectId && isStudyLog(log) && stageOf(log) === stageOf(incoming) && endMs(log) <= endMs(incoming))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const previous = before[before.length - 1];
  // 10일: 모으는 중인 앞 기록에만 합친다(이미 넣은 기록에 합치던 8일 방식은 되돌림)
  if (!previous || !isAutoWaiting(previous) || previous.manualEntry || incoming.manualEntry) return { logs, id: logId };
  // 공부한 날이 다르면(자정을 넘김) 합치지 않는다: 합치면 뒤 공부가 앞 날짜로 세어져 그날 계획에서 빠진다
  if (getLogStudyDate(previous) !== getLogStudyDate(incoming)) return { logs, id: logId };
  if (startMs(incoming) - endMs(previous) > AUTO_REVIEW_SAME_TIME_MS) return { logs, id: logId };
  if (!Number.isInteger(previous.endPage) || !Number.isInteger(incoming.startPage) || incoming.startPage! <= previous.endPage!) return { logs, id: logId };
  // 범위는 바로 이어지거나(다음 페이지) 둘 다 단원 기록(진척 장수를 따로 가짐)일 때만 합친다: 사이를 건너뛴 기록을 합치면 나중에 고칠 때 건너뛴 쪽까지 진척으로 세어진다
  const chapterLogs = previous.progressPages !== undefined && incoming.progressPages !== undefined;
  if (incoming.startPage !== previous.endPage! + 1 && !chapterLogs) return { logs, id: logId };
  if (previous.photoBase64 && incoming.photoBase64) return { logs, id: logId };
  const merged = mergeStudyLogs(previous, { ...incoming, photoBase64: undefined });
  const withPhoto = { ...merged, photoBase64: previous.photoBase64 ?? incoming.photoBase64 };
  // 12월 20일 비슷한 셀: 뒤 기록을 가리키던 태그는 앞 기록으로 옮기고, 합친 노트로 태그를 다시 찾는다(뒤 기록의 태그가 사라지지 않게)
  const combined = logs.filter(log => log.id !== incoming.id).map(log => (log.id === previous.id ? withPhoto : log));
  return { logs: retagAfterReplace(combined, [incoming.id], withPhoto), id: previous.id };
};

const totals = (list: readonly StudyLog[]) => list.reduce((sum, log) => ({
  pages: sum.pages + (Number.isFinite(log.pagesRead) ? log.pagesRead : 0),
  minutes: sum.minutes + (Number.isFinite(log.timeSpentMinutes) ? log.timeSpentMinutes : 0)
}), { pages: 0, minutes: 0 });

/**
 * 묶음 기록들의 난도: 묶음 전체 속도를 그 과목 지난 공부의 평균 속도와 비교한 추천(없으면 보통).
 * 견주는 기준은 복습할 부분 바로 앞에 공부한 단위(앞 묶음)의 속도이고, 앞 단위가 없으면 지난 공부 전체의 총합 평균이다(4일).
 */
export const autoReviewGradeOf = (logs: readonly StudyLog[], group: readonly StudyLog[]): SubjectGrade => {
  const ids = new Set(group.map(log => log.id));
  const subjectId = group[0]?.subjectId ?? '';
  const own = totals(group);
  // 4일: 복습할 부분 바로 앞에 공부한 단위(앞 묶음)와 견준다. 앞 단위가 없으면 지난 공부 전체 평균과 견준다
  const previous = previousUnitSpeed(logs, subjectId, group);
  const past = totals(pastSessions(logs.filter(log => !ids.has(log.id)), subjectId, 'study'));
  return recommendSubjectGrade(speedPerHour(own.pages, own.minutes), previous ?? speedPerHour(past.pages, past.minutes)) ?? 'good';
};

/** 모은 기록들(members)을 한 묶음으로 at 때에 복습에 넣는다: 난도는 autoReviewGradeOf, 범위는 기록 범위를 합친 것 */
export const registerAutoGroup = (logs: StudyLog[], memberIds: readonly string[], atMs: number): StudyLog[] => {
  const ids = new Set(memberIds);
  const members = logs.filter(log => ids.has(log.id));
  if (!members.length) return logs;
  // 8일: 묶음에 고른 난도가 있으면 그것이 실제 난도다(마지막에 고른 것). 없으면 추천 난도
  const chosen = members.map(log => log.autoReviewChosenGrade).find(Boolean);
  const grade = chosen ?? autoReviewGradeOf(logs, members);
  const card = fsrsReview(null, SUBJECT_GRADE_RATING[grade], atMs);
  const starts = members.map(log => log.startPage ?? log.endPage).filter((page): page is number => Number.isFinite(page));
  const ends = members.map(log => log.endPage ?? log.startPage).filter((page): page is number => Number.isFinite(page));
  const range = starts.length && ends.length ? { start: Math.min(...starts), end: Math.max(...ends) } : undefined;
  return logs.map(log => (ids.has(log.id)
    ? registerPendingLog({ ...log, feedbackGrade: grade, reviewFsrs: card, autoReviewQueued: undefined, autoReviewWaiting: undefined, autoReviewCut: undefined, autoReviewRegistered: true,
      ...(chosen ? { autoReviewChosenGrade: chosen } : {}) }, atMs, range)
    : log));
};

/**
 * 막 저장한 기록 하나(logId)를 자동 복습에 넣는다(10일 "이전처럼": 4일 방식으로 되돌림): 1시간 안에 이어 한 공부면 앞 기록에 합치고, 같은 단계에 모은 공부 시간이
 * 정한 양(시간 또는 12월 20일부터 페이지)만큼 차면(또는 force: 바로 복습 넣기 · 과목을 다 끝냄) 모은 기록을 한 묶음으로 넣는다. 아니면 모으는 중으로 둔다.
 * 다른 단계에 모으던 기록은 단계가 바뀐 것이니 먼저 넣는다. 대기 중이 아니면 그대로 돌려준다.
 * 켜기 전에 저장한 대기 기록(autoReviewWaiting이 아닌 것)은 건드리지 않는다(9일).
 * 묶음을 복습에 넣을 때만 그 묶음의 난도를 묻는다(8일). 13일 "1시간이 채워지지도 않았는데 자동 복습 피드백이 뜬다": 모으는 중에는 묻지 않는다.
 */
export const registerAutoReview = (
  logs: StudyLog[], logId: string, goal: number | AutoReviewGoal = DEFAULT_AUTO_REVIEW_HOURS, force = false,
  /** 묶음을 넣기 직전에 할 일(노트 합치기: 복습에 넣을 때 이전 쪽 노트에 합친다) */
  beforeRegister: (logs: StudyLog[], ids: string[]) => StudyLog[] = current => current
): StudyLog[] => {
  const incoming0 = logs.find(log => log.id === logId);
  if (!incoming0 || !incoming0.unitReviewPending) return logs;
  // 12월 21일 "이어서 풀기를 하면 자동 복습으로 넣지 않고": 모으는 중으로만 둔다(합치지도, 다른 단계 묶음을 넣지도 않는다). 끝까지 풀어 저장할 때 함께 넣는다
  if (incoming0.continueLater) {
    return logs.map(log => (log.id === logId ? { ...log, autoReviewQueued: undefined, autoReviewCut: undefined, autoReviewWaiting: true, autoReviewAsk: undefined } : log));
  }
  const atMs = endMs(incoming0);
  const register = (current: StudyLog[], ids: string[]) => registerAutoGroup(beforeRegister(current, ids), ids, atMs);
  const cut = force || Boolean(incoming0.autoReviewCut);
  const simplified = simplifyAutoLog(logs, logId);
  let next = simplified.logs;
  const incoming = next.find(log => log.id === simplified.id)!;
  // 12월 21일 "단위가 있어도 복습을 넣으면 지금까지 한 것들이 들어가게": 넣을 때는 자동 복습을 켜기 전에 저장한 대기 기록까지 기다리는 기록을 모두 넣는다.
  // 아직 끝까지 풀지 않은 "이어서 풀기" 기록만 빼 둔다(끝까지 풀어 저장할 때 함께 들어간다)
  const waiting = next.filter(log => log.id !== incoming.id && log.subjectId === incoming.subjectId && log.unitReviewPending && !log.continueLater && isStudyLog(log));
  const otherStage = waiting.filter(log => stageOf(log) !== stageOf(incoming));
  if (otherStage.length) next = register(next, otherStage.map(log => log.id));
  const group = [...waiting.filter(log => stageOf(log) === stageOf(incoming)), incoming];
  const askIds = new Set(group.map(log => log.id));
  if (cut || autoReviewFilled(group, goal, next)) {
    // 17일: 학습량 입력에서 이 묶음의 난도를 이미 골랐으면 다시 묻지 않는다
    if (incoming0.autoReviewChosenGrade) return register(next, group.map(log => log.id));
    return register(next, group.map(log => log.id)).map(log => (askIds.has(log.id) ? { ...log, autoReviewAsk: true } : log));
  }
  return next.map(log => (log.id === incoming.id
    ? { ...log, autoReviewQueued: undefined, autoReviewCut: undefined, autoReviewWaiting: true, autoReviewAsk: undefined }
    : askIds.has(log.id) && log.autoReviewAsk ? { ...log, autoReviewAsk: undefined } : log));
};

/** 모으는 중인 묶음을 가리키는 키(넣은 때가 아직 없다) */
export const AUTO_WAITING_GROUP = 'waiting';

/**
 * 8일: 물어볼 자동 묶음(과목 하나에 가장 최근 것). 모으는 중인 묶음이면 groupAt이 AUTO_WAITING_GROUP, 넣은 묶음이면 넣은 때.
 * 그사이 복습을 해 버린 묶음은 묻지 않는다.
 */
export const autoReviewAskOf = (logs: readonly StudyLog[], subjectId: string): { groupAt: string; members: StudyLog[] } | null => {
  // 13일: 모으는 중인 묶음은 묻지 않는다(전 판에서 모으는 중에 물음 표시가 붙은 기록도). 넣은 묶음만 묻는다
  const asking = logs.filter(log => log.subjectId === subjectId && log.autoReviewAsk && isFreshAutoRegistered(log));
  if (!asking.length) return null;
  const groupAt = asking.map(log => log.reviewRegisteredAt!).sort().at(-1)!;
  return { groupAt, members: logs.filter(log => log.subjectId === subjectId && log.reviewRegisteredAt === groupAt && isFreshAutoRegistered(log)) };
};

/**
 * 8일: 자동 묶음의 난도를 고른 것으로 정한다(마지막에 고른 난도가 실제 종합 난도). grade가 없으면(닫기) 그대로 두고 묻기만 끝낸다.
 * 모으는 중인 묶음이면 고른 난도를 적어 두었다가 넣을 때 쓴다. 넣은 묶음이면 넣은 때에 그 난도로 평가한 기억(FSRS)으로 바꾼다. 이미 복습한 기록은 바꾸지 않는다.
 */
export const chooseAutoReviewGrade = (logs: StudyLog[], subjectId: string, groupAt: string, grade?: SubjectGrade): StudyLog[] => {
  if (groupAt === AUTO_WAITING_GROUP) {
    return logs.map(log => {
      if (log.subjectId !== subjectId) return log;
      if (log.unitReviewPending && log.autoReviewWaiting) return { ...log, autoReviewAsk: undefined, ...(grade ? { autoReviewChosenGrade: grade } : {}) };
      return log.autoReviewAsk ? { ...log, autoReviewAsk: undefined } : log;
    });
  }
  const atMs = Date.parse(groupAt);
  const card = grade ? fsrsReview(null, SUBJECT_GRADE_RATING[grade], atMs) : null;
  return logs.map(log => {
    if (log.subjectId !== subjectId) return log;
    if (log.autoReviewAsk && log.reviewRegisteredAt !== groupAt) return { ...log, autoReviewAsk: undefined };
    if (!log.autoReviewRegistered || log.reviewRegisteredAt !== groupAt) return log;
    if (!card || !grade || !isFreshAutoRegistered(log)) return { ...log, autoReviewAsk: undefined };
    return { ...log, autoReviewAsk: undefined, autoReviewChosenGrade: grade, feedbackGrade: grade, reviewFsrs: card,
      nextReviewDate: new Date(card.lastReviewMs + fsrsIntervalMs(card)).toISOString() };
  });
};

/**
 * 모은 시간이 이미 정한 시간 이상인 묶음을 넣는다(설정에서 시간을 줄였을 때 다음 저장을 기다리지 않게). 단계마다 따로, 넣는 때는 그 묶음 마지막 공부 때.
 * 넣을 것이 없으면 그대로 돌려준다.
 */
export const flushFilledAutoGroups = (
  logs: StudyLog[], subjectId: string, goal: number | AutoReviewGoal,
  beforeRegister: (logs: StudyLog[], ids: string[]) => StudyLog[] = current => current,
  exceptId?: string
): StudyLog[] => {
  // 12월 21일: 켜기 전에 저장한 대기 기록도 함께(이어서 풀기 기록만 뺀다). 자동 복습 기록이 하나도 없으면 건드리지 않는다(넣을 때가 아니다)
  const waiting = logs.filter(log => log.id !== exceptId && log.subjectId === subjectId && log.unitReviewPending && !log.continueLater && isStudyLog(log)
    && !log.autoReviewQueued && !log.autoReviewCut);
  if (!waiting.some(log => log.autoReviewWaiting)) return logs;
  const stages = [...new Set(waiting.map(stageOf))];
  return stages.reduce((current, stage) => {
    const group = waiting.filter(log => stageOf(log) === stage);
    if (!autoReviewFilled(group, goal, current)) return current;
    const ids = group.map(log => log.id);
    return registerAutoGroup(beforeRegister(current, ids), ids, Math.max(...group.map(endMs)));
  }, logs);
};
