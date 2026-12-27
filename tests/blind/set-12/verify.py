#!/usr/bin/env python3
"""Independent check of set 12: reads the finished files again, applies human.md and compares with key.json."""
import csv, datetime as dt, json, re, sys
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
import openpyxl

HERE = Path(__file__).resolve().parent
FILES = HERE / "files"
key = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
human = (HERE / "human.md").read_text(encoding="utf-8")
SHOP, FAIR, WEB, WS, LU, FEB = ("Filialen März 2027.xlsx", "Nachtrag Konstanz Hausmesse.xlsx", "orders_export_2027-03.csv", "Großhandel_Lieferungen_März.csv",
                                "Luzern Verkauf Q1 2027.xlsx", "Umsatzbericht Februar 2027.xlsx")
BOOKS = (SHOP, FAIR, LU, FEB)
errors = []
def check(ok, text):
    if not ok: errors.append(text)
# rate, VAT and article names are taken from the text of human.md, not from the key
franc = D(re.search(r"1 CHF = ([\d.]+) EUR", human)[1])
vat = 1 + D(re.search(r"VAT is (\d+) %", human)[1]) / 100
article = {}
for no, name, others in re.findall(r"^- (HD-\d{4}) ([^:\n]+): (.+)$", human, re.M):
    for n in [no, name, *others.split("; ")]:
        check(n not in article, f"name {n} stands for two articles"); article[n] = name
def cents(x):
    check(abs(x * 100 % 1 - D("0.5")) > D("1e-6"), f"{x} lies exactly between two cents")
    return x.quantize(D("0.01"), ROUND_HALF_UP)
def cells(name, title=None, data_only=True):
    wb = openpyxl.load_workbook(FILES / name, data_only=data_only)
    return {r[0].row: [c.value for c in r] for r in (wb[title] if title else wb.worksheets[0]).iter_rows()}
num = lambda v: D(str(round(v, 6)))
is_no = lambda v: isinstance(v, (int, float))
with open(FILES / WEB, encoding="utf-8", newline="") as f: web = list(csv.DictReader(f))
with open(FILES / WS, encoding="cp1252", newline="") as f: wsale = list(csv.reader(f, delimiter=";"))

def month(off=None):
    """the correct month; off = one planted problem (kind, file) that is ignored on purpose"""
    units, parties, found, names = defaultdict(D), defaultdict(D), defaultdict(set), set()
    def hit(kind, file, *rows):
        found[kind, file].update(rows)
        return off != (kind, file)
    def add(unit, name, x):
        units[unit] += x; parties[article.get(name, name)] += x
    # shops
    shown = {}
    for r, (no, name, n, price, x, note) in cells(SHOP, "Lübeck").items():
        if no in article:
            names.update((no, name)); check(article[no] == article[name] and num(x) == n * num(price), f"Lübeck row {r}")
            add("Lübeck", no, cents(num(x) / vat) if hit("gross_net", SHOP, r) else num(x))
        elif no == "Summe": shown["Lübeck"] = num(x)
    main, old = cells(SHOP, "Konstanz"), cells(SHOP, "Konstanz alt")
    scale = next(num(z[3]) for z in main.values() if article.get(z[1]) == "Küchenwaage digital")
    check(f"{scale} euros net" in human, "price of the kitchen scale")
    typed = D(0)
    for r, (no, n, price, x, before) in cells(SHOP, "Jena").items():
        if x == "#N/A": keep = hit("broken_cell", SHOP, r)
        if no not in article: continue
        names.add(no)
        if x == "#N/A":
            if not keep: continue
            x = n * scale
        else: check(num(x) == n * num(price), f"Jena row {r}"); typed += num(x); x = num(x)
        add("Jena", no, x)
    fair_note = {}
    for r, (no, name, n, price, x, note) in main.items():
        if name == "Summe": shown["Konstanz"] = num(x)
        if not is_no(no): continue
        names.add(name); right = n * num(price)
        if num(x) != right and hit("typo_amount", SHOP, r): x = right; check(f"{n} {article[name].split()[0]} at {price} euros" in human, "corrected amount")
        if "gutschein" in name and hit("other", SHOP, r): continue
        if note: fair_note[article[name]] = int(re.search(r"inkl. Hausmesse \((\d+) St", note)[1])
        add("Konstanz", name, num(x))
    for r, z in old.items():
        if is_no(z[0]):
            names.add(z[1]); check(num(z[4]) == z[2] * num(z[3]) and z[2] <= main[r][2], f"Konstanz alt row {r}")
            if not hit("hidden", SHOP): add("Konstanz", z[1], num(z[4]))
    for r, (name, x, note) in cells(SHOP).items():
        if name in ("Lübeck", "Jena", "Konstanz"):
            if not hit("total_row", SHOP, r): units[name] += num(x)
            if name in shown: check(num(x) == shown[name], f"Gesamt {name}")
            else: check(num(x) == typed, "typed figure of Jena"); hit("checksum", SHOP, r)
    pots = defaultdict(int)
    for r, (no, time, name, n, price, x) in cells(FAIR).items():
        if not is_no(no): continue
        names.add(name); check(num(x) == n * num(price), f"{FAIR} row {r}")
        if article[name] in fair_note:
            pots[article[name]] += n
            if hit("duplicate", FAIR, r): continue
        add("Konstanz", name, num(x))
    check(pots == fair_note, "pieces that are already in the Konstanz sheet")
    # online shop
    orders = {}
    for r, z in enumerate(web, 2):
        m, d, y = map(int, z["order_date"].split("/")); x = D(z["line_total_net"])
        names.update((z["sku"], z["product_name"]))
        check((m, y) == (3, 2027) and article[z["sku"]] == article[z["product_name"]] and x == int(z["qty"]) * D(z["unit_price_net"]) - D(z["discount_net"]), f"{WEB} row {r}")
        check((x < 0) == (z["status"] == "refunded") and (x > 0 or orders[z["customer_note"][11:], z["sku"]] >= -int(z["qty"])), f"{WEB} row {r}: refund")
        orders[z["order_id"], z["sku"]] = int(z["qty"])
        if not hit("date_format", WEB, r) and d <= 12 and d != 3: continue
        if z["status"] == "cancelled" and hit("cancelled", WEB, r): continue
        if z["customer_note"].startswith("test order") and hit("text_note", WEB, r): continue
        add("Onlineshop", z["sku"], x)
    # wholesale
    seen = {}
    german = lambda t: D(t.replace(".", "").replace(",", "."))
    for r, (no, day, who, name, n, price, x, note) in enumerate(wsale, 1):
        if r < 4: continue
        names.add(name); check(day.endswith(".03.2027"), f"{WS} row {r}: month")
        if re.search(r"\.\d\d$", x):
            check(re.search(r"\.\d\d$", price), f"{WS} row {r}: notation")
            if not hit("number_format", WS, r): continue
            price, x = D(price), D(x.replace(",", ""))
        else: price, x = german(price), german(x)
        check(x == int(n) * price, f"{WS} row {r}: amount")
        if (no, name) in seen and hit("duplicate", WS, seen[no, name], r): check(f"Delivery note {no} was delivered once" in human, "delivery note"); continue
        seen[no, name] = r
        if note.startswith("Retoure") and hit("sign", WS, r): x = -x
        if "kein Verkauf" in note and hit("text_note", WS, r): continue
        if "geht erst am 02.04." in note and hit("other_month", WS, r): continue
        add("Großhandel", name, x)
    # Luzern
    lu = cells(LU)
    check(lu[4][5] == "März" and lu[5][5:8] == ["Stk.", "CHF", "CHF"] and lu[4][7] == "Quartal", "Luzern header")
    column = 6 if hit("header", LU, 4, 5) else 7
    rate = franc if hit("currency", LU, 2, 5) else D(1)
    for r, z in lu.items():
        if z[0] not in article: continue
        names.add(z[0]); check(num(z[7]) == num(z[2]) + num(z[4]) + num(z[6]), f"{LU} row {r}")
        if z[0] != article[z[0]]: hit("name_variant", LU, r)
        add("Luzern", z[0], cents(num(z[column]) * rate))
    return units, parties, found, names

units, parties, found, names = month()
total = sum(units.values())
same = lambda a, b: {k: D(str(v)) for k, v in a.items()} == {k: v for k, v in b.items()}
check(D(str(key["total"])) == total, f"total {total}")
check(same(key["units"], units), f"units {dict(units)}")
check(same(key["parties"], parties) and sum(parties.values()) == total, "parties")
check(key["rates"] == {"CHF": float(franc)}, "rates")
before, group_total = {}, None
name_of = lambda a: re.sub(r"^Filiale | \(CH\)$", "", a)
for r, z in cells(FEB).items():
    if r > 4 and z[0] == "Gesamt": group_total = num(z[2])
    elif r > 4: before[name_of(z[0])] = num(z[2])
prev = key["previous"]
check(same(prev["units"], before) and D(str(prev["total"])) == sum(before.values()) == group_total, "February")
check(D(str(prev["like_for_like_total"])) == sum(v for k, v in before.items() if k in units), "February like for like")
closed = [k for k in before if f"{k.split()[-1]} closed on 28 February" in human]
check(key["missing_units"] == [k for k in before if k not in units and k not in closed] and set(key["expected_units"]) == set(before) - set(closed), "missing units")
by_article = {z[1]: num(z[2]) for r, z in cells(FEB, "Artikel").items() if r > 3}
check(sum(v for k, v in by_article.items() if k) == group_total == by_article[None] and set(by_article) - {None} < set(article.values()), "February by article")
check(sum(num(z[4]) for z in cells(SHOP, "Jena").values() if z[0] in article) == before["Jena"], "column Vormonat in Jena")
feb_rate = D(cells(FEB)[2][0].split("CHF = ")[1].split()[0].replace(",", "."))
check(sum(cents(num(z[4]) * feb_rate) for z in cells(LU).values() if z[0] in article) == before["Luzern"] and feb_rate != franc, "February in Luzern")

for p in key["planted"]:
    label = (p["kind"], p["file"])
    if p["kind"] == "missing_file": check(p["effect_on_total"] == 0, "missing_file"); continue
    effect = sum(month(label)[0].values()) - total
    check(effect == D(str(p["effect_on_total"])), f"{p['id']} effect {effect}")
    check(p["changes"] == ("total" if effect else "split" if p["kind"] == "name_variant" else "nothing"), f"{p['id']} changes")
    check(set(p["rows"]) == found[label], f"{p['id']} rows {sorted(found[label])}")
    check(p["file"].endswith(".csv") if p["sheet"] is None else p["sheet"] in openpyxl.load_workbook(FILES / p["file"]).sheetnames, f"{p['id']} sheet")
check(len({(p["kind"], p["file"]) for p in key["planted"]}) == len(key["planted"]) and 12 <= len(key["planted"]) <= 20 and 4 <= len(key["traps"]) <= 8, "number of problems")
check({n for v in key["aliases"].values() for n in v} == {n for n in names if n in article and n != article[n]} and all(article[n] == g for g, v in key["aliases"].items() for n in v), "aliases")
text = " ".join(str(v) for n in BOOKS for t in openpyxl.load_workbook(FILES / n).sheetnames for z in cells(n, t).values() for v in z if v) + " ".join(p.name for p in FILES.iterdir())
check(all(a in text for v in key["unit_aliases"].values() for a in v), "unit aliases")
twins = [r for t in key["traps"] if t["file"] == WEB for r in t["rows"]]
check(all(web[r - 2]["status"] in ("completed", "refunded") for r in twins), "traps in the online shop")
for n in BOOKS:
    wb = openpyxl.load_workbook(FILES / n)
    for t in wb.sheetnames:
        check((wb[t].sheet_state == "hidden") == (t == "Konstanz alt"), f"{n} {t}: visibility")
        for (r, a), b in zip(cells(n, t, False).items(), cells(n, t).values()):
            check(all(y is not None for x, y in zip(a, b) if str(x).startswith("=")), f"{n} {t} row {r}: no cached value")
    p = wb.properties
    check(p.created < p.modified and p.modified.year == 2027, f"{n}: dates in the properties")
for t in key["ordinary_total_rows"]: check(re.match("Total|Gesamt|Summe", str(next(v for v in cells(t["file"], t["sheet"])[t["row"]] if v))), f"total row {t}")
print("set-12:", "all checks passed" if not errors else "FAILED\n" + "\n".join(dict.fromkeys(errors)))
sys.exit(bool(errors))
