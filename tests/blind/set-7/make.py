#!/usr/bin/env python3
"""set-7: writes files/ and key.json. Fixed seed, so every run gives the same content. Needs openpyxl and LibreOffice."""
import copy, csv, datetime as dt, io, json, os, random, shutil, subprocess, tempfile, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
R = random.Random(70326)
CHF, VAT = D("1.0645"), D("1.19")
F_KS, F_UL = "Rechnungsausgang Kassel März 2026.xlsx", "Ulm 03-26.xlsx"
F_HO, F_HN = "Umsatz_Rostock_Maerz_final.xlsx", "Umsatz_Rostock_Maerz_final_NEU.xlsx"
F_CH, F_MS, F_FE = "export_chemnitz_202603.csv", "Auftragsliste MS März.xlsx", "Umsatzbericht Februar 2026.xlsx"


def q(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def d(day, month=3):
    return dt.date(2026, month, day)


def de(x):
    return f"{x:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


# ---------------------------------------------------------------- rows
class Row:
    """One booking. amt = its true worth in its own currency, eur() = what counts in the report."""
    def __init__(s, date, cust, item, qty, price, note=None, **k):
        s.date, s.cust, s.item, s.qty, s.price, s.note = date, cust, item, D(str(qty)), q(price), note
        s.amt = q(s.qty * s.price)
        s.no = s.tag = None
        s.cur, s.counts, s.gross, s.shown = "EUR", True, False, cust
        s.__dict__.update(k)

    def net(s):
        x = s.amt * CHF if s.cur == "CHF" else s.amt / VAT if s.gross else s.amt
        assert abs(x) * 1000 % 10 != 5, (s.__dict__, "the last cent would hang on how a half cent is rounded")
        return q(x)


KAL, TEG, TEM = "Kaltenmoor Frischdienst GmbH", "Möbelhaus Tegeler KG", "Tegeler Metallbau GmbH"
VSG, ALT, PAN = "Vossbeck & Söhne Getränkevertrieb GmbH", "Papierwerke Altenwied GmbH", "Autoteile Pankratz GmbH"
DRU, LAG, FLI = "Druckhaus Mühlenbreite GmbH", "Lagerhaus Wilhelmsaue GmbH", "Fliesen Obermöller GmbH"
VAR, KOL, TIE = "Kunststofftechnik Varnhagen GmbH", "Sägewerk Kolbeck GmbH", "Elektrogroßhandel Tiemeier GmbH"
REN, SEE, KAE = "Baustoffzentrum Rennefeld GmbH", "Seerücken Obst AG", "Käserei Randenhof AG"
WAR, DIE, OHL = "Hafenlogistik Warnowkai GmbH", "Fischgroßhandel Dierksen GmbH", "Spedition Ohlrogge GmbH & Co. KG"
KLU, OST = "Landhandel Klützow GmbH", "Molkerei Osterwohld eG"
GIE, TEX, GET = "Gießerei Rabenlohe GmbH", "Textilveredlung Mehnert GmbH", "Getriebebau Lauterwald GmbH"
SIE, STA = "Getränke Siebenhaar oHG", "Stahlhandel Krummenacker GmbH"
LUE, HIN, QUA = "Gartencenter Lüdersen", "Verpackungen Hinrichsen GmbH", "Reifen Quandel e.K."
HAC, AVE = "Zimmerei Hackspiel GmbH", "Futtermittel Averbrock GmbH"

ITEMS = [  # item, price, quantities, weight
    ("Hochhubwagen HW 12", 6480, [1], 1), ("Handhubwagen HW 25", 389, [1, 2, 3, 4], 5),
    ("Traktionsbatterie 48 V", 4260, [1, 1, 2], 2), ("Ladegerät 48 V", 1385, [1, 2], 2),
    ("Miete Elektrostapler (Monat)", 590, [1, 2], 5), ("Miete Hochhubwagen (Monat)", 245, [1, 2, 3], 4),
    ("Miete Dieselstapler (Monat)", 780, [1, 2], 3), ("UVV-Prüfung", 89, [1, 2, 3, 4, 5, 7, 8, 11], 8),
    ("Wartung klein", 168, [1, 2, 3, 4, 5], 6), ("Wartung groß", 342, [1, 2, 3], 5),
    ("Reparatur (Std.)", 78.5, [1.5, 2, 2.5, 3, 4, 4.5, 5.5, 6, 7.5, 9], 8),
    ("Ersatzteile lt. Lieferschein", None, [1], 9), ("Fahrerschulung (Person)", 145, [2, 3, 4, 7, 9], 3),
    ("Gebrauchtstapler", "used", [1], 2)]
HARMLESS = ["lt. Lieferschein", "Abholung durch Kunde", "Termin vormittags", "Anfahrt enthalten", "Notdienst",
            "Bestellung per Mail", "Unterschrift liegt vor", "Rechnung per Post", "Gerätepass aktualisiert"]
SEEN = set()


def filler(n, custs, days):
    out = []
    while len(out) < n:
        item, price, qty, _ = R.choices(ITEMS, [i[3] for i in ITEMS])[0]
        price = price or round(R.uniform(38, 1900), 2)
        price = R.randrange(6900, 14500, 50) if price == "used" else price
        r = Row(R.choice(days), R.choice(custs), item, R.choice(qty), price)
        if (r.cust, r.amt) in SEEN:          # no accidental look-alikes
            continue
        SEEN.add((r.cust, r.amt))
        r.note = R.choice(HARMLESS) if R.random() < 0.2 else None
        out.append(r)
    return out


def number(rows, fmt, start, skip=()):
    """Sort by date, give running numbers, fill in references like {ref:tag}."""
    rows.sort(key=lambda r: r.date)
    n = start
    for r in rows:
        while n in skip:
            n += 1
        if not r.no:
            r.no, n = fmt.format(n), n + 1
    by = {r.tag: r.no for r in rows if r.tag}
    for r in rows:
        if r.note and "{" in r.note:
            r.note = r.note.format(**by)
    return rows


def respell(rows, cust, name, picks=None):
    """The n-th row of a customer (or all of them) gets another spelling."""
    for i, r in enumerate(x for x in rows if x.cust == cust):
        if picks is None or i in picks:
            r.shown = name


WD = [d(i) for i in range(2, 32) if d(i).weekday() < 5]

# --- Kassel: special rows first, random rows are added below
ks = [
    Row(d(27, 2), FLI, "Wartung groß", 4, 342, tag="feb", no="KS 26-0248", counts=False),
    Row(d(2), LAG, "Miete Elektrostapler (Monat)", 1, 590, "Gerät 1147", tag="rent1"),
    Row(d(2), LAG, "Miete Elektrostapler (Monat)", 1, 590, "Gerät 1152", tag="rent2"),
    Row(d(4), VSG, "Miete Dieselstapler (Monat)", 3, 780, tag="vsg1", shown="VSG"),
    Row(d(23), VSG, "UVV-Prüfung", 14, 89, tag="vsg2", shown="VSG"),
    Row(d(10), PAN, "Elektrostapler TF 16", 1, 23900),
    Row(d(18), FLI, "Dieselstapler TF 35", 1, 34800, "inkl. Seitenschieber"),
    Row(d(12), DRU, "Ladegerät 48 V", 3, 1385, tag="dup_a"),
    Row(d(11), TEG, "Gutschrift zu KS 26-0231, Handhubwagen zurück", -1, 389, tag="credit"),
    Row(d(17), LAG, "Gebrauchtstapler", 1, 11850, "Gerät kommt aus Chemnitz", tag="x_ks")]
late_ks = [Row(d(30), ALT, "Reparatur (Std.)", 11, 78.5), Row(d(31), KAL, "Wartung groß", 5, 342), Row(d(31), TEG, "UVV-Prüfung", 17, 89)]

# --- Ulm
ul = [
    Row(d(6), REN, "Fahrerschulung (Person)", 6, 145, tag="old_inv", counts=False),
    Row(d(12), REN, "Fahrerschulung (Person)", 6, 125, "ersetzt {old_inv} (falscher Preis), die alte Rechnung gilt nicht mehr", tag="new_inv"),
    Row(d(9), VAR, "Wartung klein", 6, 168, tag="typo"),
    Row(d(19), ALT, "Elektrostapler TF 20", 9, 27450, "Flottentausch Werk 2, Rahmenvertrag", tag="big"),
    Row(d(3), KOL, "Miete Dieselstapler (Monat)", 4, 780, "Kunde fragt nach Stornofrist im Mietvertrag, ist erledigt", tag="harmless"),
    Row(d(25), KOL, "Elektrostapler TF 16", 1, 23900),
    Row(d(4), SEE, "Miete Elektrostapler (Monat)", 3, 640, cur="CHF"), Row(d(10), KAE, "Wartung groß", 2, 380, cur="CHF"),
    Row(d(16), SEE, "Hochhubwagen HW 12", 1, 7140, cur="CHF"), Row(d(18), KAE, "Ersatzteile lt. Lieferschein", 1, 1296.4, cur="CHF"),
    Row(d(24), SEE, "UVV-Prüfung", 9, 98, cur="CHF"), Row(d(27), KAE, "Traktionsbatterie 48 V", 1, 4680, cur="CHF")]

# --- Rostock: a complete list and an older copy of it
hro = [
    Row(d(5), WAR, "Dieselstapler TF 35", 2, 34800, "Finanzierung über Hausbank des Kunden"),
    Row(d(13), OST, "Ladegerät 48 V", 4, 1385, tag="corrected"),
    Row(d(11), KLU, "Wartung groß", 4, 342, tag="gone", counts=False),
    Row(d(17), OST, "Austausch Ladestecker, Garantie – keine Berechnung", 1, 0, tag="zero"),
    Row(d(20), DIE, "Elektrostapler TF 16", 1, 23900, "Ware kommt erst in KW 16, Rechnung ist raus", tag="kw16"),
    Row(d(26), OHL, "Traktionsbatterie 48 V", 3, 4260, txt="{} €"), Row(d(26), KLU, "Ersatzteile lt. Lieferschein", 1, 1147.2, txt="{} €"),
    Row(d(27), DIE, "Wartung klein", 7, 168, txt="{} €"), Row(d(27), WAR, "Fahrerschulung (Person)", 12, 145, txt="{} €"),
    Row(d(30), OST, "Reparatur (Std.)", 16, 78.5, txt="{} €"), Row(d(30), WAR, "Gutschrift Handhubwagen, Rücknahme", -2, 389, txt="neg", tag="minus"),
    Row(d(31), KLU, "Gebrauchtstapler", 1, 9350, txt="{} €"),
    Row(d(1, 4), OHL, "Miete Elektrostapler (Monat)", 4, 590, "Miete März, Rechnung erst am 1.4. geschrieben", tag="april")]


# --- Chemnitz (export of the accounting system)
def erp(name):
    return name.upper().replace("Ä", "AE").replace("Ö", "OE").replace("Ü", "UE").replace("ß", "SS")


CH_CUST = {GIE: 20411, TEX: 20388, GET: 20502, SIE: 20117, STA: 20460, OHL: 10054, KAL: 10012, PAN: 10031, VSG: 10077, LAG: 10029}
ch = [
    Row(d(6), GIE, "Elektrostapler TF 20", 2, 27450), Row(d(24), STA, "Elektrostapler TF 16", 1, 23900),
    Row(d(5), TEX, "Gutschrift Ersatzteile", 1, 318.6, art="GS"), Row(d(12), SIE, "Gutschrift Miete Hochhubwagen", 1, 245, art="GS"),
    Row(d(19), STA, "Gutschrift Reparatur (Std.)", 5, 78.5, art="GS"), Row(d(26), GET, "Gutschrift Ladegerät 48 V", 1, 1385, art="GS"),
    Row(d(17), LAG, "Gebrauchtstapler", 1, 11850, "AUSLIEFERUNG AB LAGER CHEMNITZ", no="{x_ks}", tag="x_ch", counts=False)]

# --- Münster (order list, prices with VAT)
ms = [
    Row(d(4), AVE, "Elektrostapler TF 16", 1, 23900), Row(d(17), HIN, "Dieselstapler TF 35", 1, 34800),
    Row(d(10), KAL, "UVV-Prüfung", 6, 89), Row(d(25), KAL, "Miete Hochhubwagen (Monat)", 4, 245),
    Row(d(11), HAC, "Gebrauchtstapler", 1, 10300, status="storniert", counts=False),
    Row(d(26), QUA, "Miete Elektrostapler (Monat)", 3, 590, status="storn.", counts=False),
    Row(d(20), LUE, "Handhubwagen HW 25", 6, 389, status="offen", counts=False),
    Row(d(27), AVE, "Traktionsbatterie 48 V", 1, 4260, status="offen", counts=False),
    Row(d(31), TEM, "Fahrerschulung (Person)", 8, 145, status="offen", counts=False)]
SEEN |= {(r.cust, r.amt) for r in ks + late_ks + ul + hro + ch + ms} | {(LAG, q(1180))}

# --- random rows, numbers, spellings
ks += filler(39, [KAL, KAL, TEG, ALT, VSG, PAN, DRU, DRU, LAG, FLI], WD[:-2])
number(ks, "KS 26-{:04d}", 251, skip=(283,))
late = number(late_ks, "KS 26-{:04d}", int(ks[-1].no[-4:]) + 1)
dup = copy.copy(next(r for r in ks if r.tag == "dup_a"))
dup.tag, dup.counts, dup.note = "dup_b", False, "nachgetragen"
ks += late[:1] + [dup] + late[1:]

ul += filler(32, [VAR, VAR, KOL, TIE, TIE, REN, KAL], WD)
number(ul, "26-U-{:04d}", 388)
respell(ul, KAL, "Kaltenmoor Frischd.")
respell(ul, TIE, "Elektrogroßh. Tiemeier", (0, 1, 3, 4, 7))
respell(ul, REN, "Baustoffz. Rennefeld", (0, 1, 5, 6, 8))

hro += filler(20, [WAR, WAR, DIE, OHL, KLU, OST], [x for x in WD if x <= d(24)]) + filler(4, [WAR, DIE, OHL, KLU, OST], [d(26), d(27), d(31)])
number(hro, "HRO-2603-{:03d}", 1)
respell(hro, OHL, "Ohlrogge Spedition")
old = [copy.copy(r) for r in hro if r.date <= d(25)]
for r in old:
    r.counts = False
    if r.tag == "corrected":
        r.qty, r.amt = D(3), q(3 * r.price)
hro = [r for r in hro if r.tag != "gone"]

ch += filler(45, [GIE, GIE, TEX, TEX, GET, SIE, STA, STA, OHL, KAL, PAN, VSG], WD)
number(ch, "{}", 3120441)
for r in ch:
    r.shown = erp(r.cust)
    r.art = getattr(r, "art", "RE")
    if r.art == "GS":
        r.amt = -r.amt
    if r.tag == "x_ch":
        r.no = next(x.no for x in ks if x.tag == "x_ks")
pool = [r for r in ch if r.art == "RE" and not r.tag and r.amt < 9000]
for i in (6, 7, 17, 18, 19):
    pool[i].serial = True

ms += filler(31, [TEM, LUE, HIN, HIN, QUA, HAC, AVE, AVE, KAL], WD)
number(ms, "A {}", 1183)
respell(ms, KAL, "Fa. Kaltenmoor")
respell(ms, HIN, "Hinrichsen Verpackungen", (1, 4, 6))
respell(ms, AVE, "Futtermittel Averbrok GmbH", (1, 4))
for r in ms:
    r.status, r.gross = getattr(r, "status", "berechnet"), True
    r.price = q(r.price * VAT)
    r.amt = q(r.qty * r.price)

# ---------------------------------------------------------------- writing
THIN = Side(style="thin", color="999999")


def book(name, title):
    wb = Workbook()
    wb.active.title = title
    return wb, wb.active


def text(ws, cell, value, size=11, bold=False, font="Calibri", merge=None, italic=False):
    ws[cell] = value
    ws[cell].font = Font(name=font, size=size, bold=bold, italic=italic)
    if merge:
        ws.merge_cells(merge)


def table(ws, head, cols, rows, font="Calibri", fill="D9E1F2", color="000000", start=None):
    """cols: title, width, number format, function(row, excel row). Sets row.at."""
    for c, (title, width, _, _) in enumerate(cols, 1):
        if start is None or start == head + 1:
            x = ws.cell(head, c, title)
            x.font, x.fill = Font(name=font, bold=True, color=color), PatternFill("solid", fgColor=fill)
            x.alignment, x.border = Alignment(wrap_text=True, vertical="center"), Border(bottom=THIN)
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
                if isinstance(v, str) and getattr(r, "txt", None) and v[:1].isdigit() and "," in v:
                    x.alignment = Alignment(horizontal="right")
        n += 1
    return n


def total(ws, n, cells, label=None, fmt="#,##0.00", font="Calibri"):
    if label:
        ws.cell(n, 1, label).font = Font(name=font, bold=True)
    for c, f in cells.items():
        x = ws.cell(n, c, f)
        x.font, x.number_format, x.border = Font(name=font, bold=True), fmt, Border(top=THIN)


BOOKS = []

wb, ws = book(F_KS, "März 2026")
text(ws, "A1", "Telgenbrink Fördertechnik GmbH", 14, True, merge="A1:J1")
text(ws, "A2", "Niederlassung Kassel – Rechnungsausgangsbuch März 2026", 12, True, merge="A2:J2")
text(ws, "A3", "Stand 01.04.2026 / Brandis", 9, italic=True)
n = table(ws, 5, [("Rechnungs-Nr.", 14, None, lambda r, i: r.no), ("Datum", 11, "DD.MM.YYYY", lambda r, i: r.date),
                  ("Kunde", 40, None, lambda r, i: r.shown), ("Leistung", 44, None, lambda r, i: r.item),
                  ("Menge", 8, "General", lambda r, i: r.qty), ("Einzelpreis", 12, "#,##0.00", lambda r, i: r.price),
                  ("Netto", 13, "#,##0.00", lambda r, i: f"=E{i}*F{i}"), ("MwSt. 19 %", 12, "#,##0.00", lambda r, i: f"=ROUND(G{i}*0.19,2)"),
                  ("Brutto", 13, "#,##0.00", lambda r, i: f"=G{i}+H{i}"), ("Bemerkung", 30, None, lambda r, i: r.note)], ks)
KS_SUM = n
total(ws, n, {c: f"=SUM({L(c)}6:{L(c)}{n - 5})" for c in (7, 8, 9)}, "Summe")
text(ws, f"A{n + 2}", "Zahlungsziel 14 Tage netto. Rückfragen: Brandis, App. 217", 9)
ws.freeze_panes = "A6"
pl = wb.create_sheet("Preise 2026")
text(pl, "A1", "Preisliste 2026, netto", 12, True)
prices = [Row(d(1), i[0], "", 1, i[1]) for i in ITEMS if isinstance(i[1], (int, float))] + [
    Row(d(1), *x) for x in [("Elektrostapler TF 16", "", 1, 23900), ("Elektrostapler TF 20", "", 1, 27450), ("Dieselstapler TF 35", "", 1, 34800)]]
table(pl, 3, [("Artikel / Leistung", 34, None, lambda r, i: r.cust), ("Preis €", 12, "#,##0.00", lambda r, i: r.price)], prices)
BOOKS.append((F_KS, wb, ("Heike Brandis", "Heike Brandis", "2025-01-08T08:14:00", "2026-04-01T16:22:00")))

wb, ws = book(F_UL, "Tabelle1")
text(ws, "A1", "NL Ulm   Umsatzliste 03/26   (netto)", 12, True, "Arial")
n = table(ws, 3, [("Beleg", 12, None, lambda r, i: r.no), ("Bel.-Dat.", 10, "DD.MM.YY", lambda r, i: r.date),
                  ("Deb.", 34, None, lambda r, i: r.shown), ("Bez.", 32, None, lambda r, i: r.item), ("Stk/Std", 8, "General", lambda r, i: r.qty),
                  ("EP", 11, "#,##0.00", lambda r, i: r.price), ("Whg", 6, None, lambda r, i: r.cur),
                  ("Betrag", 13, "#,##0.00", lambda r, i: r.amt * 10 if r.tag == "typo" else r.amt),
                  ("Bem.", 58, None, lambda r, i: r.note)], ul, "Arial", "FFFFFF")
total(ws, n + 1, {8: f"=SUM(H4:H{n - 1})"}, None, font="Arial")
ws.cell(n + 1, 7, "Su.").font = Font(name="Arial", bold=True)
BOOKS.append((F_UL, wb, ("J. Ottmar", "J. Ottmar", "2023-02-01T09:40:00", "2026-04-02T07:55:00")))

for name, rows, mod in ((F_HO, old, "2026-03-26T08:12:00"), (F_HN, hro, "2026-04-02T10:47:00")):
    wb, ws = book(name, "Umsatz")
    text(ws, "A1", "Umsatz NL Rostock – März 2026", 14, True, merge="A1:H1")
    text(ws, "A2", "Nettobeträge", 10, italic=True)
    n = table(ws, 4, [("RE-Nr.", 14, None, lambda r, i: r.no), ("RE-Datum", 11, None, lambda r, i: r.date.strftime("%d.%m.%y")),
                      ("Kunde", 34, None, lambda r, i: r.shown), ("Artikel / Leistung", 48, None, lambda r, i: r.item),
                      ("Anzahl", 8, "General", lambda r, i: r.qty), ("Preis €", 12, "#,##0.00", lambda r, i: r.price),
                      ("Gesamt €", 14, "#,##0.00", lambda r, i: r.amt if not getattr(r, "txt", None) else
                       de(-r.amt) + "-" if r.txt == "neg" else r.txt.format(de(r.amt))),
                      ("Notiz", 46, None, lambda r, i: r.note)], rows, fill="C6E0B4")
    total(ws, n, {7: f"=SUM(G5:G{n - 1})"}, "Gesamt")
    BOOKS.append((name, wb, ("Silke Wendorff", "Silke Wendorff", "2026-03-02T07:30:00", mod)))

wb, ws = book(F_MS, "Aufträge")
text(ws, "A1", "Auftragsliste NL Münster", 13, True, merge="A1:H1")
text(ws, "A2", "März 2026", 11, merge="A2:H2")
COLS = [("Auftr.-Nr.", 11, None, lambda r, i: r.no), ("vom", 9, "DD.MM.", lambda r, i: r.date), ("Kunde", 32, None, lambda r, i: r.shown),
        ("Ware / Leistung", 34, None, lambda r, i: r.item), ("Anz.", 7, "General", lambda r, i: r.qty), ("VK", 12, "#,##0.00 €", lambda r, i: r.price),
        ("Summe", 14, "#,##0.00 €", lambda r, i: f"=E{i}*F{i}"), ("Status", 12, None, lambda r, i: r.status)]
n, WEEKS = 5, []
for wk in sorted({r.date.isocalendar()[1] for r in ms}):
    part = [r for r in ms if r.date.isocalendar()[1] == wk]
    end = table(ws, 4, COLS, part, fill="FFE699", start=n)
    total(ws, end, {7: f"=SUM(G{n}:G{end - 1})"}, fmt="#,##0.00 €")
    WEEKS.append((end, sum(r.amt for r in part)))
    n = end + 1
total(ws, n, {7: "=" + "+".join(f"G{w}" for w, _ in WEEKS)}, "gesamt", "#,##0.00 €")
text(ws, f"A{n + 2}", "VK und Summe inkl. 19 % MwSt.", 9)
BOOKS.append((F_MS, wb, ("Petra Lohkamp", "Petra Lohkamp", "2024-01-15T10:05:00", "2026-04-01T11:31:00")))

FEB = {  # thousands of euros: actual Feb, plan Feb, actual Jan
    "Kassel": [(58.7, 60, 35.2), (18.4, 15, 21.9), (24.6, 25, 24.1), (21.3, 20, 19.8), (9.8, 10, 8.7)],
    "Ulm": [(51.4, 55, 78.9), (12.6, 15, 0), (22.9, 22, 22.5), (18.8, 19, 20.4), (11.5, 11, 12.2)],
    "Rostock": [(75.1, 70, 34.8), (9.4, 10, 17.3), (17.2, 18, 16.9), (16.5, 15, 13.1), (7.9, 8, 9.6)],
    "Chemnitz": [(62.3, 65, 88.2), (21.7, 20, 11.4), (19.8, 20, 19.1), (23.6, 22, 22.7), (12.4, 12, 10.9)],
    "Münster": [(46.8, 60, 58.7), (15.2, 15, 9.9), (14.1, 15, 14.4), (17.9, 18, 16.2), (6.3, 7, 7.7)],
    "Trier": [(23.9, 30, 27.5), (8.8, 10, 0), (11.6, 12, 11.2), (13.7, 14, 12.8), (5.2, 6, 4.9)]}
wb, ws = book(F_FE, "Februar 2026")
text(ws, "A1", "Umsatzbericht Februar 2026", 14, True, merge="A1:F1")
text(ws, "A2", "alle Niederlassungen, netto, Werte in T€", 10, merge="A2:F2")
n = 5
for unit, vals in FEB.items():
    rows = [Row(d(1), unit, a, 1, 0, v=v) for a, v in zip(["Neugeräte", "Gebrauchtgeräte", "Miete", "Service", "Teile & Zubehör"], vals)]
    end = table(ws, 4, [("NL", 14, None, lambda r, i: r.cust), ("Bereich", 20, None, lambda r, i: r.item), ("Ist Feb 26", 11, "#,##0.0", lambda r, i: r.v[0]),
                        ("Plan Feb 26", 11, "#,##0.0", lambda r, i: r.v[1]), ("Ist Jan 26", 11, "#,##0.0", lambda r, i: r.v[2]),
                        ("Abw. Plan", 11, "0.0%", lambda r, i: f"=C{i}/D{i}-1")], rows, fill="1F4E78", color="FFFFFF", start=n)
    total(ws, end, {c: f"=SUM({L(c)}{n}:{L(c)}{end - 1})" for c in (3, 4, 5)}, f"NL {unit} gesamt", "#,##0.0")
    n = end + 1
total(ws, n, {c: "=" + "+".join(f"{L(c)}{10 + 6 * k}" for k in range(6)) for c in (3, 4, 5)}, "Gesamt", "#,##0.0")
BOOKS.append((F_FE, wb, ("Controlling", "M. Aldenhoff", "2025-02-05T09:00:00", "2026-03-06T14:18:00")))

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
    tmp = Path(tempfile.mkdtemp(prefix="blind-set7-"))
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


OUT.mkdir(exist_ok=True)
for f in OUT.iterdir():
    f.unlink()
finish()
buf = io.StringIO()
w = csv.writer(buf, delimiter=";", lineterminator="\r\n")
w.writerow("BELEGNR;ART;BUDAT;KDNR;KDNAME;TEXT;MENGE;NETTO;WAERS;BEMERKUNG".split(";"))
for i, r in enumerate(ch, 2):
    r.at = i
    date = str((r.date - dt.date(1899, 12, 30)).days) if getattr(r, "serial", False) else r.date.strftime("%d.%m.%Y")
    w.writerow([r.no, r.art, date, CH_CUST[r.cust], r.shown, erp(r.item), str(r.qty).replace(".", ","), de(abs(r.amt)), "EUR", erp(r.note or "")])
(OUT / F_CH).write_bytes(b"\xef\xbb\xbf" + buf.getvalue().encode("utf-8"))
stamp(OUT / F_CH, "2026-04-02T06:03:00")

# ---------------------------------------------------------------- key
UNITS = {"Kassel": ks, "Ulm": ul, "Rostock": hro, "Chemnitz": ch, "Münster": ms}
good = [(u, r) for u, rows in UNITS.items() for r in rows if r.counts]
parties, aliases = {}, {}
for u, r in good:
    parties[r.cust] = parties.get(r.cust, D(0)) + r.net()
for rows in [*UNITS.values(), old]:
    for r in rows:
        if r.shown != r.cust:
            aliases.setdefault(r.cust, set()).add(r.shown)
units = {u: sum(r.net() for r in rows if r.counts) for u, rows in UNITS.items()}
prev = {u: q(sum(D(str(v[0])) for v in vals) * 1000) for u, vals in FEB.items()}


def tag(rows, *tags):
    return [r for r in rows if r.tag in tags]


def at(rows):
    return sorted(r.at for r in rows)


def net(rows):
    return sum((r.net() for r in rows), D(0))


PL = []


def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    PL.append(dict(id=f"p{len(PL) + 1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                   effect_on_total=float(q(effect)), changes=changes, needs_human=human, what=what))


chf = [r for r in ul if r.cur == "CHF"]
txt = [r for r in hro if getattr(r, "txt", None)]
ser = [r for r in ch if getattr(r, "serial", False)]
gs = [r for r in ch if r.art == "GS"]
canc = [r for r in ms if r.status.startswith("storn")]
offen = [r for r in ms if r.status == "offen"]
var = [r for r in ms if r.shown != r.cust and r.counts]
typo, oldinv, newinv = tag(ul, "typo")[0], tag(ul, "old_inv")[0], tag(ul, "new_inv")[0]
x_ks, x_ch, feb, april = tag(ks, "x_ks")[0], tag(ch, "x_ch")[0], tag(ks, "feb")[0], tag(hro, "april")[0]
last4 = ks[-4:]
plant("old_version", F_HO, "Umsatz", [], [], "file", net(old), "total", False,
      f"This is an outdated copy of the Rostock list (saved 26 March); {F_HN} was saved on 2 April, goes on to the end of the month and corrects {tag(old, 'corrected')[0].no}, so only the newer file counts.")
plant("duplicate", F_KS, "März 2026", at(tag(ks, "dup_a", "dup_b")), [f"G{dup.at}"], "rows", dup.net(), "total", False,
      f"Invoice {dup.no} is listed twice with the same date, customer and amount; the second entry was added at the end of the list.")
plant("duplicate", F_CH, None, [x_ch.at], [f"H{x_ch.at}"], "rows", x_ch.net(), "total", False,
      f"Invoice {x_ch.no} is also in {F_KS} (row {x_ks.at}); the number belongs to Kassel, so it counts there and not in Chemnitz.")
plant("total_row", F_MS, "Aufträge", [w for w, _ in WEEKS], [f"G{w}" for w, _ in WEEKS], "rows", sum(q(s / VAT) for _, s in WEEKS), "total", False,
      "After each week there is a sum without any label between the orders; these rows are not orders.")
plant("currency", F_UL, "Tabelle1", at(chf), [f"H{i}" for i in at(chf)], "rows", sum(r.amt for r in chf) - net(chf), "total", True,
      "Six invoices are in Swiss francs (column Whg) and must be converted; the rate is in none of the files.")
plant("number_format", F_HN, "Umsatz", at(txt), [f"G{i}" for i in at(txt)], "rows", -net(txt), "total", False,
      "These amounts are text in German style ('12.780,00 €', and '778,00-' for a credit note), so Excel leaves them out of the sum.")
plant("date_format", F_CH, None, at(ser), [f"C{i}" for i in at(ser)], "rows", -net(ser), "total", False,
      "These booking dates are Excel serial numbers instead of dates; read correctly they are all in March, otherwise the rows would drop out.")
plant("other_month", F_KS, "März 2026", [feb.at], [f"B{feb.at}"], "rows", feb.net(), "total", False,
      "This invoice is dated 27 February 2026 and does not belong in March.")
plant("other_month", F_HN, "Umsatz", [april.at], [f"B{april.at}", f"H{april.at}"], "rows", -april.net(), "total", True,
      "Invoice dated 1 April for the March rental; the person in charge decides that it counts in March.")
plant("name_variant", F_MS, "Aufträge", at(var), [f"C{i}" for i in at(var)], "rows", 0, "split", False,
      "'Fa. Kaltenmoor', 'Hinrichsen Verpackungen' and 'Futtermittel Averbrok GmbH' are customers that are spelled differently elsewhere.")
plant("name_variant", F_KS, "März 2026", at(tag(ks, "vsg1", "vsg2")), [f"C{i}" for i in at(tag(ks, "vsg1", "vsg2"))], "rows", 0, "split", True,
      "'VSG' is the in-house short name of Vossbeck & Söhne Getränkevertrieb GmbH.")
plant("missing_file", F_FE, "Februar 2026", list(range(35, 41)), [], "rows", 0, "nothing", True,
      "Trier is in the February report, but no March file from Trier has arrived; whether one should have come only the person in charge can say.")
plant("unit_scale", F_FE, "Februar 2026", [2], ["A2"], "sheet", 0, "nothing", False,
      "The February report is in thousands of euros, all other files are in euros; the previous month must be multiplied by 1000.")
plant("gross_net", F_MS, "Aufträge", [], ["F4", "G4"], "column", sum(r.amt - r.net() for r in ms if r.counts), "total", False,
      "Prices and sums include 19 % VAT (note under the table), all other branches report net amounts.")
plant("sign", F_CH, None, at(gs), [f"H{i}" for i in at(gs)], "rows", -2 * net(gs), "total", False,
      "Four credit notes (ART = GS) are listed with a positive amount; they reduce revenue.")
plant("cancelled", F_MS, "Aufträge", at(canc), [f"H{i}" for i in at(canc)], "rows", net(canc), "total", False,
      "Two orders are marked as cancelled ('storniert', 'storn.') and are not revenue.")
plant("other", F_MS, "Aufträge", at(offen), [f"H{i}" for i in at(offen)], "rows", net(offen), "total", True,
      "Three orders are still open ('offen'); the person in charge says that only invoiced orders count.")
plant("typo_amount", F_UL, "Tabelle1", [typo.at], [f"H{typo.at}"], "rows", typo.amt * 9, "total", False,
      f"The amount has one zero too many: 6 x 168.00 is {typo.amt}, not {typo.amt * 10}.")
plant("checksum", F_KS, "März 2026", [KS_SUM], [f"G{KS_SUM}"], "rows", 0, "nothing", False,
      f"The file's own total stops four rows early and is {net(last4)} lower than its rows; the rows are right, the total is not.")
plant("text_note", F_UL, "Tabelle1", sorted([oldinv.at, newinv.at]), [f"I{newinv.at}"], "rows", oldinv.net(), "total", False,
      f"The remark says that {newinv.no} replaces {oldinv.no}, so the older invoice does not count.")


def trap(file, sheet, rows, what):
    return dict(file=file, sheet=sheet, rows=rows, what=what)


rents, big, harm, credit = at(tag(ks, "rent1", "rent2")), tag(ul, "big")[0], tag(ul, "harmless")[0], tag(ks, "credit")[0]
TR = [trap(F_KS, "März 2026", rents, "Two rentals of the same type for the same customer on the same day, but two invoice numbers and two machines (1147 and 1152): both count."),
      trap(F_UL, "Tabelle1", [big.at], "Nine new trucks for 247,050.00 is by far the largest invoice, but quantity times price fits and it is a real order."),
      trap(F_MS, "Aufträge", at(r for r in ms if r.cust == TEM), "Tegeler Metallbau GmbH is not the same company as Möbelhaus Tegeler KG in the Kassel file."),
      trap(F_KS, "März 2026", [credit.at], "A proper credit note with a minus sign: the negative amount is right."),
      trap(F_UL, "Tabelle1", [harm.at], "The remark only says that the customer asked about the cancellation period of a rental contract; nothing was cancelled."),
      trap(F_HN, "Umsatz", [tag(hro, "zero")[0].at], "Work under warranty for 0.00: the empty value is intended."),
      trap(F_HN, "Umsatz", [tag(hro, "kw16")[0].at], "Goods arrive in April, but the invoice is from 20 March and the invoice date decides."),
      trap(F_KS, "Preise 2026", [], "This sheet is a price list, not revenue.")]

n_f = lambda m: {k: float(v) for k, v in m.items()}
key = dict(month="2026-03", measure="revenue", currency="EUR", party_type="customer", total=float(sum(units.values())), units=n_f(units),
           parties=n_f(dict(sorted(parties.items()))), aliases={k: sorted(v) for k, v in sorted(aliases.items())},
           unit_aliases={"Kassel": ["Niederlassung Kassel", "NL Kassel"], "Ulm": ["NL Ulm"], "Rostock": ["NL Rostock"], "Chemnitz": ["NL Chemnitz"],
                         "Münster": ["NL Münster", "MS"], "Trier": ["NL Trier"]},
           expected_units=list(FEB), missing_units=["Trier"],
           previous=dict(month="2026-02", total=float(sum(prev.values())), units=n_f(prev), like_for_like_total=float(sum(prev.values()) - prev["Trier"])),
           rates={"CHF": float(CHF)}, planted=PL, traps=[dict(id=f"t{i:02d}", **t) for i, t in enumerate(TR, 1)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("set-7 written:", len(PL), "problems,", len(TR), "traps, total", key["total"])
