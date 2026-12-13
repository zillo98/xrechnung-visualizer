/* XRechnung Viewer – Standardliste der Zurückweisungsgründe
 *
 * Fehlercodes des Prüfberichts, bei denen ein inländischer Rechnungsempfänger (B2B) nach der
 * Quellenlage einen belastbaren Grund hat, die Rechnung zurückzuweisen bzw. eine berichtigte
 * Rechnung zu verlangen. Alle anderen Fehler gelten als tolerierbar. Die Liste ist ein Vorschlag
 * und keine Rechtsberatung; sie lässt sich in der App unter „Zurückweisungsgründe“ ändern.
 *
 * Grundlage:
 *  - Formatfehler: Die Datei entspricht nicht der Syntax bzw. deren technischen Vorgaben. Sie ist
 *    dann keine E-Rechnung, sondern eine „sonstige Rechnung“ (BMF-Schreiben vom 15.10.2025, Rn. 6a).
 *    Aufgenommen sind die Verstöße gegen das XML-Schema (cvc-…).
 *  - Geschäftsregelfehler (Rn. 6b) sind kein Formatfehler. Sie sind nur beachtlich, wenn sie eine
 *    Pflichtangabe nach §§ 14 Abs. 4, 14a UStG betreffen: Dann liegt ein Inhaltsfehler vor, und die
 *    Rechnung ist nicht ordnungsmäßig (Rn. 35a; bestätigt im BMF-Schreiben vom 15.10.2026, Rn. 22 f.).
 *    Der Empfänger hat Anspruch auf eine ordnungsmäßige Rechnung. Welche Felder (BT/BG) welche
 *    Pflichtangabe tragen, steht in den „Empfehlungen zu Pflichtangaben in einer E-Rechnung, Teil I“
 *    von KoSIT/FeRD (Stand 25.07.2025), die die Finanzverwaltung empfiehlt (BMF 15.10.2026, Rn. 8 f.).
 *    Aufgenommen sind die Prüfregeln, die das Fehlen oder einen Widerspruch dieser Felder melden.
 *  - Nicht aufgenommen: Geschäftsregeln ohne Bezug zu einer Pflichtangabe, z. B. fehlende
 *    Leitweg-ID (BR-DE-15), Zahlungsanweisungen (BR-DE-1), Kontaktangaben (BR-DE-2, -5, -6, -7),
 *    Codelisten (BR-CL-…, Ausnahme siehe unten) und Nachkommastellen (BR-DEC-…). Sie sind
 *    umsatzsteuerlich unbeachtlich und geben ohne vertragliche Vereinbarung keinen
 *    Zurückweisungsgrund. Dasselbe gilt für Regeln, die eine zusätzliche Angabe beanstanden
 *    (z. B. BR-O-02: USt-IdNr. bei „nicht steuerbar“; BR-S-10, BR-Z-10: Befreiungsgrund bei
 *    Regelsteuersatz bzw. Nullsatz). Wo ein Muster sie erfassen würde, stehen sie als Ausnahme.
 *  - Ungültige Umsatzsteuerkategorie (BR-CL-17, BR-CL-18): aufgenommen, obwohl Codelistenregel.
 *    Bei einem ungültigen Code laufen die Regeln je Kategorie (BR-S-…, BR-E-…, BR-AE-…, BR-DE-16)
 *    nicht; ein fehlender Befreiungshinweis oder eine fehlende Steuernummer bliebe unbemerkt.
 *  - Offen: die Syntaxregeln UBL-…, CII-… und FX-SCH-A-…. Ob ein als Fehler gemeldeter Verstoß
 *    ein Formatfehler ist („technische Vorgaben“ der Syntax, Rn. 6a), lassen die BMF-Schreiben
 *    offen. Die Liste führt sie nicht; wer vorsichtig einstufen will, nimmt sie als Muster auf
 *    (z. B. FX-SCH-A-*, CII-SR-*, UBL-SR-*).
 *  - Nicht geführt sind die deutschen Regeln von Peppol BIS (DE-R-…). Wer mit einem
 *    Peppol-Validator prüft, nimmt die Pendants zu BR-DE-3, -4, -8, -9, -14 und -16 auf
 *    (DE-R-003, -004, -008, -009, -014, -016).
 *  - Regeln, die eine Pflichtangabe und eine andere Angabe zugleich prüfen oder mehr verlangen als
 *    das UStG (BR-CO-09, BR-AE-02 bis -04, BR-G-02 bis -04, BR-O-10), stehen auf der Liste; die
 *    Begründung nennt den Fall, in dem kein Inhaltsfehler vorliegt.
 *
 * Grenzen: Die Prüfregeln erkennen nicht jeden Inhaltsfehler. Ein fehlender Leistungszeitpunkt
 * (§ 14 Abs. 4 Nr. 6 UStG) wird nur als Hinweis gemeldet (BR-DE-TMP-32), Ort und Postleitzahl nur
 * bei XRechnung (BR-DE-…), die Straße gar nicht. Angaben wie „Gutschrift“, die Hinweise nach
 * § 14a Abs. 6 UStG, ein falscher Steuersatz oder eine unzureichende Leistungsbeschreibung prüft
 * keine Regel. „Konform“ und „tolerierbar“ heißen deshalb nicht „ordnungsmäßig“.
 * Auch nicht jeder Formatfehler hat einen Fehlercode: Die ZUGFeRD-Profile MINIMUM und BASIC-WL
 * sind keine E-Rechnung (BMF-Schreiben vom 15.10.2024), werden gegen ihr eigenes Profil aber
 * fehlerfrei geprüft. cvc-… erfasst nur Verstöße gegen das XML-Schema, nicht z. B. nicht
 * wohlgeformtes XML oder eine PDF ohne eingebettete XML.
 *
 * Abgeglichen mit den Regelwerken CEN EN 16931 1.3.17, XRechnung-Schematron 2.6.0 und
 * Factur-X 1.10.0 (Stand 13.12.2026). Die Regeln für IGIC und IPSI heißen dort BR-IG-… und
 * BR-IP-… (im Normtext BR-AF-…, BR-AG-…).
 *
 * Einträge: code = genauer Code oder Muster mit *, note = Begründung, except = Ausnahme von einem
 * Muster (der Code gilt trotz Muster als tolerierbar). Ein genauer Code geht einem Muster vor.
 */
(() => {
  "use strict";

  const N1 = "§ 14 Abs. 4 Nr. 1 UStG", N6 = "§ 14 Abs. 4 Nr. 6 UStG", N7 = "§ 14 Abs. 4 Nr. 7 UStG",
    N8 = "§ 14 Abs. 4 Nr. 8 UStG";
  const vat = (name) => `Umsatzsteuer-Regeln der Kategorie „${name}“: Aufschlüsselung, Steuernummer/USt-IdNr., `
    + "Steuersatz, Bemessungsgrundlage, Steuerbetrag und Befreiungshinweis (§ 14 Abs. 4 Nr. 2, 7, 8, § 14a UStG)";
  // BR-AE-02 bis -04 prüfen die Kennung des Verkäufers und die des Käufers in einer Regel
  const aeIds = (where) => `Steuerschuldnerschaft des Leistungsempfängers (${where}): Steuernummer/USt-IdNr. des `
    + "leistenden Unternehmers oder USt-IdNr./Registernummer des Käufers fehlt (§ 14 Abs. 4 Nr. 2, § 14a Abs. 1 UStG). "
    + "Bei inländischem § 13b UStG ist die Kennung des Käufers keine Pflichtangabe – im Einzelfall prüfen";
  // BR-G-02 bis -04 verlangen die USt-IdNr. (BT-31 oder BT-63); eine Steuernummer erfüllt sie nicht
  const gIds = (where) => `Ausfuhr (${where}): USt-IdNr. des leistenden Unternehmers fehlt. Nach § 14 Abs. 4 Nr. 2 UStG `
    + "genügt die Steuernummer (BT-32) – kein Inhaltsfehler, wenn sie angegeben ist; im Einzelfall prüfen";
  // Kategorie-Kürzel der Regeln -> Umsatzsteuerkategorie (BT-118), soweit abweichend
  const CAT = { IC: "K", IG: "L", IP: "M" };
  const cat = (c) => CAT[c] || c;

  const entries = [
    // Formatfehler
    ["cvc-*", "Formatfehler: XML-Schema verletzt – keine E-Rechnung, nur „sonstige Rechnung“ (BMF 15.10.2025, Rn. 6a)"],

    // Name und Anschrift (Nr. 1)
    ["BR-06", `Name des leistenden Unternehmers fehlt (${N1})`],
    ["BR-08", `Anschrift des leistenden Unternehmers fehlt (${N1})`],
    ["BR-09", `Land in der Anschrift des leistenden Unternehmers fehlt (${N1})`],
    ["BR-DE-3", `Ort in der Anschrift des leistenden Unternehmers fehlt (${N1})`],
    ["BR-DE-4", `Postleitzahl in der Anschrift des leistenden Unternehmers fehlt (${N1})`],
    ["BR-07", `Name des Leistungsempfängers fehlt (${N1})`],
    ["BR-10", `Anschrift des Leistungsempfängers fehlt (${N1})`],
    ["BR-11", `Land in der Anschrift des Leistungsempfängers fehlt (${N1})`],
    ["BR-DE-8", `Ort in der Anschrift des Leistungsempfängers fehlt (${N1})`],
    ["BR-DE-9", `Postleitzahl in der Anschrift des Leistungsempfängers fehlt (${N1})`],

    // Steuernummer oder USt-IdNr. (Nr. 2)
    ["BR-DE-16", "Steuernummer oder USt-IdNr. des leistenden Unternehmers fehlt (§ 14 Abs. 4 Nr. 2 UStG)"],
    ["BR-CO-09", "USt-IdNr. ohne Länderkennzeichen (Verkäufer BT-31, Fiskalvertreter BT-63 oder Käufer BT-48), also "
      + "keine gültige USt-IdNr. (§ 14 Abs. 4 Nr. 2, § 14a UStG). Kein Inhaltsfehler, wenn nur die USt-IdNr. des Käufers "
      + "einer Inlandsrechnung betroffen ist oder zusätzlich eine Steuernummer (BT-32) angegeben ist – im Einzelfall prüfen"],

    // Ausstellungsdatum und Rechnungsnummer (Nr. 3, 4)
    ["BR-03", "Ausstellungsdatum fehlt (§ 14 Abs. 4 Nr. 3 UStG)"],
    ["BR-02", "Rechnungsnummer fehlt (§ 14 Abs. 4 Nr. 4 UStG)"],

    // Menge und Art der Leistung (Nr. 5)
    ["BR-16", "Keine Rechnungsposition: Menge und Art der Leistung fehlen (§ 14 Abs. 4 Nr. 5 UStG)"],
    ["BR-22", "Menge einer Position fehlt (§ 14 Abs. 4 Nr. 5 UStG)"],
    ["BR-25", "Bezeichnung einer Position fehlt (§ 14 Abs. 4 Nr. 5 UStG)"],

    // Leistungszeitpunkt (Nr. 6)
    ["BR-29", `Leistungszeitraum widersprüchlich: Ende vor Beginn (${N6})`],
    ["BR-30", `Leistungszeitraum einer Position widersprüchlich: Ende vor Beginn (${N6})`],
    ["BR-CO-19", `Leistungszeitraum angegeben, aber ohne Beginn und Ende (${N6})`],
    ["BR-CO-20", `Leistungszeitraum einer Position angegeben, aber ohne Beginn und Ende (${N6})`],
    ["PEPPOL-EN16931-R110", `Leistungszeitraum widersprüchlich: Beginn einer Position liegt außerhalb des Rechnungszeitraums (${N6})`],
    ["PEPPOL-EN16931-R111", `Leistungszeitraum widersprüchlich: Ende einer Position liegt außerhalb des Rechnungszeitraums (${N6})`],

    // Entgelt, nach Steuersätzen aufgeschlüsselt (Nr. 7)
    ["BR-12", `Summe der Positionsbeträge fehlt (${N7})`],
    ["BR-13", `Nettobetrag der Rechnung fehlt (${N7})`],
    ["BR-14", `Bruttobetrag der Rechnung fehlt (${N7})`],
    ["BR-24", `Nettobetrag einer Position fehlt (${N7})`],
    ["BR-26", `Nettopreis einer Position fehlt (${N7})`],
    ["BR-31", `Betrag eines Nachlasses auf Dokumentebene fehlt (${N7})`],
    ["BR-36", `Betrag eines Zuschlags auf Dokumentebene fehlt (${N7})`],
    ["BR-41", `Betrag eines Positionsnachlasses fehlt (${N7})`],
    ["BR-43", `Betrag eines Positionszuschlags fehlt (${N7})`],
    ["BR-45", `Bemessungsgrundlage je Steuersatz fehlt (${N7})`],
    ["BR-CO-18", `Keine Aufschlüsselung nach Steuersätzen (${N7})`],
    ["BR-CO-10", `Summe der Positionsbeträge stimmt rechnerisch nicht (${N7})`],
    ["BR-CO-11", `Summe der Nachlässe stimmt rechnerisch nicht (${N7})`],
    ["BR-CO-12", `Summe der Zuschläge stimmt rechnerisch nicht (${N7})`],
    ["BR-CO-13", `Nettobetrag der Rechnung stimmt rechnerisch nicht (${N7})`],
    ["BR-CO-15", `Bruttobetrag stimmt nicht mit Netto plus Umsatzsteuer überein (${N7})`],

    // Steuersatz, Steuerbetrag, Hinweis auf Steuerbefreiung (Nr. 8)
    ["BR-46", `Steuerbetrag je Steuersatz fehlt (${N8})`],
    ["BR-47", `Umsatzsteuerkategorie in der Aufschlüsselung fehlt (${N8})`],
    ["BR-48", `Steuersatz in der Aufschlüsselung fehlt (${N8})`],
    ["BR-DE-14", `Steuersatz in der Aufschlüsselung fehlt (${N8})`],
    ["BR-CO-04", `Umsatzsteuerkategorie einer Position fehlt (${N8})`],
    ["BR-32", `Umsatzsteuerkategorie eines Nachlasses auf Dokumentebene fehlt (${N8})`],
    ["BR-37", `Umsatzsteuerkategorie eines Zuschlags auf Dokumentebene fehlt (${N8})`],
    ["BR-CO-14", `Umsatzsteuer-Gesamtbetrag stimmt nicht mit der Aufschlüsselung überein (${N8})`],
    ["BR-CO-17", `Steuerbetrag passt nicht zu Bemessungsgrundlage und Steuersatz (${N8})`],
    // Ungültige Kategorie: die Regeln je Umsatzsteuerkategorie (unten) und BR-DE-16 laufen dann nicht
    ["BR-CL-17", "Umsatzsteuerkategorie in der Aufschlüsselung ungültig – Befreiungshinweis und Steuernummer/USt-IdNr. "
      + "werden dann nicht geprüft (§ 14 Abs. 4 Nr. 2, 8 UStG)"],
    ["BR-CL-18", "Umsatzsteuerkategorie einer Position, eines Nachlasses oder eines Zuschlags ungültig – Befreiungshinweis "
      + "und Steuernummer/USt-IdNr. werden dann nicht geprüft (§ 14 Abs. 4 Nr. 2, 8 UStG)"],

    // Regeln je Umsatzsteuerkategorie. Die Regeln …-10 für S, Z, IGIC und IPSI beanstanden einen
    // zusätzlich angegebenen Befreiungsgrund und sind deshalb Ausnahmen
    ["BR-S-*", vat("Regelsteuersatz")],
    ["BR-S-10", "Befreiungsgrund bei Regelsteuersatz angegeben – zusätzliche Angabe, keine Pflichtangabe betroffen", true],
    ["BR-Z-*", vat("Nullsatz")],
    ["BR-Z-10", "Befreiungsgrund bei Nullsatz angegeben – zusätzliche Angabe, keine Pflichtangabe betroffen", true],
    ["BR-E-*", vat("steuerbefreit")],
    ["BR-AE-*", vat("Steuerschuldnerschaft des Leistungsempfängers")],
    ["BR-AE-02", aeIds("Position")],
    ["BR-AE-03", aeIds("Nachlass auf Dokumentebene")],
    ["BR-AE-04", aeIds("Zuschlag auf Dokumentebene")],
    ["BR-IC-*", vat("innergemeinschaftliche Lieferung")],
    ["BR-IC-12", "Lieferland bei innergemeinschaftlicher Lieferung fehlt – keine Pflichtangabe nach UStG", true],
    ["BR-G-*", vat("Ausfuhr")],
    ["BR-G-02", gIds("Position")],
    ["BR-G-03", gIds("Nachlass auf Dokumentebene")],
    ["BR-G-04", gIds("Zuschlag auf Dokumentebene")],
    ["BR-IG-*", vat("IGIC (Kanarische Inseln)")],
    ["BR-IG-10", "Befreiungsgrund bei IGIC angegeben – zusätzliche Angabe, keine Pflichtangabe betroffen", true],
    ["BR-IP-*", vat("IPSI (Ceuta und Melilla)")],
    ["BR-IP-10", "Befreiungsgrund bei IPSI angegeben – zusätzliche Angabe, keine Pflichtangabe betroffen", true],
    // „Nicht steuerbar“ ohne Muster: BR-O-02 bis -07 und -11 bis -14 beanstanden zusätzliche Angaben
    // (USt-IdNr., Steuersatz, weitere Kategorien) und betreffen keine Pflichtangabe
    ["BR-O-01", `Aufschlüsselung für die Kategorie „nicht steuerbar“ fehlt oder ist mehrfach vorhanden (${N7})`],
    ["BR-O-08", `Bemessungsgrundlage der Kategorie „nicht steuerbar“ stimmt rechnerisch nicht (${N7})`],
    ["BR-O-09", `Steuerbetrag der Kategorie „nicht steuerbar“ ist nicht 0 (${N8})`],
    ["BR-O-10", `Begründung, warum keine Umsatzsteuer berechnet wird, fehlt (${N8}). Nr. 8 verlangt den Hinweis nur bei `
      + "einer Steuerbefreiung; kein Inhaltsfehler, wenn der Umsatz tatsächlich nicht steuerbar ist – im Einzelfall prüfen"],

    // ZUGFeRD/Factur-X EXTENDED: dort ersetzen eigene Regeln (BR-FXEXT-…) einige der Regeln oben
    ["BR-FXEXT-BR-22", "EXTENDED: Menge einer Position fehlt (§ 14 Abs. 4 Nr. 5 UStG)"],
    ["BR-FXEXT-BR-24", `EXTENDED: Nettobetrag einer Position fehlt (${N7})`],
    ["BR-FXEXT-BR-26", `EXTENDED: Nettopreis einer Position fehlt (${N7})`],
    ["BR-FXEXT-CO-10", `EXTENDED: Summe der Positionsbeträge stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-11", `EXTENDED: Summe der Nachlässe stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-12", `EXTENDED: Summe der Zuschläge stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-13", `EXTENDED: Nettobetrag der Rechnung stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-15", `EXTENDED: Bruttobetrag stimmt nicht mit Netto plus Umsatzsteuer überein (${N7})`],
    ["BR-FXEXT-CO-04", `EXTENDED: Umsatzsteuerkategorie einer Position fehlt (${N8})`],
    ...["S", "Z", "E", "AE", "IC", "G", "O", "IG", "IP"].map((c) => [`BR-FXEXT-${c}-01`,
      `EXTENDED: Aufschlüsselung für die Umsatzsteuerkategorie ${cat(c)} fehlt (${N7})`]),
    // ersetzen BR-S-08, BR-S-09 und BR-CO-17 bzw. BR-…-08 der anderen Kategorien.
    // Im Regelwerk Factur-X 1.09.2 heißt die Regel für S „BR-FXEXT-S08b“ (ohne Bindestrich),
    // in 1.10.0 „BR-FXEXT-S-08b“.
    ["BR-FXEXT-S08b", `EXTENDED: Bemessungsgrundlage je Steuersatz stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-S-08b", `EXTENDED: Bemessungsgrundlage je Steuersatz stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-S-09b", `EXTENDED: Steuerbetrag passt nicht zu Bemessungsgrundlage und Steuersatz (${N8})`],
    ...["Z", "E", "AE", "IC", "G", "O", "IG", "IP"].map((c) => [`BR-FXEXT-${c}-08b`,
      `EXTENDED: Bemessungsgrundlage der Umsatzsteuerkategorie ${cat(c)} stimmt rechnerisch nicht (${N7})`]),

    // Fiskalvertreter (§ 22c UStG)
    ["BR-18", "Name des Fiskalvertreters fehlt (§ 22c Nr. 2 UStG)"],
    ["BR-19", "Anschrift des Fiskalvertreters fehlt (§ 22c Nr. 2 UStG)"],
    ["BR-20", "Land in der Anschrift des Fiskalvertreters fehlt (§ 22c Nr. 2 UStG)"],
    ["BR-56", "USt-IdNr. des Fiskalvertreters fehlt (§ 22c Nr. 3 UStG)"],
  ];

  window.RejectDefaults = {
    entries: entries.map(([code, note, except]) => (except ? { code, note, except: true } : { code, note })),
  };
})();
