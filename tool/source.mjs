export function isToeicReview(value) {
  const url = new URL(value);
  return url.origin === 'https://study.thaylongtoeic.com' && /^\/review\/?$/.test(url.pathname);
}
