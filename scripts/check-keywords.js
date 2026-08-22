// check-keywords — 챗 LLM이 생성한 한글 키워드의 손상 계측기 (유지보수 M1).
//
// TECH-SPEC §1.14 가정 7 반증분의 상시 계측 수단. 챗 모델이 질문에 등장한 이름을
// 자모 수준에서 손상시켜 도구에 넘기면 "그래프에 있는데 없다"는 거짓 부재가 생긴다.
// 이 도구는 (question, keywords) 쌍을 자모 편집거리로 대조해 그 손상을 사후 검출한다.
//
// 런타임 복원(§6.2.3 pickAnchorCandidate)과 같은 판정 함수를 쓴다 — 구현이 갈리면
// "계측기는 잡았는데 런타임은 못 고친다"(또는 그 반대)가 되므로 단일 구현을 공유한다.
//
// 입력: mcp-server/fixtures/keyword-probes.json (판정 시점 기록의 고정본, DB·네트워크 불요)
// 사용법: node scripts/check-keywords.js [--json]
// 종료 코드: 0 = known-answer 통과 / 1 = 통과 실패(회귀)

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pickAnchorCandidate, ANCHOR_MIN_KEYWORD_CHARS } from '../mcp-server/src/lib/searchEngine.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, '..', 'mcp-server', 'fixtures', 'keyword-probes.json');

const asJson = process.argv.includes('--json');

/**
 * 프로브 1건의 키워드를 전부 검사한다.
 * @param {{ question: string | null, keywords: string[], ts: string | null }} probe
 * @returns {Array<{ keyword: string, question: string | null, suspected: string | null, reason: string }>}
 */
function inspectProbe(probe) {
  return probe.keywords.map((keyword) => {
    const suspected = pickAnchorCandidate(keyword, probe.question);
    let reason = '무경보';
    if (suspected !== null) reason = '손상 의심 — 질문에 자모 1자 차이 표기가 있음';
    else if ([...String(keyword)].length < ANCHOR_MIN_KEYWORD_CHARS) reason = `무경보(${ANCHOR_MIN_KEYWORD_CHARS}글자 미만은 검사 대상 아님)`;
    return { keyword, question: probe.question, suspected, reason };
  });
}

function main() {
  const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
  const rows = fixture.probes.flatMap(inspectProbe);
  const flagged = rows.filter((r) => r.suspected !== null);

  // ── known-answer 판정 ──
  const expected = fixture.expectedDamaged || [];
  const mustDetect = expected.filter((e) => e.detectable);
  const cannotDetect = expected.filter((e) => !e.detectable);

  const missed = mustDetect.filter(
    (e) => !flagged.some((f) => f.keyword === e.keyword && f.suspected === e.correct),
  );
  const falseAlarms = flagged.filter((f) => !expected.some((e) => e.keyword === f.keyword));

  const verdict = {
    probes: fixture.probes.length,
    tokens: rows.length,
    flagged: flagged.length,
    mustDetect: mustDetect.length,
    missed: missed.length,
    falseAlarms: falseAlarms.length,
    undetectable: cannotDetect.length,
    pass: missed.length === 0 && falseAlarms.length === 0,
  };

  if (asJson) {
    console.log(JSON.stringify({ verdict, flagged, missed, falseAlarms }, null, 2));
  } else {
    console.log(`[check-keywords] 프로브 ${verdict.probes}건 · 키워드 토큰 ${verdict.tokens}개 (픽스처 ${fixture.capturedStamp})`);
    console.log('');
    if (flagged.length === 0) {
      console.log('  손상 의심: 없음');
    } else {
      console.log('  손상 의심:');
      for (const f of flagged) {
        console.log(`    "${f.keyword}" → "${f.suspected}"   질문: ${JSON.stringify(f.question)}`);
      }
    }
    console.log('');
    console.log(`  정상 토큰 ${verdict.tokens - verdict.flagged}개 무경보 · 오경보 ${verdict.falseAlarms}건`);
    if (cannotDetect.length > 0) {
      console.log('');
      console.log('  검출 불가로 확정된 기존 사례(계측 한계 — 이 도구의 결함이 아님):');
      for (const e of cannotDetect) {
        console.log(`    "${e.keyword}" (정상 표기 "${e.correct}") — ${e.judgment}`);
      }
    }
    console.log('');
    console.log(verdict.pass
      ? `  ✓ known-answer 통과 — 검출해야 할 ${verdict.mustDetect}건 전건 검출, 오경보 0`
      : `  ✗ known-answer 실패 — 미검출 ${verdict.missed}건 / 오경보 ${verdict.falseAlarms}건`);
    for (const m of missed) console.log(`      미검출: "${m.keyword}" (기대 복원 "${m.correct}")`);
    for (const f of falseAlarms) console.log(`      오경보: "${f.keyword}" → "${f.suspected}"`);
  }

  process.exitCode = verdict.pass ? 0 : 1;
}

main();
