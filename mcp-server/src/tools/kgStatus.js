// kg_status — 파이프라인·DB·연결 상태 한눈 조회 (TECH-SPEC §4.3-15).
// 스캐폴딩 스텁: 도구 표면(이름·설명·어노테이션·요약 형식)만 정본대로 갖추고,
// 실제 상태 수집은 슬라이스 0.5 이후 구현한다.

/**
 * §4.1 공통 요약 형식 빌더 — 도구가 늘어나면 tools/_summary.js로 승격한다.
 * @param {{ tool: string, status: '성공'|'부분 성공'|'실패', lines?: string[], next?: string }} p
 * @returns {string}
 */
export function buildSummary({ tool, status, lines = [], next }) {
  return [
    `[bibliomind] ${tool} 결과 — 상태: ${status}`,
    ...lines,
    next ? `다음 행동: ${next}` : null,
    '위 요약을 사용자에게 그대로 전달하세요.',
  ].filter(Boolean).join('\n');
}

/**
 * @param {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer} server
 */
export function registerKgStatus(server) {
  server.registerTool(
    'kg_status',
    {
      title: '비블리오마인드 상태 조회',
      description:
        '비블리오마인드 파이프라인(Input/Generated 대기/Reviewed/Rejected/보류)·Neo4j·3D 뷰어 연결 상태를 한눈에 조회한다. ' +
        '인자 없음, 읽기 전용. 문제가 있으면 "다음 행동"에 복구 명령을 안내한다.',
      // 인자 없는 도구 → inputSchema 생략. 인자 있는 도구는 zod raw shape로 전달한다.
      // outputSchema는 스텁 단계에서 선언하지 않는다(선언 시 structuredContent 반환이 강제됨).
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      const data = { scaffold: true, pipeline: null, db: null, schema: null, connections: null };
      const summary = buildSummary({
        tool: 'kg_status',
        status: '성공',
        lines: ['스캐폴딩 스텁 응답 — 실제 상태 수집은 로드맵 슬라이스에서 구현됩니다.'],
        next: 'ROADMAP의 다음 슬라이스(0.5 스파이크 준비) 진행',
      });
      return {
        content: [
          { type: 'text', text: summary },
          { type: 'text', text: '```json\n' + JSON.stringify(data, null, 2) + '\n```' },
        ],
      };
    },
  );
}
