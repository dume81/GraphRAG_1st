// 슬라이스 0.5 단위 테스트 — 순수 로직(검증·조립·별칭·요약 선정)과 파일 롤링·무-throw 계약.
// 네트워크(Neo4j·허브)를 실제로 때리는 테스트는 만들지 않는다(§1.12 — 실연동은 수동 스모크).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifyCitations } from '../src/tools/kgCite.js';
import { assembleLayer1, assignAliases, pickSummary, escapeLucene } from '../src/lib/searchEngine.js';
import { recordSearch, getSearch, latestSearch } from '../src/lib/lastSearches.js';
import { pushToHub } from '../src/vizClient.js';

describe('verifyCitations — 교집합 검증 (§6.5.4)', () => {
  const entry = {
    nodes: { n1: { kgid: 'n_aaa' }, n2: { kgid: 'n_bbb' } },
    rels: { r1: { kgid: 'r_xxx', from: 'n_aaa', to: 'n_bbb' } },
  };

  it('통과 관계의 양 끝 노드가 2층에 자동 포함된다', () => {
    const v = verifyCitations(entry, [], ['r1']);
    expect(v.status).toBe('verified');
    expect(v.layer2.relIds).toEqual(['r_xxx']);
    expect(new Set(v.layer2.nodeIds)).toEqual(new Set(['n_aaa', 'n_bbb']));
  });

  it('없는 별칭은 해당 항목만 탈락(partial)', () => {
    const v = verifyCitations(entry, ['n1', 'n9'], ['r1']);
    expect(v.status).toBe('partial');
    expect(v.accepted).toBe(2);
    expect(v.dropped).toEqual([{ a: 'n9', reason: '검색 결과에 없는 별칭' }]);
  });

  it('빈 인용·전건 탈락은 none', () => {
    expect(verifyCitations(entry, [], []).status).toBe('none');
    expect(verifyCitations(entry, ['n9'], []).status).toBe('none');
  });
});

describe('assembleLayer1 — 상한·우선순위·dangling (§6.3 단계 4)', () => {
  it('kgid 중복 제거 + 우선순위 낮은(시드) 것이 살아남는다', () => {
    const out = assembleLayer1({
      nodes: [
        { kgid: 'a', priority: 2, score: 0 },
        { kgid: 'a', priority: 0, score: 1 },
        { kgid: 'b', priority: 1, score: 0 },
      ],
      rels: [],
      limitNodes: 80,
    });
    expect(out.nodes.map((n) => n.kgid)).toEqual(['a', 'b']);
    expect(out.nodes[0].priority).toBe(0);
    expect(out.truncated).toBe(false);
  });

  it('노드 상한 절단 시 truncated + 잔존 노드 사이 관계만 유지(dangling 제거)', () => {
    const nodes = Array.from({ length: 5 }, (_, i) => ({ kgid: `k${i}`, priority: i, score: 0 }));
    const rels = [
      { kgid: 'r1', from: 'k0', to: 'k1' },
      { kgid: 'r2', from: 'k0', to: 'k4' }, // k4는 절단됨
    ];
    const out = assembleLayer1({ nodes, rels, limitNodes: 3 });
    expect(out.nodes.length).toBe(3);
    expect(out.truncated).toBe(true);
    expect(out.rels.map((r) => r.kgid)).toEqual(['r1']);
  });
});

describe('assignAliases — n1…/r1… (§6.3 단계 4)', () => {
  it('순서대로 별칭을 부여하고 kgid→별칭 맵을 만든다', () => {
    const { nodes, rels, nodeAlias } = assignAliases({
      nodes: [{ kgid: 'x' }, { kgid: 'y' }],
      rels: [{ kgid: 'z', from: 'x', to: 'y' }],
    });
    expect(nodes.map((n) => n.a)).toEqual(['n1', 'n2']);
    expect(rels[0].a).toBe('r1');
    expect(nodeAlias.get('y')).toBe('n2');
  });
});

describe('pickSummary — 대표 텍스트 선정 규칙(총감사 확정)', () => {
  it('시스템 속성 제외, 문자열 중 최장값, 160자 절단', () => {
    expect(pickSummary({ name: '탄지로', role: '주인공', description: '누이를 인간으로 되돌리려는 검사' }))
      .toBe('누이를 인간으로 되돌리려는 검사');
    expect(pickSummary({ name: '탄지로', kgid: 'x'.repeat(500), count: 3 })).toBeNull();
    expect(pickSummary({ long: 'a'.repeat(500) })).toHaveLength(160);
  });
});

describe('escapeLucene — 순수 텀 강제 (§6.2.3)', () => {
  it('연산자 문자를 이스케이프한다', () => {
    expect(escapeLucene('a+b')).toBe('a\\+b');
    expect(escapeLucene('탄지로')).toBe('탄지로');
  });
});

describe('lastSearches — 롤링 5건·원자적 쓰기 (§6.3 단계 4)', () => {
  it('5건 초과 시 오래된 것이 밀려나고, 최신/ID 조회가 동작한다', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-ls-'));
    const env = { ...process.env, KG_DATA_DIR: tmp };
    for (let i = 1; i <= 6; i += 1) {
      recordSearch({ searchId: `s-${i}`, nodes: {}, rels: {} }, env);
    }
    const file = JSON.parse(fs.readFileSync(path.join(tmp, 'runtime', 'last-searches.json'), 'utf8'));
    expect(file.searches.map((s) => s.searchId)).toEqual(['s-2', 's-3', 's-4', 's-5', 's-6']);
    expect(latestSearch(env).searchId).toBe('s-6');
    expect(getSearch('s-3', env).searchId).toBe('s-3');
    expect(getSearch('s-1', env)).toBeNull();
    expect(getSearch(undefined, env).searchId).toBe('s-6');
    fs.rmSync(tmp, { recursive: true, force: true });
  });
});

describe('pushToHub — 무-throw 계약 (§5.5 v2.2)', () => {
  it('연결 거부에도 throw하지 않고 hubUp=false를 반환한다', async () => {
    const original = process.env.VIZ_SERVER_URL;
    process.env.VIZ_SERVER_URL = 'http://127.0.0.1:59999'; // 미사용 포트
    try {
      const out = await pushToHub('/api/highlight', { type: 'highlight.clear', ts: 'x' });
      expect(out.hubUp).toBe(false);
      expect(out.delivered).toBe(false);
      expect(out.note).toContain('dev:all');
    } finally {
      if (original === undefined) delete process.env.VIZ_SERVER_URL;
      else process.env.VIZ_SERVER_URL = original;
    }
  }, 15000);
});
