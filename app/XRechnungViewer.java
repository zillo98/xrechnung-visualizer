import com.sun.net.httpserver.*;
import de.kosit.validationtool.api.Check;
import de.kosit.validationtool.api.Configuration;
import de.kosit.validationtool.api.InputFactory;
import de.kosit.validationtool.api.Result;
import de.kosit.validationtool.impl.DefaultCheck;
import de.kosit.validationtool.impl.xml.ProcessorProvider;
import net.sf.saxon.s9api.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.*;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentCatalog;
import org.apache.pdfbox.pdmodel.PDDocumentNameDictionary;
import org.apache.pdfbox.pdmodel.PDEmbeddedFilesNameTreeNode;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDMetadata;
import org.apache.pdfbox.pdmodel.common.filespecification.PDComplexFileSpecification;
import org.apache.pdfbox.pdmodel.common.filespecification.PDEmbeddedFile;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.graphics.PDXObject;
import org.apache.pdfbox.pdmodel.graphics.form.PDFormXObject;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionJavaScript;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionLaunch;
import org.w3c.dom.*;
import javax.xml.parsers.*;
import javax.xml.transform.*;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import javax.xml.transform.stream.StreamSource;
import java.io.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Executors;

/**
 * XRechnung Viewer – lokaler Webserver.
 * Nutzt ausschließlich offizielle KoSIT-Komponenten:
 *  - xrechnung-visualization (XSLT) fuer die Darstellung
 *  - KoSIT-Validator + XRechnung-Pruefkonfiguration 3.0.2 fuer die Pruefung
 */
public class XRechnungViewer {

    static final String NS_XR = "urn:ce.eu:en16931:2017:xoev-de:kosit:standard:xrechnung-1";
    static final String NS_HTML = "http://www.w3.org/1999/xhtml";

    static Path home, xslDir, confDir, webDir, samplesDir;
    /** Beispielrechnungen auf der Startseite anbieten (Standard aus; build.bat --mit-beispielen schaltet ein). */
    static boolean showSamples = false;
    static Processor saxon;
    /** KoSIT-Validator, einmal geladen und im selben Prozess genutzt (thread-safe); null, wenn das Laden scheiterte. */
    static Check validator;
    static String validatorLoadError;
    /**
     * Eigene Threads fuer die Validierung, damit eine haengende Pruefung per Zeitlimit
     * abgebrochen werden kann und nicht den HTTP-Thread blockiert. Begrenzt, damit
     * steckengebliebene Pruefungen nicht beliebig viel CPU binden.
     */
    static final int CORES = Runtime.getRuntime().availableProcessors();
    /** Gleichzeitige Pruefungen: nach Kernzahl, damit die Stapelpruefung den Rechner auslastet. */
    static final int VALIDATION_THREADS = Math.max(4, CORES);
    static final java.util.concurrent.ExecutorService VALIDATION_POOL = Executors.newFixedThreadPool(VALIDATION_THREADS, r -> {
        Thread t = new Thread(r, "validation");
        t.setDaemon(true);
        return t;
    });
    static final int VALIDATION_TIMEOUT_S = Integer.getInteger("validation.timeout", 120);
    static XsltExecutable xCii, xUblInv, xUblCn, xHtml;
    static final int PORT = Integer.getInteger("port", 8127);
    /** Erlaubte Host-Header: schuetzt vor DNS-Rebinding (fremde Domain, die auf 127.0.0.1 zeigt). */
    static final Set<String> ALLOWED_HOSTS = Set.of("127.0.0.1:" + PORT, "localhost:" + PORT);
    /**
     * Pflicht-Header fuer Uploads. Fremde Webseiten koennen ihn nur mit CORS-Preflight senden,
     * den dieser Server nie erlaubt – damit sind Cross-Site-Uploads blockiert.
     */
    static final String UPLOAD_HEADER = "X-Requested-With", UPLOAD_HEADER_VALUE = "XRechnungViewer";

    /** Zwischenspeicher fuer Anhaenge (BG-24): Analyse-ID -> Dateien. */
    record Att(byte[] data, String mime, String filename) {}
    static final Map<String, List<Att>> ATT_CACHE = Collections.synchronizedMap(
            new LinkedHashMap<>(16, 0.75f, true) {
                @Override protected boolean removeEldestEntry(Map.Entry<String, List<Att>> e) { return size() > 40; }
            });

    public static void main(String[] args) throws Exception {
        home = Paths.get(System.getProperty("app.home", ".")).toAbsolutePath().normalize();
        xslDir = home.resolve("vendor/visualization/xrechnung-visualization-v2026-12-03/src/xsl");
        confDir = home.resolve("vendor/config");
        webDir = home.resolve("web");
        samplesDir = home.resolve("samples");
        showSamples = "true".equalsIgnoreCase(setting("samples", "false"));

        // KoSIT-Validator mit der XRechnung-Pruefkonfiguration laden (wie die CLI:
        // gehaerteter Saxon-Processor, Aufloesung nur innerhalb von vendor/config)
        // Scheitert das, laeuft die App ohne Pruefung weiter (Visualisierung bleibt nutzbar).
        try {
            Processor validatorProcessor = ProcessorProvider.getProcessor();
            Configuration valConf = Configuration.load(
                    confDir.resolve("scenarios.xml").toUri(), confDir.toUri()).build(validatorProcessor);
            validator = new DefaultCheck(validatorProcessor, valConf);
        } catch (Throwable t) {
            validatorLoadError = t.toString();
            System.err.println("WARNUNG: Validator konnte nicht geladen werden - Pruefung deaktiviert: " + t);
        }

        saxon = new Processor(false);
        XsltCompiler c = saxon.newXsltCompiler();
        xCii = c.compile(new StreamSource(xslDir.resolve("cii-xr.xsl").toFile()));
        xUblInv = c.compile(new StreamSource(xslDir.resolve("ubl-invoice-xr.xsl").toFile()));
        xUblCn = c.compile(new StreamSource(xslDir.resolve("ubl-creditnote-xr.xsl").toFile()));
        xHtml = c.compile(new StreamSource(xslDir.resolve("xrechnung-html.xsl").toFile()));

        HttpServer srv = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
        // HTTP-Threads: einer je Pruefung plus Reserve fuer Seiten und Anhaenge
        srv.setExecutor(Executors.newFixedThreadPool(VALIDATION_THREADS + 4));
        srv.createContext("/", XRechnungViewer::handle);
        srv.start();
        System.out.println("XRechnung Viewer laeuft: http://127.0.0.1:" + PORT);
        // optionaler Auto-Open via Flag
        if (System.getProperty("open") != null) {
            try { new ProcessBuilder("cmd", "/c", "start", "", "http://127.0.0.1:" + PORT).start(); } catch (Exception ignored) {}
        }
    }

    /* ------------------------------- HTTP ------------------------------- */

    static void handle(HttpExchange ex) {
        try {
            String host = ex.getRequestHeaders().getFirst("Host");
            if (host == null || !ALLOWED_HOSTS.contains(host.toLowerCase(Locale.ROOT))) {
                send(ex, 403, "text/plain; charset=utf-8", "Unzulaessiger Host");
                return;
            }
            String path = ex.getRequestURI().getPath();
            if (path.startsWith("/api/")) { api(ex, path); return; }
            if (path.equals("/") || path.isEmpty()) path = "/index.html";
            Path f = webDir.resolve(path.substring(1)).normalize();
            if (!f.startsWith(webDir) || !Files.isRegularFile(f)) { send(ex, 404, "text/plain", "Not found"); return; }
            String ct = f.toString().endsWith(".css") ? "text/css; charset=utf-8"
                    : f.toString().endsWith(".js") ? "application/javascript; charset=utf-8"
                    : "text/html; charset=utf-8";
            send(ex, 200, ct, Files.readAllBytes(f));
        } catch (Exception e) {
            try { sendJson(ex, 500, err(e.toString())); } catch (Exception ignored) {}
        } finally { ex.close(); }
    }

    static void api(HttpExchange ex, String path) throws Exception {
        switch (path) {
            case "/api/samples" -> sendJson(ex, 200, samples());
            case "/api/sample" -> {
                if (!showSamples) { sendJson(ex, 404, err("Beispiele sind deaktiviert")); return; }
                String id = q(ex, "id");
                Path f = samplesDir.resolve(id == null ? "" : id).normalize();
                if (!f.startsWith(samplesDir) || !Files.isRegularFile(f)) { sendJson(ex, 404, err("Sample nicht gefunden")); return; }
                send(ex, 200, "application/xml; charset=utf-8", Files.readAllBytes(f));
            }
            case "/api/analyze" -> analyze(ex);
            case "/api/attachment" -> attachment(ex);
            case "/api/reject-list" -> rejectList(ex);
            default -> sendJson(ex, 404, err("Unbekannter Endpunkt"));
        }
    }

    /**
     * Liste der Zurueckweisungsgruende (Fehlercodes, die eine Rechnung zurueckweisbar machen).
     * Die Oberflaeche pflegt und wertet sie aus; der Server bewahrt sie nur als Datei im
     * Projektordner auf, damit sie fuer jeden Browser gilt und sich weitergeben laesst.
     * GET liefert die Datei (204 = noch keine eigene Liste, die Oberflaeche nimmt die Standardliste),
     * PUT ersetzt sie, DELETE entfernt sie (zurueck zur Standardliste).
     */
    static final Object REJECT_LOCK = new Object();
    static final int REJECT_MAX_BYTES = 512 * 1024;

    static void rejectList(HttpExchange ex) throws Exception {
        Path f = home.resolve("einstellungen/zurueckweisungsgruende.json");
        String method = ex.getRequestMethod();
        if ("GET".equals(method)) {
            byte[] data;
            synchronized (REJECT_LOCK) { data = Files.isRegularFile(f) ? Files.readAllBytes(f) : null; }
            // 204 statt 404: der Normalfall "keine eigene Liste" soll im Browser nicht als Fehler erscheinen
            if (data == null) { ex.getResponseHeaders().set("Cache-Control", "no-store"); ex.sendResponseHeaders(204, -1); }
            else send(ex, 200, "application/json; charset=utf-8", data);
            return;
        }
        if (!"PUT".equals(method) && !"DELETE".equals(method)) { sendJson(ex, 405, err("GET, PUT oder DELETE erwartet")); return; }
        if (!UPLOAD_HEADER_VALUE.equals(ex.getRequestHeaders().getFirst(UPLOAD_HEADER))) {
            sendJson(ex, 403, err("Ändern nur über die Oberfläche des XRechnung Viewers erlaubt."));
            return;
        }
        if ("DELETE".equals(method)) {
            synchronized (REJECT_LOCK) { Files.deleteIfExists(f); }
            sendJson(ex, 200, Map.of("ok", true));
            return;
        }
        byte[] body = ex.getRequestBody().readNBytes(REJECT_MAX_BYTES + 1);
        if (body.length > REJECT_MAX_BYTES) { sendJson(ex, 413, err("Liste größer als 512 KB")); return; }
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(body)).toString().strip();
        } catch (java.nio.charset.CharacterCodingException e) {
            sendJson(ex, 400, err("Liste ist kein gültiges UTF-8"));
            return;
        }
        // Inhalt prueft und deutet die Oberflaeche; hier nur grob: ein JSON-Objekt als Text
        if (!text.startsWith("{") || !text.endsWith("}")) { sendJson(ex, 400, err("JSON-Objekt erwartet")); return; }
        synchronized (REJECT_LOCK) {
            Files.createDirectories(f.getParent());
            Path tmp = f.resolveSibling(f.getFileName() + ".tmp");
            Files.writeString(tmp, text + "\n", StandardCharsets.UTF_8);
            // erst vollstaendig schreiben, dann ersetzen: kein halber Stand bei einem Abbruch
            Files.move(tmp, f, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
        sendJson(ex, 200, Map.of("ok", true));
    }

    static void analyze(HttpExchange ex) throws Exception {
        if (!"POST".equals(ex.getRequestMethod())) { sendJson(ex, 405, err("POST erwartet")); return; }
        if (!UPLOAD_HEADER_VALUE.equals(ex.getRequestHeaders().getFirst(UPLOAD_HEADER))) {
            sendJson(ex, 403, err("Upload nur über die Oberfläche des XRechnung Viewers erlaubt."));
            return;
        }
        int max = 20 * 1024 * 1024;
        byte[] raw = ex.getRequestBody().readNBytes(max + 1);
        // nicht stillschweigend abschneiden: ein gekuerztes ZUGFeRD-PDF sahe sonst wie ein PDF ohne XML aus
        if (raw.length > max) { sendJson(ex, 413, err("Datei größer als 20 MB")); return; }
        String name = q(ex, "name");
        if (name == null || name.isBlank()) name = "rechnung.xml";
        // mode=batch: nur was die Stapelliste braucht (ohne Darstellung, Quelltext, Anhaenge)
        boolean lite = "batch".equals(q(ex, "mode"));
        long t0 = System.currentTimeMillis();
        try {
            Map<String, Object> res = process(raw, name, lite);
            res.put("ms", System.currentTimeMillis() - t0);
            sendJson(ex, 200, res);
        } catch (IllegalArgumentException e) {
            sendJson(ex, 400, err(e.getMessage()));
        } catch (org.xml.sax.SAXParseException e) {
            sendJson(ex, 400, err("XML ist nicht wohlgeformt (Zeile " + e.getLineNumber()
                    + ", Spalte " + e.getColumnNumber() + "): " + e.getMessage()));
        } catch (Exception | StackOverflowError | OutOfMemoryError e) {
            // auch Errors abfangen: sonst wird die Verbindung ohne Antwort geschlossen
            StringWriter sw = new StringWriter(); e.printStackTrace(new PrintWriter(sw));
            sendJson(ex, 500, err("Verarbeitung fehlgeschlagen: " + (e.getMessage() != null ? e.getMessage() : e.toString()) + "\n" + shortTrace(sw.toString())));
        }
    }

    /* ----------------------------- Pipeline ----------------------------- */

    static Map<String, Object> process(byte[] original, String name, boolean lite) throws Exception {
        if (!isPdf(original)) return analyzeXml(original, name, original.length, null, lite);
        // PDF einmal laden: fuer die eingebettete XML und fuer die Container-Pruefung
        PDDocument pdf;
        try { pdf = Loader.loadPDF(original); }
        catch (org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException e) {
            throw new IllegalArgumentException("Das PDF ist mit einem Kennwort geschützt und kann nicht geöffnet werden.");
        } catch (IOException e) {
            throw new IllegalArgumentException("Das PDF konnte nicht gelesen werden (beschädigt oder kein gültiges PDF).");
        }
        try (pdf) {
            Embedded att;
            // beschaedigter Namensbaum oder Anhang-Stream: wie "keine XML" behandeln, nicht als 500
            try { att = findInvoiceAttachment(pdf); } catch (Exception e) { att = null; }
            // Reines PDF ohne Rechnungs-XML: anzeigen, aber als "keine E-Rechnung" kennzeichnen.
            // (Ein PDF mit einer .xml, die keine Rechnung ist, laeuft bewusst weiter in die
            // Formatpruefung und meldet "Unbekanntes Format" – das deutet auf ein kaputtes ZUGFeRD hin.)
            if (att == null) return plainPdf(pdf, name, original.length, lite);
            Map<String, Object> out = analyzeXml(att.data(), name, original.length, att.name(), lite);
            @SuppressWarnings("unchecked")
            Map<String, Object> hdr = (Map<String, Object>) ((Map<String, Object>) out.get("model")).get("header");
            out.put("pdfCheck", pdfChecks(pdf, att, (String) hdr.get("specId")));
            return out;
        }
    }

    /**
     * Ergebnis fuer ein PDF ohne eingebettete Rechnungs-XML: keine Pruefung moeglich, nur
     * Eckdaten des Dokuments. Die Oberflaeche zeigt das PDF selbst (aus der lokalen Datei) an.
     */
    static Map<String, Object> plainPdf(PDDocument pdf, String name, int sizeBytes, boolean lite) {
        Map<String, Object> info = new LinkedHashMap<>();
        try { info.put("pages", pdf.getNumberOfPages()); } catch (Exception ignored) {}
        info.put("version", String.valueOf(pdf.getVersion()));
        try {
            var di = pdf.getDocumentInformation();
            putIfText(info, "title", di.getTitle());
            putIfText(info, "author", di.getAuthor());
            putIfText(info, "creator", di.getCreator());
            putIfText(info, "producer", di.getProducer());
            if (di.getCreationDate() != null) info.put("created", di.getCreationDate().toInstant().toString());
        } catch (Exception ignored) {}
        try {
            PDMetadata md = pdf.getDocumentCatalog().getMetadata();
            Document xmp = md == null ? null : parseXml(md.toByteArray());
            String part = xmp == null ? null : xmpProp(xmp, NS_PDFAID, "part");
            String conf = xmp == null ? null : xmpProp(xmp, NS_PDFAID, "conformance");
            if (part != null) info.put("pdfa", "PDF/A-" + part + (conf == null ? "" : conf.toLowerCase(Locale.ROOT)));
        } catch (Exception ignored) {}
        try {
            List<String> files = new ArrayList<>(embeddedFiles(pdf).keySet());
            files.removeIf(Objects::isNull);
            if (!files.isEmpty()) info.put("embeddedFiles", files);
        } catch (Exception ignored) {}
        // Textebene auf den ersten Seiten: ohne Text ist das PDF vermutlich ein Scan
        // (in der Stapelpruefung nicht noetig, die Textextraktion ist vergleichsweise teuer)
        if (!lite) try {
            var ts = new org.apache.pdfbox.text.PDFTextStripper();
            ts.setStartPage(1);
            ts.setEndPage(Math.min(3, pdf.getNumberOfPages()));
            info.put("hasText", !ts.getText(pdf).isBlank());
        } catch (Exception | StackOverflowError ignored) {}

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("kind", "pdf");
        out.put("eInvoice", false);
        out.put("format", "PDF (ohne Rechnungsdaten)");
        out.put("container", "PDF");
        out.put("fileName", name);
        out.put("sizeBytes", sizeBytes);
        out.put("pdfInfo", info);
        return out;
    }

    static void putIfText(Map<String, Object> m, String k, String v) {
        if (v != null && !v.isBlank()) m.put(k, v.trim());
    }

    /**
     * lite (Stapelpruefung): ohne offizielle HTML-Darstellung, Quelltext und Anhang-Zwischenspeicher,
     * das Modell nur mit den Angaben fuer die Liste. Pruefung, Meldungen und Pruefbericht bleiben.
     */
    static Map<String, Object> analyzeXml(byte[] raw, String name, int sizeBytes, String embeddedName, boolean lite) throws Exception {
        String container = embeddedName == null ? "XML" : "PDF (ZUGFeRD/Factur-X)";
        Document src = parseXml(raw);
        Element root = src.getDocumentElement();
        String ns = root.getNamespaceURI() == null ? "" : root.getNamespaceURI();
        String ln = root.getLocalName();

        XsltExecutable stage1;
        String format;
        if ("urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100".equals(ns)) {
            stage1 = xCii; format = "CII (UN/CEFACT)";
        } else if ("urn:oasis:names:specification:ubl:schema:xsd:Invoice-2".equals(ns)) {
            stage1 = xUblInv; format = "UBL Invoice";
        } else if ("urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2".equals(ns)) {
            stage1 = xUblCn; format = "UBL CreditNote";
        } else {
            throw new IllegalArgumentException("Unbekanntes Format: <" + ln + "> (Namespace " + ns
                    + "). Erwartet: XRechnung als CII (CrossIndustryInvoice) oder UBL (Invoice/CreditNote).");
        }

        // Stufe 1: Quelldokument -> semantisches Modell (KoSIT-XSLT)
        String semanticXml = transformToXml(stage1, new DOMSource(src), Map.of());
        Document sem = parseXml(semanticXml.getBytes(StandardCharsets.UTF_8));
        Element invoice = sem.getDocumentElement();

        // Stufe 2: semantisches Modell -> offizielles HTML (KoSIT-XSLT)
        String officialHtml = null;
        if (!lite) {
            Map<QName, XdmValue> htmlParams = new HashMap<>();
            htmlParams.put(new QName("lang"), new XdmAtomicValue("de"));
            officialHtml = transformToString(xHtml, new DOMSource(sem), htmlParams);
        }

        // Validierung gegen offizielle XRechnung-Pruefkonfiguration
        Map<String, Object> validation = validate(raw, name);
        addLineNumbers(raw, validation);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("format", format);
        out.put("container", container);
        if (embeddedName != null) out.put("embeddedName", embeddedName);
        out.put("fileName", name);
        out.put("sizeBytes", sizeBytes);
        if (!lite) out.put("sourceXml", new String(raw, StandardCharsets.UTF_8));
        out.put("validation", validation);
        if (!lite) out.put("officialHtml", officialHtml);

        List<Att> atts = new ArrayList<>();
        Map<String, Object> modelMap = model(invoice, atts, src);
        if (lite) {
            validation.remove("steps");
            out.put("model", listModel(modelMap));
            return out;
        }
        String analysisId = UUID.randomUUID().toString();
        if (!atts.isEmpty()) ATT_CACHE.put(analysisId, atts);
        out.put("analysisId", analysisId);
        out.put("model", modelMap);
        return out;
    }

    /** Auszug aus dem Modell fuer die Stapelliste: Kopf, Summen und die Namen/USt-IdNr. der Parteien. */
    @SuppressWarnings("unchecked")
    static Map<String, Object> listModel(Map<String, Object> m) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("header", m.get("header"));
        out.put("totals", m.get("totals"));
        for (String role : List.of("seller", "buyer")) {
            if (!(m.get(role) instanceof Map<?, ?> p)) continue;
            Map<String, Object> q = new LinkedHashMap<>();
            q.put("name", p.get("name"));
            q.put("vatId", p.get("vatId"));
            out.put(role, q);
        }
        return out;
    }

    /* ------------------------- Zeilen zu Meldungen ---------------------- */

    /** XSD-Meldungen des Validators nennen die Stelle als "Zeile: 15 Spalte: 50". */
    static final java.util.regex.Pattern XSD_POS = java.util.regex.Pattern.compile("Zeile:\\s*(\\d+)\\s*Spalte:\\s*(\\d+)");
    /**
     * Schematron-Pfade haben die Form /Q{ns}Name[1]/Q{ns}Name[2]/@attr. Nur genau diese Form wird
     * ausgewertet; der Pfad enthaelt Namespaces aus der (fremden) Rechnung und darf daher nichts
     * anderes als Schritte mit Positionsangabe enthalten (keine Funktionen wie doc()).
     */
    static final java.util.regex.Pattern SCH_PATH = java.util.regex.Pattern.compile(
            "(?:/(?:@?(?:Q\\{[^{}'\"()]*\\})?[A-Za-z_][\\w.\\-]*(?:\\[\\d+\\])?|text\\(\\)(?:\\[\\d+\\])?))+");
    /**
     * Aeltere Schematron-Skelette (z. B. die Factur-X-Regeln) schreiben Schritte als
     * *:Name[namespace-uri()='ns'][1]; das wird vor der Pruefung in die Form Q{ns}Name[1] gebracht.
     */
    static final java.util.regex.Pattern OLD_STEP = java.util.regex.Pattern.compile(
            "\\*:([A-Za-z_][\\w.\\-]*)\\[namespace-uri\\(\\)='([^{}'\"()]*)'\\]");

    /**
     * Ergaenzt jede Pruefmeldung um die Zeile im Quelldokument ("line"), damit die Oberflaeche
     * an die Stelle im XML-Quelltext springen kann. Fehler hier sind unkritisch: die Meldung
     * bleibt dann ohne Zeilenangabe.
     */
    static void addLineNumbers(byte[] raw, Map<String, Object> validation) {
        Object o = validation.get("messages");
        if (!(o instanceof List<?> msgs) || msgs.isEmpty()) return;
        XdmNode doc = null;
        XPathCompiler xc = null;
        for (Object mo : msgs) {
            if (!(mo instanceof Map<?, ?> raw0)) continue;
            @SuppressWarnings("unchecked") Map<String, Object> m = (Map<String, Object>) raw0;
            String path = (String) m.get("path");
            if (path == null || path.isBlank()) continue;
            var xm = XSD_POS.matcher(path);
            if (xm.find()) {
                m.put("line", Integer.parseInt(xm.group(1)));
                m.put("column", Integer.parseInt(xm.group(2)));
                continue;
            }
            path = OLD_STEP.matcher(path).replaceAll("Q{$2}$1");
            if (!SCH_PATH.matcher(path).matches()) continue;
            try {
                if (doc == null) {
                    // raw wurde bereits mit parseXml (ohne DOCTYPE) erfolgreich gelesen
                    net.sf.saxon.s9api.DocumentBuilder db = saxon.newDocumentBuilder();
                    db.setLineNumbering(true);
                    doc = db.build(new StreamSource(new ByteArrayInputStream(raw)));
                    xc = saxon.newXPathCompiler();
                }
                XdmItem it = xc.evaluateSingle(path, doc);
                if (!(it instanceof XdmNode n)) continue;
                if (n.getNodeKind() == XdmNodeKind.ATTRIBUTE || n.getNodeKind() == XdmNodeKind.TEXT) n = n.getParent();
                if (n != null && n.getLineNumber() > 0) m.put("line", n.getLineNumber());
            } catch (Exception | StackOverflowError ignored) {
                // Pfad nicht aufloesbar: Meldung ohne Zeile anzeigen
            }
        }
    }

    /** Liefert einen Anhang (BG-24) aus dem Zwischenspeicher. */
    static void attachment(HttpExchange ex) throws IOException {
        String id = q(ex, "id");
        int idx = num(q(ex, "i"));
        List<Att> list = id == null ? null : ATT_CACHE.get(id);
        if (list == null || idx < 0 || idx >= list.size()) {
            send(ex, 404, "text/plain; charset=utf-8", "Anhang nicht gefunden oder abgelaufen.");
            return;
        }
        Att a = list.get(idx);
        // MIME-Typ stammt aus der (fremden) Rechnung: nur harmlose Typen inline anzeigen,
        // alles andere (HTML, SVG, XML, ...) als Download – sonst liefe z.B. ein HTML-Anhang
        // mit Skript im Ursprung der App (127.0.0.1:8127).
        String mime = normalizeMime(a.mime());
        boolean inline = INLINE_ATTACHMENT_TYPES.contains(mime);
        String fn = (a.filename() == null || a.filename().isBlank()) ? ("anhang-" + idx) : a.filename();
        String safe = fn.replaceAll("[\\r\\n\"]", "_");
        String disp = (inline ? "inline" : "attachment") + "; filename=\"" + safe + "\"; filename*=UTF-8''"
                + java.net.URLEncoder.encode(fn, StandardCharsets.UTF_8).replace("+", "%20");
        Headers h = ex.getResponseHeaders();
        h.set("Content-Disposition", disp);
        // Eigener, skriptloser Ursprung; ausgenommen PDF, weil Browser den PDF-Viewer
        // in sandboxed Dokumenten blockieren (PDF-Viewer laeuft ohnehin isoliert).
        if (!"application/pdf".equals(mime)) h.set("Content-Security-Policy", "sandbox");
        send(ex, 200, inline ? mime : "application/octet-stream", a.data());
    }

    /** Anhangtypen, die der Browser direkt anzeigen darf (XRechnung erlaubt u.a. PDF, PNG, JPEG, CSV). */
    static final Set<String> INLINE_ATTACHMENT_TYPES = Set.of(
            "application/pdf", "image/png", "image/jpeg", "image/gif", "text/plain", "text/csv");

    /** Gaengige nicht-kanonische MIME-Typen aus der Praxis. */
    static final Map<String, String> MIME_ALIASES = Map.of(
            "image/jpg", "image/jpeg", "image/pjpeg", "image/jpeg", "image/x-png", "image/png");

    /** MIME-Typ ohne Parameter, klein geschrieben, Aliase auf den kanonischen Typ abgebildet. */
    static String normalizeMime(String mime) {
        String m = mime == null ? "" : mime.split(";")[0].trim().toLowerCase(Locale.ROOT);
        return MIME_ALIASES.getOrDefault(m, m);
    }

    /** Eingebettete Rechnungs-XML eines ZUGFeRD-/Factur-X-PDFs. */
    record Embedded(String name, PDComplexFileSpecification spec, byte[] data) {}

    static boolean isPdf(byte[] b) {
        return b.length > 4 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F';
    }

    /** Fuer die Beispielliste: PDF laden und die Rechnungs-XML lesen (null, wenn keine da ist). */
    static Embedded extractPdfAttachment(byte[] pdf) {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return findInvoiceAttachment(doc);
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Sucht die eingebettete Rechnungs-XML in einem ZUGFeRD-/Factur-X-PDF (PDF/A-3).
     * Bevorzugt Dateianhaenge mit ZUGFeRD-/factur-x-/XRechnung-Namen, sonst die erste .xml.
     */
    static Embedded findInvoiceAttachment(PDDocument doc) throws IOException {
        Map.Entry<String, PDComplexFileSpecification> pick = null;
        for (var e : embeddedFiles(doc).entrySet()) {
            String k = e.getKey() == null ? "" : e.getKey().toLowerCase(Locale.ROOT);
            if (!k.endsWith(".xml")) continue;
            if (k.contains("zugferd") || k.contains("factur-x") || k.contains("xrechnung") || k.contains("order-x")) { pick = e; break; }
            if (pick == null) pick = e;
        }
        if (pick == null) return null;
        PDEmbeddedFile ef = embeddedFile(pick.getValue());
        return ef == null ? null : new Embedded(pick.getKey(), pick.getValue(), ef.toByteArray());
    }

    /** Eingebettete Datei aus /EF: /F, sonst /UF oder die plattformspezifischen Eintraege. */
    static PDEmbeddedFile embeddedFile(PDComplexFileSpecification fs) {
        PDEmbeddedFile ef = fs.getEmbeddedFile();
        if (ef == null) ef = fs.getEmbeddedFileUnicode();
        if (ef == null) ef = fs.getEmbeddedFileUnix();
        if (ef == null) ef = fs.getEmbeddedFileDos();
        if (ef == null) ef = fs.getEmbeddedFileMac();
        return ef;
    }

    /** Alle eingebetteten Dateien (EmbeddedFiles-Namensbaum, auch mit Unterknoten /Kids). */
    static Map<String, PDComplexFileSpecification> embeddedFiles(PDDocument doc) throws IOException {
        Map<String, PDComplexFileSpecification> out = new LinkedHashMap<>();
        PDDocumentNameDictionary names = new PDDocumentNameDictionary(doc.getDocumentCatalog());
        PDEmbeddedFilesNameTreeNode tree = names.getEmbeddedFiles();
        if (tree != null) collectNames(tree, out, 0);
        return out;
    }

    static void collectNames(org.apache.pdfbox.pdmodel.common.PDNameTreeNode<PDComplexFileSpecification> node,
                             Map<String, PDComplexFileSpecification> out, int depth) throws IOException {
        if (depth > 20) return; // Schutz vor zyklischen Baeumen
        Map<String, PDComplexFileSpecification> m = node.getNames();
        if (m != null) m.forEach((k, v) -> { if (v != null) out.putIfAbsent(k, v); });
        var kids = node.getKids();
        if (kids != null) for (var k : kids) collectNames(k, out, depth + 1);
    }

    /* ------------------------------ Profil ------------------------------ */

    /**
     * Profil der Rechnung aus der Spezifikationskennung (BT-24). key ist zugleich die Schreibweise
     * des XMP-ConformanceLevel (ohne Leer-/Sonderzeichen); die Oberflaeche erklaert Profile ohne
     * Pruefszenario anhand von key.
     */
    record Profile(String key, String name) {}

    static final java.util.regex.Pattern FX_LEVEL = java.util.regex.Pattern.compile("[12]p0:(minimum|basicwl|basic|extended)\\b");

    static Profile profileOf(String specId) {
        if (specId == null || specId.isBlank()) return new Profile("NONE", "keine Angabe");
        String s = specId.trim().toLowerCase(Locale.ROOT);
        if (s.equals("urn:cen.eu:en16931:2017")) return new Profile("EN16931", "EN 16931 (bei ZUGFeRD: Profil EN 16931 / COMFORT)");
        if (s.contains("xrechnung:cvd")) return new Profile("XRECHNUNG", "XRechnung 3.0 CVD");
        if (s.contains("xrechnung_3.0") && s.contains("extension")) return new Profile("XRECHNUNG", "XRechnung 3.0 Extension");
        if (s.contains("xrechnung_3.0")) return new Profile("XRECHNUNG", "XRechnung 3.0");
        if (s.contains("xrechnung")) return new Profile("XRECHNUNG_ALT", "XRechnung (ältere Version)");
        var m = FX_LEVEL.matcher(s);
        if (m.find()) {
            String key = m.group(1).toUpperCase(Locale.ROOT);
            return new Profile(key, "ZUGFeRD/Factur-X " + (key.equals("BASICWL") ? "BASIC WL" : key));
        }
        if (s.contains("peppol.eu:2017:poacc:billing")) return new Profile("PEPPOL", "Peppol BIS Billing 3.0");
        return new Profile("UNKNOWN", "unbekannt");
    }

    /* ------------------------ PDF-Container (ZUGFeRD) ------------------- */

    static final String NS_PDFAID = "http://www.aiim.org/pdfa/ns/id/";
    static final String NS_RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
    static final List<String> FX_PROPS = List.of("DocumentType", "DocumentFileName", "Version", "ConformanceLevel");

    /**
     * Eigene Plausibilitaetspruefung des ZUGFeRD-/Factur-X-Containers mit PDFBox: die wichtigsten
     * PDF/A-3- und Factur-X-Anforderungen, die sich ohne vollstaendigen PDF/A-Validator pruefen
     * lassen. Ersetzt keine Pruefung nach ISO 19005-3 (dafuer waere veraPDF noetig).
     */
    static Map<String, Object> pdfChecks(PDDocument doc, Embedded att, String specId) {
        List<Object> checks = new ArrayList<>();
        String attName = att.name();
        try {
            PDDocumentCatalog cat = doc.getDocumentCatalog();

            // Kopf: PDF/A-3 beruht auf PDF 1.7 (ISO 32000-1)
            float ver = doc.getVersion();
            check(checks, "PDF-Version", ver <= 1.7f, "PDF " + ver, "PDF " + ver + " – PDF/A-3 erlaubt höchstens PDF 1.7");
            check(checks, "Verschlüsselung", !doc.isEncrypted(), "nicht verschlüsselt", "Das PDF ist verschlüsselt – in PDF/A nicht erlaubt.");
            COSArray id = doc.getDocument().getDocumentID();
            check(checks, "Dokument-ID (Trailer)", id != null && id.size() == 2, "vorhanden", "fehlt – PDF/A verlangt eine /ID im Trailer");

            // XMP-Metadaten: PDF/A-Kennung und Factur-X-Angaben
            Document xmp = null;
            PDMetadata md = cat.getMetadata();
            if (md != null) {
                try { xmp = parseXml(md.toByteArray()); } catch (Exception ignored) {}
            }
            String part = xmp == null ? null : xmpProp(xmp, NS_PDFAID, "part");
            String conf = xmp == null ? null : xmpProp(xmp, NS_PDFAID, "conformance");
            String pdfaLabel = "PDF/A-Kennung (XMP)";
            if (md == null) check(checks, pdfaLabel, "fail", "Keine XMP-Metadaten im Dokumentkatalog – das PDF ist kein PDF/A.");
            else if (xmp == null) check(checks, pdfaLabel, "fail", "XMP-Metadaten sind kein lesbares XML.");
            else if (part == null) check(checks, pdfaLabel, "fail", "pdfaid:part fehlt – das PDF gibt sich nicht als PDF/A aus.");
            else if (!"3".equals(part)) check(checks, pdfaLabel, "fail",
                    "PDF/A-" + part + (conf == null ? "" : conf.toLowerCase(Locale.ROOT)) + " – ZUGFeRD/Factur-X verlangt PDF/A-3 (nur dort dürfen beliebige Dateien eingebettet werden).");
            else if (conf == null || !Set.of("A", "B", "U").contains(conf.toUpperCase(Locale.ROOT)))
                check(checks, pdfaLabel, "fail", "PDF/A-3, aber Konformitätsstufe (pdfaid:conformance) fehlt oder ist ungültig: " + conf);
            else check(checks, pdfaLabel, "ok", "PDF/A-3" + conf.toLowerCase(Locale.ROOT));

            String fxNs = xmp == null ? null : facturXNamespace(xmp);
            Map<String, String> fx = new LinkedHashMap<>();
            if (fxNs != null) for (String p : FX_PROPS) fx.put(p, xmpProp(xmp, fxNs, p));
            List<String> missing = FX_PROPS.stream().filter(p -> fx.get(p) == null).toList();
            String fxFile = fx.get("DocumentFileName"), fxLevel = fx.get("ConformanceLevel");
            if (fxNs == null) check(checks, "Factur-X-Metadaten (XMP)", "fail",
                    "Keine ZUGFeRD-/Factur-X-Angaben in den XMP-Metadaten (" + String.join(", ", FX_PROPS) + ").");
            else check(checks, "Factur-X-Metadaten (XMP)", missing.isEmpty(),
                    fx.get("DocumentType") + " · Version " + fx.get("Version") + " · Profil " + fxLevel,
                    "Es fehlt: " + String.join(", ", missing));

            if (fxNs != null) {
                // namespaceURI kann als Element oder (RDF-Kurzform) als Attribut stehen
                boolean described = false;
                for (Element e : all(xmp.getDocumentElement(), "*")) {
                    described = ("namespaceURI".equals(e.getLocalName()) && fxNs.equals(e.getTextContent().trim()))
                            || attributeValues(e, "namespaceURI").contains(fxNs);
                    if (described) break;
                }
                check(checks, "PDF/A-Erweiterungsschema", described,
                        "Factur-X-Schema ist in pdfaExtension:schemas beschrieben",
                        "Die Factur-X-Eigenschaften sind nicht als PDF/A-Erweiterungsschema beschrieben – PDF/A verlangt das für eigene XMP-Eigenschaften.");
            }

            // Profil in XMP und in der XML muessen zusammenpassen.
            // Schreibweisen vereinheitlichen: "BASIC WL" / "BASIC-WL" / "BASICWL", "EN 16931" / "EN16931"
            if (fxLevel != null) {
                Profile xml = profileOf(specId);
                String lv = fxLevel.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
                if (lv.equals("COMFORT")) lv = "EN16931";
                if (Set.of("NONE", "UNKNOWN", "PEPPOL").contains(xml.key())) check(checks, "Profil XMP ↔ XML", "warn",
                        "XMP nennt " + fxLevel + ", die Spezifikationskennung der XML (BT-24) passt zu keinem ZUGFeRD-Profil: " + specId);
                // XMP kennt nur "XRECHNUNG", unabhaengig von der XRechnung-Version
                else check(checks, "Profil XMP ↔ XML", lv.equals(xml.key().startsWith("XRECHNUNG") ? "XRECHNUNG" : xml.key()), xml.name(),
                        "XMP nennt " + fxLevel + ", die XML ist aber " + xml.name() + " (" + specId + ")");
            }

            // Eingebettete Rechnung
            if (fxFile != null) check(checks, "Dateiname XMP ↔ Anhang", fxFile.equals(attName), attName,
                    "XMP nennt „" + fxFile + "“, eingebettet ist „" + attName + "“");
            Set<String> stdNames = Set.of("factur-x.xml", "zugferd-invoice.xml", "xrechnung.xml", "ZUGFeRD-invoice.xml");
            check(checks, "Name des Anhangs", stdNames.contains(attName) ? "ok" : "warn", stdNames.contains(attName)
                    ? attName
                    : "„" + attName + "“ – üblich sind factur-x.xml (ab ZUGFeRD 2.1), zugferd-invoice.xml (2.0) oder xrechnung.xml (Profil XRECHNUNG)");

            COSDictionary fd = att.spec().getCOSObject();
            String rel = fd.getNameAsString(COSName.getPDFName("AFRelationship"));
            Set<String> okRel = Set.of("Data", "Source", "Alternative");
            check(checks, "AFRelationship", rel == null ? "fail" : okRel.contains(rel) ? "ok" : "warn", rel == null
                    ? "fehlt – PDF/A-3 verlangt die Angabe, in welcher Beziehung der Anhang zum Dokument steht"
                    : rel + (okRel.contains(rel) ? "" : " – Factur-X erlaubt Data, Source oder Alternative"));
            boolean f = fd.containsKey(COSName.F), uf = fd.containsKey(COSName.UF);
            check(checks, "Dateiangabe /F und /UF", f && uf, "beide vorhanden",
                    "Es fehlt " + (!f && !uf ? "/F und /UF" : !f ? "/F" : "/UF") + " – PDF/A-3 verlangt beide");
            PDEmbeddedFile ef = embeddedFile(att.spec());
            String sub = ef == null ? null : ef.getSubtype();
            check(checks, "MIME-Typ des Anhangs", "text/xml".equals(sub) || "application/xml".equals(sub), sub,
                    sub == null ? "fehlt (/Subtype) – PDF/A-3 verlangt den MIME-Typ" : sub + " – erwartet text/xml");
            boolean inAf = false;
            if (cat.getCOSObject().getDictionaryObject(COSName.AF) instanceof COSArray af) {
                for (int i = 0; i < af.size() && !inAf; i++) {
                    COSBase e = af.getObject(i);
                    inAf = e == fd || (e instanceof COSDictionary d
                            && (attName.equals(d.getString(COSName.UF)) || attName.equals(d.getString(COSName.F))));
                }
            }
            check(checks, "Verknüpfung im Katalog (/AF)", inAf, "Anhang ist im /AF-Array des Dokuments eingetragen",
                    "Anhang fehlt im /AF-Array des Dokumentkatalogs – PDF/A-3 verlangt diese Verknüpfung");

            // OutputIntent mit ICC-Profil
            boolean oi = cat.getOutputIntents().stream().anyMatch(i ->
                    "GTS_PDFA1".equals(i.getCOSObject().getNameAsString(COSName.S)) && i.getDestOutputIntent() != null);
            check(checks, "OutputIntent (ICC-Profil)", oi, "GTS_PDFA1 mit eingebettetem ICC-Profil",
                    "Kein OutputIntent GTS_PDFA1 mit ICC-Profil – PDF/A verlangt eine eindeutige Farbdefinition");

            // Schriften
            Set<String> notEmbedded = new TreeSet<>();
            Set<COSBase> seen = Collections.newSetFromMap(new IdentityHashMap<>());
            int pageNo = 0;
            for (PDPage page : doc.getPages()) {
                if (++pageNo > 500) break; // Laufzeit begrenzen
                fonts(page.getResources(), notEmbedded, seen, 0);
            }
            check(checks, "Schriften eingebettet", notEmbedded.isEmpty(), "alle Schriften eingebettet",
                    "nicht eingebettet: " + String.join(", ", notEmbedded));

            // Aktive Inhalte
            List<String> active = new ArrayList<>();
            PDDocumentNameDictionary names = cat.getNames();
            if (names != null && names.getJavaScript() != null) active.add("JavaScript (Namensverzeichnis)");
            try {
                Object oa = cat.getOpenAction();
                if (oa instanceof PDActionJavaScript) active.add("JavaScript beim Öffnen");
                if (oa instanceof PDActionLaunch) active.add("Programmstart beim Öffnen");
            } catch (IOException ignored) {}
            check(checks, "Aktive Inhalte", active.isEmpty(), "kein JavaScript, keine Programmstarts",
                    String.join(", ", active) + " – in PDF/A verboten");
        } catch (Exception e) {
            check(checks, "PDF lesen", "fail", "Das PDF konnte nicht vollständig gelesen werden: " + e.getMessage());
        }
        return Map.of("checks", checks);
    }

    static void check(List<Object> list, String label, boolean ok, String okDetail, String failDetail) {
        check(list, label, ok ? "ok" : "fail", ok ? okDetail : failDetail);
    }

    static void check(List<Object> list, String label, String status, String detail) {
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("label", label);
        c.put("status", status);
        c.put("detail", detail);
        list.add(c);
    }

    /** Sammelt nicht eingebettete Schriften, auch in Formular-XObjects (rekursiv, begrenzt). */
    static void fonts(PDResources res, Set<String> notEmbedded, Set<COSBase> seen, int depth) {
        if (res == null || depth > 10 || !seen.add(res.getCOSObject())) return;
        try {
            for (COSName n : res.getFontNames()) {
                PDFont f = res.getFont(n);
                if (f != null && !f.isEmbedded()) notEmbedded.add(f.getName() == null ? n.getName() : f.getName());
            }
            for (COSName n : res.getXObjectNames()) {
                PDXObject x = res.getXObject(n);
                if (x instanceof PDFormXObject form) fonts(form.getResources(), notEmbedded, seen, depth + 1);
            }
        } catch (IOException ignored) {}
    }

    /** Werte aller Attribute eines Elements mit diesem lokalen Namen (beliebiger Namespace). */
    static List<String> attributeValues(Element e, String localName) {
        List<String> out = new ArrayList<>();
        NamedNodeMap at = e.getAttributes();
        for (int j = 0; j < at.getLength(); j++) {
            Node a = at.item(j);
            if (localName.equals(a.getLocalName())) out.add(a.getNodeValue().trim());
        }
        return out;
    }

    static List<Element> rdfDescriptions(Document xmp) {
        List<Element> out = new ArrayList<>();
        NodeList ds = xmp.getElementsByTagNameNS(NS_RDF, "Description");
        for (int i = 0; i < ds.getLength(); i++) out.add((Element) ds.item(i));
        return out;
    }

    /** XMP-Eigenschaft lesen: als Attribut von rdf:Description oder als Kindelement. */
    static String xmpProp(Document xmp, String ns, String name) {
        for (Element d : rdfDescriptions(xmp)) {
            if (d.hasAttributeNS(ns, name)) return d.getAttributeNS(ns, name).trim();
            for (Element c : kids(d, name)) if (ns.equals(c.getNamespaceURI())) {
                String t = c.getTextContent();
                if (t != null && !t.isBlank()) return t.trim();
            }
        }
        return null;
    }

    /** Namespace der Factur-X-/ZUGFeRD-Eigenschaften (je nach Version verschieden). */
    static String facturXNamespace(Document xmp) {
        Set<String> marker = Set.of("ConformanceLevel", "DocumentFileName");
        for (Element d : rdfDescriptions(xmp)) {
            NamedNodeMap at = d.getAttributes();
            for (int j = 0; j < at.getLength(); j++)
                if (marker.contains(at.item(j).getLocalName())) return at.item(j).getNamespaceURI();
            for (Element c : kids(d, null))
                if (marker.contains(c.getLocalName())) return c.getNamespaceURI();
        }
        return null;
    }

    static String transformToXml(XsltExecutable x, Source src, Map<QName, XdmValue> params) throws SaxonApiException {
        Xslt30Transformer t = x.load30();
        if (!params.isEmpty()) t.setStylesheetParameters(params);
        StringWriter sw = new StringWriter();
        Serializer ser = saxon.newSerializer(sw);
        t.applyTemplates(src, ser);
        return sw.toString();
    }

    static String transformToString(XsltExecutable x, Source src, Map<QName, XdmValue> params) throws SaxonApiException {
        Xslt30Transformer t = x.load30();
        if (!params.isEmpty()) t.setStylesheetParameters(params);
        StringWriter sw = new StringWriter();
        Serializer ser = saxon.newSerializer(sw);
        ser.setOutputProperty(Serializer.Property.METHOD, "html");
        ser.setOutputProperty(Serializer.Property.ENCODING, "UTF-8");
        t.applyTemplates(src, ser);
        return sw.toString();
    }

    /* ----------------------------- Validator ---------------------------- */

    static Map<String, Object> validate(byte[] raw, String name) {
        if (validator == null) return validationFailed("Validator nicht verfügbar: " + validatorLoadError);
        java.util.concurrent.Future<Result> job = null;
        try {
            job = VALIDATION_POOL.submit(() -> validator.checkInput(InputFactory.read(raw, name)));
            Result result = job.get(VALIDATION_TIMEOUT_S, java.util.concurrent.TimeUnit.SECONDS);
            Document rep = result.getReportDocument();
            if (rep == null) return validationFailed("Der Validator hat keinen Bericht erzeugt.\n"
                    + tail(String.join("\n", result.getProcessingErrors()), 2000));
            Map<String, Object> v = new LinkedHashMap<>();
            // Empfehlung des Validators (accept/reject); Warnungen allein fuehren nicht zur Ablehnung
            v.put("valid", result.isAcceptable());
            parseReport(rep, v);
            return v;
        } catch (java.util.concurrent.TimeoutException e) {
            job.cancel(true);
            return validationFailed("Validierung abgebrochen: Zeitlimit von " + VALIDATION_TIMEOUT_S + " s überschritten.");
        } catch (java.util.concurrent.ExecutionException e) {
            // Fehler (auch StackOverflowError/OutOfMemoryError) aus dem Validierungs-Thread
            Throwable c = e.getCause() == null ? e : e.getCause();
            return validationFailed("Validierung fehlgeschlagen: " + (c.getMessage() != null ? c.getMessage() : c.toString()));
        } catch (Exception e) {
            return validationFailed("Validierung fehlgeschlagen: " + e.getMessage());
        }
    }

    static Map<String, Object> validationFailed(String error) {
        Map<String, Object> v = new LinkedHashMap<>();
        v.put("valid", false);
        v.put("scenario", null);
        v.put("messages", List.of());
        v.put("summary", Map.of("error", 0, "warning", 0, "information", 0));
        v.put("reportHtml", null);
        v.put("error", error);
        return v;
    }

    static void parseReport(Document rep, Map<String, Object> v) {
        Element repEl = rep.getDocumentElement();

        String scenario = null;
        for (Element e : all(repEl, "scenario")) {
            for (Element n : all(e, "name")) { scenario = n.getTextContent().trim(); break; }
            if (scenario != null) break;
        }
        v.put("scenario", scenario);

        // explanation = offizieller HTML-Pruefbericht (liegt unter rep:assessment/rep:accept|reject)
        List<Element> explList = all(repEl, "explanation");
        Element expl = explList.isEmpty() ? null : explList.get(0);
        String reportHtml = null;
        List<Object> messages = new ArrayList<>();
        Map<String, Integer> summary = new LinkedHashMap<>(Map.of("error", 0, "warning", 0, "information", 0));
        List<Object> steps = new ArrayList<>();

        if (expl != null) {
            reportHtml = serializeInner(expl);
            Document hdoc = (Document) expl.getOwnerDocument();
            // Schritt-Uebersicht + Detailtabelle finden
            List<Element> tables = new ArrayList<>();
            collectTables(expl, tables);
            for (Element tbl : tables) {
                if (!"tbl-errors".equals(tbl.getAttribute("class"))) continue;
                List<Element> trs = all(tbl, "tr");
                if (trs.isEmpty()) continue;
                Element firstTr = trs.get(0);
                List<Element> ths = all(firstTr, "th");
                List<String> heads = new ArrayList<>();
                for (Element th : ths) heads.add(th.getTextContent().trim());
                boolean isSummary = heads.size() == 4 && "Prüfschritt".equals(heads.get(0));
                if (isSummary && steps.isEmpty()) {
                    for (Element tr : trs) {
                        List<Element> tds = children(tr, "td");
                        if (tds.size() < 4) continue;
                        Map<String, Object> st = new LinkedHashMap<>();
                        String nm = tds.get(0).getTextContent().trim();
                        st.put("name", nm.replaceAll("\\s*\\([^)]*\\)$", ""));
                        st.put("id", nm.replaceAll("^.*\\(", "").replaceAll("\\).*$", ""));
                        st.put("error", num(tds.get(1).getTextContent()));
                        st.put("warning", num(tds.get(2).getTextContent()));
                        st.put("information", num(tds.get(3).getTextContent()));
                        steps.add(st);
                    }
                } else if (!isSummary) {
                    // Detailtabelle: Gruppen aus 2 Zeilen
                    Map<String, Object> cur = null;
                    for (Element tr : trs) {
                        List<Element> tds = children(tr, "td");
                        String cls = tr.getAttribute("class");
                        if (tds.size() >= 4) {
                            cur = new LinkedHashMap<>();
                            String sev = "error".equals(cls) ? "error" : "warning".equals(cls) ? "warning" : "information";
                            cur.put("severity", sev);
                            cur.put("pos", tds.get(0).getTextContent().trim());
                            cur.put("code", tds.get(1).getTextContent().trim());
                            cur.put("level", tds.get(2).getTextContent().trim());
                            cur.put("text", tds.get(3).getTextContent().trim());
                            messages.add(cur);
                            summary.merge(sev, 1, Integer::sum);
                        } else if (tds.size() == 1 && cur != null) {
                            String t = tds.get(0).getTextContent().trim();
                            String prefix = "Pfad: ";
                            if (t.startsWith(prefix)) t = t.substring(prefix.length());
                            cur.put("path", t);
                        }
                    }
                }
            }
        }
        v.put("messages", messages);
        v.put("summary", summary);
        v.put("steps", steps);
        v.put("reportHtml", reportHtml);
    }

    static void collectTables(Element el, List<Element> out) {
        for (Element c : children(el, null)) {
            if ("table".equals(c.getLocalName())) out.add(c);
            collectTables(c, out);
        }
    }

    /* ------------------------------- Modell ----------------------------- */

    static Map<String, Object> model(Element inv, List<Att> attSink, Document srcDoc) {
        Map<String, Object> m = new LinkedHashMap<>();

        Map<String, Object> h = new LinkedHashMap<>();
        h.put("number", txt(inv, "Invoice_number"));
        h.put("issueDate", txt(inv, "Invoice_issue_date"));
        h.put("typeCode", txt(inv, "Invoice_type_code"));
        h.put("currency", txt(inv, "Invoice_currency_code"));
        h.put("buyerReference", txt(inv, "Buyer_reference"));
        h.put("paymentTerms", txt(inv, "Payment_terms"));
        h.put("dueDate", txt(inv, "Payment_due_date"));
        // BT-72 liegt im semantischen Modell unter BG-13, nicht auf oberster Ebene
        for (Element d : kids(inv, "DELIVERY_INFORMATION")) {
            h.put("deliveryDate", txt(d, "Actual_delivery_date"));
            if (h.get("deliveryDate") != null) break;
        }
        h.put("orderRef", txt(inv, "Purchase_order_reference"));
        h.put("contractRef", txt(inv, "Contract_reference"));
        h.put("projectRef", txt(inv, "Project_reference"));
        h.put("buyerAccountingRef", txt(inv, "Buyer_accounting_reference"));
        Element pc = first(inv, "PROCESS_CONTROL");
        if (pc != null) {
            h.put("processType", txt(pc, "Business_process_type"));
            h.put("specId", txt(pc, "Specification_identifier"));
        }
        Profile profile = profileOf((String) h.get("specId"));
        h.put("profile", profile.key());
        h.put("profileName", profile.name());
        Element ip = first(inv, "INVOICING_PERIOD");
        if (ip != null) {
            h.put("periodStart", txt(ip, "Invoicing_period_start_date"));
            h.put("periodEnd", txt(ip, "Invoicing_period_end_date"));
        }
        List<Object> notes = new ArrayList<>();
        for (Element n : kids(inv, "INVOICE_NOTE")) {
            Map<String, Object> note = new LinkedHashMap<>();
            note.put("subject", txt(n, "Invoice_note_subject_code"));
            note.put("text", txt(n, "Invoice_note"));
            if (note.get("text") != null) notes.add(note);
        }
        h.put("notes", notes);
        // Vorausgegangene Rechnungen (BG-3), z. B. bei Korrektur oder Schlussrechnung
        List<Object> preceding = new ArrayList<>();
        for (Element p : kids(inv, "PRECEDING_INVOICE_REFERENCE")) {
            Map<String, Object> pr = new LinkedHashMap<>();
            pr.put("number", txt(p, "Preceding_Invoice_reference"));
            pr.put("date", txt(p, "Preceding_Invoice_issue_date"));
            if (pr.get("number") != null) preceding.add(pr);
        }
        h.put("precedingInvoices", preceding);
        m.put("header", h);

        m.put("seller", party(first(inv, "SELLER"), "Seller"));
        m.put("buyer", party(first(inv, "BUYER"), "Buyer"));
        m.put("payee", party(first(inv, "PAYEE"), "Payee"));
        Map<String, Object> dt = new LinkedHashMap<>();
        Element dil = first(inv, "DELIVERY_INFORMATION");
        if (dil != null) {
            dt.put("name", txt(dil, "Deliver_to_party_name"));
            dt.put("date", txt(dil, "Actual_delivery_date"));
            Element a = first(dil, "DELIVER_TO_ADDRESS");
            if (a != null) dt.put("address", address(a, "Deliver_to"));
        } else {
            Element a = first(inv, "DELIVER_TO_ADDRESS");
            if (a != null) dt.put("address", address(a, "Deliver_to"));
        }
        if (!dt.isEmpty()) m.put("delivery", dt);

        // Zahlung
        Map<String, Object> pay = new LinkedHashMap<>();
        Element pi = first(inv, "PAYMENT_INSTRUCTIONS");
        if (pi != null) {
            pay.put("meansCode", txt(pi, "Payment_means_type_code"));
            pay.put("meansText", txt(pi, "Payment_means_text"));
            pay.put("dueDate", txt(inv, "Payment_due_date"));
            if (pay.get("dueDate") == null) pay.put("dueDate", txt(pi, "Payment_due_date"));
            pay.put("reference", txt(pi, "Payment_reference"));
            pay.put("remittance", txt(pi, "Remittance_information"));
            Element ct = first(pi, "CREDIT_TRANSFER");
            if (ct != null) {
                pay.put("account", txt(ct, "Payment_account_identifier"));
                pay.put("accountName", txt(ct, "Payment_account_name"));
                pay.put("bic", txt(ct, "Payment_service_provider_identifier"));
            }
            Element dd = first(pi, "DIRECT_DEBIT");
            if (dd != null) {
                pay.put("mandateRef", txt(dd, "Mandate_reference_identifier"));
                pay.put("debitedAccount", txt(dd, "Debited_account_identifier"));
                pay.put("bankCreditorId", txt(dd, "Bank_assigned_creditor_identifier"));
            }
        }
        if (!pay.isEmpty()) m.put("payment", pay);

        // Dokument-Rabatte/Zuschlaege
        m.put("docAllowances", adjustments(inv, "DOCUMENT_LEVEL_ALLOWANCES", "Document_level_allowance_"));
        m.put("docCharges", adjustments(inv, "DOCUMENT_LEVEL_CHARGES", "Document_level_charge_"));

        // Summen
        Map<String, Object> t = new LinkedHashMap<>();
        Element tot = first(inv, "DOCUMENT_TOTALS");
        if (tot != null) {
            Map<String, String> map = new LinkedHashMap<>();
            map.put("lineNet", "Sum_of_Invoice_line_net_amount");
            map.put("allowances", "Sum_of_allowances_on_document_level");
            map.put("charges", "Sum_of_charges_on_document_level");
            map.put("taxBasis", "Invoice_total_amount_without_VAT");
            map.put("taxTotal", "Invoice_total_VAT_amount");
            map.put("grandTotal", "Invoice_total_amount_with_VAT");
            map.put("prepaid", "Paid_amount");
            map.put("rounding", "Rounding_amount");
            map.put("due", "Amount_due_for_payment");
            for (var e : map.entrySet()) t.put(e.getKey(), txt(tot, e.getValue()));
        }
        m.put("totals", t);

        // MwSt-Aufstellung
        List<Object> vat = new ArrayList<>();
        for (Element b : kids(inv, "VAT_BREAKDOWN")) {
            Map<String, Object> v2 = new LinkedHashMap<>();
            v2.put("category", txt(b, "VAT_category_code"));
            v2.put("basis", txt(b, "VAT_category_taxable_amount"));
            v2.put("amount", txt(b, "VAT_category_tax_amount"));
            v2.put("rate", txt(b, "VAT_category_rate"));
            v2.put("exemptionReason", txt(b, "VAT_exemption_reason_text"));
            vat.add(v2);
        }
        m.put("vat", vat);

        // Positionen
        List<Object> lines = new ArrayList<>();
        for (Element l : kids(inv, "INVOICE_LINE")) lines.add(line(l));

        // Unterpositionen gibt es in drei Formen:
        //  - UBL SubInvoiceLine (XRechnung Extension): im semantischen Modell enthalten, siehe line()
        //  - CII IncludedSubordinateTradeLineItem: der KoSIT-Mapper ignoriert sie, daher hier
        //    direkt aus dem Quelldokument
        //  - CII ParentLineID (ZUGFeRD/Factur-X EXTENDED): im Modell stehen sie als normale
        //    Positionen, nestByParent() stellt die Zuordnung wieder her
        Map<String, Element> srcById = new LinkedHashMap<>();
        if (srcDoc != null) {
            for (Element e : all(srcDoc.getDocumentElement(), "IncludedSupplyChainTradeLineItem")) {
                Element doc = first(e, "AssociatedDocumentLineDocument");
                String id = doc == null ? null : txt(doc, "LineID");
                if (id != null) srcById.put(id.trim(), e);
            }
        }
        for (Object o : lines) {
            @SuppressWarnings("unchecked")
            Map<String, Object> lm = (Map<String, Object>) o;
            Object lid = lm.get("id");
            Element srcLine = lid == null ? null : srcById.get(String.valueOf(lid).trim());
            if (srcLine == null) continue;
            List<Object> subs = new ArrayList<>();
            for (Element s : kids(srcLine, "IncludedSubordinateTradeLineItem")) {
                Map<String, Object> sub = new LinkedHashMap<>();
                sub.put("id", txt(s, "ID"));
                Element prod = first(s, "SpecifiedReferencedProduct");
                if (prod == null) prod = first(s, "ApplicableTradeProduct");
                if (prod != null) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("name", txt(prod, "Name"));
                    item.put("description", txt(prod, "Description"));
                    item.put("sellerId", txt(prod, "SellerAssignedID"));
                    sub.put("item", item);
                }
                Element qty = first(first(s, "SpecifiedSubordinateLineTradeDelivery"), "ProductUnitQuantity");
                if (qty != null) {
                    sub.put("qty", qty.getTextContent().trim());
                    if (qty.hasAttribute("unitCode")) sub.put("unit", qty.getAttribute("unitCode"));
                }
                Element pr = first(first(s, "SpecifiedSubordinateLineTradeAgreement"), "NetPriceProductTradePrice");
                if (pr != null) {
                    Map<String, Object> price = new LinkedHashMap<>();
                    price.put("netPrice", txt(pr, "ChargeAmount"));
                    Element bq = first(pr, "BasisQuantity");
                    if (bq != null) {
                        price.put("baseQty", bq.getTextContent().trim());
                        if (bq.hasAttribute("unitCode")) price.put("baseUnit", bq.getAttribute("unitCode"));
                    }
                    sub.put("price", price);
                }
                sub.values().removeIf(Objects::isNull);
                if (!sub.isEmpty()) subs.add(sub);
            }
            if (!subs.isEmpty()) lm.put("subLines", subs);
        }
        lines = nestByParent(lines, srcById);
        m.put("subLineCount", countSubLines(lines));
        m.put("lines", lines);

        // Anlagen / Zusatzdokumente (BG-24)
        List<Object> atts = new ArrayList<>();
        for (Element g : kids(inv, "ADDITIONAL_SUPPORTING_DOCUMENTS")) {
            Map<String, Object> a = new LinkedHashMap<>();
            a.put("reference", txt(g, "Supporting_document_reference"));
            a.put("description", txt(g, "Supporting_document_description"));
            String external = txt(g, "External_document_location");
            Element ad = first(g, "Attached_document");
            if (ad != null) {
                String b64 = ad.getTextContent() == null ? "" : ad.getTextContent().trim();
                byte[] data = null;
                if (!b64.isEmpty()) {
                    try { data = java.util.Base64.getMimeDecoder().decode(b64); } catch (Exception ignored) {}
                }
                if (data != null && data.length > 0) {
                    String mime = ad.getAttribute("mime_code");
                    String fn = ad.getAttribute("filename");
                    a.put("index", attSink.size());
                    a.put("filename", fn == null || fn.isBlank() ? "anhang-" + attSink.size() : fn);
                    a.put("mime", mime);
                    // gleiche Regel wie /api/attachment: anzeigen oder nur herunterladen
                    a.put("inline", INLINE_ATTACHMENT_TYPES.contains(normalizeMime(mime)));
                    a.put("sizeBytes", data.length);
                    attSink.add(new Att(data, mime, fn));
                }
            }
            if (external != null) a.put("external", external);
            a.values().removeIf(Objects::isNull);
            if (!a.isEmpty()) atts.add(a);
        }
        m.put("attachments", atts);
        return m;
    }

    static Map<String, Object> party(Element p, String prefix) {
        Map<String, Object> o = new LinkedHashMap<>();
        if (p == null) return o;
        o.put("name", txt(p, prefix + "_name"));
        o.put("tradingName", txt(p, prefix + "_trading_name"));
        o.put("identifier", txt(p, prefix + "_identifier"));
        o.put("legalId", txt(p, prefix + "_legal_registration_identifier"));
        o.put("vatId", txt(p, prefix + "_VAT_identifier"));
        o.put("taxId", txt(p, prefix + "_tax_registration_identifier"));
        o.put("legalInfo", txt(p, prefix + "_additional_legal_information"));
        o.put("electronicAddress", txt(p, prefix + "_electronic_address"));
        // Anschrift (BG-5/BG-8) ist im semantischen Modell eine eigene Gruppe
        o.put("address", address(first(p, prefix.toUpperCase(Locale.ROOT) + "_POSTAL_ADDRESS"), prefix));
        Element ct = first(p, prefix.toUpperCase() + "_CONTACT");
        if (ct == null) ct = first(p, "SELLER_CONTACT");
        if (ct == null) ct = first(p, "BUYER_CONTACT");
        if (ct != null) {
            Map<String, Object> c = new LinkedHashMap<>();
            c.put("point", txt(ct, prefix + "_contact_point"));
            c.put("phone", txt(ct, prefix + "_contact_telephone_number"));
            c.put("email", txt(ct, prefix + "_contact_email_address"));
            if (c.get("point") != null || c.get("phone") != null || c.get("email") != null) o.put("contact", c);
        }
        return o;
    }

    static Map<String, Object> address(Element p, String prefix) {
        String pre = prefix + "_";
        Map<String, Object> a = new LinkedHashMap<>();
        a.put("line1", txt(p, pre + "address_line_1"));
        a.put("line2", txt(p, pre + "address_line_2"));
        a.put("line3", txt(p, pre + "address_line_3"));
        a.put("postCode", txt(p, pre + "post_code"));
        a.put("city", txt(p, pre + "city"));
        a.put("country", txt(p, pre + "country_code"));
        a.values().removeIf(Objects::isNull);
        return a;
    }

    static List<Object> adjustments(Element inv, String container, String prefix) {
        List<Object> out = new ArrayList<>();
        for (Element c : kids(inv, container)) {
            Map<String, Object> o = new LinkedHashMap<>();
            o.put("reason", txt(c, prefix + "reason"));
            o.put("reasonCode", txt(c, prefix + "reason_code"));
            o.put("amount", txt(c, prefix + "amount"));
            o.put("baseAmount", txt(c, prefix + "base_amount"));
            o.put("percentage", txt(c, prefix + "percentage"));
            o.put("vatCategory", txt(c, prefix + "VAT_category_code"));
            o.put("vatRate", txt(c, prefix + "VAT_rate"));
            out.add(o);
        }
        return out;
    }

    static Map<String, Object> line(Element l) {
        Map<String, Object> o = new LinkedHashMap<>();
        o.put("id", txt(l, "Invoice_line_identifier"));
        o.put("objectId", txt(l, "Invoice_line_object_identifier"));
        o.put("note", txt(l, "Invoice_line_note"));
        o.put("qty", txt(l, "Invoiced_quantity"));
        o.put("unit", txt(l, "Invoiced_quantity_unit_of_measure_code"));
        o.put("netAmount", txt(l, "Invoice_line_net_amount"));
        o.put("buyerAccountingRef", txt(l, "Invoice_line_Buyer_accounting_reference"));

        Element pr = first(l, "PRICE_DETAILS");
        if (pr != null) {
            Map<String, Object> p = new LinkedHashMap<>();
            p.put("netPrice", txt(pr, "Item_net_price"));
            p.put("grossPrice", txt(pr, "Item_gross_price"));
            p.put("discount", txt(pr, "Item_price_discount"));
            p.put("baseQty", txt(pr, "Item_price_base_quantity"));
            p.put("baseUnit", txt(pr, "Item_price_base_quantity_unit_of_measure"));
            o.put("price", p);
        }
        Element vi = first(l, "LINE_VAT_INFORMATION");
        if (vi != null) {
            o.put("vatCategory", txt(vi, "Invoiced_item_VAT_category_code"));
            o.put("vatRate", txt(vi, "Invoiced_item_VAT_rate"));
        }
        Element it = first(l, "ITEM_INFORMATION");
        if (it != null) {
            Map<String, Object> i = new LinkedHashMap<>();
            i.put("name", txt(it, "Item_name"));
            i.put("description", txt(it, "Item_description"));
            i.put("sellerId", txt(it, "Item_Sellers_identifier"));
            i.put("buyerId", txt(it, "Item_Buyers_identifier"));
            i.put("standardId", txt(it, "Item_standard_identifier"));
            i.put("classificationId", txt(it, "Item_classification_identifier"));
            i.put("origin", txt(it, "Item_country_of_origin"));
            o.put("item", i);
        }
        Element per = first(l, "INVOICE_LINE_PERIOD");
        if (per != null) {
            o.put("periodStart", txt(per, "Invoice_line_period_start_date"));
            o.put("periodEnd", txt(per, "Invoice_line_period_end_date"));
        }
        o.put("allowances", adjustments(l, "INVOICE_LINE_ALLOWANCES", "Invoice_line_allowance_"));
        o.put("charges", adjustments(l, "INVOICE_LINE_CHARGES", "Invoice_line_charge_"));
        // Unterpositionen der XRechnung Extension (BG-DEX-01, nur UBL), beliebig tief
        List<Object> subs = new ArrayList<>();
        for (Element s : kids(l, "SUB_INVOICE_LINE")) subs.add(line(s));
        if (!subs.isEmpty()) o.put("subLines", subs);
        o.keySet().removeIf(k -> o.get(k) == null);
        return o;
    }

    /**
     * ZUGFeRD/Factur-X EXTENDED: Positionen mit ParentLineID (BT-X-304) ihrer Hauptposition
     * unterordnen. Es geht keine Position verloren: bei unbekannter Hauptposition, doppelter ID
     * oder zyklischem Verweis bleibt sie auf oberster Ebene.
     */
    @SuppressWarnings("unchecked")
    static List<Object> nestByParent(List<Object> lines, Map<String, Element> srcById) {
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        Map<String, String> parentOf = new HashMap<>();
        for (Object o : lines) {
            Map<String, Object> lm = (Map<String, Object>) o;
            String id = (String) lm.get("id");
            Element src = id == null ? null : srcById.get(id);
            if (src == null || byId.putIfAbsent(id, lm) != null) continue;
            Element doc = first(src, "AssociatedDocumentLineDocument");
            String type = txt(doc, "LineStatusReasonCode"); // DETAIL, GROUP oder INFORMATION (BT-X-8)
            if (type != null) lm.put("lineType", type);
            String parent = txt(doc, "ParentLineID");
            if (parent != null) parentOf.put(id, parent);
        }
        if (parentOf.isEmpty()) return lines;
        List<Object> roots = new ArrayList<>();
        for (Object o : lines) {
            Map<String, Object> lm = (Map<String, Object>) o;
            String id = (String) lm.get("id");
            String parent = id != null && byId.get(id) == lm ? parentOf.get(id) : null;
            Map<String, Object> parentLine = parent == null ? null : byId.get(parent);
            if (parentLine == null || isCyclic(id, parentOf)) roots.add(lm);
            else ((List<Object>) parentLine.computeIfAbsent("subLines", k -> new ArrayList<Object>())).add(lm);
        }
        return roots;
    }

    static boolean isCyclic(String id, Map<String, String> parentOf) {
        Set<String> seen = new HashSet<>();
        for (String p = id; p != null; p = parentOf.get(p)) if (!seen.add(p)) return true;
        return false;
    }

    static int countSubLines(List<?> lines) {
        int n = 0;
        for (Object o : lines)
            if (((Map<?, ?>) o).get("subLines") instanceof List<?> subs) n += subs.size() + countSubLines(subs);
        return n;
    }

    /* ------------------------------ XML-Helfer -------------------------- */

    static List<Element> kids(Element p, String name) {
        List<Element> out = new ArrayList<>();
        NodeList nl = p.getChildNodes();
        for (int i = 0; i < nl.getLength(); i++) {
            Node n = nl.item(i);
            if (n instanceof Element e && (name == null || name.equals(e.getLocalName()))) out.add(e);
        }
        return out;
    }

    static List<Element> children(Element p, String name) { return kids(p, name); }

    static Element first(Element p, String name) {
        if (p == null) return null;
        List<Element> k = kids(p, name);
        return k.isEmpty() ? null : k.get(0);
    }

    static String txt(Element p, String name) {
        if (p == null) return null;
        Element e = first(p, name);
        if (e == null) return null;
        String v = e.getTextContent();
        v = v == null ? null : v.trim();
        return (v == null || v.isEmpty()) ? null : v;
    }

    static List<Element> all(Element p, String localName) {
        List<Element> out = new ArrayList<>();
        NodeList nl = p.getElementsByTagNameNS("*", localName);
        for (int i = 0; i < nl.getLength(); i++) out.add((Element) nl.item(i));
        return out;
    }

    static Document parseXml(byte[] data) throws Exception {
        DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
        f.setNamespaceAware(true);
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        f.setFeature("http://xml.org/sax/features/external-general-entities", false);
        f.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        f.setXIncludeAware(false);
        f.setExpandEntityReferences(false);
        return f.newDocumentBuilder().parse(new ByteArrayInputStream(data));
    }

    static String serializeInner(Element el) {
        try {
            TransformerFactory tf = TransformerFactory.newInstance();
            tf.setFeature(javax.xml.XMLConstants.FEATURE_SECURE_PROCESSING, true);
            Transformer t = tf.newTransformer();
            t.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes");
            t.setOutputProperty(OutputKeys.METHOD, "xml");
            t.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
            StringWriter sw = new StringWriter();
            for (Node n : kids(el, null)) t.transform(new DOMSource(n), new StreamResult(sw));
            return sw.toString();
        } catch (Exception e) { return null; }
    }

    static int num(String s) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return 0; }
    }

    static String tail(String s, int n) { return s.length() <= n ? s : "..." + s.substring(s.length() - n); }

    static String shortTrace(String t) {
        String[] lines = t.split("\\R");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < Math.min(6, lines.length); i++) sb.append(lines[i]).append('\n');
        return sb.toString();
    }

    /* -------------------------------- JSON ------------------------------ */

    static Map<String, Object> err(String msg) { Map<String, Object> m = new LinkedHashMap<>(); m.put("ok", false); m.put("error", msg); return m; }

    static String q(HttpExchange ex, String key) {
        String qs = ex.getRequestURI().getRawQuery();
        if (qs == null) return null;
        for (String part : qs.split("&")) {
            int i = part.indexOf('=');
            if (i > 0 && part.substring(0, i).equals(key)) {
                try { return java.net.URLDecoder.decode(part.substring(i + 1), StandardCharsets.UTF_8); } catch (Exception e) { return null; }
            }
        }
        return null;
    }

    /**
     * Einstellung lesen: Systemproperty (-Dname=...) vor app/viewer.properties (von build.bat
     * geschrieben) vor Standardwert.
     */
    static String setting(String name, String def) {
        String v = System.getProperty(name);
        if (v != null) return v.trim();
        Path f = home.resolve("app/viewer.properties");
        if (Files.isRegularFile(f)) {
            Properties p = new Properties();
            try (Reader r = Files.newBufferedReader(f, StandardCharsets.UTF_8)) { p.load(r); }
            catch (IOException e) { System.err.println("WARNUNG: " + f + " nicht lesbar: " + e); }
            v = p.getProperty(name);
            if (v != null) return v.trim();
        }
        return def;
    }

    static List<Object> samples() {
        List<Object> out = new ArrayList<>();
        if (!showSamples) return out;
        try (var s = Files.list(samplesDir)) {
            s.filter(f -> {
                String n = f.toString().toLowerCase(Locale.ROOT);
                return n.endsWith(".xml") || n.endsWith(".pdf");
            }).sorted().forEach(f -> {
                Map<String, Object> m = new LinkedHashMap<>();
                String fn = f.getFileName().toString();
                m.put("id", fn);
                try {
                    byte[] bytes = Files.readAllBytes(f);
                    boolean pdf = fn.toLowerCase(Locale.ROOT).endsWith(".pdf");
                    byte[] xml = bytes;
                    if (pdf) {
                        Embedded att = extractPdfAttachment(bytes);
                        if (att == null) { m.put("format", "PDF ohne XML"); m.put("title", fn.replaceAll("(?i)\\.pdf$", "")); out.add(m); return; }
                        xml = att.data();
                        m.put("container", "PDF");
                    } else {
                        m.put("container", "XML");
                    }
                    Document d = parseXml(xml);
                    String ns = d.getDocumentElement().getNamespaceURI();
                    String fmt = "urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100".equals(ns) ? "CII"
                            : ns != null && ns.contains("CreditNote") ? "UBL CreditNote" : "UBL Invoice";
                    m.put("format", pdf ? "ZUGFeRD" : fmt);
                    Element r = d.getDocumentElement();
                    Element doc = first(r, "ExchangedDocument");
                    if (doc != null) m.put("number", txt(doc, "ID"));
                    else m.put("number", txt(r, "ID"));
                } catch (Exception e) { m.put("format", "?"); }
                m.put("title", fn.replaceAll("(?i)\\.(xml|pdf)$", ""));
                out.add(m);
            });
        } catch (Exception ignored) {}
        return out;
    }

    static String firstText(Element r) {
        String[] cands = {"ID", "ExchangedDocument"};
        for (Element id : all(r, "ID")) { String t = id.getTextContent().trim(); if (!t.isEmpty()) return t; }
        return null;
    }

    static void sendJson(HttpExchange ex, int code, Object obj) throws IOException {
        send(ex, code, "application/json; charset=utf-8", Json.write(obj).getBytes(StandardCharsets.UTF_8));
    }

    static void send(HttpExchange ex, int code, String ct, String body) throws IOException { send(ex, code, ct, body.getBytes(StandardCharsets.UTF_8)); }

    static void send(HttpExchange ex, int code, String ct, byte[] body) throws IOException {
        Headers h = ex.getResponseHeaders();
        h.set("Content-Type", ct);
        h.set("Cache-Control", "no-store");
        h.set("X-Content-Type-Options", "nosniff");
        h.set("X-Frame-Options", "DENY");          // nicht in fremde Seiten einbettbar (Clickjacking)
        h.set("Referrer-Policy", "no-referrer");   // externe Links verraten die lokale Adresse nicht
        ex.sendResponseHeaders(code, body.length);
        try (OutputStream os = ex.getResponseBody()) { os.write(body); }
    }

    static final class Json {
        static String write(Object o) {
            StringBuilder sb = new StringBuilder();
            w(sb, o);
            return sb.toString();
        }
        static void w(StringBuilder sb, Object o) {
            if (o == null) { sb.append("null"); return; }
            if (o instanceof String s) { esc(sb, s); return; }
            if (o instanceof Number || o instanceof Boolean) { sb.append(o); return; }
            if (o instanceof Map<?, ?> m) {
                sb.append('{');
                boolean first = true;
                for (var e : m.entrySet()) {
                    if (!first) sb.append(',');
                    first = false;
                    esc(sb, String.valueOf(e.getKey()));
                    sb.append(':');
                    w(sb, e.getValue());
                }
                sb.append('}');
                return;
            }
            if (o instanceof Collection<?> c) {
                sb.append('[');
                boolean first = true;
                for (Object v : c) { if (!first) sb.append(','); first = false; w(sb, v); }
                sb.append(']');
                return;
            }
            esc(sb, String.valueOf(o));
        }
        static void esc(StringBuilder sb, String s) {
            sb.append('"');
            for (char c : s.toCharArray()) {
                switch (c) {
                    case '"' -> sb.append("\\\"");
                    case '\\' -> sb.append("\\\\");
                    case '\n' -> sb.append("\\n");
                    case '\r' -> sb.append("\\r");
                    case '\t' -> sb.append("\\t");
                    default -> {
                        if (c < 0x20) sb.append(String.format("\\u%04x", (int) c)); else sb.append(c);
                    }
                }
            }
            sb.append('"');
        }
    }
}
