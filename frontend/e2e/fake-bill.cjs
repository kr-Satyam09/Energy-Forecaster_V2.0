// An invented electricity bill for the browser tests: a made-up company, person and numbers,
// laid out like a typical Indian state-board bill (English and Hindi labels, a meter table).
// Dates are relative to today so the bill always looks recent.
const iso = d => d.toISOString().slice(0, 10)
const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return d }
const show = d => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-').toUpperCase()

function fakeBill() {
  const prev = ago(40), cur = ago(10), billed = ago(8), due = ago(-7)
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,'Noto Sans Devanagari',sans-serif;margin:0;padding:28px;width:900px;color:#111;background:#fff}
    h1{font-size:28px;margin:0 0 4px} .sub{font-size:16px;margin-bottom:18px}
    table{border-collapse:collapse;width:100%;margin:14px 0;font-size:18px} td,th{border:1px solid #333;padding:7px 9px;text-align:left}
    .big{font-size:22px;font-weight:bold} .row{display:flex;justify-content:space-between;font-size:20px;margin:8px 0}
  </style></head><body>
    <h1>SAMPLE POWER DISTRIBUTION CO. (TEST BILL)</h1>
    <div class="sub">Electricity Bill / बिजली बिल &nbsp; Account No. 5550001234</div>
    <div class="row"><span>Name: ASHA VERMA</span><span>Bill Date / बिल दिनांक: ${show(billed)}</span></div>
    <div class="row"><span>Category: LT-1 Domestic</span><span>Due Date: ${show(due)}</span></div>
    <table><tr><th>Meter No</th><th>Previous Reading Date</th><th>Previous Reading</th><th>Current Reading Date</th><th>Current Reading</th><th>MF</th><th>Units</th></tr>
      <tr><td>SPX9921</td><td>${show(prev)}</td><td>4520</td><td>${show(cur)}</td><td>4696</td><td>1</td><td>176</td></tr></table>
    <div class="row big"><span>Net Billed Units / कुल यूनिट: 176.00</span></div>
    <div class="row"><span>Energy Charges: 1,232.00</span><span>Fixed Charges: 110.00</span></div>
    <div class="row"><span>Electricity Duty: 108.00</span></div>
    <div class="row big"><span>Net Amount Payable: Rs. 1,450.00</span></div>
    <div class="row"><span>Amount after due date: Rs. 1,480.00</span></div>
    <div class="sub">Pay online or at any cash counter. This is an invented bill used only for testing.</div>
  </body></html>`
  return { html, units: '176', start: iso(prev), end: iso(ago(11)), amount: '1450' }
}
module.exports = { fakeBill }
