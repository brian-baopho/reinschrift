#!/usr/bin/env python3
"""Second, independent look at set-9: reads the finished files, applies human.md and compares everything with key.json."""
import csv, datetime as dt, json, re, sys
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
KEY = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
HUMAN = (HERE / "human.md").read_text(encoding="utf-8")
LU, ER, LZ, WE = "Umsatz_Luebeck_Jan26.csv", "Erfurt Wochenumsätze Januar 2026.xlsx", "Luzern Januar 26.xlsx", "webshop_orders_2026-01.csv"
GK, MP, OV = "Großkunden Januar 2026.xlsx", "Marketplace statement Jan 2026.xlsx", "Umsatz 2025 Filialen und Kanäle.xlsx"
# rate, VAT and product names are read out of human.md, so what is missing there is missing here; the single decisions are typed in
CHF = D(re.search(r"1 CHF = (\d+\.\d+) EUR", HUMAN)[1])
VAT = {D("0.19"): D(re.search(r"divide it by (1\.\d\d)", HUMAN)[1]), D("0.07"): D(re.search(r"or by (1\.\d\d) for the two course books", HUMAN)[1])}
PRODUCT = {n: m[1] for m in re.finditer(r'^- ([^:"]+): (".*")$', HUMAN, re.M) for n in [m[1], *re.findall(r'"([^"]+)"', m[2])]}
SCHOOL, YEAR_TYPO = "W-70343", "R26-0009"
errors, books, names = [], {}, set()


def check(ok, *msg):
    if not ok:
        errors.append(" ".join(map(str, msg)))


def cent(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def book(name):
    if name not in books:
        books[name] = load_workbook(HERE / "files" / name, data_only=True)
    return books[name]


def grid(name, sheet, head):
    """Rows below the header as (row number, {column title: value})."""
    ws = book(name)[sheet]
    titles = [c.value for c in ws[head]]
    return [(r[0].row, dict(zip(titles, (c.value for c in r)))) for r in ws.iter_rows(min_row=head + 1)]


def bookings(skip=None):
    """All counting rows as (unit, product, euros). skip = id of the one problem that is ignored. hits = rows each rule touched."""
    out, hits = [], defaultdict(list)

    def hit(pid, row):
        hits[pid].append(row)
        return pid != skip

    german = lambda t: D(t.replace(".", "").replace(",", "."))
    done = D(0)
    for i, r in enumerate(csv.reader((HERE / "files" / LU).read_bytes().decode("cp1252").splitlines(), delimiter=";"), 1):
        if r[0].isdigit():
            fits, amount = int(r[3]) * german(r[4]), german(r[5])
            done += fits
            if fits != amount and hit("p13", i):
                amount = fits
            names.add(r[1])
            out.append(("Filiale Lübeck", r[1], amount))
        elif r[1] == "Summe":
            check(german(r[5]) == done, "Lübeck sum line", done)

    for i, r in grid(ER, "Januar", 4):
        if r["Artikel"] == "Summe":
            continue
        weeks = sum(D(str(v or 0)) for k, v in r.items() if k.startswith("KW"))
        gross = r["Summe"]
        if gross == "#REF!":
            gross = weeks if hit("p19", i) else 0
        else:
            check(cent(gross) == weeks, "Erfurt row", i, "weeks")
        if r["Artikel"] == "Reisekasten 24":
            hit("p16", i)
        names.add(r["Artikel"])
        out.append(("Filiale Erfurt", r["Artikel"], cent(cent(gross) / VAT[D(str(r["MwSt."]))]) if hit("p03", i) else cent(gross)))

    for i, r in grid(LZ, "Umsatz", 4):
        if r["Art.-Nr."] == "Total":
            continue
        amount = r["Umsatz"]
        if isinstance(amount, str):
            amount = amount.replace("\u2019", "") if hit("p02", i) else 0
        check(skip == "p02" or cent(amount) == cent(r["Anz."] * D(str(r["Preis"]))), "Luzern row", i, "quantity x price")
        names.add(r["Bezeichnung"])
        out.append(("Filiale Luzern", r["Bezeichnung"], cent(cent(amount) * CHF) if hit("p01", i) else cent(amount)))

    seen = {}
    for i, r in enumerate(csv.DictReader((HERE / "files" / WE).read_bytes().decode("utf-8").splitlines()), 2):
        amount, line = D(r["net_total"]), tuple(r.values())
        check(int(r["qty"]) * D(r["unit_price"]) == amount > 0 and r["created"].startswith("2026-01-"), "web shop line", i)
        if line in seen and hit("p09", i):
            hits["p09"].append(seen[line])
            continue
        seen[line] = i
        if r["product"].startswith("Gift voucher"):
            if hit("p12", i):
                continue
        else:
            names.add(r["product"])
        if r["status"] == "cancelled" and hit("p07", i) or r["order_no"] == SCHOOL and hit("p10", i):
            continue
        check(r["status"] in ("completed", "cancelled") if r["type"] == "order" else (r["type"], r["status"]) == ("refund", "refunded"), "web shop line", i, "status")
        out.append(("Onlineshop", r["product"], -amount if r["type"] == "refund" and hit("p08", i) else amount))

    for ws in book(GK):
        t = ws.title
        if t == "Übersicht":
            for i, r in grid(GK, t, 3):
                if r["Kunde"] != "Gesamt" and not hit("p04", i):
                    out.append(("Großkunden", None, cent(r["Umsatz netto"])))
            continue
        for i, r in grid(GK, t, 3 if t == "Dez 25" else 4):
            if r["Rechnung"] is None:
                continue
            check(cent(r["Menge"] * D(str(r["Preis netto"]))) == cent(r["Betrag netto"]), t, "row", i, "quantity x price")
            names.add(r["Artikel"])
            if t.endswith("(alt)") and hit("p05", i) or t == "Dez 25" and hit("p06", i):
                continue
            if t != "Dez 25" and (r["Datum"].year, r["Datum"].month) != (2026, 1):
                check(r["Rechnung"] == YEAR_TYPO, t, "row", i, "date")
                if not hit("p11", i):
                    continue
            if t == "Hotelgruppe Falkenried":
                hit("p14", i)
            out.append(("Großkunden", r["Artikel"], cent(r["Betrag netto"])))

    for i, r in grid(MP, "Statement", 5):
        if r["Date"] == "Total":
            continue
        names.add(r["Item"])
        check(cent(r["Item sales"]) == r["Qty"] * D(str(r["Unit price"])) and cent(r["Payout"]) == cent(r["Item sales"]) - cent(cent(r["Item sales"]) * D("0.12")), "marketplace row", i)
        if dt.datetime.strptime(r["Date"], "%b %d, %Y").date() < dt.date(2026, 1, 1) and hit("p18", i):
            continue
        out.append(("Marktplatz", r["Item"], cent(r["Item sales" if hit("p17", i) else "Payout"])))
    return out, {k: sorted(set(v)) for k, v in hits.items()}


def total(rows):
    return sum((e for _, _, e in rows), D(0))


rows, hits = bookings()
units, parties, other = defaultdict(D), defaultdict(D), defaultdict(set)
for unit, name, euros in rows:
    units[unit] += euros
    parties[PRODUCT[name]] += euros
for n in names:
    if PRODUCT[n] != n:
        other[PRODUCT[n]].add(n)
same = lambda a, b: {k: cent(v) for k, v in a.items()} == {k: cent(v) for k, v in b.items()}
check(total(rows) == cent(KEY["total"]), "total", total(rows), KEY["total"])
check(same(units, KEY["units"]), "units", dict(units))
check(same(parties, KEY["parties"]), "parties", dict(parties))
check({k: sorted(v) for k, v in other.items()} == KEY["aliases"], "aliases")
check(set(PRODUCT) == names | set(PRODUCT.values()), "names in human.md that no file has", set(PRODUCT) - names)
check(sum(map(cent, KEY["parties"].values())) == cent(KEY["total"]) == sum(map(cent, KEY["units"].values())), "sums of the key")
check(KEY["rates"] == {"CHF": float(CHF)}, "rates")

prev, block = defaultdict(D), D(0)
for i, r in grid(OV, "2025", 4):
    if r["Warengruppe"]:
        prev[r["Filiale / Kanal"]] += cent(r["Dez"])
        block += cent(r["Dez"])
    elif (r["Filiale / Kanal"] or "").startswith("Summe "):
        check(block == cent(r["Dez"]) == prev[r["Filiale / Kanal"][6:]], "overview row", i)
        block = D(0)
    elif r["Filiale / Kanal"] == "Gesamt":
        check(cent(r["Dez"]) == sum(prev.values()), "overview total")
closed = {"Pop-up-Store Weimar"}
check(same(prev, KEY["previous"]["units"]) and sum(prev.values()) == cent(KEY["previous"]["total"]), "previous", dict(prev))
check(set(prev) - set(units) - closed == {"Filiale Bamberg"} == set(KEY["missing_units"]) and set(prev) - closed == set(KEY["expected_units"]), "missing unit")
check(sum(v for u, v in prev.items() if u in units) == cent(KEY["previous"]["like_for_like_total"]), "like for like")
check(sum(cent(r["Betrag netto"]) for _, r in grid(GK, "Dez 25", 3) if r["Rechnung"]) == prev["Großkunden"], "hidden sheet is the December of the overview")
check(cent(book(GK)["Übersicht"]["B8"].value) == units["Großkunden"], "first sheet of the key accounts")

for p in KEY["planted"]:
    effect = total(bookings(p["id"])[0]) - total(rows)
    check(effect == cent(p["effect_on_total"]), p["id"], "effect", effect, p["effect_on_total"])
    check((effect != 0) == (p["changes"] == "total"), p["id"], "changes")
for p in KEY["planted"] + KEY["traps"]:
    check((HERE / "files" / p["file"]).exists() and (p["sheet"] is None if p["file"].endswith(".csv") else p["sheet"] in book(p["file"]).sheetnames), p["id"], "place")
by = {p["id"]: p for p in KEY["planted"]}
COLUMN = dict(p02="E", p04="B", p05="F", p06="G", p07="H", p08="G", p09="G", p10="G", p11="A", p12="D", p13="F", p14="C", p16="A", p18="A", p19="H")
for pid, col in COLUMN.items():
    check(by[pid]["rows"] == hits[pid], pid, "rows", hits[pid], by[pid]["rows"])
    check(by[pid]["cells"] == [f"{col}{i}" for i in (hits[pid][len(hits[pid]) // 2:] if pid == "p09" else hits[pid])], pid, "cells", by[pid]["cells"])
check([(by[x]["rows"], by[x]["cells"]) for x in ("p01", "p03", "p15", "p17", "p20")] == [([2], ["A2"]), ([2], ["A2"]), ([], ["D1"]), ([5], ["F5", "H5"]), (by["p20"]["rows"], [])], "rows and cells of the others")
place = lambda pid, c: book(by[pid]["file"])[by[pid]["sheet"]][c].value
check("CHF" in place("p01", "A2") and "inkl. MwSt." in place("p03", "A2") and (place("p17", "F5"), place("p17", "H5")) == ("Item sales", "Payout"), "cells of p01, p03, p17")
block_of = lambda u: [r[0].row for r in book(OV)["2025"].iter_rows(max_row=69) if r[0].value in (u, "Summe " + u)]
check(by["p20"]["rows"] == block_of("Filiale Bamberg") and by["p10"]["what"].count("rows 9 and 10") == 1, "p20 rows")
check([book(GK)["Grundschulverbund Steinloh"][f"G{i}"].value for i in (9, 10)] == [f"über Webshop bestellt, {SCHOOL}"] * 2, "p10 partner rows")

T = {t["id"]: t for t in KEY["traps"]}
cell = lambda t, c: [book(T[t]["file"])[T[t]["sheet"]][f"{c}{i}"].value for i in T[t]["rows"]]
line = lambda t: [x for i, x in enumerate(csv.reader((HERE / "files" / T[t]["file"]).read_bytes().decode("cp1252" if T[t]["file"] == LU else "utf-8").splitlines(), delimiter=";" if T[t]["file"] == LU else ","), 1) if i in T[t]["rows"]]
a, b = line("t01")
check(a[0] != b[0] and a[1] != b[1] and a[1][:10] == b[1][:10] and a[2:] == b[2:] and f"Orders {a[0]} and {b[0]} for one field easel" in HUMAN, "t01")
check(cell("t02", "D") == [1200] and cell("t02", "F") == [7980] and [x[1][:12] for x in line("t03")] == ["Keilrahmen 4", "Keilrahmen 5", "Keilrahmen 8", "Skizzenbuch ", "Skizzenbuch "], "t02, t03")
check(cell("t04", "F") == [-99.75] and "behält" in line("t05")[0][8] and cell("t06", "G") == ["bestellt am 18.12.25"] and cell("t07", "C") == ["KW 1 (ab 02.01.)"], "t04-t07")
check(T["t08"]["file"] == OV and T["t08"]["rows"] == block_of("Pop-up-Store Weimar") and "Weimar" in book(OV)["2025"]["A71"].value and "laufen 2026 weiter" in book(OV)["2025"]["A71"].value, "t08")

raw = (HERE / "files" / LU).read_bytes()
check(b"\x80" in raw and b"\x96" in raw and b"\xfc" in raw and b"\r\n" in raw, "Windows-1252")
values = [c for n in books for ws in books[n] for r in ws.iter_rows(values_only=True) for c in r if c is not None]
texts = " ".join([LU, ER, LZ, WE, GK, MP, OV, raw.decode("cp1252"), (HERE / "files" / WE).read_text(encoding="utf-8"), *map(str, values)])
check(all(x in texts for v in KEY["unit_aliases"].values() for x in v), "unit aliases")
for name in (ER, LZ, GK, MP, OV):
    f, v = load_workbook(HERE / "files" / name), book(name)
    check(f.properties.modified.year == 2026 and f.properties.creator, name, "properties")
    for ws in f:
        check(ws.column_dimensions["A"].width > 9 and (ws.sheet_state == "hidden") == (ws.title == "Dez 25"), name, "layout")
        for c in (c for r in ws.iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith("=")):
            check(v[ws.title][c.coordinate].value is not None, name, c.coordinate, "no cached value")
# every amount and number named in human.md is in the files or is one of the decisions
told = {D(x.replace(",", "")) for x in re.findall(r"(?<![\d,.])\d[\d,]*\.\d\d(?!\.?\d)", HUMAN)}
check(told - {cent(abs(c)) for c in values if isinstance(c, (int, float))} == {*VAT.values(), D("804.72")} and 24 * D("33.53") == D("804.72"), "amounts in human.md", told)
numbers = set(re.findall(r"R26-\d+|R-\d+|W-\d+", HUMAN))
check(len(numbers) == 8 and all(re.search(rf"\b{n}\b", texts) for n in numbers) and {SCHOOL, YEAR_TYPO} < numbers, "numbers in human.md", numbers)
facts = ["Bamberg has not sent anything", "Weimar closed", 'column "Item sales"', "Gift vouchers that we sell are not revenue", '"Reisekasten 24" is what Erfurt calls the Aquarellkasten 24 Farben', "counts there and not in the Onlineshop", "really bought 1,200 sketchbooks",
         "is from 13 January 2026", "contain 15 January", "from 29 to 31 December belong to December", "from 2 to 31 January"]
check(all(x in HUMAN for x in facts), "human.md", [x for x in facts if x not in HUMAN])
check(len(KEY["planted"]) in range(12, 21) and len(KEY["traps"]) in range(4, 9), "number of problems")

print("set-9:", "OK, everything agrees" if not errors else "\n  ".join(["DIFFERENCES"] + errors))
sys.exit(bool(errors))
