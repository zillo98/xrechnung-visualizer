/* XRechnung Viewer – inoffizielle deutsche Erklärungen zu Prüfmeldungen.
 *
 * Die Originalmeldungen des KoSIT-Validators bleiben unverändert; diese Texte
 * werden nur ergänzend angezeigt. Sie sind eine eigene, vereinfachte
 * Erläuterung des Viewers und KEINE amtliche Übersetzung (die verbindliche
 * deutsche Fassung der EN 16931 ist die DIN EN 16931-1).
 *
 * Schnittstelle: window.RuleInfo.explain(code, text)
 *   -> { detail: string|null, family: string|null } oder null
 * Alle Rückgaben sind reiner Text; das Escapen übernimmt app.js.
 */
(() => {
  "use strict";

  /* ------------------------- Regelfamilien ------------------------- */
  const FAMILIES = {
    "BR": "EN 16931 – Kernregel: legt Pflichtangaben und Pflichtbeziehungen zwischen Feldern fest (BT = Business Term, BG = Business Group). Ein Verstoß macht die Rechnung ungültig.",
    "BR-CO": "EN 16931 – Berechnungs- und Konsistenzregel: Summen, Beträge und zusammengehörige Angaben müssen zueinander passen. Meist hilft es, die genannten Beträge nachzurechnen.",
    "BR-CL": "EN 16931 – Codelistenregel: Der Wert muss aus der genannten offiziellen Codeliste stammen (z. B. ISO 4217 für Währungen, UNTDID 1001 für Rechnungsarten).",
    "BR-DEC": "EN 16931 – Nachkommastellen: Beträge dürfen höchstens zwei Nachkommastellen haben.",
    "BR-S": "EN 16931 – Umsatzsteuerkategorie „Standard rated“ (Code S, Regelsteuersatz, z. B. 19 % oder 7 %).",
    "BR-Z": "EN 16931 – Umsatzsteuerkategorie „Zero rated“ (Code Z, Nullsatz).",
    "BR-E": "EN 16931 – Umsatzsteuerkategorie „Exempt from VAT“ (Code E, steuerbefreit).",
    "BR-AE": "EN 16931 – Umsatzsteuerkategorie „Reverse charge“ (Code AE, Steuerschuldnerschaft des Leistungsempfängers, § 13b UStG).",
    "BR-IC": "EN 16931 – Umsatzsteuerkategorie „Intra-community supply“ (Code K, innergemeinschaftliche Lieferung/Leistung).",
    "BR-G": "EN 16931 – Umsatzsteuerkategorie „Export outside the EU“ (Code G, Ausfuhr in ein Drittland).",
    "BR-O": "EN 16931 – Umsatzsteuerkategorie „Not subject to VAT“ (Code O, nicht steuerbar).",
    "BR-AF": "EN 16931 – Umsatzsteuerkategorie „IGIC“ (Code L, Kanarische Inseln).",
    "BR-AG": "EN 16931 – Umsatzsteuerkategorie „IPSI“ (Code M, Ceuta und Melilla).",
    "BR-B": "EN 16931 – Umsatzsteuerkategorie „Split payment“ (Code B, nur für italienische Inlandsrechnungen).",
    "BR-DE": "XRechnung – nationale Regel der KoSIT für Deutschland (CIUS). Die Meldung ist bereits offiziell deutsch formuliert.",
    "BR-DE-TMP": "XRechnung – vorläufige nationale Regel der KoSIT; sie kann in einer späteren Version verschärft oder geändert werden.",
    "BR-DE-CVD": "XRechnung – Prüfung des Aufbaus von Kennungen (z. B. Leitweg-ID oder Schema-Kennungen) nach den Vorgaben der KoSIT.",
    "BR-TMP": "XRechnung – vorläufige technische Regel der KoSIT, die Lücken der Syntaxprüfung schließt.",
    "BR-TMP-CVD": "XRechnung – vorläufige Prüfung des Aufbaus von Kennungen nach den Vorgaben der KoSIT.",
    "BR-DEX": "XRechnung Extension – Regel für die Erweiterung (z. B. Unterpositionen, Zahlungen Dritter). Gilt nur für Rechnungen nach dem Extension-Profil.",
    "PEPPOL-EN16931-R": "Peppol-Regel, die von XRechnung übernommen wurde.",
    "CII-SR": "CII-Syntaxregel: Das Element ist im CII-Format technisch erlaubt, ist für EN 16931 aber nicht vorgesehen oder nur eingeschränkt nutzbar. Meist eine Warnung – der Empfänger muss solche Angaben nicht auswerten.",
    "CII-DT": "CII-Datentypregel: betrifft Attribute oder Formate einfacher Datentypen (z. B. Datumsformat, Kennungen). Nicht vorgesehene Attribute sollten entfernt werden.",
    "UBL-CR": "UBL-Einschränkung (Core Restriction): Das Element gibt es im UBL-Format, EN 16931 sieht es aber nicht vor. Meist eine Warnung – der Empfänger muss solche Angaben nicht auswerten.",
    "UBL-SR": "UBL-Syntaxregel: begrenzt, wie oft oder in welcher Form ein Element in UBL vorkommen darf.",
    "UBL-DT": "UBL-Datentypregel: betrifft Attribute oder Formate einfacher Datentypen. Nicht vorgesehene Attribute sollten entfernt werden.",
  };

  const SCHEMA_FAMILY = "XML-Schema-Prüfung: Die Datei passt nicht zur Struktur des offiziellen XSD-Schemas (falsches oder fehlendes Element, falsche Reihenfolge oder ungültiger Wert). Solange die Schema-Prüfung scheitert, werden die Geschäftsregeln (BR-…) nicht geprüft – nach der Korrektur können also weitere Meldungen auftauchen.";

  /* ----------------------- Einzelne Regeln ------------------------ */
  const RULES = {
    // EN 16931 Kernregeln
    "BR-01": "Die Spezifikationskennung (BT-24) fehlt. Für XRechnung 3.0 lautet sie z. B. „urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0“.",
    "BR-02": "Die Rechnungsnummer (BT-1) fehlt.",
    "BR-03": "Das Rechnungsdatum (BT-2) fehlt.",
    "BR-04": "Der Code der Rechnungsart (BT-3) fehlt, z. B. 380 = Rechnung, 381 = Gutschrift.",
    "BR-05": "Der Währungscode der Rechnung (BT-5) fehlt, z. B. „EUR“.",
    "BR-06": "Der Name des Verkäufers (BT-27) fehlt.",
    "BR-07": "Der Name des Käufers (BT-44) fehlt.",
    "BR-08": "Die Postanschrift des Verkäufers (BG-5) fehlt.",
    "BR-09": "In der Anschrift des Verkäufers fehlt der Ländercode (BT-40), z. B. „DE“.",
    "BR-10": "Die Postanschrift des Käufers (BG-8) fehlt.",
    "BR-11": "In der Anschrift des Käufers fehlt der Ländercode (BT-55), z. B. „DE“.",
    "BR-12": "Die Summe der Positionsnettobeträge (BT-106) fehlt.",
    "BR-13": "Der Rechnungsgesamtbetrag ohne Umsatzsteuer (BT-109) fehlt.",
    "BR-14": "Der Rechnungsgesamtbetrag mit Umsatzsteuer (BT-112) fehlt.",
    "BR-15": "Der fällige Zahlbetrag (BT-115) fehlt.",
    "BR-16": "Die Rechnung enthält keine einzige Rechnungsposition (BG-25).",
    "BR-17": "Wenn ein abweichender Zahlungsempfänger (BG-10) angegeben ist, muss sein Name (BT-59) enthalten sein.",
    "BR-18": "Ist ein Steuervertreter des Verkäufers (BG-11) angegeben, muss sein Name (BT-62) enthalten sein.",
    "BR-19": "Ist ein Steuervertreter des Verkäufers (BG-11) angegeben, muss seine Postanschrift (BG-12) enthalten sein.",
    "BR-20": "In der Anschrift des Steuervertreters (BG-12) fehlt der Ländercode (BT-69).",
    "BR-21": "Jede Rechnungsposition braucht eine Positionsnummer (BT-126).",
    "BR-22": "Jede Rechnungsposition braucht eine Menge (BT-129).",
    "BR-23": "Jede Rechnungsposition braucht eine Mengeneinheit (BT-130), z. B. „H87“ = Stück, „HUR“ = Stunde.",
    "BR-24": "Jede Rechnungsposition braucht einen Nettobetrag (BT-131).",
    "BR-25": "Jede Rechnungsposition braucht eine Artikelbezeichnung (BT-153).",
    "BR-26": "Jede Rechnungsposition braucht einen Nettopreis (BT-146).",
    "BR-27": "Der Nettopreis eines Artikels (BT-146) darf nicht negativ sein. Minderungen gehören in einen Nachlass oder in eine Position mit negativer Menge.",
    "BR-28": "Der Bruttopreis eines Artikels (BT-148) darf nicht negativ sein.",
    "BR-29": "Das Ende des Abrechnungszeitraums (BT-74) liegt vor dessen Beginn (BT-73).",
    "BR-30": "Das Ende des Leistungszeitraums der Position (BT-135) liegt vor dessen Beginn (BT-134).",
    "BR-31": "Jeder Nachlass auf Dokumentebene (BG-20) braucht einen Betrag (BT-92).",
    "BR-32": "Jeder Nachlass auf Dokumentebene (BG-20) braucht einen Umsatzsteuer-Kategoriecode (BT-95).",
    "BR-33": "Jeder Nachlass auf Dokumentebene (BG-20) braucht einen Grund als Text (BT-97) oder als Code (BT-98).",
    "BR-36": "Jeder Zuschlag auf Dokumentebene (BG-21) braucht einen Betrag (BT-99).",
    "BR-37": "Jeder Zuschlag auf Dokumentebene (BG-21) braucht einen Umsatzsteuer-Kategoriecode (BT-102).",
    "BR-38": "Jeder Zuschlag auf Dokumentebene (BG-21) braucht einen Grund als Text (BT-104) oder als Code (BT-105).",
    "BR-41": "Jeder Nachlass auf Positionsebene (BG-27) braucht einen Betrag (BT-136).",
    "BR-42": "Jeder Nachlass auf Positionsebene (BG-27) braucht einen Grund als Text (BT-139) oder als Code (BT-140).",
    "BR-43": "Jeder Zuschlag auf Positionsebene (BG-28) braucht einen Betrag (BT-141).",
    "BR-44": "Jeder Zuschlag auf Positionsebene (BG-28) braucht einen Grund als Text (BT-144) oder als Code (BT-145).",
    "BR-45": "Jede Zeile der Umsatzsteueraufstellung (BG-23) braucht eine Bemessungsgrundlage (BT-116).",
    "BR-46": "Jede Zeile der Umsatzsteueraufstellung (BG-23) braucht einen Steuerbetrag (BT-117).",
    "BR-47": "Jede Zeile der Umsatzsteueraufstellung (BG-23) braucht einen Kategoriecode (BT-118).",
    "BR-48": "Jede Zeile der Umsatzsteueraufstellung (BG-23) braucht einen Steuersatz (BT-119). Ausnahme: Kategorie O (nicht steuerbar).",
    "BR-49": "Bei den Zahlungsanweisungen (BG-16) fehlt der Code der Zahlungsart (BT-81), z. B. 58 = SEPA-Überweisung.",
    "BR-50": "Bei Zahlung per Überweisung fehlt die Kontokennung (BT-84), in der Regel die IBAN.",
    "BR-51": "Eine Kartennummer darf nie vollständig in der Rechnung stehen – höchstens die ersten 6 und die letzten 4 Ziffern.",
    "BR-52": "Jedes rechnungsbegründende Dokument (BG-24) braucht eine Kennung (BT-122).",
    "BR-53": "Ist eine abweichende Steuerwährung (BT-6) angegeben, muss auch der Umsatzsteuer-Gesamtbetrag in dieser Währung (BT-111) enthalten sein.",
    "BR-54": "Jedes Artikelmerkmal (BG-32) braucht einen Namen (BT-160) und einen Wert (BT-161).",
    "BR-55": "Jeder Verweis auf eine vorausgegangene Rechnung (BG-3) braucht deren Rechnungsnummer (BT-25).",
    "BR-56": "Ist ein Steuervertreter (BG-11) angegeben, braucht er eine USt-IdNr. (BT-63).",
    "BR-57": "In der Lieferanschrift (BG-15) fehlt der Ländercode (BT-80).",
    "BR-61": "Bei Zahlungsart Überweisung (SEPA, national oder international) muss die Kontokennung (BT-84) angegeben sein, in der Regel die IBAN.",
    "BR-62": "Bei der elektronischen Adresse des Verkäufers (BT-34) fehlt das Attribut für das Schema (schemeID), z. B. „EM“ für E-Mail.",
    "BR-63": "Bei der elektronischen Adresse des Käufers (BT-49) fehlt das Attribut für das Schema (schemeID); für die Leitweg-ID ist das „0204“.",
    "BR-64": "Bei der Artikelkennung nach Standard (BT-157) fehlt das Schema-Attribut, z. B. „0160“ für GTIN.",
    "BR-65": "Bei der Artikelklassifizierung (BT-158) fehlt das Schema-Attribut (listID).",

    // Berechnung und Konsistenz
    "BR-CO-03": "Steuerdatum (BT-7) und Code für das Steuerdatum (BT-8) dürfen nicht beide angegeben sein – nur eines von beiden.",
    "BR-CO-04": "Jede Rechnungsposition braucht einen Umsatzsteuer-Kategoriecode (BT-151).",
    "BR-CO-05": "Grund-Code (BT-98) und Grund-Text (BT-97) eines Nachlasses auf Dokumentebene müssen dasselbe aussagen.",
    "BR-CO-06": "Grund-Code (BT-105) und Grund-Text (BT-104) eines Zuschlags auf Dokumentebene müssen dasselbe aussagen.",
    "BR-CO-07": "Grund-Code (BT-140) und Grund-Text (BT-139) eines Nachlasses auf Positionsebene müssen dasselbe aussagen.",
    "BR-CO-08": "Grund-Code (BT-145) und Grund-Text (BT-144) eines Zuschlags auf Positionsebene müssen dasselbe aussagen.",
    "BR-CO-09": "Die USt-IdNr. (BT-31, BT-63, BT-48) muss mit dem zweistelligen Ländercode beginnen, z. B. „DE123456789“. Griechenland darf „EL“ verwenden.",
    "BR-CO-10": "Die Summe der Positionsnettobeträge (BT-106) stimmt nicht mit der Summe aller Positionsbeträge (BT-131) überein.",
    "BR-CO-11": "Die Summe der Nachlässe (BT-107) stimmt nicht mit der Summe der einzelnen Nachlässe auf Dokumentebene (BT-92) überein.",
    "BR-CO-12": "Die Summe der Zuschläge (BT-108) stimmt nicht mit der Summe der einzelnen Zuschläge auf Dokumentebene (BT-99) überein.",
    "BR-CO-13": "Der Gesamtbetrag ohne USt (BT-109) muss gleich Summe der Positionen − Nachlässe + Zuschläge sein (BT-106 − BT-107 + BT-108).",
    "BR-CO-14": "Der Umsatzsteuer-Gesamtbetrag (BT-110) muss gleich der Summe der Steuerbeträge aller Zeilen der USt-Aufstellung (BT-117) sein.",
    "BR-CO-15": "Der Gesamtbetrag mit USt (BT-112) muss gleich Gesamtbetrag ohne USt (BT-109) + Umsatzsteuer (BT-110) sein.",
    "BR-CO-16": "Der fällige Betrag (BT-115) muss gleich Bruttobetrag (BT-112) − bereits gezahlt (BT-113) + Rundungsbetrag (BT-114) sein.",
    "BR-CO-17": "Der Steuerbetrag einer USt-Zeile (BT-117) muss Bemessungsgrundlage (BT-116) × Steuersatz (BT-119) / 100 sein, auf zwei Stellen gerundet.",
    "BR-CO-18": "Die Rechnung enthält keine Umsatzsteueraufstellung (BG-23) – mindestens eine Zeile ist Pflicht.",
    "BR-CO-19": "Ein Abrechnungszeitraum (BG-14) ist angegeben, aber weder Beginn (BT-73) noch Ende (BT-74).",
    "BR-CO-20": "Ein Leistungszeitraum der Position (BG-26) ist angegeben, aber weder Beginn (BT-134) noch Ende (BT-135).",
    "BR-CO-21": "Ein Nachlass auf Dokumentebene braucht einen Grund als Text (BT-97) und/oder Code (BT-98).",
    "BR-CO-22": "Ein Zuschlag auf Dokumentebene braucht einen Grund als Text (BT-104) und/oder Code (BT-105).",
    "BR-CO-23": "Ein Nachlass auf Positionsebene braucht einen Grund als Text (BT-139) und/oder Code (BT-140).",
    "BR-CO-24": "Ein Zuschlag auf Positionsebene braucht einen Grund als Text (BT-144) und/oder Code (BT-145).",
    "BR-CO-25": "Ist der fällige Betrag (BT-115) positiv, muss ein Fälligkeitsdatum (BT-9) oder eine Zahlungsbedingung (BT-20) angegeben sein.",
    "BR-CO-26": "Der Verkäufer muss eindeutig erkennbar sein: Es fehlt eine Verkäuferkennung (BT-29), Registernummer (BT-30) oder USt-IdNr. (BT-31).",

    // Codelisten
    "BR-CL-01": "Der Code der Rechnungsart (BT-3) ist nicht zulässig. Erlaubt sind Codes aus UNTDID 1001, z. B. 380 Rechnung, 381 Gutschrift, 384 Rechnungskorrektur, 326 Teilrechnung, 875/876/877 Bau-Abschlagsrechnungen.",
    "BR-CL-03": "Ein Währungsattribut (currencyID) ist kein gültiger ISO-4217-Code, z. B. „EUR“.",
    "BR-CL-04": "Der Rechnungswährungscode (BT-5) ist kein gültiger ISO-4217-Code, z. B. „EUR“.",
    "BR-CL-05": "Der Steuerwährungscode (BT-6) ist kein gültiger ISO-4217-Code.",
    "BR-CL-06": "Der Code für das Steuerdatum (BT-8) ist nicht zulässig (UNTDID 2475: 3, 35 oder 432).",
    "BR-CL-07": "Das Schema der Objektkennung (BT-18) ist nicht zulässig (UNTDID 1153).",
    "BR-CL-08": "Der Betreff-Code einer Bemerkung (BT-21) ist nicht zulässig (UNTDID 4451, z. B. AAI, REG, SUR).",
    "BR-CL-10": "Das Schema einer Kennung ist nicht in der ISO-6523-ICD-Liste (z. B. 0088 für GLN, 0204 für Leitweg-ID).",
    "BR-CL-11": "Das Schema einer Registernummer ist nicht in der ISO-6523-ICD-Liste.",
    "BR-CL-13": "Das Schema der Artikelklassifizierung (BT-158) ist nicht in UNTDID 7143 (z. B. „STI“, „CV“).",
    "BR-CL-14": "Ein Ländercode ist kein gültiger ISO-3166-1-Code (zweistellig, z. B. „DE“, „AT“).",
    "BR-CL-15": "Ein Ländercode ist kein gültiger ISO-3166-1-Code (zweistellig, z. B. „DE“, „AT“).",
    "BR-CL-16": "Der Code der Zahlungsart (BT-81) ist nicht in UNTDID 4461, z. B. 58 SEPA-Überweisung, 59 SEPA-Lastschrift, 30 Überweisung.",
    "BR-CL-17": "Ein Umsatzsteuer-Kategoriecode ist nicht in UNCL 5305 (S, Z, E, AE, K, G, O, L, M).",
    "BR-CL-18": "Ein Umsatzsteuer-Kategoriecode ist nicht in UNCL 5305 (S, Z, E, AE, K, G, O, L, M).",
    "BR-CL-19": "Der Code eines Nachlassgrunds ist nicht in UNCL 5189 (z. B. 95 Rabatt).",
    "BR-CL-20": "Der Code eines Zuschlaggrunds ist nicht in UNCL 7161 (z. B. FC Frachtkosten).",
    "BR-CL-21": "Das Schema der Artikelkennung (BT-157) ist nicht in der ISO-6523-ICD-Liste (z. B. 0160 für GTIN).",
    "BR-CL-22": "Der Code des Befreiungsgrunds (BT-121) ist nicht in der VATEX-Liste (z. B. „VATEX-EU-AE“ für Reverse Charge).",
    "BR-CL-23": "Die Mengeneinheit ist nicht in UN/ECE Recommendation 20/21 (z. B. „H87“ Stück, „HUR“ Stunde, „C62“ Einheit, „KGM“ Kilogramm).",
    "BR-CL-24": "Der MIME-Typ eines Anhangs ist nicht zulässig. Erlaubt sind u. a. application/pdf, image/png, image/jpeg, text/csv, Excel (xlsx) und OpenDocument-Tabellen.",
    "BR-CL-25": "Das Schema einer elektronischen Adresse ist nicht in der EAS-Liste (z. B. „EM“ für E-Mail, „0204“ für Leitweg-ID, „9930“ für deutsche USt-IdNr.).",
    "BR-CL-26": "Das Schema der Lieferortkennung (BT-71) ist nicht in der ISO-6523-ICD-Liste.",

    // Weitere Umsatzsteuer-Sonderregeln
    "BR-IC-11": "Bei innergemeinschaftlicher Lieferung muss das Lieferdatum (BT-72) oder ein Abrechnungszeitraum (BG-14) angegeben sein.",
    "BR-IC-12": "Bei innergemeinschaftlicher Lieferung muss der Ländercode der Lieferanschrift (BT-80) angegeben sein.",
    "BR-O-11": "Enthält die USt-Aufstellung die Kategorie O (nicht steuerbar), darf es keine weiteren Zeilen in der USt-Aufstellung geben.",
    "BR-O-12": "Enthält die USt-Aufstellung die Kategorie O, müssen auch alle Rechnungspositionen Kategorie O haben.",
    "BR-O-13": "Enthält die USt-Aufstellung die Kategorie O, müssen auch alle Nachlässe auf Dokumentebene Kategorie O haben.",
    "BR-O-14": "Enthält die USt-Aufstellung die Kategorie O, müssen auch alle Zuschläge auf Dokumentebene Kategorie O haben.",
    "BR-B-01": "Die Kategorie „Split payment“ (B) ist nur in italienischen Inlandsrechnungen erlaubt.",
    "BR-B-02": "Eine Rechnung mit Kategorie „Split payment“ (B) darf keine Positionen, Nachlässe oder Zuschläge mit Kategorie „Standard rated“ (S) enthalten.",

    // XRechnung Extension
    "BR-DEX-02": "Der Nettobetrag einer Position mit Unterpositionen soll der Summe der Nettobeträge der direkt darunterliegenden Unterpositionen entsprechen.",
    "BR-DEX-03": "Jede Unterposition (BG-DEX-01) braucht genau eine eigene Umsatzsteuerangabe (BG-DEX-06).",
    "BR-DEX-09": "Der fällige Betrag (BT-115) muss gleich Bruttobetrag (BT-112) − bereits gezahlt (BT-113) + Rundung (BT-114) + Summe der Zahlungen Dritter (BT-DEX-002) sein.",
    "BR-DEX-15": "Die CII-Datei enthält vermutlich Unterpositionen. Die normale XRechnung unterstützt sie nicht; dafür ist das Extension-Profil nötig.",

    // Vorläufige KoSIT-Regeln
    "BR-TMP-2": "Der Verweis auf ein externes Dokument (BT-124) muss eine vollständige URL sein, z. B. „https://…“.",
    "BR-TMP-3": "Die Preisbasismenge (BT-149) und ihre Einheit (BT-150) müssen beim Brutto- und Nettopreis übereinstimmen, wenn beide angegeben sind.",
    "BR-TMP-6": "Datumsangaben in UBL müssen die Form JJJJ-MM-TT haben, z. B. 2026-12-05.",
    "BR-TMP-7": "Datumsangaben in CII brauchen das Attribut format=\"102\" und die Form JJJJMMTT, z. B. 20261205.",

    // Peppol
    "PEPPOL-EN16931-R001": "Die Prozesskennung (BT-23) fehlt. Für XRechnung ist sie Pflicht, z. B. „urn:fdc:peppol.eu:2017:poacc:billing:01:1.0“.",
    "PEPPOL-EN16931-R005": "Ist eine Steuerwährung (BT-6) angegeben, muss sie sich von der Rechnungswährung (BT-5) unterscheiden.",
    "PEPPOL-EN16931-R008": "Das Dokument enthält leere Elemente. Elemente ohne Inhalt sollten ganz weggelassen werden.",
    "PEPPOL-EN16931-R010": "Die elektronische Adresse des Käufers (BT-49) fehlt, in der Verwaltung meist die Leitweg-ID.",
    "PEPPOL-EN16931-R020": "Die elektronische Adresse des Verkäufers (BT-34) fehlt, z. B. eine E-Mail-Adresse.",
    "PEPPOL-EN16931-R040": "Betrag eines Nachlasses/Zuschlags muss Basisbetrag × Prozentsatz / 100 sein, wenn beide angegeben sind.",
    "PEPPOL-EN16931-R041": "Ist ein Prozentsatz für Nachlass/Zuschlag angegeben, muss auch der Basisbetrag angegeben sein.",
    "PEPPOL-EN16931-R042": "Ist ein Basisbetrag für Nachlass/Zuschlag angegeben, muss auch der Prozentsatz angegeben sein.",
    "PEPPOL-EN16931-R043": "Der ChargeIndicator muss genau „true“ (Zuschlag) oder „false“ (Nachlass) lauten.",
    "PEPPOL-EN16931-R044": "Zuschläge auf Preisebene sind nicht erlaubt, nur Nachlässe (ChargeIndicator = false).",
    "PEPPOL-EN16931-R046": "Der Nettopreis (BT-146) muss Bruttopreis (BT-148) − Preisnachlass (BT-147) sein.",
    "PEPPOL-EN16931-R053": "Es darf höchstens einen Steuergesamtbetrag in der Rechnungswährung geben.",
    "PEPPOL-EN16931-R054": "Ist eine Steuerwährung (BT-6) angegeben, muss es genau einen Steuergesamtbetrag in dieser Währung geben.",
    "PEPPOL-EN16931-R055": "Der Umsatzsteuerbetrag in Rechnungswährung (BT-110) und in Steuerwährung (BT-111) müssen dasselbe Vorzeichen haben.",
    "PEPPOL-EN16931-R061": "Bei Lastschrift muss die Mandatsreferenz (BT-89) angegeben sein.",
    "PEPPOL-EN16931-R101": "Ein zusätzliches Referenzdokument auf Positionsebene darf nur die Objektkennung (BT-128) tragen.",
    "PEPPOL-EN16931-R110": "Der Beginn des Leistungszeitraums der Position (BT-134) liegt außerhalb des Abrechnungszeitraums der Rechnung.",
    "PEPPOL-EN16931-R111": "Das Ende des Leistungszeitraums der Position (BT-135) liegt außerhalb des Abrechnungszeitraums der Rechnung.",
    "PEPPOL-EN16931-R120": "Der Positionsnettobetrag (BT-131) muss Menge × (Nettopreis / Preisbasismenge) + Zuschläge − Nachlässe der Position sein.",
    "PEPPOL-EN16931-R121": "Die Preisbasismenge (BT-149) muss größer als null sein.",
    "PEPPOL-EN16931-R130": "Die Einheit der Preisbasismenge (BT-150) muss der Einheit der Menge (BT-130) entsprechen.",

    // Syntax-Sonderfälle
    "CII-DT-097": "Ein Datum mit format=\"102\" muss genau acht Ziffern in der Form JJJJMMTT haben, z. B. 20261205 – ohne Bindestriche oder Uhrzeit.",
    "UBL-CR-002": "Das Element UBLVersionID sollte fehlen; wenn es angegeben ist, muss es „2.1“ lauten.",
    "CII-SR-221": "Unterpositionen (IncludedSubordinateTradeLineItem) gibt es in EN 16931 nicht. Der Empfänger muss sie nicht auswerten; maßgeblich sind nur die Hauptpositionen.",
  };

  /* ---------------- Umsatzsteuer-Kategorien (01–10) ---------------- */
  // Die Regeln BR-S/Z/E/AE/IC/G/O/AF/AG-01…10 sind je Kategorie gleich aufgebaut,
  // unterscheiden sich aber bei Steuersatz, Kennungen und Befreiungsgrund.
  const SELLER_ANY = "die USt-IdNr. des Verkäufers (BT-31), seine Steuernummer (BT-32) und/oder die USt-IdNr. des Steuervertreters (BT-63)";
  const VAT_CATS = {
    S:  { name: "„Standard rated“ (S)", multi: true, ids: `muss ${SELLER_ANY} enthalten`, rate: ">0", tax: "rate", reason: "forbidden" },
    Z:  { name: "„Zero rated“ (Z)", ids: `muss ${SELLER_ANY} enthalten`, rate: "0", tax: "0", reason: "forbidden" },
    E:  { name: "„Exempt from VAT“ (E)", ids: `muss ${SELLER_ANY} enthalten`, rate: "0", tax: "0", reason: "required" },
    AE: { name: "„Reverse charge“ (AE)", ids: `muss ${SELLER_ANY} sowie die USt-IdNr. (BT-48) und/oder Registernummer (BT-47) des Käufers enthalten`, rate: "0", tax: "0", reason: "required" },
    IC: { name: "„Intra-community supply“ (K)", ids: "muss die USt-IdNr. des Verkäufers (BT-31) oder des Steuervertreters (BT-63) und die USt-IdNr. des Käufers (BT-48) enthalten", rate: "0", tax: "0", reason: "required" },
    G:  { name: "„Export outside the EU“ (G)", ids: "muss die USt-IdNr. des Verkäufers (BT-31) oder des Steuervertreters (BT-63) enthalten", rate: "0", tax: "0", reason: "required" },
    O:  { name: "„Not subject to VAT“ (O)", ids: "darf keine USt-IdNr. enthalten – weder vom Verkäufer (BT-31), Steuervertreter (BT-63) noch Käufer (BT-48)", rate: "none", tax: "0", reason: "required" },
    AF: { name: "„IGIC“ (L)", multi: true, ids: `muss ${SELLER_ANY} enthalten`, rate: ">=0", rate05: ">0", tax: "rate", reason: "forbidden" },
    AG: { name: "„IPSI“ (M)", multi: true, ids: `muss ${SELLER_ANY} enthalten`, rate: ">=0", tax: "rate", reason: "forbidden" },
  };
  const VAT_TARGETS = {
    // [Nominativ, Dativ, Steuersatzfeld]
    2: ["eine Rechnungsposition (BG-25)", "einer Rechnungsposition (BG-25)", "Steuersatz der Position (BT-152)"],
    3: ["ein Nachlass auf Dokumentebene (BG-20)", "einem Nachlass auf Dokumentebene (BG-20)", "Steuersatz des Nachlasses (BT-96)"],
    4: ["ein Zuschlag auf Dokumentebene (BG-21)", "einem Zuschlag auf Dokumentebene (BG-21)", "Steuersatz des Zuschlags (BT-103)"],
  };

  function vatRule(cat, n) {
    const c = VAT_CATS[cat];
    if (!c) return null;
    const k = c.name;
    switch (n) {
      case 1:
        return `Wird die Kategorie ${k} in einer Position, einem Nachlass oder Zuschlag verwendet, muss die USt-Aufstellung (BG-23) ${c.multi ? "mindestens eine Zeile (je Steuersatz eine)" : "genau eine Zeile"} mit dieser Kategorie enthalten.`;
      case 2: case 3: case 4:
        return `Hat ${VAT_TARGETS[n][0]} die Kategorie ${k}, ${c.ids.replace(/^(muss|darf)/, "$1 die Rechnung")}.`;
      case 5: case 6: case 7: {
        const [, where, field] = VAT_TARGETS[n - 3];
        const rate = n === 5 && c.rate05 ? c.rate05 : c.rate;
        const rule = rate === "none" ? `darf kein ${field} angegeben sein`
          : rate === "0" ? `muss der ${field} 0 sein`
          : rate === ">0" ? `muss der ${field} größer als 0 sein`
          : `muss der ${field} 0 oder größer sein`;
        return `Bei Kategorie ${k} in ${where} ${rule}.`;
      }
      case 8:
        return `Die Bemessungsgrundlage (BT-116) der USt-Zeile mit Kategorie ${k}${c.multi ? " muss je Steuersatz" : " muss"} gleich Summe der Positionsnettobeträge + Zuschläge − Nachlässe dieser Kategorie sein.`;
      case 9:
        return c.tax === "rate"
          ? `Der Steuerbetrag (BT-117) der USt-Zeile mit Kategorie ${k} muss Bemessungsgrundlage (BT-116) × Steuersatz (BT-119) sein.`
          : `Der Steuerbetrag (BT-117) der USt-Zeile mit Kategorie ${k} muss 0 sein.`;
      case 10:
        return c.reason === "required"
          ? `Die USt-Zeile mit Kategorie ${k} braucht einen Befreiungsgrund als Code (BT-121, VATEX-Liste) oder Text (BT-120).`
          : `Die USt-Zeile mit Kategorie ${k} darf keinen Befreiungsgrund (BT-120/BT-121) enthalten.`;
    }
    return null;
  }

  /* ------------------ Muster für Syntaxregeln ------------------ */
  // Die ca. 1100 UBL-CR/CII-SR/…-DT-Regeln sind formelhaft; die Elementnamen
  // bleiben im Original, nur der Satz wird übertragen.
  const PATTERNS = [
    [/^A UBL (?:invoice|credit note) should not include (?:the |an? )?(.+?)\.?$/i, (e) => `Das UBL-Dokument sollte „${e}“ nicht enthalten.`],
    [/^A UBL (?:invoice|credit note) shall not include (?:the |an? )?(.+?)\.?$/i, (e) => `Das UBL-Dokument darf „${e}“ nicht enthalten.`],
    [/^(.+?) should not be present\.?$/i, (e) => `„${e}“ sollte nicht vorhanden sein.`],
    [/^(.+?) shall not be used\.?$/i, (e) => `„${e}“ darf nicht verwendet werden.`],
    [/^(.+?) (?:should|shall) (?:exist|occur) (?:at most|maximum) once in (.+?)\.?$/i, (e, p) => `„${e}“ darf in „${p}“ höchstens einmal vorkommen.`],
    [/^(.+?) (?:should|shall) (?:exist|occur) (?:at most|maximum) once(,.*)?\.?$/i, (e) => `„${e}“ darf höchstens einmal vorkommen.`],
    [/^(.+?) (?:should|shall) occur maximum twice(?: in (.+?))?\.?$/i, (e) => `„${e}“ darf höchstens zweimal vorkommen.`],
    [/^(.+?) must exist exactly once\.?$/i, (e) => `„${e}“ muss genau einmal vorkommen.`],
    [/^(.+?) must be present if (.+?) is present\.?$/i, (e, p) => `„${e}“ muss angegeben sein, wenn „${p}“ vorhanden ist.`],
    [/^(.+?) shall be decimal up to two fraction digits\.?$/i, (e) => `„${e}“ darf höchstens zwei Nachkommastellen haben.`],
  ];

  /* --------------------- XML-Schema-Fehler --------------------- */
  const SCHEMA = [
    [/^cvc-complex-type\.2\.4\.[abd]/, "An dieser Stelle steht ein Element, das hier nicht erwartet wird – es ist falsch geschrieben, im falschen Namensraum, an der falschen Position (die Reihenfolge ist im Schema fest) oder dort gar nicht erlaubt. Die Meldung nennt das erwartete Element."],
    [/^cvc-complex-type\.2\.4\.c/, "Ein Pflichtelement fehlt bzw. wurde nicht an der erwarteten Stelle gefunden."],
    [/^cvc-complex-type\.2\.[123]/, "Ein Element enthält Text oder Unterelemente, die sein Typ nicht erlaubt."],
    [/^cvc-complex-type\.3\.2\.2/, "Ein Element trägt ein Attribut, das hier nicht erlaubt ist."],
    [/^cvc-complex-type\.4/, "Einem Element fehlt ein Pflichtattribut."],
    [/^cvc-(datatype-valid|type\.3\.1\.3|attribute\.3)/, "Ein Wert hat nicht das erwartete Format, z. B. Text statt Zahl oder ein falsch geschriebenes Datum."],
    [/^cvc-pattern-valid/, "Ein Wert entspricht nicht dem vorgeschriebenen Muster."],
    [/^cvc-enumeration-valid/, "Ein Wert ist nicht in der Liste der erlaubten Werte."],
    [/^cvc-(min|max)Length-valid|^cvc-length-valid/, "Ein Wert ist zu kurz oder zu lang."],
    [/^cvc-(min|max)(In|Ex)clusive-valid|^cvc-(total|fraction)Digits-valid/, "Ein Zahlenwert liegt außerhalb des erlaubten Bereichs oder hat zu viele Stellen."],
    [/^cvc-elt\.1/, "Das Wurzelelement ist dem Schema unbekannt – vermutlich falscher Namensraum oder kein XRechnung-Dokument."],
  ];

  function family(code) {
    const key = code.replace(/-[a-z]$/, "").replace(/-?\d+[a-z]?$/, "");
    return Object.hasOwn(FAMILIES, key) ? FAMILIES[key] : null;
  }

  function stripPrefix(text) {
    const m = /^\[[^\]]*\]\s*-?\s*(.*)$/s.exec(text || "");
    return (m ? m[1] : text || "").trim();
  }

  function explain(code, text) {
    code = (code || "").trim();
    if (!code) return null;

    if (code.startsWith("cvc-")) {
      const hit = SCHEMA.find(([re]) => re.test(code));
      return { detail: hit ? hit[1] : null, family: SCHEMA_FAMILY };
    }

    const fam = family(code);
    let detail = Object.hasOwn(RULES, code) ? RULES[code] : null;

    if (!detail) {
      const vat = /^BR-(S|Z|E|AE|IC|G|O|AF|AG)-(\d{2})$/.exec(code);
      if (vat) detail = vatRule(vat[1], Number(vat[2]));
    }
    if (!detail && /^(UBL|CII)-(CR|SR|DT)-/.test(code)) {
      const t = stripPrefix(text);
      for (const [re, fn] of PATTERNS) {
        const m = re.exec(t);
        if (m) { detail = fn(m[1].trim(), m[2] && m[2].trim()); break; }
      }
    }
    if (!detail) {
      const dec = /^BR-DEC-\d+$/.test(code) && /\((BT-\d+)\)/.exec(text || "");
      if (dec) detail = `Der Betrag ${dec[1]} darf höchstens zwei Nachkommastellen haben, z. B. 119.00 statt 119.000.`;
    }

    if (!detail && !fam) return null;
    return { detail, family: fam };
  }

  window.RuleInfo = { explain };
})();
