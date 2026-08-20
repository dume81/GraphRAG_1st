import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGraphLoader } from './hooks/useGraphLoader.js';
import { buildRenderData } from './lib/renderData.js';
import { DataSourceCard } from './components/DataSourceCard.jsx';
import { GraphCard } from './components/GraphCard.jsx';
import { HighlightPanel } from './components/HighlightPanel.jsx';
import { PropertyFilters } from './components/PropertyFilters.jsx';

function KnowledgeGraph() {
  const loader = useGraphLoader();
  const canonical = loader.current?.graph || null;

  // 새 그래프가 원자적으로 교체될 때만 증가 — Graph3D는 이 키가 바뀔 때만
  // simulation 재안정화 + zoomToFit 1회를 수행한다.
  const [graphKey, setGraphKey] = useState(0);

  // 필터 결과는 어느 canonical에서 계산됐는지(source)와 함께 저장한다 —
  // 데이터 교체 직후 이전 그래프의 필터 결과가 한 프레임이라도 새 그래프에 적용되는 것을 막는다.
  const [filteredEntry, setFilteredEntry] = useState(null);
  const [selectedNodeType, setSelectedNodeType] = useState(null);
  const [propertyHighlight, setPropertyHighlight] = useState(null);
  const [selection, setSelection] = useState(null);

  // 새 데이터가 성공적으로 로드되면 뷰 상태를 완전 초기화한다 (이슈 3 사양):
  // 필터(PropertyFilters 내부에서 초기화)·선택·유형/속성 하이라이트를 모두 리셋하고
  // 카메라 맞춤 1회(graphKey 증가로 트리거). 시각화 스타일 선택은 뷰 설정이므로 유지된다.
  useEffect(() => {
    setGraphKey((k) => k + 1);
    setSelection(null);
    setSelectedNodeType(null);
    setPropertyHighlight(null);
  }, [canonical]);

  // 필터 변경은 유형·속성 하이라이트를 함께 해제한다 — 하이라이트 대상이 필터로
  // 전부 사라져 그래프 전체가 흐려진 채 남는 상황을 막는다.
  const handleFilteredDataChange = useCallback((data) => {
    setFilteredEntry({ source: canonical, data });
    setSelectedNodeType(null);
    setPropertyHighlight(null);
  }, [canonical]);

  const handleFilterReset = useCallback(() => {
    if (canonical) {
      setFilteredEntry({ source: canonical, data: canonical });
      setSelectedNodeType(null);
      setPropertyHighlight(null);
    }
  }, [canonical]);

  // 하이라이트 카드 초기화: 유형·속성 하이라이트 모두 해제.
  const handleHighlightReset = useCallback(() => {
    setSelectedNodeType(null);
    setPropertyHighlight(null);
  }, []);

  const handleHighlightNodeType = useCallback((nodeType) => {
    setSelectedNodeType(nodeType);
  }, []);

  // 렌더 데이터는 Canonical Graph의 복제본 — react-force-graph-3d가 좌표를 주입해도
  // Canonical Graph는 변하지 않는다. 필터는 같은 렌더 객체를 재사용해 좌표를 보존한다.
  const fullRender = useMemo(() => (canonical ? buildRenderData(canonical) : null), [canonical]);

  const renderData = useMemo(() => {
    if (!fullRender) return null;
    // 현재 canonical에서 계산된 필터 결과만 적용한다 (이전 그래프의 결과는 무시).
    const filteredData = filteredEntry && filteredEntry.source === canonical ? filteredEntry.data : null;
    if (!filteredData || filteredData === canonical) return fullRender;
    const nodeIds = new Set(filteredData.nodes.map((n) => n.id));
    const relIds = new Set(filteredData.relationships.map((r) => r.id));
    return {
      nodes: fullRender.nodes.filter((n) => nodeIds.has(n.id)),
      links: fullRender.links.filter((l) => relIds.has(l.id)),
    };
  }, [fullRender, filteredEntry, canonical]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      <div className="container mx-auto py-8 space-y-8 px-4">
        <div className="text-center">
          <h1 className="text-4xl font-bold tracking-tight bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
            지식 그래프 시각화
          </h1>
          <p className="text-slate-300 mt-3 text-lg">
            JSON 기반 지식 그래프를 로드하고 탐색하세요
          </p>
        </div>

        <DataSourceCard loader={loader} />

        {renderData && (
          <div className="flex flex-col lg:flex-row lg:gap-8 h-[750px]">
            <div className="w-full lg:w-[75%] order-2 lg:order-1">
              <GraphCard
                renderData={renderData}
                canonical={canonical}
                graphKey={graphKey}
                selectedNodeType={selectedNodeType}
                propertyHighlight={propertyHighlight}
                selection={selection}
                onSelectionChange={setSelection}
                isLoading={loader.loadingSource !== null}
              />
            </div>
            {/* 우측 패널: 하나의 스크롤 컬럼 — 카드가 자연 높이로 쌓여 겹침이 구조적으로 불가능하다 (이슈 2). */}
            <div className="w-full lg:w-[25%] order-1 lg:order-2 mb-4 lg:mb-0 lg:h-full lg:overflow-y-auto flex flex-col gap-4 lg:pr-1">
              <div className="shrink-0">
                <HighlightPanel
                  renderNodes={renderData.nodes}
                  canonicalNodes={canonical ? canonical.nodes : []}
                  activeNodeType={selectedNodeType}
                  onHighlightNodeType={handleHighlightNodeType}
                  propertyHighlight={propertyHighlight}
                  onPropertyHighlightChange={setPropertyHighlight}
                  onReset={handleHighlightReset}
                />
              </div>
              <div className="shrink-0">
                {canonical && (
                  <PropertyFilters
                    originalData={canonical}
                    onFilteredDataChange={handleFilteredDataChange}
                    onReset={handleFilterReset}
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return <KnowledgeGraph />;
}
