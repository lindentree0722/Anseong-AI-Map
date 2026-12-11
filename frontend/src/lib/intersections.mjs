import sampleTraffic from '../../../backend/data/traffic-sample.json' with { type: 'json' }

// Only the named sample locations share this namespace. Provider and route IDs are independent.
const sampleIntersections = new Map(sampleTraffic.intersections.filter(item => item.id.startsWith('ANS-'))
  .map(({id, name, area, position}) => [id, {id, name, area, position}]))

export function sampleIntersection(id) {
  return sampleIntersections.get(id)
}
