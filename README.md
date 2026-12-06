# XRechnung Viewer

Lokale Web-App zur **Visualisierung und Validierung von XRechnungen** — aufgebaut
ausschließlich auf den **offiziellen KoSIT-Komponenten**.

![Start](docs/01-start.png)

## Funktionen

- **Drag & Drop** von XRechnung-XML (CII `CrossIndustryInvoice`, UBL `Invoice`/`CreditNote`)
- **ZUGFeRD-/Factur-X-PDFs**: die eingebettete Rechnungs-XML wird aus dem PDF/A-3-Container
  gelesen und wie eine XML-Rechnung geprüft und dargestellt
- **Validierung** mit dem KoSIT-Validator 1.6.3 gegen die offizielle
  XRechnung-Prüfkonfiguration 3.0.2 (XML-Schema, EN 16931- und XRechnung-Schematron)
- **Übersicht**: Statusbanner, Kennzahlen, Parteien, Rechnungspositionen,
  MwSt-Aufstellung, Zahlungsangaben, Rabatte/Zuschläge, Verfahrensablauf
- **Offizielle KoSIT-Darstellung** (HTML aus der `xrechnung-visualization`-Komponente)
- **Offizieller Prüfbericht** im Original-HTML des Validators
- **Anlagen** (BG-24): eingebettete Dateien (BT-125, Base64) werden als Karte gelistet und
  über einen eigenen Endpunkt im Original-MIME geöffnet; externe Verweise (BT-124) als Link
- **Unterpositionen** (CII `IncludedSubordinateTradeLineItem`): als eingerückte Zeilen
  dargestellt; das semantische Modell der KoSIT-Visualisierung enthält sie nicht, sie werden
  deshalb direkt aus dem Quelldokument gelesen (nicht EN-16931-konform, siehe unten)
- **Prüfbericht-Liste** mit Regel-Codes (BR-…, CII-…, PEPPOL-…), Filter nach Schweregrad
- **Erklärungen zu Prüfmeldungen**: Unter jeder Originalmeldung steht eine kurze deutsche
  Erläuterung (`web/rule-explanations.js`). Sie ist **inoffiziell** und ersetzt die
  Originalmeldung nicht; die verbindliche deutsche Fassung der EN 16931 ist die DIN EN 16931-1
- **XML-Quelltext** mit Syntax-Highlighting

### Unterpositionen

XRechnung/EN 16931 kennt keine Unterpositionen. Die CII-Syntax hat zwar
`ram:IncludedSubordinateTradeLineItem`, das Regelwerk sagt aber
**CII-SR-221 – „IncludedSubordinateTradeLineItem should not be present"** (Warnung, kein Fehler).
UBL bietet dafür gar kein Gegenstück.

Die App zeigt sie trotzdem an — eingerückt unter der Hauptposition, mit Menge und
Einzelpreis. Wichtig: In CII tragen nur die Hauptpositionen einen `LineTotalAmount`;
die Beträge der Unterpositionen fließen **nicht** in BT-106 (Summe der Positionen) ein.

### Grenzen bei ZUGFeRD

Geprüft wird die **eingebettete XML**, nicht das PDF selbst. Die Prüfkonfiguration
kennt diese `CustomizationID`s:

| ZUGFeRD-Profil | CustomizationID | Ergebnis |
|---|---|---|
| EN 16931 / COMFORT | `urn:cen.eu:en16931:2017` | vollständig geprüft |
| XRECHNUNG | `…xrechnung_3.0` | vollständig geprüft |
| EXTENDED | `…#conformant#…:extended` | kein Szenario (nicht abgedeckt) |
| BASIC / BASIC WL / MINIMUM | `…#compliant#…:basic` usw. | kein Szenario (nicht abgedeckt) |

Die PDF/A-3-Konformität (XMP-Metadaten, ICC-Profil, Anhangstruktur) wird **nicht**
geprüft — dafür wäre veraPDF nötig.

![Ergebnis](docs/02-ergebnis.png)
![Prüfbericht](docs/03-pruefbericht.png)

## Start

**Einmalig nach dem Klonen bauen.** Das Repository enthält nur Quelltext und die
Bibliotheken. App und Java-Laufzeit werden lokal erzeugt:

1. Ein **JDK 21** herunterladen und entpacken, z. B. Temurin 21 (Windows x64, ZIP) von
   <https://adoptium.net/>. Das JDK wird nur zum Bauen gebraucht.
2. Im Projektordner ausführen:
   ```
   build.bat C:\Pfad\zum\jdk-21
   ```
   Das kompiliert die App und erzeugt `runtime\`, eine schlanke Java-Laufzeit (ca. 50 MB).
   Danach kann das JDK wieder gelöscht werden.

   Die Startseite zeigt standardmäßig **keine** Beispielrechnungen. Zum Ausprobieren
   `--mit-beispielen` anhängen, dann erscheinen die Dateien aus `samples\` als Schaltflächen:
   ```
   build.bat C:\Pfad\zum\jdk-21 --mit-beispielen
   ```
   Die Einstellung landet in `app\viewer.properties` (`samples=true|false`) und kann dort
   auch ohne neues Bauen geändert werden; sie gilt beim nächsten Start.

**Starten:** `start.bat` doppelklicken. Der Browser öffnet automatisch
<http://127.0.0.1:8127>. Zum Beenden das Konsolenfenster schließen.

Es wird **nichts installiert** — die Java-Laufzeit und alle Bibliotheken liegen im Projektordner.

## Aufbau

```
xrechnung-visualizer/
├─ build.bat                  Bauen (App kompilieren + Laufzeit per jlink)
├─ start.bat                  Start (Java + Browser)
├─ app/XRechnungViewer.java   Webserver + Pipeline (eine Datei, Java 21)
├─ tools/MakeZugferd.java     erzeugt Test-PDF mit eingebetteter XML
├─ web/                       Oberfläche (HTML/CSS/JS, ohne Frameworks)
├─ samples/                   Beispieldateien (CII, UBL, Gutschrift, Fehlerfall, ZUGFeRD-PDF)
├─ vendor/                    offizielle KoSIT-Komponenten (Apache-2.0)
│  ├─ validator/              validator-1.6.3-standalone.jar
│  ├─ config/                 XRechnung-Prüfkonfiguration 3.0.2 (Release 2026-08-31)
│  └─ visualization/          xrechnung-visualization v2026-12-03 (XSLT 2.0)
├─ lib/                       PDFBox 3.0.8 (PDF-Anhänge)
└─ runtime/                   schlanke Java-21-Laufzeit (von build.bat erzeugt, nicht im Repository)
```

Saxon-HE (12.9) und XMLResolver werden aus dem Validator-JAR geladen, damit nur eine
Saxon-Version im Prozess läuft.

### Neu bauen

Nach Änderungen an `app/XRechnungViewer.java`, einem JDK-Update oder neuen Abhängigkeiten
einfach erneut `build.bat <JDK>` ausführen; `runtime\` wird dabei neu erzeugt.

Die Modulliste für `jlink` steht in `build.bat`. Sie stammt aus
`jdeps --print-module-deps` (plus `java.xml`, `java.logging`, `java.management`,
`jdk.charsets`, `jdk.unsupported` für reflektiv geladene Klassen und Zeichensätze).

## Verarbeitungspipeline

1. **Formaterkennung** am Wurzelelement (CII / UBL Invoice / UBL CreditNote)
2. **Stufe 1** – KoSIT-XSLT (`cii-xr.xsl` bzw. `ubl-*-xr.xsl`) erzeugt das
   semantische Modell (`xrechnung-semantic-model.xsd`)
3. **Stufe 2** – `xrechnung-html.xsl` erzeugt die offizielle HTML-Darstellung
   (CSS/JS werden per `unparsed-text()` eingebettet)
4. **Validierung** – KoSIT-Validator über seine Java-API (`DefaultCheck`) im selben
   Prozess, einmal beim Start mit `scenarios.xml` und Repository `vendor/config` geladen;
   der Report wird als XML gelesen
5. **JSON-Aufbereitung** – strukturiertes Rechnungsmodell aus dem semantischen
   Modell, Meldungsliste aus dem HTML-Prüfbericht im Report

## Komponenten (Herkunft und Lizenz)

| Komponente | Version | Quelle | Lizenz |
|---|---|---|---|
| KoSIT Validator | 1.6.3 | github.com/itplr-kosit/validator | Apache-2.0 |
| XRechnung-Prüfkonfiguration | 3.0.2 (2026-08-31) | github.com/itplr-kosit/validator-configuration-xrechnung | Apache-2.0 |
| XRechnung-Visualisierung | v2026-12-03 | projekte.kosit.org/xrechnung/xrechnung-visualization | Apache-2.0 |
| Saxon-HE | 12.9 (im Validator-JAR) | saxonica.com | MPL 2.0 |
| PDFBox | 3.0.8 | pdfbox.apache.org | Apache-2.0 |
| Temurin JDK | 21.0.13.1 (per jlink reduziert) | adoptium.net | GPLv2 + Classpath Exception |

## Hinweise

- Der Server bindet nur an `127.0.0.1`; Dateien verlassen den Rechner nicht.
- Andere Webseiten im Browser können den Viewer nicht nutzen: Anfragen mit fremdem
  `Host`-Header (DNS-Rebinding) werden abgewiesen, und Uploads verlangen den Header
  `X-Requested-With: XRechnungViewer`, den nur die eigene Oberfläche sendet.
- Zeitlimit der Prüfung: `-Dvalidation.timeout=<Sekunden>` (Standard 120).
- Eine Visualisierung ist **keine** gültige XRechnung — archivpflichtig bleibt
  die XML-Datei.
- Anderer Port: `java -Dport=9000 …` (siehe `start.bat`).
- Beispiele einmalig ein-/ausblenden: `java -Dsamples=true …` hat Vorrang vor `app\viewer.properties`.
