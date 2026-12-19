import { findWebLinks } from './reviewQuote';

// 12월 19일 점검: 웹 주소 속 `//`(https://…)는 줄 구분이 아니다(관계도에서 주소가 `https:`와 나머지로 갈라졌다)
let cachedText = '';
let cachedLinks: Array<{ start: number; end: number }> = [];
const insideWebLink = (text: string, index: number) => {
  if (!text.includes('//')) return false;
  if (text !== cachedText) {
    cachedText = text;
    cachedLinks = /https?:\/\/|www\./i.test(text) ? findWebLinks(text) : [];
  }
  return cachedLinks.some(link => index >= link.start && index < link.end);
};

/** 같은 줄 구분 `/`는 두 번 쓴 `//`일 때만 구분이다. 한 번만 쓴 `/`(km/h, 및/또는)는 그냥 글자다. 웹 주소 안의 `//`도 글자다 */
export const isReviewSlash = (text: string, index: number): boolean => (
  text[index] === '/' && (text[index - 1] === '/' || text[index + 1] === '/') && !insideWebLink(text, index)
);
