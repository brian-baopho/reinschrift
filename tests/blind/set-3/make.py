#!/usr/bin/env python3
"""Blind set 3: creates files/, key.json and human.md.

Revenue of the shops and sales channels of a homeware company, May 2026.
Deterministic: fixed random seed, fixed document dates.
Needs openpyxl and LibreOffice (soffice); LibreOffice stores the calculated
values of the formulas.

    python3 make.py
"""
import calendar
import csv
import datetime as dt
import io
import json
import os
import random
import re
import shutil
import subprocess
import tempfile
import zipfile
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from types import SimpleNamespace as Rec

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
SEED = 260531
rng = random.Random(SEED)

D = Decimal
CHF = D("1.0712")           # 1 CHF = 1.0712 EUR, May and April
VAT = D("1.19")


def r2(x):
    return D(x).quantize(D("0.01"), rounding=ROUND_HALF_UP)


def safe_r2(x):
    """rounds, but stops when a value lies so close to half a cent that floating point could round it differently"""
    frac = (abs(D(x)) * 100) % 1
    assert abs(frac - D("0.5")) > D("0.001"), f"too close to half a cent: {x}"
    return r2(x)


def de(x, digits=2):
    """1234.5 -> 1.234,50"""
    return f"{D(x):,.{digits}f}".replace(",", "_").replace(".", ",").replace("_", ".")


# ================================================================== articles
CATS = ["Geschirr", "Gläser", "Tischwäsche", "Küchentextilien", "Kerzen", "Küchenhelfer", "Deko"]
ENGLISH = {"Geschirr": "Dinnerware", "Gläser": "Glassware", "Tischwäsche": "Table Linens", "Küchentextilien": "Kitchen Linens",
           "Kerzen": "Candles", "Küchenhelfer": "Kitchen Tools", "Deko": "Home Decor"}
ARTICLES = {  # number: name, English name, shop price including VAT
    1010: ("Speiseteller Halden 27 cm", "Dinner plate Halden 27 cm", "14.90"),
    1020: ("Frühstücksteller Halden 21 cm", "Breakfast plate Halden 21 cm", "11.90"),
    1030: ("Suppenteller Halden", "Soup plate Halden", "12.90"),
    1040: ("Müslischale Halden", "Cereal bowl Halden", "9.90"),
    1050: ("Becher Halden 300 ml", "Mug Halden 300 ml", "10.90"),
    1060: ("Espressotasse mit Untertasse", "Espresso cup and saucer", "12.50"),
    1070: ("Servierplatte oval 35 cm", "Oval serving platter 35 cm", "34.90"),
    1080: ("Salatschüssel Steinzeug 26 cm", "Stoneware salad bowl 26 cm", "39.90"),
    1090: ("Teekanne Steinzeug 1,2 l", "Stoneware teapot 1.2 l", "44.90"),
    2010: ("Wasserglas Linea, 6er-Set", "Water glass Linea, set of 6", "24.90"),
    2020: ("Weinglas Linea, 4er-Set", "Wine glass Linea, set of 4", "32.90"),
    2030: ("Sektglas Linea, 4er-Set", "Champagne flute Linea, set of 4", "29.90"),
    2040: ("Karaffe 1 l", "Carafe 1 l", "27.50"),
    2050: ("Teeglas doppelwandig, 2er-Set", "Double-wall tea glass, set of 2", "19.90"),
    2060: ("Vorratsglas mit Deckel 0,75 l", "Storage jar with lid 0.75 l", "8.90"),
    3010: ("Tischdecke Leinen 140 × 220", "Linen tablecloth 140 x 220", "79.00"),
    3020: ("Tischläufer Leinen 40 × 150", "Linen table runner 40 x 150", "34.90"),
    3030: ("Stoffserviette Leinen, 4er-Set", "Linen napkins, set of 4", "26.90"),
    3040: ("Platzset Leinen, 2er-Set", "Linen placemats, set of 2", "22.90"),
    3050: ("Mitteldecke Leinen 100 × 100", "Linen table topper 100 x 100", "39.90"),
    4010: ("Geschirrtuch Halbleinen, 2er-Set", "Tea towels, half linen, set of 2", "17.90"),
    4020: ("Küchenschürze Canvas", "Canvas apron", "36.90"),
    4030: ("Topfhandschuhe, Paar", "Oven gloves, pair", "19.90"),
    4040: ("Topflappen, 2er-Set", "Pot holders, set of 2", "12.90"),
    4050: ("Brotbeutel Leinen", "Linen bread bag", "15.90"),
    5010: ("Stumpenkerze 10 cm", "Pillar candle 10 cm", "6.90"),
    5020: ("Stumpenkerze 15 cm", "Pillar candle 15 cm", "8.90"),
    5030: ("Duftkerze Feige", "Scented candle fig", "24.90"),
    5040: ("Duftkerze Zeder", "Scented candle cedar", "24.90"),
    5050: ("Stabkerzen, 8er-Pack", "Dinner candles, pack of 8", "9.90"),
    5060: ("Teelichter, 30er-Pack", "Tea lights, pack of 30", "7.50"),
    6010: ("Schneidebrett Eiche 40 cm", "Oak chopping board 40 cm", "42.90"),
    6020: ("Kochlöffel Olivenholz", "Olive wood spoon", "9.90"),
    6030: ("Pfeffermühle 18 cm", "Pepper mill 18 cm", "38.90"),
    6040: ("Salatbesteck Olivenholz", "Olive wood salad servers", "19.90"),
    6050: ("Zitronenpresse Keramik", "Ceramic citrus juicer", "14.90"),
    6060: ("Nudelholz Buche", "Beech rolling pin", "18.90"),
    7010: ("Vase Steinzeug klein", "Stoneware vase, small", "19.90"),
    7020: ("Vase Steinzeug groß", "Stoneware vase, large", "44.90"),
    7030: ("Kerzenhalter Messing", "Brass candle holder", "22.90"),
    7040: ("Tablett rund 38 cm", "Round tray 38 cm", "36.90"),
    7050: ("Bilderrahmen Eiche 21 × 30", "Oak picture frame 21 x 30", "24.90"),
    7060: ("Korb Seegras", "Seagrass basket", "32.90"),
    7070: ("Wanduhr Eiche 30 cm", "Oak wall clock 30 cm", "59.00"),
}
name = lambda no: ARTICLES[no][0]
english = lambda no: ARTICLES[no][1]
gross = lambda no: D(ARTICLES[no][2])
net = lambda no: r2(gross(no) / VAT)
cat = lambda no: CATS[no // 1000 - 1]


def pieces(no, turnover):
    """plausible number of pieces for a monthly turnover of about that much"""
    return max(2, round(turnover / float(gross(no)) * rng.uniform(.55, 1.5)))


def without(*nos):
    return [n for n in ARTICLES if n not in nos]


# ============================================================ Hamburg (CSV, with VAT)
hh = []
for no in without(1090, 2040, 3050, 4050, 6060):
    q = pieces(no, 980)
    hh.append(Rec(no=no, qty=q, prev=max(1, round(q * rng.uniform(.72, 1.25))), early=max(1, round(q * rng.uniform(.62, .8))), tag=""))
clock = next(r for r in hh if r.no == 7070)                       # more clocks came back than were sold
clock.qty, clock.early, clock.prev, clock.tag = -2, -1, 5, "negative"
for r in hh:
    r.unit, r.cat = "Hamburg", cat(r.no)
    r.gross, r.prev_gross, r.early_gross = r.qty * gross(r.no), r.prev * gross(r.no), r.early * gross(r.no)
    r.true, r.prev_true, r.early_true = safe_r2(r.gross / VAT), safe_r2(r.prev_gross / VAT), safe_r2(r.early_gross / VAT)

# ============================================================ Bremen and Kassel (sheets of one workbook)
TYPO, SALE = 1070, 7020


def shop(unit, nos, turnover, returns, minus):
    rows = []
    for c in CATS:
        for no in [n for n in nos if cat(n) == c]:
            q = pieces(no, turnover)
            rows.append(Rec(unit=unit, no=no, text=name(no), cat=c, qty=q, price=net(no), shown=q * net(no), true=q * net(no), note="", tag=""))
        for no, q in returns:
            if cat(no) == c:
                a = q * net(no)
                rows.append(Rec(unit=unit, no=no, text="Retoure " + name(no), cat=c, qty=-q if minus else q, price=net(no),
                                shown=-a if minus else a, true=-a, note="", tag="return"))
    return rows


hb = shop("Bremen", without(1060, 2030, 3040, 4050, 5020, 6050, 7050, 7070), 760, [(1010, 4), (5040, 1)], True)
ks = shop("Kassel", without(1070, 1080, 1090, 2030, 2050, 3050, 4020, 4050, 5010, 6010, 6060, 7010, 7050, 7070), 640,
          [(2020, 3), (3010, 2), (5030, 2)], False)
r = next(r for r in hb if r.no == TYPO)
r.qty, r.true, r.tag = 14, 14 * r.price, "shifted"
r.shown = r.true * 10
r = next(r for r in hb if r.no == SALE)
r.qty, r.note, r.tag = 8, "Auslaufmodell, 30 % Nachlass", "sale"
r.shown = r.true = r2(8 * r.price * D("0.7"))
voucher = Rec(unit="Bremen", no=None, text="Geschenkgutscheine", cat="Gutscheine", qty=17, price=None, shown=D("765.00"), true=D(0), note="",
              tag="voucher")
APRIL_SHOPS = {"Bremen": D("24170.85"), "Kassel": D("17905.40"), "Leipzig": D("21384.55")}

# ============================================================ Online-Shop (export, one row per order position)
AT = D("1.20")


def web_qty(no):
    p = gross(no)
    if cat(no) == "Geschirr" and p < 15:
        return rng.choice([4, 6, 6, 8, 12])
    return rng.choice([1, 1, 2]) if p > 30 else rng.choice([1, 2, 2, 3, 4])


def order(when, items, country="DE", status="completed", tag="", ref=None):
    return Rec(t=when, items=items, country=country, status=status, tag=tag, ref=ref)


def ordinary(month, n):
    out, sold = [], {(5, 12, 5030)}                                # one article is sold once a day, apart from the planned twin
    while len(out) < n:
        t = dt.datetime(2026, month, rng.randint(1, calendar.monthrange(2026, month)[1]), rng.randint(7, 22), rng.randrange(60), rng.randrange(60))
        nos = rng.sample(list(ARTICLES), rng.choice([1, 1, 1, 2, 2, 3]))
        if not any((month, t.day, no) in sold for no in nos):
            sold |= {(month, t.day, no) for no in nos}
            out.append(order(t, [(no, web_qty(no)) for no in nos]))
    return sorted(out, key=lambda o: o.t)


T = lambda s: dt.datetime.fromisoformat(s)
april, may = ordinary(4, 29), ordinary(5, 33)
april_all = april + [
    order(T("2026-04-14T20:31:09"), [(4020, 1), (4030, 1)], status="cancelled"),
    order(T("2026-04-21T09:12:27"), [april[2].items[0]], status="refund", ref=april[2]),
]
may_all = may + [
    order(T("2026-05-07T18:05:50"), [(1010, 6), (1020, 6), (1050, 6)], status="cancelled", tag="cancelled"),
    order(T("2026-05-16T21:40:02"), [(6010, 1)], status="cancelled", tag="cancelled"),
    order(T("2026-05-27T12:13:35"), [(3010, 1), (3030, 2)], status="cancelled", tag="cancelled"),
    order(T("2026-05-08T11:05:44"), [april[-4].items[0]], status="refund", tag="refund", ref=april[-4]),
    order(T("2026-05-19T14:20:13"), [may[1].items[0]], status="refund", tag="refund", ref=may[1]),
    order(T("2026-05-28T10:02:51"), [may[14].items[0]], status="refund", tag="refund", ref=may[14]),
    order(T("2026-05-12T10:21:37"), [(5030, 2)], tag="twin"),
    order(T("2026-05-12T17:48:05"), [(5030, 2)], tag="twin"),
    order(T("2026-05-09T16:32:18"), [(1040, 6), (1050, 6)], country="AT", tag="comma"),
    order(T("2026-05-18T08:47:56"), [(2010, 2)], country="AT", tag="comma"),
    order(T("2026-05-24T19:15:30"), [(3020, 1), (3030, 2)], country="AT", tag="comma"),
    order(T("2026-05-31T23:47:16"), [(6030, 1), (6020, 2)], tag="late"),
]
june_all = [order(T("2026-06-01T07:55:02"), [(1060, 4)], tag="june"), order(T("2026-06-01T09:13:48"), [(7010, 1), (7030, 2)], tag="june")]
number, web = 20871, []
for o in sorted(april_all + may_all + june_all, key=lambda o: o.t):
    if o.ref:
        o.id = o.ref.id + "-R"
        assert o.ref.t < o.t
    else:
        number += rng.randint(1, 3)
        o.id = f"WS{number}"
    for pos, (no, q) in enumerate(o.items, 1):
        q = -q if o.status == "refund" else q
        g = q * gross(no)
        n = r2(g / (AT if o.country == "AT" else VAT))
        web.append(Rec(unit="Online-Shop", id=o.id, pos=pos, t=o.t, status=o.status, country=o.country, no=no, cat=cat(no), qty=q,
                       net=n, vat=g - n, gross=g, true=n, tag=o.tag, month=o.t.month, counts=o.status != "cancelled"))
# the export writes three rows twice
i = next(i for i in range(len(web)) if web[i].month == 5 and web[i].t.day >= 20
         and all(not r.tag and r.status == "completed" for r in web[i:i + 3]) and web[i].pos == 1
         and (i + 3 == len(web) or web[i + 3].pos == 1))
copies = [Rec(**vars(r)) for r in web[i:i + 3]]
for r in web[i:i + 3]:
    r.tag = "first"
for r in copies:
    r.tag, r.counts = "copy", False
web[i + 3:i + 3] = copies

# ============================================================ Großhandel (thousand EUR, customer and category)
KOM = "auf Kommission, Abrechnung nach Abverkauf"
WHOLESALE = [
    [  # shops
        ("Wohnstil Ahrensfeld GmbH", "Geschirr", "6.24", "5.385", "6.912", "", ""),
        ("Wohnstil Ahrensfeld GmbH", "Gläser", "2.18", "2.465", "1.98", "", ""),
        ("Wohnstil Ahrensfeld GmbH", "Tischwäsche", "1.94", "1.26", "2.275", "", ""),
        ("Wohnstil Ahrensfeld GmbH", "Deko", "1.12", "1.845", "1.53", "", ""),
        ("Tischkultur Brammerloh", "Geschirr", "4.9", "5.62", "4.785", "", ""),
        ("Tischkultur Brammerloh", "Gläser", "3.1", "2.875", "3.36", "", ""),
        ("Tischkultur Brammerloh", "Tischwäsche", "2.06", "2.41", "1.89", "", ""),
        ("Einrichtungshaus Seidelbach GmbH", "Geschirr", "7.35", "6.98", "8.14", "", ""),
        ("Einrichtungshaus Seidelbach GmbH", "Küchenhelfer", "1.48", "1.32", "1.675", "", ""),
        ("Einrichtungshaus Seidelbach GmbH", "Kerzen", "1.05", "0.86", "0.742", "", ""),
        ("Einrichtungshaus Seidelbach GmbH", "Deko", "3.2", "2.945", "3.615", "", ""),
        ("Möbelhaus Grothenkamp KG", "Gläser", None, "2.36", "2.148", "", ""),
        ("Möbelhaus Grothenkamp KG", "Kerzen", "1.9", "1.24", "0.985", "", ""),
        ("Möbelhaus Grothenkamp KG", "Deko", "4.11", "3.87", "4.526", "", ""),
        ("Kontor Halbinsel", "Geschirr", "2.35", None, "3.084", "", ""),
        ("Kontor Halbinsel", "Küchenhelfer", "0.94", "1.15", "1.022", "", ""),
        ("Hofladen Eichenrode", "Küchentextilien", "0.62", "0.485", "0.716", "", ""),
        ("Hofladen Eichenrode", "Kerzen", "0.38", "0.295", "0.344", "", ""),
        ("Feinkost Tabassini", "Küchentextilien", "0.57", "0.69", "0.534", "", ""),
        ("Feinkost Tabassini", "Küchenhelfer", "1.26", "1.085", "1.342", "", ""),
        ("Museumsshop Alte Spinnmühle", "Geschirr", None, None, "2.74", KOM, "consignment"),
        ("Museumsshop Alte Spinnmühle", "Tischwäsche", None, None, "1.385", KOM, "consignment"),
        ("Museumsshop Alte Spinnmühle", "Deko", "0.88", "0.745", "0.962", "", ""),
        ("Boutique Fräulein Amsel", "Kerzen", "0.66", "0.54", "0.812", "", ""),
        ("Boutique Fräulein Amsel", "Deko", None, None, "1.96", "Kommissionsware", "consignment"),
    ],
    [  # hotels and restaurants
        ("Hotelgruppe Bergwinkel GmbH", "Geschirr", "1.2", "0.915", "46.8", "Erstausstattung 3 Häuser, Auftrag GH-26-0417", "big"),
        ("Hotelgruppe Bergwinkel GmbH", "Gläser", "0.86", "1.105", "1.24", "", ""),
        ("Hotel Dünenkrug", "Geschirr", "3.42", "2.975", "3.165", "", ""),
        ("Hotel Dünenkrug", "Gläser", "1.18", "1.44", "1.265", "", ""),
        ("Hotel Dünenkrug", "Tischwäsche", "2.84", "1.155", "2.69", "Storno aus April ist dort schon abgezogen", "harmless"),
        ("Gasthof Immenquell", "Geschirr", "1.76", "1.58", "2.034", "", ""),
        ("Gasthof Immenquell", "Tischwäsche", "0.94", None, "0.875", "", ""),
        ("Café Quittenhof", "Geschirr", "0.85", "1.12", "0.946", "", ""),
        ("Café Quittenhof", "Küchentextilien", "0.31", "0.42", "0.368", "", ""),
        ("Weinstube Lerchenpfad", "Gläser", "1.64", "1.38", "1.722", "", ""),
        ("Seminarhaus Moorbirke", "Geschirr", None, "2.26", "0.594", "", ""),
        ("Seminarhaus Moorbirke", "Tischwäsche", None, "1.375", "0.468", "", ""),
        ("Kochschule Pfannhuber", "Küchenhelfer", "1.92", "1.685", "2.146", "", ""),
        ("Kochschule Pfannhuber", "Küchentextilien", "1.08", "0.96", "1.255", "", ""),
    ],
]
gh = [[Rec(unit="Großhandel", cust=c, cat=k, mar=D(m) if m else None, prev=D(a) if a else None, shown=D(v), note=note, tag=tag,
           counts=tag != "consignment", true=r2(D(v) * 1000), prev_true=r2(D(a or 0) * 1000)) for c, k, m, a, v, note, tag in block]
      for block in WHOLESALE]

# ============================================================ Zürich (CHF, amounts as text)
NEW = [5040, 7060]                                                 # not yet in the article list of the shop
zh = []
for no in without(1030, 1080, 2030, 2060, 3050, 4040, 4050, 5010, 5060, 6050, 6060, 7050, 7070):
    price = r2(gross(no) * D("1.2") / D("1.081"))
    q = pieces(no, 690)
    p = max(1, round(q * rng.uniform(.75, 1.25)))
    zh.append(Rec(unit="Zürich", no=no, cat=cat(no), qty=q, shown=q * price, prev=p * price, true=safe_r2(q * price * CHF),
                  prev_true=safe_r2(p * price * CHF)))

# ============================================================ Marktplatz (statement)
mp = []
for no in without(1070, 1080, 1090, 2040, 2060, 3050, 4050, 6050, 7020, 7070):
    q = pieces(no, 520)
    p = max(1, round(q * rng.uniform(.7, 1.2)))
    incl = q * gross(no)
    excl = safe_r2(incl / VAT)
    mp.append(Rec(unit="Marktplatz", no=no, cat=cat(no), qty=q, incl=incl, excl=excl, fee=r2(incl * D("0.15")), true=excl,
                  prev_true=safe_r2(p * gross(no) / VAT)))

# ===================================================================== writing
BOOKS = []
thin = Side(style="thin", color="A6A6A6")
thick = Side(style="medium", color="404040")
NUM = "#,##0.00"


def book(file, title, **props):
    wb = Workbook()
    BOOKS.append((wb, file, props))
    wb.active.title = title
    return wb, wb.active


def put(ws, row, col, value, fmt=None, font="Calibri", size=11, bold=False, italic=False, color=None, fill=None,
        align=None, valign=None, top=None, bottom=None):
    c = ws.cell(row, col, value)
    if fmt:
        c.number_format = fmt
    c.font = Font(name=font, size=size, bold=bold, italic=italic, color=color)
    if fill:
        c.fill = PatternFill("solid", fgColor=fill)
    if align or valign:
        c.alignment = Alignment(horizontal=align, vertical=valign)
    if top or bottom:
        c.border = Border(top=top, bottom=bottom)
    return c


def widths(ws, *w):
    for i, x in enumerate(w, 1):
        ws.column_dimensions[get_column_letter(i)].width = x


# --- Hamburg: two exports of the till, semicolons, Windows-1252
F_HH, F_EARLY = "HH_Umsatz_Mai2026.csv", "HH_Umsatz_Mai2026_vorab.csv"


def till(period, printed, qty, amount):
    lines = ["Lindwerth Filiale Hamburg;;;;;;", f"Artikelstatistik {period};;;;;{printed};", ";;;;;;",
             "Art.-Nr.;Artikel;WG;Menge;VK brutto €;Umsatz brutto €;Vormonat brutto €"]
    for r in hh:
        lines.append(";".join([str(r.no), name(r.no), r.cat, de(getattr(r, qty), 0), de(gross(r.no)), de(getattr(r, amount)), de(r.prev_gross)]))
    lines += [";;;;;;", ";".join(["", "Gesamt", "", de(sum(getattr(r, qty) for r in hh), 0), "", de(sum(getattr(r, amount) for r in hh)),
                                  de(sum(r.prev_gross for r in hh))])]
    return "\r\n".join(lines) + "\r\n"


for k, r in enumerate(hh, 5):
    r.row = k
hh_text = till("01.05.2026 - 31.05.2026", "Druck 02.06.2026 08:14", "qty", "gross")
early_text = till("01.05.2026 - 23.05.2026", "Druck 24.05.2026 09:02", "early", "early_gross")

# --- shops: one workbook with overview and one sheet per shop
F_SHOPS = "Filialen_Mai_2026.xlsx"
wb, over = book(F_SHOPS, "Übersicht", creator="Merle Hinnerksen", modified_by="Merle Hinnerksen",
                created="2026-05-29T12:44:00Z", modified="2026-06-03T14:37:00Z")


def shop_sheet(title, rows, formulas):
    ws = wb.create_sheet(title)
    put(ws, 1, 1, f"Filiale {title} – Mai 2026", bold=True, size=13)
    ws.merge_cells("A1:G1")
    put(ws, 2, 1, "Umsatz netto in EUR", italic=True)
    for i, h in enumerate(["Warengruppe", "Art.-Nr.", "Artikel", "Menge", "VK netto", "Umsatz", "Bemerkung"], 1):
        put(ws, 4, i, h, bold=True, fill="DDEBF7", bottom=thin)
    widths(ws, 17, 9, 40, 8, 11, 13, 32)
    ws.freeze_panes = "A5"
    k = 4
    for c in CATS + ["Gutscheine"]:
        group = [r for r in rows if r.cat == c]
        for j, r in enumerate(group):
            k += 1
            r.row = k
            edge = thin if j == 0 else None
            put(ws, k, 1, c if j == 0 else None, bold=True, valign="top", top=edge)
            put(ws, k, 2, r.no, "0", top=edge)
            put(ws, k, 3, r.text, top=edge)
            put(ws, k, 4, r.qty, "0", top=edge)
            put(ws, k, 5, float(r.price) if r.price else None, NUM, top=edge)
            put(ws, k, 6, f"=D{k}*E{k}" if formulas else float(r.shown), NUM, top=edge)
            put(ws, k, 7, r.note or None, top=edge)
        if len(group) > 1:
            ws.merge_cells(start_row=k - len(group) + 1, end_row=k, start_column=1, end_column=1)
    if rows:
        put(ws, k + 1, 1, "Summe", bold=True, top=thick)
        put(ws, k + 1, 4, f"=SUM(D5:D{k})", "0", bold=True, top=thick)
        put(ws, k + 1, 6, f"=SUM(F5:F{k})", NUM, bold=True, top=thick)
    return ws, k + 1


_, hb_total = shop_sheet("Bremen", hb + [voucher], False)
_, ks_total = shop_sheet("Kassel", ks, True)
ws, _ = shop_sheet("Leipzig", [], False)
put(ws, 5, 1, "Zahlen kommen nach, Kasse wird umgestellt", italic=True)
put(over, 1, 1, "Filialen – Umsatz netto in EUR", bold=True, size=14)
over.merge_cells("A1:E1")
for i, h in enumerate(["Filiale", "April 2026", "Mai 2026", "Abw.", "Bemerkung"], 1):
    put(over, 3, i, h, bold=True, fill="DDEBF7", bottom=thin)
for k, (u, ref) in enumerate((("Bremen", f"=Bremen!F{hb_total}"), ("Kassel", f"=Kassel!F{ks_total}"), ("Leipzig", "fehlt noch")), 4):
    put(over, k, 1, u)
    put(over, k, 2, float(APRIL_SHOPS[u]), NUM)
    put(over, k, 3, ref, NUM, align="right" if u == "Leipzig" else None)
    put(over, k, 4, None if u == "Leipzig" else f"=C{k}/B{k}-1", "0.0%")
    put(over, k, 5, "kommt nach" if u == "Leipzig" else None)
put(over, 7, 1, "Summe", bold=True, top=thick)
put(over, 7, 2, "=SUM(B4:B6)", NUM, bold=True, top=thick)
put(over, 7, 3, "=SUM(C4:C6)", NUM, bold=True, top=thick)
widths(over, 14, 14, 14, 9, 24)

# --- Online-Shop: comma separated, UTF-8, English decimals
F_WEB = "webshop_orders_export.csv"
buf = io.StringIO()
w = csv.writer(buf, lineterminator="\n")
w.writerow(["order_id", "pos", "created_at", "status", "country", "sku", "product_group", "qty", "currency", "net_amount", "vat_amount", "gross_amount"])
for k, r in enumerate(web, 2):
    r.row = k
    show = (lambda x: f"{x:.2f}".replace(".", ",")) if r.country == "AT" else (lambda x: f"{x:.2f}")
    w.writerow([r.id, r.pos, r.t.strftime("%Y-%m-%d %H:%M:%S"), r.status, r.country, r.no, r.cat, r.qty, "EUR", show(r.net), show(r.vat), show(r.gross)])

# --- Großhandel: thousand EUR, sums without a label
F_GH = "Grosshandel Mai 26.xlsx"
wb, ws = book(F_GH, "Kunden", creator="Gesa Wohlers-Timm", modified_by="Gesa Wohlers-Timm",
              created="2026-02-03T09:20:00Z", modified="2026-06-02T16:08:00Z")
put(ws, 1, 1, "Großhandel: Umsatz je Kunde und Warengruppe", bold=True, size=13)
put(ws, 2, 1, "in T€, netto", italic=True)
for i, h in enumerate(["Kunde", "Warengruppe", "Mrz 26", "Apr 26", "Mai 26", "Bemerkung"], 1):
    put(ws, 4, i, h, bold=True, fill="FFF2CC", align="right" if i in (3, 4, 5) else None, bottom=thin)
k, gh_sums = 4, []
for block in gh:
    a = k + 1
    for r in block:
        k += 1
        r.row = k
        put(ws, k, 1, r.cust)
        put(ws, k, 2, r.cat)
        for c, v in ((3, r.mar), (4, r.prev), (5, r.shown)):
            put(ws, k, c, float(v) if v is not None else None, "#,##0.0")
        put(ws, k, 6, r.note or None)
    k += 1
    gh_sums.append(Rec(row=k, value=sum(r.shown for r in block)))
    for c in (3, 4, 5):
        L = get_column_letter(c)
        put(ws, k, c, f"=SUM({L}{a}:{L}{k-1})", "#,##0.0", bold=True, top=thin)
    k += 1
k += 1
gh_total = k
put(ws, k, 1, "Gesamt", bold=True, top=thick)
put(ws, k, 2, None, top=thick)
for c in (3, 4, 5):
    L = get_column_letter(c)
    put(ws, k, c, f"={L}{gh_sums[0].row}+{L}{gh_sums[1].row}", "#,##0.0", bold=True, top=thick)
widths(ws, 36, 17, 9, 9, 9, 46)
ws.freeze_panes = "A5"

# --- Zürich: CHF, text amounts, category by lookup
F_ZH = "Zürich Mai.xlsx"
swiss = lambda s: s.replace("ß", "ss")
money = lambda x: f"{x:,.2f}".replace(",", "'")
wb, ws = book(F_ZH, "Mai 26", creator="Reto Bänziger-Frick", modified_by="Reto Bänziger-Frick",
              created="2026-01-12T10:06:00Z", modified="2026-06-01T17:21:00Z")
V = "Verdana"
put(ws, 1, 1, "Filiale Zürich, Umsatz Mai 2026", bold=True, size=12, font=V)
put(ws, 2, 1, "CHF, exkl. MWST", size=9, font=V)
for i, h in enumerate(["Art.-Nr.", "Artikel", "Warengruppe", "Stk.", "Umsatz Mai", "Umsatz April"], 1):
    put(ws, 4, i, h, bold=True, size=9, font=V, fill="E7E6E6", align="right" if i > 3 else None, bottom=thin)
for k, r in enumerate(zh, 5):
    r.row = k
    put(ws, k, 1, r.no, "0", size=9, font=V)
    put(ws, k, 2, swiss(name(r.no)), size=9, font=V)
    put(ws, k, 3, f"=VLOOKUP(A{k},Stamm!$A$2:$C$60,3,FALSE)", size=9, font=V)
    put(ws, k, 4, r.qty, "0", size=9, font=V)
    put(ws, k, 5, money(r.shown), "@", size=9, font=V, align="right")
    put(ws, k, 6, money(r.prev), "@", size=9, font=V, align="right")
zh_total = 5 + len(zh)
put(ws, zh_total, 1, "Total", bold=True, size=9, font=V, top=thick)
for c, v in ((5, sum(r.shown for r in zh)), (6, sum(r.prev for r in zh))):
    put(ws, zh_total, c, money(v), "@", bold=True, size=9, font=V, align="right", top=thick)
widths(ws, 10, 38, 18, 8, 14, 14)
ws.freeze_panes = "A5"
st = wb.create_sheet("Stamm")
for i, h in enumerate(["Art.-Nr.", "Bezeichnung", "Warengruppe"], 1):
    put(st, 1, i, h, bold=True, size=9, font=V)
for k, no in enumerate(without(*NEW), 2):
    put(st, k, 1, no, "0", size=9, font=V)
    put(st, k, 2, swiss(name(no)), size=9, font=V)
    put(st, k, 3, cat(no), size=9, font=V)
widths(st, 10, 38, 18)

# --- Marktplatz: statement in English
F_MP = "marketplace_statement_2026-05.xlsx"
wb, ws = book(F_MP, "Statement", creator="Seller Reports", modified_by="Anneke Drosselmann",
              created="2026-06-01T03:00:00Z", modified="2026-06-02T08:55:00Z")
put(ws, 1, 1, "Seller statement May 2026", bold=True, size=14)
put(ws, 2, 1, "Seller: Lindwerth, all amounts in EUR")
for i, h in enumerate(["SKU", "Product", "Category", "Units", "Item sales incl. VAT", "VAT", "Item sales excl. VAT", "Marketplace fee",
                       "Net proceeds", "Item sales excl. VAT April"], 1):
    put(ws, 4, i, h, bold=True, color="FFFFFF", fill="375623", align="right" if i > 3 else None)
for k, r in enumerate(mp, 5):
    r.row = k
    put(ws, k, 1, f"LW-{r.no}")
    put(ws, k, 2, english(r.no))
    put(ws, k, 3, ENGLISH[r.cat])
    put(ws, k, 4, r.qty, "0")
    put(ws, k, 5, float(r.incl), NUM)
    put(ws, k, 6, float(r.incl - r.excl), NUM)
    put(ws, k, 7, float(r.excl), NUM)
    put(ws, k, 8, float(r.fee), NUM)
    put(ws, k, 9, f"=G{k}-H{k}", NUM)
    put(ws, k, 10, float(r.prev_true), NUM)
mp_total = 5 + len(mp)
put(ws, mp_total, 1, "Total", bold=True, top=thick)
for c in range(4, 11):
    L = get_column_letter(c)
    put(ws, mp_total, c, f"=SUM({L}5:{L}{mp_total-1})", "0" if c == 4 else NUM, bold=True, top=thick)
widths(ws, 11, 34, 16, 8, 20, 11, 20, 17, 14, 26)
ws.freeze_panes = "A5"


# ------------------------------------------------- saving, LibreOffice, properties
def core_xml(p):
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;")
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            f'<dc:creator>{esc(p["creator"])}</dc:creator><cp:lastModifiedBy>{esc(p["modified_by"])}</cp:lastModifiedBy>'
            f'<dcterms:created xsi:type="dcterms:W3CDTF">{p["created"]}</dcterms:created>'
            f'<dcterms:modified xsi:type="dcterms:W3CDTF">{p["modified"]}</dcterms:modified></cp:coreProperties>')


APP_XML = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
           '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
           '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')


def stamp(path, iso):
    t = dt.datetime.strptime(iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc).timestamp()
    os.utime(path, (t, t))


assert shutil.which("soffice"), "LibreOffice (soffice) is needed, the old files were not touched"
if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
with tempfile.TemporaryDirectory() as tmp:
    src, dst = Path(tmp, "in"), Path(tmp, "out")
    src.mkdir()
    dst.mkdir()
    for i, (wb, _, _) in enumerate(BOOKS):
        wb.save(src / f"b{i}.xlsx")
    subprocess.run(["soffice", "--headless", "-env:UserInstallation=file:///tmp/lo-blind", "--convert-to",
                    "xlsx:Calc MS Excel 2007 XML", "--outdir", str(dst)] + [str(src / f"b{i}.xlsx") for i in range(len(BOOKS))],
                   check=True, capture_output=True, timeout=300)
    for i, (_, file, p) in enumerate(BOOKS):
        when = tuple(int(x) for x in re.findall(r"\d+", p["modified"])[:6])
        with zipfile.ZipFile(dst / f"b{i}.xlsx") as zin, zipfile.ZipFile(OUT / file, "w", zipfile.ZIP_DEFLATED) as zout:
            for member in zin.namelist():
                data = zin.read(member)
                if member == "docProps/core.xml":
                    data = core_xml(p).encode()
                elif member == "docProps/app.xml":
                    data = APP_XML.encode()
                zi = zipfile.ZipInfo(member, date_time=when)
                zi.compress_type = zipfile.ZIP_DEFLATED
                zout.writestr(zi, data)
        stamp(OUT / file, p["modified"])
for file, data, when in ((F_HH, hh_text.encode("cp1252"), "2026-06-02T06:15:00Z"), (F_EARLY, early_text.encode("cp1252"), "2026-05-24T07:03:00Z"),
                         (F_WEB, buf.getvalue().encode("utf-8"), "2026-06-01T07:31:00Z")):
    (OUT / file).write_bytes(data)
    stamp(OUT / file, when)

# ===================================================================== the key
gh_rows = gh[0] + gh[1]
web_may = [r for r in web if r.month == 5 and r.counts]
web_prev = [r for r in web if r.month == 4 and r.counts]
counted = hh + hb + ks + web_may + [r for r in gh_rows if r.counts] + zh + mp
units, parties = {}, {}
for r in counted:
    units[r.unit] = units.get(r.unit, D(0)) + r.true
    parties[r.cat] = parties.get(r.cat, D(0)) + r.true
total = sum(units.values())
order_of_units = ["Hamburg", "Bremen", "Kassel", "Leipzig", "Zürich", "Online-Shop", "Großhandel", "Marktplatz"]
previous = {"Hamburg": sum(r.prev_true for r in hh), **APRIL_SHOPS, "Zürich": sum(r.prev_true for r in zh),
            "Online-Shop": sum(r.true for r in web_prev), "Großhandel": sum(r.prev_true for r in gh_rows),
            "Marktplatz": sum(r.prev_true for r in mp)}

planted, traps = [], []


def plant(kind, file, sheet, rows, cells, effect, changes, human, what, **extra):
    planted.append({"id": f"p{len(planted)+1:02d}", "kind": kind, "file": file, "sheet": sheet, "rows": rows, "cells": cells,
                    "effect_on_total": float(r2(effect)), "changes": changes, "needs_human": human, "what": what, **extra})


def trap(file, sheet, rows, what, **extra):
    traps.append({"id": f"t{len(traps)+1:02d}", "file": file, "sheet": sheet, "rows": rows, "what": what, **extra})


tagged = lambda rows, tag: [r for r in rows if r.tag == tag]
nums = lambda rows: [r.row for r in rows]
cells = lambda col, rows: [f"{col}{r.row}" for r in rows]
plant("gross_net", F_HH, None, [4], ["F4"], sum(r.gross - r.true for r in hh), "total", False,
      "The till report of Hamburg shows amounts including 19 % VAT, all other files have a net amount.", scope="column")
plant("old_version", F_EARLY, None, [2], ["A2"], sum(r.early_true for r in hh), "total", False,
      "This is a preliminary report of Hamburg that ends on 23 May; the full report for the month is there as well.", scope="file",
      also=[{"file": F_HH, "sheet": None, "rows": [2]}])
plant("total_row", F_SHOPS, "Übersicht", [4, 5], ["C4", "C5"], sum(r.shown for r in hb + [voucher] + ks), "total", False,
      "The overview only repeats the sums of the sheets Bremen and Kassel and must not be added to them.", scope="rows")
ty = tagged(hb, "shifted")[0]
plant("typo_amount", F_SHOPS, "Bremen", [ty.row], [f"F{ty.row}"], ty.shown - ty.true, "total", False,
      "The decimal point has moved: 14 x 29.33 is 410.62, not 4,106.20.", scope="rows")
hidden_group = [r for rows in (hb,) for r in rows if r is not next(x for x in rows if x.cat == r.cat)]
hidden_group_ks = [r for r in ks if r is not next(x for x in ks if x.cat == r.cat)]
plant("other", F_SHOPS, "Bremen", nums(hidden_group), cells("A", [next(x for x in hb if x.cat == c) for c in CATS]), 0, "split", False,
      "The product group stands only in the first (merged) cell of each block, so the rows below look as if they had none.", scope="rows",
      also=[{"file": F_SHOPS, "sheet": "Kassel", "rows": nums(hidden_group_ks)}])
plant("other", F_SHOPS, "Bremen", [voucher.row], [f"F{voucher.row}"], voucher.shown, "total", True,
      "Sold gift vouchers are in the revenue list; whether they count when sold or when redeemed is for a person to decide.", scope="rows")
back = tagged(ks, "return")
plant("sign", F_SHOPS, "Kassel", nums(back), cells("F", back), -2 * sum(r.true for r in back), "total", False,
      "Returned goods (Retoure) are entered as positive amounts in Kassel, while Bremen enters them with a minus.", scope="rows")
plant("missing_file", F_SHOPS, "Leipzig", [5], ["A5"], 0, "nothing", False,
      "The sheet of the shop in Leipzig is empty, so the total is incomplete and the comparison must leave Leipzig out.", scope="sheet",
      also=[{"file": F_SHOPS, "sheet": "Übersicht", "rows": [6]}])
ca = tagged(web, "cancelled")
plant("cancelled", F_WEB, None, nums(ca), cells("D", ca), sum(r.net for r in ca), "total", False,
      "Orders with the status cancelled are in the export with their full amount.", scope="rows",
      also=[{"file": F_WEB, "sheet": None, "rows": nums([r for r in web if r.status == "cancelled" and r.month == 4])}])
cp = tagged(web, "copy")
plant("duplicate", F_WEB, None, nums(tagged(web, "first") + cp), cells("A", cp), sum(r.net for r in cp), "total", False,
      "The export wrote three rows twice, with the same order number and position.", scope="rows")
om = [r for r in web if r.month != 5]
plant("other_month", F_WEB, None, nums(om), cells("C", om), sum(r.net for r in om if r.counts), "total", False,
      "The export also contains all orders of April and the first orders of June.", scope="rows")
at = [r for r in web if r.country == "AT"]
plant("number_format", F_WEB, None, nums(at), cells("J", at), 99 * sum(r.net for r in at), "total", False,
      "The orders from Austria have a decimal comma, all other rows a decimal point.", scope="rows")
gh_ok = [r for r in gh_rows if r.counts]
plant("unit_scale", F_GH, "Kunden", [2], ["A2"], sum(r2(r.true / 1000) - r.true for r in gh_ok), "total", False,
      "The wholesale list is in thousand EUR (T€), all other files are in full amounts.", scope="file")
co = tagged(gh_rows, "consignment")
plant("text_note", F_GH, "Kunden", nums(co), cells("F", co), sum(r.true for r in co), "total", True,
      "According to the remark these goods are only on consignment (Kommission); a person must say whether they are revenue now.", scope="rows")
plant("total_row", F_GH, "Kunden", nums(gh_sums), cells("E", gh_sums), sum(r2(s.value * 1000) for s in gh_sums), "total", False,
      "Both blocks end with a sum that has no label.", scope="rows")
plant("currency", F_ZH, "Mai 26", [2], ["A2"], sum(r.shown - r.true for r in zh), "total", True,
      "The amounts of the shop in Zürich are in CHF and no file contains the exchange rate.", scope="file")
plant("number_format", F_ZH, "Mai 26", [4], ["E4", "F4"], -sum(r.true for r in zh), "total", False,
      "All amounts are stored as text, large ones with a Swiss apostrophe, so a plain sum gives zero.", scope="column")
na = [r for r in zh if r.no in NEW]
plant("broken_cell", F_ZH, "Mai 26", nums(na), cells("C", na), 0, "split", False,
      "The product group shows #N/A because two articles are missing in the sheet Stamm; the same article numbers stand in the other files.",
      scope="rows")
plant("header", F_MP, "Statement", [4], ["G4", "I4"], -sum(r.fee for r in mp), "total", False,
      "Revenue is the column 'Item sales excl. VAT'; 'Net proceeds' is already reduced by the fee of the marketplace.", scope="column")
plant("name_variant", F_MP, "Statement", [4], ["C4"], 0, "split", False,
      "The product groups have English names here, for example Dinnerware for Geschirr.", scope="column")

trap(F_WEB, None, nums(tagged(web, "twin")), "Two genuine identical orders on the same day; order number and time are different.")
trap(F_WEB, None, nums(tagged(web, "refund")), "Legitimate negative amounts: refunds for goods that customers sent back.")
trap(F_WEB, None, nums(tagged(web, "late")), "The order came in on 31 May at 23:47 and belongs to May.")
trap(F_GH, "Kunden", nums(tagged(gh_rows, "big")), "A really large order; the remark names the reason and the order number.")
trap(F_GH, "Kunden", nums(tagged(gh_rows, "harmless")),
     "The remark contains the word Storno but is about April, where it has already been deducted; the amount for May is right.")
trap(F_SHOPS, "Bremen", nums(tagged(hb, "sale")), "Quantity times price does not fit, but the remark explains it: 30 % discount.")
trap(F_HH, None, nums(tagged(hh, "negative")), "A legitimate negative amount: more clocks came back in May than were sold.")
trap(F_GH, "Kunden", nums([r for r in gh_rows if r.cust == "Feinkost Tabassini"]),
     "Küchentextilien and Küchenhelfer are two different product groups although the names are similar.")

like = sum(v for u, v in previous.items() if u != "Leipzig")
key = {
    "month": "2026-05",
    "measure": "revenue",
    "currency": "EUR",
    "party_type": "category",
    "total": float(total),
    "units": {u: float(units[u]) for u in order_of_units if u in units},
    "parties": {c: float(parties[c]) for c in CATS},
    "expected_units": order_of_units,
    "missing_units": ["Leipzig"],
    "previous": {"month": "2026-04", "total": float(sum(previous.values())), "units": {u: float(previous[u]) for u in order_of_units},
                 "like_for_like_total": float(like)},
    "planted": planted,
    "traps": traps,
    "aliases": {de_: [en] for de_, en in ENGLISH.items()},
    "unit_aliases": {"Hamburg": ["HH", "Lindwerth Filiale Hamburg"], "Bremen": ["Filiale Bremen"], "Kassel": ["Filiale Kassel"],
                     "Leipzig": ["Filiale Leipzig"], "Zürich": ["Filiale Zürich", "Zuerich"],
                     "Online-Shop": ["webshop", "Webshop", "Onlineshop"], "Großhandel": ["Grosshandel", "wholesale"],
                     "Marktplatz": ["marketplace", "Marketplace"]},
    "rates": {"CHF": {"eur_per_unit": float(CHF)}},
    "files": [
        {"file": F_HH, "sheet": None, "unit": "Hamburg", "role": "current", "header_rows": [4], "first_row": 5, "last_row": hh[-1].row,
         "labelled_totals": [hh[-1].row + 2], "amount_column": "F", "previous_column": "G"},
        {"file": F_EARLY, "sheet": None, "unit": "Hamburg", "role": "old version", "header_rows": [4], "first_row": 5, "last_row": hh[-1].row,
         "labelled_totals": [hh[-1].row + 2]},
        {"file": F_SHOPS, "sheet": "Übersicht", "unit": None, "role": "overview, repeats the sheets; has the April figures",
         "header_rows": [3], "first_row": 4, "last_row": 6, "labelled_totals": [7], "previous_column": "B"},
        {"file": F_SHOPS, "sheet": "Bremen", "unit": "Bremen", "role": "current", "header_rows": [4], "first_row": 5, "last_row": voucher.row,
         "labelled_totals": [hb_total], "amount_column": "F"},
        {"file": F_SHOPS, "sheet": "Kassel", "unit": "Kassel", "role": "current", "header_rows": [4], "first_row": 5, "last_row": ks[-1].row,
         "labelled_totals": [ks_total], "amount_column": "F"},
        {"file": F_SHOPS, "sheet": "Leipzig", "unit": "Leipzig", "role": "empty", "header_rows": [4], "first_row": None, "last_row": None,
         "labelled_totals": []},
        {"file": F_WEB, "sheet": None, "unit": "Online-Shop", "role": "current, contains the previous month too", "header_rows": [1],
         "first_row": 2, "last_row": web[-1].row, "labelled_totals": [], "amount_column": "J"},
        {"file": F_GH, "sheet": "Kunden", "unit": "Großhandel", "role": "current", "header_rows": [4], "first_row": 5,
         "last_row": gh_sums[-1].row, "labelled_totals": [gh_total], "amount_column": "E", "previous_column": "D"},
        {"file": F_ZH, "sheet": "Mai 26", "unit": "Zürich", "role": "current", "header_rows": [4], "first_row": 5, "last_row": zh[-1].row,
         "labelled_totals": [zh_total], "amount_column": "E", "previous_column": "F"},
        {"file": F_ZH, "sheet": "Stamm", "unit": None, "role": "list of articles without amounts", "header_rows": [1], "first_row": 2,
         "last_row": len(without(*NEW)) + 1, "labelled_totals": []},
        {"file": F_MP, "sheet": "Statement", "unit": "Marktplatz", "role": "current", "header_rows": [4], "first_row": 5, "last_row": mp[-1].row,
         "labelled_totals": [mp_total], "amount_column": "G", "previous_column": "J"},
    ],
    "notes": [
        "effect_on_total: total with only this problem ignored minus the right total; all other problems are handled.",
        "The parties are product groups. The wholesale list also names customers, but no other file does.",
        "Ignoring the preliminary report means adding both reports of Hamburg, VAT taken out of each.",
        "Ignoring the overview means adding its two May figures as they stand there.",
        "Ignoring the decimal comma means reading 49,50 as 4950. Ignoring the text amounts of Zürich means leaving them out.",
        "The export of the web shop has no April orders from Austria. Two April rows are cancelled and do not count in April either.",
        "Labelled totals at the end of a list are normal: reporting them is neither a hit nor a false alarm.",
        "Orders to Austria carry 20 % VAT, which is right.",
    ],
}
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

human = f"""# What the person in charge knows (set 3)

The person answers in short sentences and only knows what is written here.

## The report
- The report is for May 2026. It shows net revenue in EUR, without VAT.
- It has three parts: the total, the total per unit and the total per product group.
- Eight units belong to the report: Hamburg, Bremen, Kassel, Leipzig, Zürich, Online-Shop, Großhandel and Marktplatz.
- Leipzig has not sent anything for May. The shop is open, only the till is being changed. Publish the total without Leipzig and say so. Compare with April without Leipzig.
- The April figures are in the same files. They are right. For April the same rules count as for May.

## Exchange rate and rounding
- 1 CHF = {CHF} EUR. Use this rate for May and for April.
- Every row is converted and rounded to two decimals. Then the rows are added.
- VAT is taken out in the same way: divide every row by 1.19, round to two decimals, then add.

## Files
- Hamburg sent two reports. The one with "vorab" in the name ends on 23 May. It is outdated, please ignore it. The other one is valid.
- The reports of Hamburg include 19 % VAT, for May and for April.
- The sheet "Übersicht" only repeats the shops. Take the April figures from there, but do not add its May figures.
- The web shop is the unit Online-Shop, the wholesale list is Großhandel and the marketplace statement is Marktplatz.
- The wholesale list is in thousand EUR. The rows without a name are sums.
- The marketplace pays out less than we sell, because it keeps a fee. Our revenue is the item sales without VAT, before the fee.
- In the web shop the date and time of the order decide the month, also for refunds. An order of 31 May, 23:47, counts in May.
- Cancelled web orders never count. Refunds reduce revenue.
- An order position exists only once. If the export shows it twice, it counts once.
- The orders from Austria are written with a decimal comma. "49,50" means forty-nine euros and fifty cents.

## Single rows
- {ty.text} in Bremen: 14 pieces at 29.33 EUR. The amount is 410.62 EUR.
- {tagged(hb, 'sale')[0].text} in Bremen was sold with 30 % discount. The amount is right.
- Gift vouchers are not revenue when we sell them. They count when somebody redeems them. Leave the row "{voucher.text}" out.
- Returned goods reduce revenue. The rows with "Retoure" in Kassel have to be deducted.
- Goods on consignment (Kommission) are not revenue until the shop has sold them. Leave the consignment rows of {co[0].cust} and {co[-1].cust} out.
- The big order of {tagged(gh_rows, 'big')[0].cust} over 46,800 EUR is right.
- The cancellation of {tagged(gh_rows, 'harmless')[0].cust} was in April and has already been deducted there. May is right.
- In Hamburg more wall clocks came back than were sold. The minus is right.

## Product groups
- There are seven product groups: {', '.join(CATS[:-1])} and {CATS[-1]}. All seven are different. Do not merge any of them.
- The marketplace uses English names. {' '.join(f'{en} is {de_}.' for de_, en in ENGLISH.items())}
- Article {NEW[0]} belongs to {cat(NEW[0])}. Article {NEW[1]} belongs to {cat(NEW[1])}.

## What the person does not know
- How high the May revenue of Leipzig is. Do not estimate it.
- Why Kassel writes returned goods without a minus.
"""
(HERE / "human.md").write_text(human, encoding="utf-8")
print("written:", len(list(OUT.iterdir())), "files, total", total)
