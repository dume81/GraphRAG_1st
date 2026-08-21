// S3 KG 생성 오케스트레이터 — 엔진 어댑터·failover·스키마 자동 등재 (TECH-SPEC §1.4·§2.1).
// 스캐폴딩 스텁 — 구현은 ROADMAP 슬라이스 5 (엔진 스모크는 슬라이스 1.5).
// 구현 시 이 폴더에 engines/{codex,claude}.js + resolveEngine.js가 추가된다.

/**
 * @param {{ files?: string[], engine?: 'codex'|'claude', failover?: boolean, limit?: number, force?: boolean }} _options
 * @returns {Promise<never>}
 */
export async function generateKg(_options) {
  throw new Error('미구현 — ROADMAP 슬라이스 5(S3 KG 생성기)에서 구현됩니다.');
}
