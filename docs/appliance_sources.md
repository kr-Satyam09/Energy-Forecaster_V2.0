# Appliance planner: where the numbers come from

The planner asks people what they would choose in a shop (an AC's size and star rating, a
fridge's litres) instead of watts. The units for each choice are worked out in
`backend/app/appliance_catalogue.py` from the sources below. They are planning estimates: a
real product's BEE label is always the better number, and BEE's free **Star Label** app shows
the label of any certified model.

Checked in December 2026. BEE changes star bands every few years, so recheck these when a new
star rating plan starts (the AC and fridge bands below run to 31 December 2028).

## Air conditioners

| What | Value used | Source |
|---|---|---|
| Split AC star bands, 2026 to 2028 (ISEER) | 1★ 3.50–3.79, 2★ 3.80–4.29, 3★ 4.30–4.99, 4★ 5.00–5.59, 5★ 5.60+. We use 3.65, 4.05, 4.65, 5.30, 5.80 | [vsctimes: BEE star ratings for ACs](https://vsctimes.com/bee-star-ratings-air-conditioners/), [LG India](https://www.lg.com/in/magazine/what-star-ratings-really-mean-when-buying-an-ac-in-india/) |
| Window AC star bands, 2026 to 2028 (ISEER) | 1★ 2.90–3.09 … 5★ 3.70+. We use 3.0, 3.2, 3.4, 3.6, 3.8 | [vsctimes](https://vsctimes.com/bee-star-ratings-air-conditioners/) |
| Label hours | The label's yearly units assume 1,600 hours of use | [Onida](https://onida.com/blog/how-to-read-ac-star-ratings-bee-labels-explained-simply/), [Down To Earth (CSE)](https://www.downtoearth.org.in/energy/what-is-the-star-rating-label-of-an-air-conditioner-telling-you) |
| Cooling per ton | 3.4 kW: "1.5 ton" labels show 5.0 to 5.3 kW | Panasonic spec sheets ([KU18XKYX](https://www.panasonic.com/in/consumer/air-conditioners/split-ac/cs-cu-ku18xkyx.specs.html), [XU18XKYF](https://panasonic.com/in/consumer/air-conditioners/split-ac/cs-cu-xu18xkyf.specs.html), [KN18XKY](https://panasonic.com/in/consumer/air-conditioners/split-ac/cs-cu-kn18xky.specs.html)) |
| "Mild" summer (BEE test year) | units per hour = capacity × 774 / 1,600 / ISEER. The 774 comes from labels: yearly units × ISEER ÷ capacity is 774 hours for every model checked (962.49 kWh at ISEER 4.10 and 5.1 kW; 848.28 at 4.70 and 5.15 kW; 1,122.45 at 3.60 and 5.22 kW) | Same Panasonic spec sheets |
| "Very hot" summer (near full power) | units per hour = capacity ÷ (ISEER × 0.76). For three 1.5 ton models, (capacity ÷ ISEER) ÷ rated power input is 0.79 (5.2 kW, ISEER 4.10, 1,600 W), 0.76 (961.12 label kWh, 1,630 W) and 0.73 (1,035.12 label kWh, 1,835 W), using the 774-hour rule above where the spec sheet gives only the label units. This gives about 1.4 units an hour for a 3★ 1.5 ton AC and 1.2 for a 5★, in line with retailers' real-use figures (1.6 and 1.3) | [Panasonic KZ18XKYF](https://www.panasonic.com/in/consumer/air-conditioners/split-ac/cs-cu-kz18xkyf.specs.html), [Panasonic WU18YKYXF](https://panasonic.com/in/consumer/air-conditioners/split-ac/cs-cu-wu18ykyxf.specs.html), [Panasonic RU18XKYW](https://www.panasonic.com/in/consumer/air-conditioners/split-ac/cs-cu-ru18xkyw.specs.html), [Vijay Sales](https://www.vijaysales.com/blog-listing/how-bee-updated-star-ratings-affect-your-electricity-bill-simple-guide) |
| "Hot" summer | halfway between the two | Our assumption, shown to users as a choice |

## Refrigerators

BEE star bands for 2026 to 2028, yearly units against total volume V in litres. We take the middle
of each band, and 94% of the 5-star line for 5 star (that band has no lower line).

| Star | Frost free | Direct cool |
|---|---|---|
| 5★ | below 0.090V + 140 | below 0.070V + 109 |
| 4★ | 0.090V + 140 to 0.103V + 160 | 0.070V + 109 to 0.080V + 124 |
| 3★ | 0.103V + 160 to 0.118V + 184 | 0.080V + 124 to 0.091V + 141 |
| 2★ | 0.118V + 184 to 0.136V + 211 | 0.091V + 141 to 0.103V + 160 |
| 1★ | 0.136V + 211 to 0.157V + 243 | 0.103V + 160 to 0.115V + 179 |

Source: [vsctimes: BEE star ratings for refrigerators](https://vsctimes.com/bee-star-ratings-refrigerator). The 2023–24 bands
in a [BEE training deck](https://docs.google.com/presentation/d/1ZQDgUpVPm6QuCCjrrwcWONAXF8SaHjh3/htmlpresent) are the same
lines moved down one star, which matches the 2026 change. We use the nominal litres as V, which slightly
underestimates (BEE's V counts freezer litres extra).

## Geysers (water heaters)

| What | Value used | Source |
|---|---|---|
| Storage geyser standing loss by star (kWh per 24 h at 45 °C) | 10, 15 and 25 litre rows of BEE Table 3.4 (for example 15 L: 2★ 0.461–0.507, 3★ 0.419–0.461, 4★ 0.381–0.419, 5★ up to 0.381). Middle of each band, 95% of the line for 5★ | [BEE notification](https://beeindia.gov.in/sites/default/files/GeyserNote.pdf) |
| 1 star | not offered: BEE stopped 1-star storage geysers from 2023 | Same notification |
| Energy for one bath | 20 litres warmed by 22 °C = 20 × 4.186 × 22 ÷ 3,600 = 0.51 kWh | Physics (water's heat capacity); bath size is our assumption, shown in the code |
| Hours switched on | "Only before baths" = 2 hours of standing loss a day; "All day" = 24 | Our assumption, shown to users as a choice |

## Other appliances (typical ratings)

| Appliance | Value used | Source |
|---|---|---|
| Ceiling fan | ordinary 75 W, BLDC 30 W | [Tata Power-DDL fan scheme FAQ](https://www.tatapower-ddl.com/UploadedDocuments/FAN%20SCHEME%202018_FINAL.pdf) (75 W old fans, 28 W BLDC), [Bajaj Finserv](https://www.bajajfinserv.in/which-home-appliances-consume-more-electricity) (28–35 W BLDC) |
| Television | 32" 45 W, 43" 70 W, 50" 85 W, 55" 100 W, 65" 140 W; OLED × 1.5 | Between [desiutility](https://desiutility.com/television-electricity-cost-calculator) and [AYS](https://www.aysonline.pk/led-type/led/) figures; OLED 50–80% more (desiutility) |
| Kitchen chimney | ordinary 220 W, BLDC 90 W | [Glen](https://glenindia.com/blogs/news/kitchen-chimney-power-consumption-cost) (200–250 W and 80–100 W); Croma listings show 160–298 W |
| Washing machine | front load 0.07 kWh per kg per wash; top load 0.6 and semi-automatic 0.5 kWh per wash | [IFB](https://www.ifbappliances.com/blog/washing-machine-running-cost) (BEE test, 5★ front load); [KPDCL](https://kpdcl.jk.gov.in/page/K3FhMis0RXdtNEdscmpVSTBzSWZkZz09) (8–15 units for 12 washes) |
| Air cooler 200 W, microwave 1,200 W, induction 1,800 W, kettle 1,500 W, rice cooker 700 W, room heater 2,000 W, Wi-Fi router 12 W, laptop 60 W | | [KPDCL home appliance reference](https://kpdcl.jk.gov.in/page/K3FhMis0RXdtNEdscmpVSTBzSWZkZz09) (a state power utility) |
| Water pump | 0.746 kW per HP | Definition of horsepower (motor input is a little higher) |
| Mixer 500 W, RO purifier 40 W, iron 1,000 W, desktop 120 W, printer 50 W, projector 250 W, CCTV 60 W, shop display fridge 300 W | | Typical nameplate ratings; the planner says so and the label gives the exact figure |

## Known limits

- The planner does not know a specific model. Two 3-star ACs can differ by about 180 units a year,
  because each star band is wide ([Down To Earth / CSE](https://www.downtoearth.org.in/energy/what-is-the-star-rating-label-of-an-air-conditioner-telling-you)).
- AC use depends most on the weather. The three summer choices show that range rather than hide it.
- Fridge labels are tested at a fixed room temperature; a hot kitchen uses more.
