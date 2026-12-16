# E-Rechnungstyp ermitteln

Eigenständiges Kommandozeilen-Werkzeug, **getrennt vom XRechnung Viewer**: Es liest einen Ordner
(mit Unterordnern und ZIP-Archiven) und gibt **je Datei den genauen E-Rechnungstyp** an,
zusammen mit dem **Windows-Pfad** und dem **Dateinamen**.

Es validiert nicht, sondern liest nur die Kennungen. Ob eine Rechnung fehlerfrei ist, prüft
der XRechnung Viewer.

## Bauen (einmalig)

Wie beim Viewer wird ein **JDK 21** nur zum Bauen gebraucht (z. B. Temurin 21 von
<https://adoptium.net/>):

```
cd erechnungstyp
build.bat C:\Pfad\zum\jdk-21
```

Das erzeugt `classes\`, `lib\` (Kopie von PDFBox aus `..\lib`) und eine eigene schlanke
Java-Laufzeit `runtime\`. Danach ist der Ordner `erechnungstyp` eigenständig und kann auch
woandershin kopiert werden. Die Java-Quelldatei und `build.bat` werden zum Ausführen nicht gebraucht.

## Benutzen

- **Doppelklick** auf `erechnungstyp.bat`: Es erscheint eine Ordnerauswahl.
- **Ordner auf `erechnungstyp.bat` ziehen**: Dieser Ordner wird gelesen.
- **Eingabeaufforderung**:
  ```
  erechnungstyp.bat "C:\Rechnungen\2025" [Optionen]
  ```

| Option | Wirkung |
|---|---|
| `--ohne-unterordner` | nur den Ordner selbst lesen |
| `--ohne-zip` | ZIP-Archive nicht durchsuchen |
| `--ohne-liste` | keine Tabelle in der Konsole, nur Zusammenfassung und CSV |
| `--csv <Datei>` | CSV-Liste an diese Stelle schreiben |

In der Konsole erscheinen alle Dateien nach Ordnern gruppiert, darunter eine Zusammenfassung je
Typ. Zusätzlich entsteht eine **CSV-Liste** (Semikolon, UTF-8, öffnet direkt in Excel) unter
`erechnungstyp\ergebnisse\erechnungstyp_<Ordner>_<Datum>.csv`. `erechnungstyp.bat` öffnet sie am Ende
automatisch.

### Spalten der CSV-Liste

| Spalte | Inhalt |
|---|---|
| Windows-Pfad | Ordner, in dem die Datei liegt, z. B. `C:\Rechnungen\2025\Lieferant A`; bei ZIP-Archiven `…\archiv.zip\unterordner` |
| Dateiname | Name der Datei |
| E-Rechnungstyp | genauer Typ, z. B. `XRechnung 3.0 (UBL)`, `ZUGFeRD 2.x / Factur-X 1.0 Profil EN 16931 (COMFORT)` |
| E-Rechnung nach EN 16931 | `ja`, `nein` oder `prüfen` (nur nach Format, siehe unten) |
| Dokumentart (BT-3) | z. B. `380 Rechnung`, `381 Gutschrift`, `384 Rechnungskorrektur`, `875 Abschlagsrechnung (Bau)` |
| Rechnungsnummer (BT-1) | aus der XML |
| Syntax | `UBL Invoice`, `UBL CreditNote`, `UN/CEFACT CII`, `ZUGFeRD 1.0 (CII D13B)`, `UN/EDIFACT` |
| Container | `XML`, `PDF mit eingebetteter XML 'factur-x.xml' (PDF/A-3b)`, `PDF (kein PDF/A)` … |
| Spezifikationskennung (BT-24) | Kennung im Original |
| Hinweis | Auffälligkeiten, z. B. veraltete Version, Widerspruch zwischen PDF-Metadaten und XML, falscher Anhangname, kein PDF/A-3 |
| Vollständiger Pfad | Ordner und Dateiname zusammen |

## Was erkannt wird

Die Erkennung beruht auf dem **Inhalt**, nicht auf der Dateiendung.

| Typ | Erkennung | E-Rechnung |
|---|---|---|
| XRechnung 3.0, 2.x, 1.x (UBL, UBL-Gutschrift, CII), XRechnung Extension | Spezifikationskennung (BT-24) | ja (2.x/1.x mit Hinweis „veraltet“) |
| ZUGFeRD 2.x / Factur-X: EN 16931 (COMFORT), BASIC, EXTENDED, XRECHNUNG | BT-24, bei PDF zusätzlich XMP-Metadaten und Anhangname | ja |
| ZUGFeRD 2.x / Factur-X: MINIMUM, BASIC WL | BT-24 | **nein**: enthalten nicht alle Pflichtangaben der EN 16931 |
| ZUGFeRD 2.0 (Kennung `urn:zugferd.de:2p0:…`) | BT-24 bzw. XMP | wie oben je Profil |
| ZUGFeRD 1.0 (BASIC, COMFORT, EXTENDED) | Namensraum `urn:ferd:…:1p0` | **nein**: entspricht nicht der EN 16931 |
| Peppol BIS Billing 3.0 / Self-Billing, auch im StandardBusinessDocument-Umschlag | BT-24 | ja |
| Peppol PINT | BT-24 | prüfen |
| reine EN 16931 und andere CIUS/Extensions (z. B. anderer Länder) | BT-24 | ja |
| PDF mit eingebetteter UBL- oder Peppol-Rechnung (kein ZUGFeRD) | Anhang | je nach XML |
| PDF mit ZUGFeRD-Metadaten, aber ohne Rechnungs-XML | XMP | prüfen |
| EDIFACT INVOIC (Version, z. B. D96A EANCOM) | UNH-Segment | prüfen (EDI nach Absprache) |
| reines PDF, Bild, Office-Datei, andere XML, leere Datei | Inhalt | nein |

Die Spalte **E-Rechnung nach EN 16931** bewertet nur das Format. Ob der Inhalt fehlerfrei
ist, zeigt erst die Validierung im XRechnung Viewer.

**ZUGFeRD 2.x und Factur-X 1.0** sind technisch identisch (gleiche Kennungen, gleicher
Anhangname `factur-x.xml`) und werden deshalb gemeinsam genannt. **Reine EN-16931-CII** und das
ZUGFeRD-Profil **EN 16931 (COMFORT)** haben dieselbe Kennung `urn:cen.eu:en16931:2017`. Als
einzelne XML sind sie deshalb nicht zu unterscheiden, im PDF schon.

## Grenzen

- Passwortgeschützte PDFs können nicht gelesen werden (Typ „Fehler beim Lesen“).
- Anhänge in E-Mails (`.msg`, `.eml`) werden nicht ausgepackt.
- ZIP-Archive werden bis zu drei Ebenen tief durchsucht, Einträge über 200 MB übersprungen.
