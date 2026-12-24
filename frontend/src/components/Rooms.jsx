import { useEffect, useMemo, useState } from 'react'
import { fmt } from '../api.js'
import { useT } from '../i18n.js'
import { AreaField, Icon } from './ui.jsx'
import { ROOMSETS, SET_FOR, SIZE, roomsArea } from '../rooms.js'

export { ROOMSETS, SET_FOR, roomsArea }

/*
 "How big is it?" without knowing the floor area: count the rooms.
 Each kind of building has its own rooms with a typical size. The total adds space for walls,
 corridors and stairs, because floor area on a bill or a plan counts those too.
 Sizes are ordinary Indian values, chosen by us and written down in docs/rooms.md; the person can
 say their rooms are smaller or larger, or switch to typing the area if they know it.
 The result is an area in m², the same number the model has always used.
*/
const FT2 = 10.7639

function Counter({ id, label, value, onChange, note }) {
  const t = useT()
  const n = Number(value) || 0
  const big = n >= 20
  const step = big ? 5 : 1
  return (
    <div className="room-row">
      <span className="room-name"><b>{t(label)}</b><small className="mute">{note}</small></span>
      <span className="counter">
        <button type="button" onClick={() => onChange(Math.max(0, n - step))} disabled={n <= 0} aria-label={`${t('Fewer')}: ${t(label)}`}>−</button>
        <input id={`room-${id}`} type="number" inputMode="numeric" min="0" max="5000" value={value ?? 0} aria-label={t(label)}
          onChange={e => onChange(Math.max(0, Math.min(5000, Math.round(Number(e.target.value) || 0))))} />
        <button type="button" onClick={() => onChange(Math.min(5000, n + step))} aria-label={`${t('More')}: ${t(label)}`}>+</button>
      </span>
    </div>
  )
}

/* Count the rooms (default) or type the area. value: { mode, counts, size, area } */
export default function SizeField({ category, value, onChange, idPrefix = 'area' }) {
  const t = useT()
  const hi = t.lang === 'hi'
  const set = SET_FOR[category]
  const s = ROOMSETS[set]
  const v = value || {}
  // homes: people know their rooms; offices, schools and shops: people usually know (or plan) the area
  const mode = s ? (v.mode || (set === 'home' ? 'rooms' : 'area')) : 'area'
  const counts = v.counts && v.set === set ? v.counts : s?.start
  const size = v.size || 'typical'
  const m2 = useMemo(() => (s ? roomsArea(set, counts, size) : 0), [s, set, counts, size])

  // keep the parent's area in step with the rooms
  useEffect(() => {
    if (mode !== 'rooms' || !s) return
    const area = String(Math.round(m2))
    if (v.area !== area || v.set !== set || !v.counts) onChange({ ...v, mode, set, counts, size, area })
  }, [mode, set, m2]) // eslint-disable-line react-hooks/exhaustive-deps

  const up = patch => onChange({ ...v, mode, set, counts, size, ...patch })
  if (!s || mode === 'area') return (
    <div className="size-field">
      {s && <ModeSwitch mode="area" onPick={m => up({ mode: m })} />}
      <AreaField id={idPrefix} label={t('Floor area')} value={v.area || ''} onChange={a => onChange({ ...v, mode: 'area', area: a })}
        placeholder="For example 2500" hint={t('All floors added together.')} helper />
    </div>
  )
  const per = { desk: hi ? 'प्रति डेस्क' : 'each desk', seat: hi ? 'प्रति सीट' : 'each seat', bed: hi ? 'प्रति बेड' : 'each bed' }
  return (
    <div className="size-field">
      <ModeSwitch mode="rooms" onPick={m => up({ mode: m })} />
      <div className="rooms">
        {s.rooms.map(([id, label, a, unit]) => (
          <Counter key={id} id={`${idPrefix}-${id}`} label={label} value={counts?.[id] ?? 0}
            note={`${hi ? 'लगभग' : 'about'} ${fmt(a * SIZE[size] * (unit ? 1 : 1))} m² ${unit ? per[unit] : (hi ? 'हर एक' : 'each')}`}
            onChange={n => up({ counts: { ...counts, [id]: n } })} />))}
      </div>
      <div className="room-size" role="group" aria-label={t('Room sizes')}>
        <span className="mute small">{t('Rooms are mostly')}</span>
        <div className="switch sm">{[['small', 'Smaller'], ['typical', 'Typical'], ['large', 'Larger']].map(([k, l]) =>
          <button key={k} type="button" aria-pressed={size === k} onClick={() => up({ size: k })}>{t(l)}</button>)}</div>
      </div>
      <p className="room-total" aria-live="polite">
        <Icon name="check" size={18} />
        <span>{m2 >= 10
          ? <>{hi ? 'कुल फ़्लोर एरिया लगभग' : 'Floor area about'} <b>{fmt(m2)} m²</b> ({fmt(m2 * FT2)} ft²), {hi ? 'दीवारें, गलियारे और सीढ़ियाँ जोड़कर।' : 'counting walls, corridors and stairs.'}</>
          : t('Add at least one room.')}</span>
      </p>
    </div>
  )
}

function ModeSwitch({ mode, onPick }) {
  const t = useT()
  return (
    <div className="switch size-mode" role="group" aria-label={t('How to give the size')}>
      <button type="button" aria-pressed={mode === 'rooms'} onClick={() => onPick('rooms')}>{t('Count the rooms')}</button>
      <button type="button" aria-pressed={mode === 'area'} onClick={() => onPick('area')}>{t('I know the area')}</button>
    </div>
  )
}
