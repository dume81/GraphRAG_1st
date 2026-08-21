// 수집 원장(ledger.json) 읽기/쓰기 — 멱등 스킵·실패 재시도·차단·반려 카운트 (TECH-SPEC §2.4.4).
// 스캐폴딩 스텁 — 구현은 ROADMAP 슬라이스 3(원자적 쓰기는 §2.5 스테이징 규칙 적용).

/**
 * @returns {Promise<never>}
 */
export async function loadLedger() {
  throw new Error('미구현 — ROADMAP 슬라이스 3(S1 웹 크롤러)에서 구현됩니다.');
}
