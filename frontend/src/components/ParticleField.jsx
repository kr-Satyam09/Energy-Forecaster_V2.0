import React, { useEffect, useRef } from 'react'
import { isLight, motionOK } from '../prefs.js'

/* A field of ~2,500 points shaped like a rolling energy landscape: a daily load
   curve (low at night, peak midday) sweeping across the surface. Points glow amber
   when high and cool to cyan when low. The cursor presses a ripple into the field.
   Pauses when off-screen or when motion is reduced.
   On the landing page it is wired to the meter: `level` (0 to 1) raises or calms the landscape,
   `warm` (0 to 1) shifts the peaks from amber towards ember on hot weeks, and each change of
   `pulse` sends a bright current across the field, from the meter outwards. */
export default function ParticleField({ className, level = 0.6, warm = 0, pulse = 0, dark = false }) {
  const ref = useRef(null)
  const sig = useRef({ level, warm, pulseAt: -99, now: 0 })
  useEffect(() => { sig.current.level = level; sig.current.warm = warm; sig.current.redraw?.() }, [level, warm])
  useEffect(() => { if (pulse) sig.current.pulseAt = sig.current.now }, [pulse])
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext('2d')
    const COLS = 84, ROWS = 32
    let W = 0, H = 0, t = 0, raf = 0, visible = true, amp = sig.current.level, heat = sig.current.warm
    const mouse = { x: -9, y: -9, s: 0 }
    const animate = motionOK()

    const size = () => {
      const r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2)
      W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0)
    }
    const load = u => 0.25 + 0.75 * Math.exp(-((u - 0.55) ** 2) / 0.025) + 0.3 * Math.exp(-((u - 0.83) ** 2) / 0.006)

    function frame() {
      ctx.clearRect(0, 0, W, H)
      const horizon = H * 0.30, fov = W * 0.9
      // dark: cyan (low) to amber (high); light: deeper teal to deep amber so points show on white
      const light = !dark && isLight()
      const [c0, cA, aBase] = light ? [[10, 122, 131], [214, 120, 0], 0.28] : [[92, 225, 230], [255, 181, 71], 0.18]
      const cE = light ? [200, 70, 20] : [255, 110, 55]                 // ember, for hot weeks
      const c1 = cA.map((v, i) => Math.round(v + (cE[i] - v) * heat))
      const since = t - sig.current.pulseAt                              // the current running across
      const front = since >= 0 && since < 2.6 ? 1 - since / 2.2 : null
      for (let r = 0; r < ROWS; r++) {
        const z = 1.2 + r * 0.16                       // distance from viewer
        for (let c = 0; c < COLS; c++) {
          const x = (c / (COLS - 1) - 0.5) * 7
          const u = ((c / (COLS - 1)) + t * 0.018 + r * 0.012) % 1
          let y = (0.55 * load(u) + 0.12 * Math.sin(x * 1.3 + t * 0.6 + r * 0.35) + 0.08 * Math.sin(r * 0.7 - t * 0.4)) * (0.55 + 0.9 * amp)
          if (front != null) { const d = c / (COLS - 1) - front; y += 0.45 * Math.exp(-(d * d) / 0.004) * (1 - since / 2.6) }
          const sx = W / 2 + (x / z) * fov * 0.32
          let sy = horizon + (1.15 / z) * H * 0.62 - (y / z) * H * 0.42
          const dx = sx - mouse.x, dy = sy - mouse.y
          const near = Math.exp(-(dx * dx + dy * dy) / 9000) * mouse.s
          sy += near * 26 * Math.sin(Math.hypot(dx, dy) / 14 - t * 3)
          y += near * 0.4
          if (sx < -4 || sx > W + 4) continue
          const h = Math.min(1, Math.max(0, y / 0.9))
          const depth = 1 - r / ROWS
          const red = Math.round(c0[0] + (c1[0] - c0[0]) * h), grn = Math.round(c0[1] + (c1[1] - c0[1]) * h), blu = Math.round(c0[2] + (c1[2] - c0[2]) * h)
          ctx.fillStyle = `rgba(${red},${grn},${blu},${aBase + 0.7 * depth * (0.35 + 0.65 * h)})`
          const s = 0.8 + 2.1 * depth
          ctx.fillRect(sx - s / 2, sy - s / 2, s, s)
        }
      }
    }
    function loop() {
      if (visible) {
        t += 0.016; sig.current.now = t; mouse.s *= 0.985
        amp += (sig.current.level - amp) * 0.03; heat += (sig.current.warm - heat) * 0.03
        frame()
      }
      raf = requestAnimationFrame(loop)
    }
    const onMove = e => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.s = 1 }
    const onTheme = () => frame()
    window.addEventListener('ef-theme', onTheme)
    const ro = new ResizeObserver(() => { size(); frame() })
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    ro.observe(cv); io.observe(cv)
    size(); frame()
    sig.current.redraw = animate ? null : () => { amp = sig.current.level; heat = sig.current.warm; frame() }
    if (animate) { window.addEventListener('pointermove', onMove); raf = requestAnimationFrame(loop) }
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener('pointermove', onMove); window.removeEventListener('ef-theme', onTheme) }
  }, [])
  return <canvas ref={ref} className={className} aria-hidden="true" />
}
