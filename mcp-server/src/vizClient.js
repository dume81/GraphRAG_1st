// 시각화 허브 클라이언트 — graph.show/highlight.set 등 POST 푸시 (TECH-SPEC §5).
// 스캐폴딩 스텁 — 구현은 ROADMAP 슬라이스 0.5(하이라이트 경로)·2(프로토콜 완성).
// 대상 주소는 .env의 VIZ_SERVER_URL (기본 http://127.0.0.1:8787).

/**
 * @param {string} _path 예: "/api/highlight"
 * @param {object} _payload §5.2 메시지 스키마
 * @returns {Promise<never>}
 */
export async function pushToHub(_path, _payload) {
  throw new Error('미구현 — ROADMAP 슬라이스 0.5(스파이크 준비)에서 구현됩니다.');
}
