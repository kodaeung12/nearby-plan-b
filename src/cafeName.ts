// A stall, cart, truck or vending machine listed under the cafe category has no table to move an appointment to.
// Matched by these words only, so branch names such as 테크노점 or 갈매점 stay.
export const stallWords = ['가판대', '포장마차', '푸드트럭', '커피트럭', '자판기'];

// Keep the raw identifiers for older links, but never offer a missing business name or a stall.
export function hasCafeName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed !== '업소명없음' && !stallWords.some((word) => trimmed.includes(word));
}
