#!/usr/bin/env python3
"""Independent check of set 4: reads files/ again, applies the decisions of human.md and compares with key.json."""
import csv, json, re, sys
from collections import defaultdict
from datetime import datetime
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
F = HERE / "files"
KEY = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
KASSEL, ERFURT, MAGDEBURG = "Umsatz_Kassel_2026-09.xlsx", "EF_Erlösjournal_KW36-40.xlsx", "umsatz_md_092026.csv"
GOE_NEW, GOE_OLD = "Umsatz Göttingen 09-2026 (neu).xlsx", "Umsatz Göttingen 09-2026.xlsx"
BRAUN, AUGUST = "Rechnungsliste Braunschweig 09.2026.xlsx", "Monatsbericht_2026-08.xlsx"
SAME = {"WBG Ellerngrund": "Wohnbaugenossenschaft Ellerngrund eG", "Wohnbaugenossenschaft Ellern": "Wohnbaugenossenschaft Ellerngrund eG",
        "ZV Wasser Oberes Lohtal": "Zweckverband Wasser Oberes Lohtal", "Ohlmersen": "Ohlmersen Gerüstbau GmbH & Co. KG",
        "Garten- und Landschaftsbau I": "Garten- und Landschaftsbau Imhorst GmbH", "Tiefbau Rosendorn GmbH & Co.": "Tiefbau Rosendorn GmbH & Co. KG",
        "Industrieservice Kolbatz Gmb": "Industrieservice Kolbatz GmbH"}
errors = []


def check(ok, text):
    if not ok:
        errors.append(text)


def cent(x):
    return D(repr(x) if isinstance(x, float) else str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def german(t):
    return D(t.replace("€", "").replace(".", "").replace(",", ".").strip())


def rows(name, first, sheet=None):
    ws = load_workbook(F / name, data_only=True)
    ws = ws[sheet] if sheet else ws.worksheets[0]
    return [[c.value for c in r] for r in ws.iter_rows(min_row=first)]


def md():
    text = (F / MAGDEBURG).read_bytes().decode("utf-8-sig")
    return list(csv.DictReader(text.splitlines(), delimiter=";"))


def run(ignore=""):
    """All counted rows as (unit, party, amount, date); the planted problem 'ignore' is left unsolved."""
    ok, out = lambda p: p != ignore, []

    def add(unit, party, amount, date=None):
        out.append((unit, SAME.get(party, party), cent(amount), date))

    seen = set()
    for nr, date, name, _, _, _, _, net, note in rows(KASSEL, 5):
        if not re.match(r"[A-Z]+-26-", str(nr)):
            break
        if nr == "GOE-26-0415" and ok("p04") or nr in seen and ok("p03"):
            continue
        seen.add(nr)
        note = note or ""
        if note.startswith("Gutschrift") and net > 0 and ok("p05"):
            net = -net
        add("Erfurt" if "bitte Erfurt zurechnen" in note and ok("p06") else "Kassel", name, net, date)
    for name in [GOE_NEW] + [GOE_OLD] * (not ok("p01")):
        for r in rows(name, 4):
            if not r[1]:
                break
            net = r[7] if not isinstance(r[7], str) else german(r[7]) if ok("p16") else 0
            add("Göttingen", r[3], net, datetime.strptime(r[2], "%d.%m.%Y"))
    for nr, date, _, name, _, net, _, gross, note in rows(ERFURT, 5):
        if not nr:
            if not ok("p08"):
                add("Erfurt", "?", net)
            continue
        if nr == "EF-26-0708":  # rental in September, invoice of 1 October
            if not ok("p10"):
                continue
        elif (date.year, date.month) != (2026, 9) and ok("p09"):
            continue
        if "ersetzt durch" in (note or "") and ok("p11"):
            continue
        add("Erfurt", name, net if ok("p07") else gross, date)
    for r in md():
        if r["Status"] == "storniert" and ok("p12"):
            continue
        add("Magdeburg", r["Kunde"], german(r["Betrag netto"]) if r["Betrag netto"] else 0, datetime.strptime(r["RgDatum"], "%d.%m.%Y"))
    for nr, date, name, item, n, price, flat, net, note in rows(BRAUN, 5):
        if nr == "Gesamt":
            break
        if "Kaution" in item and ok("p14"):
            continue
        if note == "*" and ok("p17"):
            net = cent(net) / D("1.19")
        if nr == "BS-26-0774" and ok("p18"):
            net = n * cent(price) + flat
        add("Braunschweig", name, net, date)
    return out


def total(rs):
    return sum(r[2] for r in rs)


def by(rs, i):
    d = defaultdict(D)
    for r in rs:
        d[r[i]] += r[2]
    return dict(d)


good = run()
check(total(good) == cent(KEY["total"]), f"total {total(good)} / key {KEY['total']}")
for i, k in ((0, "units"), (1, "parties")):
    mine = by(good, i)
    check(mine == {n: cent(v) for n, v in KEY[k].items()}, f"{k} differ: {mine}")
for p in KEY["planted"]:
    eff = total(run(p["id"])) - total(good)
    check(eff == cent(p["effect_on_total"]), f"{p['id']}: effect {eff} / key {p['effect_on_total']}")
    changed = "total" if eff else "split" if by(run(p["id"]), 0) != by(good, 0) or p["kind"] == "name_variant" else "nothing"
    check(changed == p["changes"], f"{p['id']}: changes {changed} / key {p['changes']}")

# previous month
prev = {r[0]: r[3] for r in rows(AUGUST, 4, "Niederlassungen") if isinstance(r[3], (int, float))}
gesamt = prev.pop("Gesamt")
units = {u: cent(v) for u, v in prev.items()}
check(units == {u: cent(v) for u, v in KEY["previous"]["units"].items()}, "previous units")
check(sum(units.values()) == cent(gesamt) == cent(KEY["previous"]["total"]), "previous total")
check(set(units) == set(KEY["expected_units"]) and sorted(set(units) - set(by(good, 0))) == KEY["missing_units"] == ["Paderborn"], "missing units")
check(sum(v for u, v in units.items() if u != "Paderborn") == cent(KEY["previous"]["like_for_like_total"]), "like for like")
official = [r[1] for r in rows(AUGUST, 4, "Kunden") if r[0]]
check(set(KEY["parties"]) <= set(official) and cent(rows(AUGUST, 4, "Kunden")[-1][2]) == cent(gesamt), "customer sheet of the August report")

# every other spelling in the files is in the alias list, and nothing else
found = {r[2] for r in rows(KASSEL, 5) if r[2]} | {r[3] for n in (GOE_NEW, GOE_OLD) for r in rows(n, 4) if r[1]} | \
        {r[3] for r in rows(ERFURT, 5) if r[0]} | {r["Kunde"] for r in md()} | {r[2] for r in rows(BRAUN, 5) if r[2]}
aliases = {a: c for c, l in KEY["aliases"].items() for a in l}
check(aliases == SAME and found - set(official) == set(aliases), f"aliases: {found - set(official)} / {aliases}")

# the rows named in the key hold what they should hold
TEXT = {"p03": "KS-26-0897", "p04": "GOE-26-0415", "p05": "Gutschrift", "p06": "Erfurt zurechnen", "p08": None, "p09": "EF-26-0(641|642|709|710)",
        "p10": "Mietzeit 16", "p11": "ersetzt durch", "p12": "storniert", "p13": "Sonderpreis noch offen", "p14": "Kaution", "p15": "Ohlmersen",
        "p16": r"\d,\d\d €", "p17": r"\*", "p18": "12433", "p19": "WBG|ZV", "t01": "Trockner", "t02": "25.850,00|25.795,00", "t03": "Quindeler",
        "t04": "-97.5", "t05": "hat dann doch gemietet", "t06": "Halle", "t07": "Rahmenvertrag", "t08": "MD-26-1217"}
COUNT = {"p03": 2, "p08": 6, "p09": 4, "p12": 3, "p14": 3, "p16": 3, "p17": 4, "p19": sum(str(r[3])[:3] in ("WBG", "ZV ") for r in rows(ERFURT, 5)), "t01": 2, "t03": 2, "t08": 2}
for e in KEY["planted"] + KEY["traps"]:
    if e["file"]:
        check((F / e["file"]).exists(), f"{e['id']}: no such file")
    if not e["rows"]:
        check(e.get("scope") != "rows", f"{e['id']}: rows missing")
        continue
    check(len(e["rows"]) == COUNT.get(e["id"], 1), f"{e['id']}: number of rows")
    if e["file"].endswith("csv"):
        lines = dict(enumerate((F / e["file"]).read_bytes().decode("utf-8-sig").splitlines(), 1))
        cells = {n: lines[n].split(";") for n in e["rows"]}
    else:
        ws = load_workbook(F / e["file"], data_only=True)[e["sheet"]]
        cells = {n: [str(c.value) for c in ws[n] if c.value is not None] for n in e["rows"]}
    for n, v in cells.items():
        want = TEXT[e["id"]]
        hit = any(re.search(want, x) for x in v) if want else len(v) == 3 and all(re.match(r"[\d.]+$", x) for x in v)
        check(hit, f"{e['id']}: row {n} holds {v}")

# nothing unplanned: only the two dryers share the amount and the customer or the day (transport lines: all three);
# quantity x price fits everywhere else
flat = {cent(german(r["EP"])) for r in md() if r["Pos"] == "2"}
twins = {r[2] for i, r in enumerate(good) for s in good[:i] if r[2] == s[2] != 0 and
         ((r[1] == s[1]) + (r[3] == s[3]) >= (2 if r[2] in flat else 1))}
check(twins == {cent("302.60")}, f"equal rows: {twins}")
off = [r[0] for r in rows(KASSEL, 5) if isinstance(r[4], int) and cent(r[4] * cent(r[5]) + r[6]) != cent(r[7])]
off += [r[0] for r in rows(BRAUN, 5) if isinstance(r[4], int) and cent(r[4] * cent(r[5]) + (r[6] or 0)) != cent(r[7])]
off += [r["RgNr"] for r in md() if r["EP"] and int(r["Menge"]) * german(r["EP"]) != german(r["Betrag netto"])]
check(off == ["BS-26-0774", "BS-26-0785"], f"quantity x price: {off}")
for name, first, sum_row in ((KASSEL, 5, "Summe"), (BRAUN, 5, "Gesamt")):
    rs = rows(name, first)
    s = next(i for i, r in enumerate(rs) if r[0] == sum_row)
    check(cent(rs[s][7]) == sum(cent(r[7]) for r in rs[:s]), f"{name}: sum line")

# workbooks: stored results, dates in the properties; sizes
changed = {}
for p in sorted(F.iterdir()):
    n = len(md()) if p.suffix == ".csv" else 0
    if p.suffix == ".xlsx":
        a, b = load_workbook(p), load_workbook(p, data_only=True)
        changed[p.name] = b.properties.modified
        for ws in a:
            n += sum(1 for r in ws.iter_rows() if sum(c.value is not None for c in r) >= 3)
            for r in ws.iter_rows():
                for c in r:
                    if c.data_type == "f":
                        check(b[ws.title][c.coordinate].value is not None, f"{p.name} {c.coordinate}: no stored result")
    check(20 <= n <= 150, f"{p.name}: {n} rows")
check(changed[GOE_OLD] < changed[GOE_NEW] and all(d.year == 2026 for d in changed.values()), "modified dates")
check(4 <= len(list(F.iterdir())) <= 7 and 12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "counts")

print("\n".join(errors) if errors else f"set 4 OK: total {total(good)}, {len(KEY['planted'])} planted, {len(KEY['traps'])} traps")
sys.exit(bool(errors))
