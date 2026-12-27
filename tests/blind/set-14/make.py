#!/usr/bin/env python3
"""set-14: costs by plant and department of an international filter maker, October 2025. Creates files/ and key.json."""
import csv, json, os, random, subprocess, tempfile, zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
R = random.Random(1410)
D = date
NUM, DAY = "#,##0.00", "DD.MM.YYYY"
RATE = {"GBP": 11482, "USD": 8594, "CHF": 10765, "EUR": 10000}          # October, ten-thousandths of a euro
RATE_SEP = {"GBP": 11465, "USD": 8526, "CHF": 10698, "EUR": 10000}

# ---------- helpers ----------
def eur(cents, cur, rate=RATE):
    """One row converted and rounded to cents; amounts that would end exactly on half a cent are not allowed."""
    q, rest = divmod(abs(cents) * rate[cur], 10000)
    assert rest != 5000 or cur == "EUR", (cents, cur)
    return (q + (rest > 5000)) * (1 if cents >= 0 else -1)
def tie(cents, cur, rate=RATE): return abs(cents) * rate[cur] % 10000 == 5000
def e(cents): return round(cents / 100, 2)

def line(ws, r, values, bold=False, fill=None, color=None, fmt=None, top=False, font="Calibri", size=11, italic=False):
    for c, v in enumerate(values, 1):
        x = ws.cell(r, c, v)
        x.font = Font(name=font, size=size, bold=bold, color=color, italic=italic)
        if fill: x.fill = PatternFill("solid", fgColor=fill)
        if top: x.border = Border(top=Side(style="thin", color="808080"))
        if fmt and c in fmt: x.number_format = fmt[c]

def widths(ws, ws_widths):
    for i, w in enumerate(ws_widths, 1): ws.column_dimensions[L(i)].width = w

def recalc(names):
    """LibreOffice computes the formulas so that cached values exist."""
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind5", "--headless", "--convert-to", "xlsx",
                        "--outdir", t, *[str(OUT / n) for n in names]], check=True, capture_output=True, timeout=300)
        for n in names: (OUT / n).write_bytes((Path(t) / n).read_bytes())

def finish(name, who, by, created, modified):
    """Document properties as the colleague's Excel would have left them."""
    ns = ('xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" '
          'xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"')
    core = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties {ns}><dc:creator>{who}</dc:creator>'
            f'<cp:lastModifiedBy>{by}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">{created}Z</dcterms:created>'
            f'<dcterms:modified xsi:type="dcterms:W3CDTF">{modified}Z</dcterms:modified></cp:coreProperties>')
    app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/'
           '2006/extended-properties"><Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')
    p, new = OUT / name, {"docProps/core.xml": core, "docProps/app.xml": app}
    with zipfile.ZipFile(p) as z: parts = [(n, new.get(n) or z.read(n)) for n in z.namelist()]
    with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
        for n, data in parts:
            i = zipfile.ZipInfo(n, (1980, 1, 1, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(i, data)
    stamp(name, modified)

def stamp(name, modified):
    t = datetime.fromisoformat(modified).replace(tzinfo=timezone.utc).timestamp()
    os.utime(OUT / name, (t, t))

# ---------- categories: the group report uses the English names on the left ----------
CAT = {"Energy": "Energie|Utilities", "Maintenance": "Instandhaltung|Repairs & maintenance|Unterhalt und Reparaturen", "Freight": "Frachten|Carriage|Transporte",
       "Temporary staff": "Leiharbeit|Agency staff|Temp labor|Temporärpersonal|Zeitarbeit", "IT": "EDV|Informatik", "Travel": "Reisekosten|Travel & subsistence|Reisespesen",
       "Rent and leasing": "Miete/Leasing|Rent & hire|Lease|Raumaufwand|Leasing|Rent|Miete", "Consulting": "Beratung|Professional fees|Beratungsaufwand",
       "Raw materials": "Rohstoffe|Materials|Raw material|Materialaufwand", "Packaging": "Verpackung|Verpackungsmaterial", "Waste disposal": "Entsorgung|Waste hauling",
       "Cleaning": "Reinigung|Janitorial", "Training": "Weiterbildung", "Apprentices": "Ausbildung|Lernende", "Insurance": "Versicherungen",
       "Office supplies": "Büromaterial|Stationery", "Testing and calibration": "Prüfmittel|Calibration|Testing|Prüfung und Kalibrierung"}
CANON = {v: k for k, vs in CAT.items() for v in [k, *vs.split("|")]}
used, live = set(), []                        # spellings that occur in the files; (unit, category, euro cents) that count
def count(unit, shown, cents):
    used.add(shown); live.append((unit, CANON[shown], cents))
sep, pos = {}, {}                             # September per (unit, category); rows of the planted problems
def note(tag, r): pos.setdefault(tag, []).append(r)
def workdays(a, b): return [a + timedelta(i) for i in range((b - a).days + 1) if (a + timedelta(i)).weekday() < 5]

# ---------- Regensburg: months as columns, plan and actual, thousands of euros ----------
FR = "Kosten_Werk_Regensburg_2025.xlsx"
REG = [("Rohstoffe", [(4001, "Filtervliese Polyester", 964), (4002, "Aktivkohle", 417), (4003, "Edelstahlgewebe", 382), (4004, "Klebstoffe und Harze", 126)]),
       ("Verpackung", [(4051, "Kartonagen", 98), (4052, "Folien und Etiketten", 41)]), ("Energie", [(4101, "Strom", 345), (4102, "Erdgas", 183), (4103, "Wasser und Abwasser", 32)]),
       ("Instandhaltung", [(4201, "Maschinen und Anlagen", 228), (4202, "Gebäude und Außenanlagen", 64), (4203, "Ersatzteile", 119)]),
       ("Frachten", [(4301, "Ausgangsfrachten", 276), (4302, "Eingangsfrachten", 84), (4303, "Paketdienste", 23)]),
       ("Leiharbeit", [(4401, "Leiharbeit Fertigung", 247), (4402, "Leiharbeit Lager", 79)]), ("EDV", [(4501, "Softwarelizenzen", 56), (4502, "Hardware und Wartung", 28)]),
       ("Reisekosten", [(4601, "Inland", 19), (4602, "Ausland", 34)]), ("Miete/Leasing", [(4701, "Hallenmiete", 215), (4702, "Stapler und Fahrzeuge", 49)]),
       ("Entsorgung", [(4751, "Sonderabfall", 52), (4752, "Restmüll und Papier", 14)]), ("Beratung", [(4801, "Gutachten und Beratung", 60)]), ("Reinigung", [(4811, "Gebäudereinigung", 64)]),
       ("Weiterbildung", [(4821, "Seminare und Lehrgänge", 21)]), ("Ausbildung", [(4831, "Azubis: Berufsschule, Prüfungen, Material", 37)]),
       ("Versicherungen", [(4841, "Sach- und Haftpflichtversicherung", 82)]), ("Büromaterial", [(4851, "Büromaterial", 9)]), ("Prüfmittel", [(4861, "Kalibrierung und Prüfmittel", 33)])]
wb = Workbook(); ws = wb.active; ws.title = "Kostenarten"
line(ws, 1, ["Werk Regensburg – Kosten nach Kostenarten 2025"], bold=True, size=14); ws.merge_cells("A1:C1")
line(ws, 2, ["Angaben in T€"], italic=True); line(ws, 3, ["Controlling Werk Regensburg"], size=9)
MON = "Jan Feb Mrz Apr Mai Jun Jul Aug Sep Okt Nov Dez".split()
line(ws, 5, ["Konto", "Kostenart", "Gruppe"] + [x for m in MON for x in (m, None)] + ["kumuliert"], bold=True, fill="DDEBF7")
line(ws, 6, [None, None, None] + ["Plan", "Ist"] * 12 + ["Ist"], bold=True, fill="DDEBF7")
for m in range(12): ws.merge_cells(start_row=5, end_row=5, start_column=4 + 2 * m, end_column=5 + 2 * m); ws.cell(5, 4 + 2 * m).alignment = Alignment(horizontal="center")
IST = [L(5 + 2 * m) for m in range(12)]; OCT, OCTPLAN = IST[9], L(22)
F, r, tops, reg_oct, reg_plan, reg_sub = {c: "#,##0.0" for c in range(4, 29)}, 7, [], [], [], []
for group, accounts in REG:
    first = r
    for konto, name, base in accounts:
        plan = [round(base * 1.02 / 5) * 5 if base > 50 else base] * 12
        ist = [base if name == "Hallenmiete" else max(1, round(base * R.uniform(.88, 1.12))) for _ in range(10)] + [None, None]
        cells = [v if v is None else v / 10 for p, i in zip(plan, ist) for v in (p, i)]
        if konto == 4811: cells[19] = 6480; note("typed", r); count("Regensburg", group, 648000)
        else: reg_oct.append(ist[9]); count("Regensburg", group, ist[9] * 10000)
        reg_plan.append(plan[9]); sep["Regensburg", CANON[group]] = sep.get(("Regensburg", CANON[group]), 0) + ist[8] * 10000
        line(ws, r, [konto, name, group] + cells + ["=" + "+".join(f"{c}{r}" for c in IST[:10])], fmt=F)
        if konto == 4811: typed_row = r
        r += 1
    if len(accounts) > 1:
        line(ws, r, ["*", group, None] + [f"=SUM({L(c)}{first}:{L(c)}{r-1})" for c in range(4, 29)], bold=True, fmt=F, top=True)
        tops.append(r); note("reg_total", r); reg_sub.append(sum(reg_oct[-len(accounts):])); r += 1
    else: tops.append(first)
line(ws, r, ["**", "Gesamt", None] + ["=" + "+".join(f"{L(c)}{t}" for t in tops) for c in range(4, 29)], bold=True, fmt=F, top=True, fill="DDEBF7"); note("reg_total", r)
reg_sub.append(sum(reg_oct) + 64800)
widths(ws, [8, 40, 17] + [8.5] * 24 + [11])
for c in range(4, 18): ws.column_dimensions[L(c)].hidden = True
ws.freeze_panes = "D7"; wb.save(OUT / FR)

# ---------- booking lists ----------
def book(rows, days, cur, notes):
    """One booking per text, written as 'text@low-high#day' (one number: fixed amount; no #day: any working day)."""
    out = []
    for s, cat, texts in rows:
        for t in texts.split("|"):
            t, _, day = t.partition("#"); text, _, span = t.partition("@"); lo, _, hi = span.partition("-")
            c = R.randint(int(lo) * 100, int(hi or lo) * 100)
            smooth = hi and R.random() < .3
            if smooth: c = round(c / 500) * 500
            while tie(c, cur): c += 500 if smooth or not hi else 1
            out.append(dict(d=D(2025, 10, int(day)) if day else R.choice(days), s=s, cat=cat, text=text, c=c, note=R.choice(notes) if R.random() < .2 else None, tag=None))
    return out
def special(d, s, cat, text, cents, note=None, tag=None, **k): return dict(d=d, s=s, cat=cat, text=text, c=cents, note=note, tag=tag, **k)

# ---------- Leeds: British ledger in pounds, dates as text ----------
FL = "Leeds cost ledger Oct 25.xlsx"
LEEDS = [("Loxfield Fibres Ltd", "Materials", "Meltblown media, 40 rolls@8600-9400|Needlefelt media, 25 rolls@4900-5600|Meltblown media, 32 rolls@6900-7500|Scrim fabric, 18 rolls@1900-2300|Nanofibre samples@140-260"),
         ("Tarnside Carbon Ltd", "Materials", "Activated carbon, 2 t@3500-3900|Carbon pellets, 1.5 t@2700-3100|Impregnated carbon, 800 kg@2300-2700"),
         ("Brindlecote Engineering Ltd", "Repairs & maintenance", "Replace bearings pleater 1@620-880|Compressor service@410-560|Hydraulic hoses press 3@280-390|Conveyor belt, line 1@1350-1700|Guard doors adjusted@180-260"),
         ("Stannery Electrical Ltd", "Repairs & maintenance", "Rewire control panel@900-1200|Emergency call-out, line 3@320-450|Light fittings, hall 2@540-720|PAT testing workshop tools@160-240"),
         ("Oxcombe Haulage Ltd", "Carriage", "Pallets to Rotterdam@980-1250|Pallets to Glasgow@420-560|Full load to Dublin@1450-1650|Pallets to Lille@880-1100|Collection from Hull docks@260-340|Pallets to Cardiff@390-480"),
         ("Swiftmoor Couriers", "Carriage", "Parcels w/c 6 Oct@110-190#10|Parcels w/c 13 Oct@110-190#17|Parcels w/c 20 Oct@110-190#24|Parcels w/c 27 Oct@110-190#31"),
         ("Marlowe Tennick Recruitment", "Agency staff", "Warehouse operatives, w/c 6 Oct@1850-2250#13|Warehouse operatives, w/c 13 Oct@1850-2250#20|Warehouse operatives, w/c 20 Oct@1850-2250#27|Fitter, 6 days@1560-1680"),
         ("Penmoor Energy Ltd", "Utilities", "Electricity, main meter@5900-6800|Gas, boiler house@1700-2200|Electricity, unit 4@620-780"), ("Harwater Services", "Utilities", "Water and sewerage@480-640"),
         ("Greyfell Software Ltd", "IT", "ERP support@1150-1350|Laptop replacements, 3 units@2100-2400|Backup service@240-310|Label printer driver work@150-210"),
         ("Dunmarsh Travel", "Travel & subsistence", "Hotel Regensburg, 2 nights@230-290|Flights to Munich, 2 persons@410-560|Mileage claim R. Ashby@60-130|Taxi and parking@35-70"),
         ("Quarrington Estates", "Rent & hire", "Rent unit 4@5850#1|Rent yard and parking@1240#1"), ("Wexmoor Plant Hire", "Rent & hire", "Scissor lift, 3 days@270-330|Generator hire, weekend@180-240"),
         ("Fennimore Hale LLP", "Professional fees", "Energy audit@1900-2300|Process consulting, 2 days@1800-2100"), ("Pellbrook Packaging Ltd", "Packaging", "Cartons 600x400, 2,000 pcs@1250-1480|Stretch film, 60 rolls@390-470|Pallet covers@180-240"),
         ("Ashgill Waste Services", "Waste disposal", "Skip exchange@260-330|Hazardous waste, spent carbon@720-900|Cardboard baler@140-180"), ("Brightmere Cleaning Co.", "Cleaning", "Office cleaning@880-980|Deep clean canteen@320-410|Window cleaning@160-210"),
         ("Hollin Bank Training", "Training", "First aid course, 4 staff@480-560|Forklift licence, 2 staff@640-760"), ("Harrowby Skills Centre", "Apprentices", "College fees, 3 apprentices@750-840|Tool kits for apprentices@310-390"),
         ("Corvane Insurance Brokers", "Insurance", "Motor fleet, monthly instalment@610-660|Property, monthly instalment@1180-1240"), ("Paperlark Supplies", "Stationery", "Paper and toner@140-210|Labels and folders@45-90|Whiteboard pens@18-30"),
         ("Trueline Calibration Ltd", "Calibration", "Pressure gauges, 12 pcs@420-520|Flow bench calibration@780-950")]
days = workdays(D(2025, 10, 1), D(2025, 10, 31))
lee = book(LEEDS, days, "GBP", ["ok CB", "checked, R. Ashby", "PO 45117", "approved by site manager", "PO 45160"]) + [
    special(D(2025, 10, 1), "Wexmoor Plant Hire", "Rent & hire", "Forklift hire, contract 4417", 48500, tag="twin"), special(D(2025, 10, 1), "Wexmoor Plant Hire", "Rent & hire", "Forklift hire, contract 4418", 48500, tag="twin"),
    special(D(2025, 10, 9), "Brindlecote Engineering Ltd", "Repairs & maintenance", "Gearbox overhaul line 2", 231640, "PO 45098", "dup", ref="BE-20871"),
    special(D(2025, 10, 16), "Dunmarsh Travel", "Travel & subsistence", "Train to Hull", 14860, "customer meeting cancelled, fare non-refundable", "fare"),
    special(D(2025, 10, 21), "Loxfield Fibres Ltd", "Materials", "Credit note, 6 damaged rolls sent back", 194250, None, "credit", ref="CN-0318"),
    special(D(2025, 10, 24), "Brindlecote Engineering Ltd", "Repairs & maintenance", "Overhaul of gearbox, line 2", 231640, None, "dup", ref="BE-20871"),
    special(D(2025, 10, 28), "Tarnside Carbon Ltd", "Materials", "Activated carbon, 4 t", 736000, "pro forma only, proper invoice to follow in November", "proforma", ref="PF-1175")]
lee.sort(key=lambda j: j["d"]); v = 1030
SHORT = {s[0]: "".join(w[0] for w in s[0].split()[:2]) for s in LEEDS}
wb = Workbook(); ws = wb.active; ws.title = "Ledger"
line(ws, 1, ["Ferrolund Filtration UK Ltd, Leeds plant"], bold=True, font="Arial", size=12); line(ws, 2, ["Cost ledger October 2025"], font="Arial", size=10)
line(ws, 4, ["Date", "Voucher", "Supplier", "Supplier ref", "Description", "Cost type", "Net £", "VAT £", "Gross £", "Comment"], bold=True, fill="FCE4D6", font="Arial", size=10)
for r, j in enumerate(lee, 5):
    v += 1 if R.random() < .85 else 2
    ref = j.get("ref") or f'{SHORT[j["s"]]}-{R.randint(10200, 98700)}'
    vat = 0 if j["cat"] in ("Insurance", "Travel & subsistence", "Apprentices") else f"=ROUND(G{r}*0.2,2)"
    line(ws, r, [j["d"].strftime("%d/%m/%Y"), f"L-{v}", j["s"], ref, j["text"], j["cat"], e(j["c"]), vat, f"=G{r}+H{r}", j["note"]], fmt={7: NUM, 8: NUM, 9: NUM}, font="Arial", size=10)
    if j["tag"]: note(j["tag"], r)
    j["row"], first = r, j["tag"] != "dup" or len(pos["dup"]) == 1
    if j["tag"] != "proforma" and first: count("Leeds", j["cat"], eur(-j["c"] if j["tag"] == "credit" else j["c"], "GBP"))
    used.add(j["cat"])
line(ws, r + 2, ["Queries: accounts Leeds, ext. 330"], font="Arial", size=9)
widths(ws, [11, 9, 29, 12, 36, 21, 11, 10, 11, 48]); ws.freeze_panes = "A5"; wb.save(OUT / FL)

# ---------- Dayton: American export in dollars ----------
FY = "Dayton_AP_export_2025-10.csv"
DAYTON = [("Tallgrass Filter Media Corp.", "Raw material", "Polyester media, 30 rolls@6900-7600|Glass fiber media, 12 rolls@4800-5400|Polyester media, 45 rolls@10300-11200|Wire mesh, 22 coils@3900-4500"),
          ("Bluestem Resins Inc.", "Raw material", "Epoxy resin, 6 drums@2700-3100|Hot melt, 40 bags@1500-1800"), ("Beechwood Carton Co.", "Packaging", "Corrugated boxes, 3,000@2250-2600|Pallet wrap@310-390|Printed labels@260-340"),
          ("Kestrel Ridge Power", "Utilities", "Electric service, plant@7600-8700|Electric service, office@430-560"), ("Twin Forks Gas Co.", "Utilities", "Natural gas service@1300-1700"),
          ("Halvorsen Machine Repair Inc.", "Maintenance", "Press line repair@2100-2700|Conveyor belt replacement@1600-2000|Preventive maintenance, pleater 4@680-820|Air compressor rebuild@2900-3400|Dock door repair@390-520"),
          ("Tri-Creek Freight Lines", "Freight", "LTL to Atlanta@620-760|LTL to Chicago@440-560|Truckload to Houston@2300-2700|LTL to Denver@820-980|LTL to Tampa@740-900|LTL to St. Louis@410-500"),
          ("Speedwell Parcel", "Freight", "Parcels, week ending 10/04@130-230#6|Parcels, week ending 10/11@130-230#13|Parcels, week ending 10/18@130-230#20|Parcels, week ending 10/25@130-230#27"),
          ("Larkspur Staffing LLC", "Temp labor", "Packers, week ending 10/04@2300-2900#6|Packers, week ending 10/11@2300-2900#13|Packers, week ending 10/18@2300-2900#20|Packers, week ending 10/25@2300-2900#27|Forklift driver, 9 days@1700-1950"),
          ("Cobalt Ridge IT Solutions", "IT", "Managed IT service@1450|Firewall license renewal@760-880|Barcode scanners, 4@1100-1300"), ("Wheeler Business Travel", "Travel", "Airfare Dayton-Munich@1150-1480|Hotel Regensburg, 3 nights@390-470|Rental car Chicago@180-260|Meals trade show@140-220"),
          ("Edgemont Properties LLC", "Lease", "Warehouse lease@8750#1|Office lease@2150#1|Trailer parking@300#1"), ("Redbank Waste Hauling", "Waste hauling", "Dumpster swap@280-350|Scrap media haul-off@620-780|Oil and rags pickup@150-210"),
          ("Crestline Safety Training", "Training", "OSHA 10-hour course, 5 employees@850-990|Respirator fit test@320-400"), ("Prairie Oak Insurance Agency", "Insurance", "Workers comp, monthly@2150-2350|Property, monthly@1480-1560"),
          ("Deskside Office Supply", "Office supplies", "Toner and paper@160-240|Desk chairs, 2@310-390|Shipping labels@60-110"), ("Precise Point Calibration Lab", "Testing", "Burst test samples, 12@840-980|Scale certification@420-520"),
          ("Ridgeline Process Advisors", "Consulting", "Lean workshop, 2 days@2900-3300|Air permit paperwork@1100-1400")]
day = book(DAYTON, days, "USD", ["PO 7731", "approved KM", "PO 7748", "ACH"]) + [
    special(D(2025, 10, 7), "Beechwood Carton Co.", "Packaging", "Credit for crushed cartons", -18420, None, "paren"), special(D(2025, 10, 17), "Tri-Creek Freight Lines", "Freight", "Fuel surcharge credit", -9675, None, "paren"),
    special(D(2025, 10, 22), "Tallgrass Filter Media Corp.", "Raw material", "Return of 2 rolls", -74200, "RMA 118", "paren"),
    special(D(2025, 10, 14), "Precise Point Calibration Lab", "Testing", "Flow totalizer calibration", 68500, "PO 7741", "totalizer"),
    special(D(2025, 10, 31), "Maple Street Janitorial", "Janitorial", "Daily cleaning plant and office", 186000, "31 days @ $60.00", "zero")]
day.sort(key=lambda j: j["d"])
with open(OUT / FY, "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["Ferrolund Filtration Inc. - Dayton, OH"]); w.writerow(["AP Distribution Report 10/01/2025 - 10/31/2025 (US$)"]); f.write("\r\n")
    w.writerow(["Post Date", "Vendor", "Invoice No", "Description", "Category", "Amount", "Memo"])
    for r, j in enumerate(day, 5):
        shown = 1860000 if j["tag"] == "zero" else j["c"]
        w.writerow([j["d"].strftime("%m/%d/%Y"), j["s"], R.randint(10040, 99870), j["text"], j["cat"], f"(${-shown/100:,.2f})" if shown < 0 else f"${shown/100:,.2f}", j["note"] or ""])
        if j["tag"]: note(j["tag"], r)
        if j["d"].day <= 12 and j["d"].day != 10: note("us", r)
        j["row"] = r; count("Dayton", j["cat"], eur(j["c"], "USD"))
stamp(FY, "2025-11-04T21:16:00")

# ---------- Winterthur: one row per account in francs ----------
FW = "Winterthur Betriebsaufwand Okt.xlsx"
WIN = [(4000, "Filtermedien", "Materialaufwand", 4825040), (4010, "Hilfsstoffe und Kleber", "Materialaufwand", 638015), (4200, "Kartons und Paletten", "Verpackungsmaterial", 391270),
       (4700, "Speditionen", "Transporte", 784590), (4710, "Post und Kurier", "Transporte", 88435), (5810, "Kurse und Seminare", "Weiterbildung", 124000), (5820, "Lernende: Berufsschule, Material", "Lernende", 211560),
       (5900, "Temporäre Mitarbeitende", "Temporärpersonal", 386000), (6000, "Miete Werkhalle", "Raumaufwand", 1420000), (6010, "Miete Büro", "Raumaufwand", 360000), (6030, "Unterhaltsreinigung", "Reinigung", 248000),
       (6100, "Unterhalt Maschinen", "Unterhalt und Reparaturen", 912045), (6110, "Unterhalt Gebäude", "Unterhalt und Reparaturen", 173020), (6120, "Ersatzteile", "Unterhalt und Reparaturen", 296480),
       (6200, "Stapler und Lieferwagen", "Leasing", 167550), (6300, "Sachversicherungen", "Versicherungen", 198500), (6310, "Haftpflicht", "Versicherungen", 74250), (6400, "Strom", "Energie", 891425),
       (6410, "Fernwärme", "Energie", 237760), (6420, "Wasser", "Energie", 41890), (6460, "Kehricht und Sonderabfall", "Entsorgung", 156235), (6500, "Papier, Toner, Ordner", "Büromaterial", 51280),
       (6510, "Telefon und Internet", "Informatik", 68940), (6530, "Beratung und Treuhand", "Beratungsaufwand", 387200), (6570, "Lizenzen und Support", "Informatik", 421575), (6580, "Geräte", "Informatik", 134900),
       (6640, "Bahn, Flug, Hotel", "Reisespesen", 112645), (6700, "Kalibrierungen", "Prüfung und Kalibrierung", 220830)]
AS_TEXT = {4000, 4700, 6100, 6110, 6400, 6410, 6530, 6640}
wb = Workbook(); ws = wb.active; ws.title = "Oktober"
line(ws, 1, ["Ferrolund Filtration Schweiz AG, Winterthur"], bold=True, size=13, color="C00000"); line(ws, 2, ["Betriebsaufwand Oktober 2025, Beträge in Franken"])
line(ws, 4, ["Konto", "Bezeichnung", "Aufwandgruppe", "Okt 25", "Sep 25", "Budget Okt", "Bemerkung"], bold=True, fill="F2F2F2")
for r, (konto, name, group, c) in enumerate(WIN, 5):
    s = c if "Miete" in name else round(c * R.uniform(.9, 1.1) / 5) * 5
    while tie(s, "CHF", RATE_SEP): s += 5
    assert not tie(c, "CHF"), konto
    shown, rem = e(c), None
    if konto in AS_TEXT: shown = f"{c/100:,.2f}".replace(",", "'"); note("swiss", r)
    if konto == 5900: shown, rem = "pendent", "Rechnung der Temporärfirma noch offen, gem. Offerte 3'860.–"; note("pending", r)
    line(ws, r, [konto, name, group, shown, e(s), round(c / 100, -2), rem], fmt={4: NUM, 5: NUM, 6: "#,##0"})
    if isinstance(shown, str): ws.cell(r, 4).alignment = Alignment(horizontal="right")
    count("Winterthur", group, eur(c, "CHF")); sep["Winterthur", CANON[group]] = sep.get(("Winterthur", CANON[group]), 0) + eur(s, "CHF", RATE_SEP)
line(ws, r + 1, [None, "Total", None] + [f"=SUM({c}5:{c}{r})" for c in "DEF"], bold=True, fmt={4: NUM, 5: NUM, 6: "#,##0"}, top=True)
widths(ws, [8, 34, 27, 13, 13, 12, 56]); ws.freeze_panes = "A5"; wb.save(OUT / FW)

# ---------- Head Office: two halves of the month, German and English mixed, a filter left on ----------
F1, F2 = "HO_costs_Oct25_part1.xlsx", "HO_costs_Oct25_part2.xlsx"
HO = [("Reisebüro Sandbühel", "Travel", "Flug München-Manchester@290-420|Hotel Leeds, 2 Nächte@240-310|Flight Munich-Dayton@1150-1420|Train Munich-Zurich@95-160|Hotel Winterthur, 1 Nacht@150-190|Bahnfahrten Vertrieb@380-620|Hotel Dayton, 4 nights@610-740|Mietwagen Graz@130-180"),
      ("Datenhaus Veitl GmbH", "IT", "Cloud backup@210-260|Server hosting@880-960|Notebooks, 2 Stück@2100-2500|Support Buchhaltungssoftware@640-780|Datenleitung@310|Headsets, 6 Stück@390-470"),
      ("Hollerbusch Consulting GmbH", "Consulting", "Projekt Energieeffizienz, 3 Tage@3900-4300#9|Strategy workshop@2600-2900|Marktstudie Filter@4500-5200"), ("Übersetzungsbüro Kaltenegger", "Consulting", "Translation safety manuals@520-680|Übersetzung Produktblätter@390-520"),
      ("Kanzlei Dr. Moosrainer", "Consulting", "Rechtsberatung Mietvertrag@880-1100|Contract review Dayton lease@1200-1450|Markenanmeldung@640-780"), ("Grundbesitz Aschbichler KG", "Rent", "Büromiete@9400#1|Stellplätze, 14 Stück@1190#1|Archive storage@480#1"),
      ("Bürobedarf Zirngast", "Office supplies", "Papier und Toner@180-260|Office chairs, 3 pcs@690-840|Moderationskarten@35-60|Ordner und Register@45-80"), ("Gebäudeservice Wimmerl", "Cleaning", "Unterhaltsreinigung Büro@1350-1500|Window cleaning@290-360|Teppichreinigung@240-310"),
      ("Stromkontor Isartal", "Energy", "Strom Büro@980-1150|Fernwärme Büro@620-760"), ("Seminarhaus Ebenau", "Training", "Excel-Kurs, 6 Personen@900-1050|Leadership seminar, 2 persons@1700-1950"), ("Personalservice Tannhofer", "Temporary staff", "Reception cover, 2 weeks@1800-2100|Vertretung Buchhaltung@2300-2700"),
      ("Kurierdienst Samerberg", "Freight", "Courier to Graz@45-80|Eilkurier Regensburg@35-60"), ("Aufzugservice Hintermair", "Maintenance", "Aufzugwartung@260-320|Repair entrance door@180-260")]
GER = {"Travel": "Reisekosten", "IT": "EDV", "Consulting": "Beratung", "Rent": "Miete", "Office supplies": "Büromaterial", "Cleaning": "Reinigung", "Energy": "Energie", "Training": "Weiterbildung", "Temporary staff": "Zeitarbeit", "Freight": "Frachten", "Maintenance": "Instandhaltung"}
DEPT = {"IT": ["IT"], "Training": ["HR"], "Temporary staff": ["HR", "Finance"], "Rent": ["Management"], "Energy": ["Management"], "Cleaning": ["Management"], "Maintenance": ["Management"], "Consulting": ["Finance", "Management"]}
free = D(2025, 10, 3)                           # public holiday in Germany
hos = book(HO, [d for d in days if d not in (free, D(2025, 10, 15))], "EUR", ["Freigabe GF", "ok", "PO 2231", "Kopie abgelegt", "approved M. Lenz"])
for j in hos:
    j["dept"] = R.choice(DEPT.get(j["cat"], ["Finance", "Sales", "Management"]))
    if R.random() < .5: j["cat"] = GER[j["cat"]]
def half(first, extra): return sorted([j for j in hos if (j["d"].day < 15) == first] + extra, key=lambda j: j["d"])
both = [special(D(2025, 10, 15), "Datenhaus Veitl GmbH", "EDV", "Firewall, Austausch", 164350, tag="overlap", dept="IT"),
        special(D(2025, 10, 15), "Reisebüro Sandbühel", "Travel", "Flight Munich-Leeds, 2 persons", 71880, tag="overlap", dept="Sales"),
        special(D(2025, 10, 15), "Kanzlei Dr. Moosrainer", "Beratung", "Vertragsprüfung Lieferant", 98000, tag="overlap", dept="Finance")]
p1 = half(True, [special(D(2025, 10, 6), "Versicherungsmakler Obermoser", "Versicherungen", "Betriebs- und Produkthaftpflicht, Jahresprämie 10/2025-09/2026", 5840000, "einmal im Jahr fällig", "premium", dept="Finance"),
         special(D(2025, 10, 10), "Reisebüro Sandbühel", "Reisekosten", "Umsatzbonus 1. Halbjahr", -126000, None, "bonus", dept="Finance")]) + both
p2 = [dict(j) for j in both] + half(False, [special(D(2025, 10, 23), "Hollerbusch Consulting GmbH", "Consulting", "Projektabschluss Energieeffizienz", 405000, "noch brutto, 19 % Vorsteuer muss noch raus", "gross", dept="Management"),
         special(D(2025, 10, 20), "Ausbildungszentrum Rottmoos", "Ausbildung", "Kursgebühr Azubis 2. Lehrjahr", 126500, dept="HR"), special(D(2025, 10, 27), "Seminarhaus Ebenau", "Training", "Seminar Führung, Modul 2", 148000, dept="HR"),
         special(D(2025, 10, 29), "Personalservice Tannhofer", "Zeitarbeit", "Aushilfe Personalabteilung, 5 Tage", 113750, dept="HR")])
doc = 2204
for j in p1 + p2[3:]: doc += 1; j["doc"] = f"HO-{doc}"
for a, b in zip(both, p2): b["doc"] = a["doc"]; b["tag"] = "overlap2"
def write_ho(name, title, rows, filtered):
    wb = Workbook(); ws = wb.active; ws.title = "Bookings"
    line(ws, 1, ["Ferrolund Holding – Head Office / Zentrale"], bold=True, size=13); line(ws, 2, [title, None, None, None, None, "Total EUR", f"=SUBTOTAL(109,G5:G{4+len(rows)})"], bold=True, fmt={7: NUM})
    line(ws, 4, ["Doc.", "Date", "Dept.", "Supplier", "Text", "Category", "Amount EUR", "Remark"], bold=True, fill="E2EFDA")
    ws.auto_filter.ref = f"A4:H{4+len(rows)}"
    for r, j in enumerate(rows, 5):
        shown = 481950 if j["tag"] == "gross" else j["c"]
        line(ws, r, [j["doc"], j["d"], j["dept"], j["s"], j["text"], j["cat"], e(shown), j["note"]], fmt={2: DAY, 7: NUM})
        if j["tag"]: note(j["tag"], r)
        if filtered and j["dept"] == "HR": ws.row_dimensions[r].hidden = True; note("hidden", r)
        j["row"] = r; used.add(j["cat"])
        if j["tag"] != "overlap2": count("Head Office", j["cat"], j["c"])
    if filtered: ws.auto_filter.add_filter_column(2, sorted({j["dept"] for j in rows} - {"HR"}))
    widths(ws, [10, 11.5, 13, 31, 62, 18, 13, 44]); ws.freeze_panes = "A5"; wb.save(OUT / name)
write_ho(F1, "Costs 01.10.-15.10.2025, net", p1, False)
write_ho(F2, "Costs 15.10.-31.10.2025, net", p2, True)

# ---------- group report of September ----------
FG = "Group_cost_report_2025-09.xlsx"
UNITS = ["Regensburg", "Leeds", "Dayton", "Winterthur", "Head Office", "R&D Graz"]
GRAZ = {"Energy": 21, "Maintenance": 14, "IT": 26, "Travel": 12, "Rent and leasing": 64, "Consulting": 18, "Raw materials": 47, "Training": 6, "Testing and calibration": 71}
for u in ("Leeds", "Dayton", "Head Office"):    # September looks like October, but without the yearly premium
    for c in CAT:
        x = sum(v for a, b, v in live if (a, b) == (u, c) and v < 5000000)
        if x: sep[u, c] = round(x * R.uniform(.88, 1.1))
for c, x in GRAZ.items(): sep["R&D Graz", c] = round(x * 10000 * R.uniform(.9, 1.1)) + R.randint(0, 99)
sep_unit = {u: sum(v for (x, _), v in sep.items() if x == u) for u in UNITS}
wb = Workbook(); ws = wb.active; ws.title = "By unit"
line(ws, 1, ["Ferrolund Filtration Group"], bold=True, size=14); line(ws, 2, ["Cost report September 2025, all figures in EUR"])
line(ws, 4, ["Unit", "Aug 2025", "Sep 2025", "Change"], bold=True, fill="D9E1F2")
G = {2: NUM, 3: NUM, 4: "0.0%"}
for r, u in enumerate(UNITS, 5):
    line(ws, r, [u if u in ("Head Office", "R&D Graz") else f"Plant {u}", e(round(sep_unit[u] * R.uniform(.9, 1.08))), e(sep_unit[u]), f"=C{r}/B{r}-1"], fmt=G)
    if u == "R&D Graz": note("graz", r)
line(ws, 11, ["Group total", "=SUM(B5:B10)", "=SUM(C5:C10)", "=C11/B11-1"], bold=True, fmt=G, top=True)
line(ws, 13, ["Exchange rates September 2025: 1 GBP = 1.1465 EUR, 1 USD = 0.8526 EUR, 1 CHF = 1.0698 EUR"], italic=True, size=9); note("rates", 13)
widths(ws, [28, 16, 16, 11])
ws = wb.create_sheet("By category"); line(ws, 1, ["Costs by category, September 2025, EUR"], bold=True); line(ws, 3, ["Category", "Sep 2025"], bold=True, fill="D9E1F2")
for r, c in enumerate(CAT, 4): line(ws, r, [c, e(sum(v for (_, x), v in sep.items() if x == c))], fmt={2: NUM})
line(ws, r + 1, ["Group total", f"=SUM(B4:B{r})"], bold=True, fmt={2: NUM}, top=True); widths(ws, [28, 16])
wb.save(OUT / FG)

recalc([FR, FL, FW, F1, F2, FG])
finish(FR, "Controlling Regensburg", "Heike Brandlhuber", "2025-01-13T08:02:00", "2025-11-06T10:27:00"); finish(FL, "Carol Birtwhistle", "Carol Birtwhistle", "2025-10-01T08:15:00", "2025-11-04T16:02:00")
finish(FW, "Reto Nüesch", "Reto Nüesch", "2025-02-05T07:44:00", "2025-11-05T09:51:00"); finish(F1, "Marion Lenz", "Marion Lenz", "2025-10-16T07:58:00", "2025-10-16T11:20:00")
finish(F2, "Marion Lenz", "Praktikum HO", "2025-10-16T07:58:00", "2025-11-03T17:35:00"); finish(FG, "Group Controlling", "Group Controlling", "2025-10-07T09:00:00", "2025-10-09T14:12:00")

# ---------- key ----------
def total_of(rows, k=lambda j: j["c"]): return sum(k(j) for j in rows)
units = {u: sum(c for x, _, c in live if x == u) for u in UNITS if any(x == u for x, _, _ in live)}
parties = {p: sum(c for _, x, c in live if x == p) for p in CAT}
lee_live = [dict(j, c=-j["c"] if j["tag"] == "credit" else j["c"]) for j in lee if j["tag"] != "proforma" and j["row"] != pos["dup"][1]]
hidden = [j for j in p2 if j["dept"] == "HR"]
def tag(rows, t): return [j for j in rows if j["tag"] == t]
P = []
def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    P.append(dict(id=f"p{len(P)+1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope, effect_on_total=e(effect),
                  changes=changes, needs_human=human, what=what))
def at(col, t): return [f"{col}{r}" for r in pos[t]]
plant("unit_scale", FR, "Kostenarten", [2], ["A2"], "sheet", -999 * sum(reg_oct) * 10, "total", False, "The Regensburg table is in thousands of euros (T€), every other file is in single units.")
plant("header", FR, "Kostenarten", [5, 6], [f"{OCTPLAN}5", f"{OCT}6"], "column", sum(reg_plan) * 10000 - units["Regensburg"], "total", False,
      "The header has two lines and every month has a Plan and an Ist column; only Ist (actual) of October counts, taking the first column under Okt would report the plan.")
plant("total_row", FR, "Kostenarten", pos["reg_total"], at(OCT, "reg_total"), "rows", sum(reg_sub) * 10000, "total", False,
      "Lines marked * and ** are group sums and the grand total, although the sums carry the name of the group.")
plant("typo_amount", FR, "Kostenarten", pos["typed"], at(OCT, "typed"), "rows", 648000 * 999, "total", True, "Building cleaning in October was typed in euros (6480) in a table of thousands of euros; it is 6,480 euros.")
plant("currency", FL, "Ledger", [4], ["G4"], "column", sum(j["c"] - eur(j["c"], "GBP") for j in lee_live), "total", True, "The Leeds ledger is in pounds (only the £ in the header says so) and needs the October rate.")
plant("duplicate", FL, "Ledger", pos["dup"], at("D", "dup"), "rows", eur(231640, "GBP"), "total", False, "Supplier invoice BE-20871 was posted twice under two voucher numbers and with a slightly different text.")
plant("sign", FL, "Ledger", pos["credit"], at("G", "credit"), "rows", 2 * eur(194250, "GBP"), "total", False, "A credit note of a supplier is entered as a positive cost; it must reduce the costs.")
plant("text_note", FL, "Ledger", pos["proforma"], at("J", "proforma"), "rows", eur(736000, "GBP"), "total", False, "The comment says it is only a pro forma and the proper invoice follows in November, so it is not a cost of October.")
plant("currency", FY, None, [2], [], "column", sum(j["c"] - eur(j["c"], "USD") for j in day), "total", True, "The Dayton export is in US dollars and needs the October rate.")
plant("date_format", FY, None, pos["us"], [], "rows", -sum(eur(j["c"], "USD") for j in day if j["row"] in pos["us"]), "total", False,
      "Dates are written month first (10/02/2025 is 2 October); read day first these rows would fall into other months.")
plant("number_format", FY, None, pos["paren"], [], "rows", -sum(eur(j["c"], "USD") for j in tag(day, "paren")), "total", False, "Amounts in brackets such as ($184.20) are negative, they are credits.")
plant("typo_amount", FY, None, pos["zero"], [], "rows", eur(1860000, "USD") - eur(186000, "USD"), "total", False, "One zero too many: the memo says 31 days at 60 dollars, which is 1,860 dollars and not 18,600.")
win = [c for *_, c in WIN]
plant("currency", FW, "Oktober", [2], ["A2"], "sheet", sum(c - eur(c, "CHF") for c in win), "total", True, "The Winterthur table is in Swiss francs (the line under the title says Franken) and needs the October rate.")
plant("number_format", FW, "Oktober", pos["swiss"], at("D", "swiss"), "rows", -sum(eur(c, "CHF") for k, *_, c in WIN if k in AS_TEXT), "total", False,
      "Eight amounts are text with an apostrophe as thousands separator (48'250.40), so the printed total leaves them out.")
plant("broken_cell", FW, "Oktober", pos["pending"], at("D", "pending"), "rows", -eur(386000, "CHF"), "total", True, "Instead of an amount the cell says pendent (still open); the remark names the offer of 3'860 francs, which is to be used.")
plant("duplicate", F2, "Bookings", pos["overlap2"], at("A", "overlap2"), "rows", total_of(both), "total", False, f"The bookings of 15 October are in both Head Office files ({F1}, rows {pos['overlap'][0]} to {pos['overlap'][2]}), with the same document numbers.")
plant("hidden", F2, "Bookings", pos["hidden"], [], "rows", -total_of(hidden), "total", True, "A filter was left on and hides the bookings of the HR department; they are real costs, and the printed total leaves them out.")
plant("gross_net", F2, "Bookings", pos["gross"], at("G", "gross") + at("H", "gross"), "rows", 481950 - 405000, "total", False, "The remark says this one amount still includes 19 % VAT.")
plant("name_variant", FW, "Oktober", [4], ["C4"], "column", 0, "split", False,
      "Every file names the cost categories in its own language; Winterthur writes for example Raumaufwand (rent), Informatik (IT) and Lernende (apprentices).")
plant("missing_file", FG, "By unit", pos["graz"], [], "file", 0, "nothing", True, "R&D Graz is in the September report but has sent no file for October; the comparison must leave it out on both sides.")
T = [(F2, "Bookings", [2], "Part 1 and part 2 are the two halves of the month, not two versions of the same file: both count."),
     (F1, "Bookings", pos["premium"], "The yearly insurance premium is by far the largest booking but right, and it counts in full in October."),
     (F1, "Bookings", pos["bonus"], "A bonus of the travel agency is correctly negative."),
     (FL, "Ledger", pos["twin"], "Two forklifts with two contracts at the same price on the same day: both count."),
     (FL, "Ledger", pos["fare"], "The meeting was cancelled, not the cost: the train fare is not refunded and counts."),
     (FR, "Kostenarten", [typed_row + 1, typed_row + 2], "Weiterbildung (training of staff) and Ausbildung (apprentices) are two different categories."),
     (FG, "By unit", pos["rates"], "The exchange rates under the old report are those of September and must not be used for October."),
     (FY, None, pos["totalizer"], "A flow totalizer is a measuring device; the row is an ordinary booking, not a total.")]
have = [u for u in UNITS if u in units]
key = dict(month="2025-10", measure="costs", currency="EUR", party_type="category", total=e(sum(units.values())), units={u: e(units[u]) for u in have},
           parties={p: e(c) for p, c in sorted(parties.items())}, aliases={p: a for p, vs in sorted(CAT.items()) if (a := sorted(set(vs.split("|")) & used))},
           unit_aliases={"Regensburg": ["Plant Regensburg", "Werk Regensburg"], "Leeds": ["Leeds plant", "Plant Leeds"], "Dayton": ["Dayton, OH", "Plant Dayton"], "Winterthur": ["Plant Winterthur"],
                         "Head Office": ["HO", "Zentrale"], "R&D Graz": []},
           expected_units=UNITS, missing_units=["R&D Graz"],
           previous=dict(month="2025-09", total=e(sum(sep_unit.values())), units={u: e(sep_unit[u]) for u in UNITS}, like_for_like_total=e(sum(sep_unit[u] for u in have))),
           rates={c: RATE[c] / 10000 for c in ("CHF", "GBP", "USD")}, planted=P, traps=[dict(id=f"t{i:02d}", file=f, sheet=s, rows=r, what=w) for i, (f, s, r, w) in enumerate(T, 1)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("set-14 written:", len(P), "planted,", len(T), "traps, total", key["total"])
