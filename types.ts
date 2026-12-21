/** "과목·폴더 관리"에서 폴더(또는 맨 위) 안의 순서를 직접 정했을 때만 있다. parentId는 맨 위면 'root'. */
export interface ListOrder {
  parentId: string;
  index: number;
}

export interface TagDefinition {
  id: string;
  name: string;
  color: string;
  isVisible: boolean;
  parentId?: string;
  listOrder?: ListOrder;
}

export interface FollowUpSubject {
  id: string;
  sourceSubjectId?: string;
  name: string;
  startPage: number;
  endPage: number;
  completedPage: number;
  reviewSubjectIds?: string[];
  /** 이 후행과목의 단원(공부 범위). 있으면 시작·끝 페이지는 첫 단원 시작과 마지막 단원 끝이다 */
  chapters?: SubjectChapter[];
  /** 재기 전에 정한 이 후행과목의 한 페이지 시간(분, 임시값). 학습 측정에서 바꿀 수 있다. 없으면 합쳐 만든 원래 과목의 임시값 */
  initialAverageTimePerPage?: number;
  /** 이 후행과목을 공부하는 동안의 필수 여부. 없으면 본 과목의 값 */
  isRequired?: boolean;
  /** 이 후행과목에서 "페이지"를 부르는 글자. 없으면 본 과목의 글자 */
  pageLabel?: string;
}

/** 단원: 과목을 만들 때 미리 정해 둔 공부 범위(예: 1~10, 20~30). 페이지 순서대로 단원이라 부르고, 단원 사이 페이지는 공부하지 않는다. */
export interface SubjectChapter {
  startPage: number;
  endPage: number;
  /** 12월 19일: 이 범위를 공부하기 시작할 때 정리노트 맨 앞에 미리 써 둘 글(계획에서 직접 쓴다) */
  noteIntro?: string;
}

export interface Subject {
  id: string;
  name: string;
  materialType?: 'problem' | 'concept';
  createdAt?: string;
  planResetDate?: string;
  startPage?: number;
  totalPages: number;
  completedPages: number;
  targetDate: string;
  /** 복습에 넣기를 누르지 않아도 공부를 저장하면 자동으로 복습에 넣는다(3일). 공부 시간이 autoReviewHours만큼 모이면 한 묶음으로 넣는다(4일) */
  autoReviewRegister?: boolean;
  /** 자동 복습 하나에 모을 공부 시간(시간, 4일). 없으면 1시간, 0이면 저장할 때마다 */
  autoReviewHours?: number;
  /**
   * 12월 21일 "자동복습 켜기에 두개만": 단원(단위)이 끝나면 그 묶음을 넣는다(unit) · 저장할 때마다 넣는다(always).
   * 시간 · 페이지로 모으던 예전 설정(autoReviewHours · autoReviewBy · autoReviewPages)은 쓰지 않고, 불러올 때 always로 옮긴다
   */
  autoReviewMode?: 'unit' | 'always';
  /** (예전) 12월 20일 "모을 공부시간 페이지로도": 자동 복습 하나에 모을 양을 시간(기본)으로 셀지 페이지로 셀지 */
  autoReviewBy?: 'hours' | 'pages';
  /** 자동 복습 하나에 모을 페이지 수(autoReviewBy가 pages일 때). 없으면 10, 0이면 저장할 때마다 */
  autoReviewPages?: number;
  /** 12일: 노트를 썼든 안 썼든 기본 복습을 늘 넣는다(학습량 입력 창의 "복습 포함"을 늘 골라 둔다). 과목을 만들 때 · 고칠 때 고른다 */
  alwaysBasicReview?: boolean;
  initialAverageTimePerPage?: number;
  reviewStartPage?: number;
  tagIds?: string[];
  reviewEnabled?: boolean;
  reviewSubjectIds?: string[];
  isRequired?: boolean;
  scheduledWeekdays?: number[];
  scheduledWeekdayPages?: Record<string, number>;
  /**
   * 계획을 세우거나 고칠 때 적어 둔 단계별(과목 자신 · 후행과목 id) 한 페이지의 계획 시간(분, 복습 시간 포함).
   * 하루 시간을 고르게 맞추는 데만 쓴다: 느린 단계의 한 페이지는 빠른 단계의 여러 페이지 몫이다. 없으면 모든 단계를 같게 본다(예전과 같음).
   */
  planMinutesPerPage?: Record<string, number>;
  /** scheduledWeekdayPages가 어느 단계의 페이지로 적혀 있는가(없으면 과목 자신). 지금 단계와 다르면 계획 시간 비율로 바꿔 쓴다 */
  planStageId?: string;
  scheduledWeekdayWeights?: Record<string, number>;
  scheduledWeekdayRemainderDay?: number;
  followUpSubjects?: FollowUpSubject[];
  /**
   * 단원 목록(일반 과목 · 복습과목 모두). 있으면 공부 범위는 이 단원들이고 startPage · totalPages는 첫 단원의 시작 · 마지막 단원의 끝과 같다.
   * 끝 페이지는 푼 장수로 단원 사이를 건너뛰며 계산하고, 학습 진척도는 지금 공부하는 단원 기준이다. 없으면 startPage~totalPages 한 범위다.
   */
  chapters?: SubjectChapter[];
  /** 효율을 초기화하는 페이지 단위(끝 페이지 기준). 0이면 단위 없음. */
  growthPageUnit?: number;
  /** 화면에서 "페이지"를 부르는 글자(기본 P). 예: n, 회, 단원 */
  pageLabel?: string;
  reviewGrowthDisplay?: 'review' | 'unit';
  listOrder?: ListOrder;
  /** 정리노트의 `=`·`-` 단축어(논리어로 읽기). 없으면 예전 기기 설정(기본 켜짐)을 따른다. */
  noteShorthand?: boolean;
}

export interface ReviewMemoLogicalOperator {
  index: number;
  operator: 'and' | 'or' | 'sequence';
}

export type ReviewMemoChildrenRelation = {
  separatorIndex: number;
  operator: 'and';
  type: 'part';
} | {
  separatorIndex: number;
  operator: 'or';
  type: 'alternative';
};

export type ReviewMemoLogicalExpression = {
  type: 'text';
  startIndex: number;
  endIndex: number;
} | {
  type: 'group';
  startIndex: number;
  endIndex: number;
  expression: ReviewMemoLogicalExpression;
} | {
  type: 'and' | 'or' | 'sequence';
  operands: ReviewMemoLogicalExpression[];
};

export interface ReviewMemoNode {
  id: string;
  parentId: string | null;
  type: 'text' | 'toggle';
  text: string;
  order: number;
  logicalOperators?: ReviewMemoLogicalOperator[];
  logicalExpressions?: ReviewMemoLogicalExpression[];
  relationSeparators?: number[];
  childrenRelation?: ReviewMemoChildrenRelation;
}

export interface ReviewMemoDocument {
  version: 1;
  nodes: ReviewMemoNode[];
}

export interface StudyLog {
  id: string;
  subjectId: string;
  subjectNameSnapshot?: string;
  subjectStageId?: string;
  subjectStageNameSnapshot?: string;
  reviewSubjectIdsSnapshot?: string[];
  folderSnapshots?: Array<{
    id: string;
    name: string;
    parentId?: string;
  }>;
  pagesRead: number;
  pageCountIsExplicit?: boolean;
  /** 단원이 있는 과목의 기록: 시작~끝 페이지 사이에서 단원 안에 든 페이지 수(단원 사이를 건너뛴 만큼 빠진다). 진척으로 센다. */
  progressPages?: number;
  pomodoroSession?: boolean;
  /** "학습량 변경" 창에서 직접 넣거나 고친 기록. 과목을 다 끝내지 않은 날에도 오늘 한 기록 · 오늘 완료에 보인다 */
  manualEntry?: boolean;
  startPage?: number;
  endPage?: number;
  timeSpentMinutes: number;
  timeAttackMinutes?: number;
  organizationMinutes?: number;
  reviewBaselineTimePerPage?: number;
  timestamp: string;
  studyDate?: string;
  studyWeekday?: number;
  photoBase64?: string;
  isReviewed?: boolean;
  reviewStep?: number;
  nextReviewDate?: string;
  isCondensed?: boolean;
  reviewEnabled?: boolean;
  /**
   * 페이지 단위가 있는 과목의 공부 기록은 복습을 바로 등록하지 않고 "단위 복습 대기"로 둔다(이때 복습 제외와 같은 모양으로 저장된다).
   * 단위 끝 페이지까지 풀면 그 단위 범위의 기록들이 한꺼번에 복습에 등록되고 이 표시는 사라진다.
   */
  unitReviewPending?: boolean;
  /** 단위 복습으로 등록됐을 때 그 단위의 페이지 범위(예: 1~8). 단위로 등록되지 않은 기록에는 없다. */
  reviewUnitRange?: { start: number; end: number };
  /** "복습에 넣기"로 복습에 넣은 시각. 학습과목의 단위는 이 시각들로 나뉜다(이전 복습에 넣기 ~ 이번 복습에 넣기) */
  reviewRegisteredAt?: string;
  /** 자동 복습 넣기(3일): 저장하자마자 복습에 넣을 기록(아직 넣기 전, 노트 합치기와 함께 곧 넣는다) */
  autoReviewQueued?: boolean;
  /** 자동 복습 넣기로 들어간 기록. 한 묶음은 같은 때(reviewRegisteredAt)에 들어갔다 */
  autoReviewRegistered?: boolean;
  /** 8일: 자동으로 넣은 묶음의 난도를 물어볼 차례(학습을 저장한 뒤 · 같은 묶음에 공부가 더해진 뒤). 고르거나 닫으면 지운다 */
  autoReviewAsk?: boolean;
  /** 8일: 자동 묶음에 마지막으로 고른 난도. 있으면 이것이 묶음의 실제 난도다(없으면 추천 난도) */
  autoReviewChosenGrade?: 'again' | 'hard' | 'good' | 'easy';
  /** 자동 복습으로 공부 시간을 모으는 중(정한 시간이 차면 한 묶음으로 넣는다, 4일) */
  autoReviewWaiting?: boolean;
  /** 측정 도중 "바로 복습 넣기"로 저장한 기록(4일): 저장하자마자 기다리던 기록과 함께 복습에 넣는다 */
  autoReviewCut?: boolean;
  reviewSubjectId?: string;
  reviewTimeSpentMinutes?: number;
  reviewCompletedPages?: number;
  reviewParentSubjectId?: string;
  /**
   * 12월 20일 비슷한 셀 태그: 저장할 때(합치기와 같이) 위치는 똑같은데 맨 앞 칸 글만 비슷한 줄 짝.
   * 이 기록의 칸(cell)과 다른 기록(otherLogId, 같은 기록이면 자기 id)의 칸(otherCell). 문제를 낼 때 양쪽에서 작게 보인다
   */
  similarCells?: Array<{ cell: string; otherLogId: string; otherCell: string }>;
  reviewPageRangeBased?: boolean;
  isRepeatReview?: boolean;
  reviewRepeatStartPage?: number;
  basicReviewTimeRecords?: Array<{
    minutes: number;
    pages: number;
    timestamp: string;
    reviewNumber?: number;
  }>;
  reviewSubjectTimeRecords?: Array<{
    subjectId: string;
    completed?: boolean;
    reviewNumber?: number;
    minutes: number;
    pages: number;
    timestamp: string;
    measurementId?: string;
    includedMeasurementIds?: string[];
    baselineTimePerPage?: number;
    timeAttackMinutes?: number;
    organizationMinutes?: number;
    baselineTimeAttackPerPage?: number;
    timeChangePercent?: number;
    lastEndPage?: number;
  }>;
  reviewMemo?: string;
  reviewMemoDocument?: ReviewMemoDocument;
  /** 과목을 끝낸 뒤 고른 난도 피드백(다시·어려움·보통·쉬움). 속도 평균과 함께 다음 추천에 쓴다. */
  feedbackGrade?: 'again' | 'hard' | 'good' | 'easy';
  /** 과목 단위 FSRS-6 기억(안정도·난이도·횟수·마지막 평가 시각). 난도 피드백이 쌓이면 다음 복습 날짜를 정한다. */
  reviewFsrs?: { stability: number; difficulty: number; reps: number; lapses: number; lastReviewMs: number };
  reviewGatePendingResult?: 'correct' | 'wrong';
  reviewQuestionSchedules?: Record<string, ReviewQuestionSchedule>;
  /** 복습에서 뺀 문제(문제 key → 기록). 노트 글은 그대로 두고 복습에만 나오지 않는다. */
  reviewRemoved?: Record<string, ReviewRemovedQuestion>;
  /** 노트에서 고치기 전의 줄들(최근 것부터 위). 충돌한 값을 모을 때 "이전 값"으로 쓴다. */
  reviewMemoOldLines?: ReviewMemoOldLine[];
  /**
   * 노트를 고쳐 새 문제가 복습에 들어간 것(‘고친 부분을 복습에 넣기’ 켜짐). base는 처음 고치기 전의 글과 일정이고 keys는 들어간 문제들이다.
   * 정리노트의 "복습에 넣지 않기"를 누르면 base로 되돌려 오류를 고친 것처럼(바뀐 문제가 이전 일정을 이어받게) 다시 계산한다. 그 기록을 복습하면 지운다.
   */
  reviewEditIntake?: { base: { memo: string; schedules?: Record<string, ReviewQuestionSchedule>; nextReviewDate?: string }; keys: string[]; at: string };
  reviewQuestionFormat?: 2;
  reviewGateLevel?: number;
  /** 9일: 학습량 입력 창에서 "기본 복습만 제외"로 저장한 기록(복습과목이 있을 때). 기본 복습(복습 문제)은 묻지 않고 복습과목만 한다 */
  basicReviewSkipped?: boolean;
  /** 14일: 복습과목에는 넣지 않는다(기본 복습만). 학습 기록 보기의 "복습 넣기"는 기본 복습만 넣으므로, 복습 제외였던 기록에 붙는다 */
  reviewSubjectsSkipped?: boolean;
  /** 14일 "이어서 풀기"로 저장한 기록: 진척 · 공부 시간은 그대로 쌓이지만, 완료로 끝내기 전까지 효율(장당 시간) 계산에서 빠진다 */
  continueLater?: boolean;
  /** 14일: 완료로 끝낸 기록이 이어 받은 "이어서 풀기" 기록들. 저장할 때 그 기록들의 continueLater를 지워 함께 효율에 든다(합산 시간 ÷ 합산 장수) */
  continuedFromIds?: string[];
  reviewGatePendingSchedules?: Record<string, ReviewQuestionSchedule>;
  reviewGatePendingSteps?: Record<string, number>;
  reviewGateRetry?: {
    dueAt: string;
    intervalMs: number;
    reviewStep: number;
    questionKeys: string[];
  };
}

/** 복습에서 뺀 이유: 논리적 관계에 안 맞아서 / 중요도가 떨어져서 / 같은 문제가 다른 노트에 이미 있어서(주기가 더 짧은 쪽이 남는다) */
export type ReviewRemovedReason = 'logic' | 'low' | 'duplicate';

export interface ReviewRemovedQuestion {
  reason: ReviewRemovedReason;
  at: string;
  /** 뺄 때의 문제 글(목록에 보이려고 남긴다) */
  prompt: string;
  answer: string;
  /** 논리 이유로 뺀 경우 `[!]`를 붙인 줄(노트에서 그 줄이 고쳐지면 `[!]`가 빠지며 문제도 다시 나온다) */
  markedLines?: string[];
  /** `#` 틀이 펼친 줄 하나를 막으려고 노트에 새로 넣은 `[!]` 줄(되돌리면 이 줄은 지운다) */
  addedLines?: string[];
  /** 논리 이유로 뺄 때 모은 충돌 데이터: 같은 값이 나오는 다른 줄들과 고치기 전의 이전 값들 */
  related?: string[];
}

export interface ReviewMemoOldLine {
  text: string;
  /** 고치기 전의 이 줄이 바뀐 때 */
  at: string;
  /** 바뀐 뒤의 줄(있으면) */
  replacedBy?: string;
}

export interface ReviewQuestionSchedule {
  reviewStep: number;
  nextReviewDate: string;
  wrongCount?: number;
  attempts?: number;
  intervalMs?: number;
  masked?: boolean;
  /** FSRS-6 기억 상태(안정도·난이도·횟수·마지막 복습 시각). 등급이 기록된 복습부터 쌓인다. */
  fsrs?: { stability: number; difficulty: number; reps: number; lapses: number; lastReviewMs: number };
  /** 능력 변환 문제의 자유도(0~3). 쉬움을 고를수록 오르고 오답이면 내려간다. */
  freedom?: number;
  /** 첫 시도에서 정답 확인까지 걸린 시간(ms), 최근 몇 번. 걸린 시간으로 난도를 추천할 때의 기준이 된다. */
  responseMs?: number[];
  /** 7일: 기본 복습에서 이 문제를 풀 때마다 처음 고른 난도(오답 · 어렵게 맞음 · 맞음 · 쉽게 맞음). n번째가 그 문제의 n회 복습이다 */
  history?: Array<{ grade: 'again' | 'hard' | 'good' | 'easy'; at: string }>;
}

export interface ReviewMeasurement {
  pagesRead: number;
  baselineTimePerPage: number;
  lastEndPage: number;
  measurementId: string;
  timeAttackMinutes?: number;
  baselineTimeAttackPerPage?: number;
}

export interface Stats {
  averageTimePerPage: number;
  standardDeviation: number;
  totalTimeSpent: number;
  estimatedRemainingTime: number;
}
