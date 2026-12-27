#!/usr/bin/env python3
"""set-8: writes files/ and key.json. Fixed seed, so every run gives the same content. Needs openpyxl and LibreOffice."""
import csv, datetime as dt, io, json, os, random, shutil, subprocess, tempfile, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
R = random.Random(81025)
RATE = {"EUR": D(1), "GBP": D("1.1482"), "CZK": D("0.0411"), "USD": D("0.8597")}
SEP_GBP, VAT = D("1.1515"), D("1.19")
F_GO, F_LE, F_BR = "KST 1100 Görlitz Buchungen 10-2025.xlsx", "Leeds costs 2025.xlsx", "brno_oct2025.csv"
F_IT, F_HR, F_LO = "IT spend Oct-25.xlsx", "Kostenstelle 2200 Okt 25.xlsx", "Logistics_GL_extract_202510.xlsx"
F_RE = "Group cost report 2025-09.xlsx"
GO, LE, BR, IT, HR, LO, MA = "Plant Görlitz", "Plant Leeds", "Plant Brno", "IT", "HR", "Logistics", "Marketing"
CC = {GO: 1100, LE: 1200, BR: 1300, IT: 2100, HR: 2200, LO: 2300, MA: 2400}
CAT = {  # canonical category: names used in the files
    "Personnel": ["Löhne und Gehälter", "Personalkosten", "wages", "Payroll"],
    "Energy & Water": ["Energie und Wasser", "Utilities", "energy"],
    "Maintenance": ["Instandhaltung", "Repairs", "maintenance", "Forklift maintenance"],
    "Materials & Supplies": ["Hilfs- und Betriebsstoffe", "Consumables", "consumables", "Packaging"],
    "External Services": ["Fremdleistungen", "Contractors", "services", "Consulting", "Zeitarbeit"],
    "Freight & Postage": ["Frachten und Porto", "Carriage", "transport", "Freight out", "Freight in", "Freight customs", "Courier"],
    "Rent & Leasing": ["Mieten und Leasing", "Rent and hire", "rent", "Warehouse rent"],
    "Software & Licences": ["SaaS", "Licences", "Software"], "IT Hardware": ["Hardware"], "Telecoms": ["Telefon/Internet"],
    "Travel": ["Reisekosten", "travel"], "Training": ["Weiterbildung", "training"], "Recruiting": ["Personalgewinnung"],
    "Insurance": ["Versicherungen", "insurance", "Cargo insurance"], "Waste Disposal": ["Entsorgung", "Waste", "waste"], "Office Supplies": ["Bürobedarf", "office"]}
CANON = {n: c for c, ns in CAT.items() for n in [c, *ns]}


def q(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def d(day, month=10):
    return dt.date(2025, month, day)


class Row:
    """One cost line. amt = its true net worth in its own currency (costs positive), eur() = what counts."""
    def __init__(s, date, who, kind, what, amt, note=None, **k):
        s.date, s.who, s.kind, s.what, s.amt, s.note = date, who, kind, what, q(amt), note
        s.no = s.tag = None
        s.cur, s.counts, s.unit = "EUR", True, None
        s.__dict__.update(k)

    def eur(s):
        x = s.amt * RATE[s.cur]
        assert abs(x) * 1000 % 10 != 5, (s.__dict__, "the last cent would hang on how a half cent is rounded")
        return q(x)


WD = [d(i) for i in range(1, 32) if d(i).weekday() < 5]
SEEN = set()


def filler(specs, notes=(), days=WD):
    """specs: supplier, cost type, "text|low|high|first day-last day; ..." (the days are optional) - one row per text."""
    out = []
    for who, kind, texts in specs:
        for t in texts.split("; "):
            what, lo, hi, *when = t.split("|")
            when = [x for x in days if not when or int(when[0].split("-")[0]) <= x.day <= int(when[0].split("-")[1])]
            while True:
                a = q(R.uniform(float(lo), float(hi)))
                if (who, a) not in SEEN:
                    break
            SEEN.add((who, a))
            out.append(Row(R.choice(when), who, kind, what, a, R.choice(notes) if notes and R.random() < 0.2 else None))
    return out


def tag(rows, *tags):
    return [r for r in rows if r.tag in tags]


# ---------------------------------------------------------------- Görlitz: journal in German
HB, INS, FL, FR = "Hilfs- und Betriebsstoffe", "Instandhaltung", "Fremdleistungen", "Frachten und Porto"
go = [
    Row(d(30, 9), "Hydraulik Dörstling GmbH", INS, "Reparatur Presse 4", 3480, tag="sept", counts=False),
    Row(d(1), "Leasinghaus Vierkant GmbH", "Mieten und Leasing", "Leasing Stapler, Vertrag 4471", 742, tag="lease"),
    Row(d(1), "Leasinghaus Vierkant GmbH", "Mieten und Leasing", "Leasing Stapler, Vertrag 4472", 742, tag="lease"),
    Row(d(1), "Immobilien Kranold GbR", "Mieten und Leasing", "Miete Halle 3", 6900),
    Row(d(6), "Assekuranz Hellberg AG", "Versicherungen", "Sach- und Ausfallversicherung, Jahresbeitrag 10/25 bis 09/26", 68400, tag="insurance"),
    Row(d(9), "Schmierstoffe Kandler GmbH", HB, "Hydrauliköl HLP 46, 4 Fass", 1842.5, tag="st1"),
    Row(d(13), "Schmierstoffe Kandler GmbH", HB, "Storno {st1}, falscher Betrag", -1842.5, tag="st2"),
    Row(d(13), "Schmierstoffe Kandler GmbH", HB, "Hydrauliköl HLP 46, 4 Fass, berichtigt", 1284.5, tag="st3"),
    Row(d(14), "Spedition Rabenbeck GmbH", FR, "Fracht Gussteile nach Leeds, RE RB-88213", 4385, tag="x_go", counts=False),
    Row(d(15), "Energieversorgung Sorbitz GmbH", "Energie und Wasser", "Strom, Abschlag Oktober", 27850),
    Row(d(15), "Energieversorgung Sorbitz GmbH", "Energie und Wasser", "Gas, Abschlag Oktober", 9640),
    Row(d(20), "Wasserverband Mittellauf", "Energie und Wasser", "Wasser und Abwasser", 1486.3),
    Row(d(22), "Energieversorgung Sorbitz GmbH", "Energie und Wasser", "Gutschrift Gas aus Jahresabrechnung 2024", -2316.4, tag="refund"),
    Row(d(17), "Lagertechnik Wittkopp GmbH", FR, "Umschlag Außenlager, 38 Paletten", 1265, "falsche Kostenstelle, gehört zu 2300", tag="move"),
    *[Row(d(x), "Personaldienst Quast GmbH", "Zeitarbeit", f"2 Aushilfen Montage KW {w}", a, tag="temp") for x, w, a in
      ((13, 41, 3264), (20, 42, 4080), (27, 43, 4080.5), (31, 44, 3916.8))],
    Row(d(31), "Lohnbuchhaltung", "Löhne und Gehälter", "Löhne Fertigung Oktober", 186420.35),
    Row(d(31), "Lohnbuchhaltung", "Löhne und Gehälter", "Gehälter Werksleitung und Büro Oktober", 52318),
    Row(d(31), "Lohnbuchhaltung", "Löhne und Gehälter", "Arbeitgeberanteile Sozialversicherung Oktober", 48977.62)]
SEEN |= {(r.who, r.amt) for r in go}
go += filler([
    ("Hydraulik Dörstling GmbH", INS, "Dichtungen Presse 2|240|620; Wartung Aggregat|900|1600; Schlauchwechsel|310|780"),
    ("Maschinenservice Pohlenz GmbH", INS, "Spindel Drehmaschine 5|3100|5200; Wartung Fräszentrum|1400|2300; Störung Förderband|380|900; Justage Prüfstand|450|1100"),
    ("Elektro Grünwedel", INS, "Leuchten Halle 1|620|1400; Schaltschrank Prüffeld|900|1900; Prüfung ortsfeste Anlagen|480|850"),
    ("Dachbau Lissner GmbH", INS, "Dachreparatur Halle 2|2100|3800"),
    ("Industriebedarf Rautzenberg KG", HB, "Schleifscheiben|190|460; Bohrer und Fräser|520|1450; Kleinteile|60|210; Reinigungsmittel|80|240; Handschuhe|70|190; Messschieber|150|380; Schrauben und Muttern|90|310"),
    ("Dichtungstechnik Wehrhan GmbH", HB, "O-Ringe|190|540; Gleitringdichtungen|1300|2700; Flachdichtungen|260|720"),
    ("Arbeitsschutz Mölders GmbH", HB, "Sicherheitsschuhe|280|690; Gehörschutz, Brillen|80|230"),
    ("Gebäudereinigung Blankert GmbH", FL, "Unterhaltsreinigung Oktober|3000|3600|28-30"), ("Werkschutz Radloff GmbH", FL, "Pforte und Streife Oktober|4900|5400|28-30"),
    ("Prüflabor Tessenow GmbH", FL, "Werkstoffprüfung|420|900; Druckprüfung Gehäuse|780|1600"),
    ("Spedition Rabenbeck GmbH", FR, "Fracht Bleche|580|1250; Fracht Motoren|900|1900; Fracht Muster|140|320"), ("Paketdienst Unterberg", FR, "Paketversand 1. Hälfte|60|190|16-20; Paketversand 2. Hälfte|60|190|30-30"),
    ("Reisekostenabrechnung", "Reisekosten", "Monteure, Kunde in Lyon|900|1700; Werksleitung, Messebesuch|410|880; Bahnfahrten|140|390; Kundendienst, Übernachtungen|320|760"),
    ("Schulungszentrum Weinhold", "Weiterbildung", "Kranschein, 3 Personen|720|1100; Schweißlehrgang|880|1500"),
    ("Entsorgung Kupke GmbH", "Entsorgung", "Späne und Schrott|240|690; Altöl|160|420; Gewerbeabfall|480|1100"),
    ("Bürobedarf Tellkamp", "Bürobedarf", "Papier und Toner|180|420; Ordner, Etiketten|40|110"),
    ("Telefondienst Lauschke GmbH", "Telefon/Internet", "Festnetz und Internet Oktober|610|720")],
    ["geprüft", "Bestellung liegt vor", "lt. Angebot", "Freigabe Werksleitung"], [x for x in WD if x.day not in (3, 31)])
go.sort(key=lambda r: r.date)
for i, r in enumerate(go):
    r.no, r.unit, r.note = 510031 + i, LO if r.tag == "move" else GO, r.note or None
for r in go:
    r.what = r.what.format(st1=f"Beleg {tag(go, 'st1')[0].no}")

# ---------------------------------------------------------------- Leeds: months as columns, GBP
LEEDS = [(4010, "Wages production", "Personnel", 61200, .03), (4020, "Salaries office", "Personnel", 18900, 0), (4030, "Employer's NI and pension", "Personnel", 11850, .02),
         (4040, "Overtime", "Personnel", 4300, .3), (4110, "Electricity", "Utilities", 13400, .08), (4120, "Gas", "Utilities", 5200, .25),
         (4130, "Water and sewerage", "Utilities", 312, .04), (4210, "Machine repairs", "Repairs", 4800, .35), (4220, "Building repairs", "Repairs", 1500, .5),
         (4230, "Calibration", "Repairs", 640, .3), (4310, "Lubricants and coolants", "Consumables", 2250, .2), (4320, "Seals and small parts", "Consumables", 3900, .25),
         (4330, "Protective clothing", "Consumables", 710, .4), (4340, "Packaging material", "Consumables", 1980, .2), (4410, "Agency staff", "Contractors", 5600, .4),
         (4420, "Cleaning", "Contractors", 1850, 0), (4430, "Site security", "Contractors", 2400, 0), (4510, "Inbound carriage", "Carriage", 2700, .25),
         (4520, "Courier and post", "Carriage", 420, .3), (4610, "Rent unit 7", "Rent and hire", 8750, 0), (4620, "Forklift hire", "Rent and hire", 1240, 0),
         (4710, "Travel and subsistence", "Travel", 1600, .5), (4720, "Training courses", "Training", 900, .6), (4810, "Insurance", "Insurance", 2150, 0),
         (4910, "General waste", "Waste", 680, .2), (4920, "Hazardous waste", "Waste", 1130, .35)]
le = []
for acc, line, group, base, noise in LEEDS:
    r = Row(d(31), acc, group, line, 0, cur="GBP", unit=LE, months=[q(base * (1 + noise * R.uniform(-1, 1))) for _ in range(10)])
    if line == "Water and sewerage":
        r.tag, r.months[9] = "water", D("315.00")
    r.amt = r.months[9]
    r.months += [D(round(base / 50) * 50), D(round(base * (0.9 if base > 9000 else 1) / 50) * 50)]
    le.append(r)

# ---------------------------------------------------------------- Brno: CSV in CZK, English numbers
br = [
    Row(d(8), "Strojní servis Kadlčík s.r.o.", "maintenance", "Repair of CNC lathe 2", 64300, tag="dup_a", no="FV-2025-1187"),
    Row(d(21), "Strojní servis Kadlčík s.r.o.", "maintenance", "CNC lathe 2, repair", 64300, tag="dup_b", no="FV 2025/1187", counts=False),
    Row(d(31), "Payroll", "wages", "Production wages October", 1486300, novat=True), Row(d(31), "Payroll", "wages", "Office salaries October", 412500, novat=True),
    Row(d(31), "Payroll", "wages", "Social and health insurance October", 641870, novat=True), Row(d(14), "Energie Podháj a.s.", "energy", "Electricity October", 318400),
    Row(d(14), "Energie Podháj a.s.", "energy", "Gas October", 96800), Row(d(22), "Vodárna Lesnická a.s.", "energy", "Water October", 14380),
    Row(d(1), "Reality Kopanina s.r.o.", "rent", "Hall B and yard, October", 148000), Row(d(6), "Pojišťovna Horizont Morava a.s.", "insurance", "Building insurance, monthly rate", 21400, novat=True),
    Row(d(16), "Doprava Šindelka s.r.o.", "transport", "Castings from supplier", 18460, cz=True), Row(d(17), "Ložiska Hruboň s.r.o.", "consumables", "Bearings", 7320.5, cz=True),
    Row(d(17), "Úklid Bystřička s.r.o.", "services", "Window cleaning", 9600, cz=True), Row(d(20), "Nástroje Vrbka s.r.o.", "consumables", "Milling cutters", 26815, cz=True),
    Row(d(20), "Papírnictví Modlan", "office", "Paper, toner", 860, cz=True), Row(d(21), "Odpady Zelinka s.r.o.", "waste", "Scrap containers", 11240, cz=True)]
SEEN |= {(r.who, r.amt) for r in br}
br += filler([
    ("Strojní servis Kadlčík s.r.o.", "maintenance", "Service of milling machine|14000|22000; Hydraulic unit, repair|19000|37000; Conveyor, new belt|28000|41000"),
    ("Elektro Dubnar s.r.o.", "maintenance", "Lighting hall B|6500|12500; Inspection of cabinets|3100|5900; Crane control|15500|27500"),
    ("Ložiska Hruboň s.r.o.", "consumables", "Ball bearings|7900|18500; Shaft seals|1900|6100; V-belts|2300|5200; Roller bearings|9200|22800"),
    ("Nástroje Vrbka s.r.o.", "consumables", "Drills|2400|7600; Indexable inserts|9800|24500; Gauges|5100|13500; Collets|3300|8900; Grinding wheels|4200|9700"),
    ("Oleje Kavan s.r.o.", "consumables", "Cutting oil|9600|17500; Hydraulic oil|14800|24500; Grease|2100|5200"), ("Úklid Bystřička s.r.o.", "services", "Cleaning October|31000|36000|29-31"),
    ("Ostraha Kastelan s.r.o.", "services", "Night watch October|52000|58000|29-31"), ("Zkušebna Radimov s.r.o.", "services", "Pressure tests|11500|19800; Material tests|7400|12900"),
    ("Doprava Šindelka s.r.o.", "transport", "Pumps to customer in Linz|14800|23500; Steel from supplier|9800|17600; Pallets|2900|6400; Pumps to customer in Ostrava|8200|13900"),
    ("Balíky Expres Morava s.r.o.", "transport", "Parcels, first half|900|2600|16-20; Parcels, second half|900|2600|30-31"), ("Odpady Zelinka s.r.o.", "waste", "Used oil|4100|8800; Paper and foil|1200|3100"),
    ("Travel expenses", "travel", "Technicians, customer in Linz|9200|16400; Trade fair visit|6800|13800; Train tickets|1700|4100"),
    ("Školicí centrum Hájovna", "training", "Welding certificates|11500|21000; First aid course|6500|9800"), ("Papírnictví Modlan", "office", "Folders, labels|700|1900")],
    days=[x for x in WD if x.day != 28])
br.sort(key=lambda r: (r.date, r.who))
for i, r in enumerate(br):
    r.no, r.cur, r.unit = r.no or (f"INT-10-{i:02d}" if getattr(r, "novat", False) else f"FV-2025-{1141 + 3 * i}"), "CZK", BR
assert sum("1187" in r.no for r in br) == 2

# ---------------------------------------------------------------- IT: US dates as text, some rows in USD
NOTES_IT = ["PO 45-0871", "renewal", "paid monthly", "approved by M. Farrant", "for the sales team", "PO 45-0902"]
it = [
    Row(d(31), "Payroll", "Personnel", "IT team, October", 41870), Row(d(9), "Netzwerk Tillack GmbH", "Hardware", "2 access points for hall 3", 1980, "invoice not here yet", tag="tbc"),
    Row(d(7), "Paperstead Ltd", "SaaS", "Document archive, 40 users", 1140, "contract cancelled as of 31 Dec, this invoice is still ours to pay", tag="harmless"),
    Row(d(8), "Copperlane Security Ltd", "SaaS", "Virus protection, 310 devices", 2387.4, tag="like"), Row(d(23), "Copperline Systems GmbH", "Hardware", "Patch cables, racks", 1418.75, tag="like"),
    Row(d(2), "Ferncask Software Inc.", "SaaS", "CRM, 84 seats", 7560, cur="USD"), Row(d(6), "Quillstone Cloud Inc.", "SaaS", "Hosting, 14 servers", 5312.48, cur="USD"),
    Row(d(8), "Oakmere Analytics LLC", "SaaS", "Reporting tool, 30 users", 1920, cur="USD"), Row(d(15), "Quillstone Cloud Inc.", "SaaS", "Backup storage", 884.16, cur="USD"),
    Row(d(17), "Ferncask Software Inc.", "SaaS", "CRM, 6 more seats", 540, cur="USD"), Row(d(22), "Oakmere Analytics LLC", "Training", "Online course, 4 people", 1180, cur="USD"),
    Row(d(28), "Quillstone Cloud Inc.", "Consulting", "Migration support", 3600, cur="USD"), Row(d(30), "Ferncask Software Inc.", "SaaS", "E-mail add-on", 425.5, cur="USD"),
    Row(d(1), "Datenwerk Ahrens GmbH", "Licences", "ERP licences October", 9850), Row(d(3), "Relaytone Telecom GmbH", "Telecoms", "Data lines Görlitz, Leeds, Brno", 3260),
    Row(d(3), "Relaytone Telecom GmbH", "Telecoms", "Mobile phones, 58 lines", 1044.2)]
SEEN |= {(r.who, r.amt) for r in it}
it += filler([
    ("Systemhaus Brüggenolte GmbH", "Hardware", "3 notebooks|3400|4100; 2 monitors|430|620; Docking stations|690|1250; Printer, office 2nd floor|380|590; Server disks|940|1700; Keyboards, mice|120|260; Notebook, sales|1150|1390; Barcode scanners, hall 1|860|1480"),
    ("Netzwerk Tillack GmbH", "Consulting", "Firewall check|640|980; Network support, 2 days|1700|2100; Wifi survey Brno|1900|3100; Cabling, meeting room|410|760"),
    ("Softwarehaus Pieperkamp GmbH", "Consulting", "ERP support, 3 days|3300|3900; Interface to payroll|2100|5400; Report changes|1050|1900; Data clean-up|1300|2600; User support, 1 day|1100|1300"),
    ("Datenwerk Ahrens GmbH", "Licences", "Database licence, extension|1600|2600; Scanner module|390|720"), ("Copperline Systems GmbH", "Hardware", "Rack mounts|160|390"),
    ("Copperlane Security Ltd", "SaaS", "Spam filter October|390|700"), ("Relaytone Telecom GmbH", "Telecoms", "Roaming|180|520; Conference lines|90|170"),
    ("Seminarhaus Kettwich GmbH", "Training", "Admin course|1300|1900"), ("Travel expenses", "Travel", "Rollout Leeds|880|1350; Rollout Brno|390|720; Train tickets|110|290")], NOTES_IT)
it.sort(key=lambda r: r.date)
parked = [Row(d(28), "Systemhaus Brüggenolte GmbH", "Hardware", "4 notebooks, engineering", 5196), Row(d(29), "Softwarehaus Pieperkamp GmbH", "Consulting", "Month-end support, 3 days", 3240),
          Row(d(30), "Relaytone Telecom GmbH", "Telecoms", "Mobile phones, 3 new lines", 98.5)]
for i, r in enumerate(it + parked):
    r.no, r.unit = f"{R.randrange(10, 99)}-{40211 + 7 * i}", IT

# ---------------------------------------------------------------- HR: thousands of euros, Sep actual / Oct plan / Oct actual
HRL = [("Personalkosten", [("Gehälter Personalabteilung", 31.48, 32, 31.48), ("Arbeitgeberanteile", 6.61, 6.7, 6.61), ("Aushilfe Empfang", 1.2, 1.5, 1.35)]),
       ("Personalgewinnung", [("Stellenanzeigen online", 3.95, 4, 4.28), ("Personalberatung, Erfolgshonorar", 0, 6, 11.9), ("Reisekosten Bewerber", 0.31, 0.5, 0.47), ("Ausbildungsmesse, Stand", 0, 2, 2.15)]),
       ("Weiterbildung", [("Führungskräfteseminar", 2.8, 5, 5.6), ("Sprachkurse Englisch", 1.92, 2, 1.92), ("Lehrgänge Auszubildende", 2.7, 3, 3.24), ("Ersthelferkurse", 0, 1, 0.78)]),
       ("Fremdleistungen", [("Lohnabrechnung extern", 3.86, 3.9, 3.88), ("Betriebsarzt", 1.46, 1.5, 1.46), ("Beratung Arbeitsrecht", 4.4, 2, 2.94), ("Gesundheitstag, Dienstleister", 0, 1, 1.15)]),
       ("Reisekosten", [("Reisen HR-Team", 1.04, 1, 0.89), ("Reisen Betriebsrat", 0.38, 0.5, 0.63)]), ("Software", [("Zeiterfassung", 1.18, 1.2, 1.18), ("Bewerberportal", 0.54, 0.5, 0.54)]),
       ("Mieten und Leasing", [("Seminarraum", 0.36, 0.5, 0.72)]), ("Versicherungen", [("Gruppenunfallversicherung", 2.31, 2.3, 2.31)]), ("Bürobedarf", [("Büromaterial", 0.33, 0.3, 0.29)])]
hr = [Row(d(31), None, k, line, D(str(act)) * 1000, unit=HR, sep=sep, plan=plan, act=act, first=i == 0) for k, lines in HRL for i, (line, sep, plan, act) in enumerate(lines)]

# ---------------------------------------------------------------- Logistics: ledger view, costs with minus
lo = [
    Row(d(16), "Spedition Rabenbeck GmbH", "Freight out", "Castings Görlitz - Leeds", 4385, ref="RB-88213", tag="x_lo"), Row(d(31), "Payroll", "Payroll", "Warehouse team, October", 28640.8, ref="PR-10"),
    Row(d(1), "Lagerhaus Ebersroda GmbH", "Warehouse rent", "Hall 1, October", 9800, ref="25-1001"), Row(d(1), "Lagerhaus Ebersroda GmbH", "Warehouse rent", "Outdoor storage, October", 1350, ref="25-1002"),
    Row(d(9), "Kartonagen Wiesenthal GmbH", "Packaging", "Export crates", 1240, "amount incl. 19 % VAT", ref="KW 7714", tag="gross"),
    Row(d(15), "Staplerdienst Rohloff GmbH", "Forklift maintenance", "Yearly check, 6 forklifts", 780, "brutto gebucht, inkl. 19 % MwSt.", ref="2025-3318", tag="gross"),
    Row(d(23), "Kartonagen Wiesenthal GmbH", "Packaging", "Cartons and tape", 465, "amount incl. 19 % VAT", ref="KW 7760", tag="gross"),
    Row(d(14), "Spedition Rabenbeck GmbH", "Freight out", "Credit note, damaged pallet", -1120, ref="RB-GS-412", tag="credit"),
    Row(d(24), "Palettenkontor Nissen", "Packaging", "Returned euro pallets", -486, ref="P-2208", tag="credit"), Row(d(6), "Transportassekuranz Bolte AG", "Cargo insurance", "Cargo policy October", 1175, ref="TA-10/25")]
SEEN |= {(r.who, r.amt) for r in lo}
lo += filler([
    ("Spedition Rabenbeck GmbH", "Freight out", "Pumps to Lyon|2100|3300; Pumps to Turin|2300|3600; Spare parts Hamburg|420|890; Pumps to Malmö|2600|3900; Groupage Rotterdam|780|1450; Pumps to Gdansk|1300|2200; Spare parts Lille|650|1200; Pumps to Basel|1100|1900; Groupage Antwerp|720|1350; Pumps to Porto|3100|4600"),
    ("Aldwick Moor Haulage Ltd", "Freight in", "Leeds - Görlitz, KW 41|1900|2900|13-17; Leeds - Görlitz, KW 42|1900|2900|20-24; Leeds - Brno, KW 41|2100|3100|13-17; Leeds - Görlitz, KW 43|1900|2900|27-30; Leeds - Brno, KW 43|2100|3100|27-30"),
    ("Transporte Lauterer GmbH", "Freight in", "Brno - Görlitz, KW 41|460|980|13-17; Brno - Görlitz, KW 42|460|980|20-24; Brno - Görlitz, KW 43|460|980|27-30; Brno - Görlitz, KW 44|460|980|31-31")], ["2 stops", "urgent", "as agreed", "shared load"])
lo += filler([
    ("Zollagentur Mertesdorf", "Freight customs", "Export declarations, 9 pieces|210|420; Import GB, October|330|640|29-31; Export declarations, 4 pieces|95|200"),
    ("Eilkurier Nettelroth GmbH", "Courier", "Express parts, Lyon|140|390; Samples, Hamburg|35|90; Express parts, Leeds|180|390; Documents, Bern|40|85; Express parts, Brno|90|210; Samples, Vienna|45|110; Express parts, Malmö|170|360"),
    ("Kartonagen Wiesenthal GmbH", "Packaging", "Cartons|380|980; Stretch film|140|390; Edge protection|110|260"), ("Palettenkontor Nissen", "Packaging", "Euro pallets, 60 pieces|540|720; Euro pallets, 90 pieces|810|990"),
    ("Staplerdienst Rohloff GmbH", "Forklift maintenance", "Battery, truck 3|880|1250; Tyres, truck 1|310|560")])
lo.sort(key=lambda r: r.date)
n_rb = 88190
for i, r in enumerate(lo):
    r.unit, r.no = LO, 7300412 + i
    if not getattr(r, "ref", None):
        r.ref = f"RB-{n_rb + 2 * i}" if "Rabenbeck" in r.who else f"{R.randrange(1000, 9999)}/25"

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
        if title and (start is None or start == head + 1):
            x = ws.cell(head, c, title)
            x.font, x.fill = Font(name=font, bold=True, color=color), PatternFill("solid", fgColor=fill)
            x.alignment, x.border = Alignment(vertical="center"), Border(bottom=THIN)
            if isinstance(title, dt.date):
                x.number_format, x.alignment = "MMM-YY", Alignment(horizontal="right")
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
        n += 1
    return n


def total(ws, n, cells, label=None, fmt="#,##0.00", font="Calibri", at=1):
    if label:
        ws.cell(n, at, label).font = Font(name=font, bold=True)
    for c, f in cells.items():
        x = ws.cell(n, c, float(f) if isinstance(f, D) else f)
        x.font, x.number_format, x.border = Font(name=font, bold=True), fmt, Border(top=THIN)


BOOKS = []
wb = Workbook(); ws = wb.active; ws.title = "Buchungen"
text(ws, "A1", "Werk Görlitz, Kostenstelle 1100", 14, True, merge="A1:G1")
text(ws, "A2", "Buchungsjournal Oktober 2025, Beträge netto in EUR", 10, merge="A2:G2")
COLS = [("Datum", 11, "DD.MM.YYYY", lambda r, i: r.date), ("Beleg-Nr.", 10, None, lambda r, i: r.no), ("Lieferant / Empfänger", 33, None, lambda r, i: r.who),
        ("Kostenart", 27, None, lambda r, i: r.kind), ("Buchungstext", 58, None, lambda r, i: r.what), ("Betrag", 13, "#,##0.00", lambda r, i: r.amt), ("Bemerkung", 38, None, lambda r, i: r.note)]
CUT = 38
n = table(ws, 4, COLS, go[:CUT], fill="E2EFDA")
CARRY = [n, n + 1]
total(ws, n, {6: f"=SUM(F5:F{n - 1})"}, "Übertrag", at=5)
total(ws, n + 1, {6: f"=F{n}"}, "Übertrag", at=5)
end = table(ws, 4, COLS, go[CUT:], fill="E2EFDA", start=n + 2)
total(ws, end, {6: f"=F{n + 1}+SUM(F{n + 2}:F{end - 1})"}, "Summe Oktober", at=5)
ws.freeze_panes = "A5"
BOOKS.append((F_GO, wb, ("Anke Seiffert", "Anke Seiffert", "2025-01-06T07:50:00", "2025-11-04T13:26:00")))

wb = Workbook(); ws = wb.active; ws.title = "Costs 2025"
text(ws, "A1", "Plant Leeds - cost centre 1200", 14, True, "Arial")
text(ws, "A2", "Costs 2025, all figures in GBP, excluding VAT", 10, font="Arial")
text(ws, "D4", "Actual", 10, True, "Arial", "D4:M4", align="center")
text(ws, "N4", "Forecast", 10, True, "Arial", "N4:O4", align="center")
n = table(ws, 5, [("Acc.", 7, None, lambda r, i: r.who), ("Cost line", 28, None, lambda r, i: r.what), ("Group", 15, None, lambda r, i: r.kind)] +
          [(dt.date(2025, m, 1), 11.5, "#,##0.00", lambda r, i, m=m: D("3150.00") if r.tag == "water" and m == 10 else r.months[m - 1]) for m in range(1, 13)] +
          [("FY 2025", 13, "#,##0.00", lambda r, i: f"=SUM(D{i}:O{i})")], le, "Arial", "BDD7EE")
total(ws, n, {c: f"=SUM({L(c)}6:{L(c)}{n - 1})" for c in range(4, 17)}, "Total", font="Arial", at=2)
ws.freeze_panes = "D6"
BOOKS.append((F_LE, wb, ("Gareth Holmroyd", "Gareth Holmroyd", "2025-01-14T09:20:00", "2025-11-05T10:11:00")))

wb = Workbook(); ws = wb.active; ws.title = "October"
IT_COLS = [("Date", 12, None, lambda r, i: r.date.strftime("%m/%d/%Y")), ("Vendor", 32, None, lambda r, i: r.who), ("Inv #", 12, None, lambda r, i: r.no),
           ("Type", 12, None, lambda r, i: r.kind), ("What for", 38, None, lambda r, i: r.what), ("Amount", 12, "#,##0.00", lambda r, i: "tbc" if r.tag == "tbc" else r.amt),
           ("Cur.", 6, None, lambda r, i: r.cur), ("Comment", 58, None, lambda r, i: r.note)]
text(ws, "A1", "IT spend October 2025 (cost center 2100)", 13, True)
text(ws, "A2", "net amounts", 9, italic=True)
n = table(ws, 4, IT_COLS, it, fill="FCE4D6")
total(ws, n, {6: f"=SUM(F5:F{n - 1})"}, "Total")
ws.auto_filter.ref = f"A4:H{n - 1}"
wp = wb.create_sheet("Parked")
text(wp, "A1", "Parked", 13, True)
table(wp, 3, IT_COLS, parked, fill="FCE4D6")
wp.sheet_state = "hidden"
BOOKS.append((F_IT, wb, ("Dana Whitlock", "Dana Whitlock", "2025-10-01T14:02:00", "2025-11-04T18:37:00")))

wb = Workbook(); ws = wb.active; ws.title = "2200"
text(ws, "A1", "Kostenstelle 2200 Personalabteilung", 14, True, merge="A1:F1")
text(ws, "A2", "Werte in T€", 10, italic=True)
n = table(ws, 5, [("Kostenart", 20, None, lambda r, i: r.kind if r.first else None), ("Position", 34, None, lambda r, i: r.what), ("Ist", 14, "#,##0.00", lambda r, i: r.sep),
                  ("Plan", 12, "#,##0.00", lambda r, i: r.plan), ("Ist", 12, "#,##0.00", lambda r, i: r.act), ("Abw.", 12, "#,##0.00", lambda r, i: f"=E{i}-D{i}")], hr, fill="EDEDED")
text(ws, "C4", "Sept. 2025", 11, True, align="center")
text(ws, "D4", "Oktober 2025", 11, True, merge="D4:F4", align="center")
for r in hr:
    if r.first:
        size = sum(x.kind == r.kind for x in hr)
        if size > 1:
            ws.merge_cells(f"A{r.at}:A{r.at + size - 1}")
        ws.cell(r.at, 1).alignment = Alignment(vertical="top")
total(ws, n, {c: f"=SUM({L(c)}6:{L(c)}{n - 1})" for c in range(3, 7)}, "Summe")
BOOKS.append((F_HR, wb, ("Martina Oelke", "Martina Oelke", "2025-02-03T08:31:00", "2025-11-03T15:48:00")))

wb = Workbook(); ws = wb.active; ws.title = "Oct-25"
text(ws, "A1", "GL extract - cost centre 2300 Logistics", 12, True)
text(ws, "A2", "Period 10/2025, EUR, net unless noted; signs as in the ledger (expense -, income +)", 10)
n = table(ws, 4, [("Doc. no.", 10, None, lambda r, i: r.no), ("Posting date", 12, "DD/MM/YYYY", lambda r, i: r.date), ("Partner", 31, None, lambda r, i: r.who),
                  ("Account", 20, None, lambda r, i: r.kind), ("Text", 30, None, lambda r, i: r.what), ("Ref.", 12, None, lambda r, i: r.ref),
                  ("Amount", 13, "#,##0.00;-#,##0.00", lambda r, i: q(-r.amt * VAT) if r.tag == "gross" else -r.amt), ("Remark", 36, None, lambda r, i: r.note)], lo, fill="FFF2CC")
total(ws, n, {7: f"=SUM(G5:G{n - 1})"}, "Balance", "#,##0.00;-#,##0.00", at=5)
BOOKS.append((F_LO, wb, ("Finance Shared Services", "K. Ehrenfried", "2025-11-03T06:15:00", "2025-11-04T09:03:00")))

# September report: Leeds and HR come from their own files, the others are near October
sums = {u: {} for u in CC}
for r in go + br + it + parked + lo:
    if r.counts:
        c = CANON[r.kind]
        sums[r.unit][c] = sums[r.unit].get(c, 0) + r.eur()
SEP = {u: {c: q(v * D(str(round(R.uniform(0.86, 1.13), 4)))) for c, v in s.items()} for u, s in sums.items()}
SEP[GO].pop("Insurance")
for r in le:
    c = CANON[r.kind]
    SEP[LE][c] = SEP[LE].get(c, 0) + q(r.months[8] * SEP_GBP)
for r in hr:
    c = CANON[r.kind]
    SEP[HR][c] = SEP[HR].get(c, 0) + q(D(str(r.sep)) * 1000)
SEP[MA] = {"Personnel": D("18240.00"), "External Services": D("12615.80"), "Software & Licences": D("1290.00"), "Travel": D("2315.45"), "Freight & Postage": D("384.10"), "Office Supplies": D("412.25")}
wb = Workbook(); ws = wb.active; ws.title = "Sep 2025"
text(ws, "A1", "Tessmar Pumps Group - cost report September 2025", 14, True, merge="A1:F1")
text(ws, "A2", "by cost centre and category, EUR, net", 10, merge="A2:F2")
n, rep, ends = 5, [], []
for u, cc in CC.items():
    rows = [Row(d(30, 9), cc, u, c, v, bud=round(float(v) * R.uniform(0.92, 1.09) / 100) * 100, aug=q(float(v) * R.uniform(0.9, 1.1))) for c, v in sorted(SEP[u].items(), key=lambda x: list(CAT).index(x[0]))]
    e = table(ws, 4, [("CC", 7, None, lambda r, i: r.who), ("Unit", 16, None, lambda r, i: r.kind), ("Category", 24, None, lambda r, i: r.what), ("Actual Sep 25", 15, "#,##0.00", lambda r, i: r.amt),
                      ("Budget Sep 25", 15, "#,##0", lambda r, i: r.bud), ("Actual Aug 25", 15, "#,##0.00", lambda r, i: r.aug)], rows, fill="203764", color="FFFFFF", start=n)
    total(ws, e, {c: f"=SUM({L(c)}{n}:{L(c)}{e - 1})" for c in (4, 5, 6)}, f"Total {u}", at=2)
    ends.append(e)
    rep, n = rep + rows, e + 1
total(ws, n, {c: "=" + "+".join(f"{L(c)}{e}" for e in ends) for c in (4, 5, 6)}, "Group total", at=2)
text(ws, f"A{n + 2}", "Exchange rates September: 1 GBP = 1.1515 EUR, 1 CZK = 0.0409 EUR, 1 USD = 0.8555 EUR", 9)
text(ws, f"A{n + 3}", "All seven cost centres send their figures every month, by the fifth working day of the following month.", 9)
BOOKS.append((F_RE, wb, ("Group Controlling", "L. Verhaeghen", "2025-04-04T09:00:00", "2025-10-09T16:40:00")))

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
    tmp = Path(tempfile.mkdtemp(prefix="blind-set8-"))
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
w = csv.writer(buf, lineterminator="\r\n")
w.writerow("posting_date,document,supplier,cost_type,description,net_czk,vat_czk,gross_czk".split(","))
for i, r in enumerate(br, 2):
    r.at = i
    vat = D(0) if getattr(r, "novat", False) else q(r.amt * D("0.21"))
    style = (lambda x: f"{x:,.2f}".replace(",", "\u00a0").replace(".", ",")) if getattr(r, "cz", False) else (lambda x: f"{x:,.2f}")
    w.writerow([r.date.isoformat(), r.no, r.who, r.kind, r.what, style(r.amt), style(vat), style(r.amt + vat)])
(OUT / F_BR).write_bytes(buf.getvalue().encode("utf-8"))
stamp(OUT / F_BR, "2025-11-04T07:12:00")

# ---------------------------------------------------------------- key
ALL = go + le + br + it + parked + hr + lo
good = [r for r in ALL if r.counts]
units, parties, aliases = {}, {}, {}
for r in good:
    units[r.unit] = units.get(r.unit, D(0)) + r.eur()
    parties[CANON[r.kind]] = parties.get(CANON[r.kind], D(0)) + r.eur()
for r in ALL:
    if r.kind != CANON[r.kind]:
        aliases.setdefault(CANON[r.kind], set()).add(r.kind)
prev = {u: sum(s.values()) for u, s in SEP.items()}


def at(rows):
    return sorted(r.at for r in rows)


def eur(rows):
    return sum((r.eur() for r in rows), D(0))


def raw(rows):
    return sum((r.amt for r in rows), D(0))


PL = []


def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    PL.append(dict(id=f"p{len(PL) + 1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                   effect_on_total=float(q(effect)), changes=changes, needs_human=human, what=what))


usd = [r for r in it if r.cur == "USD"]
us = [r for r in it if r.date.day <= 12 and r.date.day != 10]
cz = [r for r in br if getattr(r, "cz", False)]
gross, temp = tag(lo, "gross"), tag(go, "temp")
water, tbc, move, sept, x_go, x_lo, dup = (tag(*x)[0] for x in ((le, "water"), (it, "tbc"), (go, "move"), (go, "sept"), (go, "x_go"), (lo, "x_lo"), (br, "dup_b")))
brg = [r for r in br if r.counts]
plan = sum(D(str(r.plan)) * 1000 for r in hr)
plant("currency", F_LE, "Costs 2025", [2], ["A2"], "sheet", raw(le) - eur(le), "total", True,
      "The whole Leeds sheet is in pounds; the October rate is in none of the files (the report only gives the September rate).")
plant("currency", F_BR, None, [], ["F1"], "file", raw(brg) - eur(brg), "total", True,
      "All Brno amounts are in Czech crowns; the October rate is in none of the files.")
plant("currency", F_IT, "October", at(usd), [f"F{i}" for i in at(usd)], "rows", raw(usd) - eur(usd), "total", True,
      "Eight invoices are in US dollars (column Cur.) between euro rows, and the total of the file simply adds dollars and euros; the October rate is in none of the files.")
plant("unit_scale", F_HR, "2200", [2], ["A2"], "sheet", raw(hr) / 1000 - raw(hr), "total", False,
      "The figures are in thousands of euros ('Werte in T€'), all other files are in whole currency units.")
plant("header", F_HR, "2200", [4, 5], ["D4", "D5", "E5"], "column", plan - raw(hr), "total", False,
      "Two-line header: under 'Oktober 2025' the plan stands before the actual figures, only the second 'Ist' column counts; the cost type is written only in the first line of each block.")
plant("sign", F_LO, "Oct-25", [2], ["G4"], "column", -2 * eur(r for r in lo), "total", False,
      "The ledger extract shows costs with a minus sign and credits with a plus sign, all other files show costs as positive amounts.")
plant("total_row", F_GO, "Buchungen", CARRY, [f"F{i}" for i in CARRY], "rows", 2 * raw(go[:CUT]), "total", False,
      "Two 'Übertrag' lines (amount carried forward at the page break) stand between the bookings and are not costs.")
plant("text_note", F_GO, "Buchungen", [move.at], [f"G{move.at}"], "rows", 0, "split", False,
      "The remark says that this booking is on the wrong cost centre and belongs to 2300, so it moves from Plant Görlitz to Logistics.")
plant("duplicate", F_GO, "Buchungen", [x_go.at], [f"F{x_go.at}"], "rows", x_go.eur(), "total", True,
      f"The haulier's invoice RB-88213 is also booked in {F_LO} (row {x_lo.at}); it counts once, and the person in charge says it is a Logistics cost.")
plant("duplicate", F_BR, None, at(tag(br, "dup_a", "dup_b")), [f"F{dup.at}"], "rows", dup.eur(), "total", False,
      "The same supplier invoice was booked twice, once as FV-2025-1187 and once as FV 2025/1187, with the same amount for the same repair.")
plant("other_month", F_GO, "Buchungen", [sept.at], [f"A{sept.at}"], "rows", sept.eur(), "total", False,
      "This invoice is dated 30 September 2025 and does not belong in October.")
plant("typo_amount", F_LE, "Costs 2025", [water.at], [f"M{water.at}"], "rows", q(D(3150) * RATE["GBP"]) - water.eur(), "total", True,
      "Water costs jump from about 310 to 3,150.00 in October; the person in charge confirms a slipped decimal point, the bill was 315.00 GBP.")
plant("number_format", F_BR, None, at(cz), [f"F{i}" for i in at(cz)], "rows", -eur(cz), "total", False,
      "Six rows are typed in Czech style ('18 460,00' with a space and a decimal comma) while the rest of the file uses '18,460.00'; if they are not understood they drop out.")
plant("date_format", F_IT, "October", at(us), [f"A{i}" for i in at(us)], "rows", -eur(us), "total", False,
      "Dates are text in American order (month first); read the European way these rows would fall into other months, for example 10/03/2025 into March.")
plant("hidden", F_IT, "Parked", at(parked), [f"F{i}" for i in at(parked)], "sheet", -eur(parked), "total", True,
      "A hidden sheet holds three October invoices that are not in the main list; the person in charge says they count.")
plant("broken_cell", F_IT, "October", [tbc.at], [f"F{tbc.at}"], "rows", -tbc.eur(), "total", True,
      "The amount says 'tbc' because the invoice had not arrived; the person in charge knows it, 1,980.00 EUR.")
plant("gross_net", F_LO, "Oct-25", at(gross), [f"G{i}" for i in at(gross)], "rows", sum(q(r.amt * VAT) - r.amt for r in gross), "total", False,
      "Three rows include 19 % VAT according to the remark, all other rows are net.")
plant("name_variant", F_GO, "Buchungen", [], ["D4"], "column", 0, "split", False,
      "Görlitz uses German cost types ('Instandhaltung', 'Frachten und Porto', ...) for the same categories that are English in the group report.")
plant("name_variant", F_GO, "Buchungen", at(temp), [f"D{i}" for i in at(temp)], "rows", 0, "split", True,
      "'Zeitarbeit' (temporary staff from an agency) is no category of the group report; the person in charge counts it as External Services, not as Personnel.")
plant("missing_file", F_RE, "Sep 2025", [r.at for r in rep if r.kind == MA] + [ends[-1]], [], "rows", 0, "nothing", False,
      "Marketing (cost centre 2400) is in the September report, which says that all seven cost centres send figures every month, but there is no October file from Marketing.")


def trap(file, sheet, rows, what):
    return dict(file=file, sheet=sheet, rows=rows, what=what)


TR = [trap(F_GO, "Buchungen", at(tag(go, "insurance")), "The insurance premium for a whole year (68,400.00) is by far the largest invoice, but it is real and is booked in one month."),
      trap(F_GO, "Buchungen", at(tag(go, "st1", "st2", "st3")), "Booking, reversal and corrected booking: all three rows stay, together they give the right 1,284.50."),
      trap(F_GO, "Buchungen", at(tag(go, "lease")), "Two leasing invoices with the same amount on the same day, but for two contracts (4471 and 4472): both count."),
      trap(F_GO, "Buchungen", at(tag(go, "refund")), "A real credit note from the gas supplier; the negative amount is right."),
      trap(F_IT, "October", at(tag(it, "harmless")), "The contract ends in December, but the remark itself says that this invoice still has to be paid."),
      trap(F_LE, "Costs 2025", [4], "The columns for November and December are a forecast; they are no bookings of a wrong month and have nothing to do with October."),
      trap(F_IT, "October", at(tag(it, "like")), "Copperlane Security Ltd and Copperline Systems GmbH are two different suppliers."),
      trap(F_LO, "Oct-25", at(tag(lo, "credit")), "The two amounts with a plus sign are credits, they reduce the costs of Logistics.")]

n_f = lambda m: {k: float(v) for k, v in m.items()}
units = {u: units[u] for u in CC if u in units}
key = dict(month="2025-10", measure="costs", currency="EUR", party_type="category", total=float(sum(units.values())), units=n_f(units),
           parties=n_f({c: parties[c] for c in CAT if c in parties}), aliases={c: sorted(aliases[c]) for c in CAT if c in aliases},
           unit_aliases={GO: ["Werk Görlitz", "Kostenstelle 1100", "KST 1100", "1100"], LE: ["Leeds", "cost centre 1200", "1200"], BR: ["Brno", "1300"], IT: ["cost center 2100", "2100"],
                         HR: ["Personalabteilung", "Kostenstelle 2200", "2200"], LO: ["cost centre 2300", "2300"], MA: ["2400"]},
           expected_units=list(CC), missing_units=[MA],
           previous=dict(month="2025-09", total=float(sum(prev.values())), units=n_f(prev), like_for_like_total=float(sum(prev.values()) - prev[MA])),
           rates={c: float(r) for c, r in RATE.items() if c != "EUR"}, planted=PL, traps=[dict(id=f"t{i:02d}", **t) for i, t in enumerate(TR, 1)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("set-8 written:", len(PL), "problems,", len(TR), "traps, total", key["total"])
