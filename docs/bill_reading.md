# Reading a bill from a photo or PDF

"Is my bill normal?" and the forecast's bill step can read the numbers off a bill, so nobody has to
hunt for "units consumed" on a crowded page. This page explains how, what stays private, and where it
can go wrong.

## Privacy first: it all happens in the browser

- The photo or PDF is read **on the person's own device**. It is never uploaded, stored or logged,
  and neither is the text read from it or a PDF password.
- Only the numbers the person accepts with "Use these" (units, dates, amount) go to the server,
  exactly as if they had typed them.
- The OCR engine, its worker and the English and Hindi language files are served from this site
  (`/ocr/<version>/`, copied from npm packages at build time by `frontend/ocr-assets.js`), not from a
  CDN. A phone downloads one engine (about 4 MB) and English (3 MB) the first time, and Hindi (1.4 MB)
  only if it is needed. The files are cached for a year (their folder name has the version in it).
- The site's Content Security Policy stays strict. It gains `'wasm-unsafe-eval'` (so the browser may
  compile the WebAssembly engine; JavaScript `eval` stays blocked) and `worker-src 'self'`.

## How it reads

1. **PDF with text** (most e-bills from an app or email): pdf.js extracts the text and its positions,
   and rebuilds the lines. Exact and instant.
2. **Photo, or a scanned PDF:** the picture is turned grey, its contrast stretched (dim or yellow
   photos), and resized so letters are about 20 px tall (small screenshots are enlarged, 12 MP photos
   reduced). Tesseract reads it in "single column" mode, which keeps each table row on one line.
   English first; if the units are missing or the dates unsure, it reads again with Hindi labels too.
3. **Finding the numbers** (`frontend/src/billread.js`, pure functions with tests):
   - **Units:** labels such as "Units consumed", "Net billed units", "Total consumption", "कुल यूनिट",
     "खपत", with the number after them. OCR misspellings by a letter or two are allowed ("Payeble").
     Lines about averages, previous months, rates and slabs ("0-100 units @ ₹3") are skipped.
   - **Meter readings as a check:** two readings on one row whose difference (times the meter's MF)
     is also printed after them. A labelled number that equals the difference is marked "looks right";
     a bill with only readings gets the difference, marked "please check".
   - **Bill period:** a stated period ("Billing period 12-Jul-2025 to 11-Aug-2025"), else the two
     reading dates (the period ends the day before the latest reading), else a guess from the dates
     printed near the bill date, flagged for checking.
   - **Amount:** "Net amount payable", "Total amount due", "देय राशि"… Lines about late payment,
     surcharge, arrears or rebates are skipped.
   - Dates in Indian formats: 03-SEP-2025, 03.09.2025, 11-08-10, 5 Sept 2025, 05 मार्च 2020.
     Devanagari digits are converted.

4. **Is it a bill at all?** Before offering anything, the reader counts the kinds of things every
   bill has (the word bill or बिल, an account or consumer number, kWh, a meter, readings, an amount
   due, a tariff). Class notes or a receipt that only mention "units" or "energy" get "This doesn't
   look like an electricity bill" and nothing to fill in. A bare "Unit" label must sit right next to
   its number ("UNITS: 310"), so chapter headings such as "Unit 1" or "UNIT - II" are ignored, and
   so are definitions such as "1 kWh = 3.6 MJ".

## Units that can't be right

Typing (or reading) "1 unit in a month" for a home is almost certainly a mistake. Under the bill
fields, a gentle warning appears as soon as the numbers make no sense: a home below 0.5 or above 60
units a day (a fridge alone uses about 1), or another building outside 10 to 2,000 kWh per m² a year
(the range of the buildings the model learned from). It never blocks. The server checks the same
limits: the bill check then says "Please check these units" instead of "lower than most homes",
and a home forecast from such a bill carries a warning.

## What the person sees

The numbers found, next to a small copy of the picture. From a PDF's text, a clearly labelled number
is marked **Looks right**. From a photo, only units that match the meter readings are; everything
else says **Please check**, because OCR can misread a digit. Nothing is filled in until "Use these",
and the filled fields keep an amber ring until edited. "Show the text we read" shows exactly what the
reader saw.

## Limits (honest)

- Photo quality decides everything. A straight, sharp photo in good light, or the PDF, works best.
  Small screenshots (under ~800 px wide) of busy bills often fail; the reader then says so and the
  person types the numbers.
- Layouts vary by electricity company. The parser was written against invented bills in the styles
  of state boards (bilingual tables), hand-held spot bills (PRES / PREV / UNITS) and private
  utilities (stated billing period). It has not been checked against every company's bill.
- Hindi PDFs made with old legacy fonts can extract as unreadable text; then the picture is read instead.
- Bills with old dues: "amount payable" may include arrears, which makes "what you paid per unit"
  look higher. The person can correct the amount.

## Tests

- `frontend/tests/billread.test.js`: dates, numbers, OCR mistakes, and five invented bill styles.
- The browser test (`frontend/e2e/run.cjs`) draws an invented bill, photographs it at phone
  resolution and prints it to PDF, then reads both in the real page with the real security policy,
  and checks every number that is filled in.

## Credits and licences

Tesseract.js and tesseract.js-core (Apache-2.0), Tesseract's `tessdata_best` English and Hindi models
(Apache-2.0), and pdf.js (Apache-2.0). The licence texts are served with the engine at
`/ocr/<version>/LICENSES.txt`.
