"""
What people choose in the appliance planner, and how many units (kWh) each choice uses.

People pick what they would pick in a shop (an AC's size and star rating, a fridge's litres
and stars) and never type watts, except for lights, where everyone knows the number on the box.
Every figure comes from a published source; docs/appliance_sources.md lists them. These are
planning estimates: the BEE label on a real product is always the better number.

Each kind has:
  options  choices shown as dropdowns, first value is the default
  unit     how use is counted: "hour" (hours a day), "bath" (baths a day),
           "wash_week" (washes a week) or "always" (runs all day, every day: fridges)
  rate()   kWh per unit of use for one set of choices
"""
from __future__ import annotations

# ---------------------------------------------------------------- air conditioners
# BEE star bands for 2026-2028 (ISEER, kWh/kWh). We use one value inside each band.
SPLIT_ISEER = {"1": 3.65, "2": 4.05, "3": 4.65, "4": 5.30, "5": 5.80}   # bands 3.50-3.79 ... 5.60+
WINDOW_ISEER = {"1": 3.00, "2": 3.20, "3": 3.40, "4": 3.60, "5": 3.80}  # bands 2.90-3.09 ... 3.70+
KW_PER_TON = 3.4          # "1.5 ton" labels show 5.0 to 5.3 kW of cooling
LABEL_LOAD = 774 / 1600   # BEE labels: annual kWh x ISEER = 774 full-power hours per 1,600 hours of use
FULL_POWER_EER = 0.76     # full-power efficiency / ISEER, from three manufacturer spec sheets (0.73 to 0.79)


def ac_rate(c: dict) -> float:
    iseer = (SPLIT_ISEER if c["type"] == "split" else WINDOW_ISEER)[c["star"]]
    cap = float(c["tons"]) * KW_PER_TON
    label = cap * LABEL_LOAD / iseer            # average over BEE's standard Indian year
    full = cap / (iseer * FULL_POWER_EER)       # hottest afternoons, compressor near full speed
    return {"mild": label, "hot": (label + full) / 2, "very_hot": full}[c["summer"]]


# ---------------------------------------------------------------- refrigerators
# BEE star bands 2026-2028: annual kWh between a*V+b lines. Index 0 is the 1-star upper line.
FROST_FREE = [(0.157, 243), (0.136, 211), (0.118, 184), (0.103, 160), (0.090, 140)]
DIRECT_COOL = [(0.115, 179), (0.103, 160), (0.091, 141), (0.080, 124), (0.070, 109)]
FIVE_STAR_SHARE = 0.94    # 5 star has no lower line: take a model just under the 5-star line


def fridge_year(c: dict) -> float:
    lines = DIRECT_COOL if c["type"] == "direct" else FROST_FREE
    v, s = float(c["litres"]), int(c["star"])
    upper = lines[s - 1][0] * v + lines[s - 1][1]
    if s == 5:
        return upper * FIVE_STAR_SHARE
    lower = lines[s][0] * v + lines[s][1]
    return (upper + lower) / 2


def fridge_rate(c: dict) -> float:
    return fridge_year(c) / 365                 # kWh a day


# ---------------------------------------------------------------- water heaters
# BEE storage water heaters, standing loss (kWh per 24 h at 45 C) bands, 2-star to 5-star.
STANDING_LOSS = {   # litres: (2 star upper, 3 star upper, 4 star upper, 5 star upper)
    10: (0.441, 0.401, 0.365, 0.332),
    15: (0.507, 0.461, 0.419, 0.381),
    25: (0.618, 0.562, 0.511, 0.465),
}
BATH_LITRES, BATH_RISE_C = 20, 22          # one bucket bath: about 20 litres warmed by about 22 C
BATH_KWH = BATH_LITRES * 4.186 * BATH_RISE_C / 3600          # water's heat capacity: 4.186 kJ/kg/C
HOURS_ON = {"before_bath": 2, "all_day": 24}


def standing_loss(litres: int, star: str) -> float:
    ups = STANDING_LOSS[litres]
    s = int(star)
    if s == 5:
        return ups[3] * 0.95
    return (ups[s - 2] + ups[s - 1]) / 2       # middle of the band


def geyser_rate(c: dict) -> float:
    """kWh for each bath: warming the water, plus heat lost while the tank is switched on."""
    if c["type"] == "instant":
        return BATH_KWH
    return BATH_KWH + standing_loss(int(c["litres"]), c["star"]) * HOURS_ON[c["on"]] / 24


# ---------------------------------------------------------------- simple lookups
FAN_W = {"ordinary": 75, "bldc": 30}
TV_W = {"32": 45, "43": 70, "50": 85, "55": 100, "65": 140}
TV_OLED = 1.5             # OLED uses 50 to 80% more than an LED TV of the same size
CHIMNEY_W = {"ordinary": 220, "bldc": 90}
WASH_KWH = {"semi": 0.5, "top": 0.6}       # per wash, typical
FRONT_KWH_PER_KG = 0.07                    # BEE test (cold standard cycle), 5-star front load


def wm_rate(c: dict) -> float:
    if c["type"] == "front":
        return FRONT_KWH_PER_KG * float(c["kg"])
    return WASH_KWH[c["type"]]


def opt(key, label, values):
    """values: list of (value, text)"""
    return {"key": key, "label": label, "values": [{"value": v, "text": t} for v, t in values]}


STARS = [("5", "5 star"), ("4", "4 star"), ("3", "3 star"), ("2", "2 star"), ("1", "1 star")]
GEYSER_STARS = [("5", "5 star"), ("4", "4 star"), ("3", "3 star"), ("2", "2 star")]   # 1 star no longer sold
ALL = list(range(1, 13))
SUMMER = [3, 4, 5, 6, 7, 8, 9, 10]
WINTER = [11, 12, 1, 2]


def fixed(watts: float):
    return lambda c: watts / 1000


KINDS: dict[str, dict] = {
    "ac": {"name": "Air conditioner", "group": "Cooling", "unit": "hour", "hours": 8, "months": SUMMER,
           "options": [opt("type", "Type", [("split", "Split, inverter"), ("window", "Window")]),
                       opt("tons", "Size", [("1.5", "1.5 ton"), ("1", "1 ton"), ("2", "2 ton")]),
                       opt("star", "Star rating", STARS),
                       opt("summer", "Summers where it is used", [("hot", "Hot"), ("very_hot", "Very hot (45 °C days)"), ("mild", "Mild")])],
           "rate": ac_rate, "star_key": "star"},
    "fan": {"name": "Ceiling fan", "group": "Cooling", "unit": "hour", "hours": 10, "months": ALL,
            "options": [opt("type", "Type", [("ordinary", "Ordinary"), ("bldc", "BLDC, 5 star")])],
            "rate": lambda c: FAN_W[c["type"]] / 1000},
    "cooler": {"name": "Air cooler", "group": "Cooling", "unit": "hour", "hours": 8, "months": SUMMER,
               "options": [], "rate": fixed(200)},
    "fridge": {"name": "Refrigerator", "group": "Kitchen", "unit": "always", "months": ALL,
               "options": [opt("type", "Type", [("frost_free", "Double door, frost free"), ("direct", "Single door, direct cool")]),
                           opt("litres", "Size", [("250", "250 litres"), ("190", "190 litres"), ("340", "340 litres"), ("450", "450 litres"), ("600", "600 litres")]),
                           opt("star", "Star rating", STARS)],
               "rate": fridge_rate, "star_key": "star"},
    "chimney": {"name": "Kitchen chimney", "group": "Kitchen", "unit": "hour", "hours": 2, "months": ALL,
                "options": [opt("type", "Motor", [("ordinary", "Ordinary"), ("bldc", "BLDC")])],
                "rate": lambda c: CHIMNEY_W[c["type"]] / 1000},
    "microwave": {"name": "Microwave", "group": "Kitchen", "unit": "hour", "hours": 0.3, "months": ALL, "options": [], "rate": fixed(1200)},
    "induction": {"name": "Induction cooktop", "group": "Kitchen", "unit": "hour", "hours": 1.5, "months": ALL, "options": [], "rate": fixed(1800)},
    "kettle": {"name": "Electric kettle", "group": "Kitchen", "unit": "hour", "hours": 0.25, "months": ALL, "options": [], "rate": fixed(1500)},
    "rice_cooker": {"name": "Rice cooker", "group": "Kitchen", "unit": "hour", "hours": 1, "months": ALL, "options": [], "rate": fixed(700)},
    "mixer": {"name": "Mixer grinder", "group": "Kitchen", "unit": "hour", "hours": 0.3, "months": ALL, "options": [], "rate": fixed(500)},
    "purifier": {"name": "Water purifier (RO)", "group": "Kitchen", "unit": "hour", "hours": 2, "months": ALL, "options": [], "rate": fixed(40)},
    "display_fridge": {"name": "Shop display fridge", "group": "Kitchen", "unit": "hour", "hours": 24, "months": ALL, "options": [], "rate": fixed(300)},
    "geyser": {"name": "Geyser (water heater)", "group": "Water", "unit": "bath", "uses": 2, "months": WINTER,
               "options": [opt("type", "Type", [("storage", "Storage"), ("instant", "Instant")]),
                           opt("litres", "Tank size", [("15", "15 litres"), ("10", "10 litres"), ("25", "25 litres")]),
                           opt("star", "Star rating", GEYSER_STARS),
                           opt("on", "Kept switched on", [("before_bath", "Only before baths"), ("all_day", "All day")])],
               "rate": geyser_rate, "star_key": "star", "only_for": {"litres": "storage", "star": "storage", "on": "storage"}},
    "pump": {"name": "Water pump", "group": "Water", "unit": "hour", "hours": 1, "months": ALL,
             "options": [opt("hp", "Size", [("1", "1 HP"), ("0.5", "0.5 HP"), ("1.5", "1.5 HP"), ("2", "2 HP")])],
             "rate": lambda c: float(c["hp"]) * 0.746},
    "tv": {"name": "Television", "group": "Home", "unit": "hour", "hours": 4, "months": ALL,
           "options": [opt("size", "Screen", [("43", "43 inch"), ("32", "32 inch"), ("50", "50 inch"), ("55", "55 inch"), ("65", "65 inch")]),
                       opt("panel", "Screen type", [("led", "LED or QLED"), ("oled", "OLED")])],
           "rate": lambda c: TV_W[c["size"]] * (TV_OLED if c["panel"] == "oled" else 1) / 1000},
    "washer": {"name": "Washing machine", "group": "Home", "unit": "wash_week", "uses": 4, "months": ALL,
               "options": [opt("type", "Type", [("top", "Top load, fully automatic"), ("front", "Front load"), ("semi", "Semi-automatic")]),
                           opt("kg", "Size", [("7", "7 kg"), ("6", "6 kg"), ("8", "8 kg"), ("10", "10 kg")])],
               "rate": wm_rate, "only_for": {"kg": "front"}},
    "immersion": {"name": "Immersion rod", "group": "Water", "unit": "hour", "hours": 0.5, "months": WINTER, "options": [], "rate": fixed(1500)},
    # an inverter's own use: its standby draw plus battery-charging losses, averaged over the day
    "inverter": {"name": "Inverter (battery backup)", "group": "Home", "unit": "hour", "hours": 24, "months": ALL, "options": [], "rate": fixed(25)},
    "iron": {"name": "Iron", "group": "Home", "unit": "hour", "hours": 0.3, "months": ALL, "options": [], "rate": fixed(1000)},
    "heater": {"name": "Room heater", "group": "Home", "unit": "hour", "hours": 4, "months": WINTER, "options": [], "rate": fixed(2000)},
    "router": {"name": "Wi-Fi router", "group": "Office and study", "unit": "hour", "hours": 24, "months": ALL, "options": [], "rate": fixed(12)},
    "laptop": {"name": "Laptop", "group": "Office and study", "unit": "hour", "hours": 6, "months": ALL, "options": [], "rate": fixed(60)},
    "desktop": {"name": "Desktop computer", "group": "Office and study", "unit": "hour", "hours": 6, "months": ALL, "options": [], "rate": fixed(120)},
    "printer": {"name": "Printer", "group": "Office and study", "unit": "hour", "hours": 1, "months": ALL, "options": [], "rate": fixed(50)},
    "projector": {"name": "Projector", "group": "Office and study", "unit": "hour", "hours": 3, "months": ALL, "options": [], "rate": fixed(250)},
    "cctv": {"name": "CCTV system", "group": "Office and study", "unit": "hour", "hours": 24, "months": ALL, "options": [], "rate": fixed(60)},
    "light": {"name": "Lights", "group": "Lighting", "unit": "hour", "hours": 6, "months": ALL, "options": [], "watts": 9},
    "custom": {"name": "Something else", "group": "Other", "unit": "hour", "hours": 1, "months": ALL, "options": [], "watts": 100},
}
WATTS_KINDS = {"light", "custom"}           # the only kinds where people type watts


def defaults(kind: str) -> dict:
    return {o["key"]: o["values"][0]["value"] for o in KINDS[kind]["options"]}


def clean_choice(kind: str, choice: dict) -> dict:
    """Keep only known options, fill defaults, and reject unknown values."""
    k = KINDS[kind]
    out = defaults(kind)
    for o in k["options"]:
        if o["key"] in choice:
            v = str(choice[o["key"]])
            if v not in {x["value"] for x in o["values"]}:
                raise ValueError(f"'{v}' is not a choice for {k['name']} {o['label'].lower()}.")
            out[o["key"]] = v
    return out


def rate(kind: str, choice: dict, watts: float | None = None) -> float:
    """kWh per unit of use (per hour, bath, wash, or per day for 'always')."""
    if kind in WATTS_KINDS:
        return float(watts) / 1000
    return float(KINDS[kind]["rate"](clean_choice(kind, choice)))


def describe(kind: str, choice: dict) -> str:
    """Short text of the choices, e.g. 'Split, inverter, 1.5 ton, 3 star'."""
    k = KINDS[kind]
    c = clean_choice(kind, choice)
    parts = []
    for o in k["options"]:
        dep = k.get("only_for", {}).get(o["key"])
        if dep and c.get("type") != dep:
            continue
        if o["key"] in ("summer", "on"):
            continue
        parts.append(next(x["text"] for x in o["values"] if x["value"] == c[o["key"]]))
    return ", ".join(parts)


def star_rates(kind: str, choice: dict) -> dict[str, float] | None:
    """kWh per unit of use for every star rating, other choices unchanged. None if stars don't apply."""
    k = KINDS[kind]
    key = k.get("star_key")
    if not key:
        return None
    c = clean_choice(kind, choice)
    dep = k.get("only_for", {}).get(key)
    if dep and c.get("type") != dep:
        return None
    values = next(o for o in k["options"] if o["key"] == key)["values"]
    return {v["value"]: k["rate"]({**c, key: v["value"]}) for v in values}


def public_catalogue() -> dict:
    """Everything the website needs to show the choices and a live preview, with no formulas to copy."""
    out = []
    for key, k in KINDS.items():
        item = {"kind": key, "name": k["name"], "group": k["group"], "unit": k["unit"], "months": k["months"],
                "options": k["options"], "only_for": k.get("only_for", {}),
                "hours": k.get("hours"), "uses": k.get("uses"), "watts": k.get("watts")}
        if key not in WATTS_KINDS:
            item["rates"] = {_key(k, c): round(rate(key, c), 5) for c in _combos(k)}
        out.append(item)
    return {"kinds": out, "bath": {"litres": BATH_LITRES, "rise_c": BATH_RISE_C}}


def _combos(k):
    combos = [{}]
    for o in k["options"]:
        combos = [{**c, o["key"]: v["value"]} for c in combos for v in o["values"]]
    return combos


def _key(k, c):
    return "|".join(c[o["key"]] for o in k["options"])
