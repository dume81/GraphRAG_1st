#!/usr/bin/env node
// 수동 실행·디버그용 CLI — MCP 우회 수단 (TECH-SPEC §1.8).
//
// 사용: node pipeline/bin/collect.js <url> [--max-pages 10] [--force] [--json]
// 종료 코드: 0 = 실행 완료(실패 페이지가 있어도 0 — 재시도는 다음 실행의 몫) / 2 = 인자·전제 오류

import { collectWeb, formatSummary, MAX_PAGES_DEFAULT } from '../src/crawl/index.js';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const value = (name, fallback) => {
  const i = argv.indexOf(name);
  return i > -1 && argv[i + 1] ? argv[i + 1] : fallback;
};

const url = argv.find((a) => !a.startsWith('--') && !/^\d+$/.test(a));
if (!url) {
  console.error('사용: node pipeline/bin/collect.js <url> [--max-pages 10] [--force] [--json]');
  console.error('  예: node pipeline/bin/collect.js https://example.com/ --max-pages 5');
  process.exit(2);
}

const maxPages = Number(value('--max-pages', MAX_PAGES_DEFAULT));
if (!Number.isInteger(maxPages) || maxPages < 1) {
  console.error(`✗ --max-pages는 1 이상의 정수여야 합니다: ${value('--max-pages', '')}`);
  process.exit(2);
}

try {
  const summary = await collectWeb({ url, maxPages, force: flag('--force') });
  if (flag('--json')) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(formatSummary(summary));
    console.log('');
    for (const p of summary.pages) {
      const tail = p.file ? `  → ${p.file}` : p.reason ? `  — ${p.reason}` : p.sameAs ? `  = ${p.sameAs}` : '';
      console.log(`  [${p.result}] ${p.url}${tail}`);
    }
  }
} catch (err) {
  console.error(`✗ 수집 실패: ${err.message}`);
  process.exit(2);
}
