# Bill check: how "normal" is worked out

The bill check answers one question: *is this electricity bill normal for a building like mine?*
Everything is compared per day, so one-month and two-month bills compare fairly.

## Homes

`ml/india/build_household_norms.py` turns Prayas (Energy Group)'s eMARC data into
`models/household_norms.json`. That file holds **percentiles only**, never a household's own data.

- **Data:** whole-home ("Mainline") meters in 116 homes in Pune, Aurangabad, Kanpur (rural) and Gonda,
  2018–2020. Daily readings above 0 and under 60 kWh are kept.
- **Months:** a month counts if it has at least 20 days of readings, and is scaled to 30.4 days.
- **One vote per home:** each home's median month per season is one data point, so homes with more
  months don't count more.
- **Groups:** homes without AC or geyser (68–72 homes), with a geyser but no AC (21–23), and with AC (20).
  Seasons: summer (March to June), monsoon (July to October), winter (November to February).
- **A bill:** the typical range for the bill's days is the season ranges weighted by how many of the
  bill's days fall in each season. "Normal" means between the 25th and 75th percentile; "a bit high"
  up to the 90th; "high" above it.

Data: Prayas (Energy Group), eMARC processed data, Harvard Dataverse (about: https://prayaspune.org/peg/about-emarc).
The raw files stay in `data/` (gitignored) and are never committed.

## Other buildings

The model's typical yearly use per m² for the building type (10th, 50th and 90th percentile, from
BDG2) times the floor area, with the 25th and 75th percentiles filled in assuming a log-normal spread.

## With an appliance list

The list's units for the same days (each month's units spread evenly over its days) are compared with
the bill. If the bill is more than 15% above the list, the likely reasons come first: an estimated
("average") bill, AC hours, a geyser left on, an old fridge, appliances missing from the list.

## Rates from your electricity company

The ₹ settings can be filled from a home tariff in one choice (`frontend/src/tariffs.js`, tested in
`frontend/tests/tariffs.test.js`). Energy charges are telescopic slabs: the first units at the first
rate, the next at the next, and so on.

| Company | Energy charge (₹ per unit) | Fixed charge per month | Order |
|---|---|---|---|
| UPCL (Uttarakhand) | 0–100: 3.65, 101–200: 5.25, 201–400: 7.15, above 400: 7.80 | ₹75/kW up to 1 kW, ₹85/kW for 1–4 kW, ₹100/kW above 4 kW | UERC, 30 Mar 2026 |
| UP urban | 0–150: 5.50, 151–300: 6.00, above 300: 6.50 | ₹110/kW | UPERC, 2 Jul 2026, in force from 14 Jul 2026 |
| Delhi (DERC) | 0–200: 3.00, 201–400: 4.50, 401–800: 6.50, 801–1200: 7.00, above 1200: 8.00 | ₹20/kW up to 2 kW, ₹50/kW for 2–5 kW | DERC, 30 Sep 2021, still in force |
| MSEDCL (Maharashtra) | 0–100: 5.56, 101–300: 12.40, 301–500: 16.64, above 500: 19.13 (energy + wheeling) | ₹130 single phase | MERC Case 75 of 2025, 25 Mar 2026 |

Not included: electricity duty, fuel and power purchase surcharges, and state subsidies. These change often and depend on the connection, so the tax box stays
yours to fill in from the bill.

## Limits

- 116 homes in two states, 2018–2020. Homes in hotter or colder places, or with more people, can
  differ. The AC group has only 20 homes.
- eMARC doesn't record household size or floor area, so the check can't adjust for them.
