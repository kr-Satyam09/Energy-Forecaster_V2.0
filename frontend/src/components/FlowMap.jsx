import React, { useEffect, useMemo, useRef } from 'react'
import { motionOK } from '../prefs.js'

/* The node map: inputs flow into "level" and "weather & weekday", which combine
   into the forecast. Glowing pulses travel along the wires.
   stage (optional) lights the map step by step while a forecast is being worked out:
   0 = inputs, 1 = model, 2 = forecast ready. */
const IN = { x: 12, w: 168, h: 58 }, MID = { x: 270, w: 200 }, OUT = { x: 540, y: 96, w: 196, h: 200 }

function curve(a, b) { const m = (a.x + b.x) / 2; return `M${a.x},${a.y} C${m},${a.y} ${m},${b.y} ${b.x},${b.y}` }

export default function FlowMap({ inputs, bill = false, level, outTitle = 'Daily forecast', outSub = '', chart, stage = null, label }) {
  const svg = useRef(null), pulseRefs = useRef([]), paths = useRef([])
  const rows = inputs.map((n, i) => ({ ...n, y: 22 + i * 78 }))
  const mids = [{ id: 'level', y: 86 }, { id: 'shape', y: 212 }]

  const wires = useMemo(() => {
    const p = {}
    rows.forEach(n => (p[n.id] = { x: IN.x + IN.w, y: n.y + IN.h / 2 }))
    const to = (mid, dy) => ({ x: MID.x, y: mids[mid].y + 36 + dy })
    const list = []
    rows.forEach(n => {
      if (n.feeds === 'level' || n.feeds === 'both') list.push({ d: curve(p[n.id], to(0, n.feeds === 'both' ? -14 : n.optional ? 14 : 0)), group: 0, optional: n.optional })
      if (n.feeds === 'shape' || n.feeds === 'both') list.push({ d: curve(p[n.id], to(1, n.feeds === 'both' ? -14 : 8)), group: 0 })
    })
    list.push({ d: curve({ x: MID.x + MID.w, y: mids[0].y + 36 }, { x: OUT.x, y: OUT.y + 60 }), group: 1, out: true })
    list.push({ d: curve({ x: MID.x + MID.w, y: mids[1].y + 36 }, { x: OUT.x, y: OUT.y + 130 }), group: 1, out: true })
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputs.length])

  const lit = g => stage === null || stage >= g
  const live = w => (!w.optional || bill) && (stage === null ? true : w.group === Math.min(stage, 1))

  useEffect(() => {
    const els = paths.current.filter(Boolean)
    const lens = els.map(e => e.getTotalLength())
    const state = wires.map((_, i) => ({ t: (i * 0.19) % 1 }))
    let raf = 0
    const place = () => {
      wires.forEach((w, i) => {
        const g = pulseRefs.current[i]; if (!g || !els[i]) return
        const show = live(w)
        g.style.opacity = show ? 1 : 0
        const pt = els[i].getPointAtLength(state[i].t * lens[i])
        g.setAttribute('transform', `translate(${pt.x},${pt.y})`)
      })
    }
    const loop = () => { state.forEach((s, i) => (s.t = (s.t + (wires[i].out ? 0.0055 : 0.007)) % 1)); place(); raf = requestAnimationFrame(loop) }
    place()
    if (motionOK()) raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wires, bill, stage])

  // forecast mini-chart
  const cx0 = OUT.x + 16, cx1 = OUT.x + OUT.w - 16, cy0 = OUT.y + 72, cy1 = OUT.y + OUT.h - 30
  let band = '', line = '', dots = []
  if (chart) {
    const max = Math.max(...chart.values.map(v => v * chart.hi)) * 1.05
    const X = i => cx0 + i * (cx1 - cx0) / (chart.values.length - 1)
    const Y = v => cy1 - (v / max) * (cy1 - cy0)
    const hi = chart.values.map((v, i) => `${X(i)},${Y(v * chart.hi)}`), lo = chart.values.map((v, i) => `${X(i)},${Y(v * chart.lo)}`).reverse()
    band = `M${hi.join(' L')} L${lo.join(' L')}Z`
    dots = chart.values.map((v, i) => [X(i), Y(v)])
    line = 'M' + dots.map(p => p.join(',')).join(' L')
  }

  const nodeCls = (on, color) => ({ fill: 'var(--panel)', stroke: on ? color : 'var(--line2)', strokeWidth: 1.5, transition: 'stroke .4s' })

  return (
    <div className="flowwrap">
      <svg ref={svg} viewBox={`0 0 750 ${Math.max(400, 22 + rows.length * 78)}`} role="img" aria-label={label} className="flowsvg">
        <g>{wires.map((w, i) => (
          <path key={i} ref={el => (paths.current[i] = el)} d={w.d} fill="none" strokeWidth="2"
            stroke={w.optional && !bill ? 'var(--line)' : w.out ? (lit(2) ? 'var(--wire-out)' : 'var(--line)') : lit(0) ? 'var(--wire-on)' : 'var(--line)'}
            strokeDasharray={w.optional && !bill ? '5 6' : undefined} />
        ))}</g>
        <g>{wires.map((w, i) => (
          <g key={i} ref={el => (pulseRefs.current[i] = el)} style={{ opacity: 0 }}>
            <circle r="10" fill={w.out ? 'rgba(92,225,230,.16)' : 'rgba(255,181,71,.16)'} />
            <circle r="3.4" fill={w.out ? '#5CE1E6' : '#FFB547'} />
          </g>
        ))}</g>
        {rows.map(n => {
          const on = lit(0) && (!n.optional || bill)
          return (
            <g key={n.id} style={{ opacity: n.optional && !bill ? 0.55 : 1, transition: 'opacity .4s' }}>
              <rect x={IN.x} y={n.y} width={IN.w} height={IN.h} rx="10" style={nodeCls(on, 'var(--amber)')} strokeDasharray={n.optional && !bill ? '5 5' : undefined} />
              <text x={IN.x + 14} y={n.y + 22} className="fm-label">{n.label}</text>
              <text x={IN.x + 14} y={n.y + 44} className="fm-value">{n.value}</text>
              <circle cx={IN.x + IN.w} cy={n.y + IN.h / 2} r="4" fill={on ? '#FFB547' : 'var(--line2)'} />
            </g>
          )
        })}
        {[{ y: mids[0].y, t: level.title, s: level.sub }, { y: mids[1].y, t: 'Weather and weekday', s: 'How each day moves around it' }].map((m, i) => (
          <g key={i}>
            <rect x={MID.x} y={m.y} width={MID.w} height="72" rx="6" style={nodeCls(lit(1), 'var(--amber)')} />
            <text x={MID.x + 16} y={m.y + 28} className="fm-title">{m.t}</text>
            <text x={MID.x + 16} y={m.y + 52} className="fm-label">{m.s}</text>
          </g>
        ))}
        <g>
          <rect x={OUT.x} y={OUT.y} width={OUT.w} height={OUT.h} rx="14" style={nodeCls(lit(2), 'var(--cyan)')} />
          <text x={OUT.x + 16} y={OUT.y + 28} className="fm-title">{outTitle}</text>
          <text x={OUT.x + 16} y={OUT.y + 52} className="fm-label">{outSub}</text>
          {chart && <g style={{ opacity: lit(2) ? 1 : 0.15, transition: 'opacity .5s' }}>
            <path d={band} fill="rgba(92,225,230,.16)" style={{ transition: 'd .6s var(--ease)' }} />
            <path d={line} fill="none" stroke="#5CE1E6" strokeWidth="2.5" strokeLinejoin="round" style={{ transition: 'd .6s var(--ease)' }} />
            {dots.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill="#5CE1E6" style={{ transition: 'cy .6s var(--ease)' }} />)}
            {chart.labels && chart.labels.map((d, i) => <text key={i} x={cx0 + i * (cx1 - cx0) / (chart.labels.length - 1)} y={OUT.y + OUT.h - 12} textAnchor="middle" className="fm-label">{d}</text>)}
          </g>}
        </g>
      </svg>
    </div>
  )
}
