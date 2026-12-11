import assert from 'node:assert/strict'
import test from 'node:test'
import { sampleIntersection } from '../src/lib/intersections.mjs'
import { getSampleSignalAtIntersection } from '../src/pages/signals/lib/responses.mjs'
import { intersectionAccessibility } from '../src/pages/commercial/model.mjs'

test('샘플 신호와 교통 지점은 이름과 좌표를 공유하고 다른 ID 체계는 이어 붙이지 않는다', () => {
  const point = sampleIntersection('ANS-002')
  const {signal} = getSampleSignalAtIntersection(point.id)
  assert.equal(signal.name, point.name)
  assert.deepEqual([signal.latitude, signal.longitude], point.position)
  assert.equal(getSampleSignalAtIntersection('ANS-004'), null)
  assert.equal(getSampleSignalAtIntersection('grid-node-2'), null)
  assert.equal(getSampleSignalAtIntersection('41555'), null)
})

test('자동 접근성은 관측된 지표만 사용하고 실제 0과 누락값을 구분한다', () => {
  assert.equal(intersectionAccessibility({congestion: null, averageWait: null, averageSpeed: null}), null)
  const partial = intersectionAccessibility({congestion: null, averageWait: 0, averageSpeed: 20})
  assert.equal(partial.score, 75)
  assert.deepEqual(partial.components.map(metric => metric.value), [0, 20])
  assert.equal(intersectionAccessibility({congestion: 100, averageWait: 120, averageSpeed: 0}).score, 0)
})
