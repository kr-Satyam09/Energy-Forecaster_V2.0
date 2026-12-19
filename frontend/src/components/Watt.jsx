import React from 'react'

/* Watt, the lightbulb. Purely decorative (aria-hidden): every message he reacts to is
   also written in text for screen readers and calm mode.
   mood: idle | look | happy | cover | peek | sad | cheer | hot | think
   lookX: -1 (left) .. 1 (right) */
const MOUTH = {
  idle: 'M51 73 Q60 78 69 73',
  look: 'M52 74 Q60 77 68 74',
  happy: 'M48 71 Q60 84 72 71',
  cover: 'M55 75 Q60 79 65 75',
  peek: 'M53 75 Q60 78 67 75',
  sad: 'M50 79 Q60 70 70 79',
  cheer: 'M46 70 Q60 88 74 70 Z',
  hot: 'M50 75 Q55 72 60 75 Q65 78 70 75',
  think: 'M53 75 L67 73',
}

export default function Watt({ mood = 'idle', lookX = 0, size = 120, className = '' }) {
  const dx = Math.max(-1, Math.min(1, lookX)) * 3.5
  const dy = mood === 'look' || mood === 'happy' ? 2 : mood === 'sad' ? 3 : mood === 'think' ? -2 : 0
  const dxx = mood === 'think' ? 3 : dx
  const covering = mood === 'cover' || mood === 'peek'
  return (
    <svg className={`watt watt-${mood} ${className}`} width={size} height={size * 1.25} viewBox="0 0 120 150" aria-hidden="true">
      <defs>
        <radialGradient id="watt-halo"><stop offset="0" stopColor="#FFB547" stopOpacity=".55" /><stop offset="1" stopColor="#FFB547" stopOpacity="0" /></radialGradient>
        <linearGradient id="watt-metal" x1="0" x2="1"><stop offset="0" stopColor="#8C6A3A" /><stop offset=".5" stopColor="#E8C27A" /><stop offset="1" stopColor="#8C6A3A" /></linearGradient>
      </defs>
      <circle className="watt-halo" cx="60" cy="56" r="58" fill="url(#watt-halo)" />
      {mood === 'cheer' && <g className="watt-rays" stroke="#FFB547" strokeWidth="3" strokeLinecap="round">
        {[0, 45, 90, 135, 180, 225, 270, 315].map(a => <line key={a} x1="60" y1="6" x2="60" y2="0" transform={`rotate(${a} 60 56)`} />)}
      </g>}
      <g className="watt-body">
        {/* glass */}
        <path className="watt-glass" d="M60 14 C83 14 99 31 99 53 C99 69 90 79 82 87 C78 91 77 95 77 100 L43 100 C43 95 42 91 38 87 C30 79 21 69 21 53 C21 31 37 14 60 14 Z" />
        <path d="M42 30 C36 36 34 42 34 50" stroke="rgba(255,255,255,.55)" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        {/* filament */}
        <path className="watt-filament" d="M52 100 L52 90 Q56 84 60 90 Q64 84 68 90 L68 100" fill="none" strokeWidth="2" />
        {/* base */}
        <rect x="43" y="100" width="34" height="8" rx="3" fill="url(#watt-metal)" />
        <rect x="45" y="108" width="30" height="7" rx="3" fill="url(#watt-metal)" />
        <rect x="47" y="115" width="26" height="7" rx="3" fill="url(#watt-metal)" />
        <path d="M53 122 Q60 130 67 122 Z" fill="#6B5530" />
        {/* face */}
        <g className="watt-eyes" style={{ transform: `translate(${dxx}px, ${dy}px)` }}>
          {mood === 'happy' || mood === 'cheer' ? <>
            <path d="M42 52 Q48 45 54 52" className="watt-line" /><path d="M66 52 Q72 45 78 52" className="watt-line" />
          </> : mood === 'sad' ? <>
            <path d="M42 50 Q48 54 54 50" className="watt-line" /><path d="M66 50 Q72 54 78 50" className="watt-line" />
            <path className="watt-tear" d="M76 56 Q79 62 76 64 Q73 62 76 56 Z" fill="#5CE1E6" />
          </> : mood === 'hot' ? <>
            <path d="M42 52 L54 52" className="watt-line" /><path d="M66 52 L78 52" className="watt-line" />
            <path className="watt-sweat" d="M86 34 Q90 41 86 44 Q82 41 86 34 Z" fill="#5CE1E6" />
          </> : <g className="watt-blink">
            <ellipse cx="48" cy="52" rx="5.5" ry="6.5" fill="#0B1220" /><ellipse cx="72" cy="52" rx="5.5" ry="6.5" fill="#0B1220" />
            <circle cx="50" cy="49.5" r="1.8" fill="#fff" /><circle cx="74" cy="49.5" r="1.8" fill="#fff" />
          </g>}
        </g>
        <ellipse cx="40" cy="64" rx="5" ry="3" fill={mood === 'hot' ? '#FF5C5C' : '#FF8FA3'} opacity={mood === 'happy' || mood === 'cheer' || mood === 'hot' ? 0.75 : 0.3} />
        <ellipse cx="80" cy="64" rx="5" ry="3" fill={mood === 'hot' ? '#FF5C5C' : '#FF8FA3'} opacity={mood === 'happy' || mood === 'cheer' || mood === 'hot' ? 0.75 : 0.3} />
        <path className="watt-mouth" d={MOUTH[mood] || MOUTH.idle} fill={mood === 'cheer' ? '#0B1220' : 'none'} stroke="#0B1220" strokeWidth="2.6" strokeLinecap="round" />
        {/* hands: rest at the sides, slide up over the eyes for the password */}
        <g className="watt-hand l" style={{ transform: covering ? `translate(26px, ${mood === 'peek' ? -18 : -26}px)` : 'none' }}>
          <circle cx="20" cy="78" r="8" className="watt-hand-c" />
        </g>
        <g className={'watt-hand r' + (mood === 'hot' ? ' fan' : '')} style={{ transform: covering ? `translate(-26px, ${mood === 'peek' ? -30 : -26}px)` : mood === 'hot' ? 'translate(-4px, -34px)' : mood === 'think' ? 'translate(-30px, 4px)' : 'none' }}>
          <circle cx="100" cy="78" r="8" className="watt-hand-c" />
        </g>
      </g>
    </svg>
  )
}
