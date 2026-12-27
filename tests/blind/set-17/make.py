#!/usr/bin/env python3
"""Creates files/ and key.json of set-17. Deterministic: same seed, same files. Needs openpyxl and LibreOffice."""
import csv, datetime as dt, io, json, os, random, subprocess, tempfile, zipfile
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
rnd = random.Random(1703)
CZK, USD, VAT = D("0.0412"), D("0.8614"), D("1.19")
OVA, DAY, LUE, SSC, RND, LOG = ("Ostrava cost report 2026.xlsx", "dayton_ap_detail_feb_mar.csv", "Buchungsjournal Werk Lüdenscheid 03-2026.xlsx",
                                "SSC Cost Overview Q1.xlsx", "F&E KST-Bericht März.xlsx", "Logistik_Kosten_Mrz26.xlsx")
UNITS = ["Lüdenscheid", "Ostrava", "Dayton", "R&D", "Shared Services", "Logistics"]

# ---------------------------------------------------------------- helpers
CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>{}</dc:creator><cp:lastModifiedBy>{}</cp:lastModifiedBy>'
        '<dcterms:created xsi:type="dcterms:W3CDTF">{}Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{}Z</dcterms:modified></cp:coreProperties>')
APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
       '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')


def cent(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def tie(x, factor):
    """True if x * factor lies exactly between two cents, so that the result would depend on the way of rounding."""
    return abs(abs(x * factor) * 100 % 1 - D("0.5")) < D("0.00001")


def convert(x, factor):
    assert not tie(x, factor), (x, factor)
    return cent(x * factor)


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


units, parties, aliases, before = {u: D(0) for u in UNITS}, {}, {}, {u: D(0) for u in UNITS}
planted, traps = [], []

# cost types: the English name is the group standard, the German files use the German list
GERMAN = {"Energy": "Energie", "Maintenance": "Instandhaltung", "Temporary staff": "Leiharbeit", "Freight": "Frachten", "Packaging": "Verpackung",
          "IT and software": "IT und Software", "Travel": "Reisekosten", "Rent": "Miete Gebäude", "Equipment hire": "Mietgeräte", "Insurance": "Versicherungen",
          "Consulting": "Beratung", "Training": "Schulungen", "Waste disposal": "Entsorgung", "Consumables": "Betriebsstoffe", "Tools": "Werkzeuge",
          "Testing and certification": "Prüfung und Zulassung", "Cleaning and security": "Reinigung und Bewachung"}
ENGLISH = {g: e for e, g in GERMAN.items()} | {"Staplermiete": "Equipment hire", "Lagermiete": "Rent"}


def book(unit, shown, amount, feb=None):
    """Counts an amount of March (and one of February for the comparison) under the English cost type."""
    canon = ENGLISH.get(shown, shown)
    assert canon in GERMAN
    units[unit] += amount
    parties[canon] = parties.get(canon, D(0)) + amount
    before[unit] += feb or 0
    if shown != canon:
        aliases.setdefault(canon, set()).add(shown)


def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    planted.append(dict(id="", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                        effect_on_total=float(effect), changes=changes, needs_human=human, what=what))


def trap(file, sheet, rows, what):
    traps.append(dict(id="", file=file, sheet=sheet, rows=rows, what=what))


# ---------------------------------------------------------------- Ostrava: months as columns, Czech crowns
def ostrava():
    tab = "Costs 2026"
    areas = {"Machining": [("Energy", 412600), ("Maintenance", 186400), ("Tools", 241900), ("Consumables", 96215), ("Temporary staff", 158000),
                           ("Waste disposal", 31400), ("Equipment hire", 44800), ("Testing and certification", 22600)],
             "Assembly": [("Energy", 118700), ("Maintenance", 64300), ("Packaging", 138640), ("Consumables", 52900), ("Temporary staff", 204500),
                          ("Freight", 171300), ("Training", 18900), ("Tools", 36700)],
             "Site and admin": [("Rent", 265000), ("Insurance", 47500), ("IT and software", 88900), ("Travel", D("21870.50")), ("Consulting", 75000),
                                ("Cleaning and security", 56400), ("Energy", 39800), ("Waste disposal", 12700)]}
    text = {("Machining", "Consumables"), ("Assembly", "Packaging"), ("Site and admin", "Travel")}
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"], ws["A2"] = "Keldrick Ostrava s.r.o. – operating costs 2026", "in CZK, without VAT, without payroll and raw material"
    ws["A1"].font = Font(bold=True, size=14)
    ws.merge_cells("A1:F1")
    months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
    table(ws, 4, ["Area", "Cost type", *months, "YTD"], [16, 26, *[13] * 12, 15], "DDEBF7")
    r, sums, stored, lines, texts = 5, [], [], [], []
    for area, items in areas.items():
        first = r
        shown = D(0)
        for kind, mar in items:
            mar = D(mar)
            fix = kind in ("Rent", "Insurance")
            jan, feb = (mar if fix else D(round(float(mar) * rnd.uniform(.93, 1.06) / 10) * 10) for _ in range(2))
            cell = float(mar) if mar % 1 else int(mar)
            if (area, kind) in text:
                cell = f"{mar:,.2f}".replace(",", "\u00a0").replace(".", ",")
                texts.append((r, mar))
            elif (area, kind) == ("Machining", "Energy"):
                typo, cell = r, int(mar) * 10
            shown += D(cell) if not isinstance(cell, str) else 0
            ws.append([area, kind, int(jan), int(feb), cell, *[None] * 9, f"=SUM(C{r}:N{r})"])
            lines.append((r, mar, convert(mar, CZK)))
            book("Ostrava", kind, convert(mar, CZK), convert(feb, CZK))
            r += 1
        ws.append([f"Total {area}", None, *[f"=SUM({L(c)}{first}:{L(c)}{r - 1})" for c in range(3, 16)]])
        sums.append(r)
        stored.append(shown)
        r += 1
    ws.append(["Total plant", None, *["=" + "+".join(f"{L(c)}{s}" for s in sums) for c in range(3, 16)]])
    sums.append(r)
    stored.append(sum(stored))
    for row in ws.iter_rows(min_row=5, max_row=r):
        for c in row[2:]:
            c.number_format = "#,##0"
        if row[0].row in sums:
            for c in row:
                c.font, c.border, c.fill = Font(bold=True), Border(top=Side(style="thin")), PatternFill("solid", fgColor="F2F2F2")
    ws.freeze_panes = "C5"
    ws.cell(r + 2, 1, "Prepared by J. Havlová, 2 April 2026").font = Font(italic=True, size=9)
    plant("currency", OVA, tab, [], ["E4"], "column", sum(a - e for _, a, e in lines), "total", True,
          "The Ostrava figures are in Czech crowns; the rate (1 CZK = 0.0412 EUR) is only known to the person in charge.")
    plant("total_row", OVA, tab, sums, [f"E{s}" for s in sums], "rows", sum(convert(x, CZK) for x in stored), "total", False,
          "Totals per area and for the plant stand between the cost lines; they repeat the lines and must not be added.")
    plant("number_format", OVA, tab, [x for x, _ in texts], [f"E{x}" for x, _ in texts], "rows", -sum(convert(m, CZK) for _, m in texts), "total", False,
          "Three March amounts are text in Czech style (blank as thousands separator, decimal comma), so the file's own sums miss them as well.")
    plant("typo_amount", OVA, tab, [typo], [f"E{typo}"], "rows", convert(D(4126000), CZK) - convert(D(412600), CZK), "total", True,
          "Energy for machining in March is 4,126,000 CZK, ten times the level of January and February; there is one zero too many, the right figure is 412,600 CZK.")
    return wb, OVA, "Jitka Havlová", "Jitka Havlová", dt.datetime(2026, 1, 12, 8, 2), dt.datetime(2026, 4, 2, 11, 25)


# ---------------------------------------------------------------- Dayton: export of two months, US dates, US dollars
def dayton():
    odd = [("Maintenance", "Dunmore Mechanical Services", "DM", {"Press line repair": 94, "Compressor service": 94, "Conveyor belt splice": 94, "HVAC filter change": 94}, (3, 22), 4),
           ("Freight", "Tri-Ridge Freight Lines", "TR", dict.fromkeys(["LTL Toledo", "LTL Louisville", "Expedite to customer dock", "Truckload Columbus"], (180, 1450)), (1, 1), 5),
           ("Packaging", "Redfern Packaging Corp.", "RP", {"Cartons 16x12x8": "4.30", "Stretch wrap, case": "46.80", "Foam corners, box": "19.25"}, (12, 60), 4),
           ("Travel", "Employee expense report", "EXP", dict.fromkeys(["Mileage, customer visit", "Hotel, supplier audit", "Airfare, group meeting"], (85, 940)), (1, 1), 3),
           ("Equipment hire", "Fulmer Equipment Rental", "FE", {"Scissor lift, per day": 96, "Forklift, per day": 118, "Welder, per day": 64}, (2, 9), 2),
           ("Consulting", "Oakhurst Advisory Group", "OA", {"Safety audit preparation": 145, "Process study": 145}, (4, 16), 1),
           ("Training", "Marlowe Safety Training", "MS", {"Forklift operator class": 189, "First aid class": 112}, (3, 8), 1),
           ("Consumables", "Harlan Industrial Supply", "HIS", {"Cutting fluid, 5 gal": "64.75", "Nitrile gloves, case": "38.40", "Shop towels, box": "22.15", "Hydraulic oil, drum": "186.00"}, (3, 24), 6),
           ("Tools", "Penfield Tool Works", "PT", {"Carbide inserts": "14.90", "End mills": "32.50", "Deburring wheels": "11.75", "Drill set": "58.00"}, (6, 48), 6),
           ("Testing and certification", "Wexler Calibration Labs", "WX", {"Gauge calibration": "55.00", "Pressure test": "121.00"}, (3, 12), 2)]
    rows, seq, amounts = [], {}, set()

    def add(date, kind, vendor, prefix, text, qty, price, amount=None):
        price = cent(price)
        while amount is None and tie(cent(price * qty), USD):
            price, qty = (price + D("0.01"), 1) if qty == 1 else (price, qty + 1)
        rows.append(dict(date=date, kind=kind, vendor=vendor, prefix=prefix, text=text, qty=qty, price=price,
                         usd=amount if amount is not None else cent(price * qty), order=len(rows)))
        amounts.add((vendor, rows[-1]["usd"]))
        return rows[-1]

    for m, n in ((2, 19), (3, 31)):
        name, work = ("Feb", "Mar")[m - 2], [d for d in (dt.date(2026, m, x) for x in range(1, 32 if m == 3 else 29)) if d.weekday() < 5 and d != dt.date(2026, 2, 16)]
        add(work[0], "Rent", "Larkmoor Properties LLC", "LP", f"Building rent {name}", 1, 9800)
        add(work[1], "Insurance", "Fairhaven Insurance Brokers", "FI", "Property policy, monthly installment", 1, 1640)
        add(work[3], "IT and software", "Cobalt Ridge Software", "CR", "Shop floor system support, monthly", 1, 1150)
        add(work[9], "Energy", "Millrace Power Co.", "MP", f"Electric service {name}", 1, (D("6218.44"), D("5904.17"))[m - 2])
        add(work[12], "Energy", "Harbison Gas Supply", "HG", f"Natural gas {name}", 1, (D("3187.90"), D("2462.35"))[m - 2])
        for d in [x for x in work if x.weekday() == 4]:
            add(d, "Temporary staff", "Ashgrove Staffing", "AS", f"Assemblers, week {d.isocalendar()[1]:02d}", rnd.randrange(96, 200, 8), D("27.40"))
            add(d, "Cleaning and security", "Bexton Janitorial", "BJ", "Night cleaning, weekly", 1, 620)
        for d in [x for x in work if x.weekday() == 0 and x != dt.date(2026, 3, 16)]:
            add(d, "Waste disposal", "Corbin Waste Services", "C", "Dumpster pickup, Dock A", 1, 285)
        todo = len(rows) + n
        while len(rows) < todo:
            kind, vendor, prefix, texts, qty, _ = rnd.choices(odd, [x[5] for x in odd])[0]
            text = rnd.choice(list(texts))
            q, price = rnd.randint(*qty), texts[text]
            price = round(rnd.uniform(*price), 2) if isinstance(price, tuple) else D(price)
            if not {(vendor, cent(price * k) if isinstance(price, D) else None) for k in (q, q + 1)} & amounts:         # no accidental twins
                add(rnd.choice(work), kind, vendor, prefix, text, q, price)
    mar = lambda d: dt.date(2026, 3, d)
    assert ("Harlan Industrial Supply", D("1165.50")) not in amounts
    twins = [add(mar(16), "Waste disposal", "Corbin Waste Services", "C", f"Dumpster pickup, Dock {x}", 1, 285) for x in "AB"]
    station = add(mar(11), "Equipment hire", "Fulmer Equipment Rental", "FE", "Total station rental, floor survey, per day", 2, 145)
    first = add(mar(10), "Consumables", "Harlan Industrial Supply", "HIS", "Cutting fluid, 5 gal", 18, D("64.75"))
    again = add(mar(24), "Consumables", "Harlan Industrial Supply", "HIS", "Cutting fluid, 5 gal", 18, D("64.75"))
    credit = add(mar(19), "Packaging", "Redfern Packaging Corp.", "RP", "Credit memo, returned cartons", 96, D("4.30"), amount=D("-412.80"))
    rows.sort(key=lambda x: (x["date"], x["order"]))
    for x in rows:                                                                       # vendor invoice numbers rise with the date
        seq[x["prefix"]] = seq.get(x["prefix"], rnd.randint(18200, 24900)) + rnd.randint(1, 9)
        x["inv"] = first["inv"] if x is again else f"{x['prefix']}-{seq[x['prefix']]}"
    text, doc = io.StringIO(), 5100231
    w = csv.writer(text, lineterminator="\n")
    w.writerow(["Post Date", "Doc No", "Vendor", "Vendor Inv", "Cost Type", "Description", "Qty", "Unit Price", "Amount USD"])
    for i, x in enumerate(rows):
        x["row"], x["eur"] = i + 2, convert(x["usd"], USD)
        a = f"{abs(x['usd']):,.2f}"
        w.writerow([x["date"].strftime("%m/%d/%Y"), doc, x["vendor"], x["inv"], x["kind"], x["text"], x["qty"], f"{x['price']:,.2f}", f"({a})" if x["usd"] < 0 else a])
        doc += rnd.choice([1, 1, 2, 3])
        if x["date"].month == 2:
            before["Dayton"] += x["eur"]
        elif x is not again:
            book("Dayton", x["kind"], x["eur"])
    (OUT / DAY).write_text(text.getvalue(), encoding="utf-8", newline="")
    touch(DAY, dt.datetime(2026, 4, 1, 19, 42))
    march = [x for x in rows if x["date"].month == 3 and x is not again]
    feb = [x for x in rows if x["date"].month == 2]
    swapped = lambda x: x["date"].day if x["date"].day <= 12 else x["date"].month                       # month if read day-first
    lost, won = sum(x["eur"] for x in march if swapped(x) != 3), sum(x["eur"] for x in feb if swapped(x) == 3)
    plant("currency", DAY, None, [], ["I1"], "column", sum(x["usd"] - x["eur"] for x in march), "total", True,
          "The Dayton amounts are in US dollars; the rate (1 USD = 0.8614 EUR) is only known to the person in charge.")
    plant("date_format", DAY, None, [], ["A1"], "column", won - lost, "total", False,
          "The dates are in US order (month/day/year). Read day-first, all March rows up to the 12th except the 3rd fall into other months, and the rows of 3 February turn into 2 March.")
    plant("other_month", DAY, None, [x["row"] for x in feb], [f"A{x['row']}" for x in feb], "rows", sum(x["eur"] for x in feb), "total", False,
          "The export covers February and March; the February rows must not be counted in March (they are the figure for the comparison).")
    plant("duplicate", DAY, None, [first["row"], again["row"]], [f"D{first['row']}", f"D{again['row']}"], "rows", again["eur"], "total", False,
          f"Vendor invoice {first['inv']} was posted twice, on 10 and on 24 March, under two document numbers; it counts once.")
    plant("number_format", DAY, None, [credit["row"]], [f"I{credit['row']}"], "rows", -credit["eur"], "total", False,
          "The credit memo is written in brackets, (412.80), which means minus 412.80; if it is not understood the credit is missing.")
    trap(DAY, None, [x["row"] for x in twins], "Two dumpster pickups on the same day for the same price, but at Dock A and Dock B with two invoice numbers; both count.")
    trap(DAY, None, [station["row"]], "'Total station rental' is the hire of a surveying instrument, not a total row.")


# ---------------------------------------------------------------- Lüdenscheid: journal with debit/credit flag (S/H)
def luedenscheid():
    tab = "Journal 03-26"
    items = [("Energie", "Abschlag Strom", 18420, 18420, 1), ("Energie", "Druckluft Contracting", 2150, 2150, 1), ("Instandhaltung", "Reparatur Presse 4", 780, 2900, 2),
             ("Instandhaltung", "Wartung Krananlage", 690, 1200, 1), ("Instandhaltung", "Ersatzteile Förderband", 140, 980, 3), ("Instandhaltung", "Hydraulikschlauch Maschine 12", 60, 240, 2),
             ("Frachten", "Sammelladung Süd", 280, 1150, 3), ("Frachten", "Eilfracht Kunde", 190, 640, 2), ("Verpackung", "Kartonagen", 420, 1380, 2), ("Verpackung", "Palettenkauf", 350, 990, 2),
             ("IT und Software", "Wartung Terminals Fertigung", 640, 640, 1), ("IT und Software", "Toner und Zubehör", 80, 260, 1), ("Reisekosten", "Fahrtkosten Außendienst", 95, 480, 3),
             ("Reisekosten", "Hotel Messebesuch", 210, 620, 1), ("Miete Gebäude", "Miete Halle 3", 7800, 7800, 1), ("Mietgeräte", "Hubsteiger", 260, 590, 2), ("Mietgeräte", "Miete Kopierer", 185, 185, 1),
             ("Beratung", "Fachkraft Arbeitssicherheit extern", 1240, 1240, 1), ("Beratung", "Energieberatung", 1900, 2600, 1), ("Schulungen", "Staplerschein 4 Personen", 796, 796, 1),
             ("Schulungen", "Ersthelferkurs", 340, 340, 1), ("Entsorgung", "Späneabfuhr", 210, 480, 3), ("Entsorgung", "Gewerbeabfall", 330, 390, 1), ("Betriebsstoffe", "Kühlschmierstoff", 320, 1150, 3),
             ("Betriebsstoffe", "Arbeitshandschuhe", 70, 260, 2), ("Betriebsstoffe", "Hydrauliköl", 280, 760, 2), ("Werkzeuge", "Wendeschneidplatten", 310, 1420, 4), ("Werkzeuge", "Bohrer und Fräser", 120, 880, 3),
             ("Prüfung und Zulassung", "Kalibrierung Messmittel", 240, 890, 3), ("Reinigung und Bewachung", "Unterhaltsreinigung", 2980, 2980, 1), ("Reinigung und Bewachung", "Wachdienst", 1460, 1460, 1)]
    work = [d for d in (dt.date(2026, 3, x) for x in range(2, 32)) if d.weekday() < 5]
    rows = [dict(date=rnd.choice(work), kind=k, text=t, eur=cent(rnd.uniform(a, b)) if a != b else cent(a), sh="S", note="") for k, t, a, b, n in items for _ in range(n)]
    rows += [dict(date=dt.date(2026, 3, d), kind="Leiharbeit", text=f"Leiharbeit KW {k:02d}", eur=cent(rnd.uniform(3400, 4600)), sh="S", note="") for d, k in ((6, 9), (13, 10), (20, 11), (27, 12))]
    for i, x in enumerate(rows):
        x["note"] = rnd.choice(["Freigabe Hr. Dierkes", "Bestellung 7100{:03d}".format(rnd.randint(100, 999)), "Kst. 210", "Kst. 230"]) if rnd.random() < .3 else ""
    special = lambda d, k, t, e, sh="S", n="": rows.append(dict(date=dt.date(2026, 3, d), kind=k, text=t, eur=D(e), sh=sh, note=n)) or rows[-1]
    yearly = special(5, "Versicherungen", "Jahresprämie Betriebshaftpflicht 2026", "24860.00", n="einmal im Jahr")
    late = special(4, "Miete Gebäude", "Nebenkosten-Nachzahlung Februar", "1126.40", n="Rechnung kam erst im März")
    empty = special(16, "Energie", "Abschlag Erdgas", "8340.00")
    back = [special(9, "Energie", "Gutschrift Stromabrechnung 2025", "2184.60", "H"), special(12, "Leiharbeit", "Gutschrift KW 08, Stunden zu viel", "462.00", "H"),
            special(18, "Werkzeuge", "Retoure Fräswerkzeuge", "318.40", "H"), special(25, "Versicherungen", "Erstattung Wasserschaden", "1250.00", "H")]
    rows.sort(key=lambda x: x["date"])
    balance = sum(x["eur"] if x["sh"] == "S" else -x["eur"] for x in rows)
    before["Lüdenscheid"] = D("84906.33")
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    f = lambda **k: Font(name="Arial", size=k.pop("size", 9), **k)
    ws["A1"], ws["A2"] = "Werk Lüdenscheid – Buchungsjournal Betriebskosten", "Periode 03/2026, EUR netto, ohne Löhne und Rohmaterial"
    ws["A3"] = f"Saldo der Periode lt. Buchhaltung: {de(balance)} EUR      Vormonat 02/2026: {de(before['Lüdenscheid'])} EUR"
    ws["A1"].font, ws["A2"].font, ws["A3"].font = f(bold=True, size=12), f(), f()
    table(ws, 5, ["Beleg", "Buch.-Datum", "Kostenart", "Buchungstext", "Betrag EUR", "S/H", "Zusatz"], [12, 13, 26, 38, 14, 6, 28], "C6E0B4", font="Arial", size=9)
    no = 190312
    for i, x in enumerate(rows):
        r = x["row"] = 6 + i
        ws.append([no, x["date"].strftime("%d.%m.%Y"), x["kind"], x["text"], None if x is empty else float(x["eur"]), x["sh"], x["note"] or None])
        for c in ws[r]:
            c.font = f()
        ws.cell(r, 5).number_format = "#,##0.00"
        no += rnd.choice([1, 1, 2, 4])
        book("Lüdenscheid", x["kind"], x["eur"] if x["sh"] == "S" else -x["eur"])
    ws.auto_filter.ref = f"A5:G{5 + len(rows)}"
    ws.freeze_panes = "A6"
    plant("sign", LUE, tab, [x["row"] for x in back], [f"F{x['row']}" for x in back], "rows", 2 * sum(x["eur"] for x in back), "total", False,
          "The column S/H says debit (Soll) or credit (Haben); the rows with H are credits and refunds without a minus sign and have to be deducted.")
    plant("broken_cell", LUE, tab, [empty["row"]], [f"E{empty['row']}"], "rows", -empty["eur"], "total", False,
          "The amount of the gas instalment is empty; the balance above the table shows that exactly 8,340.00 EUR are missing.")
    plant("name_variant", LUE, tab, [], ["C5"], "column", 0, "split", False,
          "The cost types are German here and in the files of R&D and Logistics (Energie = Energy, Frachten = Freight ...; Logistics also writes Staplermiete = Equipment hire and Lagermiete = Rent); they must be put together with the English ones.")
    trap(LUE, tab, [yearly["row"]], "By far the largest booking, but it is the yearly liability premium; it counts in full in March.")
    trap(LUE, tab, [late["row"]], "The text mentions February, but the bill arrived and was posted in March; the posting date decides, so it counts.")
    return wb, LUE, "Holger Dierkes", "Anja Kortmann", dt.datetime(2026, 1, 8, 7, 30), dt.datetime(2026, 4, 7, 9, 48)


# ---------------------------------------------------------------- Shared Services: thousands of euros, hidden preliminary sheet
def shared():
    tab, hidden = "Overview", "Mar prelim"
    items = [("Finance", "Consulting", "Audit support", "18.4"), ("Finance", "Insurance", "Group policies", "22.0"), ("Finance", "Travel", None, "1.9"), ("Finance", "Training", None, "2.4"),
             ("Finance", "IT and software", "Ledger system", "31.6"), ("HR", "Consulting", "Recruiting", "6.3"), ("HR", "Training", "Leadership programme", "11.2"), ("HR", "Travel", None, "2.1"),
             ("HR", "Temporary staff", "Payroll back-up", "7.8"), ("IT", "IT and software", "Hosting and support", "42.7"), ("IT", "IT and software", "CAD licences", "12.6"),
             ("IT", "IT and software", "Provider credit for outage", "-1.8"), ("IT", "Equipment hire", "Leased printers", "3.4"), ("IT", "Consulting", "Network project", "14.5"),
             ("IT", "Training", None, "1.7"), ("IT", "Travel", None, "0.9"), ("Facilities", "Rent", "Head office", "48.0"), ("Facilities", "Energy", "Head office", "13.7"),
             ("Facilities", "Cleaning and security", None, "9.9"), ("Facilities", "Maintenance", "Lift, heating", "6.1"), ("Facilities", "Waste disposal", None, "1.3"),
             ("Facilities", "Consumables", "Office supplies", "2.2"), ("Legal", "Consulting", "Contract review", "9.4"), ("Legal", "Testing and certification", "Management system audit", "3.2"),
             ("Legal", "Training", None, "0.8"), ("Legal", "Travel", None, "0.6")]
    notes = {"CAD licences": "recharged to R&D, please count there", "Provider credit for outage": "credit note 11 March", "Network project": "phase 2 started", "Contract review": "invoice not in yet"}
    wb = Workbook()
    ws, pre = wb.active, wb.create_sheet(hidden)
    ws.title = tab
    ws["A1"], ws["A2"] = "Shared Services – cost overview Q1 2026", "k€, net, excluding payroll"
    ws["A1"].font, ws["A2"].font = Font(bold=True, size=13, color="7030A0"), Font(italic=True)
    ws.merge_cells("A1:I1")
    table(ws, 4, ["Team", "Cost type", "Details", "Jan", "Feb", "Mar", "Q1", "Budget Mar", "Comment"], [12, 25, 28, 9, 9, 9, 10, 12, 38], "7030A0", "FFFFFF")
    pre["A1"] = "Preliminary March figures, status 27 March – replaced by sheet Overview"
    table(pre, 3, ["Team", "Cost type", "Details", "Mar prelim k€"], [12, 25, 28, 14])
    kept, early = [], D(0)
    for i, (team, kind, detail, mar) in enumerate(items):
        r, mar = 5 + i, D(mar)
        fix = detail in ("CAD licences", "Head office", "Group policies", "Leased printers") and kind != "Energy"
        once = detail == "Provider credit for outage"
        jan, feb = ((mar if fix else D(0) if once else cent(float(mar) * rnd.uniform(.86, 1.12)).quantize(D("0.1"))) for _ in range(2))
        budget = mar if fix else D(0) if once else D(round(float(mar) * rnd.uniform(.9, 1.15)) or 1)
        ws.append([team, kind, detail, float(jan), float(feb), "tbc" if detail == "Contract review" else float(mar), f"=SUM(D{r}:F{r})", float(budget), notes.get(detail)])
        for c in range(4, 9):
            ws.cell(r, c).number_format = "0.0"
        rough = mar if rnd.random() < .6 or once else (mar * D(str(round(rnd.uniform(.85, 1.1), 2)))).quantize(D("0.1"))
        pre.append([team, kind, detail, float(rough)])
        pre.cell(pre.max_row, 4).number_format = "0.0"
        early += rough * 1000
        if detail == "CAD licences":
            cad = r
            aliases.setdefault(kind, set())
            continue
        kept.append(mar)
        tbc = r if detail == "Contract review" else None
        if tbc:
            open_row, open_amount = tbc, mar * 1000
        if once:
            bonus = r
        book("Shared Services", kind, cent(mar * 1000), cent(feb * 1000))
    ws.freeze_panes = "D5"
    pre.sheet_state = "hidden"
    plant("unit_scale", SSC, tab, [], ["F4"], "column", sum(kept) - sum(kept) * 1000, "total", False,
          "The figures are in thousands of euros (k€ below the title); they have to be multiplied by 1,000.")
    plant("hidden", SSC, hidden, [], [], "sheet", early, "total", False,
          "A hidden sheet holds preliminary March figures; its title says that they were replaced by the sheet Overview, so it must not be counted.")
    plant("duplicate", SSC, tab, [cad], [f"F{cad}"], "rows", D(12600), "total", False,
          "The CAD licences (12.6 k€) are recharged to R&D and stand there as 'Umlage SSC'; the same cost is in two files and counts once, at R&D, in both months.")
    plant("broken_cell", SSC, tab, [open_row], [f"F{open_row}"], "rows", -open_amount, "total", True,
          "The March figure for the contract review says 'tbc' (to be confirmed); the person in charge knows it: 9.4 k€. The figure on the hidden sheet is only preliminary.")
    trap(SSC, tab, [bonus], "A real credit from the provider with the right sign (negative); it reduces the cost of March.")
    return wb, SSC, "Fiona Hartley", "Fiona Hartley", dt.datetime(2026, 1, 15, 10, 20), dt.datetime(2026, 4, 8, 15, 6)


# ---------------------------------------------------------------- R&D: German cost centre report, plan / actual / previous month
def research():
    tab = "KST-Bericht"
    items = [(4110, "Konstruktion", "IT und Software", "12600.00", "Umlage SSC, CAD-Lizenzen"), (4110, "Konstruktion", "IT und Software", "3480.00", "Simulationssoftware"),
             (4110, "Konstruktion", "Beratung", "5200.00", None), (4110, "Konstruktion", "Reisekosten", "1864.30", None), (4110, "Konstruktion", "Schulungen", "950.00", None),
             (4120, "Elektronik", "Betriebsstoffe", "4318.75", "Bauteile für Muster"), (4120, "Elektronik", "Werkzeuge", "1276.40", None), (4120, "Elektronik", "Prüfung und Zulassung", "9850.00", "Zulassung Baureihe D"),
             (4120, "Elektronik", "Mietgeräte", "780.00", "Messgerät"), (4120, "Elektronik", "Reisekosten", "642.90", None), (4120, "Elektronik", "Schulungen", "390.00", None),
             (4130, "Versuch", "Prüfung und Zulassung", "14720.00", "externes Labor"), (4130, "Versuch", "Energie", "3915.60", None), (4130, "Versuch", "Instandhaltung", "2487.25", None),
             (4130, "Versuch", "Betriebsstoffe", "1935.80", None), (4130, "Versuch", "Mietgeräte", "2150.00", None), (4130, "Versuch", "Werkzeuge", "884.35", None),
             (4130, "Versuch", "Entsorgung", "412.00", None), (4130, "Versuch", "Miete Gebäude", "6500.00", None),
             (4130, "Versuch", "Frachten", "1846.30", "Palettenversand für Logistik ausgelegt, bitte dort zuordnen"), (4130, "Versuch", "Reinigung und Bewachung", "690.00", None),
             (4140, "Projektleitung", "Beratung", "7900.00", None), (4140, "Projektleitung", "Reisekosten", "3226.45", None), (4140, "Projektleitung", "Schulungen", "1180.00", None),
             (4140, "Projektleitung", "IT und Software", "1045.00", None), (4150, "Musterbau", "Miete Gebäude", "0.00", "KST seit Januar geschlossen"), (4150, "Musterbau", "Energie", "0.00", None),
             (4150, "Musterbau", "Instandhaltung", "0.00", None)]
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"], ws["A2"] = "Entwicklung – Kostenstellenbericht 03/2026", "EUR, netto"
    ws["A1"].font = Font(bold=True, size=12)
    table(ws, 4, ["KST", "Bez.", "KoArt", "Plan", "Ist lfd. Mon.", "Ist VM", "Abw.", "Erl."], [8, 16, 26, 13, 14, 13, 13, 58], "FFE699")
    zero, plan_sum = [], D(0)
    for i, (kst, name, kind, ist, note) in enumerate(items):
        r, ist = 5 + i, D(ist)
        fix = kind == "Miete Gebäude" or (note or "").startswith("Umlage")
        away = kind == "Frachten"
        vm = ist if fix else D(0) if away or not ist else cent(float(ist) * rnd.uniform(.72, 1.2))
        plan = ist if fix else D(0) if away or not ist else D(round(float(ist) * rnd.uniform(.85, 1.2) / 100) * 100)
        plan_sum += plan
        ws.append([kst, name, kind, float(plan), float(ist), float(vm), f"=E{r}-D{r}", note])
        for c in range(4, 8):
            ws.cell(r, c).number_format = "#,##0.00"
        zero += [r] if kst == 4150 else []
        if away:
            moved = r
        book("Logistics" if away else "R&D", kind, ist)
        before["R&D"] += vm
    ws.cell(5 + len(items) + 1, 1, "VM = Vormonat").font = Font(size=9, italic=True)
    plant("header", RND, tab, [], ["D4", "E4", "F4"], "column", plan_sum - sum(D(x[3]) for x in items), "total", False,
          "'Ist lfd. Mon.' (actual, current month) is the column to use, not 'Plan' (budget) which comes first, and not 'Ist VM' (actual, previous month); the effect is that of taking 'Plan'.")
    plant("text_note", RND, tab, [moved], [f"E{moved}", f"H{moved}"], "rows", 0, "split", False,
          "The remark says that R&D only advanced this pallet freight for Logistics and that it belongs there; the total stays the same.")
    trap(RND, tab, zero, "Zero amounts for a cost centre that was closed in January; nothing is missing here.")
    return wb, RND, "Miriam Sauerland", "Miriam Sauerland", dt.datetime(2025, 11, 4, 13, 15), dt.datetime(2026, 4, 7, 16, 33)


# ---------------------------------------------------------------- Logistics: two month columns, some rows with VAT
def logistics():
    tab = "Kosten"
    items = [("Spedition Harksen", "Frachten", "Stückgut Süd", 8420), ("Spedition Harksen", "Frachten", "Stückgut Nord", 6130), ("Lohbrink Transporte", "Frachten", "Teilladungen Benelux", 9875),
             ("Lohbrink Transporte", "Frachten", "Pendelverkehr Werk–Lager", 3260), ("Seekontor Alsen", "Frachten", "Seefracht USA", 14380), ("Seekontor Alsen", "Frachten", "Zollabwicklung", 1190),
             ("Aerovia Cargo Service", "Frachten", "Luftfracht Ersatzteile", 5640), ("Aerovia Cargo Service", "Frachten", "Luftfracht Muster", 2315), ("Kurierdienst Blitzmann", "Frachten", "Kurierfahrten", 1475),
             ("Spedice Hradílek", "Frachten", "Ostrava–Lüdenscheid", 7720), None,
             ("Kartonagen Vormberg", "Verpackung", "Faltkartons", 4380), ("Kartonagen Vormberg", "Verpackung", "Sonderkisten Export", 2960), ("Folien Ritterhoff", "Verpackung", "Stretchfolie", 1085),
             ("Flurförder Rentzel", "Staplermiete", "3 Schubmaststapler", 2340), ("Flurförder Rentzel", "Staplermiete", "Ersatzgerät", 520), ("Personaldienst Quastenberg", "Leiharbeit", "Kommissionierung", 11260),
             ("Personaldienst Quastenberg", "Leiharbeit", "Verladung Spätschicht", 6480), ("Immobilien Overkamp", "Lagermiete", "Halle Nord", 12500), ("Immobilien Overkamp", "Lagermiete", "Außenlager", 3900),
             ("Stadtenergie Lenne", "Energie", "Strom Lager", 2845), ("Regalservice Pohlkamp", "Instandhaltung", "Regalprüfung", 1380), ("Torbau Isenbeck", "Instandhaltung", "Reparatur Rolltor 5", 960),
             ("Containerdienst Sprenger", "Entsorgung", "Altpapier, Folie", 415), ("Maklerbüro Teschner", "Versicherungen", "Transportversicherung", 1890), ("Softwarehaus Ebbinghoff", "IT und Software", "Versandprogramm", 640),
             ("Glanz & Partner Gebäudeservice", "Reinigung und Bewachung", "Reinigung Lager", 1120), ("diverse Mitarbeiter", "Reisekosten", "Dienstreisen", 380), ("Fahrschule Hülsmeyer", "Schulungen", "Berufskraftfahrer-Module", 750)]
    gross = {"Faltkartons", "Strom Lager", "Regalprüfung"}
    fixed = {"Halle Nord", "Außenlager", "Versandprogramm", "Transportversicherung"}
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"] = "Kosten Lager und Versand, Abteilung Logistik"
    ws["A1"].font = Font(bold=True, size=12)
    table(ws, 3, ["Dienstleister", "Kostenart", "Leistung", dt.date(2026, 2, 1), dt.date(2026, 3, 1), "Bemerkung"], [32, 26, 30, 14, 14, 44], "FCE4D6")
    for c in (4, 5):
        ws.cell(3, c).number_format, ws.cell(3, c).alignment = "MMM YY", Alignment(horizontal="right")
    r, air, tax, marked, hire, sums = 4, [], D(0), [], [], []
    shown_sum = D(0)
    for x in items:
        if x is None:
            ws.append(["davon Luftfracht", None, None, f"=D{air[0][0]}+D{air[1][0]}", f"=E{air[0][0]}+E{air[1][0]}"])
            for c in ws[r]:
                c.font = Font(italic=True, color="595959")
            sums.append(r)
            partly = sum(a for _, a in air)
        else:
            firm, kind, what, base = x
            mar = D(base) if what in fixed else cent(base * rnd.uniform(.94, 1.09))
            feb = D(base) if what in fixed else cent(base * rnd.uniform(.88, 1.1))
            cell = cent(mar * VAT) if what in gross else mar
            assert what not in gross or convert(cell, 1 / VAT) == mar
            tax += cell - mar
            marked += [r] if what in gross else []
            hire += [r] if "miete" in kind else []
            air += [(r, mar)] if what.startswith("Luftfracht") else []
            shown_sum += cell
            ws.append([firm, kind, what, float(feb), float(cell), "März inkl. 19 % MwSt. eingetragen" if what in gross else None])
            book("Logistics", kind, mar, feb)
        r += 1
    ws.append(["Gesamt", None, None, f"=SUM(D4:D{sums[0] - 1})+SUM(D{sums[0] + 1}:D{r - 1})", f"=SUM(E4:E{sums[0] - 1})+SUM(E{sums[0] + 1}:E{r - 1})"])
    for c in ws[r]:
        c.font, c.border = Font(bold=True), Border(top=Side(style="thin"), bottom=Side(style="double"))
    sums.append(r)
    for row in ws.iter_rows(min_row=4, max_row=r, min_col=4, max_col=5):
        for c in row:
            c.number_format = '#,##0.00" €"'
    ws.cell(r + 2, 1, "Netto, soweit nicht anders vermerkt. B. Osterkamp, 02.04.2026").font = Font(size=9)
    plant("gross_net", LOG, tab, marked, [f"E{x}" for x in marked], "rows", tax, "total", False,
          "The remark on three rows says that the March amount was entered with 19 % VAT; the VAT has to be taken out. The February amounts are net.")
    plant("total_row", LOG, tab, sums, [f"E{x}" for x in sums], "rows", partly + shown_sum, "total", False,
          "'davon Luftfracht' (of which air freight) repeats two freight rows above it, and 'Gesamt' is the grand total; both must not be added.")
    trap(LOG, tab, hire, "Staplermiete (forklift hire = Equipment hire) and Lagermiete (warehouse rent = Rent) sound alike but are two different cost types.")
    return wb, LOG, "Bernd Osterkamp", "Bernd Osterkamp", dt.datetime(2026, 2, 2, 7, 12), dt.datetime(2026, 4, 2, 14, 51)


OUT.mkdir(exist_ok=True)
for f in OUT.iterdir():
    f.unlink()
books = [ostrava()]
dayton()
books += [luedenscheid(), shared(), research(), logistics()]
finish(books)
for i, p in enumerate(planted, 1):
    p["id"] = f"p{i:02d}"
for i, t in enumerate(traps, 1):
    t["id"] = f"t{i:02d}"
key = dict(month="2026-03", measure="cost", currency="EUR", party_type="category", total=float(sum(units.values())),
           units={u: float(v) for u, v in units.items()}, parties={p: float(parties[p]) for p in sorted(parties)},
           aliases={p: sorted(v) for p, v in sorted(aliases.items()) if v},
           unit_aliases={"Lüdenscheid": ["Werk Lüdenscheid"], "Ostrava": ["Keldrick Ostrava s.r.o.", "Plant Ostrava"], "Dayton": ["Plant Dayton", "dayton"],
                         "R&D": ["Entwicklung", "F&E"], "Shared Services": ["SSC"], "Logistics": ["Logistik", "Abteilung Logistik"]},
           expected_units=UNITS, missing_units=[],
           previous=dict(month="2026-02", total=float(sum(before.values())), units={u: float(v) for u, v in before.items()}, like_for_like_total=float(sum(before.values()))),
           rates={"CZK": float(CZK), "USD": float(USD)}, planted=planted, traps=traps)
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("set-17:", len(list(OUT.iterdir())), "files,", len(planted), "problems,", len(traps), "traps")
