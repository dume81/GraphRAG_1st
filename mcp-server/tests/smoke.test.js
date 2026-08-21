// 스캐폴딩 스모크 — kg_status 도구 표면이 §4.1 규약(이름·어노테이션·요약 형식)대로 등록되는지.
// SDK 실서버 없이 가짜 등록 표면으로 검증한다(네트워크·stdio 불요).
import { describe, it, expect } from 'vitest';
import { registerKgStatus, buildSummary } from '../src/tools/kgStatus.js';

function fakeServer() {
  const tools = new Map();
  return {
    tools,
    registerTool(name, definition, handler) {
      tools.set(name, { definition, handler });
    },
  };
}

describe('kg_status 스텁 표면', () => {
  it('이름·읽기 전용 어노테이션·한국어 설명으로 등록된다', () => {
    const server = fakeServer();
    registerKgStatus(server);
    const entry = server.tools.get('kg_status');
    expect(entry).toBeDefined();
    expect(entry.definition.annotations.readOnlyHint).toBe(true);
    expect(entry.definition.annotations.destructiveHint).toBe(false);
    expect(entry.definition.description).toContain('조회');
  });

  it('핸들러가 §4.1 요약 형식을 첫 콘텐츠로 반환한다', async () => {
    const server = fakeServer();
    registerKgStatus(server);
    const result = await server.tools.get('kg_status').handler();
    expect(result.content[0].type).toBe('text');
    expect(result.content[0].text).toMatch(/^\[bibliomind\] kg_status 결과 — 상태: 성공/);
    expect(result.content[0].text).toContain('위 요약을 사용자에게 그대로 전달하세요.');
  });
});

describe('buildSummary', () => {
  it('실패 보고 원칙 형식', () => {
    const text = buildSummary({ tool: 'x', status: '실패', lines: ['이유'], next: '재시도' });
    expect(text.split('\n')).toEqual([
      '[bibliomind] x 결과 — 상태: 실패',
      '이유',
      '다음 행동: 재시도',
      '위 요약을 사용자에게 그대로 전달하세요.',
    ]);
  });
});
