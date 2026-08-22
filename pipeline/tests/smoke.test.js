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

  // 2026-08-22: generateKg는 슬라이스 5-A에서 구현돼 더 이상 "미구현"을 던지지 않는다.
  // 아직 스텁으로 남아 있는 rebuildGraph(슬라이스 7)로 대상을 옮긴다 — 이 시험의 목적은
  // "미구현 스텁이 조용히 성공하지 않고 안내와 함께 거부되는가"이지 특정 함수가 아니다.
  it('아직 미구현인 스텁은 슬라이스 안내와 함께 거부된다', async () => {
    await expect(rebuildGraph({})).rejects.toThrow(/미구현/);
  });
});
