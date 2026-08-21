// 시각화 허브 푸시 클라이언트 (§5 정본의 송신측).
// **무-throw 계약(§5.5 v2.2)**: 연결 거부·타임아웃·비 2xx(404 포함) 어떤 실패에도
// throw하지 않고 상태 객체로 환원한다 — 검색·답변은 항상 정상 동작(하이라이트만 유실).
import { loadEnv } from '@bibliomind/shared/env';

const PUSH_TIMEOUT_MS = 1500;

/**
 * @param {string} apiPath 예: "/api/highlight"
 * @param {object} payload §5.2 메시지
 * @returns {Promise<{ hubUp: boolean, connected: number, delivered: boolean, note: string | null }>}
 */
export async function pushToHub(apiPath, payload) {
  loadEnv();
  const base = process.env.VIZ_SERVER_URL || 'http://127.0.0.1:8787';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PUSH_TIMEOUT_MS);
  try {
    const res = await fetch(base + apiPath, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (res.status === 404) {
      return { hubUp: true, connected: 0, delivered: false, note: '허브에 하이라이트 수신 라우트가 아직 없습니다(슬라이스 2 예정) — 검색·답변은 정상 동작' };
    }
    if (!res.ok) {
      return { hubUp: true, connected: 0, delivered: false, note: `허브 응답 오류(HTTP ${res.status}) — 검색·답변은 정상 동작` };
    }
    const body = await res.json().catch(() => ({}));
    const connected = Number(body.connected ?? 0);
    return {
      hubUp: true,
      connected,
      delivered: Boolean(body.delivered),
      note: connected === 0
        ? '3D 앱이 열려 있지 않아 화면에 표시되지 않았습니다 — 크롬에서 http://localhost:5173 을 열면 마지막 하이라이트가 자동 표시됩니다'
        : null,
    };
  } catch {
    return { hubUp: false, connected: 0, delivered: false, note: '시각화 서버가 꺼져 있습니다. npm run dev:all 실행 후 크롬에서 http://localhost:5173 을 여세요. (검색·답변은 정상 동작)' };
  } finally {
    clearTimeout(timer);
  }
}
