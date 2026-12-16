import { scaleBand, scaleLinear } from 'd3-scale'
import { expect, it, vi } from 'vitest'
import { barY } from './bar'
import { dot } from './dot'
import { rect } from './rect'
import { motion } from './motion'
import { createMotionTimingIndex } from './motion-timing-internal'
import { mountChartRenderer } from './renderer'
import { createChartScene, defineChart } from './scene'
import type {
  ChartMotionContext,
  ChartPoint,
  ChartScene,
  SceneGroup,
} from './types'

it.each([100, 200, 400])(
  'bounds DOM queries when updating %i keyed rectangles',
  (count) => {
    const definition = (step: number) =>
      defineChart({
        marks: [
          rect(
            Array.from({ length: count }, (_, index) => ({
              id: `r${index}`,
              left: index - 0.4,
              right: index + 0.4,
              height: 40 + 30 * Math.sin(step + index),
            })),
            { x1: 'left', x2: 'right', y1: () => 0, y2: 'height', key: 'id' },
          ),
        ],
        scales: {
          x: { scale: scaleLinear().domain([-0.5, count - 0.5]) },
          y: { scale: scaleLinear().domain([0, 80]) },
        },
        pointer: false,
      })
    const container = document.createElement('div')
    const options = {
      definition: definition(1),
      renderer: motion({ initial: false }),
      width: 1000,
      height: 400,
      ariaLabel: 'Keyed bars',
    }
    const host = mountChartRenderer(container, options)
    const next = definition(2)
    const closest = vi.spyOn(Element.prototype, 'closest')
    const query = vi.spyOn(Element.prototype, 'querySelectorAll')

    try {
      host.update({ ...options, definition: next })
      expect({
        closest: closest.mock.calls.length,
        querySelectorAll: query.mock.calls.length,
      }).toEqual({
        closest: 0,
        querySelectorAll: expect.toSatisfy((calls: number) => calls <= 20),
      })
    } finally {
      closest.mockRestore()
      query.mockRestore()
      host.destroy()
    }
  },
)

function emptyScene(): ChartScene {
  const rows: { x: number; y: number }[] = []
  return createChartScene(
    defineChart({
      marks: [dot(rows, { x: 'x', y: 'y' })],
      scales: {
        x: { scale: scaleLinear().domain([0, 10]) },
        y: { scale: scaleLinear().domain([0, 10]) },
      },
      guides: false,
    }),
    { width: 100, height: 100 },
  )
}

function point(key: string, markId = 'data', datumIndex = 4): ChartPoint {
  return {
    key,
    markId,
    datumIndex,
    datum: { key, datumIndex },
    group: 'A',
    groupLabel: 'A',
    x: 1,
    y: 2,
    xValue: 1,
    yValue: 2,
    color: 'black',
  }
}

function timingFixture(scene: ChartScene, markup: string) {
  const container = document.createElement('div')
  container.innerHTML = `<svg>${markup}</svg>`
  const index = createMotionTimingIndex(scene)
  const element = (id: string) => container.querySelector('#' + id)!
  return {
    element,
    resolve: (id: string) => index.resolve(element(id), 'update'),
  }
}

it('keeps DOM positions and exact-or-dot scene order for bar and line series', () => {
  const first = point('data:a', 'data', 2)
  const exact = point('data:a:dot', 'data', 3)
  const other = point('data:other', 'data', 5)
  const { resolve } = timingFixture(
    { ...emptyScene(), points: [first, exact, point('data:a'), other] },
    `<g class="ts-chart__marks">
      <g id="vertical" class="ts-chart__bar-y" data-ts-key="data">
        <rect id="dot-key" data-ts-key="data:a:dot" />
        <text />
        <path id="fallback" data-ts-key="data:missing" />
        <g><rect id="nested" data-ts-key="unmatched" /></g>
      </g>
      <g class="ts-chart__bar-x"><rect id="horizontal" /></g>
      <g id="line" class="ts-chart__line" data-ts-key="data:other">
        <path id="stroke" />
      </g>
    </g>`,
  )

  expect(resolve('dot-key')).toMatchObject({
    role: 'bar',
    datumIndex: 2,
    datumCount: 2,
    point: first,
    seriesIndex: 0,
  })
  expect(resolve('fallback')).toMatchObject({
    role: 'bar',
    datumIndex: 1,
    datumCount: 2,
    markId: 'data',
  })
  expect(resolve('nested')).toMatchObject({ datumIndex: 0, datumCount: 2 })
  expect(resolve('vertical')).toMatchObject({ role: 'bar', seriesKey: 'data' })
  expect(resolve('horizontal')).toMatchObject({
    role: 'bar',
    seriesIndex: 1,
    key: 'bar:1:0',
  })
  expect(resolve('stroke')).toMatchObject({
    role: 'line',
    datumCount: 1,
    point: other,
  })
  expect(resolve('line')).toMatchObject({ role: 'line', point: other })
})

it('uses the longest colon-boundary point prefix and the first duplicate', () => {
  const short = point('data')
  const trailing = point('data:a:')
  const exact = point('data:a::dot')
  const points = [short, trailing, exact, point('data:a:', 'duplicate')]
  const { resolve } = timingFixture(
    { ...emptyScene(), points },
    `<g class="ts-chart__marks">
      <g data-ts-key="data:series">
        <circle id="dot" data-ts-key="data:a::dot" />
        <rect id="rect" data-ts-key="data:a::rect:stroke" />
        <text id="text" data-ts-key="data:a:text" />
        <path id="unrelated" data-ts-key="database" />
      </g>
    </g>`,
  )
  expect(resolve('dot')).toMatchObject({ role: 'dot', point: exact })
  expect(resolve('rect')).toMatchObject({
    role: 'rect',
    point: trailing,
    datumCount: 3,
  })
  expect(resolve('text')).toMatchObject({ role: 'text', point: short })
  expect(resolve('unrelated')).toMatchObject({
    point: undefined,
    markId: 'data',
    seriesKey: 'data:series',
  })
})

it('preserves axis, grid and crosshair peer ordering and key boundaries', () => {
  const { resolve } = timingFixture(
    { ...emptyScene(), points: [point('cursor:0', 'cursor')] },
    `<g class="ts-chart__axes">
      <g id="axis" data-ts-key="x-axis"><path data-ts-key="x-axis-stroke" /></g>
      <line data-ts-key="x-tick-rule:0" />
      <line id="tick" data-ts-key="x-tick-rule:1" />
      <text id="tick-label" data-ts-key="x-tick-label:0" />
      <text data-ts-key="x-tick-label:0:shadow" />
      <text id="axis-label" data-ts-key="x-label" />
      <g class="ts-chart__grid">
        <line data-ts-key="y-grid:0" />
        <line id="grid" data-ts-key="y-grid:1" />
        <line data-ts-key="x-grid:0" />
      </g>
    </g>
    <g id="crosshair" class="ts-chart__crosshair" data-ts-key="cursor">
      <line id="crosshair-rule" data-ts-key="cursor:rule" />
    </g>`,
  )
  expect(resolve('axis')).toMatchObject({
    role: 'axis',
    scaleId: 'x',
    datumCount: 2,
  })
  expect(resolve('tick')).toMatchObject({
    role: 'tick',
    datumIndex: 1,
    datumCount: 2,
  })
  expect(resolve('tick-label')).toMatchObject({
    role: 'tick-label',
    datumIndex: 0,
    datumCount: 2,
  })
  expect(resolve('axis-label')).toMatchObject({
    role: 'axis-label',
    seriesIndex: 0,
  })
  expect(resolve('grid')).toMatchObject({
    role: 'grid',
    axis: 'y',
    seriesIndex: 1,
    datumIndex: 1,
    datumCount: 2,
  })
  expect(resolve('crosshair')).toMatchObject({ role: 'mark', markId: 'cursor' })
  expect(resolve('crosshair-rule')).toMatchObject({
    role: 'rule',
    seriesKey: 'cursor',
    markId: 'cursor',
    point: undefined,
  })
})

it('uses focus scene points and retains selection slot ownership boundaries', () => {
  const presentation = point('p', 'presentation')
  const selected = point('selected', 'data:subset')
  const other = point('foreign', 'database')
  const group = (
    key: string,
    focus: NonNullable<SceneGroup['focus']>,
  ): SceneGroup => ({ key, kind: 'group', children: [], focus })
  const common = { match: 'primary', placement: 'over' } as const
  const scene: ChartScene = {
    ...emptyScene(),
    points: [point('p')],
    nodes: [
      group('presentation', {
        ...common,
        points: [presentation, point('p:dot', 'presentation')],
      }),
      group('focus:data', {
        ...common,
        markId: 'data',
        retarget: true,
        points: [selected, other, point('selected-2', 'data:subset')],
        activePoints: [selected, other],
      }),
      group('focus:data', {
        ...common,
        retarget: true,
        points: [other],
        activePoints: [other],
      }),
    ],
  }
  const { resolve } = timingFixture(
    scene,
    `
    <g class="ts-chart__marks">
      <g class="ts-chart__focus-layer" data-ts-key="presentation">
        <circle id="presentation-dot" data-ts-key="p:dot" />
        <circle id="unknown" data-ts-key="unknown" />
      </g>
      <g class="ts-chart__focus-layer" data-ts-focus-retarget="" data-ts-key="focus:data">
        <g class="ts-chart__bar-y" data-ts-key="focus:data:selection:0">
          <rect id="selected" data-ts-key="rect" />
        </g>
        <g id="foreign-group" data-ts-key="focus:data:selection:1">
          <circle id="foreign" data-ts-key="circle" />
        </g>
        <g data-ts-key="focus:data:selection:01">
          <rect id="invalid-slot" data-ts-key="p" />
        </g>
      </g>
    </g>`,
  )
  expect(resolve('presentation-dot')).toMatchObject({
    role: 'dot',
    point: presentation,
    markId: 'presentation',
    datumCount: 2,
  })
  expect(resolve('unknown')).toBeUndefined()
  expect(resolve('selected')).toMatchObject({
    role: 'bar',
    point: selected,
    markId: 'data:subset',
    datumCount: 2,
  })
  expect(resolve('foreign-group')).toMatchObject({
    point: undefined,
    markId: 'data',
  })
  expect(resolve('foreign')).toMatchObject({ point: other, markId: 'database' })
  expect(resolve('invalid-slot')).toMatchObject({
    point: undefined,
    markId: 'data',
  })
})

it('resolves enter and exit against their respective scenes and live bar peers', () => {
  const seen: ChartMotionContext[] = []
  const scene = (ids: string[], value: number) =>
    createChartScene(
      defineChart({
        marks: [
          barY(
            ids.map((id) => ({ id, value })),
            {
              id: 'data',
              x: 'id',
              y: 'value',
              key: 'id',
            },
          ),
        ],
        scales: {
          x: { scale: scaleBand().domain(['a', 'b', 'c']) },
          y: { scale: scaleLinear().domain([0, 10]) },
        },
        guides: false,
        motion: (context) => {
          seen.push(context)
          return { transition: { type: 'tween', duration: 100 } }
        },
      }),
      { width: 300, height: 200 },
    )
  const surface = motion({ initial: false }).mount(
    document.createElement('div'),
    () => {},
  )
  try {
    const first = scene(['a', 'b'], 1)
    const next = scene(['c', 'b'], 2)
    surface.render(first, { ariaLabel: 'Before' })
    surface.render(next, { ariaLabel: 'After' })
    expect(seen).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          phase: 'enter',
          point: next.points[0],
          datumCount: 3,
        }),
        expect.objectContaining({
          phase: 'exit',
          point: first.points[0],
          datumCount: 3,
        }),
      ]),
    )
  } finally {
    surface.destroy()
  }
})

it('reads each scene point key once when resolving many marks', () => {
  const count = 300
  let reads = 0
  const points = Array.from({ length: count }, (_, index) => ({
    ...point(`data:${index}`),
    get key() {
      reads++
      return `data:${index}`
    },
  }))
  const { resolve } = timingFixture(
    { ...emptyScene(), points },
    `<g class="ts-chart__marks"><g class="ts-chart__dot">${points
      .map(
        (_, index) =>
          `<circle id="point-${index}" data-ts-key="data:${index}:dot" />`,
      )
      .join('')}</g></g>`,
  )
  for (let index = 0; index < count; index++) resolve(`point-${index}`)
  expect(reads).toBeLessThanOrEqual(2 * count)
})
