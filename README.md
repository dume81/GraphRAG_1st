> **⚠ 이 저장소는 보관소(archived)입니다 — 2026-08-28 [dume81/BiblioMind](https://github.com/dume81/BiblioMind)로 통합 이전됐습니다.**
> 최신 코드·문서·셋업 가이드는 BiblioMind에서 받으세요. 이 저장소는 통합 이전의 코드 세부 이력(42커밋) 보관용으로 남습니다.

# GraphRAG_1st — 지식 그래프 3D 시각화

지식 그래프(JSON / Neo4j)를 브라우저에서 **3D로 탐색·시각화**하는 웹 앱입니다. `react-force-graph-3d` 기반으로 18종의 시각화 스타일(DAG 트리 배치, 블룸, 자동 궤도 회전, 탐색 확장/접기 등), 유형·속성 하이라이트, 관계 필터, 전체 화면을 제공합니다.

## 빠른 시작

요구 사항: [Node.js](https://nodejs.org) 20.19+ (LTS 권장)

```bash
git clone https://github.com/dume81/GraphRAG_1st.git
cd GraphRAG_1st
npm install
npm run dev:all
```

브라우저에서 `http://localhost:5173` 접속 → **JSON 파일** 탭에 샘플 데이터 `examples/KG_Demon Slayer_Draft_01.json`을 드래그 앤드 드롭하면 바로 3D 그래프가 나타납니다.

## 데이터 넣는 3가지 방법

1. **JSON 붙여넣기** — `{ "nodes": [...], "relationships": [...] }` 형식 텍스트
2. **JSON 파일** — 파일 선택 또는 드래그 앤드 드롭 (샘플: `examples/KG_Demon Slayer_Draft_01.json`)
3. **Neo4j** — 선택 사항. 서버 전용 환경 변수 설정 필요 ([visualization-3d/README.md](visualization-3d/README.md)의 "Neo4j 설정" 참고 — Neo4j AuraDB 클라우드 URI 지원)

## 저장소 구성

```
visualization-3d/              앱 본체 (Vite + React + react-force-graph-3d)
shared/ pipeline/ mcp-server/  비블리오마인드(BiblioMind) 파이프라인 패키지 — 개발 중
examples/KG_Demon Slayer_Draft_01.json  샘플 지식 그래프 데이터 (귀멸의 칼날)
```

앱의 상세 문서 — 데이터 스키마, 시각화 스타일 18종, Neo4j 보안 경계, Vercel 배포 방법 — 는 [visualization-3d/README.md](visualization-3d/README.md)에 있습니다.

## 검증

```bash
npm test       # 전 워크스페이스 Vitest 단위 테스트 (저장소 루트에서)
npm run lint
```
