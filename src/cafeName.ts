// A stall, cart, truck or vending machine listed under the cafe category has no table to move an appointment to.
// Matched by these words only, so branch names such as 테크노점 or 갈매점 stay.
export const stallWords = ['가판대', '포장마차', '푸드트럭', '커피트럭', '자판기'];

// A stall word with one of these right after it reads as the name of a shop, as in 푸드트럭하우스.
// The name alone cannot tell a truck from a building, and leaving out a cafe that exists is the
// worse mistake here, so such a name stays.
export const shopEndings = ['하우스'];

export function isStall(name: string): boolean {
  return stallWords.some((word) =>
    name.split(word).slice(1).some((rest) => !shopEndings.some((ending) => rest.startsWith(ending))),
  );
}

// Keep the raw identifiers for older links, but never offer a missing business name or a stall.
export function hasCafeName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed !== '업소명없음' && !isStall(trimmed);
}
