#!/usr/bin/env python3
"""set-9: writes files/ and key.json. Fixed seed, so every run gives the same content. Needs openpyxl and LibreOffice."""
import csv, datetime as dt, io, json, os, random, shutil, subprocess, tempfile, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
R = random.Random(260131)
CHF = D("1.0713")
F_LU, F_ER, F_LZ, F_WE = "Umsatz_Luebeck_Jan26.csv", "Erfurt Wochenumsätze Januar 2026.xlsx", "Luzern Januar 26.xlsx", "webshop_orders_2026-01.csv"
F_GK, F_MP, F_OV = "Großkunden Januar 2026.xlsx", "Marketplace statement Jan 2026.xlsx", "Umsatz 2025 Filialen und Kanäle.xlsx"
LU, ER, LZ, BA, WE, MP, GK, PU = "Filiale Lübeck", "Filiale Erfurt", "Filiale Luzern", "Filiale Bamberg", "Onlineshop", "Marktplatz", "Großkunden", "Pop-up-Store Weimar"
FA, KR, PA, PI, ST, KZ, BU = GROUPS = ["Farben", "Keilrahmen", "Papier und Blöcke", "Pinsel und Zubehör", "Staffeleien", "Stifte und Kreiden", "Bücher"]
CAT = {  # key: name, shop price incl. VAT, VAT %, group, name in the web shop, name on the marketplace
    "a12": ("Aquarellkasten 12 Farben", "24.90", 19, FA, "Watercolour set, 12 pans", "Watercolor Set 12 Pans"),
    "a24": ("Aquarellkasten 24 Farben", "42.90", 19, FA, "Watercolour set, 24 pans", "Watercolor Set 24 Pans"),
    "aw": ("Acrylfarbe Titanweiß 120 ml", "6.90", 19, FA, "Acrylic paint titanium white, 120 ml", "Acrylic Paint Titanium White 120ml"),
    "as": ("Acrylfarben-Set 10 x 22 ml", "19.90", 19, FA, "Acrylic paint set, 10 x 22 ml", "Acrylic Paint Set 10x22ml"),
    "oe": ("Ölfarben-Set 8 x 37 ml", "39.90", 19, FA, "Oil paint set, 8 x 37 ml", "Oil Paint Set 8x37ml"),
    "go": ("Gouachefarben 14 Töpfe", "17.90", 19, FA, "Gouache paints, 14 jars", "Gouache Paint 14 Jars"),
    "lo": ("Leinöl 250 ml", "7.90", 19, FA, "Linseed oil, 250 ml", "Linseed Oil 250ml"),
    "k4": ("Keilrahmen 40 x 50 cm", "8.90", 19, KR, "Stretched canvas 40 x 50 cm", "Stretched Canvas 40x50cm"),
    "k5": ("Keilrahmen 50 x 70 cm", "13.90", 19, KR, "Stretched canvas 50 x 70 cm", "Stretched Canvas 50x70cm"),
    "k8": ("Keilrahmen 80 x 100 cm", "27.90", 19, KR, "Stretched canvas 80 x 100 cm", "Stretched Canvas 80x100cm"),
    "s4": ("Skizzenbuch A4", "9.90", 19, PA, "Sketchbook A4", "Sketch Book A4"),
    "s5": ("Skizzenbuch A5", "6.90", 19, PA, "Sketchbook A5", "Sketch Book A5"),
    "ab": ("Aquarellblock 24 x 32 cm", "16.90", 19, PA, "Watercolour pad 24 x 32 cm", "Watercolor Pad 24x32cm"),
    "am": ("Acrylmalblock 30 x 40 cm", "12.90", 19, PA, "Acrylic paper pad 30 x 40 cm", "Acrylic Paper Pad 30x40cm"),
    "ps": ("Pinselset Synthetik 6-teilig", "14.90", 19, PI, "Synthetic brush set, 6 pieces", "Brush Set Synthetic 6 pcs"),
    "rp": ("Rundpinsel Rotmarder Größe 8", "21.90", 19, PI, "Round sable brush, size 8", "Sable Brush Round No. 8"),
    "fp": ("Flachpinsel Borste Größe 12", "5.90", 19, PI, "Flat bristle brush, size 12", "Bristle Brush Flat No. 12"),
    "pal": ("Holzpalette oval", "8.50", 19, PI, "Wooden palette, oval", "Wooden Palette Oval"),
    "fx": ("Fixativ-Spray 400 ml", "9.90", 19, PI, "Fixative spray, 400 ml", "Fixative Spray 400ml"),
    "ts": ("Tischstaffelei Buche", "34.90", 19, ST, "Table easel, beech", "Table Easel Beech Wood"),
    "fs": ("Feldstaffelei Aluminium", "49.90", 19, ST, "Field easel, aluminium", "Aluminum Field Easel"),
    "at": ("Atelierstaffelei Ulme", "149.00", 19, ST, "Studio easel, elm", "Studio Easel Elm Wood"),
    "bs": ("Buntstifte 36 Farben", "29.90", 19, KZ, "Colouring pencils, 36 colours", "Colored Pencils Set of 36"),
    "bl": ("Bleistiftset 12 Härtegrade", "11.90", 19, KZ, "Graphite pencils, 12 grades", "Graphite Pencil Set 12 Grades"),
    "pk": ("Pastellkreiden 48 Farben", "32.90", 19, KZ, "Soft pastels, 48 colours", "Soft Pastels Set of 48"),
    "fl": ("Fineliner-Set 6 Stärken", "10.90", 19, KZ, "Fineliner set, 6 line widths", "Fineliner Set 6 Widths"),
    "kb": ("Kursbuch Aquarell", "24.00", 7, BU, "Course book watercolour (German)", "Watercolor Course Book (German)"),
    "kc": ("Kursbuch Acryl", "22.00", 7, BU, "Course book acrylics (German)", "Acrylics Course Book (German)")}
SHORT = {"k4": "Keilr. 40x50", "k5": "Keilr. 50x70", "k8": "Keilr. 80x100", "aw": "Acryl Titanw. 120 ml", "fp": "Flachp. Borste Gr. 12", "ts": "Tischstaff. Buche",
         "as": "Acrylset 10x22 ml", "a12": "Aquarellk. 12 Fb."}


def q(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


NAME = {k: c[0] for k, c in CAT.items()}
ART = {k: 1010 + 10 * i for i, k in enumerate(CAT)}
VAT = {k: 1 + D(c[2]) / 100 for k, c in CAT.items()}
NET = {k: q(D(c[1]) / VAT[k]) for k, c in CAT.items()}
step = lambda x, s: q(D(round(float(x) / s)) * D(str(s)))
BULK = {k: step(float(p) * 0.8, 0.05) for k, p in NET.items()}


class Row:
    """One line. amt = its true net worth in its own currency, eur() = what counts."""
    def __init__(s, unit, p, qty, price, amt=None, **k):
        s.unit, s.p, s.qty, s.price = unit, p, qty, q(price)
        s.amt = q(qty * s.price) if amt is None else q(amt)
        s.cur, s.tag, s.note, s.counts, s.day = "EUR", None, None, True, None
        s.__dict__.update(k)

    def eur(s):
        x = s.amt * (CHF if s.cur == "CHF" else 1)
        assert abs(x) * 1000 % 10 != 5, (s.__dict__, "the last cent would hang on how a half cent is rounded")
        return q(x)


def tag(rows, *tags):
    return [r for r in rows if r.tag in tags]


def sold(p, f):
    return max(1, round(900 * f / (float(NET[p]) + 12) * R.uniform(0.55, 1.5)))


# ---------------------------------------------------------------- three shops: one row per product
lu = [Row(LU, p, 24 if p == "oe" else sold(p, 0.9), NET[p], tag="swap" if p == "oe" else None) for p in CAT if p != "at"]
lz = [Row(LZ, p, sold(p, 1.9), step(float(NET[p]) * 1.24, 0.05), cur="CHF") for p in CAT if p not in ("go", "kc")]
er = []
for p in CAT:
    if p in ("am", "at"):
        continue
    n = sold(p, 1.0)
    first = min(n - 1, R.randint(0, 1 + n // 9))
    cuts = sorted(R.randint(0, n - first) for _ in range(3))
    weeks = [first, *(b - a for a, b in zip([0, *cuts], [*cuts, n - first]))]
    gross = n * D(CAT[p][1])
    er.append(Row(ER, p, n, CAT[p][1], gross / VAT[p], weeks=weeks, gross=gross, tag={"bs": "ref", "a24": "travel"}.get(p)))

# ---------------------------------------------------------------- web shop: order lines
Q_WEB = lambda p: 1 if NET[p] > 30 else R.choice([1, 1, 1, 2]) if NET[p] > 12 else R.choice([1, 2, 2, 3, 4, 5])
BUSY = {(24, "fs", 1)}
orders = [dict(day=20, time=(9, 14), lines=[("s4", 120, BULK["s4"]), ("bs", 40, BULK["bs"])], tag="school"),
          dict(day=24, time=(11, 5), lines=[("fs", 1, NET["fs"])], tag="pair"), dict(day=24, time=(16, 42), lines=[("fs", 1, NET["fs"])], tag="pair"),
          dict(day=26, time=(13, 27), lines=[("oe", 2, NET["oe"])], tag="harmless", note="Kundin wollte stornieren, behält die Ware aber"),
          *[dict(day=a, time=t, lines=[(p, n, NET[p])], tag="cancelled") for a, t, p, n in ((5, (18, 31), "a24", 1), (12, (8, 52), "k8", 3), (22, (20, 16), "ts", 1), (28, (10, 40), "pk", 2))],
          *[dict(day=a, time=t, lines=[(f"Gift voucher {v} EUR", n, D(v))], tag="voucher") for a, t, v, n in ((9, (12, 3), 50, 1), (21, (19, 45), 25, 2), (29, (9, 58), 100, 1))]]
for day in range(1, 32):
    for _ in range(3 if day == 15 else R.choice([2, 2, 3, 3])):
        lines = []
        while len(lines) < R.choices([1, 2, 3], [60, 28, 12])[0]:
            p = R.choice(list(CAT))
            n = Q_WEB(p)
            if (day, p, n) not in BUSY and p not in [x[0] for x in lines]:
                BUSY.add((day, p, n))
                lines.append((p, n, NET[p]))
        orders.append(dict(day=day, time=(R.randint(7, 22), R.randint(0, 59)), lines=lines, tag=None))
orders.sort(key=lambda o: (o["day"], o["time"]))
no = 70211
for o in orders:
    no += R.randint(1, 4)
    o["no"] = f"W-{no}"
back = R.sample([o for o in orders if o["tag"] is None and len(o["lines"]) == 1 and 4 <= o["day"] <= 13 and o["lines"][0][2] * o["lines"][0][1] > 15], 3)
for i, (o, day, time) in enumerate(zip(sorted(back, key=lambda o: o["no"]), (14, 19, 23), ((10, 21), (15, 8), (9, 33)))):
    orders.append(dict(day=day, time=time, lines=o["lines"], tag="refund", no=f"R-{2107 + i}", note=f"refund for {o['no']}"))
orders.append(dict(day=7, time=(11, 48), lines=[("rp", 2, NET["rp"])], tag="refund", no="R-2106", note="refund for W-70098"))
orders.sort(key=lambda o: (o["day"], o["time"]))
web = []
for o in orders:
    for p, n, price in o["lines"]:
        t = o["tag"]
        web.append(Row(WE, p, n, price, -n * price if t == "refund" else None, day=o["day"], tag=t, note=o.get("note"), no=o["no"], counts=t not in ("school", "cancelled", "voucher"),
                       at_time=f"2026-01-{o['day']:02d} {o['time'][0]:02d}:{o['time'][1]:02d}"))
assert not [r for r in web if r.day == 15 and r.tag]
cut = max(i for i, r in enumerate(web) if r.day == 15) + 1
again = [Row(WE, r.p, r.qty, r.price, day=15, tag="again", no=r.no, at_time=r.at_time, counts=False) for r in web if r.day == 15]
web[cut:cut] = again                                             # two exports, 1-15 January and 15-31 January, one below the other
school = tag(web, "school")[0].no

# ---------------------------------------------------------------- marketplace, 29 December to 31 January
mp, used = [], set()
for i in range(-3, 31):
    day = dt.date(2026, 1, 1) + dt.timedelta(i)
    for _ in range(R.choice([1, 2, 2])):
        while True:
            p = R.choice([k for k in CAT if k != "at"])
            n = Q_WEB(p)
            if (day, p) not in used:
                break
        used.add((day, p))
        mp.append(Row(MP, p, n, q(NET[p] * D("1.05")), day=day, counts=i >= 0, tag=None if i >= 0 else "december", no=f"{R.randint(301, 309)}-{R.randint(1000000, 9999999)}"))

# ---------------------------------------------------------------- key accounts: one sheet per customer
AH, SB, LI, FR = "Kunstschule Ahrensmoor", "Grundschulverbund Steinloh", "Malwerkstatt Lindenhain", "Hotelgruppe Falkenried"
SOLD = {AH: [(8, "as", 24, "bestellt am 18.12.25", "ordered"), (8, "ps", 24), (12, "k5", 40), (12, "k4", 60), (16, "aw", 36), (16, "pal", 12), (22, "ab", 30), (22, "a12", 18), (29, "kb", 10), (29, "fx", 15)],
        SB: [(7, "s4", 1200, None, "big"), (7, "bl", 90), (14, "aw", 80), (14, "fl", 60), (20, "s4", 120, f"über Webshop bestellt, {school}", "school_gk"), (20, "bs", 40, f"über Webshop bestellt, {school}", "school_gk"),
             (21, "s4", -15, "Gutschrift, 15 Stück kamen beschädigt an", "credit"), (27, "go", 48), (27, "ps", 60)],
        LI: [(5, "a24", 6), (5, "ab", 20), (13, "k4", 50, None, "year"), (15, "as", 12), (15, "lo", 10), (23, "oe", 8), (23, "fp", 40), (30, "s5", 50)],
        FR: [(6, "k8", 60), (6, "k5", 80), (14, "aw", 48), (14, "fp", 90), (19, "ts", 20), (19, "as", 25), (28, "k4", 70), (28, "a12", 22)]}
gk = [Row(GK, p, n, BULK[p], day=dt.date(2026, 1, day), who=who, note=(more or [None])[0], tag=(more or [None, None])[1]) for who, rows in SOLD.items() for day, p, n, *more in rows]
numbers = {x: f"R26-{4 + i:04d}" for i, x in enumerate(sorted({(r.day, list(SOLD).index(r.who)) for r in gk}))}
for r in gk:
    r.no = numbers[r.day, list(SOLD).index(r.who)]
old = [Row(GK, r.p, 45 if r.p == "k5" else r.qty, r.price, day=r.day, who=AH, note=r.note, no=r.no, counts=False) for r in gk if r.who == AH and r.day.day <= 16]
dec = [Row(GK, p, n, BULK[p], day=dt.date(2025, 12, day), who=who, no=f"R25-{no:04d}", counts=False) for day, who, no, p, n in (
    (2, AH, 311, "k5", 70), (2, AH, 311, "as", 30), (3, SB, 312, "s4", 200), (5, FR, 314, "k8", 90), (5, FR, 314, "a24", 25), (9, LI, 317, "ab", 35), (10, SB, 318, "bs", 65),
    (11, FR, 319, "fs", 18), (12, AH, 321, "rp", 24), (15, LI, 322, "kb", 20), (16, SB, 324, "ps", 85), (17, AH, 325, "pk", 22), (18, FR, 327, "k4", 120))]

# ---------------------------------------------------------------- year overview 2025: month columns, December is the comparison
now = {}
for r in lu + er + lz + web + mp:
    if r.counts:
        now[r.unit, CAT[r.p][3]] = now.get((r.unit, CAT[r.p][3]), 0) + r.eur()
now |= {(BA, g): D(v) for g, v in zip(GROUPS, (2210, 1130, 1480, 1240, 690, 1520, 310))} | {(PU, g): D(v) for g, v in zip(GROUPS, (1890, 640, 870, 720, 260, 1410, 180))}
now |= {(GK, g): sum((r.amt for r in dec if CAT[r.p][3] == g), D(0)) for g in GROUPS}
SEASON = [0.72, 0.75, 0.83, 0.8, 0.78, 0.7, 0.62, 0.66, 0.84, 0.95, 1.15]
year = []
for u in (LU, ER, LZ, BA, WE, MP, GK, PU):
    for g in GROUPS:
        last = now[u, g] if u == GK else q(now[u, g] * D(str(round(R.uniform(1.2, 1.7), 3))))
        year.append(Row(u, g, 1, last, months=[None if u == PU and m < 10 else q(float(last) * s * R.uniform(0.8, 1.2) / 1.3) for m, s in enumerate(SEASON)] + [last]))

# ---------------------------------------------------------------- writing
THIN = Side(style="thin", color="999999")


def text(ws, cell, value, size=11, bold=False, font="Calibri", merge=None, italic=False, align=None):
    ws[cell] = value
    ws[cell].font = Font(name=font, size=size, bold=bold, italic=italic)
    if align:
        ws[cell].alignment = Alignment(horizontal=align, vertical="center")
    if merge:
        ws.merge_cells(merge)


def table(ws, head, cols, rows, font="Calibri", fill="D9E1F2", color="000000", start=None):
    """cols: title, width, number format, function(row, excel row). Sets row.at."""
    for c, (title, width, _, _) in enumerate(cols, 1):
        if start is None or start == head + 1:
            x = ws.cell(head, c, title)
            x.font, x.fill = Font(name=font, bold=True, color=color), PatternFill("solid", fgColor=fill)
            x.alignment, x.border = Alignment(vertical="center", wrap_text=True), Border(bottom=THIN)
        ws.column_dimensions[L(c)].width = width
    n = start or head + 1
    for r in rows:
        r.at = n
        for c, (_, _, fmt, fn) in enumerate(cols, 1):
            v = fn(r, n)
            if v is not None:
                x = ws.cell(n, c, float(v) if isinstance(v, D) else v)
                x.font = Font(name=font)
                if fmt and (not isinstance(v, str) or v.startswith("=")):
                    x.number_format = fmt
                elif fmt:
                    x.alignment = Alignment(horizontal="right")
        n += 1
    return n


def total(ws, n, cells, label=None, fmt="#,##0.00", font="Calibri", at=1):
    if label:
        ws.cell(n, at, label).font = Font(name=font, bold=True)
    for c, f in cells.items():
        x = ws.cell(n, c, f)
        x.font, x.number_format, x.border = Font(name=font, bold=True), fmt, Border(top=THIN)


BOOKS = []
swiss = lambda x: f"{x:,.2f}".replace(",", "\u2019")
wb = Workbook(); ws = wb.active; ws.title = "Umsatz"
text(ws, "A1", "Filiale Luzern", 14, True, "Verdana")
text(ws, "A2", "Umsatz Januar 2026 pro Artikel, in CHF, exkl. MWST", 9, font="Verdana")
n = table(ws, 4, [("Art.-Nr.", 10, None, lambda r, i: ART[r.p]), ("Bezeichnung", 36, None, lambda r, i: NAME[r.p].replace("ß", "ss")), ("Anz.", 8, "0", lambda r, i: r.qty),
                  ("Preis", 11, "#,##0.00", lambda r, i: r.price), ("Umsatz", 14, "#,##0.00", lambda r, i: swiss(r.amt) if r.amt >= 1000 else r.amt)], lz, "Verdana", "F8CBAD")
total(ws, n, {3: f"=SUM(C5:C{n - 1})"}, "Total", "#,##0", "Verdana")
total(ws, n, {5: f"=SUM(E5:E{n - 1})"}, font="Verdana")
BOOKS.append((F_LZ, wb, ("Reto Ambühler", "Reto Ambühler", "2026-02-02T07:41:00", "2026-02-02T08:16:00")))

wb = Workbook(); ws = wb.active; ws.title = "Januar"
text(ws, "A1", "Filiale Erfurt, Wochenumsätze Januar 2026", 14, True, merge="A1:H1")
text(ws, "A2", "alle Beträge in EUR inkl. MwSt.", 10, italic=True, merge="A2:H2")
WK = ["KW 1 (ab 02.01.)", "KW 2", "KW 3", "KW 4", "KW 5 (bis 31.01.)"]
n = table(ws, 4, [("Artikel", 32, None, lambda r, i: "Reisekasten 24" if r.tag == "travel" else NAME[r.p]), ("MwSt.", 8, "0%", lambda r, i: VAT[r.p] - 1)] +
          [(w, 12, "#,##0.00", lambda r, i, k=k: r.weeks[k] * r.price if r.weeks[k] else None) for k, w in enumerate(WK)] +
          [("Summe", 13, "#,##0.00", lambda r, i: "=SUM(#REF!)" if r.tag == "ref" else f"=SUM(C{i}:G{i})")], er, fill="C6E0B4")
total(ws, n, {c: f"=SUM({L(c)}5:{L(c)}{n - 1})" for c in range(3, 9)}, "Summe")
ws.freeze_panes = "C5"
BOOKS.append((F_ER, wb, ("Birte Lohrengel", "Birte Lohrengel", "2025-02-03T09:05:00", "2026-02-02T17:22:00")))

wb = Workbook(); wo = wb.active; wo.title = "Übersicht"
COLS = [("Datum", 12, "DD.MM.YYYY", lambda r, i: r.day.replace(year=2025) if r.tag == "year" else r.day), ("Rechnung", 11, None, lambda r, i: r.no), ("Artikel", 32, None, lambda r, i: SHORT[r.p] if r.who == FR else NAME[r.p]),
        ("Menge", 8, "#,##0", lambda r, i: r.qty), ("Preis netto", 12, "#,##0.00", lambda r, i: r.price), ("Betrag netto", 14, "#,##0.00", lambda r, i: f"=D{i}*E{i}"), ("Bemerkung", 44, None, lambda r, i: r.note)]
for who, title, rows in [(AH, AH, [r for r in gk if r.who == AH]), (AH, AH + " (alt)", old)] + [(w, w, [r for r in gk if r.who == w]) for w in (SB, LI, FR)]:
    ws = wb.create_sheet(title)
    text(ws, "A1", who, 13, True)
    text(ws, "A2", "Rechnungen Januar 2026, EUR netto", 10)
    n = table(ws, 4, COLS, rows, fill="DDEBF7")
    total(ws, n, {6: f"=SUM(F5:F{n - 1})"}, "Summe")
    for r in rows:
        r.sheet = title
    ws.end = n
ws = wb.create_sheet("Dez 25")
text(ws, "A1", "Rechnungen Dezember 2025, EUR netto", 13, True)
n = table(ws, 3, COLS[:2] + [("Kunde", 30, None, lambda r, i: r.who), ("Artikel", 32, None, lambda r, i: NAME[r.p]), COLS[3], COLS[4], ("Betrag netto", 14, "#,##0.00", lambda r, i: f"=E{i}*F{i}")], dec, fill="DDEBF7")
total(ws, n, {7: f"=SUM(G4:G{n - 1})"}, "Summe")
ws.sheet_state = "hidden"
text(wo, "A1", "Großkunden Januar 2026", 14, True, merge="A1:C1")
CUST = [Row(GK, w, 1, 0, owner=o) for w, o in ((AH, "Pfrommer"), (SB, "Pfrommer"), (LI, "Ostermoor"), (FR, "Ostermoor"))]
n = table(wo, 3, [("Kunde", 32, None, lambda r, i: r.p), ("Umsatz netto", 15, "#,##0.00", lambda r, i: f"='{r.p}'!F{wb[r.p].end}"), ("betreut von", 14, None, lambda r, i: r.owner)], CUST, fill="DDEBF7")
total(wo, n, {2: f"=SUM(B4:B{n - 1})"}, "Gesamt")
BOOKS.append((F_GK, wb, ("Lena Pfrommer", "Jaron Ostermoor", "2025-12-01T10:12:00", "2026-02-03T11:35:00")))

wb = Workbook(); ws = wb.active; ws.title = "Statement"
text(ws, "A1", "Marketplace statement", 14, True, "Arial")
text(ws, "A2", "Seller: Halvorsen Künstlerbedarf", 10, font="Arial")
text(ws, "A3", "Period: Dec 29, 2025 - Jan 31, 2026. Amounts in EUR, without VAT.", 10, font="Arial")
n = table(ws, 5, [("Date", 14, None, lambda r, i: f"{r.day:%b} {r.day.day}, {r.day.year}"), ("Order ID", 14, None, lambda r, i: r.no), ("Item", 36, None, lambda r, i: CAT[r.p][5]), ("Qty", 6, "0", lambda r, i: r.qty),
                  ("Unit price", 11, "0.00", lambda r, i: r.price), ("Item sales", 12, "#,##0.00", lambda r, i: f"=D{i}*E{i}"), ("Commission", 12, "#,##0.00", lambda r, i: f"=-ROUND(F{i}*0.12,2)"),
                  ("Payout", 12, "#,##0.00", lambda r, i: f"=F{i}+G{i}")], mp, "Arial", "404040", "FFFFFF")
total(ws, n, {c: f"=SUM({L(c)}6:{L(c)}{n - 1})" for c in (6, 7, 8)}, "Total", font="Arial")
ws.freeze_panes = "A6"
BOOKS.append((F_MP, wb, ("Seller Services", "Seller Services", "2026-02-01T03:10:00", "2026-02-01T03:10:00")))

wb = Workbook(); ws = wb.active; ws.title = "2025"
text(ws, "A1", "Halvorsen Künstlerbedarf, Umsatz 2025 nach Filialen und Kanälen", 14, True, merge="A1:O1")
text(ws, "A2", "netto in EUR, Luzern umgerechnet", 10, merge="A2:O2")
MON = ["Jan", "Feb", "Mrz", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]
n, ends = 5, []
for u in (LU, ER, LZ, BA, WE, MP, GK, PU):
    e = table(ws, 4, [("Filiale / Kanal", 24, None, lambda r, i: r.unit), ("Warengruppe", 21, None, lambda r, i: r.p)] + [(m, 11, "#,##0.00", lambda r, i, k=k: r.months[k]) for k, m in enumerate(MON)] +
              [("Summe 2025", 13, "#,##0.00", lambda r, i: f"=SUM(C{i}:N{i})")], [r for r in year if r.unit == u], fill="FFE699", start=n)
    total(ws, e, {c: f"=SUM({L(c)}{n}:{L(c)}{e - 1})" for c in range(3, 16)}, f"Summe {u}")
    ends.append(e)
    n = e + 1
total(ws, n, {c: "=" + "+".join(f"{L(c)}{e}" for e in ends) for c in range(3, 16)}, "Gesamt")
text(ws, f"A{n + 2}", "Der Pop-up-Store Weimar war nur im November und Dezember 2025 geöffnet und ist seit Silvester geschlossen. Alle anderen Filialen und Kanäle laufen 2026 weiter.", 9, italic=True)
ws.freeze_panes = "C5"
BOOKS.append((F_OV, wb, ("Ines Halvorsen", "Ines Halvorsen", "2025-02-04T16:30:00", "2026-01-09T14:47:00")))

CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>{}</dc:creator><cp:lastModifiedBy>{}</cp:lastModifiedBy>'
        '<dcterms:created xsi:type="dcterms:W3CDTF">{}Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{}Z</dcterms:modified></cp:coreProperties>')
APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
       '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')


def stamp(path, iso):
    t = dt.datetime.fromisoformat(iso).replace(tzinfo=dt.timezone.utc).timestamp()
    os.utime(path, (t, t))


def finish():
    """LibreOffice calculates the formulas; afterwards author and dates are written back."""
    tmp = Path(tempfile.mkdtemp(prefix="blind-set9-"))
    for i, (_, wb, _) in enumerate(BOOKS):
        wb.save(tmp / f"b{i}.xlsx")
    subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind3", "--headless", "--convert-to", "xlsx", "--outdir", str(tmp / "out"),
                    *[str(tmp / f"b{i}.xlsx") for i in range(len(BOOKS))]], check=True, stdout=subprocess.DEVNULL, timeout=300)
    for i, (name, _, (author, by, created, modified)) in enumerate(BOOKS):
        when = dt.datetime.fromisoformat(modified).timetuple()[:6]
        with zipfile.ZipFile(tmp / "out" / f"b{i}.xlsx") as src, zipfile.ZipFile(OUT / name, "w") as z:
            for item in src.namelist():
                data = {"docProps/core.xml": CORE.format(author, by, created, modified).encode(), "docProps/app.xml": APP.encode()}.get(item, src.read(item))
                z.writestr(zipfile.ZipInfo(item, when), data, zipfile.ZIP_DEFLATED)
        stamp(OUT / name, modified)
    shutil.rmtree(tmp)


def write_csv(name, rows, encoding, delimiter, modified):
    buf = io.StringIO()
    csv.writer(buf, delimiter=delimiter, lineterminator="\r\n").writerows(rows)
    (OUT / name).write_bytes(buf.getvalue().encode(encoding))
    stamp(OUT / name, modified)


OUT.mkdir(exist_ok=True)
for f in OUT.iterdir():
    f.unlink()
finish()
de = lambda x: f"{x:,.2f}".translate(str.maketrans(",.", ".,"))
SWAPPED = {"oe": D("840.72")}
lines = [["Filiale Lübeck – Artikelumsätze Januar 2026"], ["Beträge in €, ohne MwSt."], [], ["Art.-Nr.", "Artikel", "Warengruppe", "Menge", "Preis", "Umsatz"]]
for r in lu:
    lines.append([ART[r.p], NAME[r.p], CAT[r.p][3], r.qty, de(r.price), de(SWAPPED.get(r.p, r.amt))])
    r.at = len(lines)
lines += [["", "Summe", "", sum(r.qty for r in lu), "", de(sum(r.amt for r in lu))], [], ["Kassenabschluss 31.01.2026, geprüft Ohlsen"]]
write_csv(F_LU, [(x + [""] * 6)[:6] for x in lines], "cp1252", ";", "2026-02-02T09:20:00")
lines = ["order_no,created,type,product,qty,unit_price,net_total,status,note".split(",")]
for r in web:
    lines.append([r.no, r.at_time, "refund" if r.tag == "refund" else "order", r.p if r.tag == "voucher" else CAT[r.p][4], r.qty, r.price, abs(r.amt),
                  {"refund": "refunded", "cancelled": "cancelled"}.get(r.tag, "completed"), r.note or ""])
    r.at = len(lines)
write_csv(F_WE, lines, "utf-8", ",", "2026-02-01T06:05:00")

# ---------------------------------------------------------------- key
good = [r for r in lu + er + lz + web + mp + gk if r.counts]
units, parties, aliases = {}, {}, {}
for r in good:
    units[r.unit] = units.get(r.unit, D(0)) + r.eur()
    parties[r.p] = parties.get(r.p, D(0)) + r.eur()
for p in CAT:
    names = {CAT[p][4]} if any(r.p == p for r in web) else set()
    names |= {CAT[p][5]} if any(r.p == p for r in mp) else set()
    names |= {SHORT[p]} if any(r.p == p and r.who == FR for r in gk) else set()
    names |= {NAME[p].replace("ß", "ss")} if any(r.p == p for r in lz) else set()
    names |= {"Reisekasten 24"} if p == "a24" else set()
    aliases[NAME[p]] = sorted(names - {NAME[p]})
prev = {u: sum(r.months[11] for r in year if r.unit == u) for u in (LU, ER, LZ, BA, WE, MP, GK, PU)}


def at(rows):
    return sorted(r.at for r in rows)


def eur(rows):
    return sum((r.eur() for r in rows), D(0))


PL = []


def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    PL.append(dict(id=f"p{len(PL) + 1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                   effect_on_total=float(q(effect)), changes=changes, needs_human=human, what=what))


big = [r for r in lz if r.amt >= 1000]
jan = [r for r in mp if r.counts]
swap, year_row, ref, travel = tag(lu, "swap")[0], tag(gk, "year")[0], tag(er, "ref")[0], tag(er, "travel")[0]
fee = sum(q(r.amt * D("0.12")) for r in jan)
sch, sch_gk = tag(web, "school"), tag(gk, "school_gk")
plant("currency", F_LZ, "Umsatz", [2], ["A2"], "sheet", sum(r.amt for r in lz) - eur(lz), "total", True,
      "Luzern reports in Swiss francs; the rate for January is in none of the files.")
plant("number_format", F_LZ, "Umsatz", at(big), [f"E{i}" for i in at(big)], "rows", -eur(big), "total", False,
      "Amounts from one thousand upwards are text in Swiss style, for example 1’234.50 with a typographic apostrophe, so the sum formula of the file leaves them out.")
plant("gross_net", F_ER, "Januar", [2], ["A2"], "sheet", sum(r.gross - r.amt for r in er), "total", False,
      "Erfurt reports amounts including VAT, all others without; the rate stands in each row, 19 % for goods and 7 % for books.")
plant("total_row", F_GK, "Übersicht", at(CUST), [f"B{i}" for i in at(CUST)], "sheet", eur(gk), "total", False,
      "The first sheet only repeats the sums of the customer sheets; if its four rows are read as revenue, the key accounts count twice (the line 'Gesamt' adds them up once more and is not included in the effect).")
plant("old_version", F_GK, AH + " (alt)", at(old), [f"F{i}" for i in at(old)], "sheet", eur(old), "total", False,
      "This sheet is an older state of the sheet without '(alt)': the same invoice numbers up to 16 January, one of them with a quantity that was corrected later.")
plant("hidden", F_GK, "Dez 25", at(dec), [f"G{i}" for i in at(dec)], "sheet", eur(dec), "total", False,
      "A hidden sheet holds the invoices of December 2025; they are not revenue of January.")
plant("cancelled", F_WE, None, at(tag(web, "cancelled")), [f"H{i}" for i in at(tag(web, "cancelled"))], "rows", eur(tag(web, "cancelled")), "total", False,
      "Four orders have the status 'cancelled' and are not revenue.")
plant("sign", F_WE, None, at(tag(web, "refund")), [f"G{i}" for i in at(tag(web, "refund"))], "rows", -2 * eur(tag(web, "refund")), "total", False,
      "Four refunds (type 'refund') are listed with a positive amount; they reduce revenue.")
plant("duplicate", F_WE, None, at([r for r in web if r.day == 15]), [f"G{i}" for i in at(again)], "rows", eur(again), "total", False,
      "Two exports, 1 to 15 January and 15 to 31 January, stand one below the other, so all order lines of 15 January appear twice.")
plant("duplicate", F_WE, None, at(sch), [f"G{i}" for i in at(sch)], "rows", eur(sch), "total", True,
      f"The school order {school} is also invoiced in {F_GK}, sheet '{SB}', rows {at(sch_gk)[0]} and {at(sch_gk)[1]}; it counts once, and the person in charge says that it belongs to the key accounts.")
plant("other", F_GK, LI, [year_row.at], [f"A{year_row.at}"], "rows", -year_row.eur(), "total", False,
      f"The year is mistyped: invoice {year_row.no} is dated 13.01.2025, but its number lies between invoices of January 2026.")
plant("other", F_WE, None, at(tag(web, "voucher")), [f"D{i}" for i in at(tag(web, "voucher"))], "rows", eur(tag(web, "voucher")), "total", True,
      "Three lines are gift vouchers that were sold; the person in charge says that they are not revenue until they are used.")
plant("typo_amount", F_LU, None, [swap.at], [f"F{swap.at}"], "rows", SWAPPED["oe"] - swap.amt, "total", False,
      "Two digits are swapped: 24 x 33.53 is 804.72, not 840.72; the sum line of the file fits the right amount.")
fr = [r for r in gk if r.who == FR]
plant("name_variant", F_GK, FR, at(fr), [f"C{i}" for i in at(fr)], "rows", 0, "split", False,
      "All products on this sheet are abbreviated, for example 'Keilr. 50x70' for Keilrahmen 50 x 70 cm or 'Aquarellk. 12 Fb.' for Aquarellkasten 12 Farben.")
plant("name_variant", F_WE, None, [], ["D1"], "column", 0, "split", False,
      "The web shop uses English product names for the products that have German names in the shops (the marketplace does the same with slightly different names).")
plant("name_variant", F_ER, "Januar", [travel.at], [f"A{travel.at}"], "rows", 0, "split", True,
      "'Reisekasten 24' is what Erfurt calls the Aquarellkasten 24 Farben; only the person in charge knows it.")
plant("header", F_MP, "Statement", [5], ["F5", "H5"], "column", -fee, "total", True,
      "The statement has 'Item sales' and 'Payout' (after the commission); the person in charge says that item sales are the revenue and the commission is a cost.")
plant("other_month", F_MP, "Statement", at(tag(mp, "december")), [f"A{i}" for i in at(tag(mp, "december"))], "rows", eur(tag(mp, "december")), "total", False,
      "The statement starts on 29 December 2025; the sales of the last three days of December are not revenue of January.")
plant("broken_cell", F_ER, "Januar", [ref.at], [f"H{ref.at}"], "rows", -ref.eur(), "total", False,
      "The sum of this row shows #REF!, and so does the sum below it; the five weeks of the row are there and give the amount.")
plant("missing_file", F_OV, "2025", [r.at for r in year if r.unit == BA] + [ends[3]], [], "rows", 0, "nothing", False,
      "Filiale Bamberg is in the overview of 2025, whose note says that all but the pop-up store go on in 2026, but there is no January file from Bamberg.")


def trap(file, sheet, rows, what):
    return dict(file=file, sheet=sheet, rows=rows, what=what)


TR = [trap(F_WE, None, at(tag(web, "pair")), "Two orders on the same day for the same easel at the same price, but with different order numbers and times: both count."),
      trap(F_GK, SB, at(tag(gk, "big")), "1,200 sketchbooks for a group of schools are by far the largest invoice, but quantity times price fits and it is a real order."),
      trap(F_LU, None, at([r for r in lu if r.p in ("k4", "k5", "k8", "s4", "s5")]), "Canvases of different sizes and sketchbooks A4 and A5 have similar names but are different products."),
      trap(F_GK, SB, at(tag(gk, "credit")), "A proper credit note with a minus sign: the negative amount is right."),
      trap(F_WE, None, at(tag(web, "harmless")), "The remark says that the customer thought about cancelling but keeps the goods; the order counts."),
      trap(F_GK, AH, at(tag(gk, "ordered")), "Ordered in December but invoiced on 8 January; the invoice date decides."),
      trap(F_ER, "Januar", [4], "Calendar weeks 1 and 5 reach into December and February, but the header says that only the days from 2 to 31 January are included."),
      trap(F_OV, "2025", [r.at for r in year if r.unit == PU] + [ends[7]], "The pop-up store in Weimar closed at the end of December; no January file is missing here.")]

n_f = lambda m: {k: float(v) for k, v in m.items()}
gone = prev[BA] + prev[PU]
key = dict(month="2026-01", measure="revenue", currency="EUR", party_type="product", total=float(eur(good)), units=n_f({u: units[u] for u in (LU, ER, LZ, WE, MP, GK)}),
           parties=n_f({NAME[p]: parties[p] for p in CAT if p in parties}), aliases={k: v for k, v in aliases.items() if v},
           unit_aliases={LU: ["Lübeck", "Luebeck"], ER: ["Erfurt"], LZ: ["Luzern"], BA: ["Bamberg"], WE: ["webshop", "Webshop"], MP: ["Marketplace"], PU: ["Weimar"]},
           expected_units=[LU, ER, LZ, BA, WE, MP, GK], missing_units=[BA],
           previous=dict(month="2025-12", total=float(sum(prev.values())), units=n_f(prev), like_for_like_total=float(sum(prev.values()) - gone)),
           rates={"CHF": float(CHF)}, planted=PL, traps=[dict(id=f"t{i:02d}", **t) for i, t in enumerate(TR, 1)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("set-9 written:", len(PL), "problems,", len(TR), "traps, total", key["total"])
