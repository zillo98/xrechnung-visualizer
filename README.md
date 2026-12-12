# XRechnung Viewer

Lokale Web-App zur **Visualisierung und Validierung von XRechnungen** — aufgebaut
ausschließlich auf den **offiziellen KoSIT-Komponenten**.

![Start](docs/01-start.png)

## Funktionen

- **Drag & Drop** von XRechnung-XML (CII `CrossIndustryInvoice`, UBL `Invoice`/`CreditNote`)
- **Stapelprüfung**: mehrere Dateien oder ganze Ordner auf einmal prüfen, Ergebnisliste zum
  Sortieren und Filtern, häufigste Regelverstöße, Hinweis auf doppelte Rechnungen, CSV-Export und
  alle Prüfberichte als ZIP (siehe [unten](#stapelprüfung))
- **ZUGFeRD-/Factur-X-PDFs**: die eingebettete Rechnungs-XML wird aus dem PDF/A-3-Container
  gelesen und wie eine XML-Rechnung geprüft und dargestellt
- **Validierung** mit dem KoSIT-Validator 1.6.3 gegen die offizielle
  XRechnung-Prüfkonfiguration 3.0.2 (XML-Schema, EN 16931- und XRechnung-Schematron);
  ZUGFeRD/Factur-X **EXTENDED** und **BASIC** zusätzlich mit den offiziellen Regeln von FeRD/FNFE-MPE
  (Factur-X 1.09.2 / ZUGFeRD 2.5, siehe [Grenzen bei ZUGFeRD](#grenzen-bei-zugferd))
- **Übersicht**: Statusbanner, Kennzahlen, Parteien, Rechnungspositionen,
  MwSt-Aufstellung, Zahlungsangaben, Rabatte/Zuschläge, Verfahrensablauf
- **Offizielle KoSIT-Darstellung** (HTML aus der `xrechnung-visualization`-Komponente)
- **Offizieller Prüfbericht** im Original-HTML des Validators, auch als HTML-Datei
  herunterladbar (z. B. um ihn dem Rechnungssteller zurückzuschicken)
- **Anlagen** (BG-24): eingebettete Dateien (BT-125, Base64) werden als Karte gelistet und
  über einen eigenen Endpunkt im Original-MIME geöffnet; externe Verweise (BT-124) als Link
- **Unterpositionen** (UBL `SubInvoiceLine`, CII `IncludedSubordinateTradeLineItem`, ZUGFeRD
  EXTENDED mit `ParentLineID`): als eingerückte Zeilen dargestellt, beliebig tief (siehe unten)
- **Prüfbericht-Liste** mit Regel-Codes (BR-…, CII-…, PEPPOL-…), Filter nach Schweregrad
- **Erklärungen zu Prüfmeldungen**: Unter jeder Originalmeldung steht eine kurze deutsche
  Erläuterung (`web/rule-explanations.js`). Sie ist **inoffiziell** und ersetzt die
  Originalmeldung nicht; die verbindliche deutsche Fassung der EN 16931 ist die DIN EN 16931-1
- **Sprung zur Fehlerstelle**: Jede Prüfmeldung nennt die Zeile im Quelldokument; ein Klick
  öffnet den XML-Quelltext an dieser Stelle und markiert die Zeile. Bei Schematron-Meldungen
  wird der XPath-Pfad aus dem Bericht im Quelldokument aufgelöst, bei Schema-Meldungen die
  Zeile aus der Meldung übernommen
- **Profil-Hinweis**: Greift kein Prüfszenario (z. B. ZUGFeRD MINIMUM/BASIC WL, Peppol BIS,
  XRechnung 2.x), meldet die App „nicht geprüft“ statt „konform“ und erklärt, welches Profil
  die Rechnung nennt und warum es nicht geprüft wurde
- **XML-Quelltext** mit Syntax-Highlighting und Zeilennummern

### Stapelprüfung

Werden mehrere Dateien ausgewählt oder abgelegt (auch ganze Ordner, samt Unterordnern), prüft
die App sie nacheinander, je zwei gleichzeitig, und zeigt eine Liste mit Ergebnis, Anzahl der
Fehler/Warnungen/Hinweise, Rechnungsnummer, Datum, Verkäufer, Profil, Betrag und Fälligkeit.
Andere Dateien als `.xml` und `.pdf` werden übersprungen.

- Ein Klick auf eine Zeile öffnet die Rechnung mit allen Details, „← Zur Liste“ führt zurück.
  Dafür wird die Datei erneut geprüft. Die Liste selbst hält nur die Zusammenfassung, die
  Regelcodes und den Prüfbericht (gleich beim Prüfen komprimiert), damit auch große Ordner den
  Browser-Speicher nicht füllen.
- **Sortieren und Filtern**: Ein Klick auf eine Spaltenüberschrift sortiert (aufsteigend,
  absteigend, dann wieder Dateireihenfolge). Leere oder ungültige Werte und noch nicht geprüfte
  Dateien stehen immer am Ende. Läuft die Prüfung noch, wird erst am Ende neu sortiert, damit die
  Zeilen nicht unter dem Mauszeiger springen. Filter nach Ergebnis (konform, nicht konform, nicht
  geprüft, nicht lesbar, doppelt) und eine Suche über Dateiname, Rechnungsnummer, Verkäufer und
  Käufer lassen sich kombinieren.
- **Häufigste Regelverstöße**: Über der Liste steht, welche Regeln in wie vielen Dateien und bei
  wie vielen Verkäufern verletzt sind, zuerst die fünf häufigsten, auf Wunsch alle und auch die
  Warnungen. Ein Klick auf eine Regel zeigt nur die Dateien mit diesem Verstoß. So fällt auf, ob
  ein Lieferant immer denselben Fehler macht. Schemafehler erscheinen mit ihrem Code
  (z. B. `cvc-complex-type.2.4.a`).
- **Doppelte Rechnungen**: Haben zwei Dateien dieselbe Rechnungsnummer (BT-1) und denselben
  Verkäufer (gleiche USt-IdNr. BT-31 oder gleicher Name BT-27), werden beide mit „doppelt“
  markiert; der Tooltip nennt die anderen Dateien. Das ist ein Hinweis, keine Prüfregel: Auch
  eine ZUGFeRD-PDF und die daraus gelesene XML derselben Rechnung gelten als doppelt.
- **CSV exportieren** speichert die Liste für Excel (Semikolon, Dezimalkomma, UTF-8), mit den
  verletzten Fehlerregeln und den Duplikaten je Datei. Texte aus den Rechnungen, die mit `=`, `+`,
  `-` oder `@` beginnen, bekommen ein Hochkomma vorangestellt, damit Excel sie nicht als Formel
  ausführt.
- **Prüfberichte als ZIP** speichert den offiziellen HTML-Prüfbericht jeder Datei
  (`<Dateiname>-pruefbericht.html`, Unterordner bleiben erhalten) und die Übersicht als
  `uebersicht.csv`. Nicht lesbare Dateien haben keinen Bericht. Das ZIP entsteht im Browser,
  ohne erneute Prüfung.
- Ist ein Filter aktiv, enthalten **CSV und ZIP nur die angezeigten Zeilen**, in der angezeigten
  Reihenfolge. So lassen sich z. B. nur die Berichte der nicht konformen Rechnungen eines
  Lieferanten herunterladen.
- Die Dateien bleiben im Browser und gehen nur an den lokalen Server.

![Stapelprüfung](docs/10-stapelpruefung.png)

### Unterpositionen

Die EN 16931 und die XRechnung-CIUS kennen keine Unterpositionen. Es gibt sie in drei Formen; die
App zeigt alle eingerückt unter der Hauptposition an:

| Form | Herkunft | Anzeige |
|---|---|---|
| UBL `cac:SubInvoiceLine` | XRechnung Extension (BG-DEX-01) | aus dem semantischen Modell der KoSIT, beliebig tief |
| CII `ram:ParentLineID` | ZUGFeRD/Factur-X EXTENDED (BT-X-304) | normale Positionen, die App ordnet sie ihrer Hauptposition zu und kennzeichnet Zwischensummen (`GROUP`) und reine Informationszeilen (`INFORMATION`) |
| CII `ram:IncludedSubordinateTradeLineItem` | nur in der CII-Syntax | direkt aus dem Quelldokument; das Regelwerk meldet **CII-SR-221** (Warnung, kein Fehler) |

In der dritten Form tragen nur die Hauptpositionen einen `LineTotalAmount`. Die App berechnet den
Betrag der Unterposition dann aus Menge und Preis und schreibt „berechnet“ dazu; er fließt **nicht**
in BT-106 (Summe der Positionen) ein.

### Grenzen bei ZUGFeRD

Der KoSIT-Validator prüft die **eingebettete XML**. Die Prüfkonfiguration kennt diese
Spezifikationskennungen (BT-24):

| ZUGFeRD-Profil | Spezifikationskennung | Ergebnis |
|---|---|---|
| EN 16931 / COMFORT | `urn:cen.eu:en16931:2017` | vollständig geprüft |
| XRECHNUNG | `…xrechnung_3.0` | vollständig geprüft |
| EXTENDED | `…#conformant#urn:factur-x.eu:1p0:extended` oder `…#conformant#urn:zugferd.de:2p0:extended` | geprüft mit den FeRD-Regeln (siehe unten) |
| BASIC | `…#compliant#urn:factur-x.eu:1p0:basic` oder `…#compliant#urn:zugferd.de:2p0:basic` | geprüft mit den FeRD-Regeln (siehe unten) |
| BASIC WL / MINIMUM | `…#urn:factur-x.eu:1p0:basicwl` bzw. `…:minimum` | kein Szenario, Hinweis in der App |

**EXTENDED und BASIC**: Die KoSIT-Konfiguration hat dafür kein Szenario. Die App ergänzt deshalb in
`vendor/config/scenarios.xml` je ein eigenes Szenario „ZUGFeRD/Factur-X EXTENDED (CII)“ und
„ZUGFeRD/Factur-X BASIC (CII)“ (am Ende der Datei, als Ergänzung markiert). Sie nutzen das XML-Schema
und die kompilierten Schematron-Regeln des jeweiligen Profils aus dem offiziellen Factur-X-1.09.2-/ZUGFeRD-2.5-Paket von
FeRD/FNFE-MPE. Die Dateien liegen unter `vendor/config/resources/facturx/1.09.2/` und stammen aus
dem [Mustang-Projekt](https://github.com/ZUGFeRD/mustangproject), Commit
`6a00f117844ba1ac81b2d22921f677e96503a8f8`:
`validator/src/main/resources/schema/ZF_250/{EXTENDED,BASIC}/` und `…/xslt/ZF_250/FACTUR-X_{EXTENDED,BASIC}*`.

- Die Prüfung läuft wie alle anderen über den KoSIT-Validator: Bericht, Meldungsliste,
  Zeilensprung und Download funktionieren gleich.
- Die Regeln gelten für ZUGFeRD 2.5. Ist eine Rechnung nach einer älteren Version erstellt,
  können einzelne Meldungen auf inzwischen geänderte Regeln zurückgehen.
- Das BASIC-Schema lässt nur die Elemente des Profils zu. Angaben wie Artikelnummer,
  Ansprechpartner oder BIC, die in EN 16931 erlaubt sind, ergeben bei BASIC Schemafehler.
- Bei einem Update der KoSIT-Prüfkonfiguration müssen die Szenario-Blöcke wieder in die neue
  `scenarios.xml` eingefügt werden.

`samples/beispielrechnung-zugferd-extended.pdf` ist ein gültiges EXTENDED-PDF,
`samples/fehlerfall-extended-cii.xml` eine EXTENDED-Rechnung mit falscher Währung und
falschem Gesamtbetrag. `samples/beispielrechnung-zugferd-basic.pdf` ist ein gültiges BASIC-PDF,
`samples/fehlerfall-basic-cii.xml` eine BASIC-Rechnung mit Elementen, die BASIC nicht kennt.

**PDF-Container**: Für PDFs prüft die App zusätzlich selbst (mit PDFBox, ohne weitere
Bibliothek) die wichtigsten PDF/A-3- und Factur-X-Anforderungen:

- PDF-Version ≤ 1.7, keine Verschlüsselung, Dokument-ID im Trailer
- XMP-Metadaten mit `pdfaid:part=3` und Konformitätsstufe
- Factur-X-Angaben im XMP (DocumentType, DocumentFileName, Version, ConformanceLevel)
  samt PDF/A-Erweiterungsschema
- Profil im XMP passt zur Spezifikationskennung der XML, Dateiname im XMP passt zum Anhang
- Anhang: `AFRelationship`, `/F` und `/UF`, MIME-Typ `text/xml`, Eintrag im `/AF`-Array
- OutputIntent `GTS_PDFA1` mit ICC-Profil
- alle Schriften eingebettet, kein JavaScript und kein Programmstart beim Öffnen

Das ist eine **Plausibilitätsprüfung**, keine vollständige Validierung nach ISO 19005-3.
Sie fließt nicht in das Ergebnis des KoSIT-Validators ein. Für eine vollständige
PDF/A-Prüfung wäre veraPDF nötig.

`samples/beispielrechnung-zugferd.pdf` ist ein PDF/A-3b, das alle Punkte erfüllt.
`samples/fehlerfall-zugferd-ohne-pdfa.pdf` ist ein einfaches PDF mit Anhang. Beide erzeugt
`tools/MakeZugferd.java` (mit `--ohne-pdfa` für den Fehlerfall). Die EXTENDED- und BASIC-Beispiele entstehen
genauso aus einer Kopie von `beispielrechnung-cii.xml`, deren Kennung (BT-24) auf
`urn:cen.eu:en16931:2017#conformant#urn:factur-x.eu:1p0:extended` bzw.
`urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic` geändert ist (für BASIC ohne
Artikelnummern, Artikelbeschreibungen, Ansprechpartner und BIC):

```
java -cp lib\pdfbox-app-3.0.8.jar tools\MakeZugferd.java samples\beispielrechnung-cii.xml samples\beispielrechnung-zugferd.pdf
```

## Ansichten

| | |
|---|---|
| ![Ergebnis](docs/02-ergebnis.png) Ergebnis mit Kennzahlen und Positionen | ![Prüfbericht](docs/03-pruefbericht.png) Prüfbericht mit Erklärung und Zeilenangabe |
| ![XML-Sprung](docs/09-xml-sprung.png) Sprung zur Fehlerstelle im XML | ![Offizielle Darstellung](docs/04-offiziell.png) Offizielle KoSIT-Darstellung |
| ![ZUGFeRD EXTENDED](docs/05-zugferd.png) ZUGFeRD EXTENDED mit FeRD-Regeln geprüft | ![PDF-Container](docs/08-pdf-container.png) PDF-Container-Prüfung (Fehlerfall ohne PDF/A) |
| ![Anlagen](docs/06-anlagen.png) Anlagen und Zahlungsangaben | ![Unterpositionen](docs/07-subpositionen.png) Unterpositionen |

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
├─ tools/MakeZugferd.java     erzeugt Test-PDF (PDF/A-3b oder einfach) mit eingebetteter XML
├─ web/                       Oberfläche (HTML/CSS/JS, ohne Frameworks)
├─ samples/                   Beispieldateien (CII, UBL, Gutschrift, Fehlerfall, ZUGFeRD-PDF)
├─ vendor/                    offizielle KoSIT-Komponenten (Apache-2.0)
│  ├─ validator/              validator-1.6.3-standalone.jar
│  ├─ config/                 XRechnung-Prüfkonfiguration 3.0.2 (Release 2026-08-31)
│  │  └─ resources/facturx/   ergänzt: Factur-X 1.09.2 EXTENDED + BASIC (Schema + Schematron, FeRD)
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
   Modell, Meldungsliste aus dem HTML-Prüfbericht im Report (mit Zeilennummer je Meldung)
6. **PDF-Container** (nur bei PDFs) – eigene PDF/A-3-/Factur-X-Plausibilitätsprüfung mit PDFBox

## Komponenten (Herkunft und Lizenz)

| Komponente | Version | Quelle | Lizenz |
|---|---|---|---|
| KoSIT Validator | 1.6.3 | github.com/itplr-kosit/validator | Apache-2.0 |
| XRechnung-Prüfkonfiguration | 3.0.2 (2026-08-31) | github.com/itplr-kosit/validator-configuration-xrechnung | Apache-2.0 |
| XRechnung-Visualisierung | v2026-12-03 | projekte.kosit.org/xrechnung/xrechnung-visualization | Apache-2.0 |
| Factur-X/ZUGFeRD EXTENDED + BASIC (XSD + Schematron) | 1.09.2 / ZUGFeRD 2.5 (2026-08-04) | FeRD/FNFE-MPE, Dateien aus github.com/ZUGFeRD/mustangproject | keine Lizenzangabe in den Dateien (Mustang-Repository: Apache-2.0) |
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
