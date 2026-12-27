#!/usr/bin/env python3
"""Creates files/ and key.json of set-18. Deterministic: same seed, same files. Needs openpyxl and LibreOffice."""
import csv, datetime as dt, io, json, os, random, subprocess, tempfile, zipfile
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
rnd = random.Random(1801)
DKK = D("0.1339")
WEB, SHOPS, GH, MP, DK, DEC = ("webshop_orders_january.csv", "Filialen Januar 27.xlsx", "GH_Umsatz_012027.csv", "Marktplatz Abrechnung Jan 2027.xlsx",
                               "Osterhagen DK sales January.xlsx", "Umsatzbericht Dezember 2026.xlsx")
UNITS = ["Onlineshop", "Lüneburg", "Bamberg", "Großhandel", "Marktplatz", "Dänemark"]

# article number, name, VAT %, shop price incl. VAT, short name in the wholesale program, name in Denmark, popularity
ARTICLES = [("T101", "Assam Broken 250 g", 7, "8.90", "Assam Brkn. 250g", "Assam Broken 250 g", 9), ("T102", "Darjeeling First Flush 100 g", 7, "12.50", "Darj. FF 100g", "Darjeeling First Flush 100 g", 8),
            ("T103", "Earl Grey 250 g", 7, "8.50", "Earl Grey 250g", "Earl Grey 250 g", 10), ("T104", "Earl Grey Bio 250 g", 7, "10.90", "Earl Grey kbA 250g", "Earl Grey organic 250 g", 6),
            ("T105", "Ostfriesenmischung 500 g", 7, "14.90", "Ostfr. Misch. 500g", "East Frisian blend 500 g", 12), ("T106", "Sencha 100 g", 7, "7.90", "Sencha 100g", "Sencha 100 g", 6),
            ("T107", "Jasmintee 100 g", 7, "7.50", "Jasmin 100g", "Jasmine tea 100 g", 4), ("T108", "Rooibos Vanille 250 g", 7, "8.20", "Rooib. Van. 250g", "Rooibos vanilla 250 g", 7),
            ("T109", "Pfefferminze 100 g", 7, "4.90", "Pfeffermz. 100g", "Peppermint 100 g", 8), ("T110", "Kräutertee Abendruhe 100 g", 7, "5.90", "KT Abendruhe 100g", "Herbal tea Evening Rest 100 g", 7),
            ("T111", "Früchtetee Waldbeere 250 g", 7, "7.40", "FT Waldbeere 250g", "Fruit tea wild berry 250 g", 6), ("T112", "Chai Gewürztee 250 g", 7, "9.40", "Chai 250g", "Chai spice tea 250 g", 7),
            ("K201", "Kandis weiß 500 g", 7, "4.20", "Kandis ws. 500g", "Rock sugar white 500 g", 7), ("K202", "Kandis braun 500 g", 7, "4.40", "Kandis br. 500g", "Rock sugar brown 500 g", 6),
            ("K203", "Heidehonig 250 g", 7, "7.80", "Heidehonig 250g", "Heather honey 250 g", 5), ("Z301", "Teekanne Glas 1,2 l", 19, "34.90", "TK Glas 1,2l", "Glass teapot 1.2 l", 3),
            ("Z302", "Teekanne Gusseisen 0,8 l", 19, "59.00", "TK Guss 0,8l", "Cast iron teapot 0.8 l", 2), ("Z303", "Stövchen Edelstahl", 19, "24.90", "Stövchen VA", "Tea warmer stainless steel", 3),
            ("Z304", "Teesieb fein", 19, "6.90", "Teesieb f.", "Tea strainer fine", 6), ("Z305", "Teedose 250 g", 19, "9.90", "Dose 250g", "Tea tin 250 g", 5),
            ("Z306", "Papierfilter 100 Stück", 19, "3.90", "Filter 100er", "Paper filters 100 pcs", 7), ("Z307", "Becher Steingut 300 ml", 19, "14.50", "Becher Stg. 300ml", "Stoneware mug 300 ml", 5),
            ("Z308", "Thermobecher 400 ml", 19, "27.90", "Thermob. 400ml", "Travel mug 400 ml", 3), ("Z309", "Geschenkbox Klassik", 19, "29.90", "GB Klassik", "Gift box classic", 3),
            ("Z310", "Geschenkbox groß", 19, "49.90", "GB gross", "Gift box large", 2)]
ART = {a[0]: dict(sku=a[0], name=a[1], vat=D(a[2]) / 100, price=D(a[3]), short=a[4], dk=a[5], pop=a[6]) for a in ARTICLES}

# ---------------------------------------------------------------- helpers
CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>{}</dc:creator><cp:lastModifiedBy>{}</cp:lastModifiedBy>'
        '<dcterms:created xsi:type="dcterms:W3CDTF">{}Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{}Z</dcterms:modified></cp:coreProperties>')
APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
       '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')


def cent(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def convert(x, factor):
    """x * factor in cents. Stops if the result would depend on the way of rounding."""
    y = x * factor
    assert abs(abs(y) * 100 % 1 - D("0.5")) > D("0.00001"), (x, factor)
    return cent(y)


def net(gross, a):
    return convert(gross, 1 / (1 + a["vat"]))


def de(x):
    return f"{x:,.2f}".translate(str.maketrans(",.", ".,"))


def finish(books):
    """Saves workbooks; those with formulas go through LibreOffice so that calculated values are stored; then sets the properties."""
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        (t / "out").mkdir()
        for i, b in enumerate(books):
            b[0].save(t / f"{i}.xlsx")
        calc = [str(t / f"{i}.xlsx") for i, b in enumerate(books)
                if any(c.data_type == "f" for ws in b[0] for row in ws.iter_rows() for c in row)]
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind6", "--headless", "--convert-to", "xlsx",
                        "--outdir", str(t / "out"), *calc], check=True, capture_output=True)
        for i, (_, name, author, last, created, modified) in enumerate(books):
            src = t / "out" / f"{i}.xlsx" if str(t / f"{i}.xlsx") in calc else t / f"{i}.xlsx"
            with zipfile.ZipFile(src) as zi, zipfile.ZipFile(OUT / name, "w") as zo:
                for n in zi.namelist():
                    data = zi.read(n)
                    if n == "docProps/core.xml":
                        data = CORE.format(escape(author), escape(last), created.isoformat(), modified.isoformat()).encode()
                    elif n == "docProps/app.xml":
                        data = APP.encode()
                    zo.writestr(zipfile.ZipInfo(n, modified.timetuple()[:6]), data, zipfile.ZIP_DEFLATED)
            touch(name, modified)


def touch(name, when):
    s = when.replace(tzinfo=dt.timezone.utc).timestamp()
    os.utime(OUT / name, (s, s))


def table(ws, row, labels, widths, fill=None, color="000000", font="Calibri", size=11):
    for c, (label, w) in enumerate(zip(labels, widths), 1):
        x = ws.cell(row, c, label)
        x.font = Font(name=font, size=size, bold=True, color=color)
        x.border = Border(bottom=Side(style="thin"))
        x.alignment = Alignment(vertical="center", wrap_text=True)
        if fill:
            x.fill = PatternFill("solid", fgColor=fill)
        ws.column_dimensions[x.column_letter].width = w


units, parties, aliases = {u: D(0) for u in UNITS}, {}, {}
planted, traps = [], []


def book(unit, a, amount, shown=None):
    units[unit] += amount
    parties[a["name"]] = parties.get(a["name"], D(0)) + amount
    if shown and shown != a["name"]:
        aliases.setdefault(a["name"], set()).add(shown)


def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    planted.append(dict(id="", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                        effect_on_total=float(effect), changes=changes, needs_human=human, what=what))


def trap(file, sheet, rows, what):
    traps.append(dict(id="", file=file, sheet=sheet, rows=rows, what=what))


def pick(n):
    """n different articles, popular ones more often"""
    out = []
    while len(out) < n:
        s = rnd.choices(list(ART), [a["pop"] for a in ART.values()])[0]
        out += [s] if s not in out else []
    return [ART[s] for s in out]


# ---------------------------------------------------------------- web shop: order lines, US dates, prices with VAT
def webshop():
    jan = lambda d: dt.date(2027, 1, d)
    notes = ["Bitte beim Nachbarn abgeben", "Bitte klingeln, 2. Stock", "Geschenk, bitte ohne Rechnung im Paket", "Bitte im Hausflur abstellen", "Danke für die schnelle Lieferung!"]
    orders, sets = [], set()

    def order(date, lines, status="completed", note=""):
        orders.append(dict(date=date, lines=lines, status=status, note=note, n=len(orders)))
        return orders[-1]

    for d in sorted(rnd.choices(range(1, 32), k=62)):
        while True:
            lines = [(a, rnd.choices([1, 2, 3, 4], [10, 5, 2, 1])[0] if a["price"] < 20 else 1) for a in pick(rnd.choices([1, 2, 3], [5, 4, 2])[0])]
            if (sig := (d, tuple((a["sku"], q) for a, q in lines))) not in sets:
                break
        sets.add(sig)
        order(jan(d), lines, "shipped" if d >= 30 else "completed", rnd.choice(notes) if rnd.random() < .22 else "")
    early = [order(dt.date(2026, 12, 31), [(ART[s], q) for s, q in x]) for x in ([("Z302", 1), ("T105", 2)], [("T112", 1)])]
    late = [order(dt.date(2027, 2, 1), [(ART["T104"], 2), (ART["K201"], 3)], "shipped")]
    gone = [order(jan(8), [(ART["Z301"], 1), (ART["Z303"], 1)], "cancelled"), order(jan(19), [(ART["T102"], 3)], "cancelled", "doch keinen Bedarf"),
            order(jan(14), [(ART["Z308"], 2)], "refunded", "Deckel undicht, zurückgeschickt"), order(jan(25), [(ART["Z309"], 1), (ART["T106"], 2)], "refunded")]
    twins = [order(jan(17), [(ART["Z310"], 1)]), order(jan(17), [(ART["Z310"], 1)], note="zweites Paket für meine Schwester")]
    big = order(jan(21), [(ART["Z309"], 60)], note="Firmenpräsente, Rechnung bitte per Mail")
    kept = order(jan(11), [(ART["T101"], 2), (ART["Z307"], 2)], note="Geschenkverpackung bitte stornieren, Bestellung bleibt")
    double = order(jan(13), [(ART["T108"], 2), (ART["T109"], 4), (ART["Z305"], 1)])
    orders.sort(key=lambda o: (o["date"], o["n"]))
    no = 104412
    for o in orders:
        o["no"], no = no, no + 1
    text = io.StringIO()
    w = csv.writer(text, lineterminator="\n")
    w.writerow(["Order No", "Order Date", "Status", "SKU", "Product", "Qty", "Item Price", "Line Total (incl. VAT)", "VAT", "Customer Note"])
    r, march = 1, []
    for o, again in [(o, False) for o in orders] + [(double, True)]:
        rows = []
        for i, (a, q) in enumerate(o["lines"]):
            r, gross = r + 1, a["price"] * q
            n = net(gross, a)
            w.writerow([o["no"], o["date"].strftime("%m/%d/%Y"), o["status"], a["sku"], a["name"], q, a["price"], gross, gross - n, o["note"] if i == 0 else ""])
            rows.append(r)
            march.append(dict(o=o, again=again, row=r, gross=gross, net=n, date=o["date"]))
            if not again and o not in early + late + gone:
                book("Onlineshop", a, n)
        o["again" if again else "rows"] = rows
    (OUT / WEB).write_text(text.getvalue(), encoding="utf-8", newline="")
    touch(WEB, dt.datetime(2027, 2, 1, 17, 20))
    good = [x for x in march if not x["again"] and x["o"] not in gone]
    inside = [x for x in good if x["o"] not in early + late]
    month = lambda d: (d.year, d.day if d.day <= 12 else d.month)                                       # month if read day-first
    value = lambda o: sum(x["net"] for x in march if x["o"] is o and not x["again"])
    rows_of = lambda some: [r for o in sorted(some, key=lambda o: o["no"]) for r in o["rows"]]
    plant("date_format", WEB, None, [], ["B1"], "column", sum(x["net"] for x in good if month(x["date"]) == (2027, 1)) - sum(x["net"] for x in inside), "total", False,
          "The dates are in US order (month/day/year). Read day-first, the orders of 2 to 12 January fall into other months, and the order of 1 February turns into 2 January.")
    plant("gross_net", WEB, None, [], ["H1"], "column", sum(x["gross"] - x["net"] for x in inside), "total", False,
          "The line total includes VAT; net revenue is the line total minus the column VAT.")
    plant("cancelled", WEB, None, rows_of(gone), [f"C{r}" for r in rows_of(gone)], "rows", sum(value(o) for o in gone), "total", False,
          "Orders with the status 'cancelled' or 'refunded' still show amounts, but nothing was earned with them.")
    plant("duplicate", WEB, None, double["rows"] + double["again"], [f"A{r}" for r in double["rows"] + double["again"]], "rows", value(double), "total", False,
          f"Order {double['no']} was exported twice, once in its place and once again at the end of the file; it counts once.")
    plant("other_month", WEB, None, rows_of(early + late), [f"B{r}" for r in rows_of(early + late)], "rows", sum(value(o) for o in early + late), "total", False,
          "The export starts on 31 December 2026 and ends on 1 February 2027; these orders do not belong to January.")
    trap(WEB, None, rows_of(twins), "Two orders on the same day for the same gift box, but with two order numbers and a note that the second one is for the sister; both count.")
    trap(WEB, None, big["rows"], "60 gift boxes in one order are far more than usual, but quantity x price fits and the note says that they are company presents.")
    popular = {}
    for o in orders:
        for (a, q), r in zip(o["lines"], o["rows"]):
            if o not in gone + twins:
                popular.setdefault((o["date"], a["sku"], q), []).append(r)
    (alike,) = [v for v in popular.values() if len(v) > 1]
    trap(WEB, None, alike, f"{len(alike)} different orders of the same day each contain one pack of the most popular tea; apart from the order number the rows look the same, but all of them count.")
    trap(WEB, None, kept["rows"], "The note contains 'stornieren' (cancel), but only the gift wrapping is cancelled; the order counts.")


# ---------------------------------------------------------------- shops: one workbook, several sheets, gross amounts with two VAT rates
def shops():
    wb = Workbook()
    over = wb.active
    over.title = "Übersicht"

    def sheet(title, head, stand, qty, text=False, fill="FFF2CC"):
        ws = wb.create_sheet(title)
        ws["A1"], ws["A2"] = head, f"Stand {stand}, Umsätze brutto lt. Kasse"
        ws["A1"].font, ws["A2"].font = Font(bold=True, size=13), Font(size=9, italic=True)
        ws.merge_cells("A1:E1")
        table(ws, 4, ["Art.-Nr.", "Artikel", "Menge", "Umsatz", "MwSt."], [10, 32, 9, 15, 8], fill)
        out = []
        for i, (a, q) in enumerate(zip(ART.values(), qty)):
            gross = a["price"] * q
            as_text = text and gross >= 1000
            ws.append([a["sku"], a["name"], q, f"{de(gross)} €" if as_text else float(gross), float(a["vat"])])
            ws.cell(5 + i, 4).number_format, ws.cell(5 + i, 5).number_format = "#,##0.00", "0%"
            if as_text:
                ws.cell(5 + i, 4).alignment = Alignment(horizontal="right")
            out.append(dict(a=a, row=5 + i, gross=gross, net=net(gross, a), text=as_text))
        ws.freeze_panes = "A5"
        return out

    many = lambda f: [max(2, round(a["pop"] * f * rnd.uniform(.75, 1.3) * (1 if a["price"] < 20 else 1.1))) for a in ART.values()]
    lq, bq = many(12.5), many(13.5)
    lue = sheet("Lüneburg", "Filiale Lüneburg – Abverkauf Januar 2027", "01.02.2027", lq)
    bam = sheet("Bamberg", "Filiale Bamberg – Abverkauf Januar 2027", "01.02.2027", bq, text=True)
    old = sheet("Bamberg (2)", "Filiale Bamberg – Abverkauf Januar 2027", "28.01.2027", [max(1, q - rnd.randint(max(1, q // 14), max(1, q // 7))) for q in bq])
    dec = sheet("Dez", "Filiale Lüneburg – Abverkauf Dezember 2026", "04.01.2027", many(19))
    wb["Dez"].sheet_state = "hidden"
    s = lambda rows, k="net": sum(x[k] for x in rows)
    december = report([x["net"] for x in dec])
    over["A1"], over["A2"] = "Filialen Januar 2027", "netto, EUR"
    over["A1"].font = Font(bold=True, size=14)
    table(over, 4, ["Filiale", "Stand", "Kassenbons", "Umsatz netto", "Dez 26 netto"], [18, 14, 13, 16, 16], "FFF2CC")
    over.append(["Lüneburg", dt.date(2027, 2, 1), 512, float(s(lue)), float(december["Lüneburg"])])
    over.append(["Bamberg", dt.date(2027, 1, 28), 437, float(s(old)), float(december["Bamberg"])])
    over.append(["Summe", None, "=SUM(C5:C6)", "=SUM(D5:D6)", "=SUM(E5:E6)"])
    for r in (5, 6, 7):
        over.cell(r, 2).number_format = "DD.MM.YYYY"
        over.cell(r, 4).number_format = over.cell(r, 5).number_format = "#,##0.00"
    for c in over[7]:
        c.font, c.border = Font(bold=True), Border(top=Side(style="thin"))
    for unit, rows in (("Lüneburg", lue), ("Bamberg", bam)):
        for x in rows:
            book(unit, x["a"], x["net"])
    text = [x for x in bam if x["text"]]
    plant("total_row", SHOPS, "Übersicht", [5, 6, 7], ["D5", "D6", "D7"], "sheet", s(lue) + s(old), "total", False,
          "The first sheet only sums up the shop sheets and must not be added to them (effect: its two shop rows counted again); its figure for Bamberg is still the one of 28 January and does not match the sheet Bamberg.")
    plant("old_version", SHOPS, "Bamberg (2)", [], [], "sheet", s(old), "total", False,
          "The sheet 'Bamberg (2)' is an older state of the sheet 'Bamberg' (Stand 28.01. instead of 01.02.2027, every article with fewer pieces); only 'Bamberg' counts.")
    plant("hidden", SHOPS, "Dez", [], [], "sheet", s(dec), "total", False,
          "A hidden sheet holds the December sales of the Lüneburg shop; it does not belong to January.")
    plant("gross_net", SHOPS, None, [], ["D4"], "file", s(lue, "gross") + s(bam, "gross") - s(lue) - s(bam), "total", False,
          "The shop sheets show amounts with VAT ('Umsätze brutto lt. Kasse'); 7 % or 19 % have to be taken out, as the last column says.")
    plant("number_format", SHOPS, "Bamberg", [x["row"] for x in text], [f"D{x['row']}" for x in text], "rows", -s(text), "total", False,
          "In the sheet Bamberg the amounts of 1,000 and more are text with a euro sign, in the style 1.204,50 €.")
    trap(SHOPS, "Lüneburg", [x["row"] for x in lue if x["a"]["name"].startswith("Earl Grey")], "Earl Grey and Earl Grey Bio are two different articles with their own numbers and prices.")
    return (wb, SHOPS, "Svenja Tiedemann", "Svenja Tiedemann", dt.datetime(2026, 12, 2, 9, 0), dt.datetime(2027, 2, 2, 8, 41)), december


# ---------------------------------------------------------------- report of the previous month: articles x channels
def report(lueneburg):
    global december_book
    goal = {"Onlineshop": 4934.62, "Bamberg": 27481.37, "Großhandel": 9463.95, "Marktplatz": 5719.28, "Dänemark": 9868.44, "Österreich": 8342.71}
    cols = {}
    for u, g in goal.items():
        w = [a["pop"] * float(a["price"]) * rnd.uniform(.6, 1.5) for a in ART.values()]
        cols[u] = [cent(g * x / sum(w)) for x in w]
    cols = {u: cols.get(u, lueneburg) for u in ["Onlineshop", "Lüneburg", "Bamberg", "Großhandel", "Marktplatz", "Dänemark", "Österreich"]}
    wb = Workbook()
    ws = wb.active
    ws.title = "Dez 2026"
    ws["A1"], ws["A2"] = "Osterhagen Teekontor – Umsatz Dezember 2026", "nach Artikel und Kanal, netto in EUR"
    ws["A1"].font = Font(bold=True, size=14, color="385723")
    ws.merge_cells("A1:I1")
    table(ws, 4, ["Artikel", *cols, "Gesamt"], [32, *[13] * 7, 14], "385723", "FFFFFF")
    for i, a in enumerate(ART.values()):
        ws.append([a["name"], *[float(v[i]) for v in cols.values()], f"=SUM(B{5 + i}:H{5 + i})"])
    end = 5 + len(ART)
    ws.append(["Summe", *[f"=SUM({c}5:{c}{end - 1})" for c in "BCDEFGHI"]])
    for row in ws.iter_rows(min_row=5, max_row=end):
        for c in row[1:]:
            c.number_format = "#,##0.00"
        if row[0].row == end:
            for c in row:
                c.font, c.border = Font(bold=True), Border(top=Side(style="thin"), bottom=Side(style="double"))
    ws.freeze_panes = "B5"
    december_book = wb, DEC, "Ingmar Falkenried", "Ingmar Falkenried", dt.datetime(2026, 2, 3, 10, 0), dt.datetime(2027, 1, 11, 13, 27)
    return {u: sum(v) for u, v in cols.items()}


# ---------------------------------------------------------------- wholesale: CSV with semicolons, Windows-1252, short article names
def wholesale():
    shops = ["Café Ahrendsen", "Feinkost Lüttmann", "Teestube Hinnerksen", "Hofladen Barkholz", "Hotel Haus Wieldorn", "Naturkost Tilgner", "Bäckerei Sörensen", "Kaufhaus Brügge & Söhne"]
    work = [dt.date(2027, 1, d) for d in range(4, 30) if dt.date(2027, 1, d).weekday() < 5]
    price = {s: cent(a["price"] / (1 + a["vat"]) * D("0.62")) for s, a in ART.items()}
    price["T101"] = D("6.45")
    bills, used = [], set()
    for d in sorted(rnd.choices(work, k=19)):
        who = rnd.choice(shops)
        lines = [dict(a=a, q=rnd.choice([6, 12, 12, 18, 24, 36]) if a["price"] < 20 else rnd.randint(2, 8), note="") for a in pick(rnd.randint(2, 4))]
        lines = [x for x in lines if (who, x["a"]["sku"], x["q"]) not in used]
        used |= {(who, x["a"]["sku"], x["q"]) for x in lines}
        if lines:
            lines[0]["note"] = rnd.choice(["Abholung", "Lieferung mit Spedition", "Bestellung telefonisch", "", "", ""])
            bills.append(dict(date=d, who=who, lines=lines))
    line = lambda s, q, note="", **k: dict(a=ART[s], q=q, note=note, **k)
    extra = lambda d, who, *lines: bills.append(dict(date=dt.date(2027, 1, d), who=who, lines=list(lines))) or lines
    back = [extra(12, "Kaufhaus Brügge & Söhne", line("Z305", -4, "Retoure, Dosen verbeult"))[0], extra(20, "Naturkost Tilgner", line("T110", -12, "Retoure, falsch geliefert"))[0],
            extra(27, "Feinkost Lüttmann", line("K203", -6, "Retoure Glasbruch"))[0]]
    typo = extra(15, "Hotel Haus Wieldorn", line("T101", 48))[0]
    lent = extra(22, "Kaufhaus Brügge & Söhne", line("Z309", 20, "Kommissionsware, Berechnung erst nach Verkauf"), line("Z310", 10, "Kommissionsware, Berechnung erst nach Verkauf"))
    free = extra(19, "Hofladen Barkholz", line("T112", 3, "Muster ohne Berechnung", free=True), line("T108", 3, "Muster ohne Berechnung", free=True))
    pair = extra(7, "Teestube Hinnerksen", line("T105", 24, "Lieferung alle zwei Wochen")) + extra(21, "Teestube Hinnerksen", line("T105", 24, "Lieferung alle zwei Wochen"))
    winter = extra(6, "Feinkost Lüttmann", line("Z310", 4, short="GB Winter")) + extra(13, "Café Ahrendsen", line("Z310", 2, short="GB Winter"))
    bills.sort(key=lambda b: b["date"])
    text, r = io.StringIO(), 1
    w = csv.writer(text, delimiter=";", lineterminator="\r\n")
    w.writerow(["Rechnung", "Datum", "Kunde", "Artikel", "Menge", "EP netto €", "Betrag netto €", "Bemerkung"])
    minus = lambda s, neg: s + "-" if neg else s
    no, short = 18, []
    for b in bills:
        for x in b["lines"]:
            r += 1
            p = D(0) if x.get("free") else price[x["a"]["sku"]]
            x["row"], x["net"] = r, p * x["q"]
            shown = D("390.60") if x is typo else x["net"]
            name = x.get("short", x["a"]["short"])
            w.writerow([f"GH27-{no:04d}", b["date"].strftime("%d.%m.%Y"), b["who"], name, minus(str(abs(x["q"])), x["q"] < 0), de(p), minus(de(abs(shown)), shown < 0), x["note"]])
            if x not in lent:
                book("Großhandel", x["a"], x["net"], name)
        no += rnd.choice([1, 1, 2])
    (OUT / GH).write_bytes(text.getvalue().encode("cp1252"))
    touch(GH, dt.datetime(2027, 2, 1, 7, 55))
    plant("number_format", GH, None, [x["row"] for x in back], [f"G{x['row']}" for x in back], "rows", -sum(x["net"] for x in back), "total", False,
          "The amounts of three returns have the minus sign at the end (41,40-); if they are not understood the returns are missing.")
    plant("typo_amount", GH, None, [typo["row"]], [f"G{typo['row']}"], "rows", D("390.60") - typo["net"], "total", False,
          "48 pieces at 6.45 are 309.60, but 390.60 was typed; two digits are swapped.")
    plant("text_note", GH, None, [x["row"] for x in lent], [f"H{x['row']}" for x in lent], "rows", sum(x["net"] for x in lent), "total", False,
          "The remark says that these gift boxes are goods on consignment which are billed only after the shop has sold them; they are not revenue of January.")
    plant("name_variant", GH, None, [], ["D1"], "column", 0, "split", False,
          "The wholesale program uses short article names (Darj. FF 100g, TK Guss 0,8l, Stövchen VA, KT Abendruhe ...; 'Earl Grey kbA' is the organic one); they are the same articles as in the other files.")
    plant("name_variant", GH, None, [x["row"] for x in winter], [f"D{x['row']}" for x in winter], "rows", 0, "split", True,
          "'GB Winter' is the large gift box (Geschenkbox groß) under the name of the winter offer; no file says so, only the person in charge knows it. The total stays the same.")
    trap(GH, None, [x["row"] for x in free], "Samples free of charge: zero is right, nothing is missing.")
    trap(GH, None, [x["row"] for x in pair], "The tea room gets the same delivery every two weeks: same article, quantity and amount, but two invoices and two dates; both count.")


# ---------------------------------------------------------------- marketplace: two-line header with abbreviations
def marketplace():
    tab = "Abrechnung"
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"], ws["A2"] = "Marktplatz – Abrechnung Verkäuferkonto Osterhagen", "Zeitraum 01.01.2027 – 31.01.2027, EUR"
    ws["A1"].font = Font(name="Arial", bold=True, size=11)
    ws.merge_cells("A1:F1")
    table(ws, 4, ["Art.-", "Bezeichnung", "Verk.", "Erl.", "Geb.", "Ausz."], [9, 32, 9, 13, 12, 13], "D0CECE", font="Arial", size=9)
    table(ws, 5, ["Nr.", None, "Stk.", "o. USt.", None, None], [9, 32, 9, 13, 12, 13], "D0CECE", font="Arial", size=9)
    paid, earned = D(0), D(0)
    for i, a in enumerate(x for x in ART.values() if x["sku"] not in ("T109", "K201")):
        r = 6 + i
        q = -1 if a["sku"] == "Z303" else max(1, round(a["pop"] * rnd.uniform(1.6, 3.4)))
        n = cent(a["price"] * D("1.06") / (1 + a["vat"])) * q
        fee = cent(n * D("0.15"))
        ws.append([a["sku"], a["name"], q, float(n), float(fee), float(n - fee)])
        if a["sku"] == "Z303":
            minus = r
        for c in range(1, 7):
            ws.cell(r, c).font = Font(name="Arial", size=9)
            if c > 3:
                ws.cell(r, c).number_format = "#,##0.00"
        book("Marktplatz", a, n)
        paid, earned = paid + n - fee, earned + n
    ws.cell(r + 2, 1, "Geb. = Verkaufsgebühren, werden vom Marktplatz einbehalten").font = Font(name="Arial", size=8)
    ws.cell(r + 3, 1, "Ausz. = Überweisung am 03.02.2027").font = Font(name="Arial", size=8)
    plant("header", MP, tab, [], ["D4", "D5", "F4"], "column", paid - earned, "total", False,
          "Two-line header with abbreviations: 'Erl. o. USt.' is the revenue without VAT; 'Ausz.' is only the payout after the fees and would be too low.")
    trap(MP, tab, [minus], "One tea warmer more came back than was sold; the negative amount is right.")
    return wb, MP, "Ole Brinkama", "Ole Brinkama", dt.datetime(2027, 2, 3, 9, 14), dt.datetime(2027, 2, 3, 9, 52)


# ---------------------------------------------------------------- Denmark: crowns, English names, returns in a block of their own
def denmark():
    tab = "January"
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"], ws["A2"] = "Osterhagen DK ApS – sales by product, January 2027", "DKK, excl. moms (VAT)"
    ws["A1"].font = Font(bold=True, size=13, color="C00000")
    ws.merge_cells("A1:C1")
    table(ws, 4, ["Product", "Units", "Net sales"], [34, 9, 14], "F8CBAD")
    sold, r, eur = {}, 5, []
    for a in ART.values():
        q = max(2, round(a["pop"] * rnd.uniform(2.6, 5.2)))
        p = (a["price"] / (1 + a["vat"]) * D("8.1")).quantize(D("0.5"))
        while (p * q * DKK * 100) % 1 == D("0.5"):
            q += 1
        sold[a["sku"]] = p, q
        ws.append([a["dk"], q, float(p * q)])
        eur.append((p * q, convert(p * q, DKK)))
        book("Dänemark", a, eur[-1][1], a["dk"])
        r += 1
    ws.cell(r + 1, 1, "Returns (refunded to customers)").font = Font(bold=True)
    r, back = r + 2, []
    for s, q in (("T104", 2), ("Z302", 1), ("Z307", 3), ("Z309", 2)):
        amount = sold[s][0] * q
        for c, v in enumerate((ART[s]["dk"], q, float(amount)), 1):
            ws.cell(r, c, v)
        eur.append((-amount, -convert(amount, DKK)))
        back.append((r, convert(amount, DKK)))
        book("Dänemark", ART[s], -back[-1][1], ART[s]["dk"])
        r += 1
    for row in ws.iter_rows(min_row=5, min_col=3, max_col=3):
        row[0].number_format = "#,##0.00"
    ws.cell(r + 1, 1, "Prepared by Freja Lyngholm, 2 Feb 2027").font = Font(size=9, italic=True)
    plant("currency", DK, tab, [], ["C4"], "column", sum(a - e for a, e in eur), "total", True,
          "The Danish figures are in crowns; the rate (1 DKK = 0.1339 EUR) is only known to the person in charge.")
    plant("sign", DK, tab, [x for x, _ in back], [f"C{x}" for x, _ in back], "rows", 2 * sum(e for _, e in back), "total", False,
          "The rows below the heading 'Returns (refunded to customers)' are positive numbers but have to be deducted.")
    plant("name_variant", DK, tab, [], ["A4"], "column", 0, "split", False,
          "The article names are English (East Frisian blend = Ostfriesenmischung, Rock sugar = Kandis, Tea warmer = Stövchen ...); they are the same articles as in the German files.")
    return wb, DK, "Freja Lyngholm", "Freja Lyngholm", dt.datetime(2027, 2, 2, 8, 5), dt.datetime(2027, 2, 2, 10, 36)


OUT.mkdir(exist_ok=True)
for f in OUT.iterdir():
    f.unlink()
webshop()
branch, december = shops()
wholesale()
finish([branch, december_book, marketplace(), denmark()])
plant("missing_file", None, None, [], [], "file", 0, "nothing", False,
      "Österreich is in the December report but has not sent anything for January; the total is without Österreich and the comparison must leave it out of December as well.")
for i, p in enumerate(planted, 1):
    p["id"] = f"p{i:02d}"
for i, t in enumerate(traps, 1):
    t["id"] = f"t{i:02d}"
key = dict(month="2027-01", measure="revenue", currency="EUR", party_type="product", total=float(sum(units.values())),
           units={u: float(v) for u, v in units.items()}, parties={p: float(parties[p]) for p in sorted(parties)},
           aliases={p: sorted(v) for p, v in sorted(aliases.items())},
           unit_aliases={"Onlineshop": ["webshop"], "Lüneburg": ["Filiale Lüneburg"], "Bamberg": ["Filiale Bamberg"], "Großhandel": ["GH"], "Dänemark": ["DK", "Osterhagen DK", "Osterhagen DK ApS"]},
           expected_units=[*UNITS, "Österreich"], missing_units=["Österreich"],
           previous=dict(month="2026-12", total=float(sum(december.values())), units={u: float(v) for u, v in december.items()},
                         like_for_like_total=float(sum(v for u, v in december.items() if u != "Österreich"))),
           rates={"DKK": float(DKK)}, planted=planted, traps=traps)
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("set-18:", len(list(OUT.iterdir())), "files,", len(planted), "problems,", len(traps), "traps")
