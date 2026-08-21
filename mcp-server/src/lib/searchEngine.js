// 검색 파이프라인 내부 알고리즘 (TECH-SPEC §6 정본의 구현).
// 3계층 시드 매칭 워터폴(§6.2.3) → k-hop 확장 + 시드 간 최단경로(§6.3 단계 3)
// → 1층 조립·상한·별칭(단계 4). 상한은 전부 코드 상수(§6.4).
import neo4j from 'neo4j-driver';
import { nameKey } from '@bibliomind/shared/normalize';

/** neo4j-driver의 정수 파라미터(LIMIT 등)는 Integer 타입 필요 — 얇은 래퍼로 격리 */
function neo4jInt(value) {
  return neo4j.int(value);
}

// §6.4 상한 표 — 코드 상수
export const KEYWORDS_MAX = 8;
export const SEEDS_PER_KEYWORD = 5;
export const SEEDS_TOTAL = 15;
export const HOPS_DEFAULT = 1;
export const HOPS_MAX = 2;
export const NODE_LIMIT_DEFAULT = 80;
export const NODE_LIMIT_MAX = 150;
export const REL_LIMIT_DEFAULT = 160;
export const REL_LIMIT_MAX = 300;
export const PATH_PAIRS_MAX = 10;
export const REL_SCAN_LIMIT = 2000;
export const SUMMARY_MAX_CHARS = 160;

const SYSTEM_PROPS = new Set(['name', 'name_key', 'kgid', 'reviewed_files', 'input_files']);

/**
 * Lucene 특수문자 이스케이프 — 순수 텀만 전달(쿼리 주입 차단, §6.2.3).
 * @param {string} term
 */
export function escapeLucene(term) {
  return term.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, (m) => '\\' + m);
}

/**
 * 대표 텍스트 요약 선정(총감사 확정 규칙): 시스템 속성 제외 문자열 속성 중 최장값 앞 160자.
 * @param {Record<string, unknown>} props
 * @returns {string | null}
 */
export function pickSummary(props) {
  let best = null;
  for (const [key, value] of Object.entries(props ?? {})) {
    if (SYSTEM_PROPS.has(key)) continue;
    if (typeof value !== 'string') continue;
    if (best === null || value.length > best.length) best = value;
  }
  return best === null ? null : best.slice(0, SUMMARY_MAX_CHARS);
}

/**
 * 1층 조립 — kgid 중복 제거, 상한 절단(우선순위: 시드 → 최단경로 → 1홉 → 2홉),
 * dangling 관계 제거, truncated 판정 (§6.3 단계 4).
 * 순수 함수 — 테스트 대상.
 * @param {{ nodes: Array<{kgid: string, name: string, label: string, props: object, priority: number, score: number}>,
 *           rels: Array<{kgid: string, type: string, from: string, to: string}>,
 *           limitNodes: number }} input
 */
export function assembleLayer1({ nodes, rels, limitNodes }) {
  const nodeMap = new Map();
  for (const node of nodes) {
    const existing = nodeMap.get(node.kgid);
    if (!existing || node.priority < existing.priority) nodeMap.set(node.kgid, node);
  }
  const ordered = [...nodeMap.values()].sort(
    (a, b) => a.priority - b.priority || b.score - a.score,
  );
  const relCap = limitNodes > NODE_LIMIT_DEFAULT ? REL_LIMIT_MAX : REL_LIMIT_DEFAULT;
  let truncated = false;
  let kept = ordered;
  if (ordered.length > limitNodes) {
    kept = ordered.slice(0, limitNodes);
    truncated = true;
  }
  const keptIds = new Set(kept.map((n) => n.kgid));
  const relMap = new Map();
  for (const rel of rels) {
    if (!relMap.has(rel.kgid) && keptIds.has(rel.from) && keptIds.has(rel.to)) {
      relMap.set(rel.kgid, rel);
    }
  }
  let keptRels = [...relMap.values()];
  if (keptRels.length > relCap) {
    keptRels = keptRels.slice(0, relCap);
    truncated = true;
  }
  return { nodes: kept, rels: keptRels, truncated };
}

/**
 * 별칭 부여(n1…/r1…) — §6.3 단계 4. 순수 함수.
 * @param {ReturnType<typeof assembleLayer1>} layer1
 */
export function assignAliases(layer1) {
  const nodeAlias = new Map(); // kgid → alias
  const nodes = layer1.nodes.map((node, index) => {
    const a = `n${index + 1}`;
    nodeAlias.set(node.kgid, a);
    return { a, ...node };
  });
  const rels = layer1.rels.map((rel, index) => ({ a: `r${index + 1}`, ...rel }));
  return { nodes, rels, nodeAlias };
}

const NODE_RETURN = `elementId(n) AS eid, n.kgid AS kgid, n.name AS name,
       [l IN labels(n) WHERE l <> 'RKEntity'][0] AS label, properties(n) AS props`;

let fulltextAvailable = null; // lazy 판정 캐시 (graceful degradation — §6.2.3)

/** 테스트용 캐시 리셋. */
export function resetFulltextCache() {
  fulltextAvailable = null;
}

/** @param {import('neo4j-driver').Session} session */
async function checkFulltext(session) {
  if (fulltextAvailable !== null) return fulltextAvailable;
  try {
    const res = await session.run(
      "SHOW INDEXES YIELD name, state WHERE name = 'kg_fulltext' RETURN state",
    );
    fulltextAvailable = res.records[0]?.get('state') === 'ONLINE';
  } catch {
    fulltextAvailable = false;
  }
  return fulltextAvailable;
}

/** @param {import('neo4j-driver').Record} record */
function recordToNode(record, priority, score) {
  return {
    eid: record.get('eid'),
    kgid: record.get('kgid'),
    name: record.get('name'),
    label: record.get('label') ?? 'Node',
    props: record.get('props'),
    priority,
    score,
  };
}

/**
 * 검색 실행 — 시드 워터폴 + k-hop + 최단경로 + 1층 조립 + 별칭 (§6.3 단계 2~4).
 * @param {import('neo4j-driver').Session} session 읽기 전용 세션
 * @param {{ keywords: string[], hops?: number, limitNodes?: number }} args
 */
export async function runSearch(session, { keywords, hops = HOPS_DEFAULT, limitNodes = NODE_LIMIT_DEFAULT }) {
  const k = Math.min(Math.max(1, hops), HOPS_MAX);
  const limit = Math.min(Math.max(1, limitNodes), NODE_LIMIT_MAX);
  const kws = keywords.slice(0, KEYWORDS_MAX);
  const ftOk = await checkFulltext(session);

  // ── 단계 2: 시드 매칭 (키워드별 워터폴, 상위 계층 매칭 시 하위 생략) ──
  const seedsByKeyword = [];
  const unmatched = [];
  for (const keyword of kws) {
    const kwNorm = nameKey(keyword);
    let tier = null;
    let records = [];
    const t1 = await session.run(
      `MATCH (n:RKEntity) WHERE n.name_key = $kw RETURN ${NODE_RETURN}, 1.0 AS score LIMIT $lim`,
      { kw: kwNorm, lim: neo4jInt(SEEDS_PER_KEYWORD) },
    );
    if (t1.records.length > 0) {
      tier = 'T1';
      records = t1.records;
    } else if (ftOk) {
      try {
        const t2 = await session.run(
          `CALL db.index.fulltext.queryNodes('kg_fulltext', $q) YIELD node, score
           WITH node AS n, score RETURN ${NODE_RETURN}, score LIMIT $lim`,
          { q: escapeLucene(kwNorm), lim: neo4jInt(SEEDS_PER_KEYWORD) },
        );
        if (t2.records.length > 0) {
          tier = 'T2';
          records = t2.records;
        }
      } catch {
        fulltextAvailable = false; // 인덱스 소실 등 — T3 폴백으로 강등
      }
    }
    if (records.length === 0) {
      const t3 = await session.run(
        `MATCH (n:RKEntity)
         WHERE n.name_key CONTAINS $kw OR ($rev AND $kw CONTAINS n.name_key)
         RETURN ${NODE_RETURN}, 0.5 AS score LIMIT $lim`,
        { kw: kwNorm, rev: kwNorm.length >= 4, lim: neo4jInt(SEEDS_PER_KEYWORD) },
      );
      if (t3.records.length > 0) {
        tier = 'T3';
        records = t3.records;
      }
    }
    if (records.length === 0) {
      unmatched.push(keyword);
    } else {
      seedsByKeyword.push({
        keyword,
        tier,
        nodes: records.map((r) => recordToNode(r, 0, Number(r.get('score')))),
      });
    }
  }

  // 전체 시드 상한 15 (점수순 절단 — §6.3 단계 2)
  const allSeeds = seedsByKeyword.flatMap((s) => s.nodes);
  const seedCut = new Set(
    [...allSeeds].sort((a, b) => b.score - a.score).slice(0, SEEDS_TOTAL).map((n) => n.kgid),
  );
  for (const group of seedsByKeyword) {
    group.nodes = group.nodes.filter((n) => seedCut.has(n.kgid));
  }
  const seeds = seedsByKeyword.flatMap((s) => s.nodes);

  const collectedNodes = [...seeds];
  const collectedRels = [];

  // ── 단계 3a: k-hop 확장 (elementId는 내부 커서 전용) ──
  let frontier = seeds.map((s) => s.eid);
  for (let hop = 1; hop <= k && frontier.length > 0; hop += 1) {
    const res = await session.run(
      `MATCH (s:RKEntity)-[r]-(m:RKEntity)
       WHERE elementId(s) IN $frontierIds
       RETURN r.kgid AS relKgid, type(r) AS relType,
              startNode(r).kgid AS fromKgid, endNode(r).kgid AS toKgid,
              elementId(m) AS eid, m.kgid AS kgid, m.name AS name,
              [l IN labels(m) WHERE l <> 'RKEntity'][0] AS label, properties(m) AS props
       LIMIT $relScanLimit`,
      { frontierIds: frontier, relScanLimit: neo4jInt(REL_SCAN_LIMIT) },
    );
    const seen = new Set(collectedNodes.map((n) => n.kgid));
    const nextFrontier = [];
    for (const record of res.records) {
      if (record.get('relKgid')) {
        collectedRels.push({
          kgid: record.get('relKgid'),
          type: record.get('relType'),
          from: record.get('fromKgid'),
          to: record.get('toKgid'),
        });
      }
      const kgid = record.get('kgid');
      if (!seen.has(kgid)) {
        seen.add(kgid);
        collectedNodes.push(recordToNode(record, 1 + hop, 0));
        nextFrontier.push(record.get('eid'));
      }
    }
    frontier = nextFrontier;
  }

  // ── 단계 3b: 시드 간 최단경로 보강 (키워드별 1위 시드 쌍, 최대 10쌍, 길이≤4) ──
  const topSeeds = seedsByKeyword
    .map((s) => s.nodes[0])
    .filter(Boolean)
    .filter((node, index, arr) => arr.findIndex((x) => x.kgid === node.kgid) === index);
  const pairs = [];
  for (let i = 0; i < topSeeds.length && pairs.length < PATH_PAIRS_MAX; i += 1) {
    for (let j = i + 1; j < topSeeds.length && pairs.length < PATH_PAIRS_MAX; j += 1) {
      pairs.push([topSeeds[i], topSeeds[j]]);
    }
  }
  for (const [a, b] of pairs) {
    const res = await session.run(
      `MATCH (a:RKEntity), (b:RKEntity)
       WHERE elementId(a) = $ea AND elementId(b) = $eb
       MATCH p = shortestPath((a)-[*..4]-(b))
       RETURN [n IN nodes(p) | { eid: elementId(n), kgid: n.kgid, name: n.name,
                label: [l IN labels(n) WHERE l <> 'RKEntity'][0], props: properties(n) }] AS pathNodes,
              [r IN relationships(p) | { kgid: r.kgid, type: type(r),
                from: startNode(r).kgid, to: endNode(r).kgid }] AS pathRels`,
      { ea: a.eid, eb: b.eid },
    );
    for (const record of res.records) {
      for (const node of record.get('pathNodes')) {
        collectedNodes.push({ ...node, priority: 1, score: 0 });
      }
      for (const rel of record.get('pathRels')) {
        collectedRels.push(rel);
      }
    }
  }

  // ── 단계 4: 1층 조립 + 별칭 ──
  const layer1 = assembleLayer1({ nodes: collectedNodes, rels: collectedRels, limitNodes: limit });
  const { nodes, rels, nodeAlias } = assignAliases(layer1);
  const seedsReport = seedsByKeyword.map((s) => ({
    keyword: s.keyword,
    tier: s.tier,
    matched: s.nodes.map((n) => nodeAlias.get(n.kgid)).filter(Boolean),
  }));

  return {
    nodes,
    rels,
    truncated: layer1.truncated,
    seeds: seedsReport,
    unmatched,
    ftWarning: ftOk ? null : 'full-text(cjk) 인덱스를 사용할 수 없어 T1+T3만으로 검색했습니다',
  };
}
