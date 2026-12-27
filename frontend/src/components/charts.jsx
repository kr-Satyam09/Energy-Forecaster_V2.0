import React, { useLayoutEffect, useRef, useState } from 'react'

/*
 Small, dependency-free charts for the "How the model was built" page: a line chart, a bar chart and
 a heatmap. Rules (see the dataviz method): one y-axis, 2px lines, rounded bar ends on the baseline,
 2px gaps, recessive grid, a hover tooltip on every chart, direct labels for up to four lines, and a
 "Show the numbers" table under each chart so nothing depends on colour alone.
 Series colours come from CSS (--s1, --s2, --s3: validated for colour-blind readers, dark and light).
*/
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)']
const PAD = { l: 46, r: 16, t: 14, b: 34 }

function useWidth(min = 280) {
  const ref = useRef(null)
  const [w, setW] = useState(640)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const on = () => setW(Math.max(min, Math.round(el.getBoundingClientRect().width)))
    on()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(on) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [min])
  return [ref, w]
}

function niceTicks(lo, hi, n = 4) {
  if (!(hi > lo)) return [lo]
  const step0 = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step0))
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0)
  const out = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10))
  return out
}

function Tip({ x, y, w, children }) {
  const left = Math.min(Math.max(x + 12, 4), w - 190)
  return <div className="viz-tip" style={{ left, top: Math.max(0, y - 10) }} role="status">{children}</div>
}

/* Lines over a shared x. series: [{ name, values: [number|null] }]; bands: [[i0, i1]] shaded x ranges. */
export function LineChart({ x, series, yFormat = v => v, xFormat = v => v, height = 240, yMin = null, yMax = null, bands = [], refY = null, refLabel = '', label }) {
  const [box, w] = useWidth()
  const [hover, setHover] = useState(null)
  const all = series.flatMap(s => s.values).filter(v => v != null)
  const lo = yMin ?? Math.min(0, ...all), hi = yMax ?? Math.max(...all, refY ?? -Infinity) * 1.05
  const W = w, H = height, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b
  const xs = i => PAD.l + (x.length === 1 ? iw / 2 : (i * iw) / (x.length - 1))
  const ys = v => PAD.t + ih - ((v - lo) / (hi - lo || 1)) * ih
  const ticks = niceTicks(lo, hi)
  const every = Math.max(1, Math.ceil(x.length / Math.max(2, Math.floor(iw / 70))))
  const path = vals => vals.map((v, i) => (v == null ? null : [xs(i), ys(v)])).reduce((acc, p, i, arr) => {
    if (!p) return acc
    return acc + (i === 0 || !arr[i - 1] ? `M${p[0].toFixed(1)},${p[1].toFixed(1)}` : `L${p[0].toFixed(1)},${p[1].toFixed(1)}`)
  }, '')
  const move = e => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(((px - PAD.l) / iw) * (x.length - 1))
    setHover(i >= 0 && i < x.length ? i : null)
  }
  const ends = series.length <= 4 ? series.map((s, k) => {
    const i = s.values.map((v, j) => (v == null ? -1 : j)).filter(j => j >= 0).pop()
    return i == null ? null : { k, y: ys(s.values[i]), name: s.name }
  }).filter(Boolean).sort((a, b) => a.y - b.y) : []
  for (let j = 1; j < ends.length; j++) if (ends[j].y - ends[j - 1].y < 13) ends[j].y = ends[j - 1].y + 13   // keep end labels apart
  return (
    <div className="viz" ref={box}>
      <svg width={W} height={H} role="img" aria-label={label} onMouseMove={move} onMouseLeave={() => setHover(null)}>
        {bands.map(([a, b], i) => <rect key={i} className="viz-band" x={xs(a)} y={PAD.t} width={Math.max(1, xs(b) - xs(a))} height={ih} />)}
        {ticks.map(t => <g key={t}><line className="viz-grid" x1={PAD.l} x2={W - PAD.r} y1={ys(t)} y2={ys(t)} /><text className="viz-ax" x={PAD.l - 6} y={ys(t) + 4} textAnchor="end">{yFormat(t)}</text></g>)}
        {x.map((v, i) => (i % every === 0 ? <text key={i} className="viz-ax" x={xs(i)} y={H - 12} textAnchor="middle">{xFormat(v)}</text> : null))}
        {refY != null && <g><line className="viz-ref" x1={PAD.l} x2={W - PAD.r} y1={ys(refY)} y2={ys(refY)} /><text className="viz-ax" x={PAD.l + 4} y={ys(refY) - 5} textAnchor="start">{refLabel}</text></g>}
        {series.map((s, k) => <path key={s.name} d={path(s.values)} className="viz-line" style={{ stroke: s.color || SERIES[k] }} />)}
        {hover != null && <g>
          <line className="viz-cross" x1={xs(hover)} x2={xs(hover)} y1={PAD.t} y2={PAD.t + ih} />
          {series.map((s, k) => (s.values[hover] == null ? null : <circle key={k} cx={xs(hover)} cy={ys(s.values[hover])} r="4.5" className="viz-dot" style={{ fill: s.color || SERIES[k] }} />))}
        </g>}
        {series.length > 1 && ends.map(e => <text key={e.k} className="viz-end" x={W - PAD.r + 2} y={e.y + 4} textAnchor="end" dy="-8">{e.name}</text>)}
      </svg>
      {hover != null && <Tip x={(xs(hover) / W) * w} y={PAD.t} w={w}>
        <b>{xFormat(x[hover])}</b>
        {series.map((s, k) => <span key={k}><i style={{ background: s.color || SERIES[k] }} />{s.name}: {s.values[hover] == null ? '—' : yFormat(s.values[hover])}</span>)}
      </Tip>}
    </div>
  )
}

/* Vertical bars, one or more series side by side per category. */
export function BarChart({ categories, series, yFormat = v => v, height = 230, refY = null, refLabel = '', label, yMax = null }) {
  const [box, w] = useWidth()
  const [hover, setHover] = useState(null)
  const all = series.flatMap(s => s.values).filter(v => v != null)
  const hi = yMax ?? Math.max(...all, refY ?? 0) * 1.08, lo = 0
  const W = w, H = height, iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b
  const band = iw / categories.length, gap = 2
  const bw = Math.max(2, (band * 0.78 - gap * (series.length - 1)) / series.length)
  const ys = v => PAD.t + ih - ((v - lo) / (hi - lo || 1)) * ih
  const ticks = niceTicks(lo, hi)
  const every = Math.max(1, Math.ceil(categories.length / Math.max(2, Math.floor(iw / 56))))
  return (
    <div className="viz" ref={box}>
      <svg width={W} height={H} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map(t => <g key={t}><line className="viz-grid" x1={PAD.l} x2={W - PAD.r} y1={ys(t)} y2={ys(t)} /><text className="viz-ax" x={PAD.l - 6} y={ys(t) + 4} textAnchor="end">{yFormat(t)}</text></g>)}
        {categories.map((c, i) => {
          const x0 = PAD.l + i * band + band * 0.11
          return <g key={i}>
            {series.map((s, k) => {
              const v = s.values[i]
              if (v == null) return null
              const h = Math.max(1, ys(lo) - ys(v)), x = x0 + k * (bw + gap)
              const r = Math.min(4, bw / 2, h)
              return <path key={k} className={'viz-bar' + (hover && hover.i === i && hover.k === k ? ' on' : '')} style={{ fill: s.color || SERIES[k] }}
                d={`M${x},${ys(lo)} V${ys(v) + r} Q${x},${ys(v)} ${x + r},${ys(v)} H${x + bw - r} Q${x + bw},${ys(v)} ${x + bw},${ys(v) + r} V${ys(lo)} Z`}
                onMouseEnter={() => setHover({ i, k, x: x + bw / 2, y: ys(v) })} />
            })}
            {i % every === 0 && <text className="viz-ax" x={x0 + (series.length * (bw + gap)) / 2} y={H - 12} textAnchor="middle">{c}</text>}
            <rect className="viz-hit" x={PAD.l + i * band} y={PAD.t} width={band} height={ih} onMouseEnter={() => setHover({ i, k: 0, x: x0 + bw / 2, y: PAD.t + 10 })} />
          </g>
        })}
        {refY != null && <g><line className="viz-ref" x1={PAD.l} x2={W - PAD.r} y1={ys(refY)} y2={ys(refY)} /><text className="viz-ax" x={W - PAD.r} y={ys(refY) - 5} textAnchor="end">{refLabel}</text></g>}
      </svg>
      {hover && <Tip x={(hover.x / W) * w} y={hover.y} w={w}>
        <b>{categories[hover.i]}</b>
        {series.map((s, k) => <span key={k}><i style={{ background: s.color || SERIES[k] }} />{series.length > 1 ? `${s.name}: ` : ''}{s.values[hover.i] == null ? '—' : yFormat(s.values[hover.i])}</span>)}
      </Tip>}
    </div>
  )
}

/* Correlations: blue for "move together", orange for "move apart", grey for none. */
export function Heatmap({ names, matrix, labels = names, label }) {
  const [box, w] = useWidth()
  const [hover, setHover] = useState(null)
  const n = names.length, left = 132, top = 8
  const cell = Math.max(14, Math.min(38, Math.floor((w - left - 8) / n)))
  const H = top + cell * n + 8
  const fill = r => (r >= 0 ? `color-mix(in oklab, var(--s1) ${Math.round(Math.abs(r) * 100)}%, var(--viz-mid))`
    : `color-mix(in oklab, var(--s2) ${Math.round(Math.abs(r) * 100)}%, var(--viz-mid))`)
  return (
    <div className="viz" ref={box}>
      <svg width={w} height={H} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {labels.map((l, i) => <text key={i} className="viz-ax" x={left - 6} y={top + i * cell + cell / 2 + 4} textAnchor="end">{l}</text>)}
        {matrix.map((row, i) => row.map((r, j) => (
          <rect key={`${i}-${j}`} x={left + j * cell} y={top + i * cell} width={cell - 2} height={cell - 2} rx="3" style={{ fill: fill(r) }}
            className={hover && hover.i === i && hover.j === j ? 'viz-cell on' : 'viz-cell'} onMouseEnter={() => setHover({ i, j })} />)))}
      </svg>
      {hover && <Tip x={left + hover.j * cell} y={top + hover.i * cell} w={w}><b>{labels[hover.i]} × {labels[hover.j]}</b><span>r = {matrix[hover.i][hover.j].toFixed(2)}</span></Tip>}
      <div className="viz-scale" aria-hidden="true"><span>−1 move apart</span><i /><span>0</span><i className="pos" /><span>+1 move together</span></div>
    </div>
  )
}

export function Legend({ items }) {
  return <ul className="viz-legend">{items.map((it, k) => <li key={it}><i style={{ background: SERIES[k] }} />{it}</li>)}</ul>
}

export function Numbers({ head, rows, caption = 'Show the numbers' }) {
  return (
    <details className="viz-table"><summary>{caption}</summary>
      <div className="table-wrap"><table><thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c ?? '—'}</td>))}</tr>)}</tbody></table></div>
    </details>
  )
}
