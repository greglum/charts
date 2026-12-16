import * as React from 'react'
import { act } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { barY, defineChart, lineY } from '@tanstack/charts'
import { motion } from '@tanstack/charts/motion'
import { scaleBand, scaleLinear } from 'd3-scale'
import { CanvasChart } from './CanvasChart'
import { RendererChart } from './RendererChart'

const initialBars = [
  { id: 'a', category: 'A', value: 40 },
  { id: 'b', category: 'B', value: 80 },
]

const updatedBars = [
  { id: 'a', category: 'A', value: 100 },
  { id: 'b', category: 'B', value: 20 },
]

function createBarDefinition(rows: typeof initialBars) {
  return defineChart({
    marks: [barY(rows, { x: 'category', y: 'value', key: 'id' })],
    scales: {
      x: { scale: scaleBand().domain(['A', 'B']) },
      y: { scale: scaleLinear().domain([0, 100]) },
    },
    guides: false,
  })
}

const lineData = [
  { id: 'jan', month: 1, value: 8 },
  { id: 'feb', month: 2, value: 12 },
]

const lineDefinition = defineChart({
  marks: [
    lineY(lineData, {
      x: 'month',
      y: 'value',
      key: 'id',
      stroke: '#2563eb',
    }),
  ],
  scales: {
    x: { scale: scaleLinear().domain([1, 2]) },
    y: { scale: scaleLinear().domain([8, 12]) },
  },
  guides: false,
})

function installFrames() {
  const now = vi.spyOn(window.performance, 'now').mockReturnValue(0)
  const callbacks: FrameRequestCallback[] = []
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback) => {
      callbacks.push(callback)
      return callbacks.length
    })
  const cancel = vi
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation(() => {})
  return {
    request,
    restore() {
      now.mockRestore()
      request.mockRestore()
      cancel.mockRestore()
    },
  }
}

function readBarHeights(container: Element) {
  return Array.from(container.querySelectorAll('.ts-chart__marks rect')).map(
    (rect) => Number(rect.getAttribute('height') ?? '0'),
  )
}

function mockCanvasContexts() {
  const gradient = {
    addColorStop() {},
  } as CanvasGradient
  const context = {
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    fillRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    rect() {},
    arc() {},
    arcTo() {},
    translate() {},
    rotate() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText() {},
    strokeText() {},
    setLineDash() {},
    createLinearGradient: () => gradient,
    drawImage() {},
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    fontStretch: 'normal',
    letterSpacing: '0px',
    direction: 'inherit',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D
  return vi
    .spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockImplementation(() => context)
}

describe('RendererChart Activity and effect-replay adoption', () => {
  it('preserves motion adoption on a hydrated chart across Activity hide and show', async () => {
    const definition = createBarDefinition(initialBars)
    const renderer = motion({
      transition: { type: 'tween', duration: 120, easing: 'linear' },
    })
    const target = document.createElement('div')
    document.body.append(target)
    const renderTree = (shown: boolean) => (
      <React.Activity mode={shown ? 'visible' : 'hidden'}>
        <RendererChart
          definition={definition}
          renderer={renderer}
          width={320}
          height={200}
          ariaLabel="Hydrated motion chart"
        />
      </React.Activity>
    )

    target.innerHTML = renderToString(renderTree(true))
    const serverSvg = target.querySelector('svg.ts-chart')
    expect(serverSvg).not.toBeNull()
    const initialHeights = readBarHeights(target)
    expect(initialHeights).toHaveLength(2)
    expect(initialHeights.every((value) => value > 0)).toBe(true)

    const frames = installFrames()
    const recoverable = vi.fn()
    let root!: ReturnType<typeof hydrateRoot>

    try {
      await act(async () => {
        root = hydrateRoot(target, renderTree(true), {
          onRecoverableError: recoverable,
        })
      })

      expect(recoverable).not.toHaveBeenCalled()
      expect(target.querySelector('svg.ts-chart')).toBe(serverSvg)
      expect(
        target.querySelector('svg')?.hasAttribute('data-ts-motion-state'),
      ).toBe(false)
      expect(frames.request).not.toHaveBeenCalled()

      await act(async () => {
        root.render(renderTree(false))
      })
      expect(
        target.querySelector('.ts-chart-surface')?.firstElementChild,
      ).toBeNull()

      await act(async () => {
        root.render(renderTree(true))
      })

      expect(frames.request).not.toHaveBeenCalled()
      expect(
        target.querySelector('svg')?.hasAttribute('data-ts-motion-state'),
      ).toBe(false)
      expect(readBarHeights(target)).toEqual(initialHeights)
    } finally {
      await act(async () => root.unmount())
      frames.restore()
      target.remove()
    }
  })

  it('reconciles updated definition data on Activity re-show without replaying entrance', async () => {
    const initialDefinition = createBarDefinition(initialBars)
    const nextDefinition = createBarDefinition(updatedBars)
    const renderer = motion({
      transition: { type: 'tween', duration: 120, easing: 'linear' },
    })
    const target = document.createElement('div')
    document.body.append(target)
    const renderTree = (
      shown: boolean,
      definition: ReturnType<typeof createBarDefinition>,
    ) => (
      <React.Activity mode={shown ? 'visible' : 'hidden'}>
        <RendererChart
          definition={definition}
          renderer={renderer}
          width={320}
          height={200}
          ariaLabel="Updated hydrated chart"
        />
      </React.Activity>
    )

    target.innerHTML = renderToString(renderTree(true, initialDefinition))
    const frames = installFrames()
    let root!: ReturnType<typeof hydrateRoot>

    try {
      await act(async () => {
        root = hydrateRoot(target, renderTree(true, initialDefinition))
      })

      const [firstBefore, secondBefore] = readBarHeights(target)
      expect(firstBefore).toBeLessThan(secondBefore!)

      await act(async () => {
        root.render(renderTree(false, nextDefinition))
      })
      await act(async () => {
        root.render(renderTree(true, nextDefinition))
      })

      expect(frames.request).not.toHaveBeenCalled()
      expect(
        target.querySelector('svg')?.hasAttribute('data-ts-motion-state'),
      ).toBe(false)

      const [firstAfter, secondAfter] = readBarHeights(target)
      expect(firstAfter).toBeGreaterThan(secondAfter!)
      expect(secondAfter).toBeGreaterThan(0)
    } finally {
      await act(async () => root.unmount())
      frames.restore()
      target.remove()
    }
  })

  it('preserves entrance motion for client-only charts across Activity hide and show', async () => {
    const definition = createBarDefinition(initialBars)
    const renderer = motion({
      transition: { type: 'tween', duration: 120, easing: 'linear' },
    })
    const target = document.createElement('div')
    document.body.append(target)
    const renderTree = (shown: boolean) => (
      <React.Activity mode={shown ? 'visible' : 'hidden'}>
        <RendererChart
          definition={definition}
          renderer={renderer}
          width={320}
          height={200}
          ariaLabel="Client-only motion chart"
        />
      </React.Activity>
    )

    const frames = installFrames()
    const root = createRoot(target)

    try {
      await act(async () => {
        root.render(renderTree(true))
      })
      expect(
        target.querySelector('svg')?.getAttribute('data-ts-motion-state'),
      ).toBe('running')
      expect(frames.request).toHaveBeenCalled()

      await act(async () => {
        root.render(renderTree(false))
      })
      frames.request.mockClear()

      await act(async () => {
        root.render(renderTree(true))
      })
      expect(
        target.querySelector('svg')?.getAttribute('data-ts-motion-state'),
      ).toBe('running')
      expect(frames.request).toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      frames.restore()
      target.remove()
    }
  })

  it('still replays entrance motion on a hydrated chart when initial is always', async () => {
    const definition = createBarDefinition(initialBars)
    const renderer = motion({
      initial: 'always',
      transition: { type: 'tween', duration: 120, easing: 'linear' },
    })
    const target = document.createElement('div')
    document.body.append(target)
    const renderTree = (shown: boolean) => (
      <React.Activity mode={shown ? 'visible' : 'hidden'}>
        <RendererChart
          definition={definition}
          renderer={renderer}
          width={320}
          height={200}
          ariaLabel="Always-animate hydrated chart"
        />
      </React.Activity>
    )

    target.innerHTML = renderToString(renderTree(true))
    const frames = installFrames()
    let root!: ReturnType<typeof hydrateRoot>

    try {
      await act(async () => {
        root = hydrateRoot(target, renderTree(true))
      })
      expect(
        target.querySelector('svg')?.getAttribute('data-ts-motion-state'),
      ).toBe('running')
      expect(frames.request).toHaveBeenCalled()

      await act(async () => {
        root.render(renderTree(false))
      })
      frames.request.mockClear()

      await act(async () => {
        root.render(renderTree(true))
      })
      expect(
        target.querySelector('svg')?.getAttribute('data-ts-motion-state'),
      ).toBe('running')
      expect(frames.request).toHaveBeenCalled()
    } finally {
      await act(async () => root.unmount())
      frames.restore()
      target.remove()
    }
  })

  it('restores and remounts a hydrated CanvasChart cleanly across Activity hide and show', async () => {
    const getContext = mockCanvasContexts()
    const target = document.createElement('div')
    document.body.append(target)
    const onRender = vi.fn()
    const renderTree = (shown: boolean) => (
      <React.Activity mode={shown ? 'visible' : 'hidden'}>
        <CanvasChart
          definition={lineDefinition}
          width={480}
          height={260}
          ariaLabel="Hydrated canvas chart"
          onRender={onRender}
        />
      </React.Activity>
    )

    target.innerHTML = renderToString(renderTree(true))
    let root!: ReturnType<typeof hydrateRoot>

    try {
      await act(async () => {
        root = hydrateRoot(target, renderTree(true))
      })
      expect(target.querySelector('.ts-chart-canvas')).not.toBeNull()
      expect(target.querySelectorAll('canvas')).toHaveLength(5)
      expect(onRender).toHaveBeenCalledTimes(1)

      await act(async () => {
        root.render(renderTree(false))
      })
      expect(
        target.querySelector('.ts-chart-surface')?.firstElementChild,
      ).toBeNull()

      onRender.mockClear()
      await act(async () => {
        root.render(renderTree(true))
      })

      const surface = target.querySelector('.ts-chart-canvas')
      expect(surface).not.toBeNull()
      expect(target.querySelectorAll('canvas')).toHaveLength(5)
      expect(target.querySelector('svg')).toBeNull()
      expect(onRender).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: expect.objectContaining({ element: surface }),
        }),
      )
    } finally {
      await act(async () => root.unmount())
      getContext.mockRestore()
      target.remove()
    }
  })
})
