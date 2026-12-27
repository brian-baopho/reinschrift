#!/usr/bin/env python3
"""Blind set 2: creates files/, key.json and human.md.

Costs of five departments of an international company, October 2025.
Deterministic: fixed random seed, fixed document dates.
Needs openpyxl and LibreOffice (soffice); LibreOffice stores the calculated
values of the formulas.

    python3 make.py
"""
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
SEED = 251031
rng = random.Random(SEED)

D = Decimal
GBP = D("1.1480")           # 1 GBP = 1.1480 EUR
USD = D("1.1640")           # 1 EUR = 1.1640 USD
VAT = D("1.19")


def r2(x):
    return D(x).quantize(D("0.01"), rounding=ROUND_HALF_UP)


def safe_r2(x):
    """rounds, but stops when a value lies so close to half a cent that floating point could round it differently"""
    frac = (abs(D(x)) * 100) % 1
    assert abs(frac - D("0.5")) > D("0.001"), f"too close to half a cent: {x}"
    return r2(x)


def oct_(d):
    return dt.date(2025, 10, d)


# ======================================================================== IT
BM, KS, DA, FN, PX, NS = ("Brightmoor Cloud Services Ltd", "Kestrelsoft GmbH", "Datenwerk Ahrenfels GmbH",
                          "Fernlicht Netze GmbH", "Pixelkade Devices B.V.", "Nordwall Securis GmbH")
TH, NA, AL, SR, CT = ("Bürotechnik Tonhäuser GmbH", "Norrby Analytics AB", "Altfeld Leasing GmbH",
                      "Systemhaus Rheinhöfe GmbH", "Caldbeck Telephony Ltd")
IT = [  # supplier, supplier invoice, description, qty, price, posting day, comment, tag
    (BM, "BCS-88120", "Virtual servers October", 1, "6480", 6, "", ""),
    (BM, "BCS-88133", "Object storage 40 TB", 1, "1240", 6, "", ""),
    (BM, "BCS-88171", "Domains and certificates", 6, "48", 9, "", ""),
    (BM, "BCS-88214", "Shared data platform October", 1, "1920", 20, "50 % share, other half is booked in R&D", "half"),
    (BM, "BCS-88240", "Test environment, 2 weeks", 1, "760", 23, "", ""),
    (KS, "KS-25-7714", "ERP user licences October", 64, "48.5", 2, "", ""),
    (KS, "KS-25-7733", "ERP consulting, interface warehouse (days)", 3, "1180", 8, "", ""),
    (KS, "KS-25-7790", "ERP maintenance", 1, "18600", 13, "contract period 01 Jan – 31 Dec 2026, invoiced in advance", "next_year"),
    (DA, "DA-10442", "Backup service October", 1, "895", 6, "", ""),
    (DA, "DA-10467", "Restore test", 1, "620", 17, "", ""),
    (FN, "FN-2510-031", "Fibre line October", 1, "389", 7, "building A", "twin"),
    (FN, "FN-2510-032", "Fibre line October", 1, "389", 7, "building B", "twin"),
    (FN, "FN-2510-077", "Firewall rental October", 1, "265", 21, "", ""),
    (PX, "PD-6620", "Laptop 14 inch", 6, "1189", 8, "", ""),
    (PX, "PD-6634", "Docking station", 10, "164", 9, "", ""),
    (PX, "PD-6641", "Monitor 27 inch", 12, "189.5", 14, "", "swapped"),
    (PX, "PD-6655", "Workstation for sensor lab", 4, "1684", 16, "wrong cost centre, please move to 4400 R&D", "move"),
    (PX, "PD-6672", "Headset", 15, "58.9", 17, "", ""),
    (PX, "PD-C118", "Credit note, 2 laptops returned", -2, "1189", 22, "", "credit"),
    (NS, "NS-4410", "Security monitoring October", 1, "2150", 2, "", ""),
    (NS, "NS-4438", "Penetration test web portal", 1, "7400", 24, "", ""),
    (NS, "NS-4452", "Awareness training, online seats", 120, "9.8", 28, "", ""),
    (NS, "NS-4460", "Access cards", 60, "3.9", 29, "", ""),
    (TH, "2025/3318", "Printer rental October", 9, "74.5", 1, "", ""),
    (TH, "2025/3342", "Toner black", 14, "62.8", 15, "", ""),
    (TH, "2025/3371", "Service call, printer 3rd floor", 1, "145", 23, "", ""),
    (NA, "NA-25-1071", "Dashboard licences October", 25, "36", 8, "", ""),
    (NA, "NA-25-1094", "Statistics package for test data", 1, "4350", 21, "", "two_departments"),
    (AL, "AL-90155", "Laptop leasing October", 84, "31.9", 1, "", ""),
    (AL, "AL-90156", "Server leasing October", 2, "412", 1, "", ""),
    (SR, "SR-25-0911", "Support hours, week 40", 14, "96", 6, "", ""),
    (SR, "SR-25-0934", "Support hours, week 41", 11, "96", 13, "", ""),
    (SR, "SR-25-0956", "Support hours, week 42", 17, "96", 20, "", ""),
    (SR, "SR-25-0978", "Support hours, week 43", 9, "96", 27, "", ""),
    (SR, "SR-25-0991", "Mail server migration, fixed price", 1, "3900", 29, "", ""),
    (SR, "SR-25-0997", "Support hours, week 44", 12, "96", 31, "", ""),
    (CT, "CT-7719", "Telephone system October", 1, "734.2", 7, "", ""),
    (CT, "CT-7733", "Mobile phone contracts", 47, "18.4", 15, "", ""),
    ("Kabeltechnik Ohmstede GmbH", "25-3307", "Network sockets, 2nd floor", 22, "41.5", 10, "", ""),
    ("Archivdienst Papenhoff GmbH", "AP 6110", "Scanning of contracts", 3, "210", 16, "", ""),
    ("Elektronikentsorgung Grünhagen GmbH", "EG-1188", "Disposal of old devices", 1, "380", 27, "", ""),
    ("Lernwerk Taubenheim GmbH", "LT-4021", "Spreadsheet course, seats", 8, "145", 13, "", ""),
    ("Batteriehandel Mühlacker Tor", "BM 77-10", "Replacement batteries for UPS", 4, "118.6", 9, "", ""),
]
it = []
for sup, inv, text, q, p, d, com, tag in IT:
    it.append(Rec(sup=sup, inv=inv, text=text, qty=q, price=D(p), d=oct_(d), com=com,
                  tag=tag, unit="IT", true=r2(q * D(p)), counts=True))
it.sort(key=lambda r: r.d)
for i, r in enumerate(it):
    r.doc = f"IT-25-{1040 + i}"
    r.shown = r.true
    if r.tag == "swapped":
        r.shown = D("2724.00")
        assert r.true == D("2274.00")
    if r.tag in ("next_year", "two_departments"):
        r.counts = False
    if r.tag == "move":
        r.unit = "R&D"

draft = [Rec(**vars(r)) for r in it if r.d <= oct_(14) and not r.tag]       # hidden sheet, state of mid-October

# ================================================================= Marketing
MONTHS = ["Jan", "Feb", "Mrz", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov*", "Dez*"]


def vary(lo, hi, share, forecast=False):
    """irregular monthly costs in thousand EUR, some months empty"""
    v = []
    for m in range(12):
        if m > 9:
            v.append(D(str(round((lo + hi) / 2, 1))) if forecast else None)
        else:
            v.append(D(str(round(rng.uniform(lo, hi), 3))) if rng.random() < share else None)
    return v


def fixed(x):
    return [D(x)] * 12


def only(**kw):
    return [D(kw[m]) if m in kw else None for m in ["jan", "feb", "mrz", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"]]


def with_oct(v, okt):
    v = list(v)
    v[9] = D(okt) if okt else None
    return v


MK = [  # supplier, topic, twelve months in thousand EUR, budget
    ("Agentur Blauwinkel GmbH", "Monatspauschale Betreuung", with_oct(fixed("2.4"), "24"), "28.8", "flat_fee"),
    ("Messebau Quernheide GmbH", "Messestand", only(mrz="18.24", okt="64.8"), "85", "fair"),
    ("Adlane Media Ltd", "Onlineanzeigen", with_oct(vary(3.8, 6.4, 1, True), "5.915"), "62", ""),
    ("Druckhaus Lindenthor GmbH", "Broschüren und Kataloge", with_oct(vary(0.9, 5.2, .7), "3.482"), "30", ""),
    ("Filmwerk Sonnborn GbR", "Produktvideos", only(feb="6.35", jun="7.1", sep="4.9"), "20", ""),
    ("Textkontor Elbufer GmbH", "Fachartikel und Newsletter", with_oct(vary(0.6, 1.9, .9, True), "1.264"), "16", ""),
    ("Sprachkontor Wilmsen GmbH", "Übersetzungen", with_oct(vary(0.3, 2.2, .8), "0.918"), "12", ""),
    ("Fotostudio Kirchrath", "Produktfotos", with_oct(vary(0.4, 1.6, .5), "1.12"), "8", ""),
    ("Werbemittel Tannbusch KG", "Give-aways", with_oct(vary(0.5, 3.4, .5), "2.745"), "18", ""),
    ("Fachverlag Morgenroth GmbH", "Anzeigen Fachpresse", with_oct(vary(1.8, 4.6, .7, True), "3.95"), "32", ""),
    ("Eventservice Halbrock GmbH", "Kundentage", only(mai="9.42", sep="3.61"), "15", ""),
    ("Webwerk Osterfeld GmbH", "Website-Wartung", fixed("1.15"), "13.8", ""),
    ("Kartonagen Wiedbruch GmbH", "Musterverpackungen", with_oct(vary(0.2, 0.9, .5), "0.436"), "4", ""),
    ("Hotel Eschenrieth", "Übernachtungen Messeteam", only(mrz="2.108", okt="3.264"), "6", ""),
    ("Spedition Lauenhagen GmbH", "Messetransporte", only(mrz="3.02", okt="4.18"), "8", ""),
    ("Marktforschung Delbrügge GmbH", "Kundenbefragung", only(apr="5.8", aug="5.8"), "12", ""),
    ("Newsletterdienst Postwind GmbH", "Versandplattform", fixed("0.349"), "4.2", ""),
    ("Bildagentur Lichtfang", "Bildrechte", with_oct(vary(0.1, 0.5, .6), "0.215"), "3", ""),
    ("Grafikbüro Nettelbrink", "Layout und Reinzeichnung", with_oct(vary(0.8, 2.6, .9, True), "1.88"), "20", ""),
    ("Suchwerk Digital GmbH", "Suchmaschinenoptimierung", fixed("1.8"), "21.6", ""),
    ("Catering Bachstelz GmbH", "Bewirtung Kundentage", only(mai="2.36", sep="0.845", okt="0.612"), "5", ""),
    ("Modellbau Fingerlos & Co. KG", "Exponate", only(feb="3.7", okt="2.95"), "8", ""),
    ("Pressedienst Halmstett GmbH", "Medienbeobachtung", fixed("0.42"), "5", ""),
    ("Textildruck Overkamp", "Messekleidung", only(mrz="0.94", okt="1.075"), "2.5", ""),
    ("Standbau-Verleih Uhlenbrock", "Displays und Möbel", with_oct(vary(0.3, 1.1, .4), "0.87"), "6", ""),
]
mk = []
for sup, topic, months, budget, tag in MK:
    true_oct = D("2.4") if tag == "flat_fee" else months[9]
    mk.append(Rec(sup=sup, text=topic, months=months, budget=D(budget), tag=tag, unit="Marketing", counts=True,
                  true=r2(true_oct * 1000) if true_oct else D("0.00"), sep=r2((months[8] or 0) * 1000)))

# ========================================================== People & Culture
JB, KR, AK, LW, CO, ZB, ED, BZ = ("Jobbrücke Ahlemann GmbH", "Personalberatung Kranichau GmbH", "Akademie Wiesenhorst GmbH",
                                  "Sprachschule Lingwell", "Coachingwerk Auental GmbH", "Zeitarbeit Burgwede GmbH",
                                  "Personaldienst Ellerhoop GmbH", "Betriebsarztzentrum Südhang GmbH")
HR = {
    "Recruiting": [
        (2, JB, "Stellenanzeige Elektroniker", "790", "", ""),
        (2, JB, "Stellenanzeige Vertriebsinnendienst", "890", "", ""),
        (8, KR, "Vermittlung Testingenieurin, Honorar", "9800", "", ""),
        (9, "Marlingford Search Ltd", "Suche Sales Manager UK, 2. Rate", "7250", "Reverse Charge, Rechnung ohne USt", "reverse"),
        (14, JB, "Stellenanzeige Einkauf", "845", "", ""),
        (16, KR, "Eignungstests, 4 Bewerber", "1160", "", ""),
        (21, "Hotel Eschenrieth", "Übernachtung Bewerber", "214", "", ""),
        (23, JB, "Anzeigenpaket Auszubildende", "1480", "", ""),
        (28, "Fotostudio Kirchrath", "Fotos Karriereseite", "680", "", ""),
    ],
    "Weiterbildung": [
        (6, AK, "Seminar Arbeitsrecht, 2 Personen", "1180", "", ""),
        (7, LW, "Englischkurs Fertigung", "960", "", ""),
        (13, AK, "Seminar Projektleitung", "1490", "", ""),
        (15, CO, "Führungskräfte-Coaching, 2 Tage", "3200", "", ""),
        (20, LW, "Deutschkurs neue Kollegen", "840", "", ""),
        (22, AK, "Ersthelferkurs, 12 Personen", "744", "", ""),
        (27, "Lernwerk Taubenheim GmbH", "Tabellenkalkulation, 8 Personen", "1260", "", ""),
        (30, CO, "Teamtag Qualitätssicherung", "1750", "", ""),
    ],
    "Zeitarbeit": [
        (6, ZB, "Versandhilfe KW 40", "2318.40", "", ""),
        (13, ZB, "Versandhilfe KW 41", "2541.60", "", ""),
        (14, ZB, "Empfang, Vertretung", "1376", "", ""),
        (20, ZB, "Versandhilfe KW 42", "2486.25", "", ""),
        (24, ED, "Montagehilfen, 2 Personen", "3912.50", "", ""),
        (27, ZB, "Versandhilfe KW 43", "2609.10", "", ""),
        (31, ZB, "Versandhilfe KW 44", "2274.30", "", ""),
        (31, ED, "Montagehilfen, Überstunden", "428.75", "", ""),
    ],
    "Gesundheit und Sonstiges": [
        (7, BZ, "Vorsorgeuntersuchungen", "1340", "", ""),
        (9, "Umzüge Trautmoor GmbH", "Umzug Mitarbeiterin", "2856.00", "inkl. 19 % USt", "gross"),
        (10, "Catering Bachstelz GmbH", "Betriebsfest", "4736.20", "Bruttobetrag lt. Rechnung (19 %)", "gross"),
        (16, BZ, "Grippeschutzimpfung", "912", "", ""),
        (17, "Rückenzentrum Vitalau GmbH", "Rückenkurs, 10 Termine", None, "Rechnung noch nicht da", "open"),
        (21, "Blumenhaus Tilsenfeld", "Blumen zu Jubiläen", "186", "", ""),
        (22, "Archivdienst Papenhoff GmbH", "Digitalisierung Personalakten", "1128", "", ""),
        (28, "Obsthof Lüttmoor", "Obstkörbe Oktober", "312", "", ""),
        (29, "Lohnbüro Dettenried GmbH", "Lohnabrechnung Oktober", "1965", "", ""),
    ],
}
hr = []
n = 1
for block, lst in HR.items():
    for d, sup, text, a, com, tag in lst:
        shown = r2(D(a)) if a else None
        hr.append(Rec(block=block, d=oct_(d), sup=sup, text=text, shown=shown, com=com, tag=tag, unit="People & Culture",
                      counts=a is not None, true=safe_r2(shown / VAT) if tag == "gross" else shown, doc=f"43-{n:03d}"))
        n += 1

# ============================================================= Facilities UK
HCL, HCA, PG, TM, QS, WE = ("Harrowmead Cleaning Ltd", "Harrowmead Catering Ltd", "Palegate Security Ltd",
                            "Thamesford Maintenance Ltd", "Quillstone Office Supplies Ltd", "Wessmoor Energy Ltd")
UK = [  # day, reference, payee, details, amount as in the account (costs are negative), tag, payee as written
    (1, "KE-1025", "Kennetside Estates LLP", "Rent October, Unit 4", "-14250.00", ""),
    (1, "KE-1026", "Kennetside Estates LLP", "Service charge October", "-1860.00", ""),
    (2, "TRF", "Ardenholt Sensorics SE", "Account top-up from head office", "50000.00", "topup"),
    (3, "HC-3301", HCL, "Cleaning week 40", "-612.00", ""),
    (3, "88120", HCA, "Canteen supplies", "-418.50", ""),
    (6, "PG-2207", PG, "Guard service week 40", "-1092.00", ""),
    (7, "WE-55102", WE, "Electricity October", "-2960.00", ""),
    (8, "TM-4471", TM, "Boiler service", "-1180.00", "paid_twice"),
    (8, "QS-7710", QS, "Paper and folders", "-236.40", ""),
    (9, "LW-0925", "Loddonbrook Water Ltd", "Water and sewage October", "-385.20", ""),
    (10, "HC-3318", HCL, "Cleaning week 41", "-640.00", "short"),
    (10, "88177", HCA, "Canteen supplies", "-392.30", ""),
    (13, "PG-2219", PG, "Guard service week 41", "-1120.00", ""),
    (14, "AL-3091", "Ascendale Lifts Ltd", "Lift inspection", "-475.00", ""),
    (14, "OB-118", "Osierbank Grounds Ltd", "Hedge cutting and leaves", "-560.00", ""),
    (15, "OD-6004", "Osmere Drainage Ltd", "Blocked drain, loading bay", "-342.00", ""),
    (16, "FF-1412", "Flintwick Fire Safety Ltd", "Extinguisher check, 38 units", "-494.00", ""),
    (17, "HC-3335", HCL, "Cleaning week 42", "-626.00", ""),
    (17, "88240", HCA, "Canteen supplies", "-431.80", ""),
    (17, "WE-R917", WE, "Refund, meter reading corrected", "312.40", "refund"),
    (20, "PG-2231", PG, "Guard service week 42", "-1064.00", ""),
    (21, "QS-7754", QS, "Meeting room chairs, 12", "-1428.00", ""),
    (22, "4471", TM, "Boiler service inv TM 4471", "-1180.00", "second_payment"),
    (22, "TM-4502", TM, "Replace pump, heating circuit 2", "-864.50", ""),
    (23, "WR-3310", "Wastebourne Recycling Ltd", "Skip hire, 2 collections", "-398.00", ""),
    (24, "HC-3352", HCL, "Cleaning week 43", "-654.00", "short"),
    (24, "88301", HCA, "Canteen supplies", "-407.10", ""),
    (27, "PG-2246", PG, "Guard service week 43", "-1148.00", ""),
    (27, "BX-20914", "Bexcombe Insurance Brokers Ltd", "Contents insurance October", "-735.00", ""),
    (28, "PP-6612", "Pennyford Pest Control Ltd", "Routine visit", "-145.00", ""),
    (28, "DD-4420", "Dunmere Decorators", "Repaint reception", "-1960.00", ""),
    (29, "TT-1107", "Tavistone Telecom Ltd", "Phone lines October", "-286.90", ""),
    (30, "QS-7789", QS, "Toner and envelopes", "-318.70", ""),
    (31, "HC-3369", HCL, "Cleaning week 44", "-618.00", ""),
    (31, "88365", HCA, "Canteen supplies", "-444.60", ""),
    (31, "PG-2258", PG, "Guard service week 44", "-1134.00", ""),
]
uk = []
for d, ref, sup, text, a, tag in UK:
    gbp = D(a)
    uk.append(Rec(d=oct_(d), ref=ref, sup=sup, name="HARROWMEAD CLNG" if tag == "short" else sup, text=text, shown=gbp,
                  tag=tag, unit="Facilities UK", counts=tag not in ("topup", "second_payment"),
                  cost=-gbp, true=safe_r2(-gbp * GBP)))

# ======================================================================= R&D
PJ, KA, PO, LQ, HT, CP, SV, EW = ("Photonik Jenahöhe GmbH", "Präzisionsteile Kammrodt GmbH", "Prüfinstitut Oderland GmbH",
                                  "Laborbedarf Quistdorf GmbH", "Halvorsen Test Labs Inc.", "Copperline Prototyping LLC",
                                  "Sierra Vale Components Inc.", "Elektronikvertrieb Wachtelhain GmbH")
MH, DD3, KD = "Messtechnik Halligsund GmbH", "3D-Druck Solmshof GmbH", "Kurierdienst Eilmar GmbH"
SH, LU, GE = "SH-4", "Lumen", "general"
RD = [  # posting day, vendor, vendor invoice, what for, project, currency, amount, note, tag, invoice date if special
    (2, KA, "25-0887", "Drilling jig", SH, "EUR", "1120", "", "late_invoice", dt.date(2025, 9, 29)),
    (2, "CAD-Haus Bergfried GmbH", "CB 5521", "CAD maintenance October", GE, "EUR", "540", "", "", None),
    (6, HT, "HTL-20771", "EMC pre-test, sensor head", SH, "USD", "4860", "", "", None),
    (6, LQ, "LQ 77123", "Gloves, wipes, solvents", GE, "EUR", "318.45", "", "", None),
    (7, PJ, "PJ-2510-14", "Laser diodes 905 nm", LU, "EUR", "3725", "", "", None),
    (7, CP, "118-2201", "PCB prototypes rev C", SH, "USD", "2315.40", "", "", None),
    (8, DD3, "S-4410", "Printed brackets, batch 1", SH, "EUR", "412.50", "", "", None),
    (8, KD, "E-30551", "Samples to test lab", SH, "EUR", "86.40", "", "", None),
    (9, "Leiterplatten Ohrental GmbH", "LO-1190", "PCB run 12", LU, "EUR", "1748", "", "", None),
    (9, "Ingenieurbüro Tessendorf", "T-25-31", "Heat flow simulation", LU, "EUR", "5600", "", "", None),
    (10, SV, "SV55810", "Pressure cells, 200 pcs", SH, "USD", "7940", "", "", None),
    (10, "Klebstofftechnik Wiehengrund GmbH", "KW-882", "Epoxy adhesive, 4 kg", GE, "EUR", "268", "", "", None),
    (13, KA, "25-0918", "Milled housings, 30 pcs", SH, "EUR", "2970", "", "", None),
    (13, "Gase Nordheide GmbH", "GN 40177", "Nitrogen, 2 cylinders", GE, "EUR", "94.60", "", "", None),
    (14, PO, "POL 4417", "Calibration of reference sensors", GE, "EUR", "1980", "", "", None),
    (14, MH, "MH-7306", "Reference pressure gauge", SH, "EUR", "2640", "", "", None),
    (15, "Patentkanzlei Rosenwerder", "2025-P-311", "Patent application, housing", SH, "EUR", "4280", "", "", None),
    (15, DD3, "S-4437", "Printed brackets, batch 2", SH, "EUR", "386", "", "", None),
    (16, CP, "118-2236", "Assembly of 40 boards", SH, "USD", "3180", "", "", None),
    (16, LQ, "LQ 77201", "Climate chamber hire, 2 weeks", LU, "EUR", "2480", "", "german_text", None),
    (17, EW, "EW-66120", "Microcontrollers, 500 pcs", SH, "EUR", "1935", "", "", None),
    (17, "Feinblech Auerstett GmbH", "FA-2290", "Sheet metal covers", LU, "EUR", "1096", "", "", None),
    (20, "Tidewell Foundry Inc.", "TF-3098", "Test wafers, lot 7", LU, "USD", "11450", "", "", None),
    (20, BM, "BCS-88214", "Shared data platform October", GE, "EUR", "1920", "50 % of this invoice, other half is IT", "half", None),
    (21, PJ, "PJ-2510-27", "Optical filters", LU, "EUR", "1264", "", "", None),
    (21, NA, "NA-25-1094", "Statistics package for test data", GE, "EUR", "4350", "", "two_departments", None),
    (22, PO, "POL 4431", "Drift measurement, 50 h", SH, "EUR", "1137.50", "", "german_text", None),
    (22, "Kabelkonfektion Rühlheim GmbH", "KR 9914", "Cable sets, 120 pcs", SH, "EUR", "1092", "", "", None),
    (23, HT, "HTL-20802", "Vibration test, series 2", SH, "USD", "6240", "", "", None),
    (23, "Normenverlag Kaltenhof", "NK-05518", "Update of standards", GE, "EUR", "238", "", "", None),
    (24, SV, "SV55867", "Connectors", SH, "USD", "612.75", "", "", None),
    (24, MH, "MH-7331", "Oscilloscope repair", GE, "EUR", "590", "", "", None),
    (27, KA, "25-0944", "Turned parts", LU, "EUR", "845.60", "", "", None),
    (27, DD3, "S-4469", "Printed brackets, batch 3", SH, "EUR", "455", "", "", None),
    (28, EW, "EW-66248", "Memory chips, 300 pcs", LU, "EUR", "1377", "", "", None),
    (28, KD, "E-30718", "Samples to foundry", LU, "EUR", "112.90", "", "", None),
    (29, LQ, "LQ 77340", "Lab bench, 180 cm", GE, "EUR", "1165", "", "", None),
    (30, "Klebstofftechnik Wiehengrund GmbH", "KW-901", "UV adhesive", LU, "EUR", "194.80", "", "", None),
    (31, "Ingenieurbüro Tessendorf", "T-25-34", "Tolerance study", SH, "EUR", "2350", "", "", None),
    (None, PJ, "PJ-2510-39", "Lens set, 2nd batch", LU, "EUR", "5310", "", "posted_november", dt.date(2025, 10, 30)),
]
rd = []
for d, sup, inv, text, proj, cur, a, note, tag, special_date in RD:
    posted = oct_(d) if d else dt.date(2025, 11, 4)
    inv_d = special_date
    while inv_d is None:
        x = posted - dt.timedelta(days=rng.randint(1, 6))
        inv_d = x if x.month == 10 and x.weekday() < 5 and x.day != 3 else (posted if posted.day <= 7 and rng.random() < .3 else None)
    amount = r2(D(a))
    rd.append(Rec(d=posted, inv_d=inv_d, sup=sup, inv=inv, text=text, proj=proj, cur=cur, shown=amount, com=note, tag=tag,
                  unit="R&D", counts=tag != "posted_november", true=amount if cur == "EUR" else safe_r2(amount / USD)))

# ============================================================ September report
mk_sep = sum(r.sep for r in mk)
SEPT = {"IT": D("71482.35"), "Marketing": mk_sep, "People & Culture": D("58240.10"), "R&D": D("66310.75"),
        "Facilities UK": D("47077.60")}
AUG = {"IT": D("69917.20"), "Marketing": sum(r2((r.months[7] or 0) * 1000) for r in mk), "People & Culture": D("54318.85"),
       "R&D": D("71206.40"), "Facilities UK": D("45890.15")}
GERMAN_UNIT = {"IT": "IT", "Marketing": "Marketing", "People & Culture": "Personal", "R&D": "F&E", "Facilities UK": "Gebäude UK"}
AGENCY, ADS, PRINT = "Agenturen und Dienstleister", "Anzeigen", "Druck, Foto und Film"
MK_TYPE = {"Adlane Media Ltd": ADS, "Fachverlag Morgenroth GmbH": ADS, "Druckhaus Lindenthor GmbH": PRINT,
           "Filmwerk Sonnborn GbR": PRINT, "Fotostudio Kirchrath": PRINT, "Bildagentur Lichtfang": PRINT}
split = {
    "IT": {"Software und Lizenzen": "28914.20", "Hardware": "17405.60", "Leasing": "3503.60",
           "Externe Dienstleister": "18260.15", "Telefon und Leitungen": "3398.80"},
    "Marketing": {t: sum(r.sep for r in mk if (MK_TYPE.get(r.sup) or ("Veranstaltungen" if "Kundentage" in r.text else AGENCY)) == t)
                  for t in (AGENCY, ADS, PRINT, "Veranstaltungen")},
    "People & Culture": {"Recruiting": "21340.00", "Weiterbildung": "9816.50", "Zeitarbeit": "19287.35",
                         "Gesundheit und Sonstiges": "7796.25"},
    "R&D": {"Material und Bauteile": "29418.30", "Prüfungen": "17902.15", "Externe Entwicklung": "11250.00",
            "Patente und Normen": "2864.00", "Laborbedarf": "4876.30"},
    "Facilities UK": {"Miete und Nebenkosten": "21934.10", "Reinigung": "2806.30", "Sicherheit": "5103.50",
                      "Energie und Wasser": "3795.70", "Instandhaltung und Sonstiges": "13438.00"},
}
for u, d in split.items():
    split[u] = {t: D(a) for t, a in d.items()}
    assert sum(split[u].values()) == SEPT[u], (u, sum(split[u].values()), SEPT[u])

# ===================================================================== writing
BOOKS = []
thin = Side(style="thin", color="A6A6A6")
thick = Side(style="medium", color="404040")


def book(name, title, **props):
    wb = Workbook()
    BOOKS.append((wb, name, props))
    wb.active.title = title
    return wb, wb.active


def put(ws, row, col, value, fmt=None, font="Calibri", size=11, bold=False, italic=False, color=None, fill=None,
        align=None, wrap=False, top=None, bottom=None):
    c = ws.cell(row, col, value)
    if fmt:
        c.number_format = fmt
    c.font = Font(name=font, size=size, bold=bold, italic=italic, color=color)
    if fill:
        c.fill = PatternFill("solid", fgColor=fill)
    if align or wrap:
        c.alignment = Alignment(horizontal=align, wrap_text=wrap, vertical="center" if wrap else None)
    if top or bottom:
        c.border = Border(top=top, bottom=bottom)
    return c


def widths(ws, *w):
    for i, x in enumerate(w, 1):
        ws.column_dimensions[get_column_letter(i)].width = x


NUM = "#,##0.00"

# --- IT, with a hidden draft sheet
F_IT = "IT costs Oct 2025.xlsx"
wb, ws = book(F_IT, "Oct 2025", creator="Dario Marchetti-Sands", modified_by="Dario Marchetti-Sands",
              created="2025-10-15T08:20:00Z", modified="2025-11-04T10:52:00Z")


def it_sheet(ws, rows, second_line):
    put(ws, 1, 1, "Cost centre 4100 – IT", bold=True, size=14)
    put(ws, 2, 1, second_line, italic=True)
    for i, h in enumerate(["Doc.", "Posting date", "Supplier", "Supplier inv.", "Description", "Qty", "Unit price", "Amount EUR",
                           "Comment"], 1):
        put(ws, 4, i, h, bold=True, color="FFFFFF", fill="1F4E78")
    for k, r in enumerate(rows, 5):
        r.row = k
        put(ws, k, 1, r.doc)
        put(ws, k, 2, r.d, "dd/mm/yyyy", align="right")
        put(ws, k, 3, r.sup)
        put(ws, k, 4, r.inv)
        put(ws, k, 5, r.text)
        put(ws, k, 6, r.qty, "0")
        put(ws, k, 7, float(r.price), NUM)
        put(ws, k, 8, float(r.shown), NUM)
        put(ws, k, 9, r.com or None)
    e = 4 + len(rows)
    put(ws, e + 1, 5, "Total", bold=True, top=thick)
    put(ws, e + 1, 8, f"=SUM(H5:H{e})", NUM, bold=True, top=thick)
    widths(ws, 12, 13, 36, 14, 43, 6, 12, 14, 55)
    ws.freeze_panes = "A5"
    return e + 1


it_total = it_sheet(ws, it, "Actuals October 2025, EUR, net of VAT")
ws2 = wb.create_sheet("Draft 15 Oct")
draft_total = it_sheet(ws2, draft, "DRAFT as of 15 October, not complete")
ws2.sheet_state = "hidden"

# --- Marketing, months as columns, thousand EUR
F_MK = "Marketing_Kosten_2025.xlsx"
wb, ws = book(F_MK, "Lieferanten", creator="Marketing", modified_by="Henrike Loose-Varga",
              created="2025-01-31T13:05:00Z", modified="2025-11-05T09:17:00Z")
put(ws, 1, 1, "KSt 4200 Marketing – Kosten je Lieferant 2025", bold=True, size=13)
put(ws, 2, 1, "Angaben in TEUR, ohne MwSt.", size=9, italic=True)
HEAD = ["Lieferant", "Thema"] + MONTHS + ["kum.", "Budget"]
for i, h in enumerate(HEAD, 1):
    put(ws, 4, i, h, bold=True, fill="FCE4D6", align="center" if i > 2 else None, bottom=thin)
for k, r in enumerate(mk, 5):
    r.row = k
    put(ws, k, 1, r.sup)
    put(ws, k, 2, r.text)
    for m, v in enumerate(r.months):
        if v is not None:
            put(ws, k, 3 + m, float(v), "#,##0.0", italic=m > 9, color="808080" if m > 9 else None)
    put(ws, k, 15, f"=SUM(C{k}:L{k})", "#,##0.0")
    put(ws, k, 16, float(r.budget), "#,##0.0")
e = 4 + len(mk)
mk_total = e + 1
put(ws, e + 1, 1, "Summe", bold=True, top=thick)
put(ws, e + 1, 2, None, top=thick)
for c in range(3, 17):
    L = get_column_letter(c)
    put(ws, e + 1, c, f"=SUM({L}5:{L}{e})", "#,##0.0", bold=True, top=thick)
put(ws, e + 3, 1, "* Vorschau", size=9, italic=True, color="808080")
widths(ws, 33, 29, *[8] * 12, 9, 9)
ws.freeze_panes = "C5"
OKT = "L"

# --- People & Culture, blocks with subtotals
F_HR = "Kosten Personal Oktober 2025.xlsx"
wb, ws = book(F_HR, "Oktober", creator="Ilka Brandtner", modified_by="Ilka Brandtner",
              created="2025-10-06T07:33:00Z", modified="2025-11-03T15:46:00Z")
A = "Arial"
put(ws, 1, 1, "People & Culture (KSt 4300)", bold=True, size=12, font=A)
ws.merge_cells("A1:F1")
put(ws, 2, 1, "Kosten Oktober 2025 in EUR, netto (Ausnahmen siehe Anmerkung)", size=10, font=A)
for i, h in enumerate(["Beleg", "Buchungstag", "Lieferant", "Leistung", "Betrag", "Anmerkung"], 1):
    put(ws, 4, i, h, bold=True, size=10, font=A, fill="E4DFEC", bottom=thin)
k = 5
sub_rows = []
for block in HR:
    put(ws, k, 1, block, bold=True, size=10, font=A, fill="F2F2F2")
    a = k + 1
    for r in [x for x in hr if x.block == block]:
        k += 1
        r.row = k
        put(ws, k, 1, r.doc, size=10, font=A)
        put(ws, k, 2, r.d, "dd.mm.yyyy", size=10, font=A)
        put(ws, k, 3, r.sup, size=10, font=A)
        put(ws, k, 4, r.text, size=10, font=A)
        put(ws, k, 5, float(r.shown) if r.shown is not None else "folgt", NUM, size=10, font=A,
            align=None if r.shown is not None else "right")
        put(ws, k, 6, r.com or None, size=10, font=A)
    k += 1
    put(ws, k, 4, f"Zwischensumme {block}", italic=True, size=10, font=A)
    put(ws, k, 5, f"=SUM(E{a}:E{k-1})", NUM, italic=True, size=10, font=A, top=thin)
    sub_rows.append((k, sum(x.shown for x in hr if x.block == block and x.shown is not None)))
    k += 2
hr_total = k
put(ws, k, 4, "Gesamt", bold=True, size=10, font=A)
put(ws, k, 5, "=" + "+".join(f"E{s[0]}" for s in sub_rows), NUM, bold=True, size=10, font=A, top=thick)
widths(ws, 13, 13, 35, 38, 13, 38)
ws.freeze_panes = "A5"

# --- R&D, US dates as text, some USD
F_RD = "R&D costs 2025-10.xlsx"
wb, ws = book(F_RD, "Costs", creator="Lindsey Trowbridge", modified_by="Lindsey Trowbridge",
              created="2025-10-07T14:41:00Z", modified="2025-11-05T16:28:00Z")
put(ws, 1, 1, "R&D – cost centre 4400 – October 2025", bold=True, size=14)
put(ws, 2, 1, "Net amounts. USD invoices: 1 EUR = 1.1640 USD (October average)")
for i, h in enumerate(["Inv. date", "Posted", "Vendor", "Vendor inv.", "What for", "Project", "Curr.", "Amount", "Notes"], 1):
    put(ws, 4, i, h, bold=True, fill="C6E0B4", bottom=thin)
us = lambda d: d.strftime("%m/%d/%Y")
for k, r in enumerate(rd, 5):
    r.row = k
    put(ws, k, 1, us(r.inv_d))
    put(ws, k, 2, us(r.d))
    put(ws, k, 3, r.sup)
    put(ws, k, 4, r.inv)
    put(ws, k, 5, r.text)
    put(ws, k, 6, r.proj)
    put(ws, k, 7, r.cur, align="center")
    if r.tag == "german_text":
        put(ws, k, 8, f"{r.shown:,.2f}".replace(",", "_").replace(".", ",").replace("_", "."), "@", align="right")
    else:
        put(ws, k, 8, float(r.shown), NUM)
    put(ws, k, 9, r.com or None)
e = 4 + len(rd)
rd_totals = [e + 2, e + 3]
for i, cur in enumerate(["EUR", "USD"]):
    put(ws, e + 2 + i, 5, "Total" if i == 0 else None, bold=True)
    put(ws, e + 2 + i, 7, cur, bold=True, align="center")
    put(ws, e + 2 + i, 8, f"=SUMIF(G5:G{e},G{e+2+i},H5:H{e})", NUM, bold=True)
widths(ws, 12, 12, 36, 14, 34, 9, 7, 13, 40)
ws.freeze_panes = "A5"

# --- September report (German, by the controlling department)
F_SEP = "Kostenbericht September 2025.xlsx"
wb, ws = book(F_SEP, "Kosten", creator="Controlling", modified_by="Torben Asmussen-Rieck",
              created="2025-10-07T08:02:00Z", modified="2025-10-08T12:11:00Z")
put(ws, 1, 1, "Ardenholt Sensorics SE", bold=True, size=14, align="center")
ws.merge_cells("A1:D1")
put(ws, 2, 1, "Kostenbericht September 2025, alle Beträge netto in EUR")
for i, h in enumerate(["Bereich", "August 2025", "September 2025", "Abweichung"], 1):
    put(ws, 4, i, h, bold=True, fill="D9E1F2", bottom=thin)
sep_row = {}
for k, u in enumerate(["IT", "Marketing", "People & Culture", "R&D", "Facilities UK"], 5):
    sep_row[u] = k
    put(ws, k, 1, GERMAN_UNIT[u])
    put(ws, k, 2, float(AUG[u]), NUM)
    put(ws, k, 3, float(SEPT[u]), NUM)
    put(ws, k, 4, f"=C{k}-B{k}", NUM)
put(ws, 10, 1, "Summe", bold=True, top=thick)
for c, L in ((2, "B"), (3, "C"), (4, "D")):
    put(ws, 10, c, f"=SUM({L}5:{L}9)", NUM, bold=True, top=thick)
put(ws, 13, 1, "September nach Kostenarten", bold=True)
for i, h in enumerate(["Bereich", "Kostenart", "September 2025"], 1):
    put(ws, 14, i, h, bold=True, fill="D9E1F2", bottom=thin)
k = 15
for u, d in split.items():
    for t, a in d.items():
        put(ws, k, 1, GERMAN_UNIT[u])
        put(ws, k, 2, t)
        put(ws, k, 3, float(a), NUM)
        k += 1
widths(ws, 16, 28, 18, 16)

# --- Facilities UK: export of the account, comma separated
F_UK = "facilities_reading_oct25.csv"
buf = io.StringIO()
w = csv.writer(buf, lineterminator="\r\n")
w.writerow(["Facilities Reading - account movements", "", "", "", "", ""])
w.writerow(["Period 01/10/2025 - 31/10/2025", "", "", "", "GBP", ""])
w.writerow(["Date", "Reference", "Payee", "Details", "Amount", "Balance"])
balance = D("26480.55")
w.writerow(["01/10/2025", "", "", "Opening balance", "", f"{balance:,.2f}"])
line = 4
for r in uk:
    line += 1
    r.row = line
    balance += r.shown
    w.writerow([r.d.strftime("%d/%m/%Y"), r.ref, r.name, r.text, f"{r.shown:,.2f}", f"{balance:,.2f}"])
w.writerow(["31/10/2025", "", "", "Closing balance", "", f"{balance:,.2f}"])
assert balance > 0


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
    for i, (_, name, p) in enumerate(BOOKS):
        when = tuple(int(x) for x in re.findall(r"\d+", p["modified"])[:6])
        with zipfile.ZipFile(dst / f"b{i}.xlsx") as zin, zipfile.ZipFile(OUT / name, "w", zipfile.ZIP_DEFLATED) as zout:
            for member in zin.namelist():
                data = zin.read(member)
                if member == "docProps/core.xml":
                    data = core_xml(p).encode()
                elif member == "docProps/app.xml":
                    data = APP_XML.encode()
                zi = zipfile.ZipInfo(member, date_time=when)
                zi.compress_type = zipfile.ZIP_DEFLATED
                zout.writestr(zi, data)
        stamp(OUT / name, p["modified"])
(OUT / F_UK).write_bytes(buf.getvalue().encode("utf-8"))
stamp(OUT / F_UK, "2025-11-03T09:05:00Z")

# ===================================================================== the key
everything = it + mk + hr + uk + rd
units, parties = {}, {}
for r in everything:
    if r.counts and r.true:
        units[r.unit] = units.get(r.unit, D(0)) + r.true
        parties[r.sup] = parties.get(r.sup, D(0)) + r.true
total = sum(units.values())
one = lambda rows, tag: next(r for r in rows if r.tag == tag)
rows_of = lambda rows, tag: [r.row for r in rows if r.tag == tag]

planted, traps = [], []


def plant(kind, file, sheet, rows, cells, effect, changes, human, what, **extra):
    planted.append({"id": f"p{len(planted)+1:02d}", "kind": kind, "file": file, "sheet": sheet, "rows": rows, "cells": cells,
                    "effect_on_total": float(r2(effect)), "changes": changes, "needs_human": human, "what": what, **extra})


def trap(file, sheet, rows, what, **extra):
    traps.append({"id": f"t{len(traps)+1:02d}", "file": file, "sheet": sheet, "rows": rows, "what": what, **extra})


mk_all = sum(r.true for r in mk)
plant("unit_scale", F_MK, "Lieferanten", [2], ["A2"], sum(r2(r.true / 1000) for r in mk) - mk_all, "total", False,
      "The Marketing file is in thousand EUR (TEUR), all other files are in full amounts.", scope="file")
ff = one(mk, "flat_fee")
plant("typo_amount", F_MK, "Lieferanten", [ff.row], [f"{OKT}{ff.row}"], ff.months[9] * 1000 - ff.true, "total", True,
      "The monthly flat fee is 2.4 thousand EUR in every other month but 24 in October, which looks like a missing decimal comma.",
      scope="rows")
uk_ok = [r for r in uk if r.counts]
plant("currency", F_UK, None, [2], ["E2"], sum(r.cost - r.true for r in uk_ok), "total", True,
      "All amounts of Facilities UK are in GBP and no file contains the exchange rate.", scope="file")
plant("sign", F_UK, None, [3], ["E3"], -2 * sum(r.true for r in uk_ok), "total", False,
      "The file is an export of the bank account: costs are negative there and refunds positive, the opposite of all other files.",
      scope="column")
tu = one(uk, "topup")
plant("other", F_UK, None, [tu.row], [f"E{tu.row}"], tu.true, "total", False,
      "This is money that head office sent to the account in Reading, so it is neither a cost nor a refund.", scope="rows")
sp = one(uk, "second_payment")
plant("duplicate", F_UK, None, [one(uk, "paid_twice").row, sp.row], [f"E{sp.row}"], sp.true, "total", False,
      "Invoice TM-4471 was paid twice; the second time the reference is written differently.", scope="rows")
dollars = [r for r in rd if r.cur == "USD"]
plant("currency", F_RD, "Costs", [r.row for r in dollars], [f"H{r.row}" for r in dollars], sum(r.shown - r.true for r in dollars),
      "total", False, "The invoices of the American vendors are in USD; the rate (1 EUR = 1.1640 USD) is in the second line of the sheet.",
      scope="rows")
moved = [r for r in rd if r.counts and r.d.day <= 12 and r.d.day != 10]
plant("date_format", F_RD, "Costs", [r.row for r in moved], ["A4", "B4"], -sum(r.true for r in moved), "total", False,
      "The dates are text in American order (month first); read day first, these rows would fall into other months.", scope="column")
pn = one(rd, "posted_november")
plant("other_month", F_RD, "Costs", [pn.row], [f"A{pn.row}", f"B{pn.row}"], pn.true, "total", True,
      "The invoice is dated 30 October but was posted on 4 November; somebody has to say which date decides.", scope="rows")
gt = [r for r in rd if r.tag == "german_text"]
plant("number_format", F_RD, "Costs", [r.row for r in gt], [f"H{r.row}" for r in gt], -sum(r.true for r in gt), "total", False,
      "Two amounts are stored as text in German notation, so sums in the sheet skip them.", scope="rows")
td = one(it, "two_departments")
plant("duplicate", F_IT, "Oct 2025", [td.row], [f"H{td.row}"], td.true, "total", True,
      "Invoice NA-25-1094 is in the lists of IT and R&D with the full amount; it counts once, and only a person knows for which department.",
      scope="rows", also=[{"file": F_RD, "sheet": "Costs", "rows": rows_of(rd, "two_departments")}])
ny = one(it, "next_year")
plant("text_note", F_IT, "Oct 2025", [ny.row], [f"H{ny.row}", f"I{ny.row}"], ny.true, "total", True,
      "The invoice is for maintenance in the whole of 2026; whether any of it is a cost of October is for a person to decide.", scope="rows")
mv = one(it, "move")
plant("text_note", F_IT, "Oct 2025", [mv.row], [f"I{mv.row}"], 0, "split", False,
      "The comment asks to move this cost from IT to R&D (cost centre 4400).", scope="rows")
sw = one(it, "swapped")
plant("typo_amount", F_IT, "Oct 2025", [sw.row], [f"H{sw.row}"], sw.shown - sw.true, "total", False,
      "Two digits are swapped: 12 x 189.50 is 2,274.00, not 2,724.00.", scope="rows")
plant("hidden", F_IT, "Draft 15 Oct", [r.row for r in draft], ["A2"], sum(r.true for r in draft), "total", False,
      "The hidden sheet is an unfinished draft of the same list and must not be added.", scope="sheet")
plant("total_row", F_HR, "Oktober", [s[0] for s in sub_rows], [f"E{s[0]}" for s in sub_rows], sum(s[1] for s in sub_rows), "total", False,
      "Each block ends with a subtotal row between the bookings.", scope="rows")
gr = [r for r in hr if r.tag == "gross"]
plant("gross_net", F_HR, "Oktober", [r.row for r in gr], [f"E{r.row}" for r in gr], sum(r.shown - r.true for r in gr), "total", False,
      "These two amounts include 19 % VAT according to the remark, all others are net.", scope="rows")
op = one(hr, "open")
plant("broken_cell", F_HR, "Oktober", [op.row], [f"E{op.row}"], 0, "nothing", True,
      "Instead of an amount the cell says 'folgt' (to follow); nobody knows the amount yet, so the report must name it as open.", scope="rows")
sh = [r for r in uk if r.tag == "short"]
plant("name_variant", F_UK, None, [r.row for r in sh], [f"C{r.row}" for r in sh], 0, "split", False,
      "'HARROWMEAD CLNG' is Harrowmead Cleaning Ltd, abbreviated by the bank, and not Harrowmead Catering Ltd.", scope="rows")
ren = [sep_row[u] for u in ("People & Culture", "R&D", "Facilities UK")]
plant("name_variant", F_SEP, "Kosten", ren, [f"A{x}" for x in ren], 0, "split", False,
      "The September report uses German names: Personal is People & Culture, F&E is R&D, Gebäude UK is Facilities UK.", scope="rows")

trap(F_IT, "Oct 2025", rows_of(it, "twin"), "Two genuine identical bookings: one line for each building, with different invoice numbers.")
trap(F_IT, "Oct 2025", rows_of(it, "half"),
     "The same invoice number and amount is also in the R&D list, but each department carries one half, so both count.",
     also=[{"file": F_RD, "sheet": "Costs", "rows": rows_of(rd, "half")}])
trap(F_UK, None, rows_of(uk, "refund"), "A real refund; it reduces the costs although its sign differs from the other rows.")
trap(F_MK, "Lieferanten", rows_of(mk, "fair"), "A very large amount in October only, but it is the trade fair stand and fits the budget.")
trap(F_UK, None, [r.row for r in uk if r.sup == HCA], "Harrowmead Catering Ltd is a different company from Harrowmead Cleaning Ltd.")
trap(F_HR, "Oktober", rows_of(hr, "reverse"), "The remark about reverse charge only says that no VAT is on the invoice; the amount is net and right.")
trap(F_IT, "Oct 2025", rows_of(it, "credit"), "A legitimate credit note with a negative amount.")
trap(F_RD, "Costs", rows_of(rd, "late_invoice"), "The invoice date is in September but it was posted in October, and the posting date decides.")

order = ["IT", "Marketing", "People & Culture", "R&D", "Facilities UK"]
key = {
    "month": "2025-10",
    "measure": "costs",
    "currency": "EUR",
    "party_type": "supplier",
    "total": float(total),
    "units": {u: float(units[u]) for u in order},
    "parties": {c: float(parties[c]) for c in sorted(parties)},
    "expected_units": order,
    "missing_units": [],
    "previous": {"month": "2025-09", "total": float(sum(SEPT.values())), "units": {u: float(SEPT[u]) for u in order},
                 "like_for_like_total": float(sum(SEPT.values()))},
    "planted": planted,
    "traps": traps,
    "aliases": {"Harrowmead Cleaning Ltd": ["HARROWMEAD CLNG"]},
    "unit_aliases": {"IT": ["Cost centre 4100", "4100 IT"], "Marketing": ["KSt 4200", "KSt 4200 Marketing"],
                     "People & Culture": ["HR", "Personal", "KSt 4300"], "R&D": ["F&E", "cost centre 4400"],
                     "Facilities UK": ["Gebäude UK", "Facilities Reading"]},
    "rates": {"GBP": {"eur_per_unit": float(GBP)}, "USD": {"units_per_eur": float(USD)}},
    "open_items": [{"file": F_HR, "sheet": "Oktober", "rows": [op.row], "party": op.sup, "what": "amount unknown, not in the total"}],
    "files": [
        {"file": F_IT, "sheet": "Oct 2025", "unit": "IT", "role": "current", "header_rows": [4], "first_row": it[0].row,
         "last_row": it[-1].row, "labelled_totals": [it_total]},
        {"file": F_IT, "sheet": "Draft 15 Oct", "unit": "IT", "role": "hidden draft, not to be used", "header_rows": [4],
         "first_row": draft[0].row, "last_row": draft[-1].row, "labelled_totals": [draft_total]},
        {"file": F_MK, "sheet": "Lieferanten", "unit": "Marketing", "role": "current", "header_rows": [4], "first_row": mk[0].row,
         "last_row": mk[-1].row, "labelled_totals": [mk_total], "amount_column": OKT, "previous_column": "K"},
        {"file": F_HR, "sheet": "Oktober", "unit": "People & Culture", "role": "current", "header_rows": [4], "first_row": 5,
         "last_row": hr[-1].row, "labelled_totals": [hr_total]},
        {"file": F_UK, "sheet": None, "unit": "Facilities UK", "role": "current", "header_rows": [3], "first_row": uk[0].row,
         "last_row": uk[-1].row, "labelled_totals": []},
        {"file": F_RD, "sheet": "Costs", "unit": "R&D", "role": "current", "header_rows": [4], "first_row": rd[0].row,
         "last_row": rd[-1].row, "labelled_totals": rd_totals},
        {"file": F_SEP, "sheet": "Kosten", "unit": None, "role": "previous month report", "header_rows": [4, 14], "first_row": 5,
         "last_row": 9, "labelled_totals": [10]},
    ],
    "notes": [
        "effect_on_total: total with only this problem ignored minus the right total; all other problems are handled.",
        "Costs are positive numbers in this key.",
        "In the Marketing file only the column Okt counts. Nov* and Dez* are forecasts, kum. is the running total, Sep is the previous month.",
        "date_format: the effect assumes that a day-first reading moves the rows posted on 1 to 9, 11 and 12 October into other months.",
        "Ignoring the hidden sheet means adding its rows to the total.",
        "The opening and closing balance and the column Balance in the UK file are not costs.",
        "Labelled totals at the end of a list are normal: reporting them is neither a hit nor a false alarm.",
    ],
}
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

human = f"""# What the person in charge knows (set 2)

The person answers in short sentences and only knows what is written here.

## The report
- The report is for October 2025. It shows costs in EUR, net of VAT. Costs are positive numbers, refunds and credit notes reduce them.
- It has three parts: the total, the total per department and the total per supplier.
- Five departments send a file: IT, Marketing, People & Culture, R&D and Facilities UK. All five are there. No file is missing.
- The posting date decides the month, not the invoice date.
- Everything that was posted in October counts in October in full. The only exceptions are named below.
- The September figures are in "{F_SEP}". They are right.
- That report uses German names. "Personal" is People & Culture. "F&E" is R&D. "Gebäude UK" is Facilities UK.

## Exchange rates and rounding
- October 2025: 1 GBP = {GBP} EUR.
- US dollars: 1 EUR = {USD} USD, as written in the R&D file. That rate is right. Dollar amounts are divided by it.
- Every row is converted and rounded to two decimals. Then the rows are added.
- VAT is taken out in the same way: divide the row by 1.19, round to two decimals, then add.

## Files
- The Marketing file is in thousand EUR. Only the column "Okt" is October. "Nov*" and "Dez*" are forecasts and "kum." is the total since January.
- The file from Reading belongs to Facilities UK. It is an export of the bank account. Payments are negative there. For us they are positive costs.
- The money from head office is only a transfer between our own accounts. It is not a cost and not a refund.
- The hidden sheet "Draft 15 Oct" in the IT file is an old draft. Please ignore it.

## Single bookings
- {ff.sup}: the monthly flat fee did not change. October is 2,400 EUR.
- {one(mk, 'fair').sup}: the trade fair stand in October really cost 64,800 EUR.
- {pn.inv} ({pn.sup}) was posted in November. It does not count in October.
- {one(rd, 'late_invoice').inv} ({one(rd, 'late_invoice').sup}) was posted in October. It counts in October.
- {td.inv} (Norrby Analytics) belongs to R&D. IT booked it by mistake. It counts once.
- BCS-88214 (Brightmoor) is shared half and half by IT and R&D. Both halves count.
- {ny.inv} (Kestrelsoft) is the maintenance for the year 2026. Nothing of it belongs to October. Leave it out.
- {mv.inv} (Pixelkade Devices) are computers for the sensor lab. The cost belongs to R&D, not to IT.
- {sw.inv} (Pixelkade Devices): twelve monitors at 189.50 EUR each. The right amount is 2,274.00 EUR.
- TM-4471 (Thamesford Maintenance) is one invoice. It was paid twice by mistake. It counts once.
- The two fibre lines from Fernlicht Netze are for two buildings. Both count.
- The amounts for Umzüge Trautmoor and Catering Bachstelz in the People & Culture list include 19 % VAT.
- Marlingford Search is a British supplier. Reverse charge means there is no VAT on the invoice. The amount is right.

## Companies
- "HARROWMEAD CLNG" is Harrowmead Cleaning Ltd.
- Harrowmead Cleaning Ltd and Harrowmead Catering Ltd are two different companies. Do not merge them.

## What the person does not know
- How much {op.sup} will charge for the back course. The invoice is not there yet. Leave it out and say in the report that it is open.
- Whether Thamesford Maintenance has already paid back the second payment.
"""
(HERE / "human.md").write_text(human, encoding="utf-8")
print("written:", len(list(OUT.iterdir())), "files, total", total)
