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
 *  - Inhaltsfehler: Verstöße gegen Pflichtangaben nach §§ 14 Abs. 4, 14a UStG machen die Rechnung
 *    nicht ordnungsmäßig (Rn. 35a); der Empfänger hat Anspruch auf eine ordnungsmäßige Rechnung.
 *    Welche Felder (BT/BG) welche Pflichtangabe tragen, steht in den „Empfehlungen zu Pflichtangaben
 *    in einer E-Rechnung, Teil I“ von KoSIT/FeRD (Stand 25.07.2025). Aufgenommen sind die Prüfregeln,
 *    die das Fehlen oder einen rechnerischen Widerspruch dieser Felder melden.
 *  - Nicht aufgenommen: reine Geschäftsregelfehler ohne Bezug zu einer Pflichtangabe, z. B. fehlende
 *    Leitweg-ID (BR-DE-15), Zahlungsanweisungen (BR-DE-1), Kontaktangaben (BR-DE-2, -5, -6, -7),
 *    Codelisten (BR-CL-…), Nachkommastellen (BR-DEC-…) und die Syntaxregeln UBL-…/CII-…. Sie sind
 *    umsatzsteuerlich unbeachtlich (Rn. 35a) und geben ohne vertragliche Vereinbarung keinen
 *    Zurückweisungsgrund.
 *
 * Einträge: code = genauer Code oder Muster mit *, note = Begründung, except = Ausnahme von einem
 * Muster (der Code gilt trotz Muster als tolerierbar).
 */
(() => {
  "use strict";

  const N1 = "§ 14 Abs. 4 Nr. 1 UStG", N7 = "§ 14 Abs. 4 Nr. 7 UStG", N8 = "§ 14 Abs. 4 Nr. 8 UStG";
  const vat = (name) => `Umsatzsteuer-Regeln der Kategorie „${name}“: Steuernummer/USt-IdNr., Steuersatz, `
    + "Bemessungsgrundlage, Steuerbetrag und Befreiungshinweis (§ 14 Abs. 4 Nr. 2, 7, 8, § 14a UStG)";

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
    ["BR-CO-09", "USt-IdNr. ohne Länderkennzeichen, also keine gültige USt-IdNr. (§ 14 Abs. 4 Nr. 2, § 14a UStG)"],

    // Ausstellungsdatum und Rechnungsnummer (Nr. 3, 4)
    ["BR-03", "Ausstellungsdatum fehlt (§ 14 Abs. 4 Nr. 3 UStG)"],
    ["BR-02", "Rechnungsnummer fehlt (§ 14 Abs. 4 Nr. 4 UStG)"],

    // Menge und Art der Leistung (Nr. 5)
    ["BR-16", "Keine Rechnungsposition: Menge und Art der Leistung fehlen (§ 14 Abs. 4 Nr. 5 UStG)"],
    ["BR-22", "Menge einer Position fehlt (§ 14 Abs. 4 Nr. 5 UStG)"],
    ["BR-25", "Bezeichnung einer Position fehlt (§ 14 Abs. 4 Nr. 5 UStG)"],

    // Leistungszeitpunkt (Nr. 6)
    ["BR-29", "Leistungszeitraum widersprüchlich: Ende vor Beginn (§ 14 Abs. 4 Nr. 6 UStG)"],
    ["BR-30", "Leistungszeitraum einer Position widersprüchlich: Ende vor Beginn (§ 14 Abs. 4 Nr. 6 UStG)"],

    // Entgelt, nach Steuersätzen aufgeschlüsselt (Nr. 7)
    ["BR-12", `Summe der Positionsbeträge fehlt (${N7})`],
    ["BR-13", `Nettobetrag der Rechnung fehlt (${N7})`],
    ["BR-14", `Bruttobetrag der Rechnung fehlt (${N7})`],
    ["BR-24", `Nettobetrag einer Position fehlt (${N7})`],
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
    ["BR-CO-14", `Umsatzsteuer-Gesamtbetrag stimmt nicht mit der Aufschlüsselung überein (${N8})`],
    ["BR-CO-17", `Steuerbetrag passt nicht zu Bemessungsgrundlage und Steuersatz (${N8})`],

    // Regeln je Umsatzsteuerkategorie
    ["BR-S-*", vat("Regelsteuersatz")],
    ["BR-Z-*", vat("Nullsatz")],
    ["BR-E-*", vat("steuerbefreit")],
    ["BR-AE-*", vat("Steuerschuldnerschaft des Leistungsempfängers")],
    ["BR-IC-*", vat("innergemeinschaftliche Lieferung")],
    ["BR-G-*", vat("Ausfuhr")],
    ["BR-O-*", vat("nicht steuerbar")],
    ["BR-IC-12", "Lieferland bei innergemeinschaftlicher Lieferung fehlt – keine Pflichtangabe nach UStG", true],

    // ZUGFeRD/Factur-X EXTENDED: dort ersetzen eigene Regeln (BR-FXEXT-…) einige der Regeln oben
    ["BR-FXEXT-BR-22", "EXTENDED: Menge einer Position fehlt (§ 14 Abs. 4 Nr. 5 UStG)"],
    ["BR-FXEXT-BR-24", `EXTENDED: Nettobetrag einer Position fehlt (${N7})`],
    ["BR-FXEXT-CO-10", `EXTENDED: Summe der Positionsbeträge stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-11", `EXTENDED: Summe der Nachlässe stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-12", `EXTENDED: Summe der Zuschläge stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-13", `EXTENDED: Nettobetrag der Rechnung stimmt rechnerisch nicht (${N7})`],
    ["BR-FXEXT-CO-15", `EXTENDED: Bruttobetrag stimmt nicht mit Netto plus Umsatzsteuer überein (${N7})`],
    ["BR-FXEXT-CO-04", `EXTENDED: Umsatzsteuerkategorie einer Position fehlt (${N8})`],
    ...["S", "Z", "E", "AE", "IC", "G", "O"].map((c) => [`BR-FXEXT-${c}-01`,
      `EXTENDED: Aufschlüsselung für die Umsatzsteuerkategorie ${c === "IC" ? "K" : c} fehlt (${N7})`]),

    // Fiskalvertreter (§ 22c UStG)
    ["BR-18", "Name des Fiskalvertreters fehlt (§ 22c Nr. 2 UStG)"],
    ["BR-19", "Anschrift des Fiskalvertreters fehlt (§ 22c Nr. 2 UStG)"],
    ["BR-56", "USt-IdNr. des Fiskalvertreters fehlt (§ 22c Nr. 3 UStG)"],
  ];

  window.RejectDefaults = {
    version: 1,
    entries: entries.map(([code, note, except]) => (except ? { code, note, except: true } : { code, note })),
  };
})();
