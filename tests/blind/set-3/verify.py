#!/usr/bin/env python3
"""Checks blind set 3 from the outside.

Reads the finished files again with openpyxl and csv, takes the decisions of the
person in charge from human.md, adds up the revenue of May 2026 and compares
everything with key.json to the cent. Does not use make.py.

    python3 verify.py        (exit code 0 = everything agrees)
"""
import csv
import datetime as dt
import json
import re
import sys
from collections import Counter, defaultdict
from decimal import Decimal as Dec, ROUND_HALF_UP
from pathlib import Path

from openpyxl import load_workbook

BASE = Path(__file__).resolve().parent
DIR = BASE / "files"
KEY = json.loads((BASE / "key.json").read_text(encoding="utf-8"))
HUMAN = (BASE / "human.md").read_text(encoding="utf-8")
HH, EARLY, SHOPS = "HH_Umsatz_Mai2026.csv", "HH_Umsatz_Mai2026_vorab.csv", "Filialen_Mai_2026.xlsx"
WEB, GH, ZH, MP = "webshop_orders_export.csv", "Grosshandel Mai 26.xlsx", "Zürich Mai.xlsx", "marketplace_statement_2026-05.xlsx"
errors = []


def must(ok, text):
    if not ok:
        errors.append(text)


def cent(x):
    return Dec(x).quantize(Dec("0.01"), ROUND_HALF_UP)


def num(x):
    return Dec(repr(x)) if isinstance(x, float) else Dec(str(x))


def german(s):
    return Dec(s.replace(".", "").replace(",", "."))


def swiss(s):
    return Dec(s.replace("'", ""))


def said(pattern):
    m = re.search(pattern, HUMAN, re.M)
    if m is None:
        sys.exit("human.md does not answer: " + pattern)
    return m.group(1)


# ================================================================ reading
def till(file):
    raw = (DIR / file).read_bytes()
    try:
        raw.decode("utf-8")
        must(False, f"{file}: is not Windows-1252")
    except UnicodeDecodeError:
        pass
    lines = list(csv.reader(raw.decode("cp1252").splitlines(), delimiter=";"))
    must(all(len(l) == 7 for l in lines), f"{file}: number of fields")
    must(lines[3] == ["Art.-Nr.", "Artikel", "WG", "Menge", "VK brutto €", "Umsatz brutto €", "Vormonat brutto €"], f"{file}: header")
    rows = [dict(row=i, no=int(l[0]), text=l[1], cat=l[2], qty=german(l[3]), price=german(l[4]), amount=german(l[5]), prev=german(l[6]))
            for i, l in enumerate(lines, 1) if l[0].isdigit()]
    end = next(l for l in lines if l[1] == "Gesamt")
    must(german(end[3]) == sum(r["qty"] for r in rows) and german(end[5]) == sum(r["amount"] for r in rows)
         and german(end[6]) == sum(r["prev"] for r in rows), f"{file}: last line")
    return lines, rows


hh_lines, hh = till(HH)
early_lines, early = till(EARLY)
books = {f: load_workbook(DIR / f, data_only=True) for f in (SHOPS, GH, ZH, MP)}
plain = {f: load_workbook(DIR / f) for f in books}


def sheet(file, title, head, **cols):
    ws = books[file][title]
    where = {c.value: c.column for c in ws[head] if c.value is not None}
    rows = []
    for r in range(head + 1, ws.max_row + 1):
        rec = {k: ws.cell(r, where[h]).value for k, h in cols.items()}
        if any(v is not None for v in rec.values()):
            rows.append(dict(rec, row=r))
    return rows


def shop(title):
    rows = sheet(SHOPS, title, 4, cat="Warengruppe", no="Art.-Nr.", text="Artikel", qty="Menge", price="VK netto", amount="Umsatz", note="Bemerkung")
    ws = books[SHOPS][title]
    merged = {}
    for m in ws.merged_cells.ranges:
        if m.min_row > 4:
            must(m.min_col == m.max_col == 1, f"{title}: merged cells {m}")
            for r in range(m.min_row, m.max_row + 1):
                merged[r] = ws.cell(m.min_row, 1).value
    last = None
    body = []
    for r in rows:
        if r["cat"] == "Summe":
            total = r
            continue
        last = r["cat"] or last
        r["full"] = last                                          # group filled down
        must(merged.get(r["row"], last) == last, f"{title} {r['row']}: merged group")
        r["bare"] = r["cat"]
        body.append(r)
    must(num(total["amount"]) == sum(num(r["amount"]) for r in body), f"{title}: sum")
    must(total["qty"] == sum(r["qty"] for r in body), f"{title}: sum of pieces")
    return body, total


hb, hb_total = shop("Bremen")
ks, ks_total = shop("Kassel")
over = sheet(SHOPS, "Übersicht", 3, unit="Filiale", april="April 2026", may="Mai 2026", note="Bemerkung")
leipzig = sheet(SHOPS, "Leipzig", 4, cat="Warengruppe", no="Art.-Nr.", amount="Umsatz")

web = []
with open(DIR / WEB, encoding="utf-8", newline="") as f:
    for i, r in enumerate(csv.DictReader(f), 2):
        r["row"], r["when"] = i, dt.datetime.strptime(r["created_at"], "%Y-%m-%d %H:%M:%S")
        for k in ("net", "vat", "gross"):
            v = r[k + "_amount"]
            r[k + "_comma"] = "," in v
            r[k] = Dec(v.replace(",", "."))
        web.append(r)
gh = sheet(GH, "Kunden", 4, cust="Kunde", cat="Warengruppe", mar="Mrz 26", apr="Apr 26", may="Mai 26", note="Bemerkung")
zh = sheet(ZH, "Mai 26", 4, no="Art.-Nr.", text="Artikel", cat="Warengruppe", qty="Stk.", may="Umsatz Mai", apr="Umsatz April")
stamm = sheet(ZH, "Stamm", 1, no="Art.-Nr.", text="Bezeichnung", cat="Warengruppe")
mp = sheet(MP, "Statement", 4, sku="SKU", text="Product", cat="Category", qty="Units", incl="Item sales incl. VAT", vat="VAT",
           excl="Item sales excl. VAT", fee="Marketplace fee", pay="Net proceeds", apr="Item sales excl. VAT April")
gh_total, zh_total, mp_total = gh.pop(), zh.pop(), mp.pop()
must(gh_total["cust"] == "Gesamt" and zh_total["no"] == "Total" and mp_total["sku"] == "Total", "last rows")
gh_sums = [r for r in gh if not r["cust"]]
gh = [r for r in gh if r["cust"]]

# ================================================================ decisions of the person in charge
CHF = Dec(said(r"1 CHF = ([\d.]+) EUR"))
UNITS = re.split(r", | and ", said(r"Eight units belong to the report: (.+)\.$"))
MISSING = said(r"^- (\S+) has not sent anything for May")
GROUPS = re.split(r", | and ", said(r"There are seven product groups: (.+?)\. All seven"))
ENGLISH = dict(re.findall(r"([A-Z][A-Za-z ]+?) is (\S+)\.", said(r"The marketplace uses English names\. (.+)$")))
PLATTER, PLATTER_EUR = said(r"^- (.+?) in Bremen: 14 pieces"), Dec(said(r"14 pieces at 29\.33 EUR\. The amount is ([\d.]+) EUR"))
VOUCHER = said(r'They count when somebody redeems them\. Leave the row "(.+?)" out')
CONSIGNMENT = re.search(r"Leave the consignment rows of (.+?) and (.+?) out", HUMAN).groups()
NEW = {int(a): b for a, b in re.findall(r"Article (\d+) belongs to (\S+?)\.", HUMAN)}
must("Cancelled web orders never count" in HUMAN and "Refunds reduce revenue" in HUMAN, "human.md: web orders")
must(MISSING == "Leipzig" and set(ENGLISH.values()) == set(GROUPS) == set(KEY["parties"]), "human.md: names")
group_of = {r["no"]: r["cat"] for r in hh}                          # article number -> group, from the files themselves
for r in stamm:
    must(group_of.setdefault(r["no"], r["cat"]) == r["cat"], f"Stamm {r['row']}: group")


# ================================================================ the calculation
def solve(ignore=None):
    out = []
    on = lambda x: x != ignore

    def book(unit, group, value):
        out.append((unit, group, cent(value)))

    for r in hh + ([] if on("early") else early):
        book("Hamburg", r["cat"], r["amount"] / Dec("1.19") if on("vat") else r["amount"])

    for unit, rows in (("Bremen", hb), ("Kassel", ks)):
        for r in rows:
            if r["text"] == VOUCHER and on("voucher"):
                continue
            a = num(r["amount"])
            if unit == "Bremen" and r["text"] == PLATTER and on("typo"):
                a = r["qty"] * num(r["price"])
            if r["text"].startswith("Retoure") and on("returns"):
                a = -abs(a)
            book(unit, r["full"] if on("fill_down") else r["bare"], a)
    if not on("overview"):
        for r in over:
            if r["unit"] in ("Bremen", "Kassel"):
                book(r["unit"], None, num(r["may"]))

    done = set()
    for r in web:
        key = (r["order_id"], r["pos"])
        if key in done and on("copies"):
            continue
        done.add(key)
        if r["status"] == "cancelled" and (on("cancelled") or r["when"].month != 5) or r["when"].month != 5 and on("months"):
            continue
        book("Online-Shop", r["product_group"], r["net"] * (100 if r["net_comma"] and not on("comma") else 1))

    for r in gh:
        if r["cust"] in CONSIGNMENT and "ommission" in str(r["note"]) and on("consignment"):
            continue
        book("Großhandel", r["cat"], num(r["may"]) * (1000 if on("thousand") else 1))
    if not on("bare_sums"):
        for r in gh_sums:
            book("Großhandel", None, num(r["may"]) * 1000)

    for r in zh:
        if on("text"):
            c = r["cat"] if r["cat"] != "#N/A" or not on("lookup") else group_of[r["no"]]
            book("Zürich", c, swiss(r["may"]) * (CHF if on("francs") else 1))

    for r in mp:
        book("Marktplatz", ENGLISH[r["cat"]] if on("english") else r["cat"], num(r["excl"] if on("fee") else r["pay"]))
    return out


def by(rows, i):
    d = defaultdict(Dec)
    for r in rows:
        d[r[i]] += r[2]
    return dict(d)


eq = lambda a, b: cent(a) == cent(num(b))
right = solve()
TOTAL = sum(r[2] for r in right)
must(eq(TOTAL, KEY["total"]), f"total: {TOTAL} here, {KEY['total']} in the key")
for i, field in ((0, "units"), (1, "parties")):
    mine, key = by(right, i), KEY[field]
    must(set(mine) == set(key), f"{field}: {set(mine) ^ set(key)}")
    for k, v in mine.items():
        must(k in key and eq(v, key[k]), f"{field} {k}: {v} here, {key.get(k)} in the key")
must(KEY["expected_units"] == UNITS and KEY["missing_units"] == [MISSING] and set(UNITS) - set(KEY["units"]) == {MISSING}, "units")

# previous month, from the same files
prev = {"Hamburg": sum(cent(r["prev"] / Dec("1.19")) for r in hh), **{r["unit"]: num(r["april"]) for r in over if r["unit"] != "Summe"},
        "Zürich": sum(cent(swiss(r["apr"]) * CHF) for r in zh),
        "Online-Shop": sum(r["net"] for r in web if r["when"].month == 4 and r["status"] != "cancelled"),
        "Großhandel": sum(cent(num(r["apr"]) * 1000) for r in gh if r["apr"] is not None), "Marktplatz": sum(num(r["apr"]) for r in mp)}
must({k: cent(v) for k, v in prev.items()} == {k: cent(num(v)) for k, v in KEY["previous"]["units"].items()}, f"April: {prev}")
must(eq(sum(prev.values()), KEY["previous"]["total"]), "April: total")
must(eq(sum(prev.values()) - prev[MISSING], KEY["previous"]["like_for_like_total"]), "April: like for like")

# ================================================================ planted problems: place, size, kind of change
R = lambda recs, f=lambda r: True: [r["row"] for r in recs if f(r)]
pos = Counter((r["order_id"], r["pos"]) for r in web)
line = lambda lines, text: [i for i, l in enumerate(lines, 1) if any(text in x for x in l)]
expect = [
    ("gross_net", HH, None, line(hh_lines, "Umsatz brutto"), "vat"),
    ("old_version", EARLY, None, line(early_lines, "23.05.2026"), "early"),
    ("total_row", SHOPS, "Übersicht", R(over, lambda r: r["unit"] in ("Bremen", "Kassel")), "overview"),
    ("typo_amount", SHOPS, "Bremen", R(hb, lambda r: r["price"] and num(r["amount"]) == 10 * r["qty"] * num(r["price"])), "typo"),
    ("other", SHOPS, "Bremen", R(hb, lambda r: not r["bare"]), "fill_down"),
    ("other", SHOPS, "Bremen", R(hb, lambda r: "gutschein" in r["text"].lower()), "voucher"),
    ("sign", SHOPS, "Kassel", R(ks, lambda r: "Retoure" in r["text"] and r["amount"] > 0), "returns"),
    ("missing_file", SHOPS, "Leipzig", R(leipzig), None),
    ("cancelled", WEB, None, R(web, lambda r: r["status"] == "cancelled" and r["when"].month == 5), "cancelled"),
    ("duplicate", WEB, None, R(web, lambda r: pos[(r["order_id"], r["pos"])] > 1), "copies"),
    ("other_month", WEB, None, R(web, lambda r: r["when"].month != 5), "months"),
    ("number_format", WEB, None, R(web, lambda r: r["net_comma"]), "comma"),
    ("unit_scale", GH, "Kunden", [2], "thousand"),
    ("text_note", GH, "Kunden", R(gh, lambda r: "ommission" in str(r["note"])), "consignment"),
    ("total_row", GH, "Kunden", R(gh_sums), "bare_sums"),
    ("currency", ZH, "Mai 26", [2], "francs"),
    ("number_format", ZH, "Mai 26", [4], "text"),
    ("broken_cell", ZH, "Mai 26", R(zh, lambda r: r["cat"] == "#N/A"), "lookup"),
    ("header", MP, "Statement", [4], "fee"),
    ("name_variant", MP, "Statement", [4], "english"),
]
must(len(expect) == len(KEY["planted"]), "number of planted problems")
csv_lines = {HH: hh_lines, EARLY: early_lines, WEB: list(csv.reader((DIR / WEB).read_text(encoding="utf-8").splitlines()))}
for (kind, file, title, rows, switch), p in zip(expect, KEY["planted"]):
    tag = f"{p['id']} {kind}"
    must((kind, file, title, rows) == (p["kind"], p["file"], p["sheet"], p["rows"]) and rows,
         f"{tag}: {file} {title} {rows} here, {p['file']} {p['sheet']} {p['rows']} in the key")
    wrong = solve(switch) if switch else right
    diff = sum(r[2] for r in wrong) - TOTAL
    must(eq(diff, p["effect_on_total"]), f"{tag}: effect {diff} here, {p['effect_on_total']} in the key")
    change = "total" if diff else "split" if by(wrong, 0) != by(right, 0) or by(wrong, 1) != by(right, 1) else "nothing"
    must(change == p["changes"], f"{tag}: changes {change} here, {p['changes']} in the key")
    for cell in p["cells"]:
        col, row = re.match(r"([A-Z]+)(\d+)", cell).groups()
        v = books[file][title][cell].value if title else csv_lines[file][int(row) - 1][ord(col) - 65]
        must(v not in (None, ""), f"{tag}: cell {cell} is empty")
        must(int(row) in p["rows"] or p["id"] == "p05", f"{tag}: cell {cell} is outside the rows")
must("T€" in books[GH]["Kunden"]["A2"].value and "CHF" in books[ZH]["Mai 26"]["A2"].value, "unit and currency are named in the files")
must(books[MP]["Statement"]["G4"].value == "Item sales excl. VAT" and books[MP]["Statement"]["I4"].value == "Net proceeds", "marketplace: header cells")
must(PLATTER_EUR == 14 * Dec("29.33"), "Bremen: platter")
must(KEY["planted"][4]["also"][0]["rows"] == R(ks, lambda r: not r["bare"]), "Kassel: rows without a group")
must(KEY["planted"][8]["also"][0]["rows"] == R(web, lambda r: r["status"] == "cancelled" and r["when"].month == 4), "cancelled orders of April")
must([p["id"] for p in KEY["planted"] if p["needs_human"]] == ["p06", "p14", "p16"], "needs_human")

# ================================================================ traps really look like the thing they are not
T = {t["id"]: t["rows"] for t in KEY["traps"]}
at = lambda recs, rows: [next(r for r in recs if r["row"] == x) for x in rows]
a, b = at(web, T["t01"])
must(a["order_id"] != b["order_id"] and a["when"].date() == b["when"].date() and a["when"] != b["when"]
     and all(a[k] == b[k] for k in ("sku", "qty", "net", "country", "status")), "t01")
must(T["t02"] == R(web, lambda r: r["net"] < 0 and r["when"].month == 5) and all(r["status"] == "refund" for r in at(web, T["t02"])), "t02")
must(T["t03"] == R(web, lambda r: r["when"].isoformat().startswith("2026-05-31T23")), "t03")
a = at(gh, T["t04"])[0]
must(num(a["may"]) > 5 * max(num(r["may"]) for r in gh if r is not a) and "Auftrag" in a["note"], "t04")
a = at(gh, T["t05"])[0]
must("Storno aus April" in a["note"] and a["apr"] < a["mar"], "t05")
a = at(hb, T["t06"])[0]
must("30 %" in a["note"] and num(a["amount"]) == cent(a["qty"] * num(a["price"]) * Dec("0.7")), "t06")
a = at(hh, T["t07"])[0]
must(a["amount"] < 0 and a["qty"] < 0 and a["amount"] == a["qty"] * a["price"], "t07")
must({r["cat"] for r in at(gh, T["t08"])} == {"Küchentextilien", "Küchenhelfer"}, "t08")
in_trap = {(t["file"], t["sheet"], r) for t in KEY["traps"] for r in t["rows"]}
planned = {(p["file"], p["sheet"], r) for p in KEY["planted"] if p.get("scope") == "rows" for r in p["rows"]}
overlap = in_trap & planned
must(all(p[1] == "Bremen" for p in overlap) and overlap <= {(SHOPS, "Bremen", r) for r in KEY["planted"][4]["rows"]}, f"problem and trap in one row: {overlap}")

# ================================================================ nothing else may look wrong
known = lambda file, title, row: (file, title, row) in in_trap or any(
    (p["file"], p["sheet"]) == (file, title) and row in p["rows"] and p["id"] != "p05" for p in KEY["planted"])
price = {r["no"]: r["price"] for r in hh}
label = {r["no"]: r["text"] for r in hh}
for r in hh + early:
    must(r["qty"] * r["price"] == r["amount"], f"Hamburg {r['row']}: pieces x price")
must([r["no"] for r in early] == [r["no"] for r in hh] and all(a["prev"] == b["prev"] and abs(a["qty"]) <= abs(b["qty"]) for a, b in zip(early, hh)), "Hamburg: both reports")
must(sum(r["amount"] < 0 for r in hh) == 1, "Hamburg: negative rows")
for title, rows in (("Bremen", hb), ("Kassel", ks)):
    for r in rows:
        if r["no"]:
            base = r["text"].replace("Retoure ", "")
            must(label.setdefault(r["no"], base) == base, f"{title} {r['row']}: name of the article")
            must(group_of[r["no"]] == r["full"], f"{title} {r['row']}: group")
            must(r["no"] not in price or cent(price[r["no"]] / Dec("1.19")) == num(r["price"]), f"{title} {r['row']}: price")
            excused = title == "Bremen" and (r["text"] == PLATTER or r["row"] in T["t06"])
            must(r["qty"] * num(r["price"]) == num(r["amount"]) or excused, f"{title} {r['row']}: pieces x price")
        must(not r["note"] or known(SHOPS, title, r["row"]), f"{title} {r['row']}: remark")
        must(num(r["amount"]) < 1500 or known(SHOPS, title, r["row"]), f"{title} {r['row']}: large amount")
        must((num(r["amount"]) < 0) == (r["text"].startswith("Retoure") and title == "Bremen"), f"{title} {r['row']}: sign")
    must(max(Counter(r["text"] for r in rows).values()) == 1, f"{title}: article twice")
    o = next(x for x in over if x["unit"] == title)
    must(num(o["may"]) == sum(num(r["amount"]) for r in rows), f"overview: {title}")
must(eq(sum(num(r["april"]) for r in over[:3]), over[3]["april"]) and eq(sum(num(r["may"]) for r in over[:2]), over[3]["may"]), "overview: sums")
ws = books[SHOPS]["Übersicht"]
must(all(abs(num(ws.cell(r, 3).value) / num(ws.cell(r, 2).value) - 1 - num(ws.cell(r, 4).value)) < Dec("1e-9") for r in (4, 5)), "overview: change")
must(over[2]["may"] == "fehlt noch" and len(leipzig) == 1 and leipzig[0]["amount"] is None, "Leipzig")

must([r["when"] for r in web] == sorted(r["when"] for r in web), "web shop: order of the rows")
orders = defaultdict(list)
for r in web:
    must(r["net"] + r["vat"] == r["gross"] and r["net"] == cent(r["gross"] / Dec("1.2" if r["country"] == "AT" else "1.19")), f"web {r['row']}: VAT")
    must(r["net_comma"] == r["vat_comma"] == r["gross_comma"] == (r["country"] == "AT"), f"web {r['row']}: comma")
    must(group_of[int(r["sku"])] == r["product_group"], f"web {r['row']}: group")
    must(int(r["sku"]) not in price or r["gross"] == int(r["qty"]) * price[int(r["sku"])], f"web {r['row']}: price")
    must((r["status"] == "refund") == (r["net"] < 0) == r["order_id"].endswith("-R"), f"web {r['row']}: refund")
    must(r["status"] in ("completed", "refund", "cancelled") and r["currency"] == "EUR", f"web {r['row']}: status")
    must(r["gross"] < 400, f"web {r['row']}: large amount")
    orders[r["order_id"]].append(r)
for k, rows in orders.items():
    must(len({r["created_at"] for r in rows}) == 1, f"web {k}: one time per order")
    if k.endswith("-R"):
        first = [r for r in orders[k[:-2]] if r["sku"] == rows[0]["sku"]]
        must(first and first[0]["when"] < rows[0]["when"] and int(first[0]["qty"]) == -int(rows[0]["qty"]) and first[0]["status"] == "completed", f"web {k}: refund without an order")
ids = [int(re.sub(r"\D", "", k)) for k in orders if not k.endswith("-R")]
must(ids == sorted(ids) and len(set(ids)) == len(ids), "web shop: order numbers")
same = defaultdict(set)
for r in web:
    same[(r["when"].date(), r["sku"], r["qty"])].add(r["order_id"])
must([v for v in same.values() if len(v) > 1] == [{x["order_id"] for x in at(web, T["t01"])}], "web shop: other identical orders on one day")
dup = [r for r in web if pos[(r["order_id"], r["pos"])] > 1]
half = len(dup) // 2
must(all({k: v for k, v in a.items() if k != "row"} == {k: v for k, v in b.items() if k != "row"} for a, b in zip(dup[:half], dup[half:])), "web shop: copies")

for r in gh:
    must(r["cat"] in GROUPS, f"wholesale {r['row']}: group")
    before = [num(x) for x in (r["mar"], r["apr"]) if x is not None]
    must(not before or num(r["may"]) <= Dec("2.4") * max(before) or known(GH, "Kunden", r["row"]), f"wholesale {r['row']}: May stands out")
    must(not r["note"] or known(GH, "Kunden", r["row"]), f"wholesale {r['row']}: remark")
must(max(Counter((r["cust"], r["cat"]) for r in gh).values()) == 1, "wholesale: row twice")
for col in ("mar", "apr", "may"):
    first = sum(num(r[col]) for r in gh if r["row"] < gh_sums[0]["row"] and r[col] is not None)
    second = sum(num(r[col]) for r in gh if r["row"] > gh_sums[0]["row"] and r[col] is not None)
    must(eq(first * 100, num(gh_sums[0][col]) * 100) and eq(second * 100, num(gh_sums[1][col]) * 100) and eq((first + second) * 100, num(gh_total[col]) * 100), f"wholesale: sums {col}")
firsts = defaultdict(set)
for r in gh:
    firsts[r["cust"].split()[0]].add(r["cust"])
must(all(len(v) == 1 for v in firsts.values()), "wholesale: similar customers")

lookup = {r["no"]: r["cat"] for r in stamm}
for r in stamm:
    must(label.setdefault(r["no"], r["text"]).replace("ß", "ss") == r["text"] and r["no"] // 1000 == GROUPS.index(r["cat"]) + 1, f"Stamm {r['row']}: article")
must(len(lookup) == len(stamm) == len({r["text"] for r in stamm}), "Stamm: article twice")
must(len({x.replace("ß", "ss") for x in label.values()}) == len(label), "one name belongs to one article number")
for r in zh:
    must(isinstance(r["may"], str) and isinstance(r["apr"], str), f"Zürich {r['row']}: text")
    must(re.fullmatch(r"\d{1,3}('\d{3})*\.\d\d", r["may"]) and re.fullmatch(r"\d{1,3}('\d{3})*\.\d\d", r["apr"]), f"Zürich {r['row']}: notation")
    must(r["cat"] == lookup.get(r["no"], "#N/A"), f"Zürich {r['row']}: lookup")
    must(r["no"] in label and label[r["no"]].replace("ß", "ss") == r["text"] and r["no"] in group_of, f"Zürich {r['row']}: article")
    if r["no"] in price:
        must(Dec("1.0") < swiss(r["may"]) / r["qty"] / price[r["no"]] < Dec("1.2"), f"Zürich {r['row']}: price level")
must({r["no"]: group_of[r["no"]] for r in zh if r["cat"] == "#N/A"} == NEW, "Zürich: articles without a group")
must(swiss(zh_total["may"]) == sum(swiss(r["may"]) for r in zh) and swiss(zh_total["apr"]) == sum(swiss(r["apr"]) for r in zh), "Zürich: total")

for r in mp:
    no = int(r["sku"][3:])
    must(ENGLISH[r["cat"]] == group_of[no], f"marketplace {r['row']}: group")
    must(no not in price or num(r["incl"]) == r["qty"] * price[no], f"marketplace {r['row']}: price")
    must(eq(num(r["incl"]) / Dec("1.19"), r["excl"]) and eq(num(r["incl"]) - num(r["excl"]), r["vat"]), f"marketplace {r['row']}: VAT")
    must(eq(num(r["incl"]) * Dec("0.15"), r["fee"]) and eq(num(r["excl"]) - num(r["fee"]), r["pay"]), f"marketplace {r['row']}: fee")
for col in ("qty", "incl", "vat", "excl", "fee", "pay", "apr"):
    must(eq(sum(num(r[col]) for r in mp), mp_total[col]), f"marketplace: total {col}")

# ================================================================ the files themselves
must(sorted(p.name for p in DIR.iterdir()) == sorted([HH, EARLY, SHOPS, WEB, GH, ZH, MP]), "files in the folder")
na = []
for file, wb in plain.items():
    must(wb.properties.creator not in (None, "", "openpyxl") and wb.properties.modified.year == 2026, f"{file}: properties")
    formulas = 0
    for ws in wb:
        must(ws.sheet_state == "visible" and ws.column_dimensions["A"].width > 8, f"{file} {ws.title}: sheet")
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    formulas += 1
                    v = books[file][ws.title][c.coordinate].value
                    must(v is not None, f"{file} {ws.title} {c.coordinate}: no stored value")
                    if isinstance(v, str) and v.startswith("#"):
                        na.append((file, c.coordinate, v))
    must(formulas > 0, f"{file}: no formulas")
must(na == [(ZH, c, "#N/A") for c in KEY["planted"][17]["cells"]], f"broken cells: {na}")
must(books[SHOPS].sheetnames == ["Übersicht", "Bremen", "Kassel", "Leipzig"], "sheets of the shops")
must("0.0" in books[GH]["Kunden"]["E5"].number_format and "0.00" in books[SHOPS]["Bremen"]["F5"].number_format, "number formats")
for n, k in ((HH, len(hh)), (EARLY, len(early)), (SHOPS, len(hb) + len(ks)), (WEB, len(web)), (GH, len(gh)), (ZH, len(zh)), (MP, len(mp))):
    must(20 <= k <= 150, f"{n}: {k} rows")
for f in KEY["files"]:
    recs = {(HH, None): hh, (EARLY, None): early, (SHOPS, "Bremen"): hb, (SHOPS, "Kassel"): ks, (WEB, None): web, (GH, "Kunden"): gh + gh_sums,
            (ZH, "Mai 26"): zh, (ZH, "Stamm"): stamm, (MP, "Statement"): mp}.get((f["file"], f["sheet"]))
    if recs:
        must((f["first_row"], f["last_row"]) == (min(R(recs)), max(R(recs))), f"{f['file']} {f['sheet']}: first and last row")
must(12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "number of problems and traps")

if errors:
    print("NOT OK\n" + "\n".join(" - " + x for x in errors))
    sys.exit(1)
print(f"OK: {len(KEY['planted'])} problems, {len(KEY['traps'])} traps, total {TOTAL} EUR confirmed from the files")
