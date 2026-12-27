#!/usr/bin/env python3
"""Reads files/ again without make.py, applies the decisions from the files and human.md, and compares everything with key.json."""
import csv, json, re, sys, zipfile
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
FILES, human = HERE / "files", (HERE / "human.md").read_text(encoding="utf-8")
key = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
W, F, B, M, N, Z = ("webshop_orders_january.csv", "Filialen Januar 27.xlsx", "GH_Umsatz_012027.csv", "Marktplatz Abrechnung Jan 2027.xlsx",
                    "Osterhagen DK sales January.xlsx", "Umsatzbericht Dezember 2026.xlsx")
cent = lambda x: D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)
german = lambda s: D(s.replace(" €", "").replace(".", "").replace(",", "."))
RATE = D(re.search(r"1 DKK = ([\d.]+) EUR", human)[1])
SAME = dict(re.findall(r"^- ([^=\n]+) = ([^\n]+)$", human, re.M))
problems, asked = [], set()


def check(ok, *text):
    if not ok:
        problems.append(" ".join(map(str, text)))


def rounded(x):
    check(abs(x) * 100 % 1 != D("0.5"), "rounding tie", x)
    return cent(x)


book = {f: load_workbook(FILES / f, data_only=True) for f in (F, M, N, Z)}
values = lambda f, tab=0: [list(r) for r in (book[f][tab] if isinstance(tab, str) else book[f].worksheets[tab]).iter_rows(values_only=True)]
december = values(Z)
ARTICLES = [r[0] for r in december[4:29]]                               # the names in the December report are the standard
NUMBER = {r[0]: r[1] for r in values(F, "Lüneburg")[4:]}
check(sorted(NUMBER.values()) == sorted(ARTICLES), "articles of the shops")
web = list(csv.reader((FILES / W).read_text(encoding="utf-8").splitlines()))
sale = list(csv.reader((FILES / B).read_bytes().decode("cp1252").splitlines(), delimiter=";"))
try:
    (FILES / B).read_bytes().decode("utf-8")
    problems.append("the wholesale file is not Windows-1252")
except UnicodeDecodeError:
    pass


def run(skip=None):
    """All decisions, except the one that is skipped: (kind, file, sheet). Returns the counted rows and the rows every decision touched."""
    rows, hit = [], defaultdict(set)

    def do(*decision):
        asked.add((*decision, None)[:3])
        return (*decision, None)[:3] != skip

    def add(f, tab, r, unit, name, amount):
        name_ = SAME.get(name, name)
        check(name_ in ARTICLES, "unknown article", name)
        rows.append((f, tab, r, unit, name_, amount, name))

    # web shop
    done = {}
    for r, (no, date, status, sku, name, qty, price, line, vat, note) in enumerate(web[1:], 2):
        m, d, y = (int(v) for v in date.split("/"))
        check(m <= 12 and cent(D(price) * int(qty)) == D(line) and NUMBER[sku] == name, "web shop line", r)
        share = D(line) / (D(line) - D(vat)) - 1
        check(min(abs(share - D("0.07")), abs(share - D("0.19"))) < D("0.003"), "web shop VAT", r, share)
        month = m if do("date_format", W) or d > 12 else d
        block = done.setdefault(no, [])
        if block and block[-1] != r - 1:                                # the order number comes again, somewhere else in the file
            hit["duplicate", W, None] |= {*done[no], r}
            first = [x for x in block if web[x - 1] == web[r - 1]]
            check(len(first) == 1, "web shop duplicate differs", r)
            if do("duplicate", W):
                continue
        else:
            block.append(r)
        if status in ("cancelled", "refunded"):
            hit["cancelled", W, None].add(r)
            if do("cancelled", W):
                continue
        if (y, m) != (2027, 1):
            hit["other_month", W, None].add(r)
        if (y, month) != (2027, 1) and do("other_month", W):
            continue
        add(W, None, r, "Onlineshop", name, D(line) - D(vat) if do("gross_net", W) else D(line))

    # shops
    check([ws.title for ws in book[F]] == ["Übersicht", "Lüneburg", "Bamberg", "Bamberg (2)", "Dez"] and book[F]["Dez"].sheet_state == "hidden", "sheets of the shops")
    stand = {t: values(F, t)[1][0] for t in ("Lüneburg", "Bamberg", "Bamberg (2)")}
    check("01.02.2027" in stand["Bamberg"] and "28.01.2027" in stand["Bamberg (2)"] and all("brutto" in s for s in stand.values()), "state of the shop sheets")
    sums = defaultdict(D)
    for tab, unit, use in (("Lüneburg", "Lüneburg", True), ("Bamberg", "Bamberg", True), ("Bamberg (2)", "Bamberg", not do("old_version", F, "Bamberg (2)")), ("Dez", "Lüneburg", not do("hidden", F, "Dez"))):
        for r, (sku, name, qty, gross, vat) in enumerate(values(F, tab)[4:], 5):
            check(NUMBER[sku] == name, "article number", tab, r)
            value = gross
            if isinstance(gross, str):
                hit["number_format", F, tab].add(r)
                value = german(gross) if do("number_format", F, tab) else D(0)
            value = D(str(value))
            net = rounded(value / (1 + D(str(vat))))
            sums[tab] += net
            if use:
                add(F, tab, r, unit, name, net if do("gross_net", F) or tab in ("Bamberg (2)", "Dez") else cent(value))
    over = values(F, "Übersicht")
    hit["total_row", F, "Übersicht"] = {5, 6, 7}
    if skip is None:
        check([cent(x[3]) for x in over[4:7]] == [sums["Lüneburg"], sums["Bamberg (2)"], sums["Lüneburg"] + sums["Bamberg (2)"]] and sums["Bamberg"] != sums["Bamberg (2)"], "overview")
        check(all(n[2] < b[2] for n, b in zip(values(F, "Bamberg (2)")[4:], values(F, "Bamberg")[4:])), "older sheet has fewer pieces")
        check([cent(x[4]) for x in over[4:6]] == [cent(december[29][2]), cent(december[29][3])] and sums["Dez"] == cent(december[29][2]), "December of the shops")
    if not do("total_row", F, "Übersicht"):
        rows += [(F, "Übersicht", r, over[r - 1][0], "?", cent(over[r - 1][3]), None) for r in (5, 6)]

    # wholesale
    for r, (no, date, who, name, qty, price, amount, note) in enumerate(sale[1:], 2):
        check(re.fullmatch(r"\d\d\.01\.2027", date), "wholesale date", r)
        back = amount.endswith("-")
        check(qty.endswith("-") == back == note.startswith("Retoure"), "wholesale return", r)
        value, right = german(amount.rstrip("-")), german(price) * int(qty.rstrip("-"))
        if value != right:
            hit["typo_amount", B, None].add(r)
            check(sorted(amount) == sorted(f"{right:.2f}".replace(".", ",")) and f"{no} to {who}" in human, "wholesale typing mistake", r)
            value = right if do("typo_amount", B) else value
        if back:
            hit["number_format", B, None].add(r)
            value = -value if do("number_format", B) else D(0)
        if name.startswith("GB") and who == "Kaufhaus Brügge & Söhne":  # human.md must say which gift boxes count and which do not
            check((f"invoice {no} to {who}, 20 + 10 gift boxes, does not count" if note else f"The {qty} large gift boxes on invoice {no} to the same customer were sold normally") in human, "gift boxes in human.md", r)
        if note.startswith("Kommissionsware"):
            hit["text_note", B, None].add(r)
            if do("text_note", B):
                continue
        if "Winter" in name:
            hit["name_variant", B, None].add(r)
        add(B, None, r, "Großhandel", name, value)

    # marketplace: column D is the revenue without VAT, F the payout
    market = values(M)
    check(market[3][3] == "Erl." and market[4][3] == "o. USt." and market[3][5] == "Ausz.", "marketplace header")
    for r, (sku, name, qty, net, fee, paid) in enumerate(market[5:], 6):
        if qty is None:
            continue
        check(NUMBER[sku] == name, "marketplace article", r)
        check(cent(net) == cent(D(str(fee)) + D(str(paid))), "marketplace fee", r)
        add(M, "Abrechnung", r, "Marktplatz", name, cent(net) if do("header", M, "Abrechnung") else cent(paid))

    # Denmark: the rows below the heading "Returns" are deducted
    sign, danish = 1, values(N)
    check("DKK" in danish[1][0] and "excl." in danish[1][0], "Danish header")
    for r, (name, qty, amount) in enumerate(danish[4:], 5):
        if str(name).startswith("Returns"):
            sign = -1
        if amount is None:
            continue
        if sign < 0:
            hit["sign", N, "January"].add(r)
        value = D(str(amount)) * (sign if do("sign", N, "January") else 1)
        add(N, "January", r, "Dänemark", name, rounded(value * RATE) if do("currency", N, "January") else cent(value))
    return rows, hit


def total(rows):
    return sum(x[5] for x in rows)


rows, hit = run()
units, parties, names = defaultdict(D), defaultdict(D), defaultdict(set)
for _, _, _, u, c, a, name in rows:
    units[u] += a
    parties[c] += a
    names[c].add(name)
for x in sale[1:]:
    names[SAME.get(x[3], x[3])].add(x[3])
check(total(rows) == cent(key["total"]), "total", total(rows), key["total"])
check({u: cent(v) for u, v in key["units"].items()} == units, "units", dict(units))
check({u: cent(v) for u, v in key["parties"].items()} == parties, "parties", dict(parties))
check({c: sorted(v - {c}) for c, v in names.items() if v - {c}} == key["aliases"], "aliases", dict(names))

# previous month
prev = {u: cent(v) for u, v in zip(december[3][1:8], december[29][1:8])}
check(all(cent(sum(D(str(r[i])) for r in december[4:29])) == v for i, v in enumerate(prev.values(), 1)), "sums of the December report")
check(prev == {u: cent(v) for u, v in key["previous"]["units"].items()} and sum(prev.values()) == cent(key["previous"]["total"]) == cent(december[29][8]), "previous", prev)
check(sum(v for u, v in prev.items() if u in units) == cent(key["previous"]["like_for_like_total"]), "like for like")
check(sorted(set(prev) - set(units)) == key["missing_units"] and sorted(prev) == sorted(key["expected_units"]), "missing units")
check(key["rates"] == {"DKK": float(RATE)}, "rates")

for p in key["planted"]:
    k = (p["kind"], p["file"], p["sheet"])
    if p["rows"] or p["scope"] == "rows":
        check(sorted(hit[k]) == sorted(p["rows"]), p["id"], "rows", sorted(hit[k]), p["rows"])
        check(all(int(re.sub(r"\D", "", c)) in p["rows"] for c in p["cells"]), p["id"], "cells")
    effect = total(run(k)[0]) - total(rows)
    check(effect == cent(p["effect_on_total"]) and (effect != 0) == (p["changes"] == "total"), p["id"], "effect", effect, p["effect_on_total"])
planted = {(p["kind"], p["file"], p["sheet"]) for p in key["planted"]}
decided = asked | {k for k in hit if hit[k]}
check(decided == {k for k in planted if k[0] != "missing_file" and k[:2] != ("name_variant", N)}, "the key does not list exactly the decisions", planted ^ decided)
check(("missing_file", None, None) in planted and key["missing_units"], "missing unit is not listed")
listed = {(p["kind"], p["file"], p["sheet"], tuple(sorted(p["rows"]))) for p in key["planted"]}
check(all((*k, tuple(sorted(r))) in listed for k, r in hit.items() if r), "rows that are not listed")
renamed = {f for f, _, _, _, c, _, name in rows if name not in (None, c)}
check(renamed == {p["file"] for p in key["planted"] if p["kind"] == "name_variant" and p["scope"] == "column"} == {B, N}, "short and English names are not listed", renamed)

counted = {(f, t, r) for f, t, r, *_ in rows}
touched = {(p["file"], p["sheet"], r) for p in key["planted"] for r in p["rows"]}
for t in key["traps"]:
    check(all((t["file"], t["sheet"], r) in counted - touched for r in t["rows"]), t["id"], "is not counted as it stands")

# the only identical bookings are the planted ones, and human.md talks about the right orders
basket = defaultdict(dict)
for no, date, status, sku, name, qty, *_ in web[1:]:
    basket[no, date][sku] = qty
twins = [k for k, v in Counter((d, tuple(x.items())) for (_, d), x in basket.items()).items() if v > 1]
check(twins == [("01/17/2027", (("Z310", "1"),))], "identical orders", twins)
again = [k for k, v in Counter((x[2], x[3], x[4], x[6]) for x in sale[1:]).items() if v > 1]
check([x[0] for x in again] == ["Teestube Hinnerksen"], "identical wholesale rows", again)
alike = defaultdict(set)
for r, x in enumerate(web[1:], 2):
    alike[x[1], x[3], x[5]].add((x[0], r))
alike = {r for v in alike.values() if len({no for no, _ in v}) > 1 for _, r in v}
check(alike and alike <= {r for t in key["traps"] if t["file"] == W for r in t["rows"]}, "rows of different orders look the same, but there is no trap", sorted(alike))
wrapped = [x[0] for x in web if "stornieren" in x[9]]
double = {web[r - 1][0] for r in hit["duplicate", W, None]}
check(len(double) == 1 and f"order {min(double)} is in the export twice" in human and f"order {wrapped[0]} only did not want" in human, "orders in human.md", double, wrapped)
check(f"order for {max(int(x[5]) for x in web[1:])} gift boxes" in human, "large order in human.md")
for f, n in ((W, len(web) - 1), (B, len(sale) - 1), (N, len(values(N)) - 4), (M, len(values(M)) - 5), *((F, len(values(F, t)) - 4) for t in ("Lüneburg", "Bamberg", "Bamberg (2)", "Dez")), (Z, len(ARTICLES))):
    check(20 <= n <= 150, f, "size", n)

for f in sorted(FILES.glob("*.xlsx")):
    a, b = load_workbook(f, data_only=True), load_workbook(f)
    for ws in b:
        for row in ws.iter_rows():
            for c in row:
                check(c.data_type != "f" or a[ws.title][c.coordinate].value is not None, f.name, c.coordinate, "has no calculated value")
    core = zipfile.ZipFile(f).read("docProps/core.xml").decode()
    check("2027-01-10" <= re.search(r"<dcterms:modified[^>]*>([^<]+)", core)[1] < "2027-02-10" and a.properties.creator != "openpyxl", f.name, "properties")
print("set-18:", f"total {total(rows):,.2f}", "- OK, everything agrees with key.json" if not problems else "- NOT OK")
print("\n".join(problems))
sys.exit(bool(problems))
