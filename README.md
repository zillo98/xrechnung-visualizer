# XRechnung Viewer

Lokale Web-App zur **Visualisierung und Validierung von XRechnungen** — aufgebaut
ausschließlich auf den **offiziellen KoSIT-Komponenten**.

![Start](docs/01-start.png)

## Funktionen

- **Drag & Drop** von XRechnung-XML (CII `CrossIndustryInvoice`, UBL `Invoice`/`CreditNote`)
- **Stapelprüfung**: mehrere Dateien oder ganze Ordner auf einmal prüfen (mit den
  Beispielrechnungen gemessen: 20.000 Dateien in unter einer Minute), Ergebnisliste als eigene Seite mit Blättern, Sortieren und Spaltenfiltern, häufigste
  Regelverstöße, Hinweis auf doppelte Rechnungen; Liste und Prüfmeldungen je Dokument als CSV und
  JSON exportieren, die JSON-Exporte später wieder importieren, alle Prüfberichte als ZIP
  (siehe [unten](#stapelprüfung))
- **Auswertung** der Stapelprüfung nach den eigenen Zurückweisungsgründen: Annahmequote, Statistik
  je Firma mit Trend (verbessert, verschlechtert …), Zeitverlauf je Monat, Zurückweisungsgründe im
  Vergleich, nach Format/Profil, je Käufer, Stand der Umstellung; jede Tabelle als CSV
  (siehe [unten](#auswertung))
- **Fehleranalyse** der Stapelprüfung: Überblick, Fehler nach Thema und nach Regelgruppe, Warnungen und
  Hinweise, Regel × Firma (Heatmap), Fehler, die zusammen auftreten, nach Prüfszenario, Fehlerstellen (XPath);
  jede Tabelle als CSV (siehe [unten](#fehleranalyse))
- **ZUGFeRD-/Factur-X-PDFs**: die eingebettete Rechnungs-XML wird aus dem PDF/A-3-Container
  gelesen und wie eine XML-Rechnung geprüft und dargestellt
- **Reine PDFs** ohne eingebettete Rechnungs-XML werden angezeigt, aber deutlich als
  **keine elektronische Rechnung** gekennzeichnet (siehe [unten](#reine-pdfs))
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
- **Zurückweisungsgründe**: eine in der App bearbeitbare Liste von Fehlercodes legt fest, welche
  Fehler eine Rechnung wirklich „nicht konform“ machen; Rechnungen, die nur andere Fehler haben,
  gelten als „tolerierbar“ (siehe [unten](#zurückweisungsgründe))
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
die App sie parallel und zeigt eine Liste mit laufender Nummer, Ergebnis, Anzahl der
Fehler/Warnungen/Hinweise, Rechnungsnummer, Datum, Verkäufer, Profil, Betrag und Fälligkeit.
Andere Dateien als `.xml` und `.pdf` werden übersprungen, ebenso versteckte und Systemdateien
(Namen oder Ordner mit führendem Punkt wie `._rechnung.pdf` oder `.git`, sowie `__MACOSX`).

- **Tempo**: Für die Liste arbeitet der Server in einem schlanken Modus (`/api/analyze?mode=batch`):
  ohne offizielle HTML-Darstellung, XML-Quelltext und Anhänge, die erst beim Öffnen einer Zeile
  gebraucht werden. Er prüft mit so vielen Threads, wie der Rechner Kerne hat. Die Liste zählt bei
  jeder fertigen Datei nur mit, statt alle Einträge neu durchzugehen, und hält nur die aktuelle
  Seite im Browser. Gemessen mit den Beispielrechnungen auf einem Rechner mit 16 Threads:
  2.000 Dateien mit eindeutigen Rechnungsnummern in 3,6 s (vorher 20,5 s), 20.000 in 41 s;
  20.000 unveränderte Kopien der Beispiele (fast alle „doppelt“, mit ZUGFeRD-PDFs) in 34 s.
  Echte Rechnungen mit vielen Positionen brauchen beim Prüfen länger.
- **Eigene Seite**: Die Liste hat die Adresse `#/liste`, eine geöffnete Zeile `#/liste/<Nr.>`.
  Zurück und Vor des Browsers funktionieren, „← Zur Liste“ führt an dieselbe Stelle zurück. Nach dem
  Neuladen der Seite ist die Liste weg (die Dateien liegen nur im Speicher dieser Seite); die
  Startseite weist auf eine vorhandene Liste hin.
- **Seiten**: 50, 100, 250 oder 500 Zeilen je Seite, Blättern oben und unten.
- Ein Klick auf eine Zeile öffnet die Rechnung mit allen Details. Dafür wird die Datei erneut
  geprüft. Die Liste selbst hält nur die Zusammenfassung, die Prüfmeldungen (gleiche Texte nur
  einmal) und den Prüfbericht (gleich beim Prüfen komprimiert), damit auch große Ordner den
  Browser-Speicher nicht füllen.
- **Sortieren und Filtern**: Ein Klick auf eine Spaltenüberschrift sortiert (aufsteigend,
  absteigend, dann wieder Dateireihenfolge). Leere oder ungültige Werte und noch nicht geprüfte
  Dateien stehen immer am Ende. Läuft die Prüfung noch, wird erst am Ende neu sortiert, damit die
  Zeilen nicht unter dem Mauszeiger springen. Unter jeder Überschrift steht ein **Spaltenfilter**:
  Nr. (einzeln oder Bereich wie `100-200`), Text bei Datei, Rechnungsnummer und Verkäufer (Name
  oder USt-IdNr.), **Mehrfachauswahl** mit Häkchen bei Ergebnis, Meldungen (mit Fehlern, Warnungen,
  Hinweisen oder ohne) und Profil, von/bis bei Rechnungsdatum, Betrag und Fälligkeit. Innerhalb
  einer Mehrfachauswahl genügt ein angehakter Wert (z. B. „nicht konform“ oder „doppelt“),
  verschiedene Spalten müssen alle passen. Dazu kommen die Knöpfe nach Ergebnis (Klick: nur dieses
  Ergebnis, Strg-/⌘-Klick: weitere dazunehmen) und eine Suche über Dateiname, Rechnungsnummer,
  Verkäufer und Käufer. „Filter zurücksetzen“ hebt alles auf.
- **Häufigste Regelverstöße**: Über der Liste steht, welche Regeln in wie vielen Dateien und bei
  wie vielen Verkäufern verletzt sind, zuerst die fünf häufigsten, auf Wunsch alle und auch die
  Warnungen. Ein Klick auf eine Regel zeigt nur die Dateien mit diesem Verstoß. So fällt auf, ob
  ein Lieferant immer denselben Fehler macht. Schemafehler erscheinen mit ihrem Code
  (z. B. `cvc-complex-type.2.4.a`).
- **Doppelte Rechnungen**: Haben zwei Dateien dieselbe Rechnungsnummer (BT-1) und denselben
  Verkäufer (gleiche USt-IdNr. BT-31 oder gleicher Name BT-27), werden beide mit „doppelt“
  markiert; der Tooltip nennt die anderen Dateien (bis zu 20). Dateien, die über eine dritte
  zusammenhängen (gleiche USt-IdNr. wie die eine, gleicher Name wie die andere), bilden eine Gruppe.
  Das ist ein Hinweis, keine Prüfregel: Auch eine ZUGFeRD-PDF und die daraus gelesene XML
  derselben Rechnung gelten als doppelt.

#### Exportieren

Das Menü **Exportieren** speichert:

| Export | Datei | Inhalt |
|---|---|---|
| Liste als CSV | `pruefung-<Start des Laufs>-liste.csv` | eine Zeile je Datei, für Excel |
| Meldungen je Dokument als CSV | `…-meldungen.csv` | eine Zeile je Prüfmeldung (Fehler, Warnungen, Hinweise): Nr., Datei, Schweregrad, Code, Zurückweisungsgrund (ja/nein, nur bei Fehlern), Meldung, XPath-Pfad, Zeile |
| Liste als JSON | `…-liste.json` | alles, was die App zum Wiederherstellen der Liste braucht |
| Meldungen je Dokument als JSON | `…-meldungen.json` | alle Prüfmeldungen je Datei |
| Prüfberichte + Listen als ZIP | `…-pruefberichte.zip` | den offiziellen HTML-Prüfbericht jeder Datei (`<Dateiname>-pruefbericht.html`, Unterordner bleiben erhalten) und die vier Dateien oben |

- **Verknüpfung**: Jede Datei bekommt beim Start der Prüfung eine **laufende Nummer** (Spalte
  „Nr.“, in Dateireihenfolge). Sie ändert sich durch Sortieren und Filtern nicht und steht in
  allen Exporten; damit lassen sich Liste und Meldungen verknüpfen (z. B. in Excel per
  `SVERWEIS`/`XVERWEIS` oder in Power Query). Alle Dateien eines Prüflaufs beginnen mit demselben
  Namen (Datum und Uhrzeit des Starts).
- Die CSV-Dateien sind für Excel gedacht: Semikolon, Dezimalkomma, UTF-8. Texte aus den Rechnungen,
  die mit `=`, `+`, `-` oder `@` beginnen, bekommen ein Hochkomma vorangestellt, damit Excel sie
  nicht als Formel ausführt.
- Ist ein Filter aktiv, enthalten **alle Exporte nur die angezeigten Zeilen** (alle Seiten), in der
  angezeigten Reihenfolge. So lassen sich z. B. nur die Berichte der nicht konformen Rechnungen
  eines Lieferanten herunterladen. Die Nr. bleibt dabei die ursprüngliche.
- Das ZIP entsteht im Browser, ohne erneute Prüfung. Nicht lesbare Dateien haben keinen Bericht.
- Die Dateien bleiben im Browser und gehen nur an den lokalen Server.

#### Importieren

**Ergebnis importieren…** (Startseite) bzw. **Importieren…** (Liste) lädt die JSON-Exporte; JSON-Dateien
lassen sich auch einfach auf die Startseite ziehen.

- Die **Liste** (`…-liste.json`) stellt die Ergebnisliste wieder her, mit Regelstatistik,
  Duplikaten, Sortieren und Filtern, ohne erneute Prüfung.
- Die **Meldungen** (`…-meldungen.json`) lassen sich zusammen mit der Liste oder danach
  importieren. Beide tragen die Kennung des Prüflaufs; Meldungen aus einem anderen Lauf werden
  abgewiesen. Zugeordnet wird Zeile für Zeile über die Nr., zur Kontrolle muss auch der
  Dateipfad übereinstimmen, sonst wird der Import abgebrochen und die Liste bleibt unverändert.
- Ein Klick auf eine importierte Zeile zeigt ihre Eckdaten und Prüfmeldungen. Die Rechnung selbst
  ist nach einem Import nicht vorhanden: Mit **Dateien zuordnen…** wählt man den Ordner mit den
  Rechnungen (zugeordnet über den Pfad, sonst über den eindeutigen Dateinamen), danach öffnen sich
  die Zeilen wieder mit allen Details. Prüfberichte (ZIP) gibt es nach einem Import nicht.
- Eingelesen werden nur Exporte dieser App, keine Berichte der KoSIT-Kommandozeile.

![Stapelprüfung](docs/10-stapelpruefung.png)

### Auswertung

Der Knopf **Auswertung** in der Stapelliste öffnet eine eigene Seite (`#/auswertung`). Maßstab ist die
Liste der [Zurückweisungsgründe](#zurückweisungsgründe):

| Kategorie | Ergebnis in der Liste |
|---|---|
| angenommen | konform oder tolerierbar |
| abgelehnt | nicht konform (mindestens ein Zurückweisungsgrund) |
| reines PDF | keine E-Rechnung (PDF ohne eingebettete Rechnungsdaten) |
| nicht prüfbar | nicht geprüft (kein Prüfszenario, z. B. ZUGFeRD MINIMUM; Prüfung fehlgeschlagen) oder nicht lesbar |

**Annahmequote** = angenommen / (angenommen + abgelehnt); reine PDFs und nicht prüfbare Dateien
zählen nicht mit.

- **Umfang**: Ausgewertet werden die Zeilen, die die Liste gerade anzeigt (wie bei den Exporten). Ist ein
  Listenfilter aktiv, sagt die Seite das und bietet „Filter zurücksetzen“ an. **Doppelte Rechnungen**
  (siehe oben) mit **gleichem Ergebnis** zählen standardmäßig nur einmal, mit der kleinsten Nr. (abschaltbar),
  z. B. eine ZUGFeRD-PDF und die daraus gelesene XML. Mit anderem Ergebnis zählen beide: Eine abgelehnte
  Rechnung und ihre berichtigte Neueinreichung mit derselben Nummer sind zwei Einreichungen.
- **Sofort neu berechnet**, wenn sich die Zurückweisungsgründe ändern, auch während die Prüfung noch läuft
  (dann höchstens alle 2 s).
- **Übersicht**: Anzahl und Anteil je Kategorie, Annahmequote, Beträge („Zu zahlen“) je Kategorie und
  Währung, Zahl der Firmen, Duplikate, Rechnungen ohne Datum.
- **Je Firma (Verkäufer)**: Rechnungen mit gleicher USt-IdNr. (BT-31) oder gleichem Namen (BT-27, Groß-/
  Kleinschreibung und Leerzeichen egal) gehören zu einer Firma, auch über Dritte. So bleibt eine Rechnung mit
  fehlerhafter oder fehlender USt-IdNr. bei ihrer Firma. Angezeigt werden der häufigste Name und die häufigste
  USt-IdNr., „+n“ nennt die übrigen. Zwei verschiedene Firmen mit genau gleichem Namen werden zusammengefasst. Je Firma: Anzahl,
  angenommen, abgelehnt, nicht prüfbar, Quote, Trend, Verlauf, letztes Ergebnis, erste und letzte Rechnung,
  häufigste Zurückweisungsgründe, Betrag je Währung. Klick auf eine Zeile zeigt genau die Rechnungen der Firma
  in der Liste (Filter „Firma“ über der Tabelle, mit ✕ aufzuheben).
- **Trend je Firma**: Die angenommenen und abgelehnten Rechnungen nach Rechnungsdatum (bei gleichem Datum
  nach Nr.); nicht prüfbare und undatierte zählen nicht.

  | Trend | Bedingung |
  |---|---|
  | zu wenig Daten | weniger als 3 solche Rechnungen |
  | stabil angenommen / stabil abgelehnt | alle mit demselben Ergebnis |
  | verbessert / verschlechtert | die letzten **2 oder mehr** Rechnungen haben dasselbe Ergebnis, und davor überwog das andere; „seit“ ist das Datum der ersten Rechnung dieser letzten Folge |
  | wechselhaft | alles andere (z. B. nur die letzte Rechnung weicht ab) |

  Die Knöpfe über der Tabelle filtern nach Trend (Strg-/⌘-Klick: mehrere). Die Spalte **Verlauf** zeigt
  bis zu 30 Rechnungen als Punkte (grün rund angenommen, rot eckig abgelehnt), im CSV als Folge aus
  `A` (angenommen) und `X` (abgelehnt).
- **Zeitverlauf je Monat**: Säulen nach Rechnungsdatum (angenommen, abgelehnt, nicht prüfbar), Quote im
  Tooltip und in der Tabelle darunter.
- **Zurückweisungsgründe im Vergleich**: Jeder Fehlercode der angenommenen und abgelehnten Rechnungen mit
  der Zahl der Rechnungen und Firmen, dem Anteil an den abgelehnten und der **Wirkung beim Umstufen**: bei
  einem Zurückweisungsgrund die Rechnungen, die *nur* an ihm scheitern (würden angenommen), bei einem
  tolerierten Fehler die angenommenen Rechnungen, die ihn haben (würden abgelehnt). „ja“/„nein“ stuft um,
  ein Klick auf die Zeile zeigt die Rechnungen in der Liste.
- **Nach Format und Profil** und **je Käufer** (Name, BT-44): dieselbe Aufteilung mit Quote.
- **Stand der Umstellung**: Anteil E-Rechnungen und reine PDFs, reine PDFs je Ordner (Ordnerebene wählbar)
  und Firmen, deren E-Rechnungen in mehr als einem Format oder Profil kommen, mit erstem und letztem Format.
  Reine PDFs enthalten keinen Verkäufer, kein Datum und keinen Käufer; sie werden keiner Firma zugeordnet
  und fehlen in Trend, Zeitverlauf und Käuferstatistik.
- **Export**: Jede Tabelle hat einen Knopf **CSV** (Format wie die übrigen CSV-Exporte, alle Zeilen auch
  über „weitere anzeigen“ hinaus, in der angezeigten Sortierung). Die Dateien heißen
  `pruefung-<Start des Laufs>-auswertung-<tabelle>.csv` (`uebersicht`, `firmen`, `monate`, `gruende`,
  `formate`, `kaeufer`, `ordner`, `formatwechsel`). Die Übersicht nennt auch, ob ein Listenfilter aktiv war,
  und die verwendete Liste der Zurückweisungsgründe.

### Fehleranalyse

Der Knopf **Fehleranalyse** (in der Stapelliste und auf der Auswertung) öffnet `#/fehler` mit Statistiken zu den
Meldungen der Validatoren. Ausgewertet werden dieselben Rechnungen wie in der Auswertung (Listenfilter, Duplikate);
Bezugsgröße sind die Rechnungen mit Regelprüfung. Regelcodes, Schweregrad und Prüfszenario hat jede Zeile; Hinweise
und Fehlerstellen gibt es nur, wenn die Meldungen vorliegen (in diesem Browser geprüft oder `…-meldungen.json`
importiert), sonst sagt die Seite das.

- **Überblick**: Kacheln mit den geprüften Rechnungen, davon fehlerfrei (ohne Fehler und Warnungen), nur mit
  Warnungen, mit Fehlern (davon abgelehnt), Ø verschiedene Fehlerregeln und Meldungen je Rechnung mit Fehlern,
  Zahl der verletzten Regeln (davon Zurückweisungsgründe). Ein Balken teilt die geprüften Rechnungen nach der Liste
  der Zurückweisungsgründe: abzulehnen (rot), nur tolerierbare Fehler (gelb), ohne Fehler (grün). Dazu die Verteilung der Rechnungen nach der Zahl
  verschiedener Fehlerregeln (keine, 1, 2–3, 4–10, mehr als 10), ebenso rot/gelb geteilt; Klick auf eine Zeile zeigt die Rechnungen.
- **Fehler nach Thema**: fachliche Sicht. Jede Regel gehört zu dem Bereich, den ihr Text zuerst nennt (Feld BT oder
  Gruppe BG nach EN 16931): Kopfdaten und Referenzen (BT-1 … BT-26, BT-122 … BT-125), Parteien und Adressen
  (BT-27 … BT-80), Zahlungsangaben (BT-9, BT-20, BT-81 … BT-91), Beträge und Steuern (BT-92 … BT-121),
  Rechnungspositionen (ab BT-126), Format (Schema); ohne BT/BG nach der Regelgruppe (USt-Kategorien → Beträge
  und Steuern), sonst „Sonstige“. Klick auf ein Thema zeigt die Rechnungen mit Fehlern darin.
- **Fehler nach Regelgruppe**: Schema (XSD, `cvc-…`), ZUGFeRD/Factur-X (FeRD, `BR-FX…`, `FX-…`), XRechnung national
  (`BR-DE-…`), Berechnungen und Bedingungen (`BR-CO-…`), Codelisten (`BR-CL-…`), Umsatzsteuer-Kategorien (`BR-S-…`,
  `BR-Z-…`, `BR-AE-…` …), EN-16931-Kernregeln (`BR-01` …, `BR-DEC-…`), Syntaxregeln (`CII-…`, `UBL-…`), Peppol. Je
  Gruppe die Rechnungen mit Fehler, davon mit Zurückweisungsgrund bzw. nur toleriert, mit Warnung, Firmen.
- **Warnungen und Hinweise**: Rangliste wie bei den Fehlern, nach Schweregrad filterbar. Klick auf eine Zeile zeigt
  die Rechnungen in der Liste.
- **Regel × Firma**: Heatmap der häufigsten Regeln (Spalten) und der Firmen mit den meisten betroffenen Rechnungen
  (Zeilen), 10 bis 40 je Achse, auf Wunsch mit Warnungen. Klick auf eine Zelle zeigt genau diese Rechnungen in der
  Liste (Filter Firma und Regel). Das CSV enthält alle Paare Firma/Regel (für Pivot-Tabellen).
- **Fehler, die zusammen auftreten**: *Paare* von Fehlern, die in mindestens zwei Rechnungen gemeinsam vorkommen,
  mit „B bei A“, „A bei B“ und Übereinstimmung (gemeinsam / mindestens einer der beiden). *Gruppen* verbinden Regeln,
  deren Paare zu mindestens 80 % übereinstimmen, z. B. BR-CO-14 + BR-CO-17 + BR-S-09 bei falschem Steuerbetrag: eine
  Ursache, mehrere Meldungen. Klick auf eine Gruppe zeigt die Rechnungen mit allen Regeln der Gruppe.
- **Nach Prüfszenario**: Rechnungen, Fehlerquote, angenommen/abgelehnt, Ø Fehler und Warnungen und die häufigsten
  Fehler je Validator-Szenario (XRechnung, EN 16931, FeRD EXTENDED/BASIC, kein Prüfszenario).
- **Fehlerstellen**: die Elemente, an denen Fehler und Warnungen gemeldet werden, aus dem XPath des Prüfberichts ohne
  Namensräume und Positionen (alle Rechnungspositionen fallen zusammen). Schemafehler nennen nur Zeile und Spalte.
- **Export**: jede Tabelle als CSV, Dateinamen `pruefung-<Start des Laufs>-auswertung-<tabelle>.csv`
  (`fehler-ueberblick`, `fehler-verteilung`, `fehler-themen`, `fehler-regelgruppen`, `warnungen-hinweise`,
  `regel-firma`, `fehler-gruppen`, `fehler-paare`, `fehler-szenarien`, `fehlerstellen`).

**Demo-Daten**: `python tools/make_demo.py` (Python 3.10+, ohne weitere Pakete) erzeugt in `samples/demo/` 100
erfundene Rechnungen von zehn Lieferanten über 2026 (XRechnung CII, dazu EN 16931, ZUGFeRD MINIMUM, Duplikate und
reine PDFs), mit gezielt eingebauten Fehlern, sodass jeder Trend vorkommt; jeder Lauf ergibt dieselben Dateien. Den
Ordner auf die Startseite ziehen, dann **Auswertung** oder **Fehleranalyse**. Im Skript steht, welcher Lieferant
welche Geschichte hat. Der Ordner ist nicht im Repository (`.gitignore`).

### Zurückweisungsgründe

Der Validator meldet jeden Regelverstoß als Fehler und empfiehlt dann, die Rechnung zurückzuweisen.
Nicht jeder Fehler berechtigt aber dazu. Die Liste der **Zurückweisungsgründe** (Knopf oben rechts,
Adresse `#/zurueckweisung`) legt fest, welche Fehlercodes zählen:

| Ergebnis | Bedeutung |
|---|---|
| konform | keine Fehler |
| tolerierbar | Fehler vorhanden, aber keiner steht auf der Liste |
| nicht konform | mindestens ein Fehler steht auf der Liste |

- **Einträge** sind genaue Codes (`BR-02`) oder Muster mit `*` (`cvc-*` für alle Schemafehler). Eine
  **Ausnahme** nimmt einen einzelnen Code von einem Muster aus. Groß- und Kleinschreibung ist egal.
  Warnungen und Hinweise sind nie ein Zurückweisungsgrund.
- **Umstufen per Klick**: an jeder Fehlermeldung („Künftig tolerieren“ bzw. „Als Zurückweisungsgrund
  aufnehmen“) und in der Stapelprüfung unter „Häufigste Regelverstöße“ (Spalte „Zurückweisungsgrund“).
  Die Editor-Seite zeigt außerdem, welche Fehler der aktuellen Prüfung gerade toleriert werden.
- **Wirkung sofort**: Statusbanner, Meldungsliste (Fehler getrennt in „Zurückweisungsgründe“ und
  „Fehler ohne Zurückweisungsgrund“), Zähler, Filter, Sortierung und Exporte der Stapelprüfung richten
  sich nach der aktuellen Liste, ohne erneute Prüfung. Das gilt auch für importierte Listen: Sie
  werden nach der aktuellen Liste eingestuft, nicht nach der beim Export.
- **Speicherort**: `einstellungen/zurueckweisungsgruende.json` im Projektordner (nicht im Repository).
  Die Liste gilt damit für jeden Browser. Solange die Datei fehlt, gilt die Standardliste; „Auf
  Standard zurücksetzen“ löscht die Datei. Exportieren/Importieren gibt die Liste als JSON weiter.
- Der **offizielle Prüfbericht** bleibt unverändert: Er nennt weiter alle Fehler und empfiehlt die
  Zurückweisung.

**Standardliste** (`web/reject-defaults.js`), abgeleitet aus den BMF-Schreiben zur E-Rechnung:

- **Formatfehler** (`cvc-*`, XML-Schema verletzt): Die Datei ist dann keine E-Rechnung im Sinne von
  § 14 UStG, sondern eine „sonstige Rechnung“ (BMF-Schreiben vom 15.10.2025, Rn. 6a).
- **Pflichtangaben** nach §§ 14 Abs. 4, 14a UStG: Ein Geschäftsregelfehler (Rn. 6b) ist kein
  Formatfehler und nur beachtlich, wenn er eine Pflichtangabe betrifft. Dann liegt ein Inhaltsfehler
  vor, die Rechnung ist nicht ordnungsmäßig (Rn. 35a; bestätigt im BMF-Schreiben vom 15.10.2026,
  Rn. 22 f.), und der Empfänger hat Anspruch auf eine berichtigte Rechnung. Welche Felder welche
  Pflichtangabe tragen, steht in den „Empfehlungen zu Pflichtangaben in einer E-Rechnung, Teil I“ von
  KoSIT/FeRD (Stand 25.07.2025), die die Finanzverwaltung empfiehlt (BMF 15.10.2026, Rn. 8 f.).
  Aufgenommen sind die Prüfregeln zu Name und Anschrift, Steuernummer/USt-IdNr., Rechnungsnummer,
  Datum, Menge und Bezeichnung, Leistungszeitraum, Entgelt, Steuersatz, Steuerbetrag und
  Befreiungshinweis (u. a. `BR-02`, `BR-06`, `BR-CO-14`, `BR-CO-17`, `BR-S-*`, `BR-DE-16`), bei
  ZUGFeRD EXTENDED auch die Regeln, die sie dort ersetzen (`BR-FXEXT-S-09b`, `BR-FXEXT-…-08b`).
- **Nicht enthalten** sind Regeln ohne Bezug zu einer Pflichtangabe, z. B. Leitweg-ID (`BR-DE-15`),
  Zahlungsanweisungen (`BR-DE-1`), Kontaktangaben (`BR-DE-2`, `-5`, `-6`, `-7`), Codelisten (`BR-CL-…`)
  und Regeln, die eine zusätzliche Angabe beanstanden (z. B. `BR-O-02`: USt-IdNr. bei „nicht
  steuerbar“). Sie sind umsatzsteuerlich unbeachtlich; ein Zurückweisungsrecht bräuchte hier eine
  vertragliche Grundlage (z. B. vereinbartes Format XRechnung).
- **Offen** sind die Syntaxregeln `UBL-…`, `CII-…` und `FX-SCH-A-…`: Ob ein als Fehler gemeldeter
  Verstoß ein Formatfehler ist („technische Vorgaben“ der Syntax, Rn. 6a), lassen die BMF-Schreiben
  offen. Die Standardliste führt sie nicht; wer vorsichtig einstufen will, nimmt sie als Muster auf
  (z. B. `FX-SCH-A-*`, `CII-SR-*`, `UBL-SR-*`).
- **Im Einzelfall prüfen**: `BR-CO-09` und `BR-AE-02` bis `-04` prüfen eine Pflichtangabe und eine
  andere Angabe in einer Regel (z. B. die Kennung des Käufers, die bei inländischem § 13b UStG keine
  Pflichtangabe ist). Sie stehen auf der Liste; die Begründung nennt den Fall ohne Inhaltsfehler.

**Grenzen**: Die Prüfregeln erkennen nicht jeden Inhaltsfehler. Ein fehlender Leistungszeitpunkt
(§ 14 Abs. 4 Nr. 6 UStG) wird nur als Hinweis gemeldet (`BR-DE-TMP-32`), Ort und Postleitzahl nur bei
XRechnung, die Straße gar nicht. Angaben wie „Gutschrift“, ein falscher Steuersatz oder eine
unzureichende Leistungsbeschreibung prüft keine Regel. „Konform“ und „tolerierbar“ heißen deshalb
nicht „ordnungsmäßig“.

Die Standardliste ist ein Vorschlag und **keine Rechtsberatung**. Die BMF-Schreiben nennen keine
Regelcodes; die Zuordnung der Prüfregeln zu den Pflichtangaben stammt von dieser App. In der
Übergangszeit nach § 27 Abs. 38 UStG darf der Rechnungssteller außerdem noch sonstige Rechnungen
ausstellen (andere elektronische Formate nur mit Zustimmung des Empfängers): bis Ende 2026 jeder,
bis Ende 2027 nur noch bei einem Vorjahresumsatz bis 800.000 €.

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

### Reine PDFs

Ein PDF ohne eingebettete Rechnungs-XML (kein ZUGFeRD/Factur-X) ist keine E-Rechnung im Sinne
von § 14 UStG, sondern eine „sonstige Rechnung“. Die App lehnt es nicht ab, sondern zeigt es mit
einem deutlichen Hinweis an: Statusbanner „Keine elektronische Rechnung“, Erläuterung (u. a. zur
Übergangszeit), Eckdaten des Dokuments (Seiten, PDF-Version, PDF/A, Titel, Autor,
Erzeuger, Textebene oder Scan) und das PDF selbst im Browser-PDF-Viewer. Geprüft wird nichts.
Das PDF wird dafür direkt aus der lokalen Datei angezeigt, nicht über den Server. In der
Stapelprüfung erscheinen solche Dateien als „keine E-Rechnung“ mit eigenem Filter. Beschädigte
oder kennwortgeschützte PDFs gelten weiter als „nicht lesbar“; ein PDF mit einer XML, die keine
Rechnung ist, meldet „Unbekanntes Format“.

`samples/beispiel-pdf-ohne-e-rechnung.pdf` ist ein solches PDF, erzeugt mit

```
java -cp lib\pdfbox-app-3.0.8.jar tools\MakePlainPdf.java samples\beispiel-pdf-ohne-e-rechnung.pdf
```

## Ansichten

| | |
|---|---|
| ![Ergebnis](docs/02-ergebnis.png) Ergebnis mit Kennzahlen und Positionen | ![Prüfbericht](docs/03-pruefbericht.png) Prüfbericht mit Erklärung und Zeilenangabe |
| ![XML-Sprung](docs/09-xml-sprung.png) Sprung zur Fehlerstelle im XML | ![Offizielle Darstellung](docs/04-offiziell.png) Offizielle KoSIT-Darstellung |
| ![ZUGFeRD EXTENDED](docs/05-zugferd.png) ZUGFeRD EXTENDED mit FeRD-Regeln geprüft | ![PDF-Container](docs/08-pdf-container.png) PDF-Container-Prüfung (Fehlerfall ohne PDF/A) |
| ![Anlagen](docs/06-anlagen.png) Anlagen und Zahlungsangaben | ![Unterpositionen](docs/07-subpositionen.png) Unterpositionen |

## Zusatzwerkzeug: E-Rechnungstyp ermitteln

Getrennt vom Viewer liegt in [`erechnungstyp/`](erechnungstyp/README.md) ein eigenes
Kommandozeilen-Werkzeug. Es liest einen Ordner (mit Unterordnern und ZIP-Archiven) und listet je
Datei den genauen E-Rechnungstyp mit Windows-Pfad und Dateinamen, z. B. „XRechnung 3.0 (UBL)“,
„ZUGFeRD 2.x / Factur-X 1.0 Profil BASIC“, „ZUGFeRD 1.0 Profil COMFORT“ oder „Keine E-Rechnung: reines PDF“.
Ausgabe in der Konsole und als CSV-Liste für Excel. Es hat eigene `build.bat`/`erechnungstyp.bat`
und eine eigene Java-Laufzeit.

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
├─ tools/MakePlainPdf.java    erzeugt ein reines Rechnungs-PDF ohne XML (keine E-Rechnung)
├─ web/                       Oberfläche (HTML/CSS/JS, ohne Frameworks)
│  └─ reject-defaults.js      Standardliste der Zurückweisungsgründe
├─ einstellungen/             eigene Liste der Zurückweisungsgründe (entsteht beim ersten Ändern, nicht im Repository)
├─ samples/                   Beispieldateien (CII, UBL, Gutschrift, Fehlerfall, ZUGFeRD-PDF)
├─ vendor/                    offizielle KoSIT-Komponenten (Apache-2.0)
│  ├─ validator/              validator-1.6.3-standalone.jar
│  ├─ config/                 XRechnung-Prüfkonfiguration 3.0.2 (Release 2026-08-31)
│  │  └─ resources/facturx/   ergänzt: Factur-X 1.09.2 EXTENDED + BASIC (Schema + Schematron, FeRD)
│  └─ visualization/          xrechnung-visualization v2026-12-03 (XSLT 2.0)
├─ lib/                       PDFBox 3.0.8 (PDF-Anhänge)
├─ erechnungstyp/             eigenständiges Werkzeug: E-Rechnungstyp je Datei eines Ordners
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
