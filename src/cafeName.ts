// Keep the raw identifiers for older links, but never offer a missing business name.
export function hasCafeName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed !== '업소명없음';
}
