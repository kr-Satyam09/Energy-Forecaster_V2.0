import React from 'react'
import { Footer, PublicNav } from './Landing.jsx'
import { BRAND } from '../brand.js'

export default function Privacy() {
  return (
    <div className="landing">
      <PublicNav />
      <article className="prose rise">
        <h1>Privacy</h1>
        <p className="mute">{BRAND} is a free, non-commercial student portfolio project. There are no payments, no ads and no selling of data.</p>
        <h2>What we store</h2>
        <ul>
          <li><b>Your account:</b> email, display name, and either a scrambled (hashed) password or your Google account ID. If you sign in with Google, we also keep the link to your Google profile photo.</li>
          <li><b>Your forecasts and plans:</b> the building details you entered, the place you chose and the results, so you can see them in your history.</li>
          <li><b>Bills you check:</b> the units, dates and (if you enter it) the amount, so the check appears in your history.</li>
          <li><b>What your meter read:</b> the daily units you enter under “Forecast vs actual”, so you can see how close a forecast was.</li>
          <li><b>Your feedback:</b> ratings and comments you choose to send.</li>
          <li><b>The demo:</b> a temporary account with no email or password. It and everything made in it are deleted when you leave the demo or after 24 hours.</li>
        </ul>
        <h2>How it is used</h2>
        <ul>
          <li>To show you your forecasts and history. Nobody else can see them.</li>
          <li>Meter readings and feedback are used to improve the model <b>only if you tick the box</b> that allows it.</li>
          <li>The site's admin can see totals, feedback (rating, comment and building type) and overall accuracy figures worked out from everyone’s meter readings, but not your email, name, location or individual readings.</li>
          <li>To fetch weather, the place you choose (its coordinates) is sent to Open-Meteo. Nothing else about you is sent to them.</li>
        </ul>
        <h2>Your choices</h2>
        <ul>
          <li>Download all your data from Settings at any time.</li>
          <li>Delete your account from Settings. This removes your account, forecasts, plans and feedback permanently.</li>
        </ul>
        <h2>Cookies</h2>
        <p>We use two cookies that the site needs to work: one keeps you signed in, the other protects your forms from attacks by other websites. There are no tracking or advertising cookies.</p>
      </article>
      <Footer />
    </div>
  )
}
