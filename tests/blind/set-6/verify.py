#!/usr/bin/env python3
"""Independent check of set 6: reads files/ again, applies the decisions of human.md and compares with key.json."""
import csv, json, re, sys
from collections import Counter, defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
F = HERE / "files"
KEY = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
HUMAN = (HERE / "human.md").read_text(encoding="utf-8")
SHOPS, DEALERS, BASEL = "Filialen_November_2025.xlsx", "Fachhandel_RgAusgang_Nov25.xlsx", "Basel_November.xlsx"
ONE, TWO, MARKET = "onlineshop_2025-11_teil1.csv", "onlineshop_2025-11_teil2.csv", "marketplace_payout_report_2025-11.csv"
errors = []


def check(ok, text):
    if not ok:
        errors.append(text)


def cent(x):
    return D(repr(x) if isinstance(x, float) else str(x)).quantize(D("0.01"), ROUND_HALF_UP)


# what human.md says: rate, dealer price, the plate without a number, other names
CHF = D(re.search(r"1 Swiss franc = ([\d.]+) euros", HUMAN)[1])
bowl, bowl_price = re.search(r"dealer price of the bowl (.+) is ([\d.]+) euros", HUMAN).groups()
plate, plate_invoice, plate_name = re.search(r'The "(.+)" on invoice (\S+) is (.+)\.', HUMAN).groups()
english, swiss = (dict(re.findall(r"^- (.+?) = (.+)$", part, re.M)) for part in HUMAN.split("Names on the marketplace:")[1].split("Names in Basel:"))
SAME = {**english, **swiss, plate: plate_name}


def rows(name, first, sheet=None):
    ws = load_workbook(F / name, data_only=True)
    ws = ws[sheet] if sheet else ws.worksheets[0]
    return [[c.value for c in r] for r in ws.iter_rows(min_row=first)]


def online(name):
    return list(csv.DictReader((F / name).read_bytes().decode("cp1252").splitlines(), delimiter=";"))


def market():
    return list(csv.DictReader((F / MARKET).read_text(encoding="utf-8").splitlines()))


def german(t, minus=True):
    v = D(t.rstrip("-").replace(".", "").replace(",", "."))
    return -v if t.endswith("-") and minus else v


def run(ignore=""):
    """All counted rows as (unit, product, amount, more); the planted problem 'ignore' is left unsolved."""
    ok, out = lambda p: p != ignore, []

    def add(unit, name, amount, *more):
        if ignore == "p13" and name in english or ignore == "p18" and name in swiss or ignore == "p19" and name == plate:
            product = name
        else:
            product = SAME.get(name, name)
        out.append((unit, product, cent(amount), more))

    for sheet, unit in (("Freiburg", "Laden Freiburg"), ("Lindau", "Laden Lindau"), ("Werksverkauf", "Werksverkauf Ebernau")) + \
                       ((("Freiburg (2)", "Laden Freiburg"),) if not ok("p01") else ()):
        for sku, name, n, amount, *_ in rows(SHOPS, 4, sheet):
            if sku == "Summe":
                break
            if not sku and ok("p05"):
                continue
            if sheet == "Lindau" and ok("p04"):
                amount = cent(amount) / (D("1.07") if name.startswith("Buch") else D("1.19"))
            add(unit, name, amount)
    if not ok("p02"):
        for r in rows(SHOPS, 5, "Übersicht"):
            if isinstance(r[2], (int, float)):
                add(r[0], "?", r[2])
    first = {r["Bestellnummer"] for r in online(ONE)}
    for part in (ONE, TWO):
        for r in online(part):
            if part == TWO and r["Bestellnummer"] in first and ok("p06") or r["Bestelldatum"][3:] != "11.2025" and ok("p07"):
                continue
            if r["Status"] == "storniert" and ok("p08") or r["Status"] == "retourniert" and ok("p09"):
                continue
            if "Rechnung kommt über Fachhandel" in r["Bemerkung"] and ok("p11"):
                continue
            add("Onlineshop", r["Artikel"], german(r["Betrag netto"], ok("p10")), r["Bestelldatum"], r["Menge"], r["Bestellnummer"])
    for r in market():
        add("Marktplatz", r["product_title"], D(r["sales_excl_vat" if ok("p12") else "payout"].replace(",", "")))
    for nr, date, who, _, name, n, price, rebate, amount, note in rows(DEALERS, 5):
        if nr == "Summe":
            break
        if "Kommission" in (note or "") and ok("p17"):
            continue
        if name == bowl and cent(price) != D(bowl_price) and ok("p16"):
            amount = n * D(bowl_price) * (100 - rebate) / 100
        check(name != plate or nr == plate_invoice, "plate without a number on another invoice")
        add("Fachhandel", name, amount, date, who, name, n)
    for _, name, n, amount in rows(BASEL, 5):
        if not n or _ == "Total":
            break
        check(isinstance(amount, str), "Basel: amount is not text")
        v = D(re.sub("['’]", "", amount)) if ok("p15") or not re.search("['’]", amount) else D(0)
        check(v * CHF % D("0.01") != D("0.005"), f"half a cent: {amount}")
        add("Tochter Basel", name, v * (CHF if ok("p14") else 1))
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
check(KEY["rates"] == {"CHF": float(CHF)}, "rate")
for p in KEY["planted"]:
    other = run(p["id"])
    eff = total(other) - total(good)
    check(eff == cent(p["effect_on_total"]), f"{p['id']}: effect {eff} / key {p['effect_on_total']}")
    changed = "total" if eff else "split" if by(other, 0) != by(good, 0) or by(other, 1) != by(good, 1) else "nothing"
    check(changed == p["changes"], f"{p['id']}: changes {changed} / key {p['changes']}")

# previous month: overview, and the same figures from the shop sheets
over = {r[0]: r[1] for r in rows(SHOPS, 5, "Übersicht")}
whole = over.pop("Summe")
units = {u: cent(v) for u, v in over.items()}
check(units == {u: cent(v) for u, v in KEY["previous"]["units"].items()}, "previous units")
check(sum(units.values()) == cent(whole) == cent(KEY["previous"]["total"]), "previous total")
check(set(units) == set(KEY["expected_units"]) and sorted(set(units) - set(by(good, 0))) == KEY["missing_units"] == ["Tochter Utrecht"], "missing units")
check(sum(v for u, v in units.items() if u != "Tochter Utrecht") == cent(KEY["previous"]["like_for_like_total"]), "like for like")
sheets = {s: [r for r in rows(SHOPS, 4, s) if r[2] is not None] for s in ("Freiburg", "Freiburg (2)", "Lindau", "Werksverkauf")}
october = {s: sum(cent(cent(r[4]) / (1 if s != "Lindau" else D("1.07") if r[0] == "Z320" else D("1.19"))) for r in t[:-1] if r[4]) for s, t in sheets.items()}
check([october["Freiburg"], october["Lindau"], october["Werksverkauf"]] == list(units.values())[:3], f"October in the shop sheets: {october}")
check(october["Freiburg (2)"] == october["Freiburg"] and all(a[2] <= b[2] for a, b in zip(sheets["Freiburg (2)"][:-1], sheets["Freiburg"])), "interim sheet")

# sums: the sheet of the Werksverkauf is short by its last two rows, all others fit; the overview takes over the three sums
for s, t in sheets.items():
    gap = sum(cent(r[3]) for r in t[:-1]) - cent(t[-1][3])
    check(gap == (sum(cent(r[3]) for r in t[-3:-1]) if s == "Werksverkauf" else 0), f"{s}: sum line, gap {gap}")
    if s == "Werksverkauf":
        check(f"{gap:,.2f} EUR" in next(p["what"] for p in KEY["planted"] if p["kind"] == "checksum"), "gap in the sentence of p03")
check([cent(r[2]) for r in rows(SHOPS, 5, "Übersicht")[:3]] == [cent(sheets[s][-1][3]) for s in ("Freiburg", "Lindau", "Werksverkauf")], "overview, November")
dealer = rows(DEALERS, 5)
check(cent(dealer[-1][8]) == sum(cent(r[8]) for r in dealer[:-1]), "Fachhandel: sum line")
basel = rows(BASEL, 5)
check(basel[-1][0] == "Total" and [sum(D(r[3].replace("’", "")) for r in basel[:-1]), sum(r[2] for r in basel[:-1])] == [D(basel[-1][3].replace("’", "")), basel[-1][2]], "Basel: total")

# every other product name in the files is in the alias list, and nothing else
found = {r[1] for t in sheets.values() for r in t if r[1]} | {r["Artikel"] for f in (ONE, TWO) for r in online(f)} | {r["product_title"] for r in market()} | \
        {r[4] for r in dealer if r[4]} | {r[1] for r in basel if r[1]}
aliases = {a: c for c, l in KEY["aliases"].items() for a in l}
check(aliases == SAME and found - set(KEY["parties"]) == set(aliases) | {"Geschenkgutscheine"}, f"aliases: {found - set(KEY['parties']) ^ set(aliases)}")

# the rows named in the key hold what they should hold, and no other row does
TEXT = {"p03": "^Summe$", "p05": "gutscheine", "p06": "^16.11.2025$", "p07": "^31.10.2025$", "p08": "^storniert$", "p09": "retourniert", "p10": "-$", "p11": r"2511-061\)",
        "p16": "^135$", "p17": "Kommission", "p18": "dl$|Gratin|Müesli|«", "p19": "^Teller 26 cm$", "t02": "^600$", "t03": "Birch bowl", "t04": "Rückgabe",
        "t06": r"Ersatz für \d+ \(storniert\)", "t07": "Muster", "t08": "Weihnachtsgeschenke"}
for e in KEY["planted"] + KEY["traps"]:
    if not e["file"]:
        continue
    check((F / e["file"]).exists(), f"{e['id']}: no such file")
    if e["file"].endswith("csv"):
        text = (F / e["file"]).read_bytes().decode("utf-8" if e["file"] == MARKET else "cp1252")
        table = list(csv.reader(text.splitlines(), delimiter="," if e["file"] == MARKET else ";"))
    else:
        table = rows(e["file"], 1, e["sheet"])
    for c in e.get("cells", []):
        letters, n = re.match(r"([A-Z])(\d+)$", c).groups()
        check(table[int(n) - 1][ord(letters) - 65] not in (None, ""), f"{e['id']}: cell {c} is empty")
    if not e["rows"]:
        check(e.get("scope") != "rows", f"{e['id']}: rows missing")
        continue
    if e["id"] == "t01":
        a, b = (table[n - 1] for n in e["rows"])
        check(a[0] != b[0] and a[1:] == b[1:], "t01: not equal")
        continue
    every = [n for n, r in enumerate(table, 1) if any(re.search(TEXT[e["id"]], str(x)) for x in r if x is not None)]
    if e["id"] == "p06":
        every = [n for n in every if table[n - 1][0] in {r["Bestellnummer"] for r in online(ONE)}]
    if e["id"] == "t06":
        every = [n for n, r in enumerate(table, 1) if r[0] == table[every[0] - 1][0]]
    check(e["rows"] == every, f"{e['id']}: rows {e['rows']} / found {every}")

# nothing unplanned
lines = online(ONE) + [r for r in online(TWO) if r["Bestellnummer"] not in {x["Bestellnummer"] for x in online(ONE)}]
equal = [k for k, n in Counter((r["Bestelldatum"], r["Art.-Nr."], r["Menge"]) for r in lines).items() if n > 1]
check(equal == [("08.11.2025", "L101", "2")], f"online shop, equal lines: {equal}")
keep = lambda f, skip: [{k: v for k, v in r.items() if k not in skip} for r in online(f)]
repeated = [r for r in keep(TWO, ("Status",)) if r["Bestellnummer"] in {x["Bestellnummer"] for x in online(ONE)}]
check(repeated == [r for r in keep(ONE, ("Status",)) if r["Bestelldatum"] == "16.11.2025"], "online shop: orders in both parts")
numbers = sorted({int(r["Bestellnummer"]) for r in lines})
check(numbers == list(range(numbers[0], numbers[-1] + 1)), "online shop: gap in the order numbers")
price = {}
for r in lines:
    if r["Menge"]:
        check(int(r["Menge"]) * german(r["Einzelpreis netto"]) == german(r["Betrag netto"]), f"online shop, order {r['Bestellnummer']}: quantity x price")
        check(price.setdefault(r["Artikel"], german(r["Einzelpreis netto"])) == german(r["Einzelpreis netto"]), f"price of {r['Artikel']}")
    else:
        check(any(x["Bestellnummer"] == r["Bestellnummer"] and x["Artikel"] == r["Artikel"] and x["Menge"] for x in lines), "refund without an order")
for r in online(TWO):
    m = re.search(r"Ersatz für (\d+)", r["Bemerkung"])
    if m:
        goods = lambda nr: [(x["Artikel"], x["Menge"]) for x in online(TWO) if x["Bestellnummer"] == nr]
        check(goods(m[1]) == goods(r["Bestellnummer"]) and all(x["Status"] == "storniert" for x in online(TWO) if x["Bestellnummer"] == m[1]), "replaced order")
for s in ("Freiburg", "Freiburg (2)", "Werksverkauf"):
    for r in sheets[s][:-1]:
        check(r[1] not in price or abs(cent(r[3]) - r[2] * price[r[1]]) <= abs(r[2]) * D("0.005") + D("0.005"), f"{s}: price of {r[1]}")
usual = defaultdict(set)
for nr, date, who, sku, name, n, p, rebate, amount, note in dealer[:-1]:
    check(cent(D(n) * cent(p) * (100 - rebate) / 100) == cent(amount), f"Fachhandel {nr}: quantity x price")
    usual[name].add(cent(p))
    usual[who].add(rebate if note != "Muster, kostenlos" else min(usual[who] or {0}))
check({k: v for k, v in usual.items() if len(v) > 1} == {bowl: {D("135.00"), D(bowl_price)}}, "Fachhandel: price or discount changes")
twins = [r for i, r in enumerate(dealer[:-1]) for s in dealer[:i] if r[8] == s[8] != 0 and (r[1] == s[1] or r[2] == s[2])]
check(not twins, f"Fachhandel, equal amounts: {twins}")
check(any(r[0] == "2511-061" and r[4] == "Becher Linde 300 ml" and r[5] == 24 for r in dealer), "invoice of the dealer order")
check(all(D(r["payout"].replace(",", "")) == D(r["sales_excl_vat"].replace(",", "")) + D(r["commission"].replace(",", "")) for r in market()), "marketplace: payout")

# workbooks: stored results, dates in the properties; sizes
for p in sorted(F.iterdir()):
    n = len(p.read_bytes().splitlines()) - 1 if p.suffix == ".csv" else 0
    if p.suffix == ".xlsx":
        a, b = load_workbook(p), load_workbook(p, data_only=True)
        check(b.properties.modified.isoformat()[:7] == "2025-12", f"{p.name}: modified date")
        check([ws.title for ws in b if ws.sheet_state != "visible"] == (["Freiburg (2)"] if p.name == SHOPS else []), f"{p.name}: hidden sheets")
        for ws in a:
            n += sum(1 for r in ws.iter_rows() if sum(c.value is not None for c in r) >= 3)
            for r in ws.iter_rows():
                for c in r:
                    if c.data_type == "f":
                        check(b[ws.title][c.coordinate].value is not None, f"{p.name} {c.coordinate}: no stored result")
    check(20 <= n <= 150, f"{p.name}: {n} rows")
check(4 <= len(list(F.iterdir())) <= 7 and 12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "counts")

print("\n".join(errors) if errors else f"set 6 OK: total {total(good)}, {len(KEY['planted'])} planted, {len(KEY['traps'])} traps")
sys.exit(bool(errors))
