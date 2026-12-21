import { useEffect, useState } from 'react'
import Watt from './Watt.jsx'
import { useT } from '../i18n.js'

// Shown while the free server wakes up (see api.js). Polite, not blocking: the page stays usable.
export default function Waking() {
  const t = useT()
  const [on, setOn] = useState(false)
  useEffect(() => {
    const f = e => setOn(!!e.detail)
    window.addEventListener('ef-waking', f)
    return () => window.removeEventListener('ef-waking', f)
  }, [])
  if (!on) return null
  return (
    <div className="waking" role="status" aria-live="polite">
      <Watt mood="think" size={56} />
      <div>
        <b>{t('Waking up the server…')}</b>
        <p className="mute small">{t('This free site sleeps when nobody is using it. It takes about a minute to wake up. Thanks for waiting!')}</p>
        <span className="waking-bar" aria-hidden="true"><i /></span>
      </div>
    </div>
  )
}
