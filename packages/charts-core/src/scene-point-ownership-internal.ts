import type { ChartPoint, SceneNode } from './types'

export interface ScenePointLookup {
  points: readonly ChartPoint[]
  keys: ReadonlyMap<string, readonly ChartPoint[]>
  marks: ReadonlyMap<string, readonly ChartPoint[]>
}

/** Indexes structural point identity without treating opaque keys as prefixes. */
export function createScenePointLookup(
  points: readonly ChartPoint[],
): ScenePointLookup {
  const keys = new Map<string, ChartPoint[]>()
  const marks = new Map<string, ChartPoint[]>()
  const append = (
    map: Map<string, ChartPoint[]>,
    key: string,
    point: ChartPoint,
  ) => {
    const related = map.get(key)
    if (related) related.push(point)
    else map.set(key, [point])
  }

  for (const point of points) {
    append(marks, point.markId, point)
    let end = point.key.length
    while (end > 0) {
      append(keys, point.key.slice(0, end), point)
      end = point.key.lastIndexOf(':', end - 1)
    }
  }

  return { points, keys, marks }
}

/** Returns the semantic points explicitly or structurally owned by one node. */
export function sceneNodeOwnedPoints(
  node: SceneNode,
  scope: readonly ChartPoint[],
  lookup: ScenePointLookup,
  fallback: readonly ChartPoint[] = scope,
): readonly ChartPoint[] {
  if (node.kind === 'group') {
    const index = node.focusCandidateIndex
    if (index !== undefined && Number.isInteger(index) && index >= 0) {
      const point = scope[index]
      if (point) return [point]
    }
  }

  const owned = (point: ChartPoint) => pointCandidates(point, scope, lookup)
  if (node.pointOwner) {
    const matches = owned(node.pointOwner)
    if (matches.length) return matches
  }
  if (node.pointOwners) return node.pointOwners.flatMap(owned)

  if ('interaction' in node && node.interaction) {
    const { point, points } = node.interaction
    const matches = point ? owned(point) : points.flatMap(owned)
    if (matches.length) return matches
  }

  const withinScope = (candidates: readonly ChartPoint[] | undefined) => {
    if (!candidates) return []
    // Buckets contain each matching entry once, in scene order. Reuse the
    // full scope so children can skip membership scans.
    if (scope === lookup.points)
      return candidates.length === scope.length ? scope : candidates
    return candidates.filter((point) => scope.includes(point))
  }

  const related = withinScope(lookup.keys.get(node.key))
  // Geometry can suffix a point key. Try exact owners longest-first.
  let candidate = node.key
  let points = related
  while (true) {
    const exact = points.filter((point) => point.key === candidate)
    if (exact.length) return exact
    const separator = candidate.lastIndexOf(':')
    if (separator < 0) break
    candidate = candidate.slice(0, separator)
    points = withinScope(lookup.keys.get(candidate))
  }

  if (related.length) return related
  const mark = withinScope(lookup.marks.get(node.key))
  return mark.length ? mark : fallback
}

function pointCandidates(
  owner: ChartPoint,
  scope: readonly ChartPoint[],
  lookup: ScenePointLookup,
): readonly ChartPoint[] {
  const candidates = (lookup.keys.get(owner.key) ?? []).filter(
    (point) =>
      point.key === owner.key &&
      (scope === lookup.points || scope.includes(point)),
  )
  if (candidates.length) {
    const identical = candidates.filter((point) => point === owner)
    return identical.length ? identical : candidates
  }
  const semantic = scope.filter(
    (point) =>
      Object.is(point.datum, owner.datum) &&
      (isReference(owner.datum) || point.datumIndex === owner.datumIndex),
  )
  return semantic.length === 1 ? semantic : []
}

function isReference(value: unknown) {
  return (
    (typeof value === 'object' && value !== null) || typeof value === 'function'
  )
}
