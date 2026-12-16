import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSArray;
import org.apache.pdfbox.cos.COSBase;
import org.apache.pdfbox.cos.COSDictionary;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.cos.COSString;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentCatalog;
import org.apache.pdfbox.pdmodel.common.PDMetadata;
import org.apache.pdfbox.pdmodel.common.filespecification.PDComplexFileSpecification;
import org.apache.pdfbox.pdmodel.common.filespecification.PDEmbeddedFile;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileSystemLoopException;
import java.nio.file.FileVisitOption;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * E-Rechnungstyp ermitteln: liest einen Ordner (mit Unterordnern) und gibt je Datei den genauen
 * E-Rechnungstyp an, zusammen mit dem Windows-Pfad und dem Dateinamen.
 *
 * Erkannt werden XRechnung (UBL/CII, alle Versionen, Extension), ZUGFeRD 1.0/2.x und Factur-X
 * (alle Profile, als XML oder als PDF mit eingebetteter XML), Peppol BIS Billing 3.0 / PINT,
 * reine EN 16931, EDIFACT INVOIC, reine PDFs ohne Rechnungsdaten und sonstige Dateien. ZIP-Archive
 * werden mit durchsucht. Die Erkennung beruht auf dem Inhalt, nicht auf der Dateiendung.
 *
 * Das Werkzeug prueft nur die Kennungen (Syntax, Spezifikationskennung BT-24, XMP-Metadaten), es
 * validiert die Rechnung nicht. Dafuer ist der XRechnung Viewer da.
 *
 * Aufruf: java -cp classes;lib\pdfbox-app-3.0.8.jar ERechnungTyp [Ordner] [Optionen]
 */
public class ERechnungTyp {

    static final String NS_CII = "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100";
    static final String NS_ZF1 = "urn:ferd:CrossIndustryDocument:invoice:1p0";
    static final String NS_UBL_INV = "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2";
    static final String NS_UBL_CN = "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2";

    static final int MAX_ZIP_DEPTH = 3;
    static final long MAX_ZIP_ENTRY = 200L * 1024 * 1024;

    /* ------------------------------ Ergebnis ----------------------------- */

    /** Eine Zeile der Ergebnisliste. */
    static final class Row {
        String folder;        // Windows-Pfad des Ordners (bei ZIP: Archivpfad + Unterordner)
        String file;          // Dateiname
        String type;          // genauer E-Rechnungstyp (Klartext)
        String einvoice = ""; // E-Rechnung nach EN 16931: ja / nein / prüfen
        String syntax = "";   // UBL Invoice, UBL CreditNote, UN/CEFACT CII ...
        String container = "";// XML, PDF mit eingebetteter XML, PDF, ZIP ...
        String specId = "";   // BT-24 / CustomizationID / GuidelineID
        String docType = "";  // BT-3
        String number = "";   // BT-1
        String note = "";     // Hinweise, Widersprueche, Lesefehler

        String fullPath() { return folder.isEmpty() ? file : folder + sep(folder) + file; }
    }

    static String sep(String folder) {
        return folder.endsWith("\\") || folder.endsWith("/") ? "" : (folder.contains("\\") || !folder.contains("/") ? "\\" : "/");
    }

    /** Was aus einer Rechnungs-XML gelesen wurde. */
    static final class XmlInfo {
        String rootNs, rootName;
        boolean sbdh;          // in einem Peppol-Umschlag (StandardBusinessDocument)
        String specId, processId, typeCode, number;
        String syntax;         // null = keine Rechnung
    }

    /** Ergebnis der Typbestimmung fuer eine Rechnungs-XML. */
    record XmlType(String type, String einvoice, String note, String family, String profile) {}

    /* ------------------------------ Einstieg ----------------------------- */

    /** PDFBox-Warnungen (z. B. zu beschaedigten PDFs) nicht in die Konsole schreiben. */
    static final java.util.logging.Logger PDFBOX_LOG = java.util.logging.Logger.getLogger("org.apache");

    public static void main(String[] args) throws Exception {
        PDFBOX_LOG.setLevel(java.util.logging.Level.OFF);
        String line = System.getenv("ERT_ARGS");
        if (args.length == 0 && line != null) args = splitArgs(line);
        Path dir = null, csv = null;
        boolean recursive = true, zips = true, open = false, list = true;
        for (int i = 0; i < args.length; i++) {
            String a = args[i];
            switch (a.toLowerCase(Locale.ROOT)) {
                case "-h", "--help", "/?", "--hilfe" -> { usage(System.out); return; }
                case "--ohne-unterordner" -> recursive = false;
                case "--ohne-zip" -> zips = false;
                case "--oeffnen", "--öffnen" -> open = true;
                case "--ohne-liste" -> list = false;
                case "--csv" -> {
                    if (++i >= args.length) { System.err.println("--csv braucht einen Dateinamen."); System.exit(2); }
                    csv = toPath(args[i]);
                }
                default -> {
                    if (a.startsWith("-")) { System.err.println("Unbekannte Option: " + a); usage(System.err); System.exit(2); }
                    if (dir != null) { System.err.println("Bitte nur einen Ordner angeben."); System.exit(2); }
                    dir = toPath(a);
                }
            }
        }
        if (dir == null) dir = chooseFolder();
        if (dir == null) { usage(System.out); System.exit(1); }
        dir = dir.toAbsolutePath().normalize();
        if (!Files.exists(dir)) { System.err.println("Ordner nicht gefunden: " + dir); System.exit(1); }

        List<Path> files = new ArrayList<>();
        Map<Path, IOException> blocked = new LinkedHashMap<>(); // Ordner/Dateien ohne Zugriff
        if (Files.isRegularFile(dir)) files.add(dir);
        else collectFiles(dir, recursive, files, blocked);
        if (blocked.containsKey(dir)) {
            System.err.println("Ordner nicht lesbar: " + dir + " (" + message(blocked.get(dir)) + ")");
            System.exit(1);
        }
        files.sort(Comparator.comparing(p -> p.toString().toLowerCase(Locale.ROOT)));

        System.out.println("E-Rechnungstyp ermitteln");
        System.out.println("Ordner:  " + dir + (recursive ? "  (mit Unterordnern)" : ""));
        System.out.println("Dateien: " + files.size() + (blocked.isEmpty() ? "" : "  (ohne Zugriff übersprungen: " + blocked.size() + ")"));
        System.out.println();

        List<Row> rows = classifyAll(files, zips);
        blocked.forEach((p, e) -> {
            Row r = baseRow(p);
            r.type = "Nicht gelesen (kein Zugriff auf Ordner oder Datei)";
            r.einvoice = "prüfen";
            r.note = message(e);
            rows.add(r);
        });
        sortRows(rows);

        if (list) printTable(System.out, rows);
        printSummary(System.out, rows);

        if (csv == null) {
            Path out = Paths.get(System.getProperty("app.home", ".")).toAbsolutePath().normalize().resolve("ergebnisse");
            String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss"));
            String base = dir.getFileName() == null ? "laufwerk" : dir.getFileName().toString().replaceAll("[^\\p{L}\\p{N}._-]+", "_");
            csv = out.resolve("erechnungstyp_" + base + "_" + stamp + ".csv");
        }
        csv = saveCsv(csv.toAbsolutePath().normalize(), rows);
        if (csv == null) System.exit(1);
        System.out.println();
        System.out.println("CSV-Liste: " + csv);

        if (open) {
            try {
                java.awt.Desktop.getDesktop().open(csv.toFile());
            } catch (Throwable t) {
                System.out.println("(Die CSV-Datei konnte nicht automatisch geöffnet werden: " + t.getMessage() + ")");
            }
        }
    }

    /**
     * Zerlegt die Befehlszeile, die erechnungstyp.bat in der Umgebungsvariablen ERT_ARGS uebergibt.
     * Als normale Argumente wuerde java.exe sie in die ANSI-Codepage umwandeln; Ordner mit anderen
     * Zeichen (z. B. polnische Namen, vom Mac kopierte Umlaute) waeren dann nicht auffindbar.
     * Anfuehrungszeichen fassen zusammen, ein Backslash ist immer ein normales Zeichen.
     */
    static String[] splitArgs(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder cur = null;
        boolean quoted = false;
        for (char c : line.toCharArray()) {
            if (!quoted && (c == ' ' || c == '\t')) {
                if (cur != null) out.add(cur.toString());
                cur = null;
                continue;
            }
            if (cur == null) cur = new StringBuilder();
            if (c == '"') quoted = !quoted;
            else cur.append(c);
        }
        if (cur != null) out.add(cur.toString());
        return out.toArray(new String[0]);
    }

    /** Pfad aus der Befehlszeile; bei unzulaessigen Zeichen eine klare Meldung statt eines Stacktrace. */
    static Path toPath(String s) {
        try {
            return Paths.get(stripQuotes(s));
        } catch (java.nio.file.InvalidPathException e) {
            System.err.println("Ungültiger Pfad: " + s);
            if (s.contains("\"")) System.err.println("Bitte den Pfad ohne \\ am Ende angeben, z. B. \"C:\\Rechnungen\" statt \"C:\\Rechnungen\\\".");
            System.exit(2);
            return null;
        }
    }

    static String stripQuotes(String s) {
        s = s.trim();
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) s = s.substring(1, s.length() - 1);
        // "C:\Ordner\" bei direktem java-Aufruf: das schliessende \" kommt als " an
        if (s.endsWith("\"")) s = s.substring(0, s.length() - 1);
        if (s.matches("[A-Za-z]:")) s += "\\"; // "C:" waere das aktuelle Verzeichnis auf C:, gemeint ist das Laufwerk
        return s;
    }

    static void usage(PrintStream o) {
        o.println("""
                E-Rechnungstyp ermitteln: zeigt je Datei eines Ordners den genauen E-Rechnungstyp.

                Aufruf:  erechnungstyp.bat [Ordner] [Optionen]
                         (oder einen Ordner auf erechnungstyp.bat ziehen; ohne Ordner erscheint ein Auswahldialog)

                Optionen:
                  --ohne-unterordner   nur den Ordner selbst lesen, keine Unterordner
                  --ohne-zip           ZIP-Archive nicht durchsuchen
                  --ohne-liste         keine Tabelle in der Konsole, nur Zusammenfassung und CSV
                  --csv <Datei>        CSV-Liste hierhin schreiben (Standard: ergebnisse\\ im Werkzeugordner)
                  --oeffnen            CSV-Liste am Ende öffnen (z. B. in Excel)
                """);
    }

    /** Ordnerauswahl, wenn kein Ordner uebergeben wurde (nur mit grafischer Oberflaeche). */
    static Path chooseFolder() {
        if (java.awt.GraphicsEnvironment.isHeadless()) return null;
        try {
            javax.swing.UIManager.setLookAndFeel(javax.swing.UIManager.getSystemLookAndFeelClassName());
        } catch (Exception ignored) {}
        try {
            Path[] picked = new Path[1];
            javax.swing.SwingUtilities.invokeAndWait(() -> {
                var fc = new javax.swing.JFileChooser();
                fc.setDialogTitle("Ordner mit Rechnungen wählen");
                fc.setFileSelectionMode(javax.swing.JFileChooser.DIRECTORIES_ONLY);
                fc.setAcceptAllFileFilterUsed(false);
                if (fc.showDialog(null, "Ordner prüfen") == javax.swing.JFileChooser.APPROVE_OPTION)
                    picked[0] = fc.getSelectedFile().toPath();
            });
            return picked[0];
        } catch (Exception e) {
            return null;
        }
    }

    /* --------------------------- Verarbeitung ---------------------------- */

    static List<Row> classifyAll(List<Path> files, boolean zips) throws InterruptedException {
        int threads = Math.max(1, Math.min(8, Runtime.getRuntime().availableProcessors()));
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        AtomicInteger done = new AtomicInteger();
        int total = files.size();
        boolean progress = total >= 50;
        List<Future<List<Row>>> futures = new ArrayList<>();
        for (Path p : files) {
            futures.add(pool.submit(() -> {
                List<Row> r = classifyFile(p, zips);
                int n = done.incrementAndGet();
                if (progress && (n % 250 == 0 || n == total)) System.err.print("\r  " + n + " / " + total + " Dateien gelesen ");
                return r;
            }));
        }
        List<Row> rows = new ArrayList<>();
        for (int i = 0; i < futures.size(); i++) {
            try {
                rows.addAll(futures.get(i).get());
            } catch (Exception e) {
                Row r = baseRow(files.get(i));
                r.type = "Fehler beim Lesen";
                r.note = message(e);
                rows.add(r);
            }
        }
        pool.shutdown();
        if (progress) System.err.println();
        return rows;
    }

    /** Nach Ordner, dann Dateiname: Dateien eines Ordners stehen zusammen, Unterordner danach. */
    static void sortRows(List<Row> rows) {
        rows.sort(Comparator.comparing((Row r) -> r.folder.toLowerCase(Locale.ROOT)).thenComparing(r -> r.file.toLowerCase(Locale.ROOT)));
    }

    /**
     * Dateien eines Ordners sammeln; was nicht lesbar ist, landet in blocked und bricht den Lauf nicht ab.
     * Verknuepfte Ordner (Symlink, Junction) werden mitgelesen.
     */
    static void collectFiles(Path dir, boolean recursive, List<Path> files, Map<Path, IOException> blocked) throws IOException {
        Files.walkFileTree(dir, Set.of(FileVisitOption.FOLLOW_LINKS), recursive ? Integer.MAX_VALUE : 1, new SimpleFileVisitor<>() {
            @Override public FileVisitResult visitFile(Path f, BasicFileAttributes a) {
                if (Files.isRegularFile(f)) files.add(f);
                else if (a.isSymbolicLink()) blocked.put(f, new NoSuchFileException(f.toString(), null, "Ziel der Verknüpfung nicht gefunden"));
                return FileVisitResult.CONTINUE;
            }
            @Override public FileVisitResult visitFileFailed(Path f, IOException e) {
                // Verknuepfung auf einen uebergeordneten Ordner: dessen Dateien stehen schon in der Liste
                if (!(e instanceof FileSystemLoopException)) blocked.put(f, e);
                return FileVisitResult.CONTINUE;
            }
            @Override public FileVisitResult postVisitDirectory(Path d, IOException e) {
                if (e != null) blocked.put(d, e);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    static Row baseRow(Path p) {
        Row r = new Row();
        Path parent = p.getParent();
        r.folder = parent == null ? "" : parent.toString();
        r.file = p.getFileName().toString();
        return r;
    }

    static List<Row> classifyFile(Path p, boolean zips) {
        Row r = baseRow(p);
        List<Row> out = new ArrayList<>(); // bei ZIP: die Eintraege; bleiben auch bei einem Fehler erhalten
        try {
            long size = Files.size(p);
            if (size == 0) {
                r.type = "Leere Datei";
                r.einvoice = "nein";
                return List.of(r);
            }
            byte[] head = readHead(p, 4096);
            Kind kind = sniff(head, r.file);
            if (kind == Kind.ZIP && zips) {
                try (InputStream in = Files.newInputStream(p)) {
                    scanZip(in, r, out, 1);
                }
                return out;
            }
            if (kind == Kind.PDF) {
                classifyPdf(r, Loader.loadPDF(p.toFile()));
            } else if (kind == Kind.XML || kind == Kind.EDIFACT) {
                classifyBytes(r, Files.readAllBytes(p), kind);
            } else {
                classifyOther(r, kind);
            }
        } catch (Throwable e) {
            r.type = "Fehler beim Lesen";
            r.einvoice = "prüfen";
            r.note = message(e);
        }
        out.add(r);
        return out;
    }

    static String message(Throwable e) {
        Throwable c = e;
        while (c.getCause() != null && c.getCause() != c) c = c.getCause();
        String m = c.getMessage();
        return c.getClass().getSimpleName() + (m == null ? "" : ": " + m.replaceAll("\\s+", " "));
    }

    static byte[] readHead(Path p, int n) throws IOException {
        try (InputStream in = Files.newInputStream(p)) {
            return in.readNBytes(n);
        }
    }

    enum Kind { XML, PDF, ZIP, EDIFACT, OTHER }

    /** Dateiart am Inhalt erkennen (nicht an der Endung). */
    static Kind sniff(byte[] b, String name) {
        if (b.length >= 4 && b[0] == 'P' && b[1] == 'K' && (b[2] == 3 && b[3] == 4 || b[2] == 5 && b[3] == 6)) return Kind.ZIP; // PK56: leeres Archiv
        String s = new String(b, 0, Math.min(b.length, 1024), StandardCharsets.ISO_8859_1);
        if (s.contains("%PDF-")) return Kind.PDF;
        String t = s;
        if (t.startsWith("\u00ef\u00bb\u00bf")) t = t.substring(3);                     // UTF-8-BOM
        if (b.length >= 2 && ((b[0] == (byte) 0xFF && b[1] == (byte) 0xFE) || (b[0] == (byte) 0xFE && b[1] == (byte) 0xFF)))
            return Kind.XML;                                                              // UTF-16 mit BOM
        t = t.stripLeading();
        if (t.startsWith("<")) return Kind.XML;
        if (t.startsWith("UNA") || t.startsWith("UNB")) return Kind.EDIFACT;
        return Kind.OTHER;
    }

    /** XML oder EDIFACT aus dem Speicher (Datei oder ZIP-Eintrag). */
    static void classifyBytes(Row r, byte[] data, Kind kind) {
        if (kind == Kind.EDIFACT) { classifyEdifact(r, data); return; }
        r.container = "XML";
        XmlInfo x;
        try {
            x = readXml(data);
        } catch (Exception e) {
            r.type = "XML nicht lesbar (kein wohlgeformtes XML)";
            r.einvoice = looksLikeXml(r.file, data) ? "prüfen" : "nein"; // HTML, UTF-16-Text u. Ae.: nein
            r.note = message(e);
            return;
        }
        fillFromXml(r, x);
        if (x.syntax == null) {
            r.type = "XML, keine Rechnung (Wurzelelement " + x.rootName + (x.rootNs == null || x.rootNs.isEmpty() ? "" : ", " + x.rootNs) + ")";
            r.einvoice = "nein";
            return;
        }
        XmlType t = xmlType(x);
        r.type = t.type();
        r.einvoice = t.einvoice();
        addNote(r, t.note());
        if (x.sbdh) addNote(r, "in einem Peppol-Umschlag (StandardBusinessDocument)");
    }

    /** Koennte die nicht lesbare Datei eine defekte Rechnung sein (Endung .xml oder Kennung einer Rechnungssyntax)? */
    static boolean looksLikeXml(String name, byte[] data) {
        if (ext(name).equals("xml")) return true;
        String s = new String(data, 0, Math.min(data.length, 4096), StandardCharsets.ISO_8859_1).replace("\0", "");
        return s.contains("CrossIndustry") || s.contains("urn:oasis:names:specification:ubl:");
    }

    static void fillFromXml(Row r, XmlInfo x) {
        r.syntax = x.syntax == null ? "" : x.syntax;
        r.specId = nz(x.specId);
        r.docType = docTypeLabel(x.typeCode);
        r.number = nz(x.number);
    }

    static void classifyOther(Row r, Kind kind) {
        String ext = ext(r.file);
        r.einvoice = "nein";
        if (r.file.startsWith("._")) { r.type = "Keine E-Rechnung (macOS-Begleitdatei)"; return; }
        switch (ext) {
            // Die Endung verspricht eine Rechnungsdatei, der Inhalt ist aber defekt: pruefen statt nein
            case "pdf" -> { r.type = "PDF nicht lesbar (kein PDF-Inhalt)"; r.einvoice = "prüfen"; }
            case "xml" -> { r.type = "XML nicht lesbar (kein XML-Inhalt)"; r.einvoice = "prüfen"; }
            case "jpg", "jpeg", "png", "tif", "tiff", "gif", "bmp", "heic" -> r.type = "Keine E-Rechnung (Bild ." + ext + ")";
            case "doc", "docx", "docm", "odt", "rtf", "txt" -> r.type = "Keine E-Rechnung (Textdokument ." + ext + ")";
            case "xls", "xlsx", "xlsm", "ods", "csv" -> r.type = "Keine E-Rechnung (Tabelle ." + ext + ")";
            // Nicht gelesene Behaelter koennen E-Rechnungen enthalten: pruefen statt nein
            case "msg", "eml" -> { r.type = "E-Mail ." + ext + " (Anhänge werden nicht gelesen)"; r.einvoice = "prüfen"; }
            case "7z", "rar", "gz", "tgz", "tar", "bz2", "xz" -> { r.type = "Archiv ." + ext + " (nicht durchsucht)"; r.einvoice = "prüfen"; }
            default -> {
                if (kind == Kind.ZIP || ext.equals("zip")) { r.type = "ZIP-Archiv (nicht durchsucht)"; r.einvoice = "prüfen"; }
                else r.type = ext.isEmpty() ? "Keine E-Rechnung (Datei ohne Endung)" : "Keine E-Rechnung (Dateityp ." + ext + ")";
            }
        }
    }

    static String ext(String name) {
        int i = name.lastIndexOf('.');
        return i < 0 || i == name.length() - 1 ? "" : name.substring(i + 1).toLowerCase(Locale.ROOT);
    }

    /* ------------------------------- ZIP --------------------------------- */

    /** DOS-Codepage, in der Windows-Packer Dateinamen ohne UTF-8-Kennzeichen ablegen. */
    static final Charset DOS = Charset.forName("IBM850");

    /**
     * Liest ein ZIP-Archiv und haengt je Eintrag eine Zeile an out an. Das Archiv selbst (archive)
     * kommt nur dann als Zeile dazu, wenn es leer, ein Office-Dokument oder nicht vollstaendig
     * lesbar ist; bereits erkannte Eintraege bleiben dabei erhalten. Von einem Office-Dokument werden
     * nur Eintraege aufgefuehrt, die selbst Rechnungen sind.
     */
    static void scanZip(InputStream raw, Row archive, List<Row> out, int depth) {
        String archivePath = archive.fullPath();
        List<Row> found = new ArrayList<>();
        boolean contentTypes = false, officePart = false, openDocument = false;
        archive.container = "ZIP";
        if (depth > 1) addNote(archive, "im ZIP-Archiv");
        // Namen mit UTF-8-Kennzeichen liest Java immer als UTF-8, die uebrigen hier als DOS-Codepage
        try (ZipInputStream zin = new ZipInputStream(raw, DOS)) {
            ZipEntry e;
            while ((e = zin.getNextEntry()) != null) {
                if (e.isDirectory()) continue;
                String name = entryName(e.getName()).replace('/', '\\');
                int slash = name.lastIndexOf('\\');
                Row r = new Row();
                r.folder = archivePath + (slash < 0 ? "" : "\\" + name.substring(0, slash));
                r.file = slash < 0 ? name : name.substring(slash + 1);
                try {
                    byte[] data = readLimited(zin, MAX_ZIP_ENTRY);
                    if (name.equals("[Content_Types].xml")) contentTypes = true;
                    else if (OFFICE_PART.matcher(name).lookingAt()) officePart = true;
                    else if (name.equals("mimetype") && isOpenDocument(data)) openDocument = true;
                    if (data == null) {
                        r.type = "Nicht gelesen (Eintrag größer als 200 MB)";
                        r.einvoice = "prüfen";
                        found.add(r);
                        continue;
                    }
                    if (data.length == 0) { r.type = "Leere Datei"; r.einvoice = "nein"; found.add(r); continue; }
                    Kind kind = sniff(data, r.file);
                    if (kind == Kind.ZIP && depth < MAX_ZIP_DEPTH) {
                        scanZip(new ByteArrayInputStream(data), r, found, depth + 1);
                        continue;
                    }
                    if (kind == Kind.PDF) classifyPdf(r, Loader.loadPDF(new RandomAccessReadBuffer(data)));
                    else if (kind == Kind.XML || kind == Kind.EDIFACT) classifyBytes(r, data, kind);
                    else classifyOther(r, kind);
                } catch (Throwable t) {
                    r.type = "Fehler beim Lesen";
                    r.einvoice = "prüfen";
                    r.note = message(t);
                }
                addNote(r, "im ZIP-Archiv");
                found.add(r);
            }
            if (found.isEmpty()) {
                archive.type = "ZIP-Archiv (leer)";
                archive.einvoice = "nein";
                found.add(archive);
            }
        } catch (IOException | IllegalArgumentException ex) {
            // beschaedigtes oder verschluesseltes Archiv: das bisher Gelesene behalten, den Rest melden
            archive.type = "Fehler beim Lesen";
            archive.einvoice = "prüfen";
            addNote(archive, "Archiv nicht vollständig gelesen, weitere Einträge können fehlen (" + message(ex) + ")");
            found.add(archive);
        }
        // docx, xlsx, odt ...: ein Dokument, kein Archiv. [Content_Types].xml allein genuegt bei .zip nicht,
        // auch gewoehnliche Archive aus .NET (System.IO.Packaging) enthalten es.
        if (openDocument || contentTypes && (officePart || !ext(archive.file).equals("zip"))) {
            classifyOther(archive, Kind.OTHER);
            if (ext(archive.file).equals("zip")) archive.type = "Keine E-Rechnung (Office-Dokument im ZIP-Format)";
            archive.einvoice = "nein";
            archive.container = "";
            found.removeIf(r -> r == archive || r.syntax.isEmpty());
            found.add(0, archive);
        }
        out.addAll(found);
    }

    /** Als DOS-Codepage gelesener Name; ist er eigentlich UTF-8 ohne Kennzeichen (macOS, Linux), dann als UTF-8. */
    static String entryName(String name) {
        try {
            ByteBuffer bytes = DOS.newEncoder().encode(java.nio.CharBuffer.wrap(name));
            return StandardCharsets.UTF_8.newDecoder().decode(bytes).toString();
        } catch (CharacterCodingException e) {
            return name;
        }
    }

    /** Ordner, an denen ein OOXML-Dokument (Word, Excel, PowerPoint, Visio) zu erkennen ist. */
    static final Pattern OFFICE_PART = Pattern.compile("(?:word|xl|ppt|visio)\\\\", Pattern.CASE_INSENSITIVE);

    /** Eintrag "mimetype" eines OpenDocument- oder EPUB-Dokuments (nicht: signierte ASiC-Container). */
    static boolean isOpenDocument(byte[] data) {
        return data != null && new String(data, 0, Math.min(data.length, 100), StandardCharsets.ISO_8859_1)
                .matches("(?s)application/(vnd\\.oasis\\.opendocument|vnd\\.sun\\.xml|epub).*");
    }

    static byte[] readLimited(InputStream in, long max) throws IOException {
        var buf = new java.io.ByteArrayOutputStream();
        byte[] b = new byte[65536];
        long total = 0;
        int n;
        while ((n = in.read(b)) > 0) {
            total += n;
            if (total > max) return null;
            buf.write(b, 0, n);
        }
        return buf.toByteArray();
    }

    /* -------------------------------- XML -------------------------------- */

    static final XMLInputFactory XIF = XMLInputFactory.newFactory();
    static {
        XIF.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        XIF.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        XIF.setProperty(XMLInputFactory.IS_NAMESPACE_AWARE, true);
    }

    /**
     * Liest Wurzelelement und Kopfangaben (Spezifikationskennung, Prozess, Dokumentart, Nummer) per
     * StAX. Bricht ab, sobald die Positionen beginnen. Ein StandardBusinessDocument-Umschlag
     * (Peppol) wird uebersprungen.
     */
    static XmlInfo readXml(byte[] data) throws Exception {
        XmlInfo x = new XmlInfo();
        XMLStreamReader r;
        synchronized (XIF) { r = XIF.createXMLStreamReader(new ByteArrayInputStream(data)); }
        try {
            List<String> path = new ArrayList<>();
            int offset = 0; // 1, wenn die Rechnung in einem StandardBusinessDocument steckt
            StringBuilder text = null;
            loop:
            while (r.hasNext()) {
                int ev = r.next();
                if (ev == XMLStreamConstants.START_ELEMENT) {
                    String ln = r.getLocalName(), ns = nz(r.getNamespaceURI());
                    path.add(ln);
                    int depth = path.size();
                    if (depth == 1) {
                        if (ln.equals("StandardBusinessDocument")) { x.sbdh = true; offset = 1; }
                        else {
                            x.rootName = ln; x.rootNs = ns; setSyntax(x, ln, ns);
                            if (x.syntax == null) break; // keine Rechnung: nichts weiter zu lesen
                        }
                    } else if (x.sbdh && depth == 2 && x.rootName == null && !ln.equals("StandardBusinessDocumentHeader")) {
                        x.rootName = ln; x.rootNs = ns; setSyntax(x, ln, ns);
                        if (x.syntax == null) break;
                    }
                    if (x.rootName == null) { text = null; continue; } // noch im Umschlagkopf
                    String rel = rel(path, offset);
                    if (isLinesStart(rel)) break;
                    text = PATHS.containsKey(rel) ? new StringBuilder() : null;
                } else if (ev == XMLStreamConstants.CHARACTERS || ev == XMLStreamConstants.CDATA) {
                    if (text != null) text.append(r.getText());
                } else if (ev == XMLStreamConstants.END_ELEMENT) {
                    if (text != null) store(x, rel(path, offset), text.toString().trim());
                    text = null;
                    path.remove(path.size() - 1);
                    if (x.sbdh && x.rootName != null && path.size() == 1) break loop;
                }
            }
        } finally {
            r.close();
        }
        if (x.rootName == null) x.rootName = "StandardBusinessDocument";
        return x;
    }

    static void setSyntax(XmlInfo x, String ln, String ns) {
        if (ln.equals("CrossIndustryInvoice") && ns.equals(NS_CII)) x.syntax = "UN/CEFACT CII";
        else if (ln.equals("CrossIndustryDocument") && ns.equals(NS_ZF1)) x.syntax = "ZUGFeRD 1.0 (CII D13B)";
        else if (ln.equals("Invoice") && ns.equals(NS_UBL_INV)) x.syntax = "UBL Invoice";
        else if (ln.equals("CreditNote") && ns.equals(NS_UBL_CN)) x.syntax = "UBL CreditNote";
    }

    static String rel(List<String> path, int offset) {
        return String.join("/", path.subList(Math.min(offset, path.size()), path.size()));
    }

    static boolean isLinesStart(String rel) {
        return rel.equals("CrossIndustryInvoice/SupplyChainTradeTransaction")
                || rel.equals("CrossIndustryDocument/SpecifiedSupplyChainTradeTransaction")
                || rel.equals("Invoice/InvoiceLine") || rel.equals("CreditNote/CreditNoteLine");
    }

    static final Map<String, String> PATHS = Map.ofEntries(
            Map.entry("CrossIndustryInvoice/ExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID", "spec"),
            Map.entry("CrossIndustryInvoice/ExchangedDocumentContext/BusinessProcessSpecifiedDocumentContextParameter/ID", "process"),
            Map.entry("CrossIndustryInvoice/ExchangedDocument/TypeCode", "type"),
            Map.entry("CrossIndustryInvoice/ExchangedDocument/ID", "number"),
            Map.entry("CrossIndustryDocument/SpecifiedExchangedDocumentContext/GuidelineSpecifiedDocumentContextParameter/ID", "spec"),
            Map.entry("CrossIndustryDocument/HeaderExchangedDocument/TypeCode", "type"),
            Map.entry("CrossIndustryDocument/HeaderExchangedDocument/ID", "number"),
            Map.entry("Invoice/CustomizationID", "spec"),
            Map.entry("Invoice/ProfileID", "process"),
            Map.entry("Invoice/InvoiceTypeCode", "type"),
            Map.entry("Invoice/ID", "number"),
            Map.entry("CreditNote/CustomizationID", "spec"),
            Map.entry("CreditNote/ProfileID", "process"),
            Map.entry("CreditNote/CreditNoteTypeCode", "type"),
            Map.entry("CreditNote/ID", "number"));

    static void store(XmlInfo x, String rel, String v) {
        String k = PATHS.get(rel);
        if (k == null || v.isEmpty()) return;
        switch (k) {
            case "spec" -> { if (x.specId == null) x.specId = v; }
            case "process" -> { if (x.processId == null) x.processId = v; }
            case "type" -> { if (x.typeCode == null) x.typeCode = v; }
            case "number" -> { if (x.number == null) x.number = v; }
        }
    }

    /* --------------------------- Typbestimmung --------------------------- */

    static final Pattern XR_VERSION = Pattern.compile("xrechnung_(\\d{1,4}(?:\\.\\d+)*)");
    static final Pattern FX_PROFILE = Pattern.compile("urn:(factur-x\\.eu:1p0|zugferd\\.de:2p0):(minimum|basicwl|basic|en16931|extended|xrechnung)\\b");
    static final Pattern ZF1_PROFILE = Pattern.compile("urn:ferd:crossindustrydocument:invoice:1p0:(basic|comfort|extended)\\b");

    /**
     * Genauer Typ aus Syntax und Spezifikationskennung (BT-24). family/profile werden fuer den
     * Abgleich mit den XMP-Angaben eines PDF gebraucht.
     */
    static XmlType xmlType(XmlInfo x) {
        String syn = x.syntax;
        boolean cii = syn.startsWith("UN/CEFACT");
        boolean ubl = syn.startsWith("UBL");
        String synShort = cii ? "CII" : syn.equals("UBL CreditNote") ? "UBL Gutschrift" : "UBL";
        String spec = nz(x.specId).trim();
        String s = spec.toLowerCase(Locale.ROOT);

        if (syn.startsWith("ZUGFeRD 1.0")) {
            Matcher m = ZF1_PROFILE.matcher(s);
            String prof = m.find() ? m.group(1).toUpperCase(Locale.ROOT) : null;
            return new XmlType("ZUGFeRD 1.0" + (prof == null ? "" : " Profil " + prof), "nein",
                    "ZUGFeRD 1.0 entspricht nicht der EN 16931 und gilt seit 2025 nicht als E-Rechnung"
                            + (prof == null ? "; Profilkennung fehlt oder unbekannt: " + spec : ""),
                    "ZF1", prof);
        }
        if (s.isEmpty()) {
            return new XmlType("Rechnung " + synShort + " ohne Spezifikationskennung (BT-24 fehlt)", "prüfen",
                    "Ohne BT-24 ist nicht erkennbar, nach welcher Spezifikation die Rechnung erstellt wurde", null, null);
        }

        // XRechnung (auch als ZUGFeRD-Profil XRECHNUNG)
        if (s.contains("xrechnung")) {
            Matcher m = XR_VERSION.matcher(s);
            String ver = m.find() ? m.group(1) : null;
            boolean ext = s.contains("#conformant#") || s.contains("extension");
            boolean cvd = s.contains("xrechnung:cvd");
            String name = "XRechnung" + (ver == null ? "" : " " + ver) + (ext ? " Extension" : "") + (cvd ? " CVD" : "") + " (" + synShort + ")";
            String note = null;
            int major = ver == null ? 3 : Integer.parseInt(ver.split("\\.")[0]);
            if (major < 3) note = "veraltete XRechnung-Version " + ver + " (aktuell ist 3.0)";
            else if (major > 3) note = "neuere XRechnung-Version " + ver + ", diesem Werkzeug noch nicht bekannt";
            return new XmlType(name, "ja", note, "XR", "XRECHNUNG");
        }

        // ZUGFeRD 2.x / Factur-X
        Matcher m = FX_PROFILE.matcher(s);
        if (m.find()) {
            boolean zf20 = m.group(1).startsWith("zugferd");
            String prof = m.group(2).toUpperCase(Locale.ROOT);
            String profName = profileName(prof);
            String gen = zf20 ? "ZUGFeRD 2.0" : "ZUGFeRD 2.x / Factur-X 1.0";
            boolean notEn = prof.equals("MINIMUM") || prof.equals("BASICWL");
            String note = notEn ? "Profil " + profName + " enthält nicht alle Pflichtangaben der EN 16931 und gilt nicht als E-Rechnung" : null;
            if (ubl) note = join(note, "Kennung eines ZUGFeRD-Profils in UBL-Syntax (ZUGFeRD ist immer CII)");
            return new XmlType(gen + " Profil " + profName, notEn ? "nein" : "ja", note, zf20 ? "ZF20" : "FX", prof);
        }

        // Peppol
        if (s.contains("peppol.eu:2017:poacc:billing:3.0")) return new XmlType("Peppol BIS Billing 3.0 (" + synShort + ")", "ja", null, "PEPPOL", null);
        if (s.contains("peppol.eu:2017:poacc:selfbilling:3.0")) return new XmlType("Peppol BIS Self-Billing 3.0 (" + synShort + ")", "ja", null, "PEPPOL", null);
        if (s.startsWith("urn:peppol:pint:")) return new XmlType("Peppol PINT (" + synShort + ")", "prüfen",
                "Peppol PINT ist ein internationales Format; Kennung: " + spec, "PEPPOL", null);

        // Reine EN 16931
        if (s.equals("urn:cen.eu:en16931:2017")) {
            if (cii) return new XmlType("EN 16931 (CII), gleiche Kennung wie ZUGFeRD/Factur-X Profil EN 16931 (COMFORT)",
                    "ja", null, "FX", "EN16931");
            return new XmlType("EN 16931 (" + synShort + ", ohne Spezifikation)", "ja", null, null, null);
        }

        // Andere Spezifikationen auf Basis der EN 16931
        if (s.startsWith("urn:cen.eu:en16931:2017#compliant#") || s.startsWith("urn:cen.eu:en16931:2017#conformant#")) {
            String what = s.contains("#compliant#") ? "konforme Spezifikation (CIUS)" : "Erweiterung (Extension)";
            return new XmlType("EN 16931 " + what + " (" + synShort + "): " + spec.substring(spec.indexOf('#', 24) + 1),
                    "ja", "nicht deutsche Spezifikation, z. B. eines anderen Landes", null, null);
        }

        return new XmlType("Rechnung " + synShort + ", unbekannte Spezifikation", "prüfen",
                "Spezifikationskennung (BT-24) ohne Bezug zur EN 16931: " + spec, null, null);
    }

    static String profileName(String key) {
        return switch (key) {
            case "BASICWL" -> "BASIC WL";
            case "EN16931" -> "EN 16931 (COMFORT)";
            default -> key;
        };
    }

    /** BT-3 Rechnungsart (UNTDID 1001), deutsche Bezeichnung. */
    static String docTypeLabel(String code) {
        if (code == null || code.isBlank()) return "";
        String c = code.trim();
        String name = switch (c) {
            case "380" -> "Rechnung";
            case "381" -> "Gutschrift (Rechnungskorrektur)";
            case "383" -> "Belastungsanzeige";
            case "384" -> "Rechnungskorrektur";
            case "386" -> "Vorauszahlungsrechnung";
            case "389" -> "Selbst ausgestellte Rechnung (Gutschrift nach § 14 UStG)";
            case "261" -> "Selbst ausgestellte Gutschrift";
            case "262" -> "Sammelgutschrift";
            case "326" -> "Teilrechnung";
            case "393" -> "Factoring-Rechnung";
            case "396" -> "Factoring-Gutschrift";
            case "751" -> "Rechnungsinformation zu Buchungszwecken";
            case "875" -> "Abschlagsrechnung (Bau)";
            case "876" -> "Teilschlussrechnung (Bau)";
            case "877" -> "Schlussrechnung (Bau)";
            case "780" -> "Rechnung (Fracht)";
            case "82" -> "Rechnung über Messdienstleistungen";
            default -> null;
        };
        return name == null ? c : c + " " + name;
    }

    /* -------------------------------- PDF -------------------------------- */

    static final Pattern XMP_NS = Pattern.compile(
            "xmlns:([A-Za-z_][\\w.-]*)\\s*=\\s*[\"'](urn:(factur-x|zugferd|ferd):pdfa:CrossIndustryDocument:invoice:\\dp\\d#)[\"']");

    static void classifyPdf(Row r, PDDocument doc) throws IOException {
        try (doc) {
            r.container = "PDF";
            PDDocumentCatalog cat = doc.getDocumentCatalog();

            // XMP: Factur-X-/ZUGFeRD-Angaben und PDF/A-Kennung
            Map<String, String> fx = new LinkedHashMap<>();
            String fxNs = null, pdfa = null;
            try {
                PDMetadata md = cat.getMetadata();
                if (md != null) {
                    String xmp = new String(md.toByteArray(), StandardCharsets.UTF_8);
                    Matcher m = XMP_NS.matcher(xmp);
                    if (m.find()) {
                        String prefix = m.group(1);
                        fxNs = m.group(2);
                        for (String p : List.of("DocumentType", "DocumentFileName", "Version", "ConformanceLevel")) {
                            String v = xmpValue(xmp, prefix, p);
                            if (v != null) fx.put(p, v);
                        }
                    }
                    String part = xmpValue(xmp, "pdfaid", "part"), conf = xmpValue(xmp, "pdfaid", "conformance");
                    if (part != null) pdfa = "PDF/A-" + part + (conf == null ? "" : conf.toLowerCase(Locale.ROOT));
                }
            } catch (Exception ignored) {}

            // Eingebettete Dateien: erste Datei, die eine Rechnungs-XML ist
            List<String> unreadable = new ArrayList<>(); // Teile des Anhangsverzeichnisses, die defekt sind
            List<Attachment> files = embeddedFiles(doc, unreadable);
            String invName = null;
            XmlInfo inv = null;
            List<String> xmlNames = new ArrayList<>(), broken = new ArrayList<>();
            List<Attachment> ordered = new ArrayList<>(files);
            ordered.sort(Comparator.comparingInt(a -> attachmentRank(a.name())));
            for (Attachment a : ordered) {
                String n = a.name(), ext = ext(n);
                byte[] data;
                try {
                    PDEmbeddedFile ef = embeddedFile(a.spec());
                    data = ef == null ? new byte[0] : ef.toByteArray();
                } catch (Exception ex) {
                    if (ext.equals("xml")) broken.add(n + " (" + message(ex) + ")");
                    continue;
                }
                if (sniff(data, n) != Kind.XML) {
                    if (ext.equals("xml")) broken.add(n + (data.length == 0 ? " (leer)" : " (kein XML-Inhalt)"));
                    continue;
                }
                xmlNames.add(n);
                if (inv != null) continue;
                try {
                    XmlInfo x = readXml(data);
                    if (x.syntax != null) { inv = x; invName = n; }
                } catch (Exception ex) {
                    if (!ext.equals("html") && !ext.equals("htm")) broken.add(n + " (" + message(ex) + ")");
                }
            }

            String level = fx.get("ConformanceLevel");
            String fxVersion = fx.get("Version");
            String pdfaNote = pdfa == null ? "kein PDF/A" : pdfa;

            if (inv == null) {
                r.einvoice = "nein";
                if (!broken.isEmpty()) {
                    r.type = "PDF mit eingebetteter XML, die nicht lesbar ist";
                    r.einvoice = "prüfen";
                    r.note = "nicht lesbar: " + String.join(", ", broken);
                    if (fxNs != null) addNote(r, "XMP nennt " + fxGeneration(xmpFamily(fxNs), fxVersion) + (level == null ? "" : " Profil " + level));
                } else if (fxNs != null) {
                    r.type = "PDF mit ZUGFeRD-/Factur-X-Metadaten, aber ohne Rechnungs-XML";
                    r.einvoice = "prüfen";
                    r.note = "XMP nennt " + fxGeneration(xmpFamily(fxNs), fxVersion) + (level == null ? "" : " Profil " + level)
                            + ", eingebettet ist aber keine Rechnungs-XML";
                } else if (!xmlNames.isEmpty()) {
                    r.type = "Keine E-Rechnung: PDF mit eingebetteter XML, die keine Rechnung ist";
                    r.note = "eingebettet: " + String.join(", ", xmlNames);
                } else if (!files.isEmpty()) {
                    r.type = "Keine E-Rechnung: PDF mit Anhängen, ohne Rechnungs-XML";
                    r.note = "eingebettet: " + String.join(", ", files.stream().map(Attachment::name).toList());
                } else {
                    r.type = "Keine E-Rechnung: reines PDF (Bild-/Papierrechnung)";
                }
                if (!unreadable.isEmpty()) {
                    if (r.einvoice.equals("nein")) r.type = "PDF, dessen Anhänge nicht vollständig lesbar sind";
                    r.einvoice = "prüfen";
                    addNote(r, "Anhänge nicht lesbar: " + String.join(", ", unreadable));
                }
                r.container = "PDF (" + pdfaNote + ")";
                return;
            }

            fillFromXml(r, inv);
            if (!broken.isEmpty()) addNote(r, "weitere XML nicht lesbar: " + String.join(", ", broken));
            if (!unreadable.isEmpty()) addNote(r, "weitere Anhänge nicht lesbar: " + String.join(", ", unreadable));
            XmlType t = xmlType(inv);
            String lname = invName.toLowerCase(Locale.ROOT);
            r.container = "PDF mit eingebetteter XML '" + invName + "' (" + pdfaNote + ")";
            r.einvoice = t.einvoice();

            boolean zugferdLike = t.family() != null && (t.family().equals("FX") || t.family().equals("ZF20") || t.family().equals("ZF1"))
                    || fxNs != null || lname.equals("factur-x.xml") || lname.equals("zugferd-invoice.xml");
            if (inv.syntax.startsWith("UBL") || !zugferdLike && !"XR".equals(t.family())) {
                // z. B. UBL-XRechnung oder Peppol-Rechnung in einem PDF: kein ZUGFeRD, die XML zaehlt
                r.type = "PDF mit eingebetteter " + t.type();
                addNote(r, "kein ZUGFeRD/Factur-X: eine XML-Rechnung, die in ein PDF eingebettet wurde");
                addNote(r, t.note());
                return;
            }

            // Generation nach der XML; nennen die XMP-Metadaten eine andere, ist das ein Widerspruch
            String xmpFam = xmpFamily(fxNs), fam = xmlFamily(t, inv, xmpFam);
            if (xmpFam != null && !xmpFam.equals(fam))
                addNote(r, "Widerspruch: XMP nennt " + fxGeneration(xmpFam, fxVersion) + ", die XML ist " + fxGeneration(fam, null));

            if ("XR".equals(t.family())) {
                // ZUGFeRD-Profil XRECHNUNG (xrechnung.xml) oder XRechnung-CII in einem PDF
                String gen = fxGeneration(fam, null); // die XMP-Version kann hier die der XRechnung sein
                r.type = gen + " Profil XRECHNUNG (" + t.type().replace(" (CII)", "") + ")";
                if (fxNs == null) addNote(r, "XMP ohne ZUGFeRD-/Factur-X-Angaben");
                else if (level != null && !norm(level).equals("XRECHNUNG"))
                    addNote(r, "XMP-Profil '" + level + "' passt nicht zur XML (XRECHNUNG)");
                addNote(r, t.note());
            } else {
                String gen = fxGeneration(fam, fam.equals(xmpFam) ? fxVersion : null);
                String prof = t.profile() != null ? profileName(t.profile()) : null;
                r.type = gen + (prof == null ? "" : " Profil " + prof);
                if (t.profile() == null) r.type = gen + ": " + t.type();
                if (fxNs == null) addNote(r, "XMP ohne ZUGFeRD-/Factur-X-Angaben (Profil nur aus der XML)");
                else if (level != null && t.profile() != null && !norm(level).equals(norm(t.profile())))
                    addNote(r, "Widerspruch: XMP nennt Profil '" + level + "', die XML " + prof);
                String expect = fam.equals("ZF1") ? "ZUGFeRD-invoice.xml" : fam.equals("ZF20") ? "zugferd-invoice.xml" : "factur-x.xml";
                if (!lname.equals(expect.toLowerCase(Locale.ROOT))) addNote(r, "Anhang heißt '" + invName + "', erwartet " + expect);
                addNote(r, t.note());
            }
            if (pdfa == null || !pdfa.startsWith("PDF/A-3")) addNote(r, "Container ist kein PDF/A-3 (" + pdfaNote + ")");
            if (fx.containsKey("DocumentType") && !fx.get("DocumentType").equalsIgnoreCase("INVOICE"))
                addNote(r, "XMP-Dokumentart: " + fx.get("DocumentType"));
            if (xmlNames.size() > 1) addNote(r, "mehrere XML-Anhänge: " + String.join(", ", xmlNames));
        }
    }

    static String norm(String s) { return s.replaceAll("[^A-Za-z0-9]", "").toUpperCase(Locale.ROOT).replace("COMFORT", "EN16931"); }

    /** Generation laut XMP-Namensraum: ZF1, ZF20, FX oder null ohne XMP-Angaben. */
    static String xmpFamily(String fxNs) {
        return fxNs == null ? null : fxNs.startsWith("urn:ferd:") ? "ZF1" : fxNs.startsWith("urn:zugferd:") ? "ZF20" : "FX";
    }

    /**
     * Generation laut XML. Kennungen ohne eigenen Generationsteil (z. B. urn:cen.eu:en16931:2017) gibt
     * es in ZUGFeRD 2.0 und 2.1+ gleichermassen, dort entscheiden die XMP-Metadaten.
     */
    static String xmlFamily(XmlType t, XmlInfo x, String xmpFam) {
        if ("ZF1".equals(t.family()) || "ZF20".equals(t.family())) return t.family();
        boolean fixed = "XR".equals(t.family()) || nz(x.specId).toLowerCase(Locale.ROOT).contains("factur-x");
        return !fixed && "ZF20".equals(xmpFam) ? "ZF20" : "FX";
    }

    static String fxGeneration(String family, String version) {
        return switch (family) {
            case "ZF1" -> "ZUGFeRD 1.0";
            case "ZF20" -> "ZUGFeRD 2.0";
            default -> "ZUGFeRD 2.x / Factur-X " + (version == null ? "1.0" : version);
        };
    }

    /** Bekannte Namen der Rechnungs-XML zuerst pruefen. */
    static int attachmentRank(String name) {
        String n = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (n.equals("factur-x.xml") || n.equals("zugferd-invoice.xml") || n.equals("xrechnung.xml")) return 0;
        if (n.contains("factur") || n.contains("zugferd") || n.contains("xrechnung")) return 1;
        if (n.endsWith(".xml")) return 2;
        return 3;
    }

    /** Wert einer XMP-Eigenschaft als Element (<p:Name>v</p:Name>) oder Attribut (p:Name="v"). */
    static String xmpValue(String xmp, String prefix, String name) {
        String q = Pattern.quote(prefix + ":" + name);
        Matcher m = Pattern.compile("<" + q + "(?:\\s[^>]*)?>\\s*([^<]*?)\\s*</" + q + "\\s*>").matcher(xmp);
        if (m.find() && !m.group(1).isEmpty()) return m.group(1);
        m = Pattern.compile("\\s" + q + "\\s*=\\s*[\"']([^\"']*)[\"']").matcher(xmp);
        return m.find() ? m.group(1).trim() : null;
    }

    static PDEmbeddedFile embeddedFile(PDComplexFileSpecification fs) {
        PDEmbeddedFile ef = fs.getEmbeddedFileUnicode();
        if (ef == null) ef = fs.getEmbeddedFile();
        if (ef == null) ef = fs.getEmbeddedFileUnix();
        if (ef == null) ef = fs.getEmbeddedFileDos();
        if (ef == null) ef = fs.getEmbeddedFileMac();
        return ef;
    }

    /** Eingebettete Datei; stream dient dazu, doppelt verzeichnete Anhaenge zu erkennen. */
    record Attachment(String name, PDComplexFileSpecification spec, COSBase stream) {}

    /**
     * Eingebettete Dateien aus dem EmbeddedFiles-Namensbaum, aus /AF des Katalogs und aus den
     * Dateianlage-Anmerkungen der Seiten. Namen koennen mehrfach vorkommen. Defekte Teile werden in
     * unreadable vermerkt, die uebrigen Anhaenge trotzdem geliefert.
     */
    static List<Attachment> embeddedFiles(PDDocument doc, List<String> unreadable) {
        List<Attachment> out = new ArrayList<>();
        COSDictionary cat = doc.getDocumentCatalog().getCOSObject();
        try {
            if (cat.getDictionaryObject(COSName.NAMES) instanceof COSDictionary names) {
                COSBase tree = names.getDictionaryObject(COSName.getPDFName("EmbeddedFiles"));
                if (tree instanceof COSDictionary t) collectNames(t, out, unreadable, Collections.newSetFromMap(new IdentityHashMap<>()));
                else if (tree != null) unreadable.add("Anhangsverzeichnis");
            }
        } catch (Exception e) { unreadable.add("Anhangsverzeichnis (" + message(e) + ")"); }
        try {
            if (cat.getDictionaryObject(COSName.getPDFName("AF")) instanceof COSArray arr) {
                for (int i = 0; i < arr.size(); i++)
                    if (arr.getObject(i) instanceof COSDictionary d) addAttachment(d, "(ohne Namen " + (i + 1) + ")", out);
            }
        } catch (Exception e) { unreadable.add("zugeordnete Dateien (" + message(e) + ")"); }
        try {
            for (var page : doc.getPages()) {
                if (!(page.getCOSObject().getDictionaryObject(COSName.ANNOTS) instanceof COSArray annots)) continue;
                for (int i = 0; i < annots.size(); i++) {
                    if (annots.getObject(i) instanceof COSDictionary an
                            && "FileAttachment".equals(an.getNameAsString(COSName.SUBTYPE))
                            && an.getDictionaryObject(COSName.getPDFName("FS")) instanceof COSDictionary d)
                        addAttachment(d, "(Anlage ohne Namen)", out);
                }
            }
        } catch (Exception e) { unreadable.add("Seitenanmerkungen (" + message(e) + ")"); }
        return out;
    }

    /** Anhang aufnehmen, sofern er nicht schon ueber einen anderen Weg verzeichnet ist. */
    static void addAttachment(COSDictionary d, String fallbackName, List<Attachment> out) {
        var fs = new PDComplexFileSpecification(d);
        PDEmbeddedFile ef = embeddedFile(fs);
        COSBase stream = ef == null ? null : ef.getCOSObject();
        for (Attachment a : out)
            if (a.spec().getCOSObject() == d || stream != null && a.stream() == stream) return;
        String n = fs.getFileUnicode() != null ? fs.getFileUnicode() : fs.getFilename() != null ? fs.getFilename() : fallbackName;
        out.add(new Attachment(n, fs, stream));
    }

    /** Namensbaum direkt lesen: PDFBox verwirft bei einem defekten Eintrag alle Eintraege des Knotens. */
    static void collectNames(COSDictionary node, List<Attachment> out, List<String> unreadable, Set<COSBase> seen) {
        if (!seen.add(node)) return;
        if (node.getDictionaryObject(COSName.NAMES) instanceof COSArray names) {
            for (int i = 0; i + 1 < names.size(); i += 2) {
                String key = names.getObject(i) instanceof COSString s ? s.getString() : "Eintrag " + (i / 2 + 1);
                try {
                    if (names.getObject(i + 1) instanceof COSDictionary d) addAttachment(d, key, out);
                    else unreadable.add(key);
                } catch (Exception e) { unreadable.add(key + " (" + message(e) + ")"); }
            }
        }
        if (node.getDictionaryObject(COSName.KIDS) instanceof COSArray kids) {
            for (int i = 0; i < kids.size(); i++) {
                if (kids.getObject(i) instanceof COSDictionary k) collectNames(k, out, unreadable, seen);
                else unreadable.add("Teil des Anhangsverzeichnisses");
            }
        }
    }

    /* ------------------------------ EDIFACT ------------------------------ */

    static final Pattern UNH = Pattern.compile("UNH\\+[^+']*\\+([A-Z]{6}):([A-Z0-9]+):([A-Z0-9]+)(?::([A-Z0-9]+))?(?::([^:+'\\s]+))?");
    static final Pattern BGM = Pattern.compile("BGM\\+([0-9]{1,3})(?:[^+']*)\\+([^+':]*)");

    /** Eine Uebertragung kann mehrere Nachrichten enthalten; massgeblich ist die erste INVOIC. */
    static void classifyEdifact(Row r, byte[] data) {
        String s = new String(data, StandardCharsets.ISO_8859_1);
        r.container = "EDIFACT";
        r.syntax = "UN/EDIFACT";
        List<java.util.regex.MatchResult> messages = UNH.matcher(s).results().toList();
        if (messages.isEmpty()) {
            r.type = "EDIFACT-Datei ohne Nachrichtenkopf (UNH)";
            r.einvoice = "prüfen";
            return;
        }
        int first = -1, invoices = 0;
        Set<String> others = new java.util.TreeSet<>();
        for (int i = 0; i < messages.size(); i++) {
            String msg = messages.get(i).group(1);
            if (!msg.equals("INVOIC")) { others.add(msg); continue; }
            if (first < 0) first = i;
            invoices++;
        }
        if (first < 0) {
            r.type = "EDIFACT " + String.join(", ", others) + " (keine Rechnung)";
            r.einvoice = "nein";
            return;
        }
        var m = messages.get(first);
        String assoc = m.group(5);
        r.type = "EDIFACT INVOIC " + m.group(2) + m.group(3) + (assoc == null ? "" : " (" + assoc + ")");
        r.einvoice = "prüfen";
        r.note = "EDI-Verfahren: gilt als E-Rechnung, wenn die Daten der EN 16931 entsprechen (Absprache mit dem Lieferanten)";
        Matcher b = BGM.matcher(s).region(m.end(), first + 1 < messages.size() ? messages.get(first + 1).start() : s.length());
        if (b.find()) { r.docType = docTypeLabel(b.group(1)); r.number = b.group(2); }
        if (invoices > 1) addNote(r, invoices + " Rechnungen in einer Datei");
        if (!others.isEmpty()) addNote(r, "enthält auch andere Nachrichten: " + String.join(", ", others));
    }

    /* ------------------------------ Ausgabe ------------------------------ */

    static void printTable(PrintStream o, List<Row> rows) {
        String lastFolder = null;
        for (Row r : rows) {
            if (!r.folder.equals(lastFolder)) {
                o.println();
                o.println(r.folder);
                lastFolder = r.folder;
            }
            o.println("  " + r.file);
            o.println("      Typ: " + r.type + (r.docType.isEmpty() ? "" : "  ·  " + r.docType));
            if (!r.note.isEmpty()) o.println("      Hinweis: " + r.note);
        }
        o.println();
    }

    static void printSummary(PrintStream o, List<Row> rows) {
        Map<String, Integer> byType = new TreeMap<>();
        Map<String, Integer> byE = new LinkedHashMap<>();
        for (String k : List.of("ja", "nein", "prüfen")) byE.put(k, 0);
        for (Row r : rows) {
            byType.merge(r.type, 1, Integer::sum);
            byE.merge(r.einvoice.isEmpty() ? "prüfen" : r.einvoice, 1, Integer::sum);
        }
        o.println("Zusammenfassung (" + rows.size() + " Dokumente)");
        o.println("  E-Rechnung nach EN 16931:  ja " + byE.get("ja") + "  ·  nein " + byE.get("nein") + "  ·  prüfen " + byE.get("prüfen"));
        o.println();
        byType.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .forEach(e -> o.printf("  %6d  %s%n", e.getValue(), e.getKey()));
    }

    /**
     * CSV schreiben. Geht das nicht (Datei noch in Excel offen, kein Schreibrecht), wird auf einen
     * Namen mit Zeitstempel und danach auf den Temp-Ordner ausgewichen. Ergebnis: geschriebene Datei
     * oder null.
     */
    static Path saveCsv(Path csv, List<Row> rows) {
        String stamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss"));
        String name = csv.getFileName() == null ? "erechnungstyp" : csv.getFileName().toString().replaceFirst("(?i)\\.csv$", "");
        String alt = name + "_" + stamp + ".csv";
        for (Path target : List.of(csv, csv.resolveSibling(alt), Paths.get(System.getProperty("java.io.tmpdir")).toAbsolutePath().resolve(alt))) {
            try {
                if (target.getParent() != null) Files.createDirectories(target.getParent());
                writeCsv(target, rows);
                return target;
            } catch (IOException e) {
                System.err.println("CSV-Liste nicht geschrieben: " + target + " (noch in Excel geöffnet oder kein Schreibrecht? " + message(e) + ")");
            }
        }
        return null;
    }

    static void writeCsv(Path csv, List<Row> rows) throws IOException {
        StringBuilder sb = new StringBuilder("\uFEFF"); // BOM, damit Excel UTF-8 erkennt
        sb.append(String.join(";", "Windows-Pfad", "Dateiname", "E-Rechnungstyp", "E-Rechnung nach EN 16931",
                "Dokumentart (BT-3)", "Rechnungsnummer (BT-1)", "Syntax", "Container", "Spezifikationskennung (BT-24)",
                "Hinweis", "Vollständiger Pfad")).append("\r\n");
        for (Row r : rows) {
            sb.append(String.join(";", csvCell(r.folder), csvCell(r.file), csvCell(r.type), csvCell(r.einvoice),
                    csvCell(r.docType), csvNumber(r.number), csvCell(r.syntax), csvCell(r.container), csvCell(r.specId),
                    csvCell(r.note), csvCell(r.fullPath()))).append("\r\n");
        }
        Files.write(csv, sb.toString().getBytes(StandardCharsets.UTF_8));
    }

    /** Was Excel beim Oeffnen einer CSV als Zahl, Datum oder Wahrheitswert deuten kann. */
    static final Pattern EXCEL_CONVERTS = Pattern.compile(
            "[\\d.,+-].*|(?:jan|feb|m[aä]r|apr|ma[iy]|jun|jul|aug|sep|o[kc]t|nov|de[zc])\\p{L}*[\\s./-]*\\d.*|wahr|falsch|true|false",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.DOTALL);

    /** Rechnungsnummer: als ="..." schreiben, wenn Excel sie sonst umwandelt (2026-01 -> Jan 26, 00123 -> 123). */
    static String csvNumber(String v) {
        // Textkonstanten in Excel-Formeln duerfen hoechstens 255 Zeichen haben
        if (v == null || v.length() > 255 || !EXCEL_CONVERTS.matcher(v).matches()) return csvCell(v);
        String formula = "=\"" + v.replaceAll("\\s+", " ").replace("\"", "\"\"") + "\"";
        return "\"" + formula.replace("\"", "\"\"") + "\"";
    }

    static String csvCell(String v) {
        if (v == null) return "";
        // Formel-Einschleusung in Excel verhindern
        if (!v.isEmpty() && "=+-@".indexOf(v.charAt(0)) >= 0) v = "'" + v;
        if (v.contains(";") || v.contains("\"") || v.contains("\n") || v.contains("\r")) return "\"" + v.replace("\"", "\"\"") + "\"";
        return v;
    }

    /* ------------------------------ Hilfen ------------------------------- */

    static String nz(String s) { return s == null ? "" : s; }

    static String join(String a, String b) {
        if (a == null || a.isEmpty()) return b;
        if (b == null || b.isEmpty()) return a;
        return a + "; " + b;
    }

    static void addNote(Row r, String n) { r.note = nz(join(r.note, n)); }
}
