import { mappedFocusCoordinate } from './focus-coordinate-internal'
import type {
  ChartFocusGroupContext,
  ChartFocusResolveContext,
  ChartPoint,
  ChartValue,
} from './types'

export const focusGroupX = axisFocus('x', true)
export const focusGroupY = axisFocus('y', true)
export const focusNearestX = axisFocus('x', false)
export const focusNearestY = axisFocus('y', false)

function axisFocus(axis: 'x' | 'y', grouped: boolean) {
  const coordinate = (point: ChartPoint) => mappedFocusCoordinate(point, axis)
  const secondary = (point: ChartPoint) => (axis === 'x' ? point.y : point.x)

  return {
    resolve<TDatum, TXValue extends ChartValue, TYValue extends ChartValue>(
      points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
      context: ChartFocusResolveContext,
    ) {
      const { x, y, maxDistance } = context
      const target = axis === 'x' ? x : y
      let nearest: (typeof points)[number] | undefined
      let distance = maxDistance
      for (const point of points) {
        const nextDistance = Math.abs(coordinate(point) - target)
        if (nextDistance >= distance) continue
        nearest = point
        distance = nextDistance
      }
      if (!nearest) return []
      const candidates = groupPoints(points, nearest, coordinate)
      const secondaryTarget = axis === 'x' ? y : x
      let primary = nearest
      let closest = Math.abs(secondary(primary) - secondaryTarget)
      for (const point of candidates) {
        const delta = Math.abs(secondary(point) - secondaryTarget)
        if (delta < closest) {
          closest = delta
          primary = point
        }
      }
      return grouped
        ? [primary, ...candidates.filter((point) => point !== primary)]
        : [primary]
    },
    group<TDatum, TXValue extends ChartValue, TYValue extends ChartValue>(
      points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
      context: ChartFocusGroupContext<TDatum, TXValue, TYValue>,
    ) {
      const { point } = context
      return grouped ? groupPoints(points, point, coordinate) : [point]
    },
    navigation<TDatum, TXValue extends ChartValue, TYValue extends ChartValue>(
      points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
    ) {
      const sorted = [...points].sort(
        grouped && axis === 'y'
          ? (left, right) => left.y - right.y || left.x - right.x
          : (left, right) => left.x - right.x || left.y - right.y,
      )
      if (!grouped) return sorted
      const seen = new Set<number>()
      return sorted.filter((point) => {
        const key = coordinate(point)
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    },
  } satisfies UniversalChartFocusStrategy
}

interface UniversalChartFocusStrategy {
  resolve: <TDatum, TXValue extends ChartValue, TYValue extends ChartValue>(
    points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
    context: ChartFocusResolveContext,
  ) => readonly ChartPoint<TDatum, TXValue, TYValue>[]
  group: <TDatum, TXValue extends ChartValue, TYValue extends ChartValue>(
    points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
    context: ChartFocusGroupContext<TDatum, TXValue, TYValue>,
  ) => readonly ChartPoint<TDatum, TXValue, TYValue>[]
  navigation: <TDatum, TXValue extends ChartValue, TYValue extends ChartValue>(
    points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
  ) => readonly ChartPoint<TDatum, TXValue, TYValue>[]
}

function groupPoints<
  TDatum,
  TXValue extends ChartValue,
  TYValue extends ChartValue,
>(
  points: readonly ChartPoint<TDatum, TXValue, TYValue>[],
  point: ChartPoint<TDatum, TXValue, TYValue>,
  coordinate: (point: ChartPoint<TDatum, TXValue, TYValue>) => number,
) {
  const key = coordinate(point)
  const unique = new Map<ChartPoint['group'], (typeof points)[number]>()
  unique.set(point.group, point)
  for (const candidate of points) {
    const position = coordinate(candidate)
    if (position !== key && !Object.is(position, key)) continue
    if (!unique.has(candidate.group)) unique.set(candidate.group, candidate)
  }
  const [, ...others] = unique.values()
  return [point, ...others.sort((left, right) => left.y - right.y)]
}
