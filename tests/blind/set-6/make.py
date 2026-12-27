#!/usr/bin/env python3
"""Set 6: pottery maker, revenue by sales channel and product. Writes files/, key.json and human.md (deterministic)."""
import csv, datetime as dt, io, json, random, shutil, subprocess, tempfile, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
rnd = random.Random(61125)
JOBS, MARKS, LEDGER, ALIASES, CSV, effects = [], {}, [], {}, {}, {}
CHF = D("1.0713")  # November 2025


def q(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def exact(x):  # rounds to cents, but never a half cent (two people could round it differently)
    assert abs(D(x)) % D("0.01") != D("0.005"), f"half a cent: {x}"
    return q(x)


def de(x):  # 1234.5 -> 1.234,50
    return f"{q(x):,.2f}".replace(",", "#").replace(".", ",").replace("#", ".")


def mark(tags, file, sheet, row, col=None):
    for t in (tags or "").split():
        m = MARKS.setdefault(t, {"file": file, "sheet": sheet, "rows": [], "cells": []})
        m["rows"].append(row)
        if col:
            m["cells"].append(f"{col}{row}")


def put(ws, r, vals, fmt=None, **style):
    for c, v in enumerate(vals, 1):
        if v is None or v == "":
            continue
        x = ws.cell(r, c, v)
        if fmt and c in fmt:
            x.number_format = fmt[c]
        for k, s in style.items():
            setattr(x, k, s)


def widths(ws, *w):
    for i, x in enumerate(w, 1):
        ws.column_dimensions[L(i)].width = x


def book(name, title, author, editor, created, modified):
    wb = Workbook()
    wb.active.title = title
    JOBS.append((wb, name, author, editor, created, modified))
    return wb, wb.active


def finish():
    """Recalculate all workbooks in LibreOffice, then set the document properties."""
    with tempfile.TemporaryDirectory() as t:
        src, dst = Path(t, "in"), Path(t, "out")
        src.mkdir()
        for wb, name, *_ in JOBS:
            wb.save(src / name)
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind2", "--headless", "--convert-to",
                        "xlsx:Calc MS Excel 2007 XML", "--outdir", str(dst), *[str(src / j[1]) for j in JOBS]],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _, name, author, editor, created, modified in JOBS:
            core = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties '
                    'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
                    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
                    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
                    f'<dc:creator>{escape(author)}</dc:creator><cp:lastModifiedBy>{escape(editor)}</cp:lastModifiedBy>'
                    f'<dcterms:created xsi:type="dcterms:W3CDTF">{created}:00Z</dcterms:created>'
                    f'<dcterms:modified xsi:type="dcterms:W3CDTF">{modified}:00Z</dcterms:modified></cp:coreProperties>')
            app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxml'
                   'formats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application>'
                   '<AppVersion>16.0300</AppVersion></Properties>')
            stamp = dt.datetime.fromisoformat(modified).timetuple()[:6]
            with zipfile.ZipFile(dst / name) as a, zipfile.ZipFile(OUT / name, "w", zipfile.ZIP_DEFLATED) as b:
                for n in a.namelist():
                    data = {"docProps/core.xml": core.encode(), "docProps/app.xml": app.encode()}.get(n) or a.read(n)
                    b.writestr(zipfile.ZipInfo(n, stamp), data, zipfile.ZIP_DEFLATED)


# ---------------------------------------------------------------- products: number, name, retail price with VAT, dealer price,
# weight of sales, name on the marketplace, name in Basel
PRODUCTS = [z.split("|") for z in """L101|Becher Linde 300 ml|14.90|6.90|10|Linden mug 300 ml|Becher Linde 3 dl
L102|Espressotasse Linde 80 ml|11.90|5.50|6|Linden espresso cup 80 ml|Espressotasse Linde 0.8 dl
L110|Teller Linde 21 cm|17.90|8.30|7|Linden side plate 21 cm|
L111|Teller Linde 26 cm|23.90|11.20|8|Linden dinner plate 26 cm|
L120|Schale Linde 14 cm|15.90|7.40|5|Linden bowl 14 cm|
L121|Schale Linde 22 cm|28.90|13.50|3|Linden bowl 22 cm|
B101|Becher Birke 300 ml|15.90|7.30|8|Birch mug 300 ml|Becher Birke 3 dl
B110|Teller Birke 21 cm|18.90|8.70|5|Birch side plate 21 cm|
B111|Teller Birke 26 cm|23.90|11.20|6|Birch dinner plate 26 cm|
B120|Schale Birke 16 cm|17.90|8.40|4|Birch bowl 16 cm|
B121|Schale Birke 18 cm|20.90|9.80|4|Birch bowl 18 cm|
B130|Krug Birke 1,2 l|42.90|19.90|2|Birch pitcher 1.2 l|Krug Birke 12 dl
A201|Vase Ahorn 15 cm|26.90|12.50|3|Maple vase 15 cm|
A202|Vase Ahorn 25 cm|47.90|22.40|2|Maple vase 25 cm|
A210|Übertopf Ahorn 14 cm|21.90|10.10|2|Maple planter 14 cm|
A220|Windlicht Ahorn|16.90|7.90|5|Maple tealight holder|
Z301|Butterdose|32.90|15.30|3|Butter dish|
Z302|Auflaufform 30 cm|39.90|18.60|3|Baking dish 30 cm|Gratinform 30 cm
Z303|Teekanne 1,0 l|56.90|26.50|3|Teapot 1.0 l|Teekrug 10 dl
Z304|Salztopf mit Deckel|24.90|11.60|2|Salt crock with lid|
Z305|Müslischalen, 4er-Set|59.90|27.80|3|Cereal bowls, set of 4|Müeslischalen, Set à 4 Stk.
Z306|Zuckerdose|22.90|10.60|2|Sugar bowl|
Z320|Buch Drehen und Glasieren|29.80|19.50|2||Buch «Drehen und Glasieren»""".split("\n")]
NAME, GROSS, DEALER, WEIGHT, ENGLISH, SWISS = ({p[0]: p[i] for p in PRODUCTS} for i in range(1, 7))
for d in (GROSS, DEALER, WEIGHT):
    d.update({k: D(v) for k, v in d.items()})
VAT = {k: D("1.07") if k == "Z320" else D("1.19") for k in NAME}
net = lambda sku, gross: exact((gross / VAT[sku]).quantize(D("0.0000001")))
UNITS = ["Laden Freiburg", "Laden Lindau", "Werksverkauf Ebernau", "Onlineshop", "Marktplatz", "Fachhandel", "Tochter Basel", "Tochter Utrecht"]
prev = {}


def count(unit, sku, amount, alias=None):
    LEDGER.append((unit, NAME[sku], amount))
    if alias and alias != NAME[sku] and alias not in ALIASES.setdefault(NAME[sku], []):
        ALIASES[NAME[sku]].append(alias)


def quantity(sku, factor, spread=0.3):
    return max(1, int(float(WEIGHT[sku]) * factor * rnd.uniform(1 - spread, 1 + spread) + 0.5))


BOLD, WHITE = Font(bold=True), Font(bold=True, color="FFFFFF")
TOP, LINE = Border(top=Side(style="thin")), Border(bottom=Side(style="thin"))
AMT, DATE = "#,##0.00", "DD.MM.YYYY"

# ---------------------------------------------------------------- shops: one workbook, one sheet per shop, one row per product
F_SH = "Filialen_November_2025.xlsx"
wb, over = book(F_SH, "Übersicht", "Katrin Molzahn", "Katrin Molzahn", "2025-02-03T09:14", "2025-12-02T16:37")


def shop(title, unit, factor, skip=(), late=(), gross=False, head="", notes=(), extra=None, back=None, final=None):
    """One sheet. late: rows below the range of the sum formula; back: product that was only returned;
    gross: amounts with VAT; final: the finished sheet of which this one is an earlier state."""
    ws = wb.create_sheet(title)
    ws.merge_cells("A1:G1")
    put(ws, 1, [head], font=Font(bold=True, size=13), alignment=Alignment(horizontal="center"))
    put(ws, 3, ["Art.-Nr.", "Artikel", "Stück", "Umsatz", "Vormonat", "Vorjahr", "Bemerkung"], font=BOLD, fill=PatternFill("solid", fgColor="E2EFDA"), border=LINE)
    amount = (lambda s, n: n * GROSS[s]) if gross else (lambda s, n: net(s, n * GROSS[s]))
    r, total, wrong = 3, D(0), D(0)
    for sku in [s for s in NAME if s not in skip and s not in late] + list(late):
        r += 1
        n = -1 if sku == back else quantity(sku, factor)
        a, before, year = amount(sku, n), amount(sku, quantity(sku, factor * .85)), amount(sku, quantity(sku, factor * .95))
        if final:
            n = max(1, int(final.cell(r, 3).value * rnd.uniform(.55, .82)))
            a, before, year = amount(sku, n), q(final.cell(r, 5).value), q(final.cell(r, 6).value)
        put(ws, r, [sku, NAME[sku], n, float(a), float(before) if sku not in late else None, float(year) if sku not in late else None,
                    "Rückgabe aus Oktober, sonst nicht verkauft" if n < 0 else ""], {4: AMT, 5: AMT, 6: AMT})
        if n < 0:
            mark("t04", F_SH, title, r)
        good = net(sku, a) if gross else a
        if unit:
            count(unit, sku, good)
            if sku not in late:
                prev[unit] = prev.get(unit, D(0)) + (net(sku, before) if gross else before)
        total, wrong = total + good, wrong + a
    last = r - len(late)
    if extra:
        r += 1
        last = r
        put(ws, r, ["", extra[0], extra[1], extra[2]], {4: AMT})
        mark("p05", F_SH, title, r, "D")
        effects["p05"] = q(extra[2])
    r += 1
    put(ws, r, ["Summe", "", *[f"=SUM({c}4:{c}{last})" for c in "CDEF"]], {4: AMT, 5: AMT, 6: AMT}, font=BOLD, border=TOP)
    for i, z in enumerate(notes, r + 2):
        put(ws, i, [z], font=Font(italic=True))
    widths(ws, 10, 29, 8, 13, 13, 13, 42)
    ws.freeze_panes = "A4"
    return ws, r, total, wrong


visible, fr, _, _ = shop("Freiburg", "Laden Freiburg", 6.2, head="Laden Freiburg, November 2025", extra=("Geschenkgutscheine", 31, 1240.0),
                    notes=["Alle Beträge ohne MwSt.", "Gutscheine verkaufen wir seit 3. November."])
hid, _, effects["p01"], _ = shop("Freiburg (2)", None, 1, final=visible, head="Laden Freiburg, November 2025, Stand 22.11.", notes=["Alle Beträge ohne MwSt."])
hid.sheet_state = "hidden"
ws, li, good, wrong = shop("Lindau", "Laden Lindau", 3.9, skip=("Z304",), gross=True, head="Laden Lindau, November 2025",
                           notes=["Beträge aus der Kasse, inkl. MwSt. (19 %, Buch 7 %)."])
effects["p04"] = wrong - good
ws, we, total, _ = shop("Werksverkauf", "Werksverkauf Ebernau", 2.8, late=("Z306", "Z320"), back="B130", head="Werksverkauf Ebernau, November 2025",
                        notes=["Alle Beträge ohne MwSt."])
mark("p03", F_SH, "Werksverkauf", we, "D")
short = sum(a for u, p, a in LEDGER if u == "Werksverkauf Ebernau" and p in (NAME["Z306"], NAME["Z320"]))
effects["p02"] = sum(a for u, _, a in LEDGER if u == "Laden Freiburg") + effects["p05"] + wrong + total - short
prev.update({"Onlineshop": D("6418.37"), "Marktplatz": D("4102.66"), "Fachhandel": D("17935.20"), "Tochter Basel": D("14306.52"), "Tochter Utrecht": D("5377.45")})
put(over, 1, ["Tonwerk Ebernau, Umsatz nach Vertriebskanal"], font=Font(bold=True, size=14))
put(over, 2, ["EUR ohne MwSt."])
put(over, 4, ["Kanal", "Oktober 2025", "November 2025", "Bemerkung"], font=WHITE, fill=PatternFill("solid", fgColor="548235"))
note = {"Onlineshop": "Export kommt aus dem Shopsystem", "Marktplatz": "Export kommt vom Marktplatz", "Fachhandel": "eigene Datei",
        "Tochter Basel": "eigene Datei, Oktober schon in EUR umgerechnet", "Tochter Utrecht": "eigene Datei"}
for i, u in enumerate(UNITS, 5):
    link = {5: f"=Freiburg!D{fr}", 6: f"=Lindau!D{li}", 7: f"=Werksverkauf!D{we}"}.get(i, "folgt")
    put(over, i, [u, float(prev[u]), link, note.get(u)], {2: AMT, 3: AMT})
    over.cell(i, 3).alignment = Alignment(horizontal="right")
put(over, 13, ["Summe", "=SUM(B5:B12)", "offen"], {2: AMT}, font=BOLD, border=TOP)
over.cell(13, 3).alignment = Alignment(horizontal="right")
widths(over, 24, 15, 16, 46)

# ---------------------------------------------------------------- online shop: order lines, export in two parts that overlap on 16 November
F_O1, F_O2 = "onlineshop_2025-11_teil1.csv", "onlineshop_2025-11_teil2.csv"
RETURNED, CANCELLED, AGAIN, BIG = {(5, 1), (9, 2), (13, 0)}, {(19, 1), (26, 0)}, (20, 0), (21, 1)
REFUND = {(18, 0): ("5.00", "Kratzer an der Glasur"), (22, 1): ("7.50", "kleine Macke am Rand"), (25, 0): ("12.00", "Nachlass, Karton beschädigt")}
orders, used, nr = [], set(), 30240
price = {s: net(s, g) for s, g in GROSS.items()}
SKUS, WEIGHTS = list(NAME), [float(w) for w in WEIGHT.values()]
for day in range(0, 31):  # 0 = 31 October
    for k in range(2 if day == 0 else 7 if day == 16 else rnd.choice((3, 3, 4))):
        nr += 1
        lines = []
        for _ in range(1 if (day, k) in ((8, 0), (8, 1), (20, 2), BIG) else rnd.choice((1, 1, 2, 2, 3))):
            while True:
                s, n = rnd.choices(SKUS, WEIGHTS)[0], rnd.choices((1, 2, 3, 4, 6), (40, 30, 10, 14, 6))[0]
                if (day, s, n) not in used and s not in [x[0] for x in lines]:
                    break
            used.add((day, s, n))
            lines.append([s, n])
        tag, status, remark = "", "versandt", ""
        if day == 0:
            tag = "p07"
        elif day == 8 and k < 2:
            lines, tag = [["L101", 2]], "t01"
            used.add((day, "L101", 2))
        elif (day, k) in RETURNED:
            tag, status = "p09", "retourniert"
        elif (day, k) in CANCELLED:
            tag, status = "p08", "storniert"
            if day == 19:
                replaced = (nr, lines)
        elif (day, k) == AGAIN:
            lines, remark, tag = replaced[1], f"Ersatz für {replaced[0]} (storniert)", "t06"
        elif (day, k) == (20, 2):
            lines, remark, tag = [["L101", 24]], "Händler, Rechnung kommt über Fachhandel (2511-061)", "p11"
        elif (day, k) == BIG:
            lines, remark, tag = [["Z305", 30]], "Weihnachtsgeschenke Belegschaft", "t08"
        elif rnd.random() < .06:
            remark = rnd.choice(("Geschenkverpackung", "Lieferung an Nachbarn möglich", "bitte ohne Rechnung im Paket"))
        orders.append((nr, dt.date(2025, 10, 31) + dt.timedelta(days=day), k, lines, status, remark, tag, REFUND.get((day, k))))
for name, first, final in ((F_O1, 0, 16), (F_O2, 16, 30)):
    out = [["Bestellnummer", "Bestelldatum", "Art.-Nr.", "Artikel", "Menge", "Einzelpreis netto", "Betrag netto", "Status", "Bemerkung"]]
    for nr, date, k, lines, status, remark, tag, refund in orders:
        day = (date - dt.date(2025, 10, 31)).days
        if not first <= day <= final or name == F_O1 and day == 16 and k > 3:
            continue
        again = name == F_O2 and day == 16 and k <= 3
        rows = [(s, n, price[s], n * price[s], status, remark if i == 0 else "") for i, (s, n) in enumerate(lines)]
        if refund:
            rows.append((lines[0][0], "", "", -D(refund[0]), "Teilerstattung", refund[1]))
        for s, n, p, a, st, rem in rows:
            out.append([nr, f"{date:%d.%m.%Y}", s, NAME[s], n, de(p) if p else "", de(a) if a > 0 else de(-a) + "-",
                        "bezahlt" if name == F_O1 and day == 16 else st, rem])
            t = "p06" if again else "p10" if a < 0 else tag
            mark(t, name, None, len(out), "G" if t[:1] == "p" else None)
            if t in ("p06", "p07", "p08", "p09", "p11"):
                effects[t] = effects.get(t, 0) + a
            else:
                count("Onlineshop", s, a)
                effects[t] = effects.get(t, 0) - 2 * a if t == "p10" else 0
    s = io.StringIO()
    csv.writer(s, delimiter=";", lineterminator="\r\n").writerows(out)
    CSV[name] = s.getvalue().encode("cp1252")

# ---------------------------------------------------------------- marketplace: one row per product, English
F_MP = "marketplace_payout_report_2025-11.csv"
table = []
for s, title in ENGLISH.items():
    if title:
        n = quantity(s, 2.6) + (55 if s == "L101" else 0)
        a = net(s, n * GROSS[s])
        table.append((a, s, title, n, exact(a * D("0.1499"))))
s = io.StringIO()
w = csv.writer(s, lineterminator="\n")
w.writerow(["listing_id", "product_title", "units", "sales_excl_vat", "commission", "payout"])
for i, (a, sku, title, n, fee) in enumerate(sorted(table, key=lambda x: (-x[0], x[1])), 2):
    w.writerow([f"EB-{70400 + int(sku[1:]) * 3 + ord(sku[0])}", title, n, f"{a:,.2f}", f"-{fee:,.2f}", f"{a - fee:,.2f}"])
    count("Marktplatz", sku, a, title)
    effects["p12"] = effects.get("p12", 0) - fee
    if sku in ("B120", "B121"):
        mark("t03", F_MP, None, i)
CSV[F_MP] = s.getvalue().encode("utf-8")

# ---------------------------------------------------------------- dealers: invoice lines with quantity x price less discount
DEALERS = {"Wohnkultur Eberling": 5, "Tischkultur Hasselbrink": 10, "Keramikstube Wendisch": 0, "Haushaltswaren Trübswetter": 5, "Kunsthandwerk Bruckhoff": 0,
           "Blumen Ittenbach": 0, "Teehaus Quendel": 5, "Landhausstil Vossenried": 10, "Museumsladen Kloster Ahrbach": 0, "Hofladen Sieverding": 0,
           "Küchenwerk Radenbach": 5, "Geschenke Marquardsen": 10}
F_DE = "Fachhandel_RgAusgang_Nov25.xlsx"
wb, ws = book(F_DE, "Rechnungen", "Jörn Tesmer", "Jörn Tesmer", "2025-11-03T08:05", "2025-12-03T11:52")
put(ws, 1, ["Rechnungsausgang Fachhandel, November 2025"], font=Font(bold=True, size=13))
put(ws, 2, ["Beträge in EUR, netto"])
put(ws, 4, ["Rg.-Nr.", "Rg.-Datum", "Kunde", "Art.-Nr.", "Artikel", "Menge", "Preis", "Rab. %", "Betrag", "Vermerk"], font=BOLD,
    fill=PatternFill("solid", fgColor="FFF2CC"), border=LINE)
WORK = [d for d in range(3, 29) if dt.date(2025, 11, d).weekday() < 5]
SPECIAL = {  # position of the invoice: customer, lines (product, quantity), remark, tag
    7: ("Museumsladen Kloster Ahrbach", [("A201", 12), ("A220", 18)], "Kommission, Abrechnung erst nach Verkauf", "p17"),
    12: ("Hotelgruppe Falkenried", [("B111", 600)], "Erstausstattung 3 Häuser", "t02"),
    15: ("Kunsthandwerk Bruckhoff", [("B101", 2)], "Muster, kostenlos", "t07"),
    19: ("Landhausstil Vossenried", [("L111", 30)], "", "p19"),
    20: ("Teehaus Quendel", [("L101", 24)], "Bestellung über Onlineshop", ""),
    25: ("Haushaltswaren Trübswetter", [("L121", 12)], "", "p16")}
days, r = sorted(rnd.choices(WORK, k=32)), 4
less = lambda who, tag: 15 if "Hotel" in who else 100 if tag == "t07" else DEALERS[who]
seen = {(n * DEALER[s] * (100 - less(who, tag)) / 100, x) for i, (who, lines, _, tag) in SPECIAL.items() for s, n in lines for x in (who, days[i])}
for i, d in enumerate(days):
    who, lines, remark, tag = SPECIAL.get(i) or (rnd.choice([x for x in DEALERS if x != "Museumsladen Kloster Ahrbach"]), [], "", "")
    rebate = less(who, tag)
    for _ in range(0 if lines else rnd.choice((2, 3, 3, 4))):
        while True:
            s, n = rnd.choices(SKUS, WEIGHTS)[0], rnd.choice((6, 6, 12, 12, 18, 24, 36))
            v = n * DEALER[s] * (100 - rebate) / 100
            if s not in [x[0] for x in lines] and abs(v) % D("0.01") != D("0.005") and not seen & {(v, who), (v, d)}:
                break
        lines = lines + [(s, n)]
    for j, (s, n) in enumerate(lines):
        r += 1
        p = DEALER[s] * (10 if tag == "p16" else 1)
        a = exact(n * DEALER[s] * (100 - rebate) / 100)
        seen |= {(a, who), (a, d)}
        name = "Teller 26 cm" if tag == "p19" else NAME[s]
        put(ws, r, [f"2511-{41 + i:03d}", dt.date(2025, 11, d), who, "" if tag == "p19" else s, name, n, float(p), rebate, f"=ROUND(F{r}*G{r}*(1-H{r}/100),2)",
                    remark if j == 0 or tag == "p17" else ""], {2: DATE, 7: AMT, 9: AMT})
        ws.cell(r, 8, rebate)
        mark(tag, F_DE, ws.title, r, {"p17": "I", "p19": "E", "p16": "G"}.get(tag))
        if tag == "p17":
            effects[tag] = effects.get(tag, 0) + a
            continue
        count("Fachhandel", s, a, name)
        if tag == "p16":
            effects[tag] = 9 * a
put(ws, r + 1, ["Summe", *[""] * 7, f"=SUM(I5:I{r})"], {9: AMT}, font=BOLD, border=TOP)
widths(ws, 10, 11, 31, 9, 28, 8, 9, 8, 12, 42)
ws.freeze_panes = "A5"

# ---------------------------------------------------------------- Basel: Swiss names, francs, amounts as text (1’234.50)
F_BS = "Basel_November.xlsx"
wb, ws = book(F_BS, "Nov 25", "Reto Ammeler", "Reto Ammeler", "2025-12-01T10:22", "2025-12-04T09:41")
put(ws, 1, ["Tonwerk Ebernau (Schweiz) AG, Basel"], font=Font(bold=True, size=12))
put(ws, 2, ["Verkäufe November 2025, in CHF exkl. MWST"])
put(ws, 4, ["Pos.", "Artikel", "Stk.", "Umsatz"], font=BOLD, border=LINE)
swiss = lambda x: f"{x:,.2f}".replace(",", "’")
r, total, pieces = 4, D(0), 0
for s in NAME:
    if s in ("L120", "A210"):
        continue
    r += 1
    n = quantity(s, 6.1)
    a = exact((n * (D(int(GROSS[s] * D("1.3"))) + D("0.90")) / D("1.081")).quantize(D("0.0000001")))
    name = SWISS[s] or NAME[s]
    put(ws, r, [r - 4, name, n, swiss(a)])
    ws.cell(r, 4).alignment = Alignment(horizontal="right")
    if SWISS[s]:
        mark("p18", F_BS, ws.title, r, "B")
    e = exact(a * CHF)
    count("Tochter Basel", s, e, name)
    effects["p14"] = effects.get("p14", 0) + a - e
    effects["p15"] = effects.get("p15", 0) - (e if a >= 1000 else 0)
    total, pieces = total + a, pieces + n
put(ws, r + 1, ["Total", "", pieces, swiss(total)], font=BOLD, border=TOP)
ws.cell(r + 1, 4).alignment = Alignment(horizontal="right")
widths(ws, 7, 32, 8, 14)

# ---------------------------------------------------------------- answer key
units, parties = {}, {}
for u, p, a in LEDGER:
    units[u] = units.get(u, D(0)) + a
    parties[p] = parties.get(p, D(0)) + a
P = [  # id, kind, scope, changes, needs_human, what
    ("p01", "hidden", "sheet", "total", 0, "Hidden sheet with the interim figures of Freiburg from 22 November; the visible sheet 'Freiburg' is the final one."),
    ("p02", "total_row", "sheet", "total", 0, "The overview only repeats the sums of the three shop sheets, so its November figures must not be added."),
    ("p03", "checksum", "rows", "nothing", 0, f"The sum formula stops two rows too early and shows {short:,.2f} EUR too little (the overview takes over the wrong sum); the rows are right."),
    ("p04", "gross_net", "column", "total", 0, "The note below the table says that the amounts of Lindau include VAT (19 %, book 7 %), while all other files are without VAT."),
    ("p05", "other", "rows", "total", 1, "Sold gift vouchers stand among the products, but they are not revenue."),
    ("p06", "duplicate", "rows", "total", 0, "The two exports overlap: four orders of 16 November are in part 1 and again in part 2, only with a newer status."),
    ("p07", "other_month", "rows", "total", 0, "The first two orders in the list are from 31 October."),
    ("p08", "cancelled", "rows", "total", 0, "Orders with the status 'storniert' are cancelled and do not count, although the amount is still there."),
    ("p09", "cancelled", "rows", "total", 1, "Orders with the status 'retourniert' were sent back; the file does not say whether the money was paid back."),
    ("p10", "number_format", "rows", "total", 0, "Partial refunds have the minus sign behind the number (5,00-); read as positive numbers they would be added instead of deducted."),
    ("p11", "duplicate", "rows", "total", 0, "The remark says that this dealer order is invoiced by Fachhandel, where it is in the list as 2511-061, so it must not count twice."),
    ("p12", "header", "column", "total", 0, "The revenue is in the column 'sales_excl_vat'; 'payout' is what is left after the commission of the marketplace."),
    ("p13", "name_variant", "column", "split", 0, "The marketplace uses English product names without our article numbers, for example 'Linden mug 300 ml' for 'Becher Linde 300 ml'."),
    ("p14", "currency", "file", "total", 1, "All amounts of Basel are in Swiss francs and must be converted with the rate of the month."),
    ("p15", "number_format", "column", "total", 0, "The amounts are text with a Swiss thousands separator (1’234.50); rows that cannot be read as a number would be lost."),
    ("p16", "typo_amount", "rows", "total", 0, "The price of this bowl is 135.00 instead of 13.50 as in all other rows, so the amount is ten times too high."),
    ("p17", "text_note", "rows", "total", 0, "The remark says that these goods are on consignment and will be invoiced only after they are sold, so they are not revenue yet."),
    ("p18", "name_variant", "rows", "split", 0, "Basel uses Swiss product names, for example 'Gratinform' for 'Auflaufform' and '3 dl' for '300 ml'."),
    ("p19", "name_variant", "rows", "split", 1, "'Teller 26 cm' has no article number and could be Linde or Birke, which cost the same."),
    ("p20", "missing_file", "file", "nothing", 1, "Tochter Utrecht is in the overview with a figure for October but has sent no file for November."),
]
PLACE = {"p01": (F_SH, "Freiburg (2)"), "p02": (F_SH, "Übersicht"), "p04": (F_SH, "Lindau"), "p12": (F_MP, None), "p13": (F_MP, None),
         "p14": (F_BS, "Nov 25"), "p15": (F_BS, "Nov 25"), "p20": (None, None)}
CELLS = {"p02": ["C5", "C6", "C7"], "p04": ["D3"], "p12": ["D1"], "p13": ["B1"], "p14": ["A2"], "p15": ["D4"]}
planted = []
for pid, kind, scope, changes, human, what in P:
    m = MARKS.get(pid) if pid not in PLACE else dict(zip(("file", "sheet"), PLACE[pid]), rows=[], cells=CELLS.get(pid, []))
    planted.append({"id": pid, "kind": kind, **m, "scope": scope, "effect_on_total": float(q(effects[pid])) if changes == "total" else 0.0,
                    "changes": changes, "needs_human": bool(human), "what": what})
MARKS["t05"] = {"file": F_O2, "sheet": None, "rows": []}
T = {"t01": "Two equal order lines on the same day are right, because they have different order numbers.",
     "t02": "A very large order, but quantity times price fits and the remark explains it.",
     "t03": "Two different bowls with almost the same name (16 cm and 18 cm) must not be merged.",
     "t04": "A genuine negative amount for a returned jug.",
     "t05": "Part 2 continues part 1; although four orders are in both, neither file replaces the other.",
     "t06": "The word 'storniert' in the remark belongs to the older order; this order is valid.",
     "t07": "A free sample with the amount 0.00 is right.",
     "t08": "A large online order for Christmas gifts, but quantity times price fits."}
traps = [{"id": t, **{k: MARKS[t][k] for k in ("file", "sheet", "rows")}, "what": w} for t, w in T.items()]
f2 = lambda d: {k: float(q(v)) for k, v in sorted(d.items())}
total_prev = sum(prev.values())
key = {"month": "2025-11", "measure": "revenue", "currency": "EUR", "party_type": "product", "total": float(q(sum(units.values()))),
       "units": f2(units), "parties": f2(parties), "aliases": {k: sorted(v) for k, v in sorted(ALIASES.items())},
       "unit_aliases": {"Laden Freiburg": ["Freiburg"], "Laden Lindau": ["Lindau"], "Werksverkauf Ebernau": ["Werksverkauf"], "Onlineshop": ["onlineshop"],
                        "Marktplatz": ["marketplace"], "Tochter Basel": ["Basel", "Tonwerk Ebernau (Schweiz) AG"], "Tochter Utrecht": ["Utrecht"]},
       "expected_units": sorted(UNITS), "missing_units": ["Tochter Utrecht"],
       "previous": {"month": "2025-10", "total": float(q(total_prev)), "units": f2(prev), "like_for_like_total": float(q(total_prev - prev["Tochter Utrecht"]))},
       "rates": {"CHF": float(CHF)}, "planted": planted, "traps": traps}

names = lambda col: "\n".join(f"- {b} = {NAME[s]}" for s, b in col.items() if b)
HUMAN = f"""# What the person in charge knows (set 6)

Tonwerk Ebernau makes pottery. The report shows the revenue without VAT in euros, by sales channel and by product.

## Month and files
- The report is for November 2025. It is compared with October 2025.
- The October figures of all channels are in the overview sheet of the shop file. They are final, in euros and without VAT.
- Eight channels should report: Laden Freiburg, Laden Lindau, Werksverkauf Ebernau, Onlineshop, Marktplatz, Fachhandel, Tochter Basel and Tochter Utrecht.
- Utrecht has not sent anything. I do not know their revenue in November. Leave Utrecht out and compare with October without Utrecht.

## Exchange rate for November 2025
- 1 Swiss franc = {CHF} euros.
- Each row is converted and rounded to two decimals. Then the rows are added. The same goes for taking out the VAT.

## Shops
- The overview sheet only repeats the sums of the shop sheets. The rows in the shop sheets count.
- The hidden sheet "Freiburg (2)" is an old interim version. It does not count.
- The amounts of Lindau include VAT: 19 % for pottery and 7 % for the book. This is also true for their column "Vormonat".
- The sum below the list of the Werksverkauf is wrong. The rows are right. I do not know who changed the formula.
- We do not count sold gift vouchers as revenue.
- The jug that came back in the Werksverkauf reduces the revenue of November.

## Online shop
- The order date decides the month.
- The export came in two parts. Some orders of 16 November are in both parts. They count once. Both parts are valid.
- Cancelled orders do not count.
- Returned orders were paid back in full. They do not count.
- Partial refunds are deducted.
- The dealer order with 24 mugs counts under Fachhandel, not under Onlineshop.
- The order with 30 sets of bowls is real.

## Marketplace
- Our revenue is the sales value without VAT. The commission is a cost and is not deducted.

## Dealers (Fachhandel)
- The invoice date decides the month.
- Goods on consignment (Kommission) count only when the dealer has sold them. That was not the case in November.
- The dealer price of the bowl Schale Linde 22 cm is 13.50 euros.
- The "Teller 26 cm" on invoice 2511-060 is Teller Linde 26 cm.
- The big order of the hotel group is real. The two sample mugs are free.

## Product names
Schale Birke 16 cm and Schale Birke 18 cm are different products. So are the plates with 21 cm and 26 cm, and the Linde and Birke versions of everything.

Names on the marketplace:
{names(ENGLISH)}

Names in Basel:
{names(SWISS)}
"""

if __name__ == "__main__":
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    for name, data in CSV.items():
        (OUT / name).write_bytes(data)
    finish()
    (HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (HERE / "human.md").write_text(HUMAN, encoding="utf-8")
    print("set 6 written:", len(planted), "planted,", len(traps), "traps, total", key["total"])
