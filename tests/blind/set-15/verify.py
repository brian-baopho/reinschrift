#!/usr/bin/env python3
"""set-15: reads the finished files again, applies the decisions of human.md and compares everything with key.json."""
import csv, json, re, sys
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal as Dec, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
KEY = json.loads((HERE / "key.json").read_text("utf-8")); HUMAN = (HERE / "human.md").read_text("utf-8")
LUB, SHOPS, ONL, ONL2, MP, GAS, LUZ = ("Kassenbericht_Luebeck_2027-01.csv", "Shops_Kiel_Husum_Jan27.xlsx", "onlineshop_products_2027-01.csv", "onlineshop_products_2027-01 (1).csv",
                                       "Marketplace orders January.xlsx", "Gastro Umsatz Jan 2027.xlsx", "Umsatz Luzern 01.2027.xlsx")
bad = []
def check(ok, *what):
    if not ok: bad.append(" ".join(map(str, what)))
def r2(x): return x.quantize(Dec("0.01"), ROUND_HALF_UP)
def dec(v): return Dec(repr(v)) if isinstance(v, (int, float)) else None
def german(t): return Dec(t.replace(".", "").replace(",", "."))
def swiss(t): check(re.fullmatch(r"Fr\. \d{1,3}('\d{3})*\.(\d\d|–)", t), LUZ, t); return Dec(t[4:].replace("'", "").replace(".–", ".00"))
BOOK = {f: load_workbook(HERE / "files" / f, data_only=True) for f in (SHOPS, MP, GAS, LUZ)}
def table(f, sheet, first):
    """(row number, {column title: value}) for every row below the line whose first cell is `first`."""
    rows = [[c.value for c in r] for r in BOOK[f][sheet].iter_rows()]
    top = next(i for i, r in enumerate(rows) if r[0] == first)
    return [(i + 1, dict(zip(rows[top], r))) for i, r in enumerate(rows) if i > top and any(v is not None for v in r)]
TILL = (HERE / "files" / LUB).read_bytes().decode("cp1252").split("\r\n"); check(TILL.pop() == "" and "€" in TILL[2] and "inkl. MwSt." in TILL[2], LUB, "text")
TILL = [t.split(";") for t in TILL]

# rate and product names are taken from human.md itself
CHF = Dec(re.search(r"1 Swiss franc = ([\d.]+) euros", HUMAN)[1]); MEANS = {}
for name, others in re.findall(r"^- ([^:\n]+): (.+)$", HUMAN.split("These belong together:")[1], re.M):
    for o in [name, *others.split("; ")]: check(o not in MEANS, "name twice", o); MEANS[o] = name
HARMLESS = {None, "neue Röstung seit 11.01.", "Restposten", "Aktion nach Weihnachten", "Vorführgerät steht im Laden", "eine Woche ausverkauft", "Umtausch gegen Größe 4 geht nicht", "gift wrap",
            "customer asked for an invoice", "left with neighbour", "sent to a parcel shop", "Erstausstattung 9 Häuser", "Rückgabe, 6 Stück defekt", "Februar-Lieferung storniert", "Lieferung montags",
            "Selbstabholer", "mit Gravur", "Preis gilt bis Ende März", "neue Röstung seit 18.1.", "steht jetzt bei der Kasse", "Nachschub bestellt"}

def collect(skip=None):
    """Every amount that counts in January and in December as (unit, product, euros); `skip` is the one planted problem that is ignored."""
    out, prev, hit, counted, names = [], [], defaultdict(list), Counter(), defaultdict(set)
    def add(unit, f, row, shown, now, last=None):
        who = MEANS[shown] if shown else None
        if shown: names[who].add(shown)
        if (skip == "p05" and f == LUB) or (skip == "p20" and f in (MP, LUZ)): who = shown
        if now is not None: out.append((unit, who, now)); counted[f, row] += 1
        if last is not None: prev.append((unit, who, last))
    def solved(p, *rows):
        hit[p] += rows; return skip != p
    top = next(i for i, r in enumerate(TILL) if r[0] == "Art.-Nr."); hit["p01"], hit["p03"], hit["p05"] = [top + 1], [top + 1], [top + 1]
    for i, r in enumerate((dict(zip(TILL[top], x)) for x in TILL[top + 1:]), top + 2):
        now, last = german(r["Umsatz"]), german(r["Umsatz VM"])
        if not r["Art.-Nr."].isdigit():
            check(re.fullmatch(r"WG \d+|GESAMT", r["Art.-Nr."]) and r["MwSt"] == "", LUB, i)
            if not solved("p02", i): add("Lübeck", LUB, i, None, now)
            continue
        if r["MwSt"] == "0":
            check(r["Artikel"] == "GUTSCHEIN VERKAUF", LUB, i)
            if not solved("p04", i): add("Lübeck", LUB, i, None, now, last)
            continue
        check(r["MwSt"] == ("7" if r["Art.-Nr."] < "2000" else "19"), LUB, i, "VAT"); f = 1 + Dec(r["MwSt"]) / 100
        add("Lübeck", LUB, i, r["Artikel"], now if skip == "p01" else r2(now / f), r2(last / f))
    each = {}                                       # what one piece costs without VAT, from the online shop
    for i, r in enumerate(csv.DictReader(open(HERE / "files" / ONL, encoding="utf-8", newline="")), 2):
        gross, disc, back, vat, tot = (Dec(r[k]) for k in ("gross_sales", "discounts", "returns", "vat", "total_sales")); n = gross + disc + back
        check(n == tot - vat and disc <= 0 and back <= 0, ONL, i); each[r["title"]] = gross / int(r["units"])
        if not r["net_sales"]:
            if not solved("p11", i): n = None
        else: check(Dec(r["net_sales"]) == n, ONL, i)
        for u in range(2 if skip == "p10" else 1): add("Online Shop", ONL if not u else ONL2, i, r["title"], n, Dec(r["net_sales_prev_month"]) if not u else None)
    for unit in ("Kiel", "Husum", "Kiel (alt)"):
        total = Dec(0)
        for i, r in table(SHOPS, unit, "Artikel"):
            now, last = dec(r["Umsatz netto Januar"]), dec(r["Umsatz netto Dezember"]); check(r["Bemerkung"] in HARMLESS, SHOPS, unit, i)
            if r["Artikel"] == "Summe":
                if now != total: hit["p08"].append(i); check(unit == "Husum" and now - total == Dec("118.35"), SHOPS, unit, i, "sum")
                continue
            total += now; right = r2(each[r["Artikel"]] * r["Stück"])
            if abs(now - right) > Dec("0.10"):
                check(unit == "Kiel" and r["Artikel"] == "Handmühle Takel" and right == Dec("224.37") == now / 10 + Dec("0.00"), SHOPS, unit, i, now, right)
                if solved("p09", i): now = right
            if unit != "Kiel (alt)": add(unit, (SHOPS, unit), i, r["Artikel"], now, last)
            elif skip == "p07": add("Kiel", (SHOPS, unit), i, r["Artikel"], now)
    for i, r in table(SHOPS, "Übersicht", "Shop"):
        if not solved("p06", i): add("Kiel" if r["Shop"] == "Summe" else r["Shop"], (SHOPS, "Übersicht"), i, None, dec(r["Januar 2027"]))
    hit["p07"], hit["p20"], hit["p18"], hit["p19"] = [1], [4], [4], [4]
    orders = {}
    for i, r in table(MP, "Orders", "Order ID"):
        v, same = dec(r["Item total"]), [r[k] for k in ("Order date", "Ship to", "Item", "Qty", "Unit price", "Status")]
        check(r2(v) == r["Qty"] * dec(r["Unit price"]) and dec(r["Payout"]) < v, MP, i); v = r2(v); names[MEANS[r["Item"]]].add(r["Item"])
        if r["Order ID"] in orders:
            check(orders[r["Order ID"]][1] == same, MP, i); hit["p13"] += [orders[r["Order ID"]][0], i]
            if skip != "p13": continue
        orders[r["Order ID"]] = i, same
        if r["Status"] == "Cancelled" and solved("p12", i): continue
        check(r["Status"] in ("Delivered", "Shipped", "Cancelled"), MP, i, r["Status"])
        if "test purchase" in (r["Note"] or ""):
            if solved("p14", i): continue
        else: check(r["Note"] in HARMLESS, MP, i, r["Note"])
        if (r["Order date"].year, r["Order date"].month) != (2027, 1) and solved("p15", i): continue
        add("Marketplace", MP, i, r["Item"], v)
    for i, r in table(GAS, "Gastro", "Kunde"):
        if r["Kunde"].startswith("Rückfragen"): continue
        v, right = dec(r["Umsatz Januar"]), r["Menge"] * dec(r["Preis"])
        if abs(v - right) > Dec("0.001"):
            if solved("p16", i): v = right
        else: v = right
        if "in Kommission" in (r["Bemerkung"] or ""):
            if solved("p17", i): v = None
        else: check(r["Bemerkung"] in HARMLESS, GAS, i, r["Bemerkung"])
        check(right >= 0 or r["Bemerkung"].startswith("Rückgabe"), GAS, i, "negative"); add("Gastro", GAS, i, r["Artikel"], v, dec(r["Umsatz Dezember"]))
    for i, r in table(LUZ, "Tabelle1", "Artikel"):
        if r["Artikel"].startswith("Mit der Kasse"): continue
        now, last = swiss(r["Umsatz Jan 27"]), swiss(r["Umsatz Dez 26"]); check(r["Bemerkung"] in HARMLESS, LUZ, i)
        add("Luzern", LUZ, i, r["Artikel"], None if skip == "p19" else now if skip == "p18" else r2(now * CHF), r2(last * CHF))
    return out, prev, hit, counted, names

def by(out, k):
    s = defaultdict(Dec)
    for o in out: s[o[k]] += o[2]
    return {a: float(b) for a, b in s.items()}
def total(out): return sum((o[2] for o in out), Dec(0))

base, prev, hit, counted, names = collect(); p = KEY["previous"]
check(float(total(base)) == KEY["total"], "total", total(base), KEY["total"])
check(by(base, 0) == KEY["units"], "units", by(base, 0)); check(by(base, 1) == KEY["parties"], "parties", by(base, 1))
check({k: sorted(v - {k}) for k, v in names.items() if v - {k}} == KEY["aliases"], "aliases", names)
check(set(MEANS) == set().union(*names.values()), "names in human.md", set(MEANS) ^ set().union(*names.values()))
check({"CHF": float(CHF)} == KEY["rates"], "rate")
check(by(prev, 0) == p["units"] and float(total(prev)) == p["total"], "December", by(prev, 0), total(prev))
check(float(sum(v for u, _, v in prev if u in KEY["units"])) == p["like_for_like_total"] and set(KEY["units"]) - set(p["units"]) == {"Marketplace"}, "like for like")
check(set(KEY["expected_units"]) == set(KEY["units"]) and KEY["missing_units"] == [], "missing units")

# every planted problem: ignore only this one and compare the difference; compare the rows
for q in KEY["planted"]:
    other = collect(q["id"])[0]
    check(float(total(other) - total(base)) == q["effect_on_total"], q["id"], "effect", total(other) - total(base), q["effect_on_total"])
    want = "total" if q["effect_on_total"] else "split" if by(other, 0) != by(base, 0) or by(other, 1) != by(base, 1) else "nothing"
    check(want == q["changes"], q["id"], "changes", want)
    check(sorted(hit[q["id"]]) == q["rows"], q["id"], "rows", hit[q["id"]], q["rows"])
for t in KEY["traps"]:
    if t["id"] in ("t01", "t02", "t08"): check(all(BOOK[t["file"]][t["sheet"]].cell(r, 1).value for r in t["rows"]), t["id"])
    else: check(t["rows"] and all(counted[(t["file"], t["sheet"]) if t["file"] == SHOPS else t["file"], r] == 1 for r in t["rows"]), t["id"], "trap rows must count")

# form: files, printed sums, hidden sheet, cached values, properties, schema
KINDS = set("old_version duplicate total_row currency number_format date_format other_month name_variant missing_file unit_scale gross_net sign cancelled "
            "typo_amount hidden broken_cell checksum text_note header other".split())
files = sorted(x.name for x in (HERE / "files").iterdir()); check(len(files) == 7, files)
check((HERE / "files" / ONL).read_bytes() == (HERE / "files" / ONL2).read_bytes(), "the two online files must be the same")
body = [x for x in TILL[5:] if x[0].isdigit()]
for c in (4, 5, 6):
    check(sum(german(x[c]) for x in body) == german(TILL[-1][c]) == sum(german(x[c]) for x in TILL if x[0].startswith("WG")), LUB, "printed sums", c)
check([(s.title, s.sheet_state) for s in BOOK[SHOPS]] == [("Übersicht", "visible"), ("Kiel", "visible"), ("Husum", "visible"), ("Kiel (alt)", "hidden")], SHOPS, "sheets")
for f, wb in BOOK.items():
    raw = load_workbook(HERE / "files" / f); n = 0
    for s in raw:
        for row in s.iter_rows():
            n += sum(c.value is not None for c in row) >= 2
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    v = wb[s.title][c.coordinate].value; check(isinstance(v, (int, float)), f, c.coordinate, "no cached value", v)
    check(20 <= n <= 150, f, n, "rows")
check(20 <= len(body) <= 150, "csv rows"); check(BOOK[SHOPS].properties.modified == datetime(2027, 2, 2, 10, 6), "modified date")
text = " ".join(files + [";".join(x) for x in TILL] + [str(c.value) for wb in BOOK.values() for s in wb for row in s.iter_rows() for c in row if c.value])
for u, others in KEY["unit_aliases"].items(): check(all(o in text for o in others) and u in KEY["expected_units"], "unit names", u, others)
check(12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "numbers of problems and traps")
for q in KEY["planted"] + KEY["traps"]:
    check(q["file"] in files and (q["sheet"] is None if q["file"].endswith("csv") else q["sheet"] in BOOK[q["file"]].sheetnames), q["id"], "place")
    if "kind" in q: check(q["kind"] in KINDS and q["scope"] in ("rows", "column", "sheet", "file"), q["id"], "kind")
print("\n".join(bad) if bad else f"set-15 OK: total {total(base)}, {len(KEY['planted'])} problems and {len(KEY['traps'])} traps checked")
sys.exit(bool(bad))
