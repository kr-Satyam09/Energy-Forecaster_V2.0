import calendar
import datetime as dt

import pytest

from conftest import register, with_csrf
from app import appliance_catalogue as cat

AC = {"kind": "ac", "qty": 1, "use": 8, "months": [4, 5, 6, 7, 8, 9],
      "choice": {"type": "split", "tons": "1.5", "star": "3", "summer": "hot"}}
LIGHTS = {"kind": "light", "watts": 10, "qty": 10, "use": 12}


def body(**kw):
    b = {"title": "My shop", "building_type": "Retail & food", "floor_area_m2": 100, "appliances": [LIGHTS, AC]}
    b.update(kw)
    return b


def days_in(year):
    return [calendar.monthrange(year, m)[1] for m in range(1, 13)]


def test_appliance_maths_and_breakdown(client):
    register(client)
    r = client.post("/api/appliances", json=body())
    assert r.status_code == 200, r.text
    out = r.json()
    days = days_in(dt.date.today().year)
    per_hour = cat.rate("ac", AC["choice"])
    led = [0.1 * 12 * d for d in days]                       # 10 x 10 W = 0.1 kW, 12 h a day
    ac = [per_hour * 8 * d if m in AC["months"] else 0 for m, d in zip(range(1, 13), days)]
    assert out["months"][0]["kwh"] == pytest.approx(led[0], abs=0.1)              # January: lights only
    assert out["months"][5]["kwh"] == pytest.approx(led[5] + ac[5], abs=0.1)      # June: lights + AC
    assert out["total_kwh"] == pytest.approx(sum(led) + sum(ac), abs=0.5)
    top = out["breakdown"][0]
    assert top["name"] == "Air conditioner" and top["detail"] == "Split, inverter, 1.5 ton, 3 star"
    assert sum(top["months"]) == pytest.approx(top["kwh_year"], abs=0.1)
    assert sum(b["share"] for b in out["breakdown"]) == pytest.approx(1)
    assert out["cross_check"]["position"] in ("below", "within", "above") and out["forecast_id"]
    item = client.get("/api/forecasts").json()["items"][0]
    assert item["kind"] == "appliance" and item["spark"]["values"][5] == pytest.approx(out["months"][5]["kwh"], abs=0.05)


def test_watts_sent_for_an_ac_are_ignored(client):
    """Only lights and 'something else' take watts. An AC's units always come from the catalogue."""
    register(client)
    a = client.post("/api/appliances", json=body(appliances=[AC])).json()
    b = client.post("/api/appliances", json=body(appliances=[{**AC, "watts": 99999}])).json()
    assert a["total_kwh"] == b["total_kwh"]


def test_star_comparison_for_starred_appliances(client):
    register(client)
    out = client.post("/api/appliances", json=body()).json()
    ac = next(b for b in out["breakdown"] if b["kind"] == "ac")
    st = ac["stars"]
    assert st["current"] == "3" and set(st["kwh_year"]) == {"1", "2", "3", "4", "5"}
    k = st["kwh_year"]
    assert k["5"] < k["4"] < k["3"] < k["2"] < k["1"]                          # more stars, fewer units
    assert k["3"] == pytest.approx(ac["kwh_year"], abs=0.2)
    assert next(b for b in out["breakdown"] if b["kind"] == "light")["stars"] is None


def test_ac_follows_bee_label_numbers():
    # BEE labels: 1.5 ton inverter split, ISEER 4.10 -> about 962 kWh for 1,600 hours (Panasonic spec sheet).
    per_hour_label = 1.5 * cat.KW_PER_TON * cat.LABEL_LOAD / 4.10
    assert per_hour_label * 1600 == pytest.approx(962, rel=0.03)
    mild, hot, very = (cat.rate("ac", {**AC["choice"], "summer": s}) for s in ("mild", "hot", "very_hot"))
    assert mild < hot < very and hot == pytest.approx((mild + very) / 2)
    assert 1.3 < very < 1.6                                   # 3 star 1.5 ton near full power: about 1.5 kW


def test_fridge_follows_bee_star_bands():
    for t, lines in (("frost_free", cat.FROST_FREE), ("direct", cat.DIRECT_COOL)):
        for s in "12345":
            y = cat.fridge_year({"type": t, "litres": "250", "star": s})
            i = int(s) - 1
            assert y < lines[i][0] * 250 + lines[i][1]                         # under its band's upper line
            if s != "5":
                assert y >= lines[i + 1][0] * 250 + lines[i + 1][1]          # and above the next star's line


def test_usage_units_per_kind(client):
    register(client)
    year = dt.date.today().year
    days = days_in(year)
    fridge = {"kind": "fridge", "qty": 1, "use": 0, "choice": {"type": "frost_free", "litres": "250", "star": "3"}}
    out = client.post("/api/appliances", json=body(appliances=[fridge])).json()
    assert out["total_kwh"] == pytest.approx(cat.fridge_year(fridge["choice"]) / 365 * sum(days), abs=0.5)   # always on
    washer = {"kind": "washer", "qty": 1, "use": 7, "choice": {"type": "front", "kg": "8"}}
    out = client.post("/api/appliances", json=body(appliances=[washer])).json()
    assert out["total_kwh"] == pytest.approx(0.07 * 8 * sum(days), abs=0.5)                                  # 7 washes a week = 1 a day
    geyser = {"kind": "geyser", "qty": 1, "use": 2, "months": [1], "choice": {"type": "instant"}}
    out = client.post("/api/appliances", json=body(appliances=[geyser])).json()
    assert out["total_kwh"] == pytest.approx(cat.BATH_KWH * 2 * 31, abs=0.1)                                 # 2 baths a day in January
    assert out["breakdown"][0]["detail"] == "Instant" and out["breakdown"][0]["stars"] is None              # stars don't apply


def test_days_per_week_scales_use(client):
    register(client)
    pc = {"kind": "desktop", "qty": 1, "use": 10}
    a = client.post("/api/appliances", json=body(appliances=[pc])).json()
    b = client.post("/api/appliances", json=body(appliances=[{**pc, "days_per_week": 5}])).json()
    assert b["total_kwh"] == pytest.approx(a["total_kwh"] * 5 / 7, rel=0.001)


def test_house_and_mall_allowed_without_comparison(client):
    register(client)
    out = client.post("/api/appliances", json=body(building_type="House", floor_area_m2=None)).json()
    assert out["cross_check"] is None and any("no real-building comparison" in w for w in out["warnings"])
    assert client.post("/api/appliances", json=body(building_type="Shopping mall")).status_code == 200


def test_catalogue_is_public_and_matches_server_maths(client):
    c = client.get("/api/appliances/catalogue").json()
    ac = next(k for k in c["kinds"] if k["kind"] == "ac")
    assert ac["rates"]["split|1.5|3|hot"] == pytest.approx(cat.rate("ac", AC["choice"]), abs=1e-4)
    assert {k["kind"] for k in c["kinds"] if k["watts"]} == cat.WATTS_KINDS
    assert all("rates" in k for k in c["kinds"] if k["kind"] not in cat.WATTS_KINDS)


@pytest.mark.parametrize("bad", [
    {"building_type": "Spaceship"},
    {"appliances": []},
    {"appliances": [{**LIGHTS, "watts": -5}]},
    {"appliances": [{"kind": "light", "qty": 1, "use": 1}]},                   # lights need watts
    {"appliances": [{**LIGHTS, "use": 25}]},
    {"appliances": [{**LIGHTS, "months": [13]}]},
    {"appliances": [{**LIGHTS, "price": 9}]},
    {"appliances": [{**AC, "kind": "rocket"}]},
    {"appliances": [{**AC, "choice": {"tons": "9"}}]},                         # not a size we offer
    {"appliances": [{**AC, "choice": {"star": "6"}}]},
    {"is_admin": True},
])
def test_invalid_appliance_input(client, bad):
    register(client)
    assert client.post("/api/appliances", json=body(**bad)).status_code == 422


def test_appliances_need_sign_in(client):
    with_csrf(client)
    assert client.post("/api/appliances", json=body()).status_code == 401


def test_forecast_includes_humidity_and_hourly_curve(client):
    from conftest import forecast_body
    register(client)
    out = client.post("/api/forecast", json=forecast_body()).json()
    assert 0 <= out["days"][0]["humidity"] <= 100
    hp = out["hourly"]
    assert hp and len(hp["weekday"]["share"]) == 24 and sum(hp["weekday"]["share"]) == pytest.approx(1, abs=0.01)
