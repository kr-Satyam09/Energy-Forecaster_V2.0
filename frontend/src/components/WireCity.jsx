import React, { useEffect, useRef } from 'react'
import { isLight, motionOK } from '../prefs.js'

/* A wireframe city block drawn in amber lines, slowly turning. A cyan scan plane
   rises through it, like a meter reading each building in turn. The cursor tilts
   the view. Pure canvas, no 3D library. */
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(42)
const BUILDINGS = []
for (let gx = -3; gx <= 3; gx++) for (let gz = -3; gz <= 3; gz++) {
  if (rnd() < 0.28) continue
  const w = 0.5 + rnd() * 0.35, d = 0.5 + rnd() * 0.35
  const center = 1 - Math.hypot(gx, gz) / 4.5
  BUILDINGS.push({ x: gx * 1.15, z: gz * 1.15, w, d, h: 0.4 + rnd() * 1.4 + center * 2.6 })
}

export default function WireCity({ className }) {
  const ref = useRef(null)
  useEffect(() => {
    const cv = ref.current, ctx = cv.getContext('2d')
    let W = 0, H = 0, raf = 0, t = 0.6, visible = true
    const tilt = { x: 0, y: 0, tx: 0, ty: 0 }
    const animate = motionOK()
    const size = () => {
      const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    function project(x, y, z, a, b) {
      const ca = Math.cos(a), sa = Math.sin(a)
      let X = x * ca - z * sa, Z = x * sa + z * ca
      const cb = Math.cos(b), sb = Math.sin(b)
      const Y = y * cb - Z * sb; Z = y * sb + Z * cb
      const dist = 14 + Z, f = Math.min(W, H) * 1.25
      return [W / 2 + (X / dist) * f, H * 0.6 - (Y / dist) * f, dist]
    }
    function line(p, q, color) { ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke() }
    function frame() {
      ctx.clearRect(0, 0, W, H)
      const light = isLight(), AMB = light ? '184,106,0' : '255,181,71', GRID = light ? 'rgba(120,140,165,.35)' : 'rgba(58,80,110,.35)', SCAN = light ? 'rgba(10,122,131,.95)' : 'rgba(92,225,230,.95)'
      tilt.x += (tilt.tx - tilt.x) * 0.05; tilt.y += (tilt.ty - tilt.y) * 0.05
      const a = t * 0.12 + tilt.x * 0.5, b = 0.42 + tilt.y * 0.15
      const scan = (t * 0.55) % 5.2 - 0.3
      ctx.lineWidth = 1
      for (let i = -5; i <= 5; i++) {                // ground grid
        line(project(i * 1.15, 0, -5.75, a, b), project(i * 1.15, 0, 5.75, a, b), GRID)
        line(project(-5.75, 0, i * 1.15, a, b), project(5.75, 0, i * 1.15, a, b), GRID)
      }
      for (const B of BUILDINGS) {
        const xs = [B.x - B.w / 2, B.x + B.w / 2], zs = [B.z - B.d / 2, B.z + B.d / 2]
        const P = (i, j, y) => project(xs[i], y, zs[j], a, b)
        const lit = scan > 0 && scan < B.h
        const depth = P(0, 0, 0)[2]
        const alpha = Math.max(0.18, Math.min(0.9, 1.35 - (depth - 11) / 7))
        const col = `rgba(${AMB},${alpha})`
        const corners = [[0, 0], [1, 0], [1, 1], [0, 1]]
        for (let k = 0; k < 4; k++) {
          const [i, j] = corners[k], [i2, j2] = corners[(k + 1) % 4]
          line(P(i, j, 0), P(i, j, B.h), col)
          line(P(i, j, B.h), P(i2, j2, B.h), col)
          line(P(i, j, 0), P(i2, j2, 0), `rgba(${AMB},${alpha * 0.5})`)
        }
        for (let y = 0.35; y < B.h - 0.1; y += 0.35) line(P(0, 0, y), P(1, 0, y), `rgba(${AMB},${alpha * 0.28})`)  // floors
        if (lit) {
          ctx.lineWidth = 2
          for (let k = 0; k < 4; k++) { const [i, j] = corners[k], [i2, j2] = corners[(k + 1) % 4]; line(P(i, j, scan), P(i2, j2, scan), SCAN) }
          ctx.lineWidth = 1
        }
      }
    }
    function loop() { if (visible) { t += 0.016; frame() } raf = requestAnimationFrame(loop) }
    const onMove = e => { tilt.tx = e.clientX / window.innerWidth - 0.5; tilt.ty = e.clientY / window.innerHeight - 0.5 }
    const onTheme = () => frame()
    window.addEventListener('ef-theme', onTheme)
    const ro = new ResizeObserver(() => { size(); frame() })
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    ro.observe(cv); io.observe(cv); size(); frame()
    if (animate) { window.addEventListener('pointermove', onMove); raf = requestAnimationFrame(loop) }
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener('pointermove', onMove); window.removeEventListener('ef-theme', onTheme) }
  }, [])
  return <canvas ref={ref} className={className} aria-hidden="true" />
}
