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

## Limits

- 116 homes in two states, 2018–2020. Homes in hotter or colder places, or with more people, can
  differ. The AC group has only 20 homes.
- eMARC doesn't record household size or floor area, so the check can't adjust for them.
