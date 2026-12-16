import { valueKey } from './scales'
import { chartSceneSource } from './scene-source'
import type {
  ChartMotionContext,
  ChartMotionPhase,
  ChartMotionRole,
  ChartPoint,
  ChartScene,
  InitializedMark,
  SceneGroup,
  StaticChartDefinition,
} from './types'

type SceneMotionSource = readonly [
  StaticChartDefinition,
  readonly InitializedMark[],
]

export function motionSceneSource(
  scene: ChartScene,
): SceneMotionSource | undefined {
  return (
    scene as ChartScene & {
      [chartSceneSource]?: SceneMotionSource
    }
  )[chartSceneSource]
}

export function collectMotionFocusLayers(
  nodes: ChartScene['nodes'],
): SceneGroup[] {
  const layers: SceneGroup[] = []
  for (const node of nodes) {
    if (node.kind !== 'group') continue
    if (node.focus) layers.push(node)
    else layers.push(...collectMotionFocusLayers(node.children))
  }
  return layers
}

// Order matters for marks such as radial bars that carry multiple roles.
const markRoles = [
  'bar',
  'arc',
  'arrow',
  'band',
  'dot',
  'facet',
  'frame',
  'geo',
  'hexagon',
  'line',
  'link',
  'text',
  'rect',
  'waffle',
  'rule',
  'tick',
  'vector',
] as const

export function markMotionRole(
  owner: Element,
  element: Element,
): ChartMotionRole {
  let className = ''
  let current: Element | null = element
  while (current) {
    className += ` ${current.getAttribute('class') ?? ''}`
    if (current === owner) break
    current = current.parentElement
  }
  if (
    className.includes('ts-chart__area') ||
    className.includes('ts-chart__radial-area')
  )
    return 'area'
  for (const role of markRoles) {
    if (className.includes(`ts-chart__${role}`))
      return role === 'waffle' ? 'rect' : role
  }
  if (element.localName === 'circle') return 'dot'
  if (element.localName === 'text') return 'text'
  if (element.localName === 'rect') return 'rect'
  if (element.localName === 'line') return 'rule'
  if (element.localName === 'path') return 'area'
  return 'mark'
}

function longestKey<T>(
  entries: ReadonlyMap<string, T>,
  key: string,
): T | undefined {
  for (;;) {
    const match = entries.get(key)
    if (match !== undefined) return match
    const colon = key.lastIndexOf(':')
    if (colon < 0) return undefined
    key = key.slice(0, colon)
  }
}

function indexPoints(points: Iterable<ChartPoint>) {
  const byKey = new Map<string, ChartPoint>()
  const earlierDots = new Set<string>()
  const counts = new Map<string, number>()
  for (const point of points) {
    const key = point.key
    if (!byKey.has(key)) {
      if (key.endsWith(':dot')) {
        if (byKey.has(key.slice(0, -4))) earlierDots.add(key)
      }
      byKey.set(key, point)
    }
    counts.set(point.markId, (counts.get(point.markId) ?? 0) + 1)
  }
  return { byKey, counts, earlierDots }
}

function exactOrDot(points: ReturnType<typeof indexPoints>, key: string) {
  return (
    (points.earlierDots.has(key) ? undefined : points.byKey.get(key)) ??
    (key.endsWith(':dot') ? points.byKey.get(key.slice(0, -4)) : undefined)
  )
}

function indexGroups(
  nodes: ChartScene['nodes'],
  groups = new Map<string, SceneGroup>(),
) {
  for (const node of nodes) {
    if (node.kind !== 'group') continue
    if (!groups.has(node.key)) groups.set(node.key, node)
    indexGroups(node.children, groups)
  }
  return groups
}

function focusSelection(element: Element, layer: Element, prefix: string) {
  for (
    let current: Element | null = element;
    current && current !== layer;
    current = current.parentElement
  ) {
    const key = current.getAttribute('data-ts-key')
    if (key?.startsWith(prefix))
      return key.slice(prefix.length).split(':', 1)[0]
  }
}

export function createMotionTimingIndex(
  scene: ChartScene,
  dom = createMotionTimingDom(),
) {
  let scenePoints: ReturnType<typeof indexPoints> | undefined
  let presentation: ReturnType<typeof indexPoints> | undefined
  let groupByKey: Map<string, SceneGroup> | undefined
  let guides:
    Map<string, NonNullable<ChartScene['focusGuides']>[number]> | undefined
  let marks: Map<string, string> | undefined
  let scaleIds: string[] | undefined
  let sortedScaleIds: string[] | undefined
  const focusCounts = new Map<
    SceneGroup,
    ReturnType<typeof indexPoints>['counts']
  >()

  function markId(key: string) {
    guides ??= new Map(
      [...(scene.focusGuides ?? [])]
        .reverse()
        .map((guide) => [guide.key, guide]),
    )
    const guide = longestKey(guides, key)
    if (guide) return guide.markId
    marks ??= new Map(
      [
        ...(scenePoints ??= indexPoints(scene.points)).counts.keys(),
        ...(motionSceneSource(scene)?.[1].map((mark) => mark.id) ?? []),
      ].map((id) => [id, id]),
    )
    return longestKey(marks, key)
  }

  function resolve(
    element: Element,
    phase: ChartMotionPhase,
  ): ChartMotionContext | undefined {
    const authoredKey = element.getAttribute('data-ts-key')
    const focusRetarget = motionAncestor(element, '[data-ts-focus-retarget]')
    const barGroup = !focusRetarget && groupAncestor(element, 'bar-y', 'bar-x')
    const group = barGroup || (!focusRetarget && groupAncestor(element, 'line'))
    const seriesIndex = group
      ? dom.seriesIndex(motionAncestor(element, 'svg'), group)
      : 0
    const seriesKey = group
      ? (group.getAttribute('data-ts-key') ??
        `${barGroup ? 'bar' : 'line'}:${seriesIndex}`)
      : undefined
    const key = authoredKey ?? (barGroup ? `${seriesKey}:0` : seriesKey)
    if (key === undefined || (!group && !key)) return
    const base = {
      phase,
      key,
      seriesIndex,
      datumIndex: 0,
      datumCount: 1,
      datum: undefined,
      point: undefined,
    }
    if (group) {
      const point = exactOrDot((scenePoints ??= indexPoints(scene.points)), key)
      const bars = barGroup ? dom.barShapes(barGroup) : undefined
      return {
        ...base,
        role: barGroup ? 'bar' : 'line',
        markId: point?.markId ?? markId(seriesKey!),
        seriesKey: seriesKey!,
        datumIndex: point?.datumIndex ?? bars?.get(element) ?? 0,
        datumCount: Math.max(1, bars?.size ?? 0),
        datum: point?.datum,
        point,
      }
    }
    const crosshair = groupAncestor(element, 'crosshair')
    if (crosshair) {
      const seriesKey = crosshair.getAttribute('data-ts-key') ?? key
      return {
        ...base,
        role: markMotionRole(crosshair, element),
        markId: markId(seriesKey),
        seriesKey,
      }
    }
    const focusLayer = groupAncestor(element, 'focus-layer')
    if (focusLayer && !focusLayer.hasAttribute('data-ts-focus-retarget')) {
      presentation ??= indexPoints(
        collectMotionFocusLayers(scene.nodes).flatMap(
          (layer) => layer.focus?.points ?? [],
        ),
      )
      const point = exactOrDot(presentation, key)
      if (!point) return
      return {
        ...base,
        role: markMotionRole(focusLayer, element),
        markId: point.markId,
        seriesKey: `${point.markId}:${valueKey(point.group)}`,
        datumIndex: point.datumIndex,
        datumCount: presentation.counts.get(point.markId) ?? 1,
        datum: point.datum,
        point,
      }
    }
    const grid = groupAncestor(element, 'grid')
    const guideParent = grid ?? groupAncestor(element, 'axes')
    if (guideParent) {
      scaleIds ??= Object.keys(scene.scales)
      sortedScaleIds ??= [...scaleIds].sort(
        (left, right) => right.length - left.length,
      )
      const scaleId = sortedScaleIds.find(
        (id) =>
          key === `${id}-axis` ||
          key === `${id}-label` ||
          key.startsWith(`${id}-tick-rule:`) ||
          key.startsWith(`${id}-tick-label:`) ||
          key.startsWith(`${id}-grid:`),
      )
      const axis =
        scaleId === 'x' || scaleId === 'y'
          ? scaleId
          : scaleId && motionSceneSource(scene)?.[0].scales?.[scaleId]?.channel
      if (scaleId && axis) {
        const suffix = key.slice(scaleId.length).split(':', 1)[0]
        const role = grid
          ? 'grid'
          : suffix === '-tick-rule'
            ? 'tick'
            : suffix === '-tick-label'
              ? 'tick-label'
              : suffix === '-label'
                ? 'axis-label'
                : 'axis'
        const prefix = grid
          ? scaleId + '-grid:'
          : role === 'tick' || role === 'tick-label'
            ? `${scaleId}${suffix}:`
            : key
        const peers = dom.guidePeers(guideParent, prefix)
        return {
          ...base,
          role,
          axis,
          scaleId,
          seriesKey: `${role}:${scaleId}`,
          seriesIndex: scaleIds.indexOf(scaleId),
          datumIndex: peers.get(element) ?? 0,
          datumCount: Math.max(1, peers.size),
        }
      }
    }
    const marks = groupAncestor(element, 'marks')
    if (!marks) return
    let owner = element
    const ownerParent = focusLayer ?? marks
    while (owner.parentElement && owner.parentElement !== ownerParent)
      owner = owner.parentElement
    const ownerKey = owner.getAttribute('data-ts-key') ?? key
    const points = (scenePoints ??= indexPoints(scene.points))
    let point = longestKey(points.byKey, key)
    let id: string | undefined
    let counts = points.counts
    if (focusLayer) {
      const layerKey = focusLayer.getAttribute('data-ts-key')
      if (layerKey) {
        groupByKey ??= indexGroups(scene.nodes)
        const layer = groupByKey.get(layerKey)
        const focus = layer?.focus
        if (layer && focus?.retarget) {
          id =
            focus.markId ??
            markId(layerKey.startsWith('focus:') ? layerKey.slice(6) : layerKey)
          const selection = focusSelection(
            element,
            focusLayer,
            `${layerKey}:selection:`,
          )
          const slot = Number(selection)
          const active = focus.activePoints
          point =
            selection !== undefined
              ? Number.isSafeInteger(slot) &&
                slot >= 0 &&
                String(slot) === selection
                ? active?.[slot]
                : undefined
              : !id || active?.length === 1
                ? active?.[0]
                : undefined
          if (
            point &&
            (selection === undefined || element.localName === 'g') &&
            id &&
            point.markId !== id &&
            !point.markId.startsWith(`${id}:`)
          )
            point = undefined
          if (focus.points) {
            counts = cached(
              focusCounts,
              layer,
              () => indexPoints(focus.points!).counts,
            )
          }
        }
      }
    }
    id = point?.markId ?? id ?? markId(ownerKey)
    return {
      ...base,
      role: markMotionRole(owner, element),
      markId: id,
      seriesKey: point
        ? `${point.markId}:${String(point.group ?? '')}`
        : ownerKey,
      datumIndex: point?.datumIndex ?? 0,
      datumCount: Math.max(1, id ? (counts.get(id) ?? 0) : 0),
      datum: point?.datum,
      point,
    }
  }
  return { resolve, markId }
}

export type MotionTimingIndex = ReturnType<typeof createMotionTimingIndex>

export type BarShapeElement = SVGRectElement | SVGPathElement

export function barShapeElements(group: Element): BarShapeElement[] {
  return [...group.children].filter(isBarShapeElement)
}

export function isBarShapeElement(
  element: Element,
): element is BarShapeElement {
  return element.localName === 'rect' || element.localName === 'path'
}

export function motionAncestor(element: Element, selector: string) {
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.matches(selector)) return node
  }
}

export function groupAncestor(
  element: Element,
  role: string,
  alternative?: string,
) {
  const token = `ts-chart__${role}`
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (
      node.localName === 'g' &&
      (node.classList.contains(token) ||
        (alternative && node.classList.contains(`ts-chart__${alternative}`)))
    )
      return node
  }
}

const barSelector = 'g.ts-chart__bar-y, g.ts-chart__bar-x'
const lineSelector = 'g.ts-chart__line'
function cached<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key)
  if (value === undefined) {
    value = create()
    map.set(key, value)
  }
  return value
}

export function createMotionTimingDom() {
  const seriesRanks = new Map<Element, Map<Element, number>>()
  const bars = new Map<Element, Map<Element, number>>()
  const guideKeys = new Map<Element, Array<[Element, string]>>()
  const guideRanks = new Map<Element, Map<string, Map<Element, number>>>()

  return {
    invalidate(parent: Element, child: Element) {
      bars.delete(parent)
      if (guideKeys.size) {
        for (
          let node: Element | null = parent;
          node;
          node = node.parentElement
        ) {
          guideKeys.delete(node)
          guideRanks.delete(node)
        }
      }
      if (child.localName === 'g') seriesRanks.clear()
    },
    barShapes(group: Element) {
      return cached(
        bars,
        group,
        () =>
          new Map(
            barShapeElements(group).map((shape, index) => [shape, index]),
          ),
      )
    },
    seriesIndex(root: Element | undefined, group: Element) {
      if (!root) return 0
      const ranks = cached(seriesRanks, root, () => {
        const indices = new Map<Element, number>()
        for (const selector of [barSelector, lineSelector]) {
          root.querySelectorAll(selector).forEach((node, index) => {
            if (!indices.has(node)) indices.set(node, index)
          })
        }
        return indices
      })
      return ranks.get(group) ?? 0
    },
    guidePeers(parent: Element, prefix: string) {
      const keyed = cached(guideKeys, parent, () =>
        Array.from(
          parent.querySelectorAll('[data-ts-key]'),
          (node) =>
            [node, node.getAttribute('data-ts-key')!] as [Element, string],
        ),
      )
      const prefixes = cached(guideRanks, parent, () => new Map())
      return cached(prefixes, prefix, () => {
        const peers = new Map<Element, number>()
        for (const [node, key] of keyed) {
          if (key.startsWith(prefix)) peers.set(node, peers.size)
        }
        return peers
      })
    },
  }
}
