// 스캐폴딩 스모크 — 워크스페이스가 테스트 순회에 실제 참여함을 보인다(--if-present 무음 스킵 방지).
import { describe, it, expect } from 'vitest';
import { collectWeb } from '../src/crawl/index.js';
import { collectDocs } from '../src/extract/index.js';
import { generateKg } from '../src/generate/index.js';
import { rebuildGraph } from '../src/inject/index.js';
import { loadLedger } from '../src/ledger.js';

describe('pipeline 스텁 표면', () => {
  it('스텁 5종이 함수로 export된다', () => {
    for (const fn of [collectWeb, collectDocs, generateKg, rebuildGraph, loadLedger]) {
      expect(typeof fn).toBe('function');
    }
  });

  it('스텁 호출은 미구현 슬라이스 안내로 거부된다', async () => {
    await expect(generateKg({})).rejects.toThrow(/미구현/);
  });
});
