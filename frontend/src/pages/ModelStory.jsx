import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, fmt } from '../api.js'
import { BarChart, Heatmap, Legend, LineChart, Numbers, SERIES } from '../components/charts.jsx'
import { Footer, PublicNav } from './Landing.jsx'
import { BRAND } from '../brand.js'

/*
 "How the model was built": university problem statement #23 (an end-to-end regression system on
 institutional energy data) done on the IIIT-Delhi campus, step by step, with the honest results.
 Every number and chart comes from models/campus_report.json, written by ml/campus/analyse_campus.py.
*/
const TYPE_NAME = { academic: 'Academic', library: 'Library', dining: 'Dining hall', facilities: 'Facilities', hostel: 'Hostels' }
const FEATURE = {
  hour_sin: 'time of day (sin)', hour_cos: 'time of day (cos)', weekend: 'weekend', working_day: 'working day',
  high_activity: 'academic activity', people_ratio: 'students present', temp_mean: 'temperature (mean)',
  temp_max: 'temperature (max)', dew_mean: 'humidity (dew point)', cdd: 'cooling degree-days',
  month_sin: 'season (sin)', month_cos: 'season (cos)', kwh_n: 'electricity used',
}
const pct = v => `${fmt(v, 1)}%`
const DAILY_NAME = { 'With students present': 'Model without recent use, with students present', 'Without students present': 'Model without recent use, without students present' }
const mon = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })

function Chips({ options, value, onChange, label }) {
  return <div className="chips" role="group" aria-label={label}>
    {options.map(([k, name]) => <button key={k} type="button" className="chip" aria-pressed={value === k} onClick={() => onChange(k)}>{name}</button>)}
  </div>
}

function Section({ n, title, children, id }) {
  return <section className="ms-sec" id={id} aria-labelledby={`ms-${n}`}><h2 id={`ms-${n}`}><span className="ms-n">{n}</span>{title}</h2>{children}</section>
}

function ResultsTable({ rows, best }) {
  const max = Math.max(...rows.map(([, s]) => s.wape))
  return (
    <div className="table-wrap"><table className="ms-results">
      <thead><tr><th scope="col">Method</th><th scope="col">Error (WAPE)</th><th scope="col">MAE (kWh)</th><th scope="col">R²</th></tr></thead>
      <tbody>{rows.map(([name, s]) => (
        <tr key={name} className={(/baseline|like a bill/i.test(name) ? 'base ' : '') + (name === best ? 'best' : '')}>
          <th scope="row">{name}</th>
          <td><span className="ms-bar" style={{ width: `${(s.wape / max) * 100}%` }} aria-hidden="true" /><b>{pct(s.wape)}</b></td>
          <td>{fmt(s.mae, 1)}</td><td>{s.r2.toFixed(2)}</td>
        </tr>))}</tbody>
    </table></div>
  )
}

export default function ModelStory() {
  const [r, setR] = useState(null)
  const [err, setErr] = useState('')
  const [bld, setBld] = useState('Academic')
  const [typ, setTyp] = useState('academic')
  useEffect(() => {
    document.title = `How the model was built · ${BRAND}`
    api('/api/campus-report').then(setR).catch(e => setErr(e.message || 'The report could not be loaded.'))
  }, [])

  const weekly = r?.eda.weekly[bld] || []
  const bands = useMemo(() => {                   // shaded runs of term weeks
    const out = []; let a = null
    weekly.forEach((w, i) => { if (w.term >= 0.5 && a == null) a = i; if ((w.term < 0.5 || i === weekly.length - 1) && a != null) { out.push([a, i]); a = null } })
    return out
  }, [weekly])

  if (err) return <div className="landing"><PublicNav /><article className="prose"><h1>How the model was built</h1><p className="err" role="alert">{err}</p></article><Footer /></div>
  if (!r) return <div className="landing"><PublicNav /><article className="prose"><h1>How the model was built</h1><p className="mute" role="status">Loading the analysis…</p></article><Footer /></div>

  const H = r.results.hourly, D = r.results.daily, A = r.results.app_method
  const hourlyRows = Object.entries(H).sort((a, b) => a[1].wape - b[1].wape)
  const bestHourly = hourlyRows[0][0]
  const relTypes = ['academic', 'hostel', 'dining']
  const rel = r.eda.relationships
  const fwd = r.selection.forward, bwd = r.selection.backward
  const nUnits = fwd.length
  const bwdByCount = Array(nUnits).fill(null)
  bwd.forEach((s, j) => { bwdByCount[nUnits - 1 - j] = s.wape })
  const removed = bwd.slice(1).map(x => x.removed)
  const lastKept = fwd.map(x => x.added).find(u => !removed.includes(u))
  const longest = [lastKept, ...removed.slice(-3).reverse()]                 // the features backward selection held on to
  const lobo = r.leave_one_building_out
  const lb = Object.keys(lobo)
  const rangesB = Object.keys(r.ranges.by_building)
  const fx = r.factors
  const hist = r.eda.histogram
  const histTotal = (hist.counts[typ] || []).reduce((a, b) => a + b, 0) || 1
  const clean = r.data.cleaning
  const appWithout = A["Last 4 weeks' average day (like a bill)"].wape, appWith = A["Last 4 weeks x students present (the app's method)"].wape

  return (
    <div className="landing">
      <PublicNav />
      <article className="ms rise">
        <header className="ms-head">
          <p className="mute">University problem statement #23, done on real campus data</p>
          <h1>How the model was built</h1>
          <p className="ms-lede">The task: an end-to-end machine-learning system that predicts a building’s electricity from the time of day, the students present, the temperature and appliance use. Here is every step on {fmt(r.data.hours)} hours of real readings from the IIIT-Delhi campus, with the results as they came out, including the places where the simple method won.</p>
          <div className="ms-stats">
            <div><b>{pct(appWithout)} → {pct(appWith)}</b><span>daily error with a bill, before and after adding students present</span></div>
            <div><b>{r.data.buildings.length}</b><span>campus buildings, {r.data.train[0].slice(0, 4)}–{r.data.test[1].slice(0, 4)}</span></div>
            <div><b>{pct(r.ranges.calibrated_inside_pct)}</b><span>of real hours inside the 80% range after calibration (target 80%)</span></div>
          </div>
        </header>

        <Section n="1" title="The data">
          <p><b>Source:</b> <a href={r.data.source_url}>{r.data.source}</a>. Seven buildings measured every minute, with the number of people connected to each building’s Wi-Fi every 10 minutes (our “students present”), the academic calendar (working days, high or low academic activity) and Delhi’s daily weather.</p>
          <ul>
            <li><b>Time of day</b> and day of the week: from the timestamps.</li>
            <li><b>Students present:</b> people counted by Wi-Fi in each hour, as a share of the building’s busiest hours (the 95th percentile).</li>
            <li><b>Temperature:</b> daily mean and maximum, humidity (dew point), and cooling degree-days above 24 °C.</li>
            <li><b>Appliance use</b> is not measured in this dataset. The app covers it separately, in the appliance planner.</li>
          </ul>
          <p className="mute small">The raw files are not published here (the dataset shows no licence for sharing). Only the summaries on this page are.</p>
        </Section>

        <Section n="2" title="Cleaning">
          <p>Hours count only when at least 30 of the 60 minutes were measured, and when the people count exists for that hour. Meter glitches (more than five interquartile ranges above the upper quartile) and zero readings (a dead meter, not an empty building) are removed. The lecture building’s meter read almost always zero, so it was left out ({fmt(r.data.dropped_buildings.Lecture || 0)} usable hours).</p>
          <Numbers caption="Show the cleaning, building by building" head={['Building', 'Hours measured', 'With a people count', 'Spikes removed', 'Zero hours removed', 'Kept']}
            rows={Object.entries(clean).map(([b, c]) => [b, fmt(c.hours_measured), fmt(c.with_people_count), fmt(c.spikes_removed), fmt(c.zero_hours_removed), fmt(c.with_calendar_and_weather)])} />
        </Section>

        <Section n="3" title="Normalisation">
          <p>A hostel uses ten times what the facilities building does, so each building’s use is divided by its own typical hour (so 1.0 means “a normal hour for this building”). That lets one model learn from all six. Students present is a share of each building’s busiest presence. For PCA and linear regression every feature is also standardised (mean 0, spread 1). All of these were learned from the training years only, so nothing leaks in from the test period.</p>
        </Section>

        <Section n="4" title="Looking at the data (EDA)">
          <h3>Use and presence, week by week</h3>
          <Chips label="Building" value={bld} onChange={setBld} options={Object.keys(r.eda.weekly).map(b => [b, b])} />
          <p className="mute small">Shaded: weeks of high academic activity (term). One chart per measure, on the same weeks.</p>
          <LineChart label={`Average daily electricity, ${bld}, week by week`} x={weekly.map(w => w.week)} xFormat={mon} bands={bands}
            series={[{ name: 'kWh a day', values: weekly.map(w => w.kwh), color: SERIES[0] }]} yFormat={v => fmt(v)} height={200} />
          <LineChart label={`People present, ${bld}, week by week`} x={weekly.map(w => w.week)} xFormat={mon} bands={bands}
            series={[{ name: 'people', values: weekly.map(w => w.people), color: SERIES[2] }]} yFormat={v => fmt(v)} height={150} />
          <p>Electricity follows the term: it drops in the semester breaks, when presence drops. In summer the academic building stays close to its term-time use even with about a quarter fewer people: that is air conditioning.</p>

          <h3>How each hour is spread out (histogram)</h3>
          <Chips label="Building type" value={typ} onChange={setTyp} options={Object.keys(hist.counts).map(k => [k, TYPE_NAME[k]])} />
          <BarChart label={`Share of hours by use, ${TYPE_NAME[typ]}`} categories={hist.bins.slice(0, -1).map(b => b.toFixed(1))}
            series={[{ name: 'share of hours', values: (hist.counts[typ] || []).map(c => (c / histTotal) * 100) }]} yFormat={v => `${fmt(v, 1)}%`} height={190} />
          <p className="mute small">Across: use in an hour, as a multiple of the building’s typical hour. Two humps, quiet hours (nights) and busy hours (days): the time of day showing through.</p>

          <h3>Time of day: term working days against days off</h3>
          <LineChart label={`Average use by hour, ${TYPE_NAME[typ]}`} x={[...Array(24).keys()]} xFormat={h => `${h}:00`}
            series={[{ name: 'Term working days', values: r.eda.hour_profile[typ].term_working }, { name: 'Days off', values: r.eda.hour_profile[typ].off_days }]}
            yFormat={v => `${fmt(v, 1)}×`} height={200} />
          <Legend items={['Term working days', 'Days off']} />

          <h3>Use against students present, and against temperature</h3>
          <div className="ms-two">
            <div>
              <LineChart label="Use against students present" x={rel.people_bins} xFormat={v => `${Math.round(v * 100)}%`}
                series={relTypes.map(t => ({ name: TYPE_NAME[t], values: rel.people[t] }))} yFormat={v => `${fmt(v, 1)}×`} height={210} />
              <p className="mute small">Across: students present (share of the busiest hours).</p>
            </div>
            <div>
              <LineChart label="Use against temperature" x={rel.temp_bins} xFormat={v => `${v}°`}
                series={relTypes.map(t => ({ name: TYPE_NAME[t], values: rel.temp[t] }))} yFormat={v => `${fmt(v, 1)}×`} height={210} />
              <p className="mute small">Across: the day’s mean temperature (°C).</p>
            </div>
          </div>
          <Legend items={relTypes.map(t => TYPE_NAME[t])} />
          <Numbers head={['Students present', ...relTypes.map(t => TYPE_NAME[t])]} rows={rel.people_bins.map((b, i) => [`${Math.round(b * 100)}%`, ...relTypes.map(t => (rel.people[t][i] == null ? null : `${rel.people[t][i].toFixed(2)}×`))])} />

          <h3>Which features move together (correlation heatmap)</h3>
          <p className="mute small">Columns are in the same order as the rows. Point at a square to see the pair.</p>
          <Heatmap label="Correlation between every pair of features" names={r.eda.correlation.names} labels={r.eda.correlation.names.map(n => FEATURE[n] || n)} matrix={r.eda.correlation.matrix} />
          <p>The bottom row is what matters: students present has the strongest straight-line link with electricity used. Mean and maximum temperature move almost together, so keeping both adds little; the selection below confirms it.</p>
          <Numbers head={['Feature', 'Correlation with electricity used']} rows={r.eda.correlation.names.slice(0, -1).map((n, i) => [FEATURE[n], r.eda.correlation.matrix[r.eda.correlation.names.length - 1][i].toFixed(2)])} />
        </Section>

        <Section n="5" title="Choosing the features">
          <h3>PCA: how many directions hold the information?</h3>
          <BarChart label="Share of the variation held by each principal component" categories={r.pca.explained.map((_, i) => `PC${i + 1}`)}
            series={[{ name: 'variation explained', values: r.pca.explained.map(v => v * 100) }]} yFormat={v => `${fmt(v)}%`} height={190} />
          <p>{r.pca.components_for_90pct} of the 12 components keep 90% of the variation. A model on those components scored {pct(H[`Gradient boosting on ${r.pca.components_for_90pct} principal components`].wape)}, a little worse than on the plain features ({pct(H['Gradient boosting, all features'].wape)}): PCA compresses the inputs, but the components are harder to read and here they lose a little.</p>
          <Numbers head={['Component', 'Variation', 'Cumulative', 'Strongest features']} rows={r.pca.explained.map((v, i) => [`PC${i + 1}`, `${(v * 100).toFixed(1)}%`, `${(r.pca.cumulative[i] * 100).toFixed(1)}%`,
            r.pca.loadings[`PC${i + 1}`] ? r.pca.features.map((f, j) => [f, r.pca.loadings[`PC${i + 1}`][j]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 3).map(([f, l]) => `${FEATURE[f]} (${l > 0 ? '+' : ''}${l.toFixed(2)})`).join(', ') : ''])} />

          <h3>Forward and backward selection</h3>
          <p>Forward: start with nothing and add, each time, the feature that helps most. Backward: start with everything and drop, each time, the feature that hurts least to lose. Each step is scored on January–June 2016, held back from training.</p>
          <LineChart label="Error by number of features, forward and backward" x={[...Array(nUnits).keys()].map(i => i + 1)} xFormat={v => `${v}`}
            series={[{ name: 'Forward', values: fwd.map(s => s.wape) }, { name: 'Backward', values: bwdByCount }]} yFormat={v => `${fmt(v, 1)}%`} height={210}
            yMin={Math.floor(Math.min(...fwd.map(s => s.wape), ...bwd.map(s => s.wape))) - 1} yMax={Math.ceil(Math.max(...fwd.map(s => s.wape), ...bwd.map(s => s.wape))) + 1} />
          <p className="mute small">The error axis starts at {Math.floor(Math.min(...fwd.map(s => s.wape))) - 1}%, not 0, to show the differences.</p>
          <Legend items={['Forward', 'Backward']} />
          <div className="ms-two">
            <ol className="ms-steps"><li className="mute">Forward, in order added:</li>{fwd.map((s, i) => <li key={i} className={i < r.selection.chosen.length ? 'kept' : ''}>{s.added} <span className="mute">{pct(s.wape)}</span></li>)}</ol>
            <ol className="ms-steps"><li className="mute">Backward, in order dropped:</li>{bwd.slice(1).map((s, i) => <li key={i}>{s.removed} <span className="mute">{pct(s.wape)}</span></li>)}<li className="kept">kept to the end: {lastKept}</li></ol>
          </div>
          <p><b>Students present was chosen first.</b> On its own it tells the model the most. The best forward set had {r.selection.chosen.length} features ({r.selection.chosen.join(', ')}); adding more made the held-back error slightly worse. Backward selection held on longest to {longest.join(', ')}, and dropped students present fairly late: once the calendar and the time of day are known, presence adds less. Both agree that humidity, the second temperature and the season add almost nothing.</p>
        </Section>

        <Section n="6" title="Results: tested on the future">
          <p>Every model learned from {r.data.train[0]} to {r.data.train[1]} and was tested on {r.data.test[0]} to {r.data.test[1]}, a period it never saw. Error is WAPE: all the hourly mistakes added up, as a share of all the electricity used.</p>
          <h3>Hour by hour</h3>
          <ResultsTable rows={hourlyRows} best={bestHourly} />
          <div className="ms-callout">
            <b>The honest part:</b> the simple “same hour last week” baseline ({pct(H['Same hour last week (baseline)'].wape)}) beat every model that did not know the building’s recent use (about {pct(H['Gradient boosting, all features'].wape)}). Buildings drift over the years, and last week already knows that. Given recent use (what a bill or meter readings tell us), gradient boosting edges ahead ({pct(H['Gradient boosting, all features + recent use'].wape)}). Hour by hour, last week’s same hour already carries the students present; it helps most when the building has no recent readings.
          </div>
          <h3>Day by day (what the app shows)</h3>
          <ResultsTable rows={[...Object.entries(D).map(([k, v]) => [DAILY_NAME[k] || k, v]), ["Last 4 weeks' average day (like a bill)", A["Last 4 weeks' average day (like a bill)"]], ["Last 4 weeks × students present (the app's method)", A["Last 4 weeks x students present (the app's method)"]]].sort((a, b) => a[1].wape - b[1].wape)}
            best="Last 4 weeks × students present (the app's method)" />
          <p><b>This is the result the app uses.</b> With a bill, adjusting for how full the campus is cut the daily error from {pct(appWithout)} to {pct(appWith)} over {fmt(A.days)} test days. One caution: here each day’s real presence was known; in the app it is your estimate, so expect somewhat less.</p>

          <h3>A building it has never seen</h3>
          <p>Learn from five buildings, test on the sixth (knowing only its typical level, as a bill would tell us).</p>
          <BarChart label="Error on each held-out building, with and without students present" categories={lb}
            series={[{ name: 'With students present', values: lb.map(b => lobo[b].with_students) }, { name: 'Without', values: lb.map(b => lobo[b].without_students) }]} yFormat={v => `${fmt(v)}%`} height={210} />
          <Legend items={['With students present', 'Without']} />
          <p>Students present helped in {lb.filter(b => lobo[b].with_students < lobo[b].without_students).length} of {lb.length} buildings. The exception is the facilities building, where few people use Wi-Fi, so the count says little.</p>
          <Numbers head={['Building', 'With students present', 'Without', 'Hours']} rows={lb.map(b => [b, pct(lobo[b].with_students), pct(lobo[b].without_students), fmt(lobo[b].hours)])} />
        </Section>

        <Section n="7" title="Are the ranges honest?">
          <p>An 80% range should hold the real value 80% of the time. Straight from the model it held only {pct(r.ranges.raw_inside_pct)} of test hours: too sure of itself, because the campus kept changing. Calibrating on a held-back half-year (conformal prediction) widened it, and it then held {pct(r.ranges.calibrated_inside_pct)}: much better, still a little short of 80%.</p>
          <BarChart label="Share of real hours inside the 80% range, before and after calibration" categories={rangesB} refY={80} refLabel="target 80%"
            series={[{ name: 'Before', values: rangesB.map(b => r.ranges.by_building[b].raw) }, { name: 'After calibration', values: rangesB.map(b => r.ranges.by_building[b].calibrated) }]} yFormat={v => `${fmt(v)}%`} yMax={100} height={210} />
          <Legend items={['Before', 'After calibration']} />
        </Section>

        <Section n="8" title={`What it changed in ${BRAND}`}>
          <p>Forecasts for colleges, schools and hostels now ask <b>how full the building will be</b>. The curves below, learned from these buildings, scale the forecast: at 50% of the usual students, the academic buildings used about {Math.round((1 - fx.curves.academic[fx.grid.indexOf(0.5)]) * 100)}% less than on a normal term day.</p>
          <LineChart label="Daily use against the share of usual students present" x={fx.grid} xFormat={v => `${Math.round(v * 100)}%`}
            series={['academic', 'hostel', 'dining'].map(g => ({ name: TYPE_NAME[g], values: fx.curves[g] }))} yFormat={v => `${fmt(v, 2)}×`} refY={1} refLabel="normal term day" height={220} />
          <Legend items={['Academic', 'Hostels', 'Dining hall']} />
          <p><Link to="/register" className="btn primary">Try it: forecast a college or hostel</Link></p>
        </Section>

        <Section n="9" title="The other models, in short">
          <div className="table-wrap"><table className="ms-results">
            <thead><tr><th scope="col">Model</th><th scope="col">Learned from</th><th scope="col">Daily error with a bill</th><th scope="col">Without a bill</th></tr></thead>
            <tbody>
              <tr><th scope="row">Buildings</th><td>1,489 buildings (BDG2, North America and Europe)</td><td>12.9%</td><td>58.3% (typical use)</td></tr>
              <tr><th scope="row">Buildings, tested in India</th><td>I-BLEND campus buildings</td><td>14.8%</td><td>17.7% (flat baseline)</td></tr>
              <tr><th scope="row">Homes</th><td>139 Indian homes and flats (eMARC, IIT Bombay)</td><td>21.5%</td><td>47.0% (typical use)</td></tr>
            </tbody></table></div>
          <p className="mute small">Details: the model cards in the project’s <a href="https://github.com/kr-Satyam09/Energy-Forecaster_V2.0/tree/main/docs">docs folder</a>.</p>
        </Section>

        <Section n="10" title="Limits">
          <ul>
            <li>One campus in one city (Delhi). Other campuses run differently; a bill from your own building matters more than any curve.</li>
            <li>“Students present” is Wi-Fi connections: staff and visitors count too, and people without Wi-Fi don’t.</li>
            <li>Weather is daily, not hourly, so the time-of-day effect of heat is only partly captured.</li>
            <li>Appliance use is not in this dataset; the appliance planner estimates it from what you own.</li>
            <li>The ranges are still a little too narrow (about {pct(r.ranges.calibrated_inside_pct)} instead of 80%).</li>
          </ul>
        </Section>
      </article>
      <Footer />
    </div>
  )
}
