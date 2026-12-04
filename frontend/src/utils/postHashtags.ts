export function getPostHashtags(category?: string | null): string[] {
  // 검색과 화면 표시에서 같은 해시태그를 사용한다.
  return [...new Set((category ?? "").split(/[,#]+/)
    .map((tag) => tag.trim().replace(/\s+/g, "_"))
    .filter(Boolean))];
}
