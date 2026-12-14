"""Demo-Rechnungen fuer die Stapelpruefung und ihre Auswertung erzeugen.

    python tools/make_demo.py            -> samples/demo/ (vorher geleert)

Erzeugt fiktive XRechnungen (CII) von zehn erfundenen Lieferanten ueber das Jahr 2026, dazu
ZUGFeRD-Kopien (Duplikate) und reine PDFs ohne Rechnungsdaten. Jede Firma hat eine "Geschichte",
damit die Auswertung alle Trends zeigt (verbessert, verschlechtert, stabil, wechselhaft ...).
Die Fehler sind gezielt eingebaut und mit der Standardliste der Zurueckweisungsgruende geprueft:

    tax     Steuerbetrag der Kategorie falsch (BR-CO-14, BR-S-09)      -> nicht konform
    sum     Summe der Positionen falsch (BR-CO-10, BR-CO-13)           -> nicht konform
    vat     USt-IdNr. ohne Laenderpraefix (BR-CO-09)                    -> nicht konform
    schema  unbekanntes Element (cvc-complex-type.2.4.a)               -> nicht konform
    leitweg Leitweg-ID fehlt (BR-DE-15)                                -> tolerierbar
    phone   Telefon des Verkaeufers fehlt (BR-DE-6)                    -> tolerierbar
    minimum Profil ZUGFeRD MINIMUM (kein Pruefszenario)                -> nicht geprueft

Ordner wie beim DocuWare-Export nach Jahr/Monat: samples/demo/2026/MM/<lieferant>_<nr>.xml.
Alle Namen, Adressen, USt-IdNr. und IBAN sind erfunden.
"""
from __future__ import annotations

import random
import shutil
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "samples" / "demo"
PLAIN_PDF = ROOT / "samples" / "beispiel-pdf-ohne-e-rechnung.pdf"

GUIDELINE = {
    "XRECHNUNG": "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0",
    "EN16931": "urn:cen.eu:en16931:2017",
    "MINIMUM": "urn:factur-x.eu:1p0:minimum",
}

BUYERS = {
    "stadt": ("Stadt Musterstadt", "Rathausplatz 1", "12345", "Musterstadt", "DE987654321", "04011000-12345-34"),
    "werke": ("Stadtwerke Musterstadt GmbH", "Werkstraße 5", "12347", "Musterstadt", "DE987650000", "04011000-77777-12"),
}


@dataclass
class Seller:
    key: str
    name: str
    street: str
    zip: str
    city: str
    vat: str
    contact: str
    phone: str
    email: str
    iban: str
    items: list[tuple[str, str, str, str]]   # (Artikelnr., Name, Einheit, Preis)


SELLERS = {s.key: s for s in [
    Seller("nordlicht", "Nordlicht Energie GmbH", "Deichweg 4", "25813", "Husum", "DE301234567", "Jens Petersen",
           "+49 4841 55501", "rechnung@nordlicht-energie.example", "DE89370400440532013000",
           [("NE-STROM", "Stromlieferung Liegenschaften", "KWH", "0.31"), ("NE-GRUND", "Grundpreis Zählpunkt", "MON", "14.90")]),
    Seller("sonnenschein", "Bäckerei Sonnenschein KG", "Marktstraße 2", "12345", "Musterstadt", "DE302345678", "Petra Sommer",
           "+49 30 4455667", "buchhaltung@sonnenschein.example", "DE75512108001245126199",
           [("BS-BROT", "Brot und Brötchen Kantine", "C62", "2.40"), ("BS-KUCH", "Kuchenplatte Sitzung", "C62", "38.00")]),
    Seller("weber", "Bau & Technik Weber GmbH", "Industriering 17", "12350", "Musterstadt", "DE303456789", "Thomas Weber",
           "+49 30 9988776", "faktura@weber-bau.example", "DE12500105170648489890",
           [("BW-STD", "Arbeitsstunde Facharbeiter", "HUR", "68.00"), ("BW-MAT", "Material Kleinteile", "C62", "4.75")]),
    Seller("kramer", "IT-Service Kramer e. K.", "Lindenallee 9", "12346", "Musterstadt", "DE304567890", "Lea Kramer",
           "+49 30 1122334", "office@kramer-it.example", "DE02100100100006820101",
           [("IK-WART", "Wartung Server", "HUR", "95.00"), ("IK-LIZ", "Softwarelizenz Arbeitsplatz", "C62", "12.50")]),
    Seller("feldmann", "Druckerei Feldmann GmbH", "Papiergasse 3", "50667", "Köln", "DE305678901", "Uwe Feldmann",
           "+49 221 334455", "rechnungen@feldmann-druck.example", "DE44500105175407324931",
           [("DF-FLY", "Flyer A5, 4/4-farbig", "C62", "0.09"), ("DF-PLA", "Plakat A1", "C62", "6.80")]),
    Seller("hansa", "Logistik Hansa GmbH", "Kaiweg 21", "28195", "Bremen", "DE306789012", "Malte Jansen",
           "+49 421 778899", "billing@hansa-logistik.example", "DE91100000000123456789",
           [("LH-TOUR", "Transport Tour", "C62", "185.00"), ("LH-PAL", "Palettenplatz Lager", "MON", "9.50")]),
    Seller("lehmann", "Büromarkt Lehmann OHG", "Schreibweg 8", "12349", "Musterstadt", "DE307890123", "Sabine Lehmann",
           "+49 30 6677889", "verkauf@lehmann-buero.example", "DE27100777770209299700",
           [("BL-PAP", "Kopierpapier A4, 500 Blatt", "C62", "4.20"), ("BL-TON", "Toner schwarz", "C62", "79.00")]),
    Seller("gruen", "Gärtnerei Grün", "Am Gewächshaus 1", "12351", "Musterstadt", "DE308901234", "Karl Grün",
           "+49 30 2233445", "kontakt@gaertnerei-gruen.example", "DE60100100100000123456",
           [("GG-PFL", "Pflege Grünanlage", "HUR", "42.00"), ("GG-BLU", "Saisonbepflanzung", "C62", "3.90")]),
    Seller("blitzblank", "Reinigung Blitzblank GmbH", "Seifenstraße 11", "12352", "Musterstadt", "DE309012345", "Ayşe Demir",
           "+49 30 5566778", "rechnung@blitzblank.example", "DE88100900001234567890",
           [("RB-UNT", "Unterhaltsreinigung Büro", "MTK", "2.10"), ("RB-GLA", "Glasreinigung", "MTK", "3.40")]),
    Seller("funke", "Elektro Funke GmbH", "Stromweg 6", "12353", "Musterstadt", "DE300123456", "Nina Funke",
           "+49 30 8899001", "buchhaltung@elektro-funke.example", "DE48100500000190001234",
           [("EF-PRÜF", "Prüfung ortsveränderliche Geräte", "C62", "4.50"), ("EF-STD", "Arbeitsstunde Elektriker", "HUR", "72.00")]),
]}

# Geschichte je Lieferant: (Monat, Fehler oder "", Profil, Käufer)
X, E, M = "XRECHNUNG", "EN16931", "MINIMUM"
STORIES: dict[str, list[tuple[int, str, str, str]]] = {
    # verbessert: erst falsche Steuer, ab Juni korrekt
    "nordlicht": [(m, "tax" if m <= 5 else "", X, "werke") for m in range(1, 13)],
    # stabil angenommen
    "sonnenschein": [(m, "", X, "stadt") for m in range(1, 13)],
    # verschlechtert: neues Abrechnungssystem ab September rechnet die Summen falsch
    "weber": [(m, "sum" if m >= 9 else "", X, "stadt") for m in range(1, 12)],
    # wechselhaft
    "kramer": [(m, ["", "tax", "", "sum", "", "", "tax", "", "vat", ""][i], X, "stadt") for i, m in enumerate(range(2, 12))],
    # stabil angenommen, aber nur tolerierbar (Leitweg-ID fehlt immer)
    "feldmann": [(m, "leitweg", X, "stadt") for m in (1, 3, 4, 6, 8, 9, 11)],
    # Formatwechsel EN 16931 -> XRechnung; im Juli abgelehnt und berichtigt neu eingereicht (gleiche Nr.)
    "hansa": [(m, "", E if m <= 4 else X, "werke") for m in range(1, 13)],
    # USt-IdNr. bis April ohne DE (abgelehnt), ab Mai korrekt -> verbessert, eine Firma trotz zwei USt-IdNr.
    "lehmann": [(m, "vat" if m <= 4 else "", X, "stadt") for m in range(1, 11)],
    # zu wenig Daten
    "gruen": [(5, "", X, "stadt"), (9, "phone", X, "stadt")],
    # erst ZUGFeRD MINIMUM (nicht geprüft), ab Juli XRechnung
    "blitzblank": [(m, "", M if m <= 6 else X, "stadt") for m in range(1, 13)],
    # stabil abgelehnt: Schemafehler und falsche Steuer
    "funke": [(3, "schema", X, "werke"), (6, "tax", X, "werke"), (10, "schema", X, "werke")],
}

CENT = Decimal("0.01")
money = lambda d: str(d.quantize(CENT, ROUND_HALF_UP))   # noqa: E731
ymd = lambda d: d.strftime("%Y%m%d")                     # noqa: E731


def invoice_xml(seller: Seller, number: str, issued: date, error: str, profile: str, buyer_key: str, rnd: random.Random) -> str:
    b_name, b_street, b_zip, b_city, b_vat, leitweg = BUYERS[buyer_key]
    lines, line_xml = [], []
    for i, (sku, name, unit, price) in enumerate(seller.items, 1):
        qty = Decimal(rnd.choice([1, 2, 3, 5, 8, 12, 20, 40, 120, 800]) if unit in ("C62", "KWH", "MTK") else rnd.randint(1, 12))
        p = Decimal(price)
        total = (qty * p).quantize(CENT, ROUND_HALF_UP)
        lines.append(total)
        line_xml.append(f"""
        <ram:IncludedSupplyChainTradeLineItem>
            <ram:AssociatedDocumentLineDocument>
                <ram:LineID>{i}</ram:LineID>
            </ram:AssociatedDocumentLineDocument>
            <ram:SpecifiedTradeProduct>
                <ram:SellerAssignedID>{escape(sku)}</ram:SellerAssignedID>
                <ram:Name>{escape(name)}</ram:Name>
            </ram:SpecifiedTradeProduct>
            <ram:SpecifiedLineTradeAgreement>
                <ram:NetPriceProductTradePrice>
                    <ram:ChargeAmount>{price}</ram:ChargeAmount>
                </ram:NetPriceProductTradePrice>
            </ram:SpecifiedLineTradeAgreement>
            <ram:SpecifiedLineTradeDelivery>
                <ram:BilledQuantity unitCode="{unit}">{qty}</ram:BilledQuantity>
            </ram:SpecifiedLineTradeDelivery>
            <ram:SpecifiedLineTradeSettlement>
                <ram:ApplicableTradeTax>
                    <ram:TypeCode>VAT</ram:TypeCode>
                    <ram:CategoryCode>S</ram:CategoryCode>
                    <ram:RateApplicablePercent>19</ram:RateApplicablePercent>
                </ram:ApplicableTradeTax>
                <ram:SpecifiedTradeSettlementLineMonetarySummation>
                    <ram:LineTotalAmount>{money(total)}</ram:LineTotalAmount>
                </ram:SpecifiedTradeSettlementLineMonetarySummation>
            </ram:SpecifiedLineTradeSettlement>
        </ram:IncludedSupplyChainTradeLineItem>""")
    net = sum(lines, Decimal(0))
    tax = (net * Decimal("0.19")).quantize(CENT, ROUND_HALF_UP)
    gross = net + tax
    header_line_total = net + Decimal("100.00") if error == "sum" else net
    cat_tax = tax + Decimal("12.34") if error == "tax" else tax
    seller_vat = seller.vat[2:] if error == "vat" else seller.vat
    due = issued + timedelta(days=14)
    period_start = date(issued.year, issued.month, 1)

    buyer_ref = "" if error == "leitweg" else f"\n            <ram:BuyerReference>{leitweg}</ram:BuyerReference>"
    phone = "" if error == "phone" else f"""
                    <ram:TelephoneUniversalCommunication>
                        <ram:CompleteNumber>{seller.phone}</ram:CompleteNumber>
                    </ram:TelephoneUniversalCommunication>"""
    # Schemafehler: Element, das die CII-Syntax an dieser Stelle nicht kennt
    schema = "\n        <ram:Bemerkung>Bitte zeitnah überweisen</ram:Bemerkung>" if error == "schema" else ""

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100"
                          xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100"
                          xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
    <rsm:ExchangedDocumentContext>
        <ram:BusinessProcessSpecifiedDocumentContextParameter>
            <ram:ID>urn:fdc:peppol.eu:2017:poacc:billing:01:1.0</ram:ID>
        </ram:BusinessProcessSpecifiedDocumentContextParameter>
        <ram:GuidelineSpecifiedDocumentContextParameter>
            <ram:ID>{GUIDELINE[profile]}</ram:ID>
        </ram:GuidelineSpecifiedDocumentContextParameter>
    </rsm:ExchangedDocumentContext>
    <rsm:ExchangedDocument>
        <ram:ID>{number}</ram:ID>
        <ram:TypeCode>380</ram:TypeCode>
        <ram:IssueDateTime>
            <udt:DateTimeString format="102">{ymd(issued)}</udt:DateTimeString>
        </ram:IssueDateTime>{schema}
        <ram:IncludedNote>
            <ram:Content>Demo-Rechnung, erzeugt mit tools/make_demo.py. Alle Angaben sind erfunden.</ram:Content>
        </ram:IncludedNote>
    </rsm:ExchangedDocument>
    <rsm:SupplyChainTradeTransaction>{"".join(line_xml)}
        <ram:ApplicableHeaderTradeAgreement>{buyer_ref}
            <ram:SellerTradeParty>
                <ram:Name>{escape(seller.name)}</ram:Name>
                <ram:DefinedTradeContact>
                    <ram:PersonName>{escape(seller.contact)}</ram:PersonName>{phone}
                    <ram:EmailURIUniversalCommunication>
                        <ram:URIID>{seller.email}</ram:URIID>
                    </ram:EmailURIUniversalCommunication>
                </ram:DefinedTradeContact>
                <ram:PostalTradeAddress>
                    <ram:PostcodeCode>{seller.zip}</ram:PostcodeCode>
                    <ram:LineOne>{escape(seller.street)}</ram:LineOne>
                    <ram:CityName>{escape(seller.city)}</ram:CityName>
                    <ram:CountryID>DE</ram:CountryID>
                </ram:PostalTradeAddress>
                <ram:URIUniversalCommunication>
                    <ram:URIID schemeID="EM">{seller.email}</ram:URIID>
                </ram:URIUniversalCommunication>
                <ram:SpecifiedTaxRegistration>
                    <ram:ID schemeID="VA">{seller_vat}</ram:ID>
                </ram:SpecifiedTaxRegistration>
            </ram:SellerTradeParty>
            <ram:BuyerTradeParty>
                <ram:Name>{escape(b_name)}</ram:Name>
                <ram:PostalTradeAddress>
                    <ram:PostcodeCode>{b_zip}</ram:PostcodeCode>
                    <ram:LineOne>{escape(b_street)}</ram:LineOne>
                    <ram:CityName>{escape(b_city)}</ram:CityName>
                    <ram:CountryID>DE</ram:CountryID>
                </ram:PostalTradeAddress>
                <ram:URIUniversalCommunication>
                    <ram:URIID schemeID="EM">rechnung@musterstadt.example</ram:URIID>
                </ram:URIUniversalCommunication>
                <ram:SpecifiedTaxRegistration>
                    <ram:ID schemeID="VA">{b_vat}</ram:ID>
                </ram:SpecifiedTaxRegistration>
            </ram:BuyerTradeParty>
        </ram:ApplicableHeaderTradeAgreement>
        <ram:ApplicableHeaderTradeDelivery/>
        <ram:ApplicableHeaderTradeSettlement>
            <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>
            <ram:SpecifiedTradeSettlementPaymentMeans>
                <ram:TypeCode>58</ram:TypeCode>
                <ram:PayeePartyCreditorFinancialAccount>
                    <ram:IBANID>{seller.iban}</ram:IBANID>
                </ram:PayeePartyCreditorFinancialAccount>
            </ram:SpecifiedTradeSettlementPaymentMeans>
            <ram:ApplicableTradeTax>
                <ram:CalculatedAmount>{money(cat_tax)}</ram:CalculatedAmount>
                <ram:TypeCode>VAT</ram:TypeCode>
                <ram:BasisAmount>{money(net)}</ram:BasisAmount>
                <ram:CategoryCode>S</ram:CategoryCode>
                <ram:RateApplicablePercent>19.00</ram:RateApplicablePercent>
            </ram:ApplicableTradeTax>
            <ram:BillingSpecifiedPeriod>
                <ram:StartDateTime>
                    <udt:DateTimeString format="102">{ymd(period_start)}</udt:DateTimeString>
                </ram:StartDateTime>
                <ram:EndDateTime>
                    <udt:DateTimeString format="102">{ymd(issued)}</udt:DateTimeString>
                </ram:EndDateTime>
            </ram:BillingSpecifiedPeriod>
            <ram:SpecifiedTradePaymentTerms>
                <ram:Description>Zahlbar innerhalb von 14 Tagen ohne Abzug.</ram:Description>
                <ram:DueDateDateTime>
                    <udt:DateTimeString format="102">{ymd(due)}</udt:DateTimeString>
                </ram:DueDateDateTime>
            </ram:SpecifiedTradePaymentTerms>
            <ram:SpecifiedTradeSettlementHeaderMonetarySummation>
                <ram:LineTotalAmount>{money(header_line_total)}</ram:LineTotalAmount>
                <ram:TaxBasisTotalAmount>{money(net)}</ram:TaxBasisTotalAmount>
                <ram:TaxTotalAmount currencyID="EUR">{money(tax)}</ram:TaxTotalAmount>
                <ram:GrandTotalAmount>{money(gross)}</ram:GrandTotalAmount>
                <ram:DuePayableAmount>{money(gross)}</ram:DuePayableAmount>
            </ram:SpecifiedTradeSettlementHeaderMonetarySummation>
        </ram:ApplicableHeaderTradeSettlement>
    </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>
"""


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def main() -> None:
    rnd = random.Random(2026)   # fest: jeder Lauf erzeugt dieselben Rechnungen
    if OUT.exists():
        shutil.rmtree(OUT)
    count = 0
    for key, story in STORIES.items():
        s = SELLERS[key]
        prefix = key[:3].upper()
        for n, (month, error, profile, buyer) in enumerate(story, 1):
            issued = date(2026, month, rnd.randint(3, 26))
            number = f"{prefix}-2026-{n:03d}"
            name = f"{key}_{number}.xml"
            write(OUT / "2026" / f"{month:02d}" / name, invoice_xml(s, number, issued, error, profile, buyer, rnd))
            count += 1
            # Hansa: im Juli abgelehnt (falsche Steuer), drei Tage später berichtigt mit derselben Nummer
            if key == "hansa" and month == 7:
                write(OUT / "2026" / f"{month:02d}" / name.replace(".xml", "_abgelehnt.xml"),
                      invoice_xml(s, number, issued - timedelta(days=3), "tax", profile, buyer, random.Random(n)))
                count += 1
    # Duplikate: Sonnenschein schickt jede Rechnung im Herbst zusätzlich in einem zweiten Postfach
    for f in sorted((OUT / "2026").glob("1[01]/sonnenschein_*.xml")):
        dup = OUT / "postfach-2" / f.name
        dup.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(f, dup)
        count += 1
    # Reine PDFs ohne Rechnungsdaten (Scans, alte Lieferanten)
    if PLAIN_PDF.exists():
        for i, month in enumerate((1, 2, 2, 4, 7, 10), 1):
            dst = OUT / "2026" / f"{month:02d}" / f"scan_{i:02d}.pdf"
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(PLAIN_PDF, dst)
            count += 1
    print(f"{count} Dateien in {OUT}")


if __name__ == "__main__":
    main()
