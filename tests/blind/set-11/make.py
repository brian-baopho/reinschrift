#!/usr/bin/env python3
"""Set 11: costs per plant and department, November 2025. Creates files/ and key.json, always the same result."""
import csv, datetime as dt, json, random, subprocess, tempfile, zipfile
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
OUT.mkdir(exist_ok=True)
R = random.Random(1111)
r2 = lambda x: D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)
nov = lambda d: dt.date(2025, 11, d)
de = lambda x: f"{x:,.2f}".translate(str.maketrans(",.", ".,"))
BOLD, THIN = Font(bold=True), Side(style="thin", color="999999")

CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        '<dc:creator>{0}</dc:creator><cp:lastModifiedBy>{1}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">{2}Z</dcterms:created>'
        '<dcterms:modified xsi:type="dcterms:W3CDTF">{3}Z</dcterms:modified></cp:coreProperties>')
APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
       '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')

def finish(jobs):
    """LibreOffice calculates the formulas, afterwards author and dates are put into the document properties."""
    with tempfile.TemporaryDirectory(prefix="blind4-") as t:
        t = Path(t)
        (t / "in").mkdir(), (t / "out").mkdir()
        for i, j in enumerate(jobs):
            j[1].save(t / "in" / f"{i}.xlsx")
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind4", "--headless", "--convert-to", "xlsx",
                        "--outdir", str(t / "out"), *map(str, sorted((t / "in").iterdir()))], check=True, capture_output=True)
        for i, (name, _, by, last, created, modified) in enumerate(jobs):
            when = dt.datetime.fromisoformat(modified).timetuple()[:6]
            with zipfile.ZipFile(t / "out" / f"{i}.xlsx") as a, zipfile.ZipFile(OUT / name, "w") as b:
                for n in a.namelist():
                    data = {"docProps/core.xml": CORE.format(by, last, created, modified).encode(), "docProps/app.xml": APP.encode()}.get(n) or a.read(n)
                    b.writestr(zipfile.ZipInfo(n, when), data, zipfile.ZIP_DEFLATED)

def look(ws, row, cols, fill=None, font=BOLD, line=True):
    for c in range(1, cols + 1):
        x = ws.cell(row, c)
        x.font, x.alignment = font, Alignment(vertical="center", wrap_text=True)
        if fill: x.fill = PatternFill("solid", start_color=fill)
        if line: x.border = Border(bottom=THIN, top=THIN)

def widths(ws, *w):
    for i, x in enumerate(w): ws.column_dimensions["ABCDEFGHIJKLMNOPQ"[i]].width = x

# ---------------------------------------------------------------- cost types (group name -> names in the files)
TYPES = {
    "Energy": ["Utilities", "Energie"], "Maintenance": ["Repairs & Maintenance", "Instandhaltung", "Unterhalt"],
    "Consumables": ["HuB-Stoffe", "Verbrauchsmaterial"], "External services": ["Contractors", "Fremdleistungen", "Dienstleistungen Dritter"],
    "Temporary staff": ["Agency labour", "Leiharbeit", "Temporärpersonal"], "Travel": ["Travel & Subsistence", "Reisekosten", "Reisespesen"],
    "Freight": ["Carriage", "Frachten", "Frachten/Zoll", "Shipping"], "IT & software": ["IT", "EDV", "Informatik", "EDV/Lizenzen", "Software"],
    "Rent & leasing": ["Hire & Leasing", "Miete/Leasing", "Miete"], "Insurance": ["Versicherungen"], "Training": ["Weiterbildung", "Fortbildung"],
    "Waste disposal": ["Waste", "Entsorgung"], "Marketing & trade fairs": ["Trade fairs", "Advertising", "Agency fees", "Werbung/Messen"],
    "Legal & consulting": ["Rechts- u. Beratungskosten"], "Office supplies": ["Büromaterial"],
}
GROUP = {n: g for g, v in TYPES.items() for n in [g, *v]}
RATE = dict(EUR=D(1), GBP=D("1.1364"), CHF=D("1.0738"), USD=D("0.8642"))
UNITS = ["Sheffield", "Regensburg", "Winterthur", "Administration", "HR", "Sales & Marketing", "R&D"]
units, parties, aliases, seen = {u: D(0) for u in UNITS[:-1]}, defaultdict(D), defaultdict(set), set()
planted, traps, totals, row, books = [], [], [], {}, {}
eur = lambda x, cur="EUR": r2(D(str(x)) * RATE[cur])
def amt(lo, hi, cur="EUR"):
    """random amount that never repeats and never falls exactly between two cents after conversion"""
    while True:
        x = r2(R.uniform(lo, hi))
        if x not in seen and abs(x * RATE[cur] * 100 % 1 - D("0.5")) > D("0.001"): seen.add(x); return x
def book(unit, kind, x):
    units[unit] += x; parties[GROUP[kind]] += x
def named(kind):
    if GROUP[kind] != kind: aliases[GROUP[kind]].add(kind)
    return kind
def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    planted.append(dict(id=f"p{len(planted) + 1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                        effect_on_total=float(r2(effect)), changes=changes, needs_human=human, what=what))
def trap(file, sheet, rows, what): traps.append(dict(id=f"t{len(traps) + 1:02d}", file=file, sheet=sheet, rows=rows, what=what))
def bookings(text, cur="EUR"):
    """lines 'cost type | supplier | invoice prefix | text, low, high, day (0 = any) ; ...' -> bookings"""
    out = []
    for line in text.strip().splitlines():
        kind, who, pre, items = [t.strip() for t in line.split("|")]
        for it in items.split(";"):
            what, lo, hi, d = [t.strip() for t in it.rsplit(",", 3)]
            d = nov(int(d)) if d != "0" else nov(R.choice([k for k in range(3, 29) if nov(k).weekday() < 5]))
            out.append(dict(date=d, kind=kind, who=who, ref=None, pre=pre, what=what, x=amt(float(lo), float(hi), cur), cur=cur, note="", tag=None))
    return out
def extra(day, kind, who, ref, what, x, tag, note="", cur="EUR", month=11):
    seen.add(D(x)); return dict(date=dt.date(2025, month, day), kind=kind, who=who, ref=ref, what=what, x=D(x), cur=cur, note=note, tag=tag)
def number(rows):
    """gives the supplier invoice numbers in order of the dates"""
    serial = {}
    for x in rows:
        if x.get("pre") and not x["ref"]:
            serial[x["pre"]] = serial.get(x["pre"], R.randint(1100, 8200)) + R.randint(3, 40)
            x["ref"] = f"{x['pre']}{serial[x['pre']]}"
def remarks(rows, count, *texts):
    for x in R.sample([x for x in rows if not x["tag"] and not x["note"]], count): x["note"] = R.choice(texts)

# ---------------------------------------------------------------- Sheffield (GBP, purchase ledger, hidden draft)
F_SH, S_SH, S_DR = "Sheffield costs Nov-25.xlsx", "Nov-25", "draft 18 Nov"
sh = bookings("""
Utilities | Loxfield Energy Ltd | LE-88 | Electricity building A, 2600, 3900, 10; Electricity building B, 1100, 1900, 10; Water and sewerage, 380, 620, 19
Repairs & Maintenance | Hathermoor Engineering Services | HES-1 | Repair mixer 3, 400, 1200, 0; Service compressor 2, 300, 900, 0; Call-out conveyor belt, 180, 420, 0; Seals for pump test bench, 120, 380, 0; Light fittings hall 2, 200, 700, 0; Gearbox overhaul line 2, 900, 1900, 0
Repairs & Maintenance | Kilnbrook Calibration Ltd | KC- | Calibration of scales, 240, 520, 0; Pressure gauges yearly check, 150, 390, 0
Consumables | Wexcombe Lubricants | WX | Hydraulic oil 200 l, 310, 620, 0; Grease cartridges, 60, 180, 0; Cutting fluid 20 l, 80, 220, 0
Consumables | Marrick Safety Supplies | MS- | Nitrile gloves and goggles, 90, 340, 0; Ear plugs and masks, 40, 160, 0; Cleaning wipes, 35, 120, 0
Consumables | Dunmore Packaging Supplies | D- | Stretch film and tape, 140, 420, 0; Cartons 600 x 400, 260, 740, 0
Contractors | Marlbank Facility Services | MF/ | Office cleaning November, 780, 1100, 28; Window cleaning, 180, 340, 0; Site security weekends, 900, 1650, 27; Canteen deep clean, 260, 480, 0
Agency labour | Corley Staffing Solutions | CSS- | Agency operators week 45, 1900, 3100, 10; Agency operators week 46, 1900, 3100, 17; Agency operators week 47, 1900, 3100, 24; Agency operators week 48, 1900, 3100, 28; Agency warehouse staff week 45, 900, 1700, 10; Agency warehouse staff week 46, 900, 1700, 17; Agency warehouse staff week 47, 900, 1700, 24; Agency warehouse staff week 48, 900, 1700, 28
Travel & Subsistence | Expense claim T. Aldous | | Train to Leeds customer visit, 40, 95, 0; Mileage Hull and York, 60, 140, 0
Travel & Subsistence | Expense claim R. Pemberly | | Hotel Cardiff 2 nights, 170, 290, 0; Airport parking and taxi, 45, 120, 0
Travel & Subsistence | Expense claim S. Wexley | | Flight Manchester-Munich, 180, 360, 0
Carriage | Eddlethorpe Haulage | EH | Pallets to Rotterdam, 520, 980, 0; Return of dosing unit, 180, 420, 0; Part load to Regensburg, 480, 900, 0; Express delivery Cardiff, 140, 310, 0
Carriage | Averton Parcel Services | AP | Parcels week 45, 60, 240, 10; Parcels week 46, 60, 240, 17; Parcels week 47, 60, 240, 24; Parcels week 48, 60, 240, 28
IT | Merriden Systems | MER | ERP licences November, 640, 890, 5; Laptop repair, 110, 260, 0; Backup storage, 90, 210, 0; Label printer, 220, 480, 0
Hire & Leasing | Brindle Tool Hire | BTH | Forklift hire November, 520, 960, 4; Scissor lift 1 week, 210, 380, 0; Welding set 3 days, 90, 190, 0; Copier lease, 130, 260, 4
Training | Ashgrove Training | AG | First aid course, 260, 540, 0; Forklift licence renewal, 180, 420, 0
Waste | Tansley Waste Services | TW | Skip exchange, 160, 380, 0; Hazardous waste drums, 210, 460, 0; Paper bales collection, 70, 160, 0
""", "GBP") + [
    extra(31, "Utilities", "Loxfield Energy Ltd", None, "Electricity building B, September", "1182.40", "oct", cur="GBP", month=10) | dict(pre="LE-88"),
    extra(7, "Repairs & Maintenance", "Hathermoor Engineering Services", None, "Replace bearings line 1", "1860.00", "dup1", cur="GBP") | dict(pre="HES-1"),
    extra(21, "Repairs & Maintenance", "Hathermoor Engineering Services", "-", "Replace bearings line 1", "1860.00", "dup2", cur="GBP"),
    extra(18, "Consumables", "Marrick Safety Supplies", "CN-0771", "Credit note, safety boots returned", "214.50", "credit", "to be offset with next payment", "GBP"),
    extra(3, "Insurance", "Oakhurst Insurance Brokers", "OIB-25-117", "Employers' and public liability, annual premium", "23650.00", "year", "once a year", "GBP"),
    extra(6, "Utilities", "Loxfield Energy Ltd", None, "Gas consumption October", "2318.75", "gas", cur="GBP") | dict(pre="LE-88"),
    extra(13, "Travel & Subsistence", "Expense claim T. Aldous", None, "Hotel in Bristol, meeting cancelled by customer, room charged in full", "286.00", "hotel", cur="GBP"),
    extra(12, "Repairs & Maintenance", "Kilnbrook Calibration Ltd", None, "Total dissolved solids meter, calibration", "164.00", "tds", cur="GBP") | dict(pre="KC-"),
]
sh.sort(key=lambda x: (x["date"], x["tag"] is None))
number(sh)
next(x for x in sh if x["tag"] == "dup2")["ref"] = next(x for x in sh if x["tag"] == "dup1")["ref"]
remarks(sh, 14, "approved RP", "approved SW", "PO 45-1180", "three-way match ok")
def sheffield(ws, rows, title, main):
    ws["A1"], ws["A2"], ws["A3"] = "Ostermark Dosing Systems Ltd, Sheffield", title, "All amounts in GBP"
    ws["A1"].font, ws["A2"].font, ws["A3"].font = Font(bold=True, size=14), BOLD, Font(italic=True, color="7F7F7F")
    ws.merge_cells("A1:F1")
    for c, h in enumerate(["Posting date", "Voucher", "Supplier", "Supplier inv. no.", "Description", "Cost type", "Net", "VAT", "Gross", "Remarks"], 1): ws.cell(5, c, h)
    look(ws, 5, 10, "BDD7EE")
    for r, x in enumerate(rows, 6):
        free = x["kind"] in ("Insurance", "Travel & Subsistence")
        for c, v in enumerate([x["date"], x["no"], x["who"], x["ref"], x["what"], named(x["kind"]), float(x["x"]), 0 if free else f"=ROUND(G{r}*0.2,2)", f"=G{r}+H{r}", x["note"] or None], 1): ws.cell(r, c, v)
        ws.cell(r, 1).number_format = "DD/MM/YYYY"
        for c in (7, 8, 9): ws.cell(r, c).number_format = "#,##0.00"
        if main and x["tag"]: row[x["tag"]] = r
    z = 5 + len(rows)
    ws.cell(z + 1, 1, "Total")
    for c in "GHI": ws[f"{c}{z + 1}"] = f"=SUM({c}6:{c}{z})"; ws[f"{c}{z + 1}"].number_format = "#,##0.00"
    look(ws, z + 1, 10); widths(ws, 13, 11, 34, 17, 58, 23, 12, 11, 12, 30); ws.freeze_panes = "A6"
    totals.append(dict(file=F_SH, sheet=ws.title, row=z + 1))
n = 2301
for x in sh: x["no"], n = ("PV-2296", n) if x["tag"] == "oct" else (f"PV-{n}", n + 1)
draft = [x for x in sh if x["date"] <= nov(18) and x["tag"] not in ("oct", "credit")]
wb_sh = Workbook(); sheffield(wb_sh.active, sh, "Purchase ledger November 2025", True); wb_sh.active.title = S_SH
ws = wb_sh.create_sheet(S_DR); sheffield(ws, draft, "Purchase ledger November 2025 - DRAFT, status 18 Nov", False); ws.sheet_state = "hidden"
totals[-2]["sheet"] = S_SH
by = {x["tag"]: x for x in sh if x["tag"]}
good = [x for x in sh if x["tag"] not in ("oct", "dup2")]
for x in good: book("Sheffield", x["kind"], eur(x["x"], "GBP") * (-1 if x["tag"] == "credit" else 1))
plant("currency", F_SH, S_SH, [3], ["A3"], "file", sum(x["x"] * (-1 if x["tag"] == "credit" else 1) for x in good) - units["Sheffield"], "total", True, "The Sheffield ledger is in pounds; the November rate is only known to the person in charge.")
plant("hidden", F_SH, S_DR, [], [], "sheet", sum(eur(x["x"], "GBP") for x in draft), "total", False, "A hidden sheet holds an earlier draft of the same ledger (status 18 November); it must not be added.")
plant("duplicate", F_SH, S_SH, [row["dup1"], row["dup2"]], [f"D{row['dup1']}", f"D{row['dup2']}"], "rows", eur("1860.00", "GBP"), "total", False, f"Supplier invoice {by['dup1']['ref']} was posted twice, on 7 and 21 November, under two voucher numbers; it counts once.")
plant("sign", F_SH, S_SH, [row["credit"]], [f"G{row['credit']}"], "rows", 2 * eur("214.50", "GBP"), "total", False, "A credit note for returned boots is entered with a positive amount; it reduces the costs.")
plant("other_month", F_SH, S_SH, [row["oct"]], [f"A{row['oct']}"], "rows", eur("1182.40", "GBP"), "total", False, "Voucher PV-2296 was posted on 31 October 2025 and belongs to October.")
trap(F_SH, S_SH, [row["year"]], "The insurance premium is by far the largest amount, but it is right: it is paid once a year.")
trap(F_SH, S_SH, [row["gas"]], "Gas used in October but posted on 6 November counts in November, because the posting date decides.")
trap(F_SH, S_SH, [row["hotel"]], "Only the meeting was cancelled; the hotel charged the room, so the cost counts.")
trap(F_SH, S_SH, [row["tds"]], "The text begins with 'Total', but it is a normal booking for a measuring device, not a sum line.")

# ---------------------------------------------------------------- Regensburg (months as columns, thousands of euros)
F_RG, S_RG = "Kostenbericht_Werk_Regensburg_2025.xlsx", "Kosten 2025"
ACC = {
    "Energie": [("6301", "Strom", 24.5), ("6302", "Erdgas", 11.2), ("6303", "Wasser/Abwasser", 2.6), ("6304", "Energiesteuer-Erstattung", 0)],
    "Instandhaltung": [("6401", "Instandhaltung Maschinen", 13.4), ("6402", "Instandhaltung Gebäude", 4.8), ("6403", "Ersatzteile", 6.9), ("6404", "Wartungsverträge", 3.1)],
    "HuB-Stoffe": [("6501", "Schmierstoffe", 3.7), ("6502", "Reinigungsmittel", 1.4), ("6503", "Arbeitskleidung/PSA", 2.2), ("6504", "Verpackungsmaterial", 9.6)],
    "Fremdleistungen": [("6601", "Gebäudereinigung", 4.25), ("6602", "Werkschutz", 5.6), ("6603", "Lohnbearbeitung", 11.8)],
    "Leiharbeit": [("6611", "Zeitarbeit Fertigung", 21.7), ("6612", "Zeitarbeit Lager", 8.3)],
    "Reisekosten": [("6701", "Reisekosten Inland", 1.3), ("6702", "Reisekosten Ausland", 1.9)],
    "Frachten": [("6801", "Ausgangsfrachten", 12.9), ("6802", "Eingangsfrachten", 4.1), ("6803", "Paketdienste", 0.8)],
    "EDV": [("6901", "Softwarelizenzen", 4.4), ("6902", "Hardware/Zubehör", 1.6)],
    "Miete/Leasing": [("7001", "Miete Außenlager", 5.2), ("7002", "Leasing Stapler", 2.3), ("7003", "Leasing Pkw", 1.7)],
    "Versicherungen": [("7101", "Sachversicherung", 3.9)],
    "Weiterbildung": [("7201", "Schulungen", 1.5)],
    "Entsorgung": [("7301", "Abfallentsorgung", 2.7), ("7302", "Sonderabfall", 1.1)],
}
FIX = {"Miete Außenlager", "Leasing Stapler", "Leasing Pkw", "Sachversicherung"}
k3 = lambda x: D(str(x)).quantize(D("0.001"), ROUND_HALF_UP)
wb = Workbook(); ws = wb.active; ws.title = S_RG
ws["A1"], ws["A2"] = "Ostermark Dosiertechnik GmbH - Werk Regensburg", "Kostenbericht 2025, Angaben in T€"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=14), Font(italic=True)
ws.merge_cells("A1:G1")
for c, h in enumerate(["Konto", "Bezeichnung", "Kostengruppe", "Jan", "Feb", "Mrz", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", None, "Dez", "Jan-Nov"], 1): ws.cell(4, c, h)
for c in range(4, 18): ws.cell(5, c, {14: "Plan", 16: "Plan"}.get(c, "Ist"))
ws.merge_cells("N4:O4")
look(ws, 4, 17, "F8CBAD"), look(ws, 5, 17, "F8CBAD")
ws["N4"].alignment = Alignment(horizontal="center")
r, subs, prev_rg, plan_sum, sub_sum = 5, [], defaultdict(lambda: [D(0), D(0)]), D(0), D(0)
for group, accounts in ACC.items():
    first, group_ist = r + 1, D(0)
    for konto, text, base in accounts:
        r += 1
        vals = [k3(base if text in FIX else base * R.uniform(.9, 1.1)) for _ in range(10)]
        plan, ist, dec = k3(round(base, 1)), k3(base if text in FIX else base * R.uniform(.9, 1.1)), k3(round(base, 1))
        if text == "Energiesteuer-Erstattung": vals, plan, ist = [D(0), D("-2.980"), D(0), D(0), D("-3.050"), D(0), D(0), D("-3.110"), D(0), D(0)], D("-3.000"), D("-3.120")
        if text == "Gebäudereinigung": vals, plan, ist, dec = [k3(R.uniform(4.1, 4.4)) for _ in range(10)], D("4.300"), D("4.285"), D("4.300")
        shown = ist * 10 if text == "Gebäudereinigung" else ist
        for c, v in enumerate([konto, text, named(group), *map(float, vals), float(plan), float(shown), float(dec), f"=SUM(D{r}:M{r})+O{r}"], 1): ws.cell(r, c, v)
        row[text] = r
        book("Regensburg", group, ist * 1000); plan_sum += plan * 1000; group_ist += shown
        prev_rg[group][0] += vals[8] * 1000; prev_rg[group][1] += vals[9] * 1000
    r += 1; subs.append(r); sub_sum += group_ist * 1000
    ws.cell(r, 2, f"Summe {group}")
    for c in "DEFGHIJKLMNOPQ": ws[f"{c}{r}"] = f"=SUM({c}{first}:{c}{r - 1})"
    for c in range(1, 18): ws.cell(r, c).font = BOLD
r += 1
ws.cell(r, 2, "Gesamtkosten")
for c in "DEFGHIJKLMNOPQ": ws[f"{c}{r}"] = "=" + "+".join(f"{c}{s}" for s in subs)
look(ws, r, 17, "F8CBAD")
for a in range(6, r + 1):
    for c in range(4, 18): ws.cell(a, c).number_format = "#,##0.0"
ws.cell(r + 2, 1, "Nov Ist: Stand 04.12.2025, ohne Abschreibungen und Löhne").font = Font(italic=True, size=9)
widths(ws, 8, 28, 17, *[8] * 13, 11); ws.freeze_panes = "D6"
books["rg"] = (wb, "Gerd Plattner", "Gerd Plattner", "2025-01-14T08:30:00", "2025-12-04T14:44:00")
totals.append(dict(file=F_RG, sheet=S_RG, row=r))
rg = units["Regensburg"]
cell = f"O{row['Gebäudereinigung']}"
plant("unit_scale", F_RG, S_RG, [2], ["A2"], "file", rg / 1000 - rg, "total", False, "All figures are in thousands of euros (T€); effect: they are added as if they were euros.")
plant("header", F_RG, S_RG, [4, 5], ["N4", "N5", "O5"], "column", plan_sum - rg, "total", False, "Months are columns with a two-line header; under Nov there is a Plan and an Ist column and only Ist counts; effect: the Plan column is taken.")
plant("total_row", F_RG, S_RG, subs, [f"O{s}" for s in subs], "rows", sub_sum, "total", False, "After each cost group there is a subtotal row (Summe Energie ...); effect: the November subtotals as they stand in the file are added too.")
plant("typo_amount", F_RG, S_RG, [row["Gebäudereinigung"]], [cell], "rows", D("4285") * 9, "total", True, "Cleaning costs 42.850 T€ in November after 4.1 to 4.4 T€ in every other month; the decimal point slipped, it was 4,285 euros.")
trap(F_RG, S_RG, [row["Energiesteuer-Erstattung"]], "A genuine negative amount: the energy tax refund comes every three months.")

# ---------------------------------------------------------------- Winterthur (CHF, Swiss notation, some rows in EUR)
F_WI, S_WI = "Winterthur_Aufwand_11-2025.xlsx", "Journal"
wi = bookings("""
Energie | Energiewerk Eulachtal | | Strom Halle 2, 2100, 3900, 10; Strom Büro, 380, 760, 10; Fernwärme, 1100, 2200, 12
Unterhalt | Tobelrain Maschinenservice | | Reparatur Abfüllanlage, 900, 2400, 0; Service Kompressor, 420, 980, 0; Ersatz Dichtungen, 120, 460, 0
Unterhalt | Wiesgrund Haustechnik | | Heizung entlüftet, 140, 320, 0; Storen repariert, 260, 690, 0
Verbrauchsmaterial | Altmoos Industriebedarf | | Schrauben und Dichtungen, 110, 480, 0; Handschuhe und Putzlappen, 80, 260, 0; Klebeband und Kartons, 190, 620, 0; Schmierfett, 60, 210, 0
Dienstleistungen Dritter | Reinigungsdienst Seematter | | Reinigung Büro und Halle November, 1650, 1950, 28
Dienstleistungen Dritter | Sicherheitsdienst Nordtor | | Kontrollgänge Wochenende, 640, 1180, 27
Temporärpersonal | Brühlmatt Personal AG | | Temporäreinsatz Montage KW 45, 2100, 3400, 10; Temporäreinsatz Montage KW 46, 2100, 3400, 17; Temporäreinsatz Montage KW 47, 2100, 3400, 24; Temporäreinsatz Montage KW 48, 2100, 3400, 28; Temporär Lager KW 45, 800, 1500, 10; Temporär Lager KW 46, 800, 1500, 17; Temporär Lager KW 47, 800, 1500, 24; Temporär Lager KW 48, 800, 1500, 28
Reisespesen | Spesen B. Zurkinden | | Bahnbillett Basel retour, 60, 140, 0; Verpflegung Kundenbesuch, 45, 130, 0
Reisespesen | Spesen L. Amrein | | Parkgebühren Zürich, 20, 60, 0; Bahnbillett Bern retour, 70, 150, 0
Frachten/Zoll | Transit Rheinfurt AG | | Sammelgut nach Regensburg, 780, 1400, 0; Verzollung Import, 180, 420, 0; Express Genf, 90, 240, 0; Sammelgut nach Lyon, 650, 1250, 0
Informatik | Netzwerk Kellermatt AG | | Serverwartung November, 520, 890, 5; Lizenzen CAD, 700, 1300, 5; Toner und Zubehör, 90, 260, 0
Miete | Immobilien Töpferhof AG | | Miete Lager November, 5200, 5900, 3; Miete Parkplätze November, 480, 720, 3
Versicherungen | Assekuranz Rothbühl | | Transportversicherung 4. Quartal, 880, 1300, 14
Weiterbildung | Kurszentrum Lindberg | | Kurs Erste Hilfe, 310, 640, 0
Entsorgung | Muldenservice Dättwil | | Mulde Altmetall, 210, 430, 0; Kehrichtabfuhr, 120, 260, 0
""", "CHF") + [
    extra(19, "Weiterbildung", "Kurszentrum Lindberg", None, "Kurs Arbeitssicherheit, 2 Personen", "1320.00", "void", "annulliert, Rechnung wird nicht bezahlt", "CHF"),
    extra(11, "Unterhalt", "Feinmechanik Ulrichshof GmbH", None, "Ersatzwelle Dosierpumpe", "1145.00", "eur1"),
    extra(20, "Verbrauchsmaterial", "Laborbedarf Hessenkamp GmbH", None, "Messbecher und Pipetten", "386.40", "eur2"),
    extra(25, "Reisespesen", "Hotel Drei Kastanien, Ulm", None, "2 Übernachtungen B. Zurkinden", "214.00", "eur3"),
]
wi.sort(key=lambda x: x["date"])
for x in wi:
    if x["what"] in ("Miete Parkplätze November", "Temporär Lager KW 46"): x["x"] = D("640") if "Miete" in x["what"] else D("1250")
remarks(wi, 9, "visiert LA", "visiert BZ", "ok LA")
wb = Workbook(); ws = wb.active; ws.title = S_WI
ws["A1"], ws["A2"] = "Ostermark Dosiertechnik AG, Winterthur", "Aufwandjournal November 2025"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=12), Font(size=12)
for c, h in enumerate(["Datum", "Beleg", "Kreditor", "Buchungstext", "Aufwandart", "Whg", "Betrag", "Bemerkung"], 1): ws.cell(4, c, h)
look(ws, 4, 8, "E2EFDA")
swiss = []
for r, x in enumerate(wi, 5):
    for c, v in enumerate([x["date"], f"WI-{4410 + r}", x["who"], x["what"], named(x["kind"]), x["cur"], float(x["x"]), x["note"] or None], 1): ws.cell(r, c, v)
    ws.cell(r, 1).number_format, ws.cell(r, 7).number_format = "DD.MM.YYYY", "0.00"
    if x["x"] >= 1000 or x["x"] % 1 == 0 and x["cur"] == "CHF":
        t = f"{x['x']:,.2f}".replace(",", "'" if len(swiss) % 4 else "’")
        if x["x"] % 1 == 0 and x["tag"] is None: t = t[:-2] + "–"
        ws.cell(r, 7, t).alignment = Alignment(horizontal="right"); swiss.append((r, x, t))
    if x["tag"]: row[x["tag"]] = r
    if x["tag"] != "void": book("Winterthur", x["kind"], eur(x["x"], x["cur"]))
widths(ws, 12, 11, 32, 36, 25, 6, 13, 40)
books["wi"] = (wb, "Livia Amrein", "Livia Amrein", "2025-11-03T09:12:00", "2025-12-02T17:01:00")
valid = [x for x in wi if x["tag"] != "void"]
eu = [x for x in valid if x["cur"] == "EUR"]
plant("currency", F_WI, S_WI, [4], ["F4"], "column", sum(x["x"] for x in valid) - units["Winterthur"], "total", True, "The Winterthur journal is in Swiss francs (column Whg); the November rate is only known to the person in charge.")
plant("currency", F_WI, S_WI, [row[t] for t in ("eur1", "eur2", "eur3")], [f"F{row[t]}" for t in ("eur1", "eur2", "eur3")], "rows", sum(eur(x["x"], "CHF") - x["x"] for x in eu), "total", False, "Three rows in the franc journal are in euros (column Whg); they must not be converted.")
plant("number_format", F_WI, S_WI, [r for r, *_ in swiss], [f"G{r}" for r, *_ in swiss], "rows", -sum(eur(x["x"], x["cur"]) for _, x, _ in swiss if x["tag"] != "void"), "total", False, f"Amounts from 1,000 and round amounts are text in Swiss notation (such as {', '.join(next(t for *_, t in swiss if k in t) for k in ("’", "'", ".–"))}); effect: they are skipped.")
plant("cancelled", F_WI, S_WI, [row["void"]], [f"H{row['void']}"], "rows", eur("1320.00", "CHF"), "total", False, "The remark says 'annulliert' (cancelled): the course invoice will not be paid, but the amount is still in the list.")

# ---------------------------------------------------------------- Administration and HR (CSV of the accounting software)
F_AD = "KST_4100_4200_Nov25.csv"
adm = bookings("""
Miete | Hausverwaltung Donaupark | | Miete Büro 3. OG November, 6900, 7400, 3; Miete Archivraum November, 380, 520, 3
Energie | Stadtenergie Donautal | | Strom Büro, 410, 760, 12; Heizung Abschlag, 520, 880, 12
EDV/Lizenzen | Softwarehaus Lindner & Pape | | Office-Lizenzen November, 1150, 1480, 4; Buchhaltungssoftware, 680, 940, 4; Supportstunden, 210, 560, 0
EDV/Lizenzen | Kopiertechnik Auwald | | Druckerwartung, 120, 290, 0
Rechts- u. Beratungskosten | Kanzlei Wernecke Obermaier | | Vertragsprüfung Lieferanten, 900, 2300, 0; Beratung Mahnverfahren, 280, 760, 0
Rechts- u. Beratungskosten | Steuerkanzlei Haberstroh | | Umsatzsteuer-Voranmeldung, 310, 480, 0; Vorbereitung Jahresabschluss, 1400, 2900, 0
Büromaterial | Bürobedarf Zellinger | | Papier und Ordner, 70, 210, 0; Toner schwarz, 110, 280, 0; Stempel und Etiketten, 30, 90, 0
Versicherungen | Assekuranzkontor Bellmann | | Elektronikversicherung, 420, 680, 7; Firmenrechtsschutz, 610, 990, 7
Reisekosten | Reisekosten M. Dannecker | | Bahnfahrt Frankfurt, 90, 180, 0; Hotel Frankfurt, 130, 260, 0
Reisekosten | Reisekosten E. Hirschauer | | Taxi und Parken, 25, 80, 0; Flug Sheffield, 210, 390, 0
Fremdleistungen | Gebäudeservice Kranich | | Reinigung Büro November, 780, 990, 28; Empfangsdienst, 1200, 1700, 28; Winterdienst Bereitschaft, 180, 320, 28
""")
for x in adm: x["kst"] = "4100"
hr = bookings("""
Fortbildung | Seminarhaus Lerchenfeld | | Seminar Arbeitsrecht, 480, 890, 0; Excel-Kurs 4 Teilnehmer, 620, 1100, 0; Ausbildereignung 1 TN, 390, 690, 0; Brandschutzhelfer Auffrischung, 260, 540, 0
Reisekosten | Reisekosten H. Gassner | | Bewerbertag Nürnberg, 80, 190, 0; Bahnfahrt Regensburg, 40, 95, 0
Fremdleistungen | Personalberatung Thönnes | | Suche Elektriker, 1500, 2600, 0; Eignungstests Azubis, 320, 640, 0
Fremdleistungen | Betriebsärztlicher Dienst Altmühl | | Vorsorgeuntersuchungen, 410, 830, 0
EDV/Lizenzen | Softwarehaus Lindner & Pape | | Zeiterfassung November, 290, 470, 4; Bewerberportal, 180, 360, 4
Büromaterial | Bürobedarf Zellinger | | Personalmappen, 40, 120, 0
Werbung/Messen | Anzeigenverlag Regental | | Stellenanzeige Mechatroniker, 520, 940, 0; Stellenanzeige Lager, 380, 720, 0; Azubimesse Standgebühr, 450, 890, 0
Rechts- u. Beratungskosten | Kanzlei Wernecke Obermaier | | Gutachten Betriebsvereinbarung, 780, 1600, 0
""")
for x in hr: x["kst"] = "4200"
book_ad = sorted(adm + hr + [dict(x, kst="4100") for x in (
    extra(5, "Fremdleistungen", "Hausverwaltung Donaupark", None, "Stellplätze November", "1140.00", "wrong"),
    extra(6, "Fremdleistungen", "Hausverwaltung Donaupark", None, "", "-1140.00", "storno"),
    extra(6, "Miete", "Hausverwaltung Donaupark", None, "Stellplätze November", "1140.00", "right"),
    extra(18, "Werbung/Messen", "Anzeigenverlag Regental", None, "Stellenanzeige Buchhalter/in, falsche KST, gehört zu 4200", "890.00", "to_hr"),
    extra(14, "Werbung/Messen", "Messebau Rintelmann GmbH", None, "Messestand Herbst, Re. RE-25-3381", "6480.00", "stand"),
    extra(20, "Büromaterial", "Bürobedarf Zellinger", None, "Gutschrift Fehllieferung", "-86.30", "back"),
)], key=lambda x: x["date"])
for i, x in enumerate(book_ad): x["no"] = str(51004402 + i)
by = {x["tag"]: x for x in book_ad if x["tag"]}
by["storno"]["what"] = f"Storno zu {by['wrong']['no']}, falsche Kostenart"
with open(OUT / F_AD, "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, delimiter=";", lineterminator="\r\n")
    w.writerow(["Buch.-Dat.", "Beleg", "KST", "KST-Bez.", "Kostenart", "Kreditor", "Buchungstext", "Betrag HW", "Wä"])
    for r, x in enumerate(book_ad, 2):
        w.writerow([f"{x['date']:%d.%m.%Y}", x["no"], x["kst"], {"4100": "Verwaltung", "4200": "Personal"}[x["kst"]], named(x["kind"]), x["who"], x["what"], de(abs(x["x"])) + ("-" if x["x"] < 0 else ""), "EUR"])
        if x["tag"]: row["ad_" + x["tag"]] = r
        if x["tag"] != "stand": book("HR" if x["kst"] == "4200" or x["tag"] == "to_hr" else "Administration", x["kind"], x["x"])
plant("text_note", F_AD, None, [row["ad_to_hr"]], [], "rows", 0, "split", False, "The text says 'falsche KST, gehört zu 4200' (wrong cost centre): the amount moves from Administration to HR.")
plant("duplicate", F_AD, None, [row["ad_stand"]], [], "rows", 6480, "total", True, "The invoice RE-25-3381 of the stand builder is booked in Administration and also in the Sales & Marketing file; it counts once, in Sales & Marketing.")
trap(F_AD, None, [row["ad_wrong"], row["ad_storno"], row["ad_right"]], "A booking, its reversal and the corrected booking: all three rows count as they are and add up to one payment.")

# ---------------------------------------------------------------- Sales & Marketing (US dates as text, dollars only visible in the cell format)
F_SM, S_SM = "Sales & Marketing costs November.xlsx", "Costs"
sm = bookings("""
Travel | Falkensee Travel | FT- | Hotel Lyon 2 nights P. Castellan, 240, 420, 0; Train Munich-Cologne K. Wendisch, 80, 170, 0; Rental car Milan P. Castellan, 190, 340, 0; Flight Vienna D. Haverland, 220, 410, 0; Hotel Vienna 1 night D. Haverland, 120, 210, 0
Trade fairs | Rheinhallen Messe GmbH | RM25- | Stand space spring fair first instalment, 4200, 5600, 0; Exhibitor passes, 180, 420, 0; Power connection stand B14, 260, 520, 0
Trade fairs | Cateringservice Goldacker | G- | Catering customer evening, 900, 1700, 0
Advertising | Fachverlag Hallenkamp | FH/ | Half-page ad November issue, 1400, 2300, 0; Online banner 4 weeks, 680, 1150, 0; Newsletter placement, 340, 640, 0
Advertising | Druckerei Immenthal | IM- | Brochures 2000 pcs, 1100, 1900, 0; Price lists, 260, 520, 0; Roll-up banner, 120, 260, 0
Agency fees | Kreativbüro Sandelholz | KS25- | Layout brochure, 780, 1500, 0; Photo retouching, 240, 560, 0; Website texts, 420, 980, 0; Campaign concept 2026, 1900, 3200, 0
Software | Softwarehaus Lindner & Pape | LP- | Address database, 140, 320, 0
Shipping | Averton Parcel Services | AP | Samples to Oslo, 60, 180, 0; Brochures to Sheffield, 90, 210, 0; Samples to Winterthur, 40, 130, 0
Office supplies | Bürobedarf Zellinger | Z- | Name badges, 40, 110, 0; Presentation folders, 80, 190, 0
""") + [
    extra(12, "Travel", "Falkensee Travel", None, "Flight Munich-Birmingham K. Wendisch", "348.60", "twin1") | dict(pre="FT-"),
    extra(12, "Travel", "Falkensee Travel", None, "Flight Munich-Birmingham P. Castellan", "348.60", "twin2") | dict(pre="FT-"),
    extra(10, "Trade fairs", "Messebau Rintelmann GmbH", "RE-25-3381", "Booth construction autumn fair", "6480.00", "stand", "bookkeeping has the original"),
    extra(24, "Advertising", "Studio Lindgrün", None, "Product photos new series", "3400.00", "tbc", "invoice not in yet, offer says 3,400.00 EUR"),
    extra(4, "Software", "Quillbay Software Inc.", "QB-20931", "CRM seats November", "1480.00", "usd1", cur="USD"),
    extra(6, "Trade fairs", "Lakeshore Expo Services", "L-5580", "Booth furniture Chicago", "2350.00", "usd2", cur="USD"),
    extra(17, "Travel", "Harlan Street Hotel, Chicago", "77120", "3 nights P. Castellan", "812.50", "usd3", cur="USD"),
    extra(20, "Software", "Quillbay Software Inc.", "QB-21044", "Webinar add-on", "240.00", "usd4", cur="USD"),
]
sm.sort(key=lambda x: x["date"])
number(sm)
remarks(sm, 9, "approved KW", "approved PC", "company card", "PO 45-2207")
wb = Workbook(); ws = wb.active; ws.title = S_SM
for c, h in enumerate(["Date", "Voucher", "Vendor", "Invoice no.", "What for", "Cost type", "Amount", "Comment"], 1): ws.cell(1, c, h)
look(ws, 1, 8, "404040", Font(bold=True, color="FFFFFF"))
swapped = D(0)
for r, x in enumerate(sm, 2):
    for c, v in enumerate([f"{x['date']:%m/%d/%Y}", f"SM-{610 + r}", x["who"], x["ref"], x["what"], named(x["kind"]), "tbc" if x["tag"] == "tbc" else float(x["x"]), x["note"] or None], 1): ws.cell(r, c, v)
    ws.cell(r, 7).number_format = "[$$-409]#,##0.00" if x["cur"] == "USD" else "[$€-2]\\ #,##0.00"
    if x["tag"]: row["sm_" + x["tag"]] = r
    v = eur(x["x"], x["cur"]); book("Sales & Marketing", x["kind"], v)
    if x["date"].day <= 12 and x["date"].day != 11: swapped += v
widths(ws, 12, 10, 32, 14, 44, 16, 14, 46); ws.freeze_panes = "A2"
books["sm"] = (wb, "Karla Wendisch", "Karla Wendisch", "2025-11-04T13:25:00", "2025-12-03T08:40:00")
usd = [x for x in sm if x["cur"] == "USD"]
usd_rows = [row[f"sm_usd{i}"] for i in range(1, 5)]
plant("currency", F_SM, S_SM, usd_rows, [f"G{r}" for r in usd_rows], "rows", sum(x["x"] - eur(x["x"], "USD") for x in usd), "total", True, "Four amounts are in US dollars, which only the cell format shows; the November rate is only known to the person in charge.")
plant("date_format", F_SM, S_SM, list(range(2, len(sm) + 2)), ["A1"], "column", -swapped, "total", False, "The dates are text in US order (month/day/year); effect: read day first, the rows from 1 to 12 November except the 11th fall into other months.")
plant("broken_cell", F_SM, S_SM, [row["sm_tbc"]], [f"G{row['sm_tbc']}"], "rows", -3400, "total", True, "The amount of the product photos is 'tbc'; the comment names an offer of 3,400.00 euros, which the person in charge confirms.")
trap(F_SM, S_SM, [row["sm_twin1"], row["sm_twin2"]], "Two flights on the same day at the same price for two travellers; both count.")
trap(F_SM, S_SM, [r for r, x in enumerate(sm, 2) if x["kind"] == "Agency fees"], "Agency fees are paid to a creative agency (marketing); they have nothing to do with the Agency labour (temporary staff) in Sheffield.")

# ---------------------------------------------------------------- group report of the previous month
F_OC, S_OC = "Group cost report 2025-10.xlsx", "October"
def last_month(spec): return {g: [amt(v * .85, v * 1.15), amt(v * .85, v * 1.15)] for g, v in spec.items()}
old = {
    "Sheffield": last_month({"Energy": 8900, "Maintenance": 6100, "Consumables": 3200, "External services": 4300, "Temporary staff": 16800, "Travel": 1500, "Freight": 4100, "IT & software": 1900, "Rent & leasing": 1800, "Training": 700, "Waste disposal": 900}),
    "Regensburg": {GROUP[g]: v for g, v in prev_rg.items()},
    "Winterthur": last_month({"Energy": 4900, "Maintenance": 4300, "Consumables": 1700, "External services": 2900, "Temporary staff": 15900, "Travel": 700, "Freight": 3100, "IT & software": 2100, "Rent & leasing": 6700, "Training": 600, "Waste disposal": 650}),
    "Administration": last_month({"Energy": 1300, "External services": 2900, "Travel": 800, "IT & software": 3200, "Rent & leasing": 8900, "Insurance": 1400, "Legal & consulting": 5200, "Office supplies": 400}),
    "HR": last_month({"External services": 3100, "Travel": 240, "IT & software": 620, "Training": 2400, "Marketing & trade fairs": 2200, "Office supplies": 90}),
    "Sales & Marketing": last_month({"Travel": 3300, "Freight": 420, "IT & software": 2100, "Marketing & trade fairs": 24500, "Office supplies": 260}),
    "R&D": last_month({"Consumables": 8200, "External services": 12400, "Travel": 1900, "IT & software": 5300, "Rent & leasing": 3100, "Training": 1100}),
}
wb = Workbook(); ws = wb.active; ws.title = S_OC
ws["A1"], ws["A2"] = "Ostermark Group - cost report October 2025", "Amounts in EUR. Group rates October: 1 GBP = 1.1478 EUR, 1 CHF = 1.0689 EUR, 1 USD = 0.8581 EUR"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=14), Font(italic=True, size=9)
for c, h in enumerate(["Unit", "Cost type", "Sep 2025", "Oct 2025", "Change"], 1): ws.cell(4, c, h)
look(ws, 4, 5, "1F4E78", Font(bold=True, color="FFFFFF"))
r, ends = 4, []
for unit, lines in old.items():
    first = r + 1
    for g, (a, b) in lines.items():
        r += 1
        for c, v in enumerate([unit, g, float(a), float(b), f"=D{r}-C{r}"], 1): ws.cell(r, c, v)
    r += 1; ends.append(r)
    ws.cell(r, 1, f"Total {unit}")
    for c in "CDE": ws[f"{c}{r}"] = f"=SUM({c}{first}:{c}{r - 1})"
    look(ws, r, 5, "DDEBF7")
r += 1
ws.cell(r, 1, "Total Group")
for c in "CDE": ws[f"{c}{r}"] = "=" + "+".join(f"{c}{e}" for e in ends)
look(ws, r, 5, "BDD7EE")
for a in range(5, r + 1):
    for c in (3, 4, 5): ws.cell(a, c).number_format = "#,##0.00"
widths(ws, 26, 26, 14, 14, 13); ws.freeze_panes = "A5"
books["oc"] = (wb, "Marius Dannecker", "Marius Dannecker", "2025-11-07T11:00:00", "2025-11-10T09:31:00")
totals += [dict(file=F_OC, sheet=S_OC, row=e) for e in ends + [r]]
prev = {u: sum(b for _, b in v.values()) for u, v in old.items()}
plant("missing_file", None, None, [], [], "file", 0, "nothing", True, "R&D is in the October report but sent nothing for November; the total is incomplete and October must be compared without R&D.")
plant("name_variant", F_RG, S_RG, [row[t] for _, v in ACC.items() for _, t, _ in v], ["C4"], "column", 0, "split", True, "Cost types have English, German and Swiss names (Leiharbeit / Agency labour / Temporärpersonal, EDV / IT / Informatik, HuB-Stoffe / Consumables ...), in all files; see aliases.")

finish([(F_SH, wb_sh, "Rachel Pemberly", "Rachel Pemberly", "2025-11-18T16:20:00", "2025-12-03T10:05:00"), (F_RG, *books["rg"]), (F_WI, *books["wi"]), (F_SM, *books["sm"]), (F_OC, *books["oc"])])
fl = lambda d: {k: float(v) for k, v in d.items()}
key = dict(month="2025-11", measure="costs", currency="EUR", party_type="category", total=float(sum(units.values())), units=fl(units),
           parties=fl({g: parties[g] for g in TYPES}), aliases={g: sorted(aliases[g]) for g in TYPES if aliases[g]},
           unit_aliases={"Sheffield": ["Ostermark Dosing Systems Ltd, Sheffield"], "Regensburg": ["Werk Regensburg"], "Winterthur": ["Ostermark Dosiertechnik AG, Winterthur"], "Administration": ["Verwaltung", "4100"], "HR": ["Personal", "4200"]},
           expected_units=UNITS, missing_units=["R&D"],
           previous=dict(month="2025-10", total=float(sum(prev.values())), units=fl(prev), like_for_like_total=float(sum(prev.values()) - prev["R&D"])),
           rates={c: float(v) for c, v in RATE.items() if c != "EUR"}, planted=planted, traps=traps, ordinary_total_rows=totals)
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(planted), "planted,", len(traps), "traps, total", key["total"])
