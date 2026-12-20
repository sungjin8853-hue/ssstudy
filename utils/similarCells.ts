import type { StudyLog } from '../types';
import { findSimilarCellTags, scanNoteStatements, statementCells, statementHead, type SimilarCellTag } from './noteMerge';
import { buildReviewQuestions, type NoteQuestion } from './reviewQuestions';
import { withLogShorthand } from './noteShorthand';

/**
 * 12월 20일 "기존 합치기를 변형하여 비슷한 것은 해당 위치에 태그하는 방식으로 저장하고 이후 문제를 낼 때 태그를 한 셀들도 조그맣게 보여주기"
 * · "위치는 정확히 같을 때 텍스트만 유사할 때 태그".
 * 저장: 같은 과목의 앞선 노트(합치기와 같은 범위)와 이 노트 안에서 짝을 찾아 새 기록에 남긴다. 노트 글은 바꾸지 않는다.
 * 보이기: 문제가 나온 줄의 맨 앞 칸에 걸린 태그를 양쪽(이 기록이 남긴 것 · 다른 기록이 이 기록을 가리킨 것)에서 모아, 지금 노트에 그 줄이 남아 있는 것만 보인다.
 */

type NoteOwner = Pick<StudyLog, 'id' | 'subjectId' | 'timestamp' | 'reviewMemo' | 'similarCells'> & Partial<Pick<StudyLog, 'reviewParentSubjectId' | 'startPage' | 'endPage'>>;

const norm = (text: string) => text.replace(/\s+/g, '');

/** 합치기가 보는 앞선 노트와 같은 범위: 같은 과목, 복습 측정 기록이 아닌 것, 이 기록보다 먼저 저장한 것 */
const earlierSources = (log: NoteOwner, logs: readonly NoteOwner[]) => logs
  .filter(item => item.id !== log.id && item.subjectId === log.subjectId && !item.reviewParentSubjectId
    && item.timestamp < log.timestamp && (item.reviewMemo ?? '').trim().length > 0)
  .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
  .map(item => ({ id: item.id, memo: item.reviewMemo ?? '' }));

export const similarCellTagsFor = (log: NoteOwner, logs: readonly NoteOwner[]): SimilarCellTag[] => {
  const memo = log.reviewMemo ?? '';
  if (!memo.trim()) return [];
  try {
    return withLogShorthand(log, () => findSimilarCellTags(memo, earlierSources(log, logs), log.id));
  } catch {
    return [];
  }
};

/** 저장할 때: 새 기록에 비슷한 셀 태그를 붙인다(없으면 지운다) */
export const withSimilarCellTags = <T extends NoteOwner>(log: T, logs: readonly NoteOwner[]): T => {
  const tags = similarCellTagsFor(log, logs);
  if (!tags.length) return log.similarCells ? { ...log, similarCells: undefined } : log;
  return { ...log, similarCells: tags };
};

export interface SimilarCellView {
  key: string;
  /** 비슷한 칸이 든 줄 글(분류기준 표시는 뺀다) */
  text: string;
  /** 다른 쪽 기록의 페이지(같은 노트면 없음) */
  pages: string;
  /** 지금 문제의 정답이 들어 있어 정답을 확인하기 전에는 가린다 */
  hidden: boolean;
}

const nodesCache = new Map<string, ReturnType<typeof buildReviewQuestions>['nodes']>();
const nodesOf = (owner: NoteOwner) => {
  const memo = owner.reviewMemo ?? '';
  const key = `${owner.subjectId}\u0000${memo}`;
  let nodes = nodesCache.get(key);
  if (!nodes) {
    nodes = withLogShorthand(owner, () => buildReviewQuestions(memo).nodes);
    if (nodesCache.size > 40) nodesCache.clear();
    nodesCache.set(key, nodes);
  }
  return nodes;
};

/**
 * 문제가 나온 줄들의 칸 이름. 문제 글자 범위가 든 노드 글에서 그 범위가 놓인 한 줄을 찾아 칸을 나눈다
 * (노드는 여러 줄 덩어리일 수 있고, 끝이 열린 제목 아래 줄은 제목과 이어 읽혀 맨 앞 칸이 제목일 수 있어 줄의 모든 칸을 본다)
 */
const questionHeads = (owner: NoteOwner, question: NoteQuestion) => {
  const nodes = new Map(nodesOf(owner).map(node => [node.id, node]));
  const heads = new Set<string>();
  [...question.promptSpans, ...question.answerSpans].forEach(span => {
    const node = nodes.get(span.nodeId);
    if (!node || node.type !== 'text') return;
    const at = Math.max(0, Math.min(span.start, node.text.length));
    const start = node.text.lastIndexOf('\n', at - 1) + 1;
    const end = node.text.indexOf('\n', at);
    const line = node.text.slice(start, end < 0 ? undefined : end);
    statementCells(line).forEach(name => { if (name) heads.add(name); });
  });
  return heads;
};

const pageLabel = (owner: NoteOwner) => {
  const { startPage, endPage } = owner;
  if (!startPage) return '';
  return endPage && endPage !== startPage ? `p.${startPage}–${endPage}` : `p.${startPage}`;
};

/** 다른 노트에서 그 칸으로 시작하는 줄 글(지금 노트에 남아 있을 때만) */
const lineOf = (owner: NoteOwner, cell: string) => {
  const name = norm(statementHead(cell).name || cell);
  const found = withLogShorthand(owner, () => scanNoteStatements(owner.reviewMemo ?? ''))
    .find(statement => statementHead(statement.text).name === name);
  return found ? found.text.trim().replace(/^(\[[^\]\n]*\]\s*)+/, '') : null;
};

export const similarCellsForQuestion = (owner: NoteOwner, question: NoteQuestion, logs: readonly NoteOwner[], limit = 3): SimilarCellView[] => {
  try {
    const heads = questionHeads(owner, question);
    if (!heads.size) return [];
    const byId = new Map(logs.map(item => [item.id, item]));
    byId.set(owner.id, owner);
    const targets: { logId: string; cell: string; own: string }[] = [];
    (owner.similarCells ?? []).forEach(tag => {
      if (heads.has(norm(statementHead(tag.cell).name || tag.cell))) targets.push({ logId: tag.otherLogId, cell: tag.otherCell, own: tag.cell });
    });
    // 같은 노트 안의 짝은 거꾸로도, 다른 기록이 이 기록을 가리킨 태그도 모은다
    (owner.similarCells ?? []).forEach(tag => {
      if (tag.otherLogId === owner.id && heads.has(norm(statementHead(tag.otherCell).name || tag.otherCell))) targets.push({ logId: owner.id, cell: tag.cell, own: tag.otherCell });
    });
    logs.forEach(item => {
      if (item.id === owner.id || item.subjectId !== owner.subjectId) return;
      (item.similarCells ?? []).forEach(tag => {
        if (tag.otherLogId === owner.id && heads.has(norm(statementHead(tag.otherCell).name || tag.otherCell))) targets.push({ logId: item.id, cell: tag.cell, own: tag.otherCell });
      });
    });
    const answer = norm(question.answer || '');
    const views: SimilarCellView[] = [];
    const seen = new Set<string>();
    for (const target of targets) {
      if (views.length >= limit) break;
      const other = byId.get(target.logId);
      if (!other) continue;
      const text = lineOf(other, target.cell);
      if (!text) continue;
      const key = `${target.logId}\u0000${norm(text)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // 정답이 든 줄이거나, 이 문제가 비슷한 그 칸 자체를 묻는 것이면(비슷한 글이 정답을 짐작하게 한다) 정답 확인 뒤에 보인다
      const asksCell = answer.length > 0 && answer.includes(norm(statementHead(target.own).name || target.own));
      views.push({ key, text, pages: other.id === owner.id ? '' : pageLabel(other), hidden: asksCell || (answer.length > 0 && norm(text).includes(answer)) });
    }
    return views;
  } catch {
    return [];
  }
};
