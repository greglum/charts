import { afterEach, describe, expect, it, vi } from 'vitest'
import { scaleBand, scaleLinear } from 'd3-scale'
import { barX, barY } from './bar'
import { motion } from './motion'
import { createChartScene, defineChart } from './scene'

describe('motion bar scalar radius clamping', () => {
  const cleanups: Array<() => void> = []

  afterEach(() => {
    while (cleanups.length) {
      cleanups.pop()?.()
    }
  })

  it('clamps initial vertical bar rx to current animated height and restores target rx on finish', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    // Single category band width = 20, paddingInner = 0 -> bar width = 20, height = 40.
    const scene = createChartScene(
      defineChart({
        marks: [
          barY([{ id: 'a', category: 'A', value: 40 }], {
            x: 'category',
            y: 'value',
            key: 'id',
            radius: 6,
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        margin: 0,
      }),
      { width: 20, height: 100 },
    )
    surface.render(scene, { ariaLabel: 'Vertical bar radius entrance' })
    const rect = container.querySelector('g.ts-chart__bar-y > rect')
    expect(rect).not.toBeNull()
    expect(rect?.getAttribute('width')).toBe('20')
    expect(rect?.getAttribute('height')).toBe('0')
    expect(rect?.getAttribute('rx')).toBe('0')

    frames.run(0)
    expect(rect?.getAttribute('height')).toBe('0')
    expect(rect?.getAttribute('rx')).toBe('0')

    frames.run(10)
    expect(Number(rect?.getAttribute('height'))).toBe(4)
    expect(rect?.getAttribute('rx')).toBe('2')

    frames.run(50)
    expect(Number(rect?.getAttribute('height'))).toBe(20)
    expect(rect?.getAttribute('rx')).toBe('6')

    frames.run(100)
    expect(rect?.getAttribute('height')).toBe('40')
    expect(rect?.getAttribute('rx')).toBe('6')
  })

  it('clamps entering bar rx added during an update pass and restores target rx on finish', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    const makeScene = (
      rows: Array<{ id: string; category: string; value: number }>,
    ) =>
      createChartScene(
        defineChart({
          marks: [
            barY(rows, {
              x: 'category',
              y: 'value',
              key: 'id',
              radius: 6,
            }),
          ],
          motion: { delay: 0 },
          scales: {
            x: { scale: scaleBand().domain(['A', 'B']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
          margin: 0,
        }),
        { width: 40, height: 100 },
      )

    surface.render(makeScene([{ id: 'a', category: 'A', value: 40 }]), {
      ariaLabel: 'Update bar entrance',
    })
    frames.run(0)
    frames.run(100)

    surface.render(
      makeScene([
        { id: 'a', category: 'A', value: 40 },
        { id: 'b', category: 'B', value: 40 },
      ]),
      { ariaLabel: 'Update bar entrance' },
    )

    const rects = container.querySelectorAll('g.ts-chart__bar-y > rect')
    expect(rects).toHaveLength(2)
    const entering = rects[1]!
    expect(entering.getAttribute('height')).toBe('0')
    expect(entering.getAttribute('rx')).toBe('0')

    frames.run(100)
    expect(entering.getAttribute('rx')).toBe('0')

    frames.run(110)
    expect(Number(entering.getAttribute('height'))).toBe(4)
    expect(entering.getAttribute('rx')).toBe('2')

    frames.run(200)
    expect(entering.getAttribute('height')).toBe('40')
    expect(entering.getAttribute('rx')).toBe('6')
  })

  it('clamps horizontal barX entrance rx against animating width', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    const scene = createChartScene(
      defineChart({
        marks: [
          barX([{ id: 'a', category: 'A', value: 40 }], {
            x: 'value',
            y: 'category',
            key: 'id',
            radius: 6,
          }),
        ],
        scales: {
          x: { scale: scaleLinear().domain([0, 100]) },
          y: { scale: scaleBand().domain(['A']) },
        },
        guides: false,
        margin: 0,
      }),
      { width: 100, height: 20 },
    )

    surface.render(scene, { ariaLabel: 'Horizontal bar radius entrance' })
    const rect = container.querySelector('g.ts-chart__bar-x > rect')
    expect(rect).not.toBeNull()
    expect(rect?.getAttribute('width')).toBe('0')
    expect(rect?.getAttribute('rx')).toBe('0')

    frames.run(0)
    expect(rect?.getAttribute('rx')).toBe('0')

    frames.run(10)
    expect(Number(rect?.getAttribute('width'))).toBe(4)
    expect(rect?.getAttribute('rx')).toBe('2')

    frames.run(100)
    expect(rect?.getAttribute('width')).toBe('40')
    expect(rect?.getAttribute('rx')).toBe('6')
  })

  it('leaves rx unset when bar entrance has no scalar radius', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    const scene = createChartScene(
      defineChart({
        marks: [
          barY([{ id: 'a', category: 'A', value: 40 }], {
            x: 'category',
            y: 'value',
            key: 'id',
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['A']) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        margin: 0,
      }),
      { width: 20, height: 100 },
    )

    surface.render(scene, { ariaLabel: 'Unrounded bar entrance' })
    const rect = container.querySelector('g.ts-chart__bar-y > rect')
    expect(rect).not.toBeNull()
    expect(rect?.getAttribute('rx')).toBeNull()

    frames.run(0)
    expect(rect?.getAttribute('rx')).toBeNull()

    frames.run(10)
    expect(rect?.getAttribute('rx')).toBeNull()

    frames.run(100)
    expect(rect?.getAttribute('rx')).toBeNull()
  })

  it('clamps rx on linear tween update adding radius to an unrounded bar', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'tween', duration: 100, easing: 'linear' },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    const makeScene = (value: number, radius?: number) =>
      createChartScene(
        defineChart({
          marks: [
            barY([{ id: 'a', category: 'A', value }], {
              x: 'category',
              y: 'value',
              key: 'id',
              radius,
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
          margin: 0,
        }),
        { width: 20, height: 100 },
      )

    surface.render(makeScene(2), { ariaLabel: 'Linear tween add radius' })
    frames.run(0)
    frames.run(100)

    surface.render(makeScene(40, 6), { ariaLabel: 'Linear tween add radius' })
    const rect = container.querySelector('g.ts-chart__bar-y > rect')
    expect(rect?.getAttribute('height')).toBe('2')
    expect(rect?.getAttribute('rx')).toBe('1')

    frames.run(100)
    expect(rect?.getAttribute('rx')).toBe('1')

    frames.run(110)
    expect(rect?.getAttribute('height')).toBe('5.8')
    expect(rect?.getAttribute('rx')).toBe('2.9')

    frames.run(200)
    expect(rect?.getAttribute('height')).toBe('40')
    expect(rect?.getAttribute('rx')).toBe('6')
  })

  it('clamps constant rx when spring update overshoots below twice radius', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'spring', stiffness: 400, damping: 10 },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    const makeScene = (value: number) =>
      createChartScene(
        defineChart({
          marks: [
            barY([{ id: 'a', category: 'A', value }], {
              x: 'category',
              y: 'value',
              key: 'id',
              radius: 6,
            }),
          ],
          scales: {
            x: { scale: scaleBand().domain(['A']) },
            y: { scale: scaleLinear().domain([0, 100]) },
          },
          guides: false,
          margin: 0,
        }),
        { width: 20, height: 100 },
      )

    let time = 0
    surface.render(makeScene(40), { ariaLabel: 'Spring overshoot radius' })
    frames.run(time)
    while (frames.pending() && time < 5000) {
      time += 16
      frames.run(time)
    }
    const rect = container.querySelector('g.ts-chart__bar-y > rect')
    expect(rect?.getAttribute('height')).toBe('40')
    expect(rect?.getAttribute('rx')).toBe('6')

    surface.render(makeScene(14), { ariaLabel: 'Spring overshoot radius' })
    let sawOvershootBelowTwelve = false
    while (frames.pending() && time < 10000) {
      frames.run(time)
      const width = Number(rect?.getAttribute('width'))
      const height = Number(rect?.getAttribute('height'))
      const rx = Number(rect?.getAttribute('rx'))
      if (height < 12) sawOvershootBelowTwelve = true
      expect(rx).toBeGreaterThanOrEqual(0)
      expect(rx).toBeLessThanOrEqual(Math.min(6, width / 2, height / 2) + 0.001)
      time += 16
    }

    expect(sawOvershootBelowTwelve).toBe(true)
    expect(rect?.getAttribute('height')).toBe('14')
    expect(rect?.getAttribute('rx')).toBe('6')
  })

  it('preserves exact static rx precision when narrow bar entrance finishes', () => {
    const frames = installFrames()
    const container = document.createElement('div')
    const surface = motion({
      transition: { type: 'tween', duration: 180, easing: 'linear' },
    }).mount(container, () => {})
    cleanups.push(() => {
      surface.destroy()
      frames.restore()
    })

    const scene = createChartScene(
      defineChart({
        marks: [
          barY([{ id: 'a', category: 'a', value: 90 }], {
            x: 'category',
            y: 'value',
            key: 'id',
            radius: 8,
          }),
        ],
        scales: {
          x: { scale: scaleBand().domain(['a', 'b']).padding(0.8) },
          y: { scale: scaleLinear().domain([0, 100]) },
        },
        guides: false,
        margin: { top: 20, right: 20, bottom: 20, left: 20 },
      }),
      { width: 120, height: 240 },
    )

    surface.render(scene, { ariaLabel: 'Narrow bar rx precision' })
    const rect = container.querySelector('g.ts-chart__bar-y > rect')
    expect(rect?.getAttribute('width')).toBe('5.71')
    expect(rect?.getAttribute('rx')).toBe('0')

    frames.run(0)
    frames.run(2)
    expect(rect?.getAttribute('height')).toBe('2')
    expect(rect?.getAttribute('rx')).toBe('1')

    frames.run(180)
    expect(rect?.getAttribute('height')).toBe('180')
    expect(rect?.getAttribute('rx')).toBe('2.86')
  })
})

function installFrames() {
  const now = vi.spyOn(window.performance, 'now').mockReturnValue(0)
  const callbacks = new Map<number, FrameRequestCallback>()
  let handle = 0
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback) => {
      handle += 1
      callbacks.set(handle, callback)
      return handle
    })
  const cancel = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((frame) => {
      if (frame !== null && frame !== undefined) callbacks.delete(frame)
    })
  return {
    run(time: number) {
      const next = callbacks.entries().next().value as
        [number, FrameRequestCallback] | undefined
      if (!next) throw new Error(`No animation frame scheduled at ${time}ms`)
      callbacks.delete(next[0])
      now.mockReturnValue(time)
      next[1](time)
    },
    pending() {
      return callbacks.size
    },
    restore() {
      now.mockRestore()
      request.mockRestore()
      cancel.mockRestore()
    },
  }
}
