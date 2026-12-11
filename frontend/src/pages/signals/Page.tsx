import { Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import SignalDashboard from '../traffic/Page'
import { DetailView } from './components/DetailView'
import { SignalList } from './components/SignalList'
import { TrafficOptimizer } from './components/TrafficOptimizer'
import { SampleWaitTimes } from './components/SampleWaitTimes'
import type { Signal, SignalHistory, SignalStatus } from './components/signal-utils'
import { api } from './lib/api'
import { getDummySignalDetail, getDummySignalList, getSampleSignalAtIntersection, readJson, validateList, validateDetail } from './lib/responses.mjs'
import { loadApiOrDummy } from '../../lib/api-fallback.mjs'
import './signals.css'
type Filter = 'all' | Exclude<SignalStatus, 'unknown'>
const filters: {value: Filter; label: string}[] = [
  {value:'all',label:'전체'}, {value:'green',label:'초록불'}, {value:'yellow',label:'노란불'}, {value:'red',label:'빨간불'}
]
const pageSize = 20
const dataProxyUrl = import.meta.env.VITE_SIGNAL_DATA_PROXY_URL?.trim()
const views = [
  { value: 'dashboard', label: '대시보드', heading: '안성시 신호 진단' },
  { value: 'signals', label: '신호 현황', heading: '안성시 교차로의 방향별 신호를 확인하세요.' },
  { value: 'optimizer', label: '교통량 분석', heading: '교통량을 살펴보고 신호 개선안을 확인하세요.' },
  { value: 'waits', label: '가상 대기시간', heading: '가상 신호 대기시간을 확인하세요.' },
] as const

export default function SignalsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedView = searchParams.get('view')
  const { value: view, heading } = views.find(item => item.value === requestedView) ?? views[0]

  const intersectionId = searchParams.get('intersectionId')
  const linkedDetail = view === 'signals' && searchParams.get('detail') === 'intersection'
  const linkedSignal = linkedDetail && searchParams.get('trafficSource') === 'sample'
    ? getSampleSignalAtIntersection(intersectionId) : null

  function closeLinkedDetail() {
    const params = new URLSearchParams(searchParams)
    params.delete('detail')
    setSearchParams(params)
  }

  function selectView(value: (typeof views)[number]['value']) {
    if (value === view) return
    const params = new URLSearchParams(searchParams)
    params.delete('detail')
    if (value === 'dashboard') params.delete('view')
    else params.set('view', value)
    setSearchParams(params)
  }
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [items, setItems] = useState<Signal[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [syncNote, setSyncNote] = useState('저장한 관측 정보 또는 서버 샘플을 표시합니다.')
  const [selected, setSelected] = useState<Signal | null>(null)
  const [history, setHistory] = useState<SignalHistory[]>([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [detailRefresh, setDetailRefresh] = useState(0)
  const selectedId = selected?.id
  const selectedIsDummy = selected?.source === 'dummy'

  useEffect(() => {
    if (view !== 'signals' || linkedDetail) return
    const controller = new AbortController()
    setLoading(true); setError('')
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({q:query.trim(),status:filter,limit:String(pageSize),offset:String(offset)})
        const result = await loadApiOrDummy(
          async () => validateList(await readJson(await api(`traffic-signals?${params}`, {signal:controller.signal}))),
          () => {
            const data = getDummySignalList(query, filter)
            return { ...data, items: data.items.slice(offset, offset + pageSize) }
          },
        )
        if (!controller.signal.aborted) {
          if (offset > 0 && offset >= result.data.total) {
            setOffset(Math.max(0, Math.floor((result.data.total - 1) / pageSize) * pageSize))
            return
          }
          setItems(result.data.items); setTotal(result.data.total)
          setSyncNote(result.usedDummy
            ? '연결된 신호 API가 없어 더미 데이터를 표시합니다.'
            : result.data.source === 'mock'
              ? `안성시 샘플 신호입니다.${result.data.observation?.message ? ' ' + result.data.observation.message : ''}`
              : result.data.observation?.state === 'stale'
                ? `이전 관측이 포함되어 있습니다.${result.data.observation.message ? ' ' + result.data.observation.message : ''}`
                : '안성시 신호 수집 시각을 함께 표시합니다.')
        }
      } catch (err) {
        if (!controller.signal.aborted) { setItems([]); setTotal(0); setError(err instanceof Error ? err.message : '신호 API에 연결할 수 없습니다.') }
      } finally { if (!controller.signal.aborted) setLoading(false) }
    }, 160)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [view, linkedDetail, query, filter, refresh, offset])

  useEffect(() => {
    if (!dataProxyUrl) return
    const controller = new AbortController()
    let timer: number | undefined
    async function sync() {
      try {
        const payload = await readJson(await fetch(dataProxyUrl!, {signal:controller.signal}))
        if (!Array.isArray(payload.rows) || !payload.rows.length) throw new Error('외부 동기화 데이터가 없습니다.')
        await readJson(await api('traffic-signals/sync', {method:'POST', signal:controller.signal, headers:{'Content-Type':'application/json'}, body:JSON.stringify({rows:payload.rows,total:payload.total ?? payload.rows.length})}))
        if (!controller.signal.aborted) { setSyncNote(`외부 데이터 ${payload.rows.length}건 동기화 · 수신 시점의 저장 정보입니다.`); setRefresh(v => v + 1) }
      } catch {
        if (!controller.signal.aborted) setSyncNote('외부 동기화에 실패했습니다. 서버에 저장된 정보를 조회합니다.')
      } finally { if (!controller.signal.aborted) timer = window.setTimeout(sync, 60000) }
    }
    void sync()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [])

  useEffect(() => {
    if (view !== 'signals' || linkedDetail || selectedId === undefined) return
    const controller = new AbortController()
    setHistory([]); setDetailError(''); setDetailLoading(true)
    async function load() {
      try {
        const result = selectedIsDummy
          ? getDummySignalDetail(selectedId)
          : validateDetail(await readJson(await api(`traffic-signals/${selectedId}`, {signal:controller.signal})))
        if (!controller.signal.aborted) {
          setSelected(result.signal); setHistory(result.history)
        }
      } catch (err) {
        if (!controller.signal.aborted) setDetailError(err instanceof Error ? err.message : '상세 정보를 불러오지 못했습니다.')
      } finally { if (!controller.signal.aborted) setDetailLoading(false) }
    }
    void load()
    return () => controller.abort()
  }, [view, linkedDetail, selectedId, selectedIsDummy, detailRefresh])

  useEffect(() => {
    if (view !== 'signals' || linkedDetail) return
    const timer = window.setInterval(() => {
      if (selectedId === undefined) setRefresh(value => value + 1)
      else setDetailRefresh(value => value + 1)
    }, 120000)
    return () => window.clearInterval(timer)
  }, [view, linkedDetail, selectedId])
  const openDetail = (item: Signal) => setSelected(item)
  const resultLabel = useMemo(() => query.trim() ? `“${query.trim()}” 검색 결과` : '신호등 현황', [query])
  return <div className="page-signals"><div className="app-shell">
    <header className="hero">
      <div className="container">
        <h1>{heading}</h1>
        {view === 'signals' && !linkedDetail && <>
          <label className="search-box"><Search size={18} aria-hidden="true" /><input value={query} onChange={(event) => { setQuery(event.target.value); setOffset(0) }} placeholder="지역, 교차로 이름 또는 ID 검색" aria-label="지역 검색" autoComplete="off" /><kbd>⌘ K</kbd></label>
          <p className="data-note">{syncNote}</p>
        </>}
        <nav className="app-tabs" aria-label="신호 진단 기능">
          {views.map(item => <button key={item.value} type="button" className={view === item.value ? 'active' : ''} aria-pressed={view === item.value} onClick={() => selectView(item.value)}>{item.label}</button>)}
        </nav>
      </div>
    </header>
    <main className={view === 'dashboard' ? undefined : 'container content'}>
      {view === 'dashboard' ? <SignalDashboard /> : view === 'waits' ? <SampleWaitTimes /> : view === 'optimizer' ? <TrafficOptimizer /> : linkedDetail ? <>
        {linkedSignal ? <DetailView signal={linkedSignal.signal} history={linkedSignal.history} loading={false} error="" onBack={closeLinkedDetail} />
          : <><button type="button" className="back-button" onClick={closeLinkedDetail}>← 목록으로</button><p role="status">이 교차로와 대응하는 신호 자료가 없습니다.</p></>}
      </> : selected ? <><button className="back-button" onClick={() => setDetailRefresh(v => v + 1)} disabled={detailLoading}>상세 다시 조회</button><DetailView signal={selected} history={history} loading={detailLoading} error={detailError} onBack={() => setSelected(null)} /></> : <>
        <section className="results-head"><div><p className="eyebrow">신호등 조회</p><h2>{resultLabel}</h2></div><span className="result-count tabular">{loading ? '조회 중' : `${items.length}곳 / ${total.toLocaleString()}건`}</span></section>
        <nav className="filter-tabs" aria-label="신호 상태 필터">{filters.map((item) => <button type="button" key={item.value} className={filter === item.value ? 'active' : ''} onClick={() => { setFilter(item.value); setOffset(0) }}>{item.label}</button>)}</nav>
        <button className="back-button" onClick={() => setRefresh(v => v + 1)} disabled={loading}>다시 조회</button><SignalList items={items} loading={loading} error={error} hasQuery={Boolean(query.trim())} onSelect={openDetail} />
        {!error && total > pageSize && <nav className="filter-tabs" aria-label="신호 목록 페이지">
          <button type="button" disabled={loading || offset === 0} onClick={() => setOffset(value => value - pageSize)}>이전 페이지</button>
          <button type="button" disabled={loading || offset + pageSize >= total} onClick={() => setOffset(value => value + pageSize)}>다음 페이지</button>
        </nav>}
      </>}
    </main>
  </div></div>
}
