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
        <h2>Bill photos and PDFs</h2>
        <ul>
          <li>When you let {BRAND} read a bill from a photo or PDF, it is read <b>inside your browser</b>, on your own device. The file, the text read from it and any PDF password are <b>never uploaded or saved</b>. Only the numbers you choose to use (units, dates, amount) are sent, the same as if you had typed them.</li>
          <li>The reading software comes from this site, not from another company, and your browser keeps it for next time.</li>
        </ul>
        <h2>Listen</h2>
        <ul>
          <li>“Listen” uses the voices on your device. Nothing is sent to {BRAND}. {BRAND} picks the clearest voice your device offers; some of these are online voices from the device’s maker (such as Google, Microsoft or Apple), which receive the text of the summary being read. Online voices are marked “online” in the voice list, and you can choose another one there.</li>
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
