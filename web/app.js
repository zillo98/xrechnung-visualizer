/* XRechnung Viewer – Frontend-Logik (ohne Abhängigkeiten) */
(() => {
  "use strict";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const el = {
    dropzone: $("#dropzone"), dzInner: $("#dz-inner"), dzError: $("#dz-error"),
    fileInput: $("#file-input"), btnBrowse: $("#btn-browse"), sampleList: $("#sample-list"),
    result: $("#result"), status: $("#status-banner"),
    flow: $("#flow"), parties: $("#parties"), docKv: $("#doc-kv"),
    paymentCard: $("#payment-card"), paymentKv: $("#payment-kv"),
    attachCard: $("#attach-card"), attachments: $("#attachments"),
    vatTable: $("#vat-table tbody"), docLevelCard: $("#doc-level-card"), docLevel: $("#doc-level"),
    kpis: $("#kpis"), linesTable: $("#lines-table tbody"), lineCount: $("#line-count"),
    validation: $("#validation"), valCount: $("#val-count"),
    officialFrame: $("#official-frame"), reportFrame: $("#report-frame"),
    xmlView: $("#xml-view"), xmlMeta: $("#xml-meta"),
    profileNote: $("#profile-note"), pdfCard: $("#pdf-card"), pdfChecks: $("#pdf-checks"), pdfCount: $("#pdf-count"),
    folderInput: $("#folder-input"), btnFolder: $("#btn-folder"),
    plainPdf: $("#plain-pdf"), plainKv: $("#plain-kv"), plainFrame: $("#plain-frame"), resultLayout: $("#result-layout"),
    batch: $("#batch"), batchSummary: $("#batch-summary"), batchTable: $("#batch-table tbody"), batchError: $("#batch-error"),
    batchInfo: $("#batch-info"), colFilter: $("#batch-colfilter"), pagers: $$(".b-pager"),
    batchDoc: $("#batch-doc"), bdStatus: $("#bd-status"), bdKv: $("#bd-kv"), bdMsgs: $("#bd-msgs"), bdCount: $("#bd-count"),
    dzBatch: $("#dz-batch"), importInput: $("#import-input"), attachInput: $("#attach-input"), btnImport: $("#btn-import"),
    rejectView: $("#reject-view"), rejectBody: $("#rj-table tbody"), rejectCount: $("#btn-reject-count"),
    analysisView: $("#analysis-view"), errorsView: $("#errors-view"),
  };

  // batch: laufende/letzte Stapelprüfung (null = keine Liste); item: geöffnete Zeile der Liste
  let state = { raw: "", name: "", res: null, filter: "all", batch: null, item: null, loadToken: 0 };

  // Rechnungsart (BT-3), Codeliste UNTDID 1001. Die ersten acht sind die in XRechnung
  // zulässigen Codes (BR-DE-17), die übrigen kommen in EN-16931-/ZUGFeRD-Rechnungen vor.
  const TYPE_LABELS = {
    "326": "Teilrechnung", "380": "Rechnung", "381": "Gutschrift", "384": "Rechnungskorrektur",
    "389": "Selbst ausgestellte Rechnung (Gutschriftverfahren)",
    "875": "Abschlagsrechnung (Bauleistung)", "876": "Teilschlussrechnung (Bauleistung)",
    "877": "Schlussrechnung (Bauleistung)",
    "81": "Gutschrift für Waren oder Dienstleistungen", "82": "Rechnung für Messdienstleistungen",
    "83": "Gutschrift für Finanzanpassungen", "84": "Belastungsanzeige für Finanzanpassungen",
    "261": "Selbst ausgestellte Gutschrift", "262": "Konsolidierte Gutschrift (Waren und Dienstleistungen)",
    "296": "Gutschrift für Preisabweichung", "308": "Delkredere-Gutschrift", "325": "Proformarechnung",
    "383": "Belastungsanzeige", "385": "Konsolidierte Rechnung", "386": "Vorauszahlungsrechnung",
    "387": "Mietrechnung", "388": "Steuerrechnung", "390": "Delkredere-Rechnung",
    "393": "Factoring-Rechnung", "394": "Leasingrechnung", "395": "Konsignationsrechnung",
    "396": "Factoring-Gutschrift", "527": "Selbst ausgestellte Belastungsanzeige",
    "532": "Gutschrift des Spediteurs", "575": "Versicherungsrechnung", "623": "Speditionsrechnung",
    "780": "Frachtrechnung", "935": "Zollrechnung",
  };
  // Object.hasOwn: sonst liefert z.B. Code "constructor" eine Funktion aus Object.prototype
  const typeLabel = (code) => (code != null && Object.hasOwn(TYPE_LABELS, code) ? TYPE_LABELS[code] : null);
  const PAY_LABELS = {
    "1": "Nicht definiert", "10": "Barzahlung", "20": "Scheck", "30": "Überweisung", "31": "Überweisung (vorgeschlagen)",
    "42": "Überweisung auf Bankkonto", "48": "Kartenzahlung", "49": "Lastschrift (SEPA)", "54": "Kreditkarte",
    "55": "Debitkarte", "58": "SEPA-Überweisung", "59": "SEPA-Lastschrift", "68": "Online-Zahlungsdienst",
    "97": "Ausgleich (Verrechnung)", "ZZZ": "Sonstige",
  };

  // Erklärung, wenn kein Prüfszenario greift. Das Profil (header.profile) bestimmt der Server aus der
  // Spezifikationskennung (BT-24); die KoSIT-Prüfkonfiguration 3.0.2 hat Szenarien nur für
  // XRechnung 3.0 (auch Extension und CVD) und reine EN 16931, dazu kommen die ergänzten Szenarien
  // für ZUGFeRD/Factur-X EXTENDED und BASIC (offizielle FeRD-Regeln, Factur-X 1.09.2).
  const NO_SCENARIO = "Die eingebaute KoSIT-Prüfkonfiguration (XRechnung 3.0.2) enthält dafür kein Prüfszenario, "
    + "deshalb hat der Validator die Rechnung nicht gegen Regeln geprüft.";
  const NO_EINVOICE = "Es ist als Buchungshilfe gedacht; nach dem BMF-Schreiben vom 15.10.2024 gilt es in "
    + "Deutschland nicht als E-Rechnung. ";
  // Profile mit ergänzten FeRD-Szenarien: Name und die beiden Kennungen, bei denen das Szenario greift
  const FERD_PROFILES = { EXTENDED: ["EXTENDED", "conformant", "extended"], BASIC: ["BASIC", "compliant", "basic"] };
  // Kennung enthält das Profil, ist aber keine der beiden offiziellen: Szenario greift nicht
  const ferdNoMatch = ([name, rel, key]) => `${name} wird mit den offiziellen ZUGFeRD-/Factur-X-Regeln geprüft, `
    + `aber nur bei einer der Kennungen urn:cen.eu:en16931:2017#${rel}#urn:factur-x.eu:1p0:${key} oder `
    + `urn:cen.eu:en16931:2017#${rel}#urn:zugferd.de:2p0:${key}. Die Kennung dieser Rechnung weicht davon ab, `
    + "deshalb wurde nicht geprüft.";
  // Hinweis, wenn ein FeRD-Szenario geprüft hat: Regelwerk stammt nicht von der KoSIT
  const ferdChecked = ([name]) => `Geprüft mit den offiziellen Regeln für das ZUGFeRD-/Factur-X-Profil ${name} `
    + "(Factur-X 1.09.2 / ZUGFeRD 2.5, Schema und Schematron von FeRD/FNFE-MPE). Sie sind nicht Teil der "
    + "KoSIT-Prüfkonfiguration. Wurde die Rechnung nach einer älteren ZUGFeRD-Version erstellt, können "
    + "einzelne Meldungen auf inzwischen geänderte Regeln zurückgehen.";
  const PROFILE_TEXT = {
    // XRECHNUNG ohne Szenario: Kennung enthält "xrechnung_3.0", passt aber nicht exakt
    XRECHNUNG: "Die Spezifikationskennung (BT-24) sieht nach XRechnung 3.0 aus, stimmt aber nicht genau mit "
      + "einer der Kennungen überein, die die Prüfkonfiguration erwartet (für XRechnung 3.0: "
      + "urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0). Prüfszenarien greifen nur "
      + "bei exakt gleicher Kennung, deshalb wurde nicht geprüft. Häufige Ursache: Tippfehler oder ein "
      + "veraltetes Präfix wie urn:xoev-de:kosit:standard:…",
    XRECHNUNG_ALT: "Die Rechnung nennt eine XRechnung-Version vor 3.0. " + NO_SCENARIO
      + " Die Prüfkonfiguration 3.0.2 deckt nur XRechnung 3.0 ab.",
    MINIMUM: "MINIMUM enthält nur Kopf- und Summendaten, keine Rechnungspositionen und nicht alle Pflichtangaben "
      + "einer Rechnung. " + NO_EINVOICE + NO_SCENARIO,
    BASICWL: "BASIC WL („without lines“) enthält keine Rechnungspositionen und nicht alle Pflichtangaben einer "
      + "Rechnung. " + NO_EINVOICE + NO_SCENARIO,
    BASIC: ferdNoMatch(FERD_PROFILES.BASIC),
    EXTENDED: ferdNoMatch(FERD_PROFILES.EXTENDED),
    PEPPOL: "Peppol BIS Billing ist eine eigene Spezifikation auf Basis der EN 16931. " + NO_SCENARIO
      + " Dafür gibt es eine eigene Prüfkonfiguration von OpenPeppol, die hier nicht enthalten ist.",
    NONE: "Die Rechnung enthält keine Spezifikationskennung (BT-24). Ohne sie kann der Validator kein Prüfszenario auswählen.",
    UNKNOWN: "Die Spezifikationskennung (BT-24) ist unbekannt. " + NO_SCENARIO
      + " Geprüft werden nur XRechnung 3.0 (auch Extension und CVD), reine EN-16931-Rechnungen sowie "
      + "ZUGFeRD/Factur-X EXTENDED und BASIC.",
  };

  /* ------------------------------ Helpers ------------------------------ */

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lc = (s) => (s == null ? "" : String(s).toLowerCase());
  // Text einzeilig: Leerraum zusammenfassen, auf max Zeichen kürzen
  const oneLine = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  // Vom Server bei jedem Hochladen und Ändern verlangt, damit fremde Webseiten das nicht können
  const UI_HEADER = { "X-Requested-With": "XRechnungViewer" };

  /* ----------------------- Zurückweisungsgründe ------------------------ */

  /* Liste der Fehlercodes, die eine Rechnung zurückweisbar machen. Fehler, die nicht auf der Liste
     stehen, gelten als tolerierbar: Hat eine Rechnung nur solche, lautet das Ergebnis "tolerierbar"
     statt "nicht konform". Einträge sind genaue Codes oder Muster mit * (z. B. cvc-*); Groß- und
     Kleinschreibung spielt keine Rolle. Ein genauer Code geht einem Muster vor; als Ausnahme
     (except) nimmt er einen einzelnen Code von einem Muster aus. Die Liste liegt als Datei beim lokalen Server
     (einstellungen/zurueckweisungsgruende.json); ohne Datei gilt die Standardliste aus
     reject-defaults.js. Der offizielle Prüfbericht des Validators bleibt davon unberührt. */
  const REJECT_FORMAT = "xrechnung-viewer/zurueckweisungsgruende";
  const REJECT_MAX = 5000;
  // edits zählt die Änderungen (jede wird gespeichert), dropped: bis zu dieser Änderung nicht speichern,
  // unsaved: das letzte Speichern ist fehlgeschlagen
  const reject = { entries: [], custom: false, exact: new Map(), patterns: [], cache: new Map(), status: "", error: "",
    edits: 0, dropped: 0, unsaved: false };

  // Beliebige Eingabe (Datei, Import, Standardliste) in saubere Einträge { code, note } bringen
  function rejectEntries(raw) {
    const seen = new Set(), out = [];
    for (const x of Array.isArray(raw) ? raw : []) {
      const code = oneLine(typeof x === "string" ? x : x?.code, 120);
      const key = code.toLowerCase();
      if (!code || seen.has(key) || out.length >= REJECT_MAX) continue;
      seen.add(key);
      const e = { code, note: oneLine(typeof x === "string" ? "" : x?.note, 500) };
      if (x?.except === true && !code.includes("*")) e.except = true;   // Ausnahmen nur für genaue Codes
      out.push(e);
    }
    return out;
  }
  const rejectDefaults = () => rejectEntries(window.RejectDefaults?.entries);

  function rejectCompile() {
    reject.exact = new Map();
    reject.patterns = [];
    reject.cache = new Map();
    for (const e of reject.entries) {
      if (!e.code.includes("*")) { reject.exact.set(e.code.toLowerCase(), e); continue; }
      const re = new RegExp("^" + e.code.split("*").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", "i");
      reject.patterns.push({ entry: e, re });
    }
  }

  // Muster der Liste, das auf den Code passt, sonst null
  const rejectPattern = (code) => { const key = lc(code); return reject.patterns.find((p) => p.re.test(key))?.entry || null; };

  // Eintrag der Liste, der für diesen Code gilt (genauer Code vor Muster), sonst null
  function rejectHit(code) {
    const key = lc(code);
    if (!key) return null;
    let hit = reject.cache.get(key);
    if (hit === undefined) {
      hit = reject.exact.get(key) || rejectPattern(key);
      reject.cache.set(key, hit);
    }
    return hit;
  }

  // Einstufung eines Codes. kind: "none" = steht nicht auf der Liste, "except" = Ausnahme von einem
  // Muster, "pattern" = über ein Muster erfasst, "exact" = als genauer Code eingetragen.
  // on: der Code ist ein Zurückweisungsgrund.
  function rejectState(code) {
    const hit = rejectHit(code);
    const kind = !hit ? "none" : hit.except ? "except" : hit.code.includes("*") ? "pattern" : "exact";
    return { hit, kind, on: kind === "pattern" || kind === "exact" };
  }
  const isRejectCode = (code) => rejectState(code).on;

  function rejectSet(entries, custom) {
    reject.entries = entries;
    reject.custom = custom;
    rejectCompile();
  }
  rejectSet(rejectDefaults(), false);   // gilt, bis die gespeicherte Liste geladen ist

  const rejectJson = () => JSON.stringify({ format: REJECT_FORMAT, version: 1, saved: new Date().toISOString(),
    entries: reject.entries }, null, 2) + "\n";

  // JSON-Text einer Liste lesen (Datei des Servers oder Import); wirft bei fremdem Inhalt
  function rejectParse(text) {
    let j;
    try { j = JSON.parse(text); } catch { throw new Error("keine gültige JSON-Datei"); }
    if (j?.format !== REJECT_FORMAT) throw new Error("keine Liste der Zurückweisungsgründe dieses Viewers");
    if (j.version !== 1) throw new Error(`Version ${j.version} wird nicht unterstützt`);
    if (!Array.isArray(j.entries)) throw new Error("Einträge fehlen");
    return rejectEntries(j.entries);
  }

  // Gespeicherte Liste laden. Gespeichert wird erst danach: rejectSaving wartet auf das Laden.
  async function rejectLoad() {
    try {
      const r = await fetch("/api/reject-list");
      if (r.status === 204 || r.status === 404) return;   // keine eigene Liste (404: älterer Server): Standardliste bleibt
      if (!r.ok) throw new Error(`Server antwortet mit ${r.status}`);
      rejectSet(rejectParse(await r.text()), true);
      if (reject.edits > reject.dropped) {
        // Schon vor dem Ende des Ladens geändert: Die Änderung beruht auf der Standardliste und würde
        // die gespeicherte Liste ersetzen. Sie wird deshalb verworfen und nicht gespeichert.
        reject.dropped = reject.edits;
        reject.status = "";
        reject.error = "Die gespeicherte Liste war noch nicht geladen. Die letzte Änderung wurde deshalb verworfen – bitte wiederholen.";
      }
    } catch (e) {
      reject.error = `Die gespeicherte Liste konnte nicht gelesen werden (${e.message}). Es gilt die Standardliste; `
        + "die Datei bleibt unverändert, bis hier etwas geändert wird.";
    }
    rejectApplied();
  }

  // Speichern nacheinander, damit bei schnellen Änderungen der letzte Stand gewinnt.
  // Die Standardliste (reject.custom = false) wird nicht gespeichert, sondern die Datei gelöscht.
  let rejectSaving = Promise.resolve();
  function rejectSave() {
    const reset = !reject.custom, edit = ++reject.edits;
    reject.status = "Speichere…";
    reject.error = "";
    const body = reset ? null : rejectJson();
    rejectSaving = rejectSaving.then(async () => {
      if (edit <= reject.dropped) return;   // beim Laden verworfen (siehe rejectLoad)
      try {
        const r = await fetch("/api/reject-list", { method: reset ? "DELETE" : "PUT",
          headers: { "Content-Type": "application/json", ...UI_HEADER }, body });
        if (!r.ok) throw new Error(r.status === 404 ? "der laufende Server kennt die Liste noch nicht – bitte neu bauen und starten" : `Server antwortet mit ${r.status}`);
        reject.status = reset ? "Standardliste wiederhergestellt." : `Gespeichert um ${new Date().toLocaleTimeString("de-DE")}.`;
        reject.unsaved = false;
      } catch (e) {
        reject.status = "";
        reject.unsaved = true;
        reject.error = `Speichern fehlgeschlagen: ${e.message}. Die Änderung gilt nur, bis die Seite neu geladen wird.`;
      }
      renderRejectHead();
    });
  }

  // Liste geändert: speichern und alles, was vom Ergebnis abhängt, neu einstufen
  // (keepTable: Tabelle des Editors stehen lassen)
  function rejectChanged(keepTable) {
    reject.custom = true;
    rejectCompile();
    rejectSave();
    rejectApplied(keepTable);
  }

  function rejectAdd(code, note, except) {
    const [e] = rejectEntries([{ code, note, except }]);
    if (!e) return false;
    const old = reject.entries.find((x) => lc(x.code) === lc(e.code));
    if (old) { if (e.note) old.note = e.note; if (e.except) old.except = true; else delete old.except; }
    else reject.entries.push(e);
    rejectChanged();
    return true;
  }

  // Einen Code umstufen: Zurückweisungsgrund <-> tolerierbar. Fällt er unter ein Muster, entsteht
  // bzw. verschwindet eine Ausnahme; sonst kommt er auf die Liste oder wird heruntergenommen.
  function rejectToggle(code) {
    const exact = reject.exact.get(lc(code)), pattern = rejectPattern(code);
    if (!exact) rejectAdd(code, "", !!pattern);
    // Eintrag entfernen; bleibt der Code danach über ein Muster Zurückweisungsgrund, stattdessen Ausnahme
    else if (!exact.except && pattern) { exact.except = true; exact.note = ""; rejectChanged(); }
    // Ausnahme ohne passendes Muster (z. B. Muster inzwischen entfernt): Entfernen ließe den Code
    // toleriert, deshalb zum gewöhnlichen Eintrag machen
    else if (exact.except && !pattern) { delete exact.except; exact.note = ""; rejectChanged(); }
    else rejectRemove(code);
  }

  function rejectRemove(code) {
    const key = lc(code);
    const n = reject.entries.length;
    reject.entries = reject.entries.filter((x) => lc(x.code) !== key);
    if (reject.entries.length !== n) rejectChanged();
  }

  // Ergebnis einer Datei mit Fehlern: zurückweisbar, wenn mindestens ein Fehlercode auf der Liste steht
  function errorVerdict(codes) {
    // ohne bekannte Fehlercodes (z. B. alter Import) nicht als tolerierbar ausgeben
    if (!codes.length || codes.some((c) => isRejectCode(c))) {
      return { cls: "err", icon: "✕", title: "Nicht konform – Zurückweisungsgrund liegt vor", short: "nicht konform" };
    }
    return { cls: "tol", icon: "≈", title: "Regelverstöße ohne Zurückweisungsgrund – tolerierbar", short: "tolerierbar" };
  }
  const TOL_TIP = "Fehler vorhanden, aber keiner steht auf der Liste der Zurückweisungsgründe";
  const errorCodes = (msgs) => (msgs || []).filter((x) => x.severity === "error").map((x) => ruleKey(x.code, x.text));

  // digits: höchste Zahl an Nachkommastellen (Einzelpreise dürfen mehr als zwei haben)
  function money(v, cur, digits = 2) {
    if (v == null || v === "") return "–";
    const n = Number(String(v).replace(",", "."));
    if (!isFinite(n)) return esc(v);
    try {
      return new Intl.NumberFormat("de-DE", { style: "currency", currency: cur || "EUR", minimumFractionDigits: 2, maximumFractionDigits: digits }).format(n);
    } catch { return n.toFixed(2) + " " + esc(cur); }
  }

  // Datum als TT.MM.JJJJ (unverändert, wenn es kein erkennbares Datum ist); plainDate ohne HTML-Escaping
  function plainDate(v) {
    if (!v) return null;
    const s = String(v).trim();
    if (/^\d{8}$/.test(s)) return `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)}`;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) { const [y, m, d] = s.slice(0, 10).split("-"); return `${d}.${m}.${y}`; }
    return s;
  }
  const fmtDate = (v) => { const d = plainDate(v); return d == null ? null : esc(d); };

  const dash = (v) => (v == null || v === "" ? "–" : esc(v));

  // Umsatzsteuerkategorie (BT-118/BT-151), Codeliste UNCL 5305 in der EN-16931-Auswahl
  const VAT_CAT_LABELS = {
    S: "Normalsatz / ermäßigter Satz", Z: "Nullsatz", E: "Steuerbefreit",
    AE: "Umkehrung der Steuerschuldnerschaft (Reverse Charge)", K: "Innergemeinschaftliche Lieferung",
    G: "Steuerfreie Ausfuhr", O: "Nicht steuerbar", L: "Kanarische Inseln (IGIC)", M: "Ceuta und Melilla (IPSI)",
  };
  function vatCat(code) {
    if (code == null || code === "") return "–";
    const label = Object.hasOwn(VAT_CAT_LABELS, code) ? VAT_CAT_LABELS[code] : null;
    return `<span class="vat-cat"${label ? ` title="${esc(label)}"` : ""}>${esc(code)}</span>`;
  }
  const pct = (v) => (v == null || v === "" ? "–" : `${esc(v)} %`);

  // Links aus der Rechnung (z.B. BT-124) nur als http(s) zulassen – kein javascript:, data: usw.
  function safeUrl(u) {
    try {
      const url = new URL(String(u).trim());
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
    } catch { return null; }
  }

  // IBAN in Vierergruppen, damit lange Nummern sauber umbrechen
  function fmtIban(v) {
    if (!v) return null;
    const s = String(v).replace(/\s+/g, "").toUpperCase();
    return s.replace(/(.{4})/g, "$1 ").trim();
  }

  function kvRow(label, value) {
    if (value == null || value === "") return "";
    return `<tr><td>${esc(label)}</td><td>${value}</td></tr>`;
  }

  /* ------------------------------ Loading ------------------------------ */

  async function loadSamples() {
    try {
      const r = await fetch("/api/samples");
      const list = await r.json();
      el.sampleList.innerHTML = list.map((s) =>
        `<button class="btn chip" data-id="${esc(s.id)}" title="${esc(s.format)}">
           <span class="chip-fmt">${esc(s.format)}</span>${esc(s.number || s.title)}
         </button>`).join("");
      $$(".chip", el.sampleList).forEach((b) => b.addEventListener("click", () => loadSample(b.dataset.id)));
    } catch { /* egal */ }
  }

  async function loadSample(id) {
    try {
      const r = await fetch("/api/sample?id=" + encodeURIComponent(id));
      if (!r.ok) throw new Error("Beispiel konnte nicht geladen werden");
      const blob = await r.blob();
      await analyzeBlob(blob, id);
    } catch (e) { showError(e.message); }
  }

  function showError(msg) {
    // Beim Öffnen einer Zeile der Liste dort melden, sonst unter der Dropzone
    if (state.batch && location.hash.startsWith("#/liste")) {
      if (location.hash !== "#/liste") history.replaceState(null, "", "#/liste");
      showBatch();
      batchMessage(msg, true);
      return;
    }
    showStart();
    el.dzError.hidden = false;
    el.dzError.textContent = msg;
  }

  async function analyzeFile(file) {
    el.dzError.hidden = true;
    await analyzeBlob(file, file.name);
  }

  async function analyzeText(text, name) {
    await analyzeBlob(new Blob([text], { type: "application/xml" }), name);
  }

  // item: Zeile der Stapelliste, die geöffnet wird (sonst Einzelprüfung von der Startseite)
  async function analyzeBlob(body, name, item = null) {
    state.name = name;
    const token = ++state.loadToken;
    setBusy(true);
    try {
      const r = await fetch("/api/analyze?name=" + encodeURIComponent(name), {
        method: "POST", headers: { "Content-Type": "application/octet-stream", ...UI_HEADER }, body,
      });
      const res = await r.json();
      // inzwischen weiter navigiert (z. B. Zurück während der Prüfung): Ergebnis verwerfen
      if (token !== state.loadToken || (item && location.hash !== "#/liste/" + item.nr)) return;
      if (!res.ok) throw new Error(res.error || "Unbekannter Fehler");
      state.res = res;
      state.raw = res.sourceXml || "";
      state.item = item;
      if (!item) discardBatch();   // neue Einzelprüfung ersetzt eine vorhandene Liste
      if (res.kind === "pdf") renderPlainPdf(res, body);
      else render(res);
      if (item) showView("result");
      else go("#/rechnung");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      if (token === state.loadToken) showError(e.message);
    } finally {
      if (token === state.loadToken) setBusy(false);
    }
  }

  function setBusy(on) {
    el.btnBrowse.disabled = on;
    el.btnBrowse.textContent = on ? "Prüfe…" : "Dateien auswählen…";
    el.btnFolder.disabled = on;
    el.btnImport.disabled = on;
    if (on) { el.dzError.hidden = true; el.batchError.hidden = true; }
  }

  /* ------------------------------ Render ------------------------------- */

  // Reines PDF ohne Rechnungsdaten: Hinweis, Eckdaten und das PDF aus der lokalen Datei.
  // Der Typ wird fest auf PDF gesetzt, damit eine umbenannte HTML-Datei nie als Seite im
  // Ursprung der App läuft. Kein sandbox-Attribut am iframe: damit blockiert Chrome den PDF-Viewer.
  function renderPlainPdf(res, body) {
    setPlainMode(true);
    el.status.className = "status warn";
    el.status.innerHTML = `
      <div class="status-icon">!</div>
      <div>
        <div class="status-title">Keine elektronische Rechnung</div>
        <div class="status-sub">PDF ohne eingebettete Rechnungsdaten (kein ZUGFeRD/Factur-X) · nicht geprüft</div>
      </div>
      <div class="status-file">${esc(res.fileName)}
        ${state.item ? `<button class="btn small" id="btn-back">← Zur Liste</button>` : ""}
        <button class="btn small" id="btn-new">Neue Datei</button></div>`;
    $("#btn-new").addEventListener("click", () => go(""));
    $("#btn-back")?.addEventListener("click", backToList);

    const i = res.pdfInfo || {};
    const rows = [
      ["Seiten", i.pages],
      ["PDF-Version", i.version],
      ["PDF/A", i.pdfa || "nein"],
      ["Titel", i.title],
      ["Autor", i.author],
      ["Erstellt mit", [i.creator, i.producer].filter(Boolean).join(" · ")],
      ["Erstellt am", i.created ? new Date(i.created).toLocaleString("de-DE") : ""],
      ["Textebene", i.hasText == null ? "" : i.hasText ? "vorhanden" : "keine – vermutlich gescannt"],
      ["Eingebettete Dateien", (i.embeddedFiles || []).join(", ")],
      ["Dateigröße", `${(res.sizeBytes / 1024).toFixed(1)} KB`],
    ].filter(([, v]) => v != null && v !== "");
    el.plainKv.innerHTML = rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");

    if (state.pdfUrl) URL.revokeObjectURL(state.pdfUrl);
    state.pdfUrl = URL.createObjectURL(new Blob([body], { type: "application/pdf" }));
    el.plainFrame.src = state.pdfUrl;
  }

  // Zwischen Rechnungsansicht und PDF-Ansicht umschalten
  function setPlainMode(on) {
    el.plainPdf.hidden = !on;
    el.resultLayout.hidden = on;
    el.profileNote.hidden = true;   // render() blendet ihn bei Bedarf wieder ein
    if (!on && state.pdfUrl) {
      el.plainFrame.removeAttribute("src");
      URL.revokeObjectURL(state.pdfUrl);
      state.pdfUrl = null;
    }
  }

  function render(res) {
    setPlainMode(false);
    const m = res.model, v = res.validation;
    renderStatus(m, v, res);
    renderKpis(m);
    renderFlow(m);
    renderParties(m);
    renderDoc(m, res);
    renderAttachments(res);
    renderPayment(m);
    renderVat(m);
    renderDocLevel(m);
    renderLines(m);
    renderProfileNote(m, v);
    renderPdfChecks(res.pdfCheck);
    renderValidation(v);
    showTab("validation");
    $$(".btn-report-dl").forEach((b) => { b.hidden = !v.reportHtml; });
    el.officialFrame.srcdoc = withTypeLabel(res.officialHtml) || "<p>Keine Darstellung erzeugt.</p>";
    el.reportFrame.srcdoc = v.reportHtml || "<p>Kein Prüfbericht vorhanden.</p>";
    const isPdf = (res.container || "").startsWith("PDF");
    el.xmlMeta.textContent = `${res.fileName} · ${(res.sizeBytes / 1024).toFixed(1)} KB · ${res.format}`
      + (isPdf ? ` · XML aus PDF extrahiert (${res.embeddedName || "Anhang"})` : "");
    // XML-Ansicht erst beim ersten Öffnen des Tabs aufbauen (große Dateien: viele Zeilen)
    el.xmlView.innerHTML = "";
    state.xmlShown = false;
    state.hlRow = null;
  }

  function renderXml() {
    state.xmlShown = true;
    el.xmlView.innerHTML = splitLines(highlightXml(state.raw)).map((l, i) =>
      `<div class="xl" id="xl-${i + 1}"><span class="ln">${i + 1}</span><span class="lc">${l}</span></div>`).join("");
  }

  // Ohne passendes Szenario prüft der Validator nichts: erklären, welches Profil vorliegt und warum.
  // Bei EXTENDED/BASIC mit Szenario: darauf hinweisen, dass die Regeln von FeRD stammen, nicht von der KoSIT.
  function renderProfileNote(m, v) {
    const h = m.header || {};
    const ferd = v.scenario ? FERD_PROFILES[h.profile] : null;
    if ((v.scenario && !ferd) || v.error) { el.profileNote.hidden = true; return; }
    el.profileNote.hidden = false;
    el.profileNote.classList.toggle("info", !!ferd);
    el.profileNote.innerHTML = `<div class="pn-head">Erkanntes Profil: ${esc(h.profileName)}</div>
      <p>${esc(ferd ? ferdChecked(ferd) : PROFILE_TEXT[h.profile] || NO_SCENARIO)}</p>
      ${m.header?.specId ? `<p class="pn-id">Spezifikationskennung (BT-24): <code>${esc(m.header.specId)}</code></p>` : ""}`;
  }

  function renderPdfChecks(pc) {
    if (!pc) { el.pdfCard.hidden = true; return; }
    el.pdfCard.hidden = false;
    const checks = pc.checks || [];
    const has = (st) => checks.some((c) => c.status === st);
    const n = checks.filter((c) => c.status !== "ok").length;
    el.pdfCount.textContent = n ? `${n} Auffälligkeit${n === 1 ? "" : "en"}` : "keine Auffälligkeiten";
    el.pdfCount.className = "count " + (has("fail") ? "fail" : has("warn") ? "warn" : "ok");
    const icon = { ok: "✓", fail: "✕", warn: "!" };
    el.pdfChecks.innerHTML = checks.map((c) => `<li class="pc-${esc(c.status)}">
      <span class="pc-icon">${icon[c.status] || "?"}</span>
      <span class="pc-body"><span class="pc-label">${esc(c.label)}</span>
      <span class="pc-detail">${esc(c.detail)}</span></span></li>`).join("");
  }

  function downloadReport() {
    const html = state.res?.validation?.reportHtml;
    if (!html) return;
    const base = (state.res.fileName || "rechnung").replace(/\.[^.]+$/, "");
    saveBlob(new Blob(["<!DOCTYPE html>\n" + html], { type: "text/html;charset=utf-8" }), `${base}-pruefbericht.html`);
  }

  function showTab(name) {
    $$(".tab-btn").forEach((x) => x.classList.toggle("active", x.dataset.tab === name));
    $$(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === "tab-" + name));
    if (name === "xml" && !state.xmlShown && state.res) renderXml();
  }

  // Zur Zeile im XML-Quelltext springen und sie markieren
  function gotoLine(n) {
    showTab("xml");
    const row = document.getElementById("xl-" + n);
    if (!row) return;
    state.hlRow?.classList.remove("hl");
    row.classList.add("hl");
    state.hlRow = row;
    // ohne "smooth": mit content-visibility (style.css) sind die Zeilenhöhen vorher nur geschätzt,
    // eine animierte Bewegung landet dann neben dem Ziel
    row.scrollIntoView({ block: "center", behavior: "instant" });
  }

  // Die KoSIT-Darstellung zeigt bei "Rechnungsart" (BT-3) nur den Code; Bezeichnung ergänzen.
  function withTypeLabel(html) {
    if (!html) return html;
    return html.replace(/(<div data-title="BT-3"[^>]*>)\s*([0-9]+)\s*(<\/div>)/g, (m, open, code, close) => {
      const label = typeLabel(code);
      return label ? `${open}${code} – ${esc(label)}${close}` : m;
    });
  }

  const CONFORM_TITLE = { XRECHNUNG: "Konform zur XRechnung 3.0.2", EXTENDED: "Konform zu ZUGFeRD/Factur-X EXTENDED",
    BASIC: "Konform zu ZUGFeRD/Factur-X BASIC" };

  // Gesamturteil für Statusbanner und Stapelliste (short = Kurzform für die Tabelle)
  function verdict(m, v) {
    const errs = v.summary?.error || 0;
    if (v.error) return { cls: "warn", icon: "!", title: "Prüfung fehlgeschlagen", short: "Prüfung fehlgeschlagen" };
    // Kein Szenario: der Validator hat nichts geprüft (und empfiehlt Zurückweisen) – nicht "konform" melden
    if (!v.scenario) return { cls: "warn", icon: "?", title: "Nicht geprüft – kein Prüfszenario für dieses Profil", short: "nicht geprüft" };
    // Bei reiner EN 16931 (Szenario "EN16931 (CII)" usw.) laufen die XRechnung-Regeln nicht mit
    if (errs === 0) return { cls: "ok", icon: "✓", title: CONFORM_TITLE[m.header?.profile] || "Konform zur EN 16931", short: "konform" };
    // Fehler vorhanden: nach der Liste der Zurückweisungsgründe "nicht konform" oder "tolerierbar"
    return errorVerdict(errorCodes(v.messages));
  }

  function renderStatus(m, v, res) {
    const s = v.summary || {};
    const errs = s.error || 0, warns = s.warning || 0, infos = s.information || 0;
    const { cls, icon, title } = verdict(m, v);

    const parts = [];
    const rej = errorCodes(v.messages).filter(isRejectCode).length;
    if (errs) parts.push(`${errs} Fehler (${rej ? `${rej} mit Zurückweisungsgrund` : "kein Zurückweisungsgrund"})`);
    if (warns) parts.push(`${warns} Warnung${warns === 1 ? "" : "en"}`);
    if (infos) parts.push(`${infos} Hinweis${infos === 1 ? "" : "e"}`);
    const counts = parts.length ? parts.join(" · ") : (v.scenario ? "keine Auffälligkeiten" : "keine Regelprüfung");
    const scen = v.scenario ? `Erkanntes Szenario: ${esc(v.scenario)}` : (v.error ? esc(v.error).split("\n")[0]
      : `Profil: ${esc(m.header?.profileName)}`);

    el.status.className = "status " + cls;
    el.status.innerHTML = `
      <div class="status-icon">${icon}</div>
      <div>
        <div class="status-title">${esc(title)}</div>
        <div class="status-sub">${scen} · ${counts}</div>
      </div>
      <div class="status-file">${esc(res.fileName)}
        ${state.item ? `<button class="btn small" id="btn-back">← Zur Liste</button>` : ""}
        <button class="btn small" id="btn-new">Neue Datei</button></div>`;
    $("#btn-new").addEventListener("click", () => go(""));
    $("#btn-back")?.addEventListener("click", backToList);
  }

  function renderKpis(m) {
    const t = m.totals || {}, cur = m.header?.currency;
    const kpis = [
      { label: "Zu zahlen", value: money(t.due ?? t.grandTotal, cur), hero: true },
      { label: "Gesamtbetrag brutto", value: money(t.grandTotal, cur) },
      { label: "Nettobetrag Positionen", value: money(t.lineNet, cur) },
      { label: "MwSt gesamt", value: money(t.taxTotal, cur) },
      { label: "Fällig am", value: fmtDate(m.header?.dueDate) || "–" },
    ];
    el.kpis.innerHTML = kpis.map((k) =>
      `<div class="kpi ${k.hero ? "hero" : ""}"><div class="kpi-label">${esc(k.label)}</div><div class="kpi-value">${k.value}</div></div>`).join("");
  }

  function flowParty(role, p, dim) {
    if (!p || !p.name) return "";
    const sub = [p.address?.line1, [p.address?.postCode, p.address?.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return `<div class="flow-party ${dim ? "dim" : ""}">
      <div class="fp-role">${esc(role)}</div>
      <div class="fp-name">${esc(p.name)}</div>
      ${sub ? `<div class="fp-sub">${esc(sub)}</div>` : ""}
    </div>`;
  }

  function renderFlow(m) {
    const h = m.header || {}, cur = h.currency;
    const amount = money(m.totals?.due ?? m.totals?.grandTotal, cur);
    const tlabel = typeLabel(h.typeCode) || "Dokument";
    let html = flowParty("Verkäufer", m.seller, false);
    html += `<div class="flow-arrow"><div class="fa-chip">${esc(tlabel)} ${esc(h.number || "")}
      <small>${esc(fmtDate(h.issueDate) || "")} · ${amount}</small></div></div>`;
    html += flowParty("Käufer", m.buyer, false);
    if (m.delivery?.name || m.delivery?.address) {
      const d = m.delivery;
      html += `<div style="margin-top:10px">${flowParty("Leistungsempfänger", { name: d.name || "Abweichende Lieferadresse", address: d.address }, true)}</div>`;
    }
    const payee = m.payee;
    if (payee?.name && payee.name !== m.seller?.name) {
      html += `<div style="margin-top:8px">${flowParty("Zahlungsempfänger", payee, true)}</div>`;
    }
    el.flow.innerHTML = html;
  }

  function partyBlock(title, p, extra) {
    if (!p || (!p.name && !p.address?.line1)) return "";
    const a = p.address || {};
    const lines = [a.line1, a.line2, a.line3, [a.postCode, a.city].filter(Boolean).join(" "), a.country]
      .filter(Boolean).map(esc).join("<br>");
    const ids = [];
    if (p.vatId) ids.push(`USt-IdNr.: ${esc(p.vatId)}`);
    if (p.taxId) ids.push(`Steuernr.: ${esc(p.taxId)}`);
    if (p.legalId) ids.push(`Register: ${esc(p.legalId)}`);
    if (p.identifier) ids.push(`ID: ${esc(p.identifier)}`);
    if (p.electronicAddress) ids.push(`E-Mail/Endpoint: ${esc(p.electronicAddress)}`);
    if (p.contact) {
      const c = [p.contact.point, p.contact.phone, p.contact.email].filter(Boolean).map(esc).join(" · ");
      if (c) ids.push(`Kontakt: ${c}`);
    }
    return `<div class="party"><div class="party-role">${esc(title)}</div>
      <div class="party-name">${dash(p.name)}</div>
      ${ids.length ? `<div class="party-ids">${ids.join("<br>")}</div>` : ""}
      ${lines ? `<div class="party-addr">${lines}</div>` : ""}
      ${extra || ""}</div>`;
  }

  function renderParties(m) {
    el.parties.innerHTML =
      partyBlock("Verkäufer (BT-27)", m.seller) +
      partyBlock("Käufer (BT-44)", m.buyer) +
      partyBlock("Zahlungsempfänger", m.payee) +
      (m.delivery ? partyBlock("Leistungsempfänger", { name: m.delivery.name, address: m.delivery.address }) : "");
  }

  function renderDoc(m, res) {
    const h = m.header || {};
    const rows = [
      ["Dokumenttyp", `${dash(typeLabel(h.typeCode) || "Unbekannte Rechnungsart")} (Code ${dash(h.typeCode)})`],
      ["Rechnungsnummer", dash(h.number)],
      ["Rechnungsdatum", fmtDate(h.issueDate)],
      ["Währung", dash(h.currency)],
      ["Leitweg-ID / Buyer Reference", dash(h.buyerReference)],
      ["Bestellnummer", dash(h.orderRef)],
      ["Bezug auf Rechnung", (h.precedingInvoices || []).map((p) =>
        esc(p.number) + (p.date ? ` vom ${fmtDate(p.date)}` : "")).join("<br>")],
      ["Vertragsnummer", dash(h.contractRef)],
      ["Projekt", dash(h.projectRef)],
      ["Leistungsdatum", fmtDate(h.deliveryDate)],
      ["Leistungszeitraum", h.periodStart || h.periodEnd ? `${fmtDate(h.periodStart) || "…"} – ${fmtDate(h.periodEnd) || "…"}` : null],
      ["Zahlungsbedingungen", dash(h.paymentTerms)],
      ["Profil", h.specId ? `${esc(h.profileName)}<div class="line-sub mono">${esc(h.specId)}</div>` : "–"],
      ["Prozess", dash(h.processType)],
    ];
    el.docKv.innerHTML = rows.map(([k, v]) => kvRow(k, v)).join("");
    const notes = (h.notes || []).map((n) => `<div class="note">${esc(n.text)}</div>`).join("");
    if (notes) el.docKv.insertAdjacentHTML("beforeend", kvRow("Bemerkungen", notes));
  }

  function renderAttachments(res) {
    const list = res.model?.attachments || [];
    if (!list.length) { el.attachCard.hidden = true; return; }
    el.attachCard.hidden = false;
    const icon = (mime) => {
      if (!mime) return "📎";
      if (mime.startsWith("image/")) return "🖼️";
      if (mime.includes("pdf")) return "📄";
      if (mime.startsWith("text/") || mime.includes("xml")) return "📝";
      return "📎";
    };
    const size = (n) => {
      if (n == null) return null;
      if (n < 1024) return n + " B";
      if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
      return (n / 1048576).toFixed(1) + " MB";
    };
    el.attachments.innerHTML = list.map((a) => {
      const name = a.filename || a.reference || (a.external ? "Externes Dokument" : "Anlage");
      const meta = [a.mime, size(a.sizeBytes), a.description, a.external].filter(Boolean).map(esc).join(" · ");
      const href = (a.index != null && res.analysisId)
        ? `/api/attachment?id=${encodeURIComponent(res.analysisId)}&i=${a.index}`
        : (a.external ? safeUrl(a.external) : null);
      const body = `<span class="att-icon">${icon(a.mime)}</span>
        <span class="att-body">
          <span class="att-name">${esc(name)}</span>
          ${meta ? `<span class="att-meta">${meta}</span>` : ""}
        </span>
        ${href ? `<span class="att-open">${a.index == null ? "Link ↗" : a.inline ? "öffnen ↗" : "herunterladen ↓"}</span>` : ""}`;
      if (!href) return `<div class="att">${body}</div>`;
      // Typen, die der Server nur als Download ausliefert, nicht in einem (leeren) neuen Tab öffnen
      const target = a.index != null && !a.inline ? `download="${esc(name)}"` : `target="_blank" rel="noopener"`;
      return `<a class="att" href="${esc(href)}" ${target}>${body}</a>`;
    }).join("");
  }

  function renderPayment(m) {
    const p = m.payment;
    if (!p) { el.paymentCard.hidden = true; return; }
    el.paymentCard.hidden = false;
    const code = p.meansCode;
    const label = code != null && Object.hasOwn(PAY_LABELS, code) ? `${PAY_LABELS[code]} (${esc(code)})` : dash(code);
    el.paymentKv.innerHTML = [
      kvRow("Zahlungsart", label),
      kvRow("Fällig am", fmtDate(p.dueDate)),
      kvRow("IBAN", p.account ? `<span class="mono">${esc(fmtIban(p.account))}</span>` : null),
      kvRow("BIC", p.bic ? `<span class="mono">${esc(p.bic)}</span>` : null),
      kvRow("Kontoinhaber", dash(p.accountName)),
      kvRow("Mandatsreferenz", dash(p.mandateRef)),
      kvRow("Zahlungsreferenz", dash(p.reference)),
      kvRow("Verwendungszweck", dash(p.remittance)),
    ].join("");
  }

  function renderVat(m) {
    const cur = m.header?.currency;
    const rows = (m.vat || []).map((v) => {
      const main = `<tr>
        <td>${vatCat(v.category)}</td>
        <td class="r">${money(v.basis, cur)}</td>
        <td class="r">${v.rate != null ? esc(v.rate) + " %" : "–"}</td>
        <td class="r strong">${money(v.amount, cur)}</td></tr>`;
      const reason = v.exemptionReason
        ? `<tr><td colspan="4" class="line-sub">Befreiungsgrund: ${esc(v.exemptionReason)}</td></tr>`
        : "";
      return main + reason;
    }).join("");
    el.vatTable.innerHTML = rows || `<tr><td colspan="4" class="line-sub">Keine Angaben</td></tr>`;
  }

  function renderDocLevel(m) {
    const cur = m.header?.currency;
    const all = [
      ...(m.docAllowances || []).map((a) => ({ ...a, kind: "Rabatt" })),
      ...(m.docCharges || []).map((a) => ({ ...a, kind: "Zuschlag" })),
    ];
    if (!all.length) { el.docLevelCard.hidden = true; return; }
    el.docLevelCard.hidden = false;
    el.docLevel.innerHTML = all.map((a) => `<div class="adj">
      <span class="adj-kind ${a.kind === "Rabatt" ? "neg" : "pos"}">${a.kind}</span>
      <span class="adj-reason">${dash(a.reason || a.reasonCode)}</span>
      <span class="adj-amount">${money(a.amount, cur)}</span></div>`).join("");
  }

  function renderLines(m) {
    const cur = m.header?.currency;
    const lines = m.lines || [];
    const subCount = m.subLineCount || 0;
    el.lineCount.textContent = subCount ? `${lines.length} + ${subCount} Unterpos.` : lines.length;
    el.linesTable.innerHTML = lines.map((l) => lineRows(l, cur, 0)).join("")
      || `<tr><td colspan="8" class="line-sub">Keine Positionen</td></tr>`;
  }

  const toNum = (v) => (v == null || v === "" ? NaN : Number(String(v).replace(",", ".")));

  // Art der Position bei ZUGFeRD/Factur-X EXTENDED (BT-X-8); DETAIL ist der Normalfall
  const LINE_TYPE_LABELS = { GROUP: "Zwischensumme", INFORMATION: "nur Information" };

  // Zeile einer Position, gefolgt von ihren Unterpositionen (beliebig tief)
  function lineRows(l, cur, depth) {
    const it = l.item || {}, sub = depth > 0;
    const info = (html, cls = "") => `<div class="line-sub${cls}">${html}</div>`;
    const type = Object.hasOwn(LINE_TYPE_LABELS, l.lineType) ? LINE_TYPE_LABELS[l.lineType] : null;
    const details = [
      type ? info(esc(type)) : "",
      it.description ? info(esc(it.description)) : "",
      it.sellerId ? info(`Art.-Nr. ${esc(it.sellerId)}`, " mono") : "",
      l.periodStart || l.periodEnd
        ? info(`Leistungszeitraum: ${fmtDate(l.periodStart) || "…"} – ${fmtDate(l.periodEnd) || "…"}`) : "",
      ...(l.allowances || []).map((a) => info(lineAdjustment("Rabatt", "−", a, cur))),
      ...(l.charges || []).map((a) => info(lineAdjustment("Zuschlag", "+", a, cur))),
    ].join("");

    let amount = money(l.netAmount, cur);
    if (sub && l.netAmount == null) {
      // CII-Unterpositionen tragen keinen Betrag: aus Menge und Preis berechnen
      const base = toNum(l.price?.baseQty);
      const total = toNum(l.qty) * toNum(l.price?.netPrice) / (base > 0 ? base : 1);
      if (isFinite(total)) amount = money(total, cur) + info("berechnet");
    }
    // Einrückung je Ebene, begrenzt, damit die Bezeichnung lesbar bleibt
    const indent = sub ? ` style="padding-left:${8 + 14 * Math.min(depth, 6)}px"` : "";
    const name = it.name || l.objectId || (sub ? "Unterposition" : "–");
    return `<tr${sub ? ' class="sub-row"' : ""}>
        <td class="mono">${dash(l.id)}</td>
        <td class="line-name"${indent}><div>${sub ? '<span class="sub-arrow">↳</span>' : ""}${esc(name)}</div>${details}</td>
        <td class="r">${dash(l.qty)}</td>
        <td>${dash(l.unit)}</td>
        <td class="r">${priceCell(l, cur)}</td>
        <td>${vatCat(l.vatCategory)}</td>
        <td class="r">${pct(l.vatRate)}</td>
        <td class="r${sub ? "" : " strong"}">${amount}</td></tr>`
      + (l.subLines || []).map((s) => lineRows(s, cur, depth + 1)).join("");
  }

  // Nettopreis, dazu Preisbasismenge (BT-149, z. B. "je 100 H87") und Preisnachlass (BT-147/BT-148)
  function priceCell(l, cur) {
    const p = l.price || {};
    let html = money(p.netPrice, cur, 6);
    const base = toNum(p.baseQty);
    if (isFinite(base) && base !== 1) html += `<div class="line-sub">je ${esc(p.baseQty)} ${esc(p.baseUnit || l.unit || "")}</div>`;
    if (toNum(p.discount)) {
      html += `<div class="line-sub">${p.grossPrice ? `Listenpreis ${money(p.grossPrice, cur, 6)}, ` : ""}Nachlass ${money(p.discount, cur, 6)}</div>`;
    }
    return html;
  }

  // Rabatt oder Zuschlag einer Position (BG-27/BG-28)
  function lineAdjustment(kind, sign, a, cur) {
    const reason = a.reason || a.reasonCode;
    const calc = a.percentage != null
      ? ` (${esc(a.percentage)} %${a.baseAmount != null ? ` von ${money(a.baseAmount, cur)}` : ""})` : "";
    return `${kind}${reason ? `: ${esc(reason)}` : ""}${calc} ${sign}${money(a.amount, cur)}`;
  }

  function renderValidation(v) {
    const msgs = v.messages || [];
    const s = v.summary || {};
    const errs = s.error || 0;
    el.valCount.textContent = msgs.length;
    el.valCount.className = "pill " + (errs ? "" : "ok");
    if (!msgs.length) {
      el.validation.innerHTML = `<div class="val-empty">${v.error ? esc(v.error)
        : v.scenario ? "✓ Keine Regelverstöße gefunden."
        : "Keine Regelprüfung durchgeführt – für dieses Profil gibt es kein Prüfszenario (siehe Hinweis oben)."}</div>`;
      return;
    }
    redrawMsgs(el.validation, valGroupsHtml(msgs, state.filter, true));
  }

  // Meldungen gruppiert: Fehler getrennt nach der Liste der Zurückweisungsgründe, dann Warnungen
  // und Hinweise; withGoto: Sprung in den XML-Quelltext anbieten
  function valGroupsHtml(msgs, filter, withGoto) {
    const isRej = (m) => isRejectCode(ruleKey(m.code, m.text));
    // Kennung je Meldung, gleiche Meldungen durchgezählt (siehe redrawMsgs)
    const seen = new Map(), keys = new Map();
    for (const m of msgs) { const k = msgKey(m), n = seen.get(k) || 0; seen.set(k, n + 1); keys.set(m, `${k}|${n}`); }
    const groups = [
      ["error", "error", "Zurückweisungsgründe", "Fehler, die auf der Liste der Zurückweisungsgründe stehen.", isRej],
      ["error", "tol", "Fehler ohne Zurückweisungsgrund", "Regelverstöße, die nicht auf der Liste stehen – tolerierbar.", (m) => !isRej(m)],
      ["warning", "warning", "Warnungen", "Empfehlungen – das Dokument bleibt formal gültig.", () => true],
      ["information", "information", "Hinweise", "Zusätzliche Informationen zur Rechnung.", () => true],
    ];
    return groups.map(([sev, cls, title, desc, test]) => {
      const list = msgs.filter((m) => m.severity === sev && test(m));
      if (!list.length) return "";
      const shown = filter === "all" || filter === sev;
      if (!shown) return "";
      return `<div class="val-group sev-${cls}">
        <div class="val-group-head">${esc(title)}<span class="vg-count">${list.length} · ${esc(desc)}</span></div>
        ${list.map((m) => `<div class="val-item" data-open="0" data-key="${esc(keys.get(m))}">
          <div class="val-item-head">
            <span class="val-code">${dash(m.code)}</span>
            <span class="val-name">${esc(shortText(m.text))}</span>
            <span class="val-loc">${m.line ? `Zeile ${esc(m.line)}` : dash(m.pos)}</span>
          </div>
          <div class="val-detail">
            <div>${esc(m.text || "")}</div>
            ${m.path ? `<div class="val-path">Pfad: <code>${esc(m.path)}</code></div>` : ""}
            ${m.line && withGoto ? `<button class="btn small val-goto" data-line="${esc(m.line)}">Zur Stelle im XML (Zeile ${esc(m.line)}${m.column ? `, Spalte ${esc(m.column)}` : ""}) →</button>` : ""}
            ${sev === "error" ? rejectInfo(m) : ""}
            ${ruleInfo(m)}
          </div>
        </div>`).join("")}
      </div>`;
    }).join("") || `<div class="val-empty">Keine Einträge für diesen Filter.</div>`;
  }

  // Kennung einer Meldung, um aufgeklappte Meldungen nach dem Neuzeichnen wieder zu öffnen
  const msgKey = (m) => [m.severity, m.code, m.pos, m.path, m.line].map((x) => x ?? "").join("|");

  // Einstufung eines Fehlers nach der Liste, mit Knopf zum Umstufen
  function rejectInfo(m) {
    if (!m.code) return "";
    const { hit, kind, on } = rejectState(m.code);
    const code = `<code>${esc(m.code)}</code>`, note = hit?.note ? ` – ${esc(hit.note)}` : "";
    const text = {
      none: `<b>Kein Zurückweisungsgrund:</b> ${code} steht nicht auf der Liste.`,
      except: `<b>Kein Zurückweisungsgrund:</b> ${code} ist als Ausnahme von einem Muster eingetragen${note}.`,
      pattern: `<b>Zurückweisungsgrund</b> über das Muster <code>${esc(hit?.code)}</code>${note}.`,
      exact: `<b>Zurückweisungsgrund:</b> ${code} steht auf der Liste${note}.`,
    }[kind];
    return `<div class="val-reject${on ? " on" : ""}"><span>${text}</span>
      <button class="btn small" data-rj-toggle="${esc(m.code)}">${on ? "Künftig tolerieren" : "Als Zurückweisungsgrund aufnehmen"}</button>
      <button class="btn small" data-rj-open>Liste bearbeiten</button></div>`;
  }

  // Klicks auf die Knöpfe zur Liste der Zurückweisungsgründe: Code umstufen, Editor öffnen
  function rejectClick(e) {
    const toggle = e.target.closest("[data-rj-toggle]"), open = e.target.closest("[data-rj-open]");
    if (toggle) rejectToggle(toggle.dataset.rjToggle);
    else if (open) openReject();
    return !!(toggle || open);
  }

  // Meldungsliste neu zeichnen und aufgeklappte Meldungen offen lassen
  function redrawMsgs(box, html) {
    const open = new Set($$(".val-item.open", box).map((x) => x.dataset.key));
    box.innerHTML = html;
    if (open.size) $$(".val-item", box).forEach((x) => { if (open.has(x.dataset.key)) { x.classList.add("open"); x.dataset.open = "1"; } });
  }

  // Meldung auf-/zuklappen (Klick auf die Kopfzeile)
  function toggleValItem(e) {
    const head = e.target.closest(".val-item-head");
    if (!head) return false;
    const item = head.parentElement;
    item.dataset.open = item.dataset.open === "1" ? "0" : "1";
    item.classList.toggle("open");
    return true;
  }

  // Ergänzende deutsche Erklärung (rule-explanations.js); die Originalmeldung bleibt unverändert.
  function ruleInfo(m) {
    const info = window.RuleInfo && window.RuleInfo.explain(m.code, m.text);
    if (!info) return "";
    return `<div class="val-info">
      <div class="val-info-head">ℹ Erklärung <span>(inoffiziell, vom Viewer ergänzt)</span></div>
      ${info.detail ? `<p>${esc(info.detail)}</p>` : ""}
      ${info.family ? `<p class="val-info-fam">${esc(info.family)}</p>` : ""}
    </div>`;
  }

  function shortText(t) {
    const m = /^\[([A-Za-z0-9._-]+)\]\s*-?\s*(.*)$/s.exec(t || "");
    return m ? m[2] : (t || "");
  }

  /* --------------------------- XML highlight --------------------------- */

  function highlightXml(xml) {
    let s = esc(xml);
    s = s.replace(/&lt;!--[\s\S]*?--&gt;/g, (m) => `<span class="xml-com">${m}</span>`);
    s = s.replace(/&lt;(\/?)([A-Za-z_][\w:.-]*)([\s\S]*?)&gt;/g, (m, slash, name, rest) => {
      const attrs = rest.replace(/([A-Za-z_][\w:.-]*)=("[^"]*")/g,
        (mm, k, v) => `<span class="xml-attr">${k}</span>=<span class="xml-val">${v}</span>`);
      return `&lt;${slash}<span class="xml-tag">${name}</span>${attrs}&gt;`;
    });
    return s;
  }

  // Hervorgehobenes HTML in Zeilen teilen. Spans (Tags, Kommentare) können über Zeilenumbrüche
  // reichen: am Zeilenende schließen und in der nächsten Zeile wieder öffnen.
  function splitLines(html) {
    const out = [], stack = [];
    // Zeilenenden wie der XML-Parser zählen (auch reines CR), damit die Zeilennummern vom Server passen
    const re = /<span[^>]*>|<\/span>|\r\n?|\n/g;
    let cur = "", last = 0, m;
    while ((m = re.exec(html))) {
      cur += html.slice(last, m.index);
      last = re.lastIndex;
      const t = m[0];
      if (t[0] === "<") {
        if (t[1] === "/") stack.pop(); else stack.push(t);
        cur += t;
      } else {
        out.push(cur + "</span>".repeat(stack.length));
        cur = stack.join("");
      }
    }
    out.push(cur + html.slice(last));
    return out;
  }

  /* ----------------------------- Ansichten ------------------------------ */

  // Adressen: "" Start, #/rechnung Einzelprüfung, #/liste Stapelliste, #/liste/<Nr.> Zeile der Liste,
  // #/auswertung Auswertung der Stapelliste, #/fehler Fehleranalyse, #/zurueckweisung Zurückweisungsgründe.
  // So funktionieren Zurück/Vor des Browsers, und die Liste ist eine eigene Seite.
  function showView(name) {
    el.dropzone.hidden = name !== "start";
    el.batch.hidden = name !== "batch";
    el.batchDoc.hidden = name !== "doc";
    el.result.hidden = name !== "result";
    el.rejectView.hidden = name !== "reject";
    el.analysisView.hidden = name !== "analysis";
    el.errorsView.hidden = name !== "errors";
  }

  function go(hash) {
    if (location.hash === hash) { route(); return; }
    if (hash) { location.hash = hash; return; }   // hashchange ruft route() auf
    history.pushState(null, "", location.pathname + location.search);
    route();
  }

  function route() {
    const h = location.hash, b = state.batch;
    const m = /^#\/liste\/(\d+)$/.exec(h);
    if (m && b) { openItem(b, Number(m[1])); return; }
    if (h === "#/liste" && b) { showBatch(); return; }
    if (h === "#/auswertung" && b) { showAnalysis(); return; }
    if (h === "#/fehler" && b) { showErrors(); return; }
    if (h === "#/rechnung" && state.res && !state.item) { showView("result"); return; }
    if (h === "#/zurueckweisung") { showReject(); return; }
    // unbekannte Adresse oder Zustand verloren (z. B. nach dem Neuladen): Startseite
    if (h) history.replaceState(null, "", location.pathname + location.search);
    showStart();
  }

  function showStart() {
    showView("start");
    const b = state.batch;
    el.dzBatch.hidden = !b;
    if (b) {
      el.dzBatch.innerHTML = `Stapelprüfung mit ${fmtInt(b.items.length)} Dateien ${b.running ? "läuft noch" : "vorhanden"}.
        <button class="btn small" data-go="#/liste">Zur Liste</button>
        <span>Neue Dateien oder ein Import ersetzen sie.</span>`;
    }
  }

  function backToList() {
    // kam die Zeile aus der Liste, ist der vorige Verlaufseintrag die Liste. Manche Browser
    // überspringen den Schritt (Verlaufseinträge ohne Nutzeraktion); dann direkt zur Liste.
    if (!state.backIsList) { go("#/liste"); return; }
    const from = location.hash;
    history.back();
    setTimeout(() => { if (location.hash === from) go("#/liste"); }, 300);
  }

  /* --------------------------- Stapelprüfung ---------------------------- */

  const SUPPORTED = /\.(xml|pdf)$/i;
  // Versteckte und Systemdateien (z. B. ._rechnung.pdf und __MACOSX von macOS, .git) überspringen
  const SYSTEM_PATH = /(^|\/)(\.|__MACOSX\/)/;
  const MAX_BYTES = 20 * 1024 * 1024;   // Grenze des Servers je Upload
  // Gleichzeitige Anfragen. Browser öffnen höchstens 6 Verbindungen je Server; weitere Anfragen
  // warten im Browser, so ist keine Verbindung leer, während eine Antwort verarbeitet wird.
  // Der Server prüft mit so vielen Threads, wie der Rechner Kerne hat.
  const BATCH_WORKERS = 12;
  const PAGE_SIZES = [50, 100, 250, 500];
  const COLL = new Intl.Collator("de", { numeric: true, sensitivity: "base" });
  const SEV_LABEL = { error: "Fehler", warning: "Warnung", information: "Hinweis" };
  const CLS_SET = new Set(["ok", "err", "tol", "warn", "none"]);
  const fmtInt = (n) => Number(n || 0).toLocaleString("de-DE");

  function discardBatch() {
    if (state.batch) state.batch.cancelled = true;
    state.batch = null;
    state.item = null;
  }

  function resetToStart() {
    discardBatch();
    state.res = null;
    go("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Dateien (auch aus Ordnern) entgegennehmen: eine Datei -> Einzelansicht, mehrere -> Liste,
  // nur JSON-Dateien -> Import eines früheren Exports
  function handleFiles(files) {
    if (!files.length) return;
    const list = files.map((f) => (f.file ? f : { file: f, path: f.webkitRelativePath || f.name }));
    if (list.every((f) => /\.json$/i.test(f.file.name))) { runImport(list.map((f) => f.file)); return; }
    if (list.length === 1) { analyzeFile(list[0].file); return; }
    const usable = list.filter((f) => SUPPORTED.test(f.file.name) && !SYSTEM_PATH.test(f.path));
    const skipped = list.length - usable.length;
    if (!usable.length) { showError("Keine XML- oder PDF-Dateien gefunden."); return; }
    if (usable.length === 1) { analyzeFile(usable[0].file); return; }
    usable.sort((a, b) => COLL.compare(a.path, b.path));
    startBatch(usable, skipped);
  }

  // Ordner per Drag & Drop: Einträge rekursiv einsammeln (webkitGetAsEntry muss synchron im
  // drop-Handler aufgerufen werden, danach sind die DataTransfer-Items ungültig)
  async function collectDropped(dt) {
    const entries = [...(dt.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    if (!entries.length) return [...(dt.files || [])];
    const out = [];
    const walk = async (entry) => {
      if (entry.isFile) {
        const file = await new Promise((ok, fail) => entry.file(ok, fail));
        out.push({ file, path: entry.fullPath.replace(/^\//, "") });
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        for (;;) {   // readEntries liefert in Portionen, bis ein leeres Ergebnis kommt
          const chunk = await new Promise((ok, fail) => reader.readEntries(ok, fail));
          if (!chunk.length) break;
          for (const e of chunk) await walk(e);
        }
      }
    };
    for (const e of entries) await walk(e);
    return out;
  }

  /* Eine Liste: items in Dateireihenfolge, nr = laufende Nummer (fest, verknüpft die Exporte),
     idx = Position in items. Zähler, Duplikate und Regelstatistik werden je fertiger Datei
     fortgeschrieben, nie durch erneutes Durchzählen aller Einträge. */
  function newBatch(items, extra) {
    return Object.assign({
      items, byNr: new Map(items.map((it) => [it.nr, it])),
      run: new Date().toISOString(), skipped: 0, imported: false,
      cancelled: false, running: false, startedAt: performance.now(), tookMs: null,
      // results: angehakte Ergebnisse (leer = alle), cols: Spaltenfilter
      // firm: { label, nrs } aus der Auswertung (Klick auf eine Firma)
      view: { results: new Set(), rule: null, firm: null, query: "", sort: null, cols: {}, page: 0, pageSize: 100 },
      filterFn: null, order: null, visible: null, dirty: true, rowMap: new Map(), scrollY: 0,
      counts: { done: 0, ok: 0, err: 0, tol: 0, warn: 0, none: 0, fail: 0, dup: 0 },
      dupGroups: new Map(),  // Nummer + USt-IdNr. bzw. Name des Verkäufers -> Gruppe gleicher Rechnungen
      rules: new Map(),      // Regel -> { code, severity, label, files, count, sellers }
      profiles: new Set(), strings: new Map(), rulesAll: false,
      // Auswertung: Sortierung und angezeigte Zeilen je Tabelle, Trendfilter, Suche, Ordnerebene
      an: { dedup: true, sort: {}, limit: {}, trends: new Set(), firmQuery: "", depth: "1", tables: {} },
      // Fehleranalyse: Schweregrade der Warnungstabelle, Heatmap mit Warnungen und Größe
      fe: { noteSev: new Set(["warning", "information"]), heatWarn: false, heatSize: 15 },
    }, extra);
  }

  function installBatch(b) {
    discardBatch();
    state.batch = b;
    state.res = null;
    resetBatchControls(b);
    el.dzError.hidden = true;
    go("#/liste");
  }

  async function startBatch(files, skipped) {
    const items = files.map((f, idx) => ({ file: f.file, path: f.path, idx, nr: idx + 1, status: "pending" }));
    const b = newBatch(items, { skipped, running: true });
    installBatch(b);
    let next = 0;
    const worker = async () => {
      while (!b.cancelled && next < b.items.length) {
        const it = b.items[next++];
        it.status = "running";
        updateRow(b, it);
        await checkBatchItem(b, it);
        if (b.cancelled) return;
        itemDone(b, it);
      }
    };
    await Promise.all(Array.from({ length: BATCH_WORKERS }, worker));
    b.running = false;
    b.tookMs = performance.now() - b.startedAt;
    if (state.batch !== b) return;
    // Erst am Ende neu sortieren, damit die Zeilen während der Prüfung nicht unter dem Mauszeiger springen
    if (b.view.sort) sortBatch(b);
    b.dirty = true;
    if (!el.batch.hidden) renderBatch(b);
    if (!el.analysisView.hidden || !el.errorsView.hidden) anRerender(b);
  }

  // Eine Datei prüfen (Server-Modus "batch": ohne Darstellung und Quelltext). Aufbewahrt werden
  // die Zusammenfassung, die Meldungen (Texte nur einmal je Stapel) und der Prüfbericht
  // (komprimiert, für den ZIP-Download). Für die Details wird beim Öffnen neu geprüft.
  async function checkBatchItem(b, it) {
    if (it.file.size > MAX_BYTES) { it.status = "failed"; it.message = "Datei größer als 20 MB"; return; }
    try {
      const r = await fetch("/api/analyze?mode=batch&name=" + encodeURIComponent(it.file.name), {
        method: "POST", headers: { "Content-Type": "application/octet-stream", ...UI_HEADER },
        body: it.file,
      });
      const res = await r.json();
      if (!res.ok) throw new Error(res.error || "Unbekannter Fehler");
      if (res.kind === "pdf") {
        Object.assign(it, { status: "done", cls: "none", verdict: "keine E-Rechnung", format: res.format,
          message: "PDF ohne eingebettete Rechnungsdaten – keine E-Rechnung, nicht geprüft", codes: [], msgs: [] });
        return;
      }
      const m = res.model || {}, v = res.validation || {}, h = m.header || {}, t = m.totals || {};
      const vd = verdict(m, v);
      const msgs = v.messages || [];
      Object.assign(it, {
        status: "done", cls: vd.cls, verdict: vd.short,
        errors: v.summary?.error || 0, warnings: v.summary?.warning || 0, infos: v.summary?.information || 0,
        message: v.error ? v.error.split("\n")[0] : "",
        number: h.number, issueDate: h.issueDate, dueDate: h.dueDate, currency: h.currency,
        seller: m.seller?.name, sellerVat: m.seller?.vatId, buyer: m.buyer?.name,
        profile: h.profileName, scenario: v.scenario,
        due: t.due ?? t.grandTotal, format: res.format,
        pdfIssues: (res.pdfCheck?.checks || []).filter((c) => c.status !== "ok").length,
        codes: collectCodes(b, msgs),
        msgs: packMsgs(b, msgs),
      });
      if (v.reportHtml) it.report = await packBytes(new TextEncoder().encode("<!DOCTYPE html>\n" + v.reportHtml));
    } catch (e) {
      it.status = "failed";
      it.message = e.message.split("\n")[0];
    }
  }

  // Meldungen kompakt: gleiche Codes und Texte teilen sich einen String (20.000 Dateien)
  function intern(b, s) {
    const x = b.strings.get(s);
    if (x !== undefined) return x;
    b.strings.set(s, s);
    return s;
  }
  function packMsg(b, m) {
    const o = { s: SEV_LABEL[m.severity] ? m.severity : "information", c: intern(b, String(m.code ?? "")), t: intern(b, String(m.text ?? "")) };
    if (m.path) o.p = String(m.path);
    if (Number.isFinite(Number(m.line)) && m.line) o.l = Number(m.line);
    if (Number.isFinite(Number(m.column)) && m.column) o.k = Number(m.column);
    return o;
  }
  const packMsgs = (b, msgs) => msgs.map((m) => packMsg(b, m));
  const unpackMsg = (m) => ({ severity: m.s, code: m.c, text: m.t, path: m.p, line: m.l, column: m.k });

  // Eine Datei ist fertig: Zähler, Duplikate und Regelstatistik nachführen, Anzeige aktualisieren
  function itemDone(b, it) {
    countItem(b, it);
    if (it.status === "done") { registerDuplicates(b, it); registerRules(b, it); noteProfile(b, it); }
    if (b.filterFn) b.dirty = true;   // Zeile kann in den Filter hinein- oder herausfallen
    else updateRow(b, it);
    scheduleRender();
  }

  function countItem(b, it) {
    const c = b.counts;
    c.done++;
    it.counted = true;
    if (it.status === "failed") c.fail++;
    else if (CLS_SET.has(it.cls)) c[it.cls]++;
  }

  // Fehlercodes einer Zeile; die davon, die auf der Liste der Zurückweisungsgründe stehen
  const itemErrorCodes = (it) => (it.codes || []).filter((c) => c.severity === "error").map((c) => c.code);
  const rejectCodesOf = (it) => itemErrorCodes(it).filter((c) => isRejectCode(c));

  // Ergebnis einer Zeile mit Fehlern aus ihren Fehlercodes bestimmen (nach geänderter Liste, nach Import)
  function classifyItem(it) {
    if (it.status !== "done" || (it.cls !== "err" && it.cls !== "tol")) return;
    const vd = errorVerdict(itemErrorCodes(it));
    it.cls = vd.cls;
    it.verdict = vd.short;
  }

  function reclassifyBatch(b) {
    let changed = false;
    for (const it of b.items) {
      const old = it.cls;
      classifyItem(it);
      if (it.cls === old) continue;
      changed = true;
      if (it.counted) { b.counts[old]--; b.counts[it.cls]++; }
    }
    if (!changed) return;   // Sortierung und Filter hängen nur am Ergebnis der Zeilen
    if (b.view.sort?.key === "verdict" && !b.running) sortBatch(b);
    b.dirty = true;
  }

  // Liste der Zurückweisungsgründe geladen oder geändert: Zähler, offene Rechnung, Stapelliste
  // und Editor nachziehen
  function rejectApplied(keepTable) {
    el.rejectCount.textContent = reject.entries.length;
    const res = state.res;
    if (res && res.kind !== "pdf" && res.validation) {
      renderStatus(res.model, res.validation, res);
      renderValidation(res.validation);
    }
    const b = state.batch;
    if (b) {
      reclassifyBatch(b);
      if (!el.batch.hidden) { renderTable(b); renderSummary(b); renderRules(b); }
      if (!el.analysisView.hidden || !el.errorsView.hidden) anRerender(b);
      if (!el.batchDoc.hidden && state.item) renderBatchDoc(b, state.item);
    }
    if (el.rejectView.hidden || keepTable) renderRejectHead(); else renderReject();
  }

  function noteProfile(b, it) {
    if (it.profile && !b.profiles.has(it.profile)) { b.profiles.add(it.profile); b.profilesChanged = true; }
  }

  // Anzeige höchstens alle 300 ms nachziehen (Zusammenfassung, gefilterte Tabelle, Regelstatistik)
  let renderTimer = 0;
  function scheduleRender() {
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      const b = state.batch;
      if (!b) return;
      // Auswertung während der Prüfung höchstens alle 2 s neu rechnen (Klicks sollen nicht ins Leere gehen)
      if (!el.analysisView.hidden || !el.errorsView.hidden) {
        const last = !el.analysisView.hidden ? b.an.lastRender : b.fe.lastRender;
        if (performance.now() - (last || 0) > 2000 || !b.running) anRerender(b);
        else scheduleRender();
        return;
      }
      if (el.batch.hidden) return;
      if (b.dirty) renderTable(b);
      renderSummary(b);
      renderRules(b);
      if (b.profilesChanged) renderProfileOptions(b);
    }, 300);
  }

  function showBatch() {
    const b = state.batch;
    state.item = null;
    showView("batch");
    el.batchError.hidden = true;
    b.dirty = true;
    renderBatch(b);
    window.scrollTo({ top: b.scrollY || 0, behavior: "instant" });
  }

  function renderBatch(b) {
    renderTable(b);
    renderSummary(b);
    renderRules(b);
    renderProfileOptions(b);
    $("#btn-batch-attach").hidden = !b.items.some((it) => !it.file);
  }

  function batchMessage(msg, isError) {
    el.batchError.hidden = !isError;
    el.batchInfo.hidden = isError;
    (isError ? el.batchError : el.batchInfo).textContent = msg;
  }

  // Bedienelemente an die Ansicht einer (neuen oder importierten) Liste anpassen
  function resetBatchControls(b) {
    const v = b.view;
    $("#batch-search").value = v.query;
    $$("[data-cf]", el.colFilter).forEach((x) => {
      if (x.matches(".msel")) mselSet(x, []);
      else { x.value = ""; x.classList.remove("on"); }
    });
    syncResultControls(b);
    $("#batch-rules-warn").checked = false;
    el.batchError.hidden = true;
    el.batchInfo.hidden = true;
    renderProfileOptions(b);
  }

  /* Filter, Sortierung und Seiten. state.batch.items wird nie umgeordnet (die Prüf-Worker laufen über
     den Index); die Ansicht arbeitet mit einer eigenen Reihenfolge (order) und der gefilterten
     Liste (visible), die nur bei Bedarf (dirty) neu berechnet wird. Im DOM steht nur eine Seite. */

  const numOrNull = (v) => { const n = Number(v); return v == null || v === "" || !Number.isFinite(n) ? null : n; };
  // Datum als JJJJ-MM-TT (auch aus CII-Format 102: JJJJMMTT), sonst null
  function normDate(v) {
    const s = String(v ?? "").trim();
    if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  }
  // "120" oder "100-200" (auch "-50", "100-")
  function parseRange(s) {
    const m = /^\s*(\d*)\s*(?:-\s*(\d*))?\s*$/.exec(s || "");
    if (!m || (!m[1] && !m[2])) return null;
    const a = m[1] ? Number(m[1]) : 1;
    const b = m[2] !== undefined ? (m[2] ? Number(m[2]) : Infinity) : a;
    return [a, b];
  }

  function compileFilter(v) {
    const c = v.cols, tests = [];
    // Mehrfachauswahl: eine Datei passt, wenn einer der angehakten Werte zutrifft
    const r = v.results;
    if (r.size) {
      tests.push((it) => (it.status === "failed" ? r.has("fail") : it.status === "done" && r.has(it.cls))
        || (r.has("dup") && isDup(it)));
    }
    if (v.rule) tests.push((it) => !!it.codes?.some((x) => x.code === v.rule) || !!it.msgs?.some((m) => m.s === "information" && ruleKey(m.c, m.t) === v.rule));
    if (v.firm) tests.push((it) => v.firm.nrs.has(it.nr));
    if (v.query) tests.push((it) => lc([it.path, it.number, it.seller, it.sellerVat, it.buyer].filter(Boolean).join(" ")).includes(v.query));
    const nr = parseRange(c.nr);
    if (nr) tests.push((it) => it.nr >= nr[0] && it.nr <= nr[1]);
    if (c.path) tests.push((it) => lc(it.path).includes(c.path));
    if (c.number) tests.push((it) => lc(it.number).includes(c.number));
    if (c.seller) {
      const q = c.seller.replace(/\s+/g, "");
      tests.push((it) => lc(it.seller).includes(c.seller) || lc(it.sellerVat).replace(/\s+/g, "").includes(q));
    }
    if (c.profile) { const ps = new Set(c.profile); tests.push((it) => ps.has(it.profile)); }
    const isDone = (it) => it.status === "done" && it.cls !== "none";
    if (c.counts) {
      const COUNT_TESTS = { e: (it) => it.errors > 0, w: (it) => it.warnings > 0, i: (it) => it.infos > 0,
        0: (it) => !it.errors && !it.warnings && !it.infos };
      const ts = c.counts.map((k) => COUNT_TESTS[k]).filter(Boolean);
      tests.push((it) => isDone(it) && ts.some((t) => t(it)));
    }
    const dateRange = (key, from, to) => {
      if (!from && !to) return;
      tests.push((it) => { const d = normDate(it[key]); return !!d && (!from || d >= from) && (!to || d <= to); });
    };
    dateRange("issueDate", c.issueFrom, c.issueTo);
    dateRange("dueDate", c.dueFrom, c.dueTo);
    if (c.dueMin != null || c.dueMax != null) {
      tests.push((it) => { const n = numOrNull(it.due); return n != null && (c.dueMin == null || n >= c.dueMin) && (c.dueMax == null || n <= c.dueMax); });
    }
    return tests.length ? (it) => tests.every((t) => t(it)) : null;
  }

  // Ansicht geändert (Filter, Suche, Regel): neu filtern, zurück auf Seite 1
  function viewChanged(b) {
    b.filterFn = compileFilter(b.view);
    b.view.page = 0;
    b.dirty = true;
    renderTable(b);
    renderSummary(b);
    renderRules(b);
  }

  function computeVisible(b) {
    const src = b.order ? b.order.map((i) => b.items[i]) : b.items;
    b.visible = b.filterFn ? src.filter(b.filterFn) : src;
    b.dirty = false;
  }

  // Für Exporte: alle angezeigten Zeilen (alle Seiten), die schon geprüft sind
  function exportItems(b) {
    if (b.dirty || !b.visible) computeVisible(b);
    return b.visible.filter((it) => it.status === "done" || it.status === "failed");
  }

  const VERDICT_RANK = { err: 0, tol: 1, none: 2, warn: 3, ok: 4 };
  const SORT_KEYS = {
    nr: (it) => it.nr,
    path: (it) => it.path,
    verdict: (it) => (it.status === "failed" ? -1 : VERDICT_RANK[it.cls]),
    counts: (it) => (it.status === "done" && it.cls !== "none" ? [it.errors, it.warnings, it.infos] : null),
    number: (it) => it.number, issueDate: (it) => normDate(it.issueDate),
    seller: (it) => it.seller, profile: (it) => it.profile,
    due: (it) => numOrNull(it.due),
    dueDate: (it) => normDate(it.dueDate),
  };

  function cmpVal(a, b) {
    if (Array.isArray(a)) {
      for (let k = 0; k < a.length; k++) { const c = cmpVal(a[k], b[k]); if (c) return c; }
      return 0;
    }
    if (typeof a === "number" && typeof b === "number") return a - b;
    return COLL.compare(String(a), String(b));
  }

  // Noch nicht geprüfte Dateien und leere Werte stehen in beiden Richtungen am Ende
  function sortBatch(b) {
    const s = b.view.sort;
    b.dirty = true;
    if (!s || s.key === "nr" && s.dir === 1) { b.order = null; return; }
    const pending = (it) => (it.status === "done" || it.status === "failed" ? 0 : 1);
    b.order = b.items
      .map((it) => {
        const v = SORT_KEYS[s.key](it);
        return { it, v: v === "" || v === undefined ? null : v };
      })
      .sort((x, y) => pending(x.it) - pending(y.it)
        || (x.v === null) - (y.v === null)
        || (x.v === null ? 0 : s.dir * cmpVal(x.v, y.v))
        || x.it.idx - y.it.idx)
      .map((x) => x.it.idx);
  }

  function renderTable(b) {
    if (b.dirty || !b.visible) computeVisible(b);
    const v = b.view, list = b.visible;
    const pages = Math.max(1, Math.ceil(list.length / v.pageSize));
    if (v.page >= pages) v.page = pages - 1;
    const rows = list.slice(v.page * v.pageSize, (v.page + 1) * v.pageSize);
    el.batchTable.innerHTML = rows.length
      ? rows.map((it) => `<tr data-nr="${it.nr}" class="${rowClass(it)}">${rowCells(it)}</tr>`).join("")
      : `<tr><td colspan="10" class="b-wait">Keine Dateien für diesen Filter.</td></tr>`;
    b.rowMap = new Map();
    for (const tr of el.batchTable.children) if (tr.dataset.nr) b.rowMap.set(Number(tr.dataset.nr), tr);
    $$("#batch-table th[data-sort]").forEach((th) => {
      const on = v.sort?.key === th.dataset.sort;
      th.classList.toggle("sort-asc", on && v.sort.dir === 1);
      th.classList.toggle("sort-desc", on && v.sort.dir === -1);
    });
    const chip = $("#batch-rule-chip");
    chip.hidden = !v.rule;
    if (v.rule) chip.innerHTML = `Regel <b>${esc(v.rule)}</b> <button class="b-chip-x" title="Regelfilter aufheben">✕</button>`;
    const fchip = $("#batch-firm-chip");
    fchip.hidden = !v.firm;
    if (v.firm) fchip.innerHTML = `${esc(v.firm.kind || "Firma")} <b>${esc(v.firm.label)}</b> <button class="b-chip-x" title="Filter aufheben">✕</button>`;
    $("#batch-clear").hidden = !b.filterFn;
    renderPagers(b, pages);
  }

  function renderPagers(b, pages) {
    const v = b.view, n = b.visible.length;
    const from = n ? v.page * v.pageSize + 1 : 0, to = Math.min(n, (v.page + 1) * v.pageSize);
    const first = v.page === 0, last = v.page >= pages - 1;
    const html = `<span class="bp-range">${fmtInt(from)}–${fmtInt(to)} von ${fmtInt(n)}</span>
      <button class="btn small" data-page="first" title="Erste Seite" ${first ? "disabled" : ""}>«</button>
      <button class="btn small" data-page="prev" title="Vorige Seite" ${first ? "disabled" : ""}>‹</button>
      <span>Seite <input type="number" class="bp-input" min="1" max="${pages}" value="${v.page + 1}"> von ${fmtInt(pages)}</span>
      <button class="btn small" data-page="next" title="Nächste Seite" ${last ? "disabled" : ""}>›</button>
      <button class="btn small" data-page="last" title="Letzte Seite" ${last ? "disabled" : ""}>»</button>
      <label class="bp-size">Zeilen je Seite <select>${PAGE_SIZES.map((s) =>
        `<option${s === v.pageSize ? " selected" : ""}>${s}</option>`).join("")}</select></label>`;
    el.pagers.forEach((p) => { p.innerHTML = html; });
  }

  function gotoPage(b, page, scroll) {
    const pages = Math.max(1, Math.ceil(b.visible.length / b.view.pageSize));
    b.view.page = Math.min(Math.max(0, page), pages - 1);
    renderTable(b);
    if (scroll) $("#batch-table").scrollIntoView({ block: "start", behavior: "instant" });
  }

  const openable = (it) => it.status === "done" || (it.status === "failed" && !it.file);
  const rowClass = (it) => (openable(it) ? "b-row b-open" : "b-row");

  function rowCells(it) {
    const nr = `<td class="r b-nr">${it.nr}</td>`;
    const name = `<td class="b-file" title="${esc(it.path)}">${esc(it.path)}</td>`;
    if (it.status === "pending" || it.status === "running") {
      return `${nr}${name}<td colspan="8" class="b-wait">${it.status === "running" ? "wird geprüft…" : "wartet"}</td>`;
    }
    if (it.status === "failed") {
      return `${nr}${name}<td><span class="b-verdict fail">nicht lesbar</span></td><td colspan="7" class="b-msg">${esc(it.message)}</td>`;
    }
    const counts = it.cls === "none" ? "–" : `${it.errors} / ${it.warnings} / ${it.infos}`;
    const dup = isDup(it)
      ? `<span class="b-dup" title="${esc("Gleiche Rechnungsnummer und gleicher Verkäufer wie:\n" + dupList(it, (d) => `Nr. ${d.nr}: ${d.path}`, "\n"))}">doppelt</span>`
      : "";
    return `${nr}${name}
      <td class="b-res"><span class="b-verdict ${it.cls}" title="${esc(verdictTip(it))}">${esc(it.verdict)}</span>
        ${it.pdfIssues ? `<span class="b-pdf" title="Auffälligkeiten im PDF-Container">PDF: ${it.pdfIssues}</span>` : ""}${dup}</td>
      <td class="r">${counts}</td>
      <td title="${esc(it.number || "")}">${esc(it.number || "–")}</td>
      <td title="${esc(plainDate(it.issueDate) || "")}">${fmtDate(it.issueDate) || "–"}</td>
      <td title="${esc([it.seller, it.sellerVat].filter(Boolean).join("\n"))}">${esc(it.seller || "–")}</td><td title="${esc(it.profile || "")}">${esc(it.profile || "–")}</td>
      <td class="r">${money(it.due, it.currency)}</td><td>${fmtDate(it.dueDate) || "–"}</td>`;
  }

  function verdictTip(it) {
    const lines = [];
    if (it.cls === "err" && it.errors) lines.push("Zurückweisungsgründe: " + (rejectCodesOf(it).join(", ") || "Fehlercodes unbekannt"));
    if (it.cls === "tol") lines.push(TOL_TIP);
    lines.push(it.scenario || it.message || "");
    return lines.filter(Boolean).join("\n");
  }

  // Eine Zeile nachziehen, falls sie auf der aktuellen Seite steht
  function updateRow(b, it) {
    const tr = b.rowMap.get(it.nr);
    if (!tr) return;
    tr.className = rowClass(it);
    tr.innerHTML = rowCells(it);
  }

  function fmtDuration(ms) {
    const s = Math.round(ms / 1000);
    return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min`;
  }

  function renderSummary(b) {
    const c = b.counts;
    const parts = [
      `${fmtInt(b.items.length)} Dateien`,
      `<span class="b-sum ok">${fmtInt(c.ok)} konform</span>`,
      `<span class="b-sum err" title="Mindestens ein Fehler steht auf der Liste der Zurückweisungsgründe">${fmtInt(c.err)} nicht konform</span>`,
      `<span class="b-sum tol" title="${TOL_TIP}">${fmtInt(c.tol)} tolerierbar</span>`,
      `<span class="b-sum warn">${fmtInt(c.warn)} nicht geprüft</span>`,
    ];
    if (c.none) parts.push(`<span class="b-sum none" title="PDF ohne eingebettete Rechnungsdaten">${fmtInt(c.none)} keine E-Rechnung</span>`);
    if (c.fail) parts.push(`<span class="b-sum fail">${fmtInt(c.fail)} nicht lesbar</span>`);
    if (c.dup) parts.push(`<span class="b-sum warn" title="Gleiche Rechnungsnummer vom gleichen Verkäufer">${fmtInt(c.dup)} doppelt</span>`);
    if (b.skipped) parts.push(`<span title="keine XML-/PDF-Datei oder versteckte bzw. Systemdatei">${fmtInt(b.skipped)} übersprungen</span>`);
    if (b.filterFn) parts.push(`<b>${fmtInt(b.visible.length)} angezeigt</b> (Exporte enthalten nur diese)`);
    let tail = "";
    if (b.running) {
      const secs = (performance.now() - b.startedAt) / 1000;
      const rate = secs > 1 ? ` · ${Math.round(c.done / secs)} Dateien/s` : "";
      tail = `<span class="b-progress">Prüfe ${fmtInt(c.done)} von ${fmtInt(b.items.length)}…${rate}</span>`;
    } else if (b.imported) {
      tail = `<span class="b-meta" title="Kennung des Prüflaufs; Liste und Meldungen eines Laufs gehören zusammen">importiert · Prüflauf ${esc(fmtRun(b.run))}</span>`;
    } else if (b.tookMs != null) {
      tail = `<span class="b-meta">geprüft in ${fmtDuration(b.tookMs)}</span>`;
    }
    el.batchSummary.innerHTML = parts.join(" · ") + tail;
  }

  function fmtRun(run) {
    const d = new Date(run);
    return isNaN(d) ? String(run) : d.toLocaleString("de-DE");
  }

  // Profile kommen erst beim Prüfen dazu; angehakte bleiben angehakt
  function renderProfileOptions(b) {
    b.profilesChanged = false;
    const d = $('[data-cf="profile"]', el.colFilter);
    const cur = new Set(mselValues(d));
    const list = [...b.profiles].sort((x, y) => COLL.compare(x, y));
    $(".msel-opts", d).innerHTML = list.length
      ? list.map((p) => `<label><input type="checkbox" value="${esc(p)}"${cur.has(p) ? " checked" : ""}> ${esc(p)}</label>`).join("")
      : `<div class="msel-empty">noch keine Profile</div>`;
    mselSync(d);
  }

  /* Mehrfachauswahl in der Filterzeile: <details class="msel"> mit Häkchen. Die Liste liegt
     "fixed" über der Seite, sonst schneidet der waagerecht scrollende Tabellenrahmen sie ab. */
  const mselValues = (d) => $$("input:checked", d).map((x) => x.value);
  function mselSync(d) {
    const checked = $$("input:checked", d).map((x) => x.parentElement.textContent.trim());
    const sum = $("summary", d);
    sum.textContent = !checked.length ? "alle" : checked.length === 1 ? checked[0] : `${checked.length} gewählt`;
    sum.title = checked.length ? checked.join("\n") : "";
    sum.classList.toggle("on", checked.length > 0);
  }
  function mselSet(d, values) {
    const set = new Set(values);
    $$("input[type=checkbox]", d).forEach((x) => { x.checked = set.has(x.value); });
    mselSync(d);
  }
  function mselPlace(d) {
    const r = $("summary", d).getBoundingClientRect(), list = $(".msel-list", d);
    list.style.minWidth = Math.max(r.width, 180) + "px";
    list.style.top = r.bottom + 4 + "px";
    list.style.left = Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8)) + "px";
  }
  const closeMsels = (except) => $$(".msel[open]").forEach((d) => { if (d !== except) d.open = false; });

  // Ergebnis-Knöpfe und Ergebnis-Auswahl zeigen denselben Zustand (view.results)
  function syncResultControls(b) {
    const r = b.view.results;
    $$("[data-bf]").forEach((x) => x.classList.toggle("active", x.dataset.bf === "all" ? !r.size : r.has(x.dataset.bf)));
    mselSet($('[data-cf="result"]', el.colFilter), [...r]);
  }

  // Spaltenfilter auslesen (Texte in Kleinbuchstaben, Beträge als Zahl, Daten als JJJJ-MM-TT,
  // Mehrfachauswahl als Liste der angehakten Werte)
  function readColFilters(b) {
    const cols = {};
    for (const inp of $$("[data-cf]", el.colFilter)) {
      const k = inp.dataset.cf;
      if (inp.matches(".msel")) {
        const vals = mselValues(inp);
        if (k === "result") b.view.results = new Set(vals);
        else if (vals.length) cols[k] = vals;
        continue;
      }
      const val = inp.value.trim();
      inp.classList.toggle("on", !!val);
      if (!val) continue;
      if (k === "dueMin" || k === "dueMax") { const n = Number(val); if (Number.isFinite(n)) cols[k] = n; }
      else if (k === "path" || k === "number" || k === "seller") cols[k] = val.toLowerCase();
      else cols[k] = val;
    }
    b.view.cols = cols;
    syncResultControls(b);
  }

  function clearFilters(b) {
    Object.assign(b.view, { results: new Set(), rule: null, firm: null, query: "", cols: {} });
    $("#batch-search").value = "";
    $$("[data-cf]", el.colFilter).forEach((x) => {
      if (x.matches(".msel")) mselSet(x, []);
      else { x.value = ""; x.classList.remove("on"); }
    });
    syncResultControls(b);
    viewChanged(b);
  }

  /* Doppelte Rechnungen: gleiche Rechnungsnummer (BT-1) und gleicher Verkäufer, erkannt an der
     USt-IdNr. (BT-31) oder am Namen (BT-27). Hinweis, keine Prüfregel. */

  const normVat = (s) => (s ? String(s).replace(/\s+/g, "").toUpperCase() : "");
  const normName = (s) => (s ? String(s).replace(/\s+/g, " ").trim().toLowerCase() : "");

  /* Gleiche Rechnungen bilden eine Gruppe (members). Je Rechnungsnummer führt der Stapel die Gruppen
     nach USt-IdNr. und nach Name; eine neue Datei kostet damit gleich viel, egal wie groß die Gruppe
     ist (wichtig, wenn ein Ordner viele Kopien derselben Rechnung enthält). Verbindet eine Datei zwei
     Gruppen (gleiche USt-IdNr. wie die eine, gleicher Name wie die andere), werden sie vereinigt. */
  function registerDuplicates(b, it) {
    const num = (it.number || "").replace(/\s+/g, " ").trim();
    if (!num) return;
    const keys = [normVat(it.sellerVat) && "v:" + num + "\u0000" + normVat(it.sellerVat),
      normName(it.seller) && "n:" + num + "\u0000" + normName(it.seller)].filter(Boolean);
    if (!keys.length) return;
    const found = [...new Set(keys.map((k) => b.dupGroups.get(k)).filter(Boolean))];
    let g = found[0];
    if (!g) g = { members: [], keys: new Set() };
    for (const o of found.slice(1)) {   // zwei Gruppen vereinigen (selten)
      b.counts.dup -= dupCount(o) + dupCount(g);
      for (const m of o.members) { m.dupGroup = g; g.members.push(m); }
      for (const k of o.keys) { g.keys.add(k); b.dupGroups.set(k, g); }
      b.counts.dup += dupCount(g);
    }
    b.counts.dup -= dupCount(g);
    g.members.push(it);
    it.dupGroup = g;
    b.counts.dup += dupCount(g);
    for (const k of keys) { g.keys.add(k); b.dupGroups.set(k, g); }
    if (g.members.length === 2) updateRow(b, g.members[0]);   // erste Datei wird jetzt auch "doppelt"
  }

  const dupCount = (g) => (g.members.length > 1 ? g.members.length : 0);
  const isDup = (it) => (it.dupGroup?.members.length || 0) > 1;
  // die anderen Dateien der Gruppe, höchstens 20 genannt
  function dupList(it, fmt, sep) {
    if (!isDup(it)) return "";
    const others = it.dupGroup.members.filter((d) => d !== it);
    return others.slice(0, 20).map(fmt).join(sep) + (others.length > 20 ? `${sep}… und ${others.length - 20} weitere` : "");
  }

  /* Häufigste Regelverstöße im Stapel. Schemafehler haben Codes wie cvc-complex-type.2.4.a;
     Meldungen ganz ohne Code werden nach ihrem Text gruppiert. */

  // Im Schlüssel aus dem Text wird * ersetzt: In der Liste der Zurückweisungsgründe steht * für ein Muster.
  const ruleKey = (code, text) => code || shortText(text).replace(/\s+/g, " ").trim().slice(0, 80).replace(/\*/g, "∗") || "(ohne Code)";

  // Regelcodes einer Datei (je Code einmal, mit Anzahl); den Meldungstext hält nur die Statistik
  function collectCodes(b, messages) {
    const codes = new Map();
    for (const msg of messages) {
      if (msg.severity !== "error" && msg.severity !== "warning") continue;
      const key = ruleKey(msg.code, msg.text);
      const c = codes.get(key);
      if (!c) {
        codes.set(key, { code: key, severity: msg.severity, count: 1 });
        ensureRule(b, key, msg.severity, shortText(msg.text).replace(/\s+/g, " ").trim());
        continue;
      }
      c.count++;
      // derselbe Code als Warnung und als Fehler: der Fehler zählt
      if (msg.severity === "error" && c.severity !== "error") { c.severity = "error"; ensureRule(b, key, "error", ""); }
    }
    return [...codes.values()];
  }

  // Regel anlegen. Ist sie in einer Datei Warnung und in einer anderen Fehler, gilt sie als Fehler.
  function ensureRule(b, code, severity, label) {
    const r = b.rules.get(code);
    if (!r) b.rules.set(code, { code, severity, label: label || "", files: 0, count: 0, sellers: new Set() });
    else if (severity === "error") r.severity = "error";
  }

  function registerRules(b, it) {
    for (const c of it.codes || []) {
      const r = b.rules.get(c.code);
      if (!r) continue;
      r.files++;
      r.count += c.count;
      r.sellers.add(it.seller || it.sellerVat || "(unbekannt)");
    }
    b.rulesChanged = true;
  }

  const RULES_TOP = 5;
  function renderRules(b) {
    const card = $("#batch-rules-card");
    if (!b.rules.size) { card.hidden = true; return; }
    card.hidden = false;
    const withWarn = $("#batch-rules-warn").checked;
    const list = [...b.rules.values()]
      .filter((r) => r.files && (r.severity === "error" || withWarn))
      .sort((x, y) => y.files - x.files || y.count - x.count || COLL.compare(x.code, y.code));
    const shown = b.rulesAll ? list : list.slice(0, RULES_TOP);
    $("#batch-rules tbody").innerHTML = shown.length ? shown.map((r) => {
      const sellers = [...r.sellers].sort((x, y) => COLL.compare(x, y));
      return `<tr class="br-row${b.view.rule === r.code ? " active" : ""}" data-rule="${esc(r.code)}">
        <td><span class="br-code sev-${r.severity}">${esc(r.code)}</span></td>
        <td>${ruleRejectCell(r)}</td>
        <td class="br-label" title="${esc(r.label)}"><span>${esc(r.label)}</span></td>
        <td class="r">${fmtInt(r.files)}</td>
        <td class="r" title="${esc(sellers.slice(0, 50).join("\n") + (sellers.length > 50 ? "\n…" : ""))}">${fmtInt(sellers.length)}</td>
        <td class="r">${fmtInt(r.count)}</td></tr>`;
    }).join("") : `<tr><td colspan="6" class="b-wait">Keine Fehler${withWarn ? " oder Warnungen" : ""} in den geprüften Dateien.</td></tr>`;
    const more = $("#batch-rules-more");
    more.hidden = list.length <= RULES_TOP;
    more.textContent = b.rulesAll ? `Nur die ${RULES_TOP} häufigsten` : `Alle ${list.length} Regeln anzeigen`;
  }

  // Spalte "Zurückweisungsgrund" der Regelstatistik: Klick stuft den Code um
  function ruleRejectCell(r) {
    if (r.severity !== "error") return `<span class="br-na" title="Nur Fehler können Zurückweisungsgründe sein">–</span>`;
    const { hit, kind, on } = rejectState(r.code);
    const why = {
      none: "Steht nicht auf der Liste der Zurückweisungsgründe",
      except: "Als Ausnahme von einem Muster eingetragen",
      pattern: `Über das Muster ${hit?.code} auf der Liste`,
      exact: "Steht auf der Liste der Zurückweisungsgründe",
    }[kind];
    return `<button class="btn small br-rej${on ? " on" : ""}" data-rj-toggle="${esc(r.code)}"
      title="${esc(why)} – Klick stuft um">${on ? "ja" : "nein"}</button>`;
  }

  /* ----------------------- Auswertung (#/auswertung) ----------------------- */

  /* Auswertung der Stapelprüfung nach der eigenen Metrik (Liste der Zurückweisungsgründe):
     angenommen = konform + tolerierbar, abgelehnt = nicht konform, reines PDF = PDF ohne
     E-Rechnung, nicht prüfbar = nicht geprüft (kein Prüfszenario, Prüfung fehlgeschlagen) oder
     nicht lesbar. Annahmequote = angenommen / (angenommen + abgelehnt). Ausgewertet werden die
     Zeilen, die die Liste gerade anzeigt (wie bei den Exporten). Alles wird bei jedem Zeichnen neu
     berechnet; so wirken geänderte Zurückweisungsgründe und Filter sofort. */

  const AN_CATS = [["acc", "angenommen"], ["rej", "abgelehnt"], ["pdf", "reines PDF"], ["np", "nicht prüfbar"]];
  const AN_CAT_TIP = {
    acc: "konform oder tolerierbar (Fehler, aber kein Zurückweisungsgrund)",
    rej: "nicht konform: mindestens ein Fehler steht auf der Liste der Zurückweisungsgründe",
    pdf: "PDF ohne eingebettete Rechnungsdaten (keine E-Rechnung); ohne Verkäufer, Datum und Käufer",
    np: "nicht geprüft (kein Prüfszenario, z. B. ZUGFeRD MINIMUM), Prüfung fehlgeschlagen oder Datei nicht lesbar",
  };
  // Trend: die letzten TREND_K Rechnungen müssen übereinstimmen, mindestens TREND_MIN Rechnungen mit Ergebnis
  const TREND_K = 2, TREND_MIN = 3;
  const TRENDS = [
    ["up", "verbessert", "Früher überwiegend abgelehnt, die letzten Rechnungen angenommen"],
    ["down", "verschlechtert", "Früher überwiegend angenommen, die letzten Rechnungen abgelehnt"],
    ["good", "stabil angenommen", "Alle Rechnungen angenommen"],
    ["bad", "stabil abgelehnt", "Alle Rechnungen abgelehnt"],
    ["mixed", "wechselhaft", "Kein eindeutiger Verlauf"],
    ["few", "zu wenig Daten", `Weniger als ${TREND_MIN} datierte Rechnungen mit Ergebnis`],
  ];
  const TREND_LABEL = Object.fromEntries(TRENDS.map(([k, l]) => [k, l]));
  const AN_LIMIT = 100;   // Zeilen je Tabelle, weitere per Knopf
  const SPARK_MAX = 30;   // Punkte im Verlauf je Firma

  function anCat(it) {
    if (it.status === "failed") return "np";
    if (it.cls === "ok" || it.cls === "tol") return "acc";
    if (it.cls === "err") return "rej";
    return it.cls === "none" ? "pdf" : "np";
  }
  const anQuote = (acc, rej) => (acc + rej ? acc / (acc + rej) : null);
  const fmtPct = (q) => (q == null ? "–" : (q * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %");
  const csvPct = (q) => (q == null ? "" : (q * 100).toFixed(1).replace(".", ","));
  const monthKey = (d) => (d ? d.slice(0, 7) : null);
  const fmtMonth = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
  const addSum = (m, it) => {
    const n = numOrNull(it.due);
    if (n == null) return;
    const cur = it.currency || "EUR";
    m.set(cur, (m.get(cur) || 0) + n);
  };
  const sumHtml = (m) => (m.size ? [...m].map(([cur, n]) => money(n, cur)).join(" + ") : "–");
  const fmtLabel = (it) => it.profile || it.format || "(unbekannt)";
  const newCounts = () => ({ n: 0, acc: 0, rej: 0, pdf: 0, np: 0, sums: new Map() });
  function countInto(c, it, cat) {
    c.n++;
    c[cat]++;
    if (cat !== "pdf") addSum(c.sums, it);
  }

  // Trend aus der zeitlich geordneten Folge angenommen (true) / abgelehnt (false)
  function trendOf(pts) {
    if (pts.length < TREND_MIN) return { trend: "few" };
    const last = pts[pts.length - 1].acc;
    if (pts.every((p) => p.acc === last)) return { trend: last ? "good" : "bad" };
    let start = pts.length - 1;   // Beginn der letzten gleichen Folge
    while (start > 0 && pts[start - 1].acc === last) start--;
    const runLen = pts.length - start;
    const before = pts.slice(0, start);
    const opposite = before.filter((p) => p.acc !== last).length;
    if (runLen >= TREND_K && opposite * 2 > before.length) return { trend: last ? "up" : "down", since: pts[start].date };
    return { trend: "mixed" };
  }

  // Ausgewertete Dateien (Listenfilter, Duplikate) und Zuordnung zu Firmen; für Auswertung und Fehleranalyse
  function anScope(b) {
    const all = exportItems(b);
    let list = all, dupSkipped = 0;
    /* Doppelte Rechnungen (gleiche Nummer, gleicher Verkäufer) mit gleichem Ergebnis nur einmal, die mit
       der kleinsten Nr. (z. B. ZUGFeRD-PDF und daraus gelesene XML). Mit anderem Ergebnis zählen sie
       getrennt: Eine abgelehnte Rechnung und ihre berichtigte Neueinreichung sind zwei Einreichungen. */
    if (b.an.dedup) {
      const firstOf = new Map();   // Gruppe -> Kategorie -> erste Datei
      for (const it of all) {
        if (!isDup(it)) continue;
        let m = firstOf.get(it.dupGroup);
        if (!m) firstOf.set(it.dupGroup, m = new Map());
        const cat = anCat(it), cur = m.get(cat);
        if (!cur || it.nr < cur.nr) m.set(cat, it);
      }
      list = all.filter((it) => !isDup(it) || firstOf.get(it.dupGroup).get(anCat(it)) === it);
      dupSkipped = all.length - list.length;
    }

    /* Firma: Rechnungen mit gleicher USt-IdNr. oder gleichem Namen des Verkäufers gehören zusammen,
       auch über Dritte (Union-Find). So trennt eine fehlerhafte USt-IdNr. eine Rechnung nicht von ihrer
       Firma. Über alle Dateien, damit auch nicht mitgezählte Duplikate ihrer Firma zugeordnet sind. */
    const parent = new Map();
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const nodesOf = (it) => [normVat(it.sellerVat) && "v:" + normVat(it.sellerVat), normName(it.seller) && "n:" + normName(it.seller)].filter(Boolean);
    for (const it of all) {
      const ns = nodesOf(it);
      for (const n of ns) if (!parent.has(n)) parent.set(n, n);
      if (ns.length === 2) { const a = find(ns[0]), c = find(ns[1]); if (a !== c) parent.set(c, a); }
    }
    const firmKey = (it) => { const ns = nodesOf(it); return ns.length ? find(ns[0]) : null; };
    const firmNrs = new Map();   // alle Dateien (auch nicht mitgezählte Duplikate) je Firma, für den Sprung in die Liste
    for (const it of all) {
      const k = firmKey(it);
      if (!k) continue;
      if (!firmNrs.has(k)) firmNrs.set(k, new Set());
      firmNrs.get(k).add(it.nr);
    }
    return { all, list, dupSkipped, firmKey, firmNrs };
  }

  function computeAnalysis(b) {
    const { all, list, dupSkipped, firmKey, firmNrs } = anScope(b);
    const total = newCounts(), currencies = new Set();
    const firms = new Map(), months = new Map(), formats = new Map(), buyers = new Map(), folders = new Map();
    let undated = 0, noFirm = 0;

    for (const it of list) {
      const cat = anCat(it);
      countInto(total, it, cat);
      if (cat !== "pdf" && numOrNull(it.due) != null) currencies.add(it.currency || "EUR");
      const date = normDate(it.issueDate);
      if (cat !== "pdf" && !date) undated++;

      // Format/Profil
      const fk = (it.format || "") + "\u0000" + (it.profile || "");
      let fo = formats.get(fk);
      if (!fo) formats.set(fk, fo = Object.assign(newCounts(), { format: it.format || (it.status === "failed" ? "(nicht lesbar)" : "–"), profile: it.profile || "–", firms: new Set() }));
      countInto(fo, it, cat);

      // Ordner (für reine PDFs; ohne Zuordnung zu einer Firma)
      const parts = String(it.path || "").split(/[\\/]+/).slice(0, -1);
      const depth = b.an.depth === "all" ? parts.length : Math.min(Number(b.an.depth) || 1, parts.length);
      const folder = parts.slice(0, depth).join("/") || "(oberster Ordner)";
      let fd = folders.get(folder);
      if (!fd) folders.set(folder, fd = { folder, n: 0, pdf: 0, einv: 0 });
      fd.n++;
      if (cat === "pdf") fd.pdf++;
      else if (it.status !== "failed") fd.einv++;

      if (cat === "pdf") continue;

      // Monat
      if (date) {
        const ym = monthKey(date);
        let mo = months.get(ym);
        if (!mo) months.set(ym, mo = { ym, n: 0, acc: 0, rej: 0, np: 0 });
        mo.n++;
        mo[cat]++;
      }

      // Firma
      const key = firmKey(it);
      if (!key) { noFirm++; continue; }
      fo.firms.add(key);
      let f = firms.get(key);
      if (!f) {
        firms.set(key, f = Object.assign(newCounts(), { key, nrs: firmNrs.get(key), names: new Map(), vats: new Map(),
          pts: [], undated: 0, first: null, last: null, rejCodes: new Map(), fmts: new Map(), fmtPts: [] }));
      }
      countInto(f, it, cat);
      if (it.seller) f.names.set(it.seller, (f.names.get(it.seller) || 0) + 1);
      const vat = normVat(it.sellerVat);
      if (vat) f.vats.set(vat, (f.vats.get(vat) || 0) + 1);
      if (date) {
        if (!f.first || date < f.first) f.first = date;
        if (!f.last || date > f.last) f.last = date;
        if (cat !== "np") f.pts.push({ date, nr: it.nr, acc: cat === "acc", it });
        f.fmtPts.push({ date, nr: it.nr, fmt: fmtLabel(it) });
      } else f.undated++;
      if (cat === "rej") for (const c of rejectCodesOf(it)) f.rejCodes.set(c, (f.rejCodes.get(c) || 0) + 1);
      const fl = fmtLabel(it);
      f.fmts.set(fl, (f.fmts.get(fl) || 0) + 1);

      // Käufer
      const bk = normName(it.buyer) || "";
      let bu = buyers.get(bk);
      if (!bu) buyers.set(bk, bu = Object.assign(newCounts(), { name: it.buyer || "(ohne Käufer)", firms: new Set() }));
      countInto(bu, it, cat);
      bu.firms.add(key);
    }

    const byDate = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.nr - y.nr);
    for (const f of firms.values()) {
      const byCount = (m) => [...m].sort((x, y) => y[1] - x[1] || COLL.compare(x[0], y[0])).map(([k]) => k);
      f.allNames = byCount(f.names);
      f.allVats = byCount(f.vats);
      f.name = f.allNames[0] || f.key.slice(2);
      f.vat = f.allVats[0] || "";
      f.quote = anQuote(f.acc, f.rej);
      f.pts.sort(byDate);
      Object.assign(f, trendOf(f.pts));
      f.lastAcc = f.pts.length ? f.pts[f.pts.length - 1].acc : null;
      f.topCodes = [...f.rejCodes].sort((x, y) => y[1] - x[1] || COLL.compare(x[0], y[0]));
      // Formatwechsel: erstes und letztes Format nach Datum, Datum des ersten Auftretens des letzten Formats
      f.fmtPts.sort(byDate);
      if (f.fmtPts.length) {
        f.firstFmt = f.fmtPts[0].fmt;
        f.lastFmt = f.fmtPts[f.fmtPts.length - 1].fmt;
        if (f.firstFmt !== f.lastFmt) {
          let s = f.fmtPts.length - 1;
          while (s > 0 && f.fmtPts[s - 1].fmt === f.lastFmt) s--;
          f.fmtSince = f.fmtPts[s].date;
        }
      }
    }

    // Monate lückenlos von erstem bis letztem (höchstens 20 Jahre, sonst nur die vorhandenen)
    let monthList = [...months.values()].sort((x, y) => (x.ym < y.ym ? -1 : 1));
    if (monthList.length > 1) {
      const [y0, m0] = monthList[0].ym.split("-").map(Number), [y1, m1] = monthList[monthList.length - 1].ym.split("-").map(Number);
      const span = (y1 - y0) * 12 + (m1 - m0) + 1;
      if (span <= 240) {
        const filled = [];
        for (let i = 0; i < span; i++) {
          const y = y0 + Math.floor((m0 - 1 + i) / 12), m = ((m0 - 1 + i) % 12) + 1;
          const ym = `${y}-${String(m).padStart(2, "0")}`;
          filled.push(months.get(ym) || { ym, n: 0, acc: 0, rej: 0, np: 0 });
        }
        monthList = filled;
      }
    }

    // Zurückweisungsgründe im Vergleich: alle Fehlercodes der ausgewerteten Rechnungen.
    // Auf der Liste: wie viele Rechnungen er ablehnt, davon nur wegen ihm (würden beim Tolerieren angenommen).
    // Nicht auf der Liste: wie viele angenommene Rechnungen ihn haben (würden beim Aufnehmen abgelehnt).
    const reasons = new Map();
    for (const it of list) {
      const cat = anCat(it);
      if (cat !== "acc" && cat !== "rej") continue;
      const errs = [...new Set(itemErrorCodes(it))];
      if (!errs.length) continue;
      const rej = errs.filter(isRejectCode);
      const key = firmKey(it);
      for (const code of errs) {
        let r = reasons.get(code);
        if (!r) reasons.set(code, r = { code, on: isRejectCode(code), label: b.rules.get(code)?.label || "", files: 0, rejFiles: 0, sole: 0, accWith: 0, firms: new Set() });
        r.files++;
        if (key) r.firms.add(key);
        if (cat === "rej" && r.on) { r.rejFiles++; if (rej.length === 1) r.sole++; }
        if (cat === "acc") r.accWith++;
      }
    }
    for (const r of reasons.values()) r.effect = r.on ? r.sole : r.accWith;

    return { all, list, dupSkipped, total, currencies: [...currencies].sort(), firms: [...firms.values()], months: monthList,
      formats: [...formats.values()], buyers: [...buyers.values()], folders: [...folders.values()], reasons: [...reasons.values()],
      undated, noFirm };
  }

  /* Tabellen: Spalten { h, title, r (rechtsbündig), cls, style(row), csvOnly (nur im CSV), htmlOnly (nicht im CSV), html(row), csv(row), sort(row) }. Klick auf eine
     Überschrift sortiert, "weitere anzeigen" blendet je AN_LIMIT Zeilen mehr ein. Die zuletzt gezeichneten
     Zeilen (sortiert, gefiltert) stehen in b.an.tables für CSV-Export und Klicks. */
  function anSortRows(b, key, cols, rows, def) {
    const s = b.an.sort[key] || def;
    if (!s) return rows;
    const col = cols[s.i];
    const val = (r) => { const v = col.sort(r); return v === "" || v === undefined ? null : v; };
    return rows.map((r, i) => ({ r, i, v: val(r) }))
      .sort((x, y) => (x.v === null) - (y.v === null) || (x.v === null ? 0 : s.dir * cmpVal(x.v, y.v)) || x.i - y.i)
      .map((x) => x.r);
  }

  function anTable(b, key, cols, rows, opt = {}) {
    rows = anSortRows(b, key, cols, rows, opt.sort);
    b.an.tables[key] = { cols, rows, name: opt.file || key };
    const limit = b.an.limit[key] || AN_LIMIT;
    const shown = rows.slice(0, limit);
    const s = b.an.sort[key] || opt.sort;
    const head = cols.map((c, i) => {
      if (c.csvOnly) return "";
      const on = s && s.i === i ? (s.dir === 1 ? " sort-asc" : " sort-desc") : "";
      return `<th class="${c.r ? "r" : ""}${on}" data-an-sort="${key}:${i}"${c.title ? ` title="${esc(c.title)}"` : ""}>${esc(c.h)}</th>`;
    }).join("");
    const body = shown.length ? shown.map((r, i) =>
      `<tr${opt.click ? ` class="an-click" data-an-row="${key}:${i}"${opt.rowTitle ? ` title="${esc(opt.rowTitle(r))}"` : ""}` : ""}>${
        cols.filter((c) => !c.csvOnly).map((c) => `<td${c.r ? ' class="r"' : c.cls ? ` class="${c.cls}"` : ""}${c.style ? ` style="${c.style(r)}"` : ""}>${c.html(r)}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${cols.filter((c) => !c.csvOnly).length}" class="b-wait">${esc(opt.empty || "Keine Daten.")}</td></tr>`;
    const more = rows.length > limit
      ? `<button class="btn small an-more" data-an-more="${key}">Weitere ${fmtInt(Math.min(AN_LIMIT, rows.length - limit))} von ${fmtInt(rows.length - limit)} anzeigen</button>` : "";
    return `<div class="tbl-wrap"><table class="tbl an-tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${more}`;
  }

  const csvBtn = (key, label = "CSV") => `<button class="btn small" data-an-csv="${key}" title="Tabelle als CSV für Excel speichern (alle Zeilen)">${label}</button>`;
  const anCard = (title, actions, body, note) => `<div class="card an-card"><div class="an-head"><h3>${title}</h3><div class="an-actions">${actions}</div></div>
    ${note ? `<p class="batch-note">${note}</p>` : ""}${body}</div>`;

  // Wiederkehrende Spalten: Anzahl je Kategorie und Quote
  const intCol = (h, k, title) => ({ h, title, r: true, html: (r) => fmtInt(r[k]), csv: (r) => r[k], sort: (r) => r[k] });
  const quoteCol = { h: "Annahmequote", title: "angenommen / (angenommen + abgelehnt)", r: true,
    html: (r) => fmtPct(anQuote(r.acc, r.rej)), csv: (r) => csvPct(anQuote(r.acc, r.rej)), sort: (r) => anQuote(r.acc, r.rej) };
  const sumCols = (curs) => curs.map((cur) => ({ h: `Betrag ${cur}`, title: "Summe „Zu zahlen“ (ohne reine PDFs)", r: true,
    html: (r) => (r.sums.has(cur) ? money(r.sums.get(cur), cur) : "–"), csv: (r) => csvNum(r.sums.get(cur)), sort: (r) => r.sums.get(cur) ?? null }));

  function trendBadge(f) {
    const t = TRENDS.find(([k]) => k === f.trend);
    return `<span class="an-trend ${f.trend}" title="${esc(t[2])}">${esc(t[1])}</span>`;
  }
  function sparkHtml(f) {
    const pts = f.pts.slice(-SPARK_MAX);
    const more = f.pts.length > SPARK_MAX ? `<span class="an-spark-more" title="Nur die letzten ${SPARK_MAX} von ${f.pts.length} Rechnungen">…</span>` : "";
    return `<span class="an-spark">${more}${pts.map((p) => `<span class="an-dot ${p.acc ? "acc" : "rej"}" title="${esc(`${plainDate(p.date)} · Nr. ${p.nr} · ${p.acc ? "angenommen" : "abgelehnt"}${p.it.number ? " · " + p.it.number : ""}`)}"></span>`).join("")}</span>`;
  }

  // Kopfzeile: Umfang, Listenfilter, Duplikate, laufende Prüfung
  function anScopeLine(b, d) {
    const allN = b.items.length;
    const scope = [`<b>${fmtInt(d.list.length)}</b> ${d.list.length === 1 ? "Datei" : "Dateien"} ausgewertet`];
    if (b.filterFn) scope.push(`<span class="an-filtered">Listenfilter aktiv: ${fmtInt(d.all.length)} von ${fmtInt(allN)} Dateien</span> <button class="btn small an-clear">Filter zurücksetzen</button>`);
    if (d.dupSkipped) scope.push(`${fmtInt(d.dupSkipped)} ${d.dupSkipped === 1 ? "doppelte Datei" : "doppelte Dateien"} nicht mitgezählt`);
    if (b.running) scope.push(`<span class="b-progress">Prüfung läuft noch (${fmtInt(b.counts.done)} von ${fmtInt(allN)})</span>`);
    return scope.join(" · ");
  }

  function renderAnalysis(b) {
    b.an.lastRender = performance.now();
    const d = b.anData = computeAnalysis(b);
    b.an.tables = {};
    const t = d.total;
    $("#an-scope").innerHTML = anScopeLine(b, d);

    if (!d.all.length) {
      $("#an-body").innerHTML = `<div class="card"><div class="b-wait">Noch keine geprüften Dateien${b.filterFn ? " für diesen Filter" : ""}.</div></div>`;
      return;
    }

    const html = [];
    // 1. Übersicht
    const q = anQuote(t.acc, t.rej);
    const tiles = AN_CATS.map(([k, l]) => `<div class="an-tile ${k}" title="${esc(AN_CAT_TIP[k])}"><div class="an-tile-l">${esc(l)}</div>
      <div class="an-tile-v">${fmtInt(t[k])}</div><div class="an-tile-s">${fmtPct(t.n ? t[k] / t.n : null)} der Dateien</div></div>`).join("");
    const sumByCat = {};
    for (const it of d.list) { const c = anCat(it); if (c !== "pdf") addSum(sumByCat[c] ||= new Map(), it); }
    const ovRows = [
      ["Dateien ausgewertet", fmtInt(t.n)],
      ["Annahmequote (angenommen / angenommen + abgelehnt)", fmtPct(q)],
      ...AN_CATS.filter(([k]) => k !== "pdf").map(([k, l]) => [`Betrag ${l}`, sumHtml(sumByCat[k] || new Map())]),
      ["Firmen (Verkäufer)", fmtInt(d.firms.length)],
      ["Doppelte Rechnungen", b.an.dedup ? `${fmtInt(d.dupSkipped)} ${d.dupSkipped === 1 ? "Datei" : "Dateien"} nicht mitgezählt (gleiche Rechnung mit gleichem Ergebnis zählt einmal)`
        : `${fmtInt(d.all.filter(isDup).length)} doppelte Dateien, alle mitgezählt`],
      ["Ohne Rechnungsdatum", fmtInt(d.undated) + " (nicht im Zeitverlauf und Trend)"],
    ];
    b.an.overview = { t, q, sumByCat, d };
    html.push(anCard("Übersicht", csvBtn("overview"),
      `<div class="an-tiles">${tiles}<div class="an-tile quote" title="angenommen / (angenommen + abgelehnt); reine PDFs und nicht prüfbare zählen nicht mit">
        <div class="an-tile-l">Annahmequote</div><div class="an-tile-v">${fmtPct(q)}</div><div class="an-tile-s">${fmtInt(t.acc)} von ${fmtInt(t.acc + t.rej)} geprüften</div></div></div>
       <table class="kv an-kv">${ovRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`).join("")}</table>`,
      `Maßstab ist die Liste der <a href="#/zurueckweisung" data-an-reject>Zurückweisungsgründe</a>: <b>angenommen</b> = konform oder tolerierbar,
       <b>abgelehnt</b> = mindestens ein Zurückweisungsgrund. Wird die Liste geändert, rechnet die Auswertung sofort neu.`));

    // 2./3. Je Firma mit Trend
    const trendCounts = new Map(TRENDS.map(([k]) => [k, 0]));
    for (const f of d.firms) trendCounts.set(f.trend, trendCounts.get(f.trend) + 1);
    const chips = TRENDS.map(([k, l, tip]) => `<button class="btn small an-chip ${k}${b.an.trends.has(k) ? " active" : ""}" data-an-trend="${k}" title="${esc(tip)}">${esc(l)} <span class="an-chip-n">${fmtInt(trendCounts.get(k))}</span></button>`).join("");
    html.push(anCard(`Je Firma (Verkäufer) <span class="count">${fmtInt(d.firms.length)}</span>`, csvBtn("firms"),
      `<div class="an-toolbar"><div class="an-chips">${chips}</div>
        <input type="search" id="an-firm-q" class="batch-search" placeholder="Firma oder USt-IdNr.…" value="${esc(b.an.firmQuery)}"></div>
       <div id="an-firms"></div>`,
      `Rechnungen mit gleicher USt-IdNr. (BT-31) oder gleichem Namen (BT-27) des Verkäufers bilden eine Firma; „+n“ nennt weitere Namen bzw. USt-IdNr. Der <b>Verlauf</b> zeigt die Rechnungen nach Rechnungsdatum
       (grün angenommen, rot abgelehnt; nicht prüfbare und undatierte fehlen). <b>Trend</b>: „verbessert“ bzw. „verschlechtert“, wenn die letzten
       ${TREND_K} oder mehr Rechnungen dasselbe Ergebnis haben und davor das andere überwog; „seit“ nennt das Datum der ersten Rechnung dieser Folge.
       Klick auf eine Zeile zeigt die Rechnungen der Firma in der Liste.${d.noFirm ? ` Nicht enthalten: ${fmtInt(d.noFirm)} ${d.noFirm === 1 ? "Datei" : "Dateien"} ohne Verkäufer (z. B. nicht lesbar).` : ""}`));

    // 4. Zeitverlauf
    html.push(anCard("Zeitverlauf je Monat", csvBtn("months"),
      d.months.length ? `${monthChart(d.months)}<details class="an-details"><summary>Als Tabelle</summary>${anTable(b, "months", [
        { h: "Monat", html: (r) => fmtMonth(r.ym), csv: (r) => r.ym, sort: (r) => r.ym },
        intCol("Rechnungen", "n"), intCol("angenommen", "acc"), intCol("abgelehnt", "rej"), intCol("nicht prüfbar", "np"), quoteCol,
      ], d.months, { sort: { i: 0, dir: 1 }, file: "monate" })}</details>` : `<div class="b-wait">Keine Rechnung mit Rechnungsdatum.</div>`,
      "Nach Rechnungsdatum (BT-2). Reine PDFs haben kein Datum und fehlen hier."));

    // 5. Zurückweisungsgründe im Vergleich
    html.push(anCard("Zurückweisungsgründe im Vergleich", csvBtn("reasons"), anTable(b, "reasons", [
      { h: "Regel", html: (r) => `<span class="br-code sev-error">${esc(r.code)}</span>`, csv: (r) => csvText(r.code), sort: (r) => r.code },
      { h: "Zurückweisungsgrund", title: "Steht der Fehlercode auf der Liste? Klick stuft ihn um.", html: (r) => ruleRejectCell({ code: r.code, severity: "error" }),
        csv: (r) => (r.on ? "ja" : "nein"), sort: (r) => (r.on ? 0 : 1) },
      { h: "Meldung", cls: "br-label", html: (r) => `<span title="${esc(r.label)}">${esc(r.label)}</span>`, csv: (r) => csvText(r.label), sort: (r) => r.label },
      intCol("Rechnungen mit Fehler", "files", "Angenommene und abgelehnte Rechnungen mit diesem Fehler"),
      { h: "davon abgelehnt", r: true, title: "Rechnungen, die (auch) wegen dieses Grundes abgelehnt sind", html: (r) => (r.on ? fmtInt(r.rejFiles) : "–"), csv: (r) => (r.on ? r.rejFiles : ""), sort: (r) => (r.on ? r.rejFiles : null) },
      { h: "Anteil an abgelehnten", r: true, html: (r) => (r.on && t.rej ? fmtPct(r.rejFiles / t.rej) : "–"), csv: (r) => (r.on && t.rej ? csvPct(r.rejFiles / t.rej) : ""), sort: (r) => (r.on && t.rej ? r.rejFiles / t.rej : null) },
      { h: "Wirkung beim Umstufen", r: true, title: "ja → nein: so viele Rechnungen würden angenommen (nur an diesem Grund gescheitert). nein → ja: so viele angenommene Rechnungen würden abgelehnt.",
        html: (r) => (r.effect ? `<span class="an-effect ${r.on ? "acc" : "rej"}">${r.on ? "+" + fmtInt(r.effect) + " angenommen" : "+" + fmtInt(r.effect) + " abgelehnt"}</span>` : "–"),
        csv: (r) => (r.effect ? (r.on ? "+" : "-") + r.effect : 0), sort: (r) => r.effect },
      { h: "Firmen", r: true, html: (r) => fmtInt(r.firms.size), csv: (r) => r.firms.size, sort: (r) => r.firms.size },
    ], d.reasons, { sort: { i: 3, dir: -1 }, click: true, file: "gruende", empty: "Keine Fehler in den ausgewerteten Rechnungen.", rowTitle: () => "Klick zeigt die Rechnungen mit diesem Fehler in der Liste" }),
    `Alle Fehlercodes der angenommenen und abgelehnten Rechnungen. Die Spalte <b>Wirkung beim Umstufen</b> zeigt, was sich ändert, wenn der Code
     umgestuft wird: Für einen Zurückweisungsgrund die Rechnungen, die <i>nur</i> an ihm scheitern; für einen tolerierten Fehler die angenommenen
     Rechnungen, die ihn haben. Klick auf „ja“/„nein“ stuft um, Klick auf die Zeile zeigt die Rechnungen in der Liste.`));

    // 6. Nach Format/Profil
    html.push(anCard("Nach Format und Profil", csvBtn("formats"), anTable(b, "formats", [
      { h: "Format", html: (r) => esc(r.format), csv: (r) => csvText(r.format), sort: (r) => r.format },
      { h: "Profil", html: (r) => esc(r.profile), csv: (r) => csvText(r.profile), sort: (r) => r.profile },
      intCol("Dateien", "n"), intCol("angenommen", "acc"), intCol("abgelehnt", "rej"), intCol("reines PDF", "pdf"), intCol("nicht prüfbar", "np"), quoteCol,
      { h: "Firmen", r: true, html: (r) => fmtInt(r.firms.size), csv: (r) => r.firms.size, sort: (r) => r.firms.size },
    ], d.formats, { sort: { i: 2, dir: -1 }, file: "formate" })));

    // 7. Je Käufer
    html.push(anCard(`Je Käufer <span class="count">${fmtInt(d.buyers.length)}</span>`, csvBtn("buyers"), anTable(b, "buyers", [
      { h: "Käufer", html: (r) => esc(r.name), csv: (r) => csvText(r.name), sort: (r) => r.name },
      intCol("Rechnungen", "n"), intCol("angenommen", "acc"), intCol("abgelehnt", "rej"), intCol("nicht prüfbar", "np"), quoteCol,
      { h: "Firmen", title: "Verschiedene Verkäufer", r: true, html: (r) => fmtInt(r.firms.size), csv: (r) => r.firms.size, sort: (r) => r.firms.size },
      ...sumCols(d.currencies),
    ], d.buyers, { sort: { i: 1, dir: -1 }, file: "kaeufer" }), "Käufer nach Name (BT-44). Reine PDFs haben keinen Käufer und fehlen hier."));

    // 8. Stand der Umstellung
    const einv = t.n - t.pdf;
    const switched = d.firms.filter((f) => f.fmts.size > 1);
    const depthSel = `<label class="br-opt">Ordnerebene <select id="an-depth">${[["1", "1"], ["2", "2"], ["3", "3"], ["all", "ganzer Pfad"]].map(([v, l]) =>
      `<option value="${v}"${String(b.an.depth) === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>`;
    const pdfFolders = d.folders.filter((f) => f.pdf);
    html.push(anCard("Stand der Umstellung auf E-Rechnung", csvBtn("folders", "CSV Ordner") + csvBtn("fmtfirms", "CSV Formatwechsel"),
      `<div class="an-tiles"><div class="an-tile acc"><div class="an-tile-l">E-Rechnungen</div><div class="an-tile-v">${fmtInt(einv)}</div><div class="an-tile-s">${fmtPct(t.n ? einv / t.n : null)} der Dateien</div></div>
        <div class="an-tile pdf"><div class="an-tile-l">reine PDFs</div><div class="an-tile-v">${fmtInt(t.pdf)}</div><div class="an-tile-s">${fmtPct(t.n ? t.pdf / t.n : null)} der Dateien</div></div>
        <div class="an-tile"><div class="an-tile-l">Firmen mit Formatwechsel</div><div class="an-tile-v">${fmtInt(switched.length)}</div><div class="an-tile-s">von ${fmtInt(d.firms.length)} Firmen</div></div></div>
       <h4 class="an-sub">Reine PDFs je Ordner ${depthSel}</h4>
       <p class="batch-note">Reine PDFs enthalten keinen Verkäufer; sie werden deshalb keiner Firma zugeordnet, nur ihrem Ordner.</p>
       ${anTable(b, "folders", [
        { h: "Ordner", html: (r) => esc(r.folder), csv: (r) => csvText(r.folder), sort: (r) => r.folder },
        intCol("Dateien", "n"), intCol("reine PDFs", "pdf"), intCol("E-Rechnungen", "einv"),
        { h: "Anteil reine PDFs", r: true, html: (r) => fmtPct(r.n ? r.pdf / r.n : null), csv: (r) => csvPct(r.n ? r.pdf / r.n : null), sort: (r) => (r.n ? r.pdf / r.n : null) },
      ], pdfFolders, { sort: { i: 2, dir: -1 }, file: "ordner", empty: "Keine reinen PDFs." })}
       <h4 class="an-sub">Formatwechsel je Firma</h4>
       <p class="batch-note">Firmen, deren E-Rechnungen in mehr als einem Format oder Profil kommen, mit dem ersten und letzten Format nach Rechnungsdatum.</p>
       ${anTable(b, "fmtfirms", [
        { h: "Firma", html: (r) => esc(r.name), csv: (r) => csvText(r.name), sort: (r) => r.name },
        { h: "USt-IdNr.", html: (r) => esc(r.vat || "–"), csv: (r) => csvText(r.vat), sort: (r) => r.vat },
        { h: "Formate", html: (r) => esc([...r.fmts].map(([k, n]) => `${k} (${n})`).join(", ")), csv: (r) => csvText([...r.fmts].map(([k, n]) => `${k} (${n})`).join(", ")), sort: (r) => r.fmts.size },
        { h: "Erstes Format", html: (r) => esc(r.firstFmt || "–"), csv: (r) => csvText(r.firstFmt), sort: (r) => r.firstFmt },
        { h: "Letztes Format", html: (r) => esc(r.lastFmt || "–"), csv: (r) => csvText(r.lastFmt), sort: (r) => r.lastFmt },
        { h: "Letztes Format seit", html: (r) => esc(plainDate(r.fmtSince) || "–"), csv: (r) => csvText(plainDate(r.fmtSince)), sort: (r) => r.fmtSince },
      ], switched, { sort: { i: 5, dir: -1 }, file: "formatwechsel", empty: "Keine Firma mit mehreren Formaten.", click: true,
        rowTitle: () => "Klick zeigt die Rechnungen dieser Firma in der Liste" })}`));

    $("#an-body").innerHTML = html.join("");
    renderFirms(b);
  }

  const FIRM_COLS = () => [
    { h: "Firma", html: (r) => esc(r.name) + moreHint(r.allNames, "Weitere Namen"), csv: (r) => csvText(r.allNames.join(", ") || r.name), sort: (r) => r.name },
    { h: "USt-IdNr.", html: (r) => esc(r.vat || "–") + moreHint(r.allVats, "Weitere USt-IdNr."), csv: (r) => csvText(r.allVats.join(", ")), sort: (r) => r.vat },
    intCol("Rechnungen", "n"), intCol("angenommen", "acc"), intCol("abgelehnt", "rej"), intCol("nicht prüfbar", "np"), quoteCol,
    { h: "Trend", html: (r) => trendBadge(r) + (r.since ? `<div class="an-since">seit ${esc(plainDate(r.since))}</div>` : ""),
      csv: (r) => csvText(TREND_LABEL[r.trend]), sort: (r) => TRENDS.findIndex(([k]) => k === r.trend) },
    { h: "Trend seit", csvOnly: true, html: (r) => esc(plainDate(r.since) || "–"), csv: (r) => csvText(plainDate(r.since)), sort: (r) => r.since },
    { h: "Verlauf", html: sparkHtml, csv: (r) => csvText(r.pts.map((p) => (p.acc ? "A" : "X")).join("")), sort: (r) => r.pts.length,
      title: "Ergebnisse nach Rechnungsdatum: grün angenommen, rot abgelehnt (CSV: A/X)" },
    { h: "Letztes Ergebnis", html: (r) => (r.lastAcc == null ? "–" : r.lastAcc ? `<span class="b-verdict ok">angenommen</span>` : `<span class="b-verdict err">abgelehnt</span>`),
      csv: (r) => (r.lastAcc == null ? "" : r.lastAcc ? "angenommen" : "abgelehnt"), sort: (r) => (r.lastAcc == null ? null : r.lastAcc ? 1 : 0) },
    { h: "Erste Rechnung", html: (r) => esc(plainDate(r.first) || "–"), csv: (r) => csvText(plainDate(r.first)), sort: (r) => r.first },
    { h: "Letzte Rechnung", html: (r) => esc(plainDate(r.last) || "–"), csv: (r) => csvText(plainDate(r.last)), sort: (r) => r.last },
    { h: "Häufigste Zurückweisungsgründe", cls: "an-codes", html: (r) => esc(r.topCodes.slice(0, 3).map(([c, n]) => `${c} (${n})`).join(", ") || "–"),
      csv: (r) => csvText(r.topCodes.map(([c, n]) => `${c} (${n})`).join(", ")), sort: (r) => r.topCodes[0]?.[1] ?? null },
    ...sumCols(state.batch?.anData?.currencies || []),
  ];

  // "+n" mit Tooltip, wenn eine Firma unter mehreren Namen bzw. USt-IdNr. vorkommt
  const moreHint = (list, label) => (list.length > 1
    ? ` <span class="an-more-hint" title="${esc(label + ":\n" + list.slice(1).join("\n"))}">+${list.length - 1}</span>` : "");

  // Firmentabelle allein neu zeichnen (Suche, Trendfilter), damit das Suchfeld den Fokus behält
  function renderFirms(b) {
    const d = b.anData, q = b.an.firmQuery.toLowerCase(), qv = q.replace(/\s+/g, "");
    const rows = d.firms.filter((f) => (!b.an.trends.size || b.an.trends.has(f.trend))
      && (!q || f.allNames.some((n) => lc(n).includes(q)) || f.allVats.some((v) => lc(v).includes(qv))));
    $("#an-firms").innerHTML = anTable(b, "firms", FIRM_COLS(), rows, { sort: { i: 2, dir: -1 }, click: true, file: "firmen",
      empty: "Keine Firma für diesen Filter.", rowTitle: () => "Klick zeigt die Rechnungen dieser Firma in der Liste" });
  }

  /* Säulen je Monat, gestapelt: angenommen (unten), abgelehnt, nicht prüfbar. Eine Achse (Anzahl);
     die Quote steht im Tooltip und in der Tabelle. Status-Farben der App, dazu Legende und Tabelle. */
  function monthChart(months) {
    const W = 900, H = 240, L = 44, R = 8, T = 10, B = 28;
    const max = Math.max(1, ...months.map((m) => m.n));
    const step = niceStep(max / 4);
    const top = Math.ceil(max / step) * step;
    const pw = W - L - R, ph = H - T - B, band = pw / months.length;
    const bw = Math.max(2, Math.min(24, band * 0.7));
    const y = (v) => T + ph - (v / top) * ph;
    const grid = [];
    for (let v = 0; v <= top; v += step) {
      grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="an-grid"/><text x="${L - 6}" y="${y(v) + 4}" class="an-ax" text-anchor="end">${fmtInt(v)}</text>`);
    }
    const every = Math.max(1, Math.ceil(months.length / Math.floor(pw / 56)));
    const segs = [["acc", "var(--ok)"], ["rej", "var(--err)"], ["np", "var(--warn)"]];
    const bars = months.map((m, i) => {
      const cx = L + band * i + band / 2, x = cx - bw / 2;
      let base = 0, out = "";
      const visible = segs.filter(([k]) => m[k]);
      visible.forEach(([k, color], j) => {
        const y0 = y(base), y1 = y(base + m[k]);
        const h = Math.max(0, y0 - y1 - (j > 0 ? 2 : 0));   // 2px Abstand zwischen den Segmenten
        const isTop = j === visible.length - 1, r = Math.min(4, h, bw / 2);
        out += isTop && h > 0
          ? `<path d="M${x},${y1 + h} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y1 + h} Z" fill="${color}"/>`
          : `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" fill="${color}"/>`;
        base += m[k];
      });
      const label = i % every === 0 ? `<text x="${cx}" y="${H - 8}" class="an-ax" text-anchor="middle">${fmtMonth(m.ym)}</text>` : "";
      const tip = `${fmtMonth(m.ym)}: ${fmtInt(m.n)} Rechnungen · ${fmtInt(m.acc)} angenommen · ${fmtInt(m.rej)} abgelehnt${m.np ? ` · ${fmtInt(m.np)} nicht prüfbar` : ""} · Quote ${fmtPct(anQuote(m.acc, m.rej))}`;
      return `<g class="an-bar" data-tip="${esc(tip)}"><rect x="${L + band * i}" y="${T}" width="${band}" height="${ph}" class="an-hit"/>${out}${label}</g>`;
    }).join("");
    const legend = [["acc", "angenommen"], ["rej", "abgelehnt"], ["np", "nicht prüfbar"]]
      .map(([k, l]) => `<span class="an-leg"><span class="an-sw ${k}"></span>${l}</span>`).join("");
    return `<div class="an-legend">${legend}</div><div class="an-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Rechnungen je Monat nach Ergebnis">
      ${grid.join("")}<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="an-base"/>${bars}</svg><div class="an-tip" hidden></div></div>`;
  }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
    const f = raw / p;
    return Math.max(1, (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p);
  }

  function anCsv(b, key) {
    const stem = exportStem(b) + "-auswertung-";
    if (key === "overview") {
      const { t, q, sumByCat } = b.an.overview;
      const rows = [["Kennzahl", "Wert"], ["Dateien ausgewertet", t.n], ...AN_CATS.map(([k, l]) => [l, t[k]]),
        ["Annahmequote %", csvPct(q)], ["Doppelte nicht mitgezählt", b.anData.dupSkipped], ["Listenfilter aktiv", b.filterFn ? "ja" : "nein"],
        ["Firmen", b.anData.firms.length], ["Ohne Rechnungsdatum", b.anData.undated],
        ...AN_CATS.filter(([k]) => k !== "pdf").flatMap(([k, l]) => [...(sumByCat[k] || new Map())].map(([cur, n]) => [`Betrag ${l} ${cur}`, csvNum(n)])),
        ["Zurückweisungsgründe", csvText(reject.entries.map((e) => (e.except ? "!" : "") + e.code).join(", "))],
        ["Prüflauf", csvText(fmtRun(b.run))]];
      // Werte sind schon CSV-fertig (Zahl, csvPct, csvNum, csvText)
      return { name: stem + "uebersicht.csv", text: BOM + rows.map(([k, v]) => csvText(k) + ";" + (v ?? "")).join("\r\n") + "\r\n" };
    }
    const tb = b.an.tables[key];
    if (!tb) return null;
    const cols = tb.cols.filter((c) => !c.htmlOnly);
    const text = BOM + cols.map((c) => csvText(c.h)).join(";") + "\r\n" + tb.rows.map((r) => cols.map((c) => c.csv(r) ?? "").join(";")).join("\r\n") + "\r\n";
    return { name: stem + tb.name + ".csv", text };
  }

  function showAnalysis() {
    const b = state.batch;
    state.item = null;
    showView("analysis");
    $("#an-dedup").checked = b.an.dedup;
    renderAnalysis(b);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Firma, Regel oder Fehlergruppe in der Liste zeigen: Filter setzen, zur Liste
  function anShowInList(b, kind, r) {
    if (kind === "firms" || kind === "fmtfirms") b.view.firm = { kind: "Firma", label: r.name, nrs: r.nrs };
    else if (kind === "reasons" || kind === "notes") b.view.rule = r.code;
    else if (kind === "clusters") b.view.firm = { kind: "Fehlergruppe", label: r.codes.join(" + "), nrs: r.nrs };
    else if (kind === "topics") b.view.firm = { kind: "Fehlerthema", label: r.name, nrs: r.nrs };
    else if (kind === "dist") b.view.firm = { kind: "Fehlerregeln je Rechnung", label: r.label, nrs: r.nrs };
    else return;
    anGoList(b);
  }
  function anGoList(b) {
    b.filterFn = compileFilter(b.view);
    b.view.page = 0;
    b.dirty = true;
    b.scrollY = 0;
    go("#/liste");
  }

  // Die sichtbare der beiden Seiten neu zeichnen
  const anRerender = (b) => { if (!el.errorsView.hidden) renderErrors(b); else renderAnalysis(b); };

  function wireAnalysis() {
    const body = $("#an-body");
    // Tabellen (Sortieren, weitere Zeilen, CSV, Klick auf Zeilen, Umstufen) auf beiden Seiten gleich
    for (const page of [body, $("#fe-body"), $("#an-scope"), $("#fe-scope")]) page.addEventListener("click", (e) => {
      const b = state.batch;
      if (!b) return;
      if (rejectClick(e)) return;   // Zurückweisungsgrund umstufen; rejectApplied zeichnet neu
      if (e.target.closest("[data-an-reject]")) { e.preventDefault(); openReject(); return; }
      const sort = e.target.closest("[data-an-sort]");
      if (sort) {
        const [key, i] = sort.dataset.anSort.split(":");
        const cur = b.an.sort[key] || null, idx = Number(i);
        const tbl = b.an.tables[key];
        // erster Klick: Zahlen absteigend, Texte aufsteigend; dann umkehren
        const firstDir = tbl && tbl.cols[idx].r ? -1 : 1;
        b.an.sort[key] = cur && cur.i === idx ? { i: idx, dir: -cur.dir } : { i: idx, dir: firstDir };
        if (key === "firms") renderFirms(b); else anRerender(b);
        return;
      }
      const more = e.target.closest("[data-an-more]");
      if (more) {
        const key = more.dataset.anMore;
        b.an.limit[key] = (b.an.limit[key] || AN_LIMIT) + AN_LIMIT;
        if (key === "firms") renderFirms(b); else anRerender(b);
        return;
      }
      const csv = e.target.closest("[data-an-csv]");
      if (csv) {
        const f = anCsv(b, csv.dataset.anCsv);
        if (f) saveBlob(new Blob([f.text], { type: "text/csv;charset=utf-8" }), f.name);
        return;
      }
      const chip = e.target.closest("[data-an-trend]");
      if (chip) {
        const k = chip.dataset.anTrend, s = b.an.trends;
        if (e.ctrlKey || e.metaKey) { if (s.has(k)) s.delete(k); else s.add(k); }
        else if (s.size === 1 && s.has(k)) s.clear();
        else { s.clear(); s.add(k); }
        $$("[data-an-trend]", body).forEach((x) => x.classList.toggle("active", s.has(x.dataset.anTrend)));
        b.an.limit.firms = AN_LIMIT;
        renderFirms(b);
        return;
      }
      if (e.target.closest(".an-clear")) { clearFilters(b); anRerender(b); return; }
      const row = e.target.closest("tr[data-an-row]");
      if (row && !e.target.closest("a, button")) {
        const [key, i] = row.dataset.anRow.split(":");
        const r = b.an.tables[key]?.rows[Number(i)];
        if (r) anShowInList(b, key, r);
      }
    });
    body.addEventListener("input", (e) => {
      const b = state.batch;
      if (!b || e.target.id !== "an-firm-q") return;
      debouncedAn(() => { b.an.firmQuery = e.target.value.trim(); b.an.limit.firms = AN_LIMIT; renderFirms(b); });
    });
    body.addEventListener("change", (e) => {
      const b = state.batch;
      if (!b || e.target.id !== "an-depth") return;
      b.an.depth = e.target.value;
      renderAnalysis(b);
    });
    // Tooltip im Monatsdiagramm
    body.addEventListener("mousemove", (e) => {
      const g = e.target.closest?.(".an-bar"), chart = e.target.closest?.(".an-chart");
      const tip = chart && $(".an-tip", chart);
      $$(".an-bar.hover", body).forEach((x) => { if (x !== g) x.classList.remove("hover"); });
      if (!tip) return;
      if (!g) { tip.hidden = true; return; }
      g.classList.add("hover");
      tip.textContent = g.dataset.tip;
      tip.hidden = false;
      const rc = chart.getBoundingClientRect();
      const x = e.clientX - rc.left, w = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(rc.width - w, x - w / 2)) + "px";
      tip.style.top = Math.max(0, e.clientY - rc.top - tip.offsetHeight - 12) + "px";
    });
    body.addEventListener("mouseout", (e) => {
      if (e.relatedTarget?.closest?.(".an-bar")) return;
      $$(".an-tip", body).forEach((t) => { t.hidden = true; });
      $$(".an-bar.hover", body).forEach((x) => x.classList.remove("hover"));
    });
    $("#an-dedup").addEventListener("change", (e) => {
      const b = state.batch;
      if (!b) return;
      b.an.dedup = e.target.checked;
      renderAnalysis(b);
    });
    $("#an-back").addEventListener("click", () => go("#/liste"));
    $("#btn-batch-analysis").addEventListener("click", () => {
      const b = state.batch;
      if (!b) return;
      b.scrollY = window.scrollY;
      go("#/auswertung");
    });
  }
  let anTypingTimer = 0;
  const debouncedAn = (fn) => { clearTimeout(anTypingTimer); anTypingTimer = setTimeout(fn, 200); };

  /* ---------------------- Fehleranalyse (#/fehler) ---------------------- */

  /* Statistiken zu den Meldungen der Validatoren, über dieselben Rechnungen wie die Auswertung
     (Listenfilter, Duplikate). Gezählt werden geprüfte Rechnungen (angenommen, abgelehnt, nicht geprüft);
     reine PDFs und nicht lesbare Dateien haben keine Meldungen. Regelcodes, Schweregrad und Szenario hat
     jede Zeile; Hinweise, Meldungstexte und Fehlerstellen (XPath) nur, wenn die Meldungen vorliegen
     (in diesem Browser geprüft oder "…-meldungen.json" importiert). */

  const RULE_GROUPS = [
    ["schema", "Schema (XSD)", "Die Datei verletzt das XML-Schema: Formatfehler", /^cvc-/i],
    ["ferd", "ZUGFeRD/Factur-X (FeRD)", "Regeln der FeRD-Prüfung für EXTENDED und BASIC", /^(BR-FX|FX-)/i],
    ["de", "XRechnung national (BR-DE)", "Nationale Regeln der XRechnung-CIUS", /^BR-DEX?-/i],
    ["co", "Berechnungen und Bedingungen (BR-CO)", "Summen, Steuerbeträge und Abhängigkeiten zwischen Feldern", /^BR-CO-/i],
    ["cl", "Codelisten (BR-CL)", "Codes, die in der vorgeschriebenen Codeliste fehlen", /^BR-CL-/i],
    ["vat", "Umsatzsteuer-Kategorien (BR-S, BR-Z, BR-AE …)", "Regeln je Umsatzsteuer-Kategorie (Normalsatz, Nullsatz, Reverse Charge …)", /^BR-(S|Z|E|AE|IC|G|O|IG|IP|B)-/i],
    ["core", "EN 16931 Kernregeln (BR-01 …, BR-DEC)", "Pflichtfelder und Nachkommastellen der EN 16931", /^BR-(\d|DEC)/i],
    ["syntax", "Syntaxregeln (CII-SR, UBL-SR …)", "Regeln der jeweiligen Syntax (CII oder UBL)", /^(CII|UBL)-/i],
    ["peppol", "Peppol", "Regeln aus Peppol BIS, die in der EN-16931-Prüfung mitlaufen", /^PEPPOL-/i],
  ];
  const ruleGroup = (code) => RULE_GROUPS.find((g) => g[3].test(code)) || ["other", "Sonstige", "Regeln ohne erkennbare Gruppe oder Meldungen ohne Code", null];
  const SEV_ORDER = { error: 0, warning: 1, information: 2 };
  const HEAT_SIZES = [10, 15, 25, 40];

  /* Fachliches Thema einer Regel: nach dem ersten Rechnungsfeld (BT) oder der ersten Gruppe (BG) im Regeltext,
     Bereiche nach EN 16931; ohne BT/BG nach der Regelgruppe. */
  const FE_TOPICS = {
    head: ["Kopfdaten und Referenzen", "Rechnungsnummer, -datum, -art, Währung, Leitweg-ID/Käuferreferenz, Bestell-, Vertrags- und Projektbezüge, Anhänge (BT-1 … BT-26, BT-122 … BT-125)"],
    parties: ["Parteien und Adressen", "Verkäufer, Käufer, Zahlungsempfänger, Steuervertreter und Lieferung: Namen, Kennungen, USt-IdNr., Adressen, Kontakte (BT-27 … BT-80)"],
    payment: ["Zahlungsangaben", "Fälligkeit, Zahlungsbedingungen, Zahlungsart, IBAN/BIC, Karte, Lastschrift (BT-9, BT-20, BT-81 … BT-91)"],
    amounts: ["Beträge und Steuern", "Nachlässe und Zuschläge, Summen, Umsatzsteuer-Aufschlüsselung (BT-92 … BT-121)"],
    lines: ["Rechnungspositionen", "Menge, Preis, Artikel und Steuer der Positionen (BT-126 … BT-165)"],
    format: ["Format (Schema)", "Die Datei verletzt das XML-Schema"],
    other: ["Sonstige", "Regeln ohne Bezug auf ein Rechnungsfeld (BT/BG) im Regeltext"],
  };
  function ruleTopic(code, text) {
    if (/^cvc-/i.test(code)) return "format";
    const m = /\b(BT|BG)-(\d+)/i.exec(text || "");
    if (m) {
      const n = +m[2];
      if (m[1].toUpperCase() === "BG") return n <= 3 || n === 24 ? "head" : n <= 15 ? "parties" : n <= 19 ? "payment" : n <= 23 ? "amounts" : "lines";
      if (n === 9 || n === 20) return "payment";
      return n <= 26 ? "head" : n <= 80 ? "parties" : n <= 91 ? "payment" : n <= 121 ? "amounts" : n <= 125 ? "head" : "lines";
    }
    const g = ruleGroup(code)[0];
    return g === "vat" ? "amounts" : g === "schema" ? "format" : "other";
  }
  // Verteilung: verschiedene Fehlerregeln je Rechnung
  const FE_BINS = [[0, 0, "keine Fehler"], [1, 1, "1 Regel"], [2, 3, "2–3 Regeln"], [4, 10, "4–10 Regeln"], [11, Infinity, "mehr als 10 Regeln"]];
  const fmtDec = (x) => (x == null || !isFinite(x) ? "–" : x.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const csvDec = (x) => (x == null || !isFinite(x) ? "" : x.toFixed(1).replace(".", ","));

  // XPath ohne Namensräume und Indizes: /…/SellerTradeParty/SpecifiedTaxRegistration/ID
  function normPath(p) {
    if (!p) return "";
    if (/^\s*Zeile\b/i.test(p)) return "(Schemafehler: nur Zeile und Spalte)";   // Schemameldungen nennen keinen XPath
    const parts = String(p).replace(/Q\{[^}]*\}/g, "").replace(/\[[^\]]*\]/g, "").split("/")
      .map((s) => s.replace(/^\*:/, "").replace(/^[A-Za-z][\w.-]*:(?=[A-Za-z])/, "")).filter(Boolean);
    // Wurzel und Transaktion sind in jeder Rechnung gleich
    while (parts.length && /^(CrossIndustryInvoice|Invoice|CreditNote|SupplyChainTradeTransaction)$/.test(parts[0])) parts.shift();
    return parts.length ? parts.join("/") : "(ganze Rechnung)";
  }
  const msgLabel = (m) => shortText(m.t).replace(/\s+/g, " ").trim();

  function computeErrors(b) {
    const { all, list, dupSkipped, firmKey, firmNrs } = anScope(b);
    // geprüfte Rechnungen: mit Regelprüfung oder "nicht geprüft" (für die Szenario-Tabelle)
    const checked = list.filter((it) => it.status === "done" && it.cls !== "none");
    const validated = checked.filter((it) => it.cls !== "warn");
    const withMsgs = checked.filter((it) => it.msgs).length;
    const firmNames = new Map();
    for (const it of list) {
      const k = firmKey(it);
      if (!k || !it.seller) continue;
      const m = firmNames.get(k) || firmNames.set(k, new Map()).get(k);
      m.set(it.seller, (m.get(it.seller) || 0) + 1);
    }
    const firmName = (k) => [...(firmNames.get(k) || [])].sort((x, y) => y[1] - x[1])[0]?.[0] || k.slice(2);
    const label = (code) => b.rules.get(code)?.label || "";

    // Fehlercodes je Rechnung (einmal je Code) und Regelstatistik
    const errSets = new Map();   // it -> Set der Fehlercodes
    const ruleFiles = new Map(); // Fehlercode -> Anzahl Rechnungen
    for (const it of validated) {
      const s = new Set(itemErrorCodes(it));
      errSets.set(it, s);
      for (const c of s) ruleFiles.set(c, (ruleFiles.get(c) || 0) + 1);
    }

    // Überblick: fehlerfrei, nur Warnungen, mit Fehlern; Verteilung nach Zahl der Fehlerregeln
    const overview = { v: validated.length, np: checked.length - validated.length, clean: 0, warnOnly: 0, withErr: 0, rejected: 0,
      ruleSum: 0, msgSum: 0, rules: ruleFiles.size, rejRules: [...ruleFiles.keys()].filter(isRejectCode).length };
    const dist = FE_BINS.map(([lo, hi, label]) => ({ label, lo, hi, n: 0, rej: 0, nrs: new Set() }));
    for (const it of validated) {
      const n = errSets.get(it).size, rej = anCat(it) === "rej";
      if (n) { overview.withErr++; overview.ruleSum += n; overview.msgSum += it.errors || n; if (rej) overview.rejected++; }
      else if (it.warnings) overview.warnOnly++;
      else overview.clean++;
      const bin = dist.find((x) => n >= x.lo && n <= x.hi);
      bin.n++;
      bin.nrs.add(it.nr);
      if (rej) bin.rej++;
    }

    // Fehler nach Thema (Fehler und Warnungen)
    const topics = new Map();
    for (const it of validated) {
      const k = firmKey(it), seen = new Map();
      for (const c of it.codes || []) {
        const key = ruleTopic(c.code, label(c.code));
        let r = topics.get(key);
        if (!r) topics.set(key, r = { key, name: FE_TOPICS[key][0], tip: FE_TOPICS[key][1], codes: new Set(), errRules: new Map(),
          errFiles: 0, rejFiles: 0, warnFiles: 0, firms: new Set(), nrs: new Set() });
        r.codes.add(c.code);
        const sv = seen.get(r) || seen.set(r, { err: false, warn: false, rej: false }).get(r);
        if (c.severity === "error") {
          sv.err = true;
          r.errRules.set(c.code, (r.errRules.get(c.code) || 0) + 1);
          if (isRejectCode(c.code)) sv.rej = true;
        } else sv.warn = true;
      }
      for (const [r, sv] of seen) {
        if (sv.err) { r.errFiles++; r.nrs.add(it.nr); if (sv.rej) r.rejFiles++; if (k) r.firms.add(k); }
        if (sv.warn) r.warnFiles++;
      }
    }

    // Regelgruppen (Fehler und Warnungen)
    const groups = new Map();
    for (const it of validated) {
      const k = firmKey(it), seen = new Map();   // Gruppe -> { err, warn, rej }
      for (const c of it.codes || []) {
        const g = ruleGroup(c.code);
        let gr = groups.get(g[0]);
        if (!gr) groups.set(g[0], gr = { key: g[0], name: g[1], tip: g[2], rules: new Set(), errFiles: 0, rejFiles: 0, tolFiles: 0, warnFiles: 0, firms: new Set(), count: 0 });
        gr.rules.add(c.code);
        gr.count += c.count;
        const sv = seen.get(gr) || seen.set(gr, { err: false, warn: false, rej: false }).get(gr);
        if (c.severity === "error") { sv.err = true; if (isRejectCode(c.code)) sv.rej = true; } else sv.warn = true;
      }
      for (const [gr, sv] of seen) {
        if (sv.err) { gr.errFiles++; if (sv.rej) gr.rejFiles++; else gr.tolFiles++; if (k) gr.firms.add(k); }
        if (sv.warn) gr.warnFiles++;
      }
    }

    // Warnungen und Hinweise (Hinweise nur aus den Meldungen)
    const notes = new Map();
    const addNote = (code, sev, lbl, it, k, n) => {
      const key = sev + "\u0000" + code;
      let r = notes.get(key);
      if (!r) notes.set(key, r = { code, sev, label: lbl, files: 0, firms: new Set(), count: 0 });
      r.files++;
      r.count += n;
      if (k) r.firms.add(k);
    };
    for (const it of validated) {
      const k = firmKey(it);
      for (const c of it.codes || []) if (c.severity === "warning") addNote(c.code, "warning", label(c.code), it, k, c.count);
      if (!it.msgs) continue;
      const infos = new Map();
      for (const m of it.msgs) {
        if (m.s !== "information") continue;
        const code = ruleKey(m.c, m.t), x = infos.get(code);
        if (x) x.n++; else infos.set(code, { n: 1, lbl: msgLabel(m) });
      }
      for (const [code, x] of infos) addNote(code, "information", x.lbl, it, k, x.n);
    }

    // Regel × Firma (Fehler, auf Wunsch mit Warnungen)
    const heatSev = b.fe.heatWarn ? (c) => true : (c) => c.severity === "error";
    const cell = new Map(), heatRule = new Map(), heatFirm = new Map(), firmChecked = new Map();
    for (const it of validated) {
      const k = firmKey(it);
      if (!k) continue;
      firmChecked.set(k, (firmChecked.get(k) || 0) + 1);
      let any = false;
      for (const c of it.codes || []) {
        if (!heatSev(c)) continue;
        any = true;
        heatRule.set(c.code, (heatRule.get(c.code) || 0) + 1);
        const ck = k + "\u0000" + c.code;
        cell.set(ck, (cell.get(ck) || 0) + 1);
      }
      if (any) heatFirm.set(k, (heatFirm.get(k) || 0) + 1);
    }
    const heat = { cell, firmChecked, firmNrs, firmName,
      rules: [...heatRule].sort((x, y) => y[1] - x[1] || COLL.compare(x[0], y[0])).map(([c]) => c),
      firms: [...heatFirm].sort((x, y) => y[1] - x[1] || COLL.compare(firmName(x[0]), firmName(y[0]))).map(([k]) => k) };

    // Gemeinsame Fehler: Paare und Gruppen (Übereinstimmung = gemeinsam / mindestens eine der beiden)
    const pairN = new Map();
    for (const s of errSets.values()) {
      const cs = [...s].sort();
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
        const pk = cs[i] + "\u0000" + cs[j];
        pairN.set(pk, (pairN.get(pk) || 0) + 1);
      }
    }
    const pairs = [];
    for (const [pk, n] of pairN) {
      if (n < 2) continue;
      const [a, c] = pk.split("\u0000"), na = ruleFiles.get(a), nc = ruleFiles.get(c);
      pairs.push({ a, c, n, na, nc, ab: n / na, ba: n / nc, jac: n / (na + nc - n) });
    }
    // Gruppen: Paare mit Übereinstimmung ab 80 % verbinden
    const par = new Map();
    const fnd = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    for (const p of pairs) {
      if (p.jac < 0.8) continue;
      for (const x of [p.a, p.c]) if (!par.has(x)) par.set(x, x);
      const r1 = fnd(p.a), r2 = fnd(p.c);
      if (r1 !== r2) par.set(r2, r1);
    }
    const clusterOf = new Map();
    for (const x of par.keys()) {
      const r = fnd(x);
      if (!clusterOf.has(r)) clusterOf.set(r, []);
      clusterOf.get(r).push(x);
    }
    const clusters = [...clusterOf.values()].filter((cs) => cs.length > 1).map((cs) => {
      cs.sort(COLL.compare);
      let allN = 0, anyN = 0;
      const firms = new Set(), nrs = new Set();
      for (const [it, s] of errSets) {
        const hits = cs.filter((c) => s.has(c)).length;
        if (!hits) continue;
        anyN++;
        if (hits === cs.length) { allN++; nrs.add(it.nr); const k = firmKey(it); if (k) firms.add(k); }
      }
      return { codes: cs, allN, anyN, share: allN / anyN, firms, nrs, rej: cs.filter(isRejectCode).length };
    });

    // Nach Prüfszenario
    const scen = new Map();
    for (const it of checked) {
      const key = it.scenario || (it.cls === "warn" ? "(kein Prüfszenario)" : "(unbekannt)");
      let r = scen.get(key);
      if (!r) scen.set(key, r = { name: key, n: 0, withErr: 0, acc: 0, rej: 0, np: 0, errs: 0, warns: 0, rules: new Map() });
      r.n++;
      r[anCat(it)]++;
      r.errs += it.errors || 0;
      r.warns += it.warnings || 0;
      const s = errSets.get(it);
      if (s?.size) { r.withErr++; for (const c of s) r.rules.set(c, (r.rules.get(c) || 0) + 1); }
    }

    // Fehlerstellen (nur mit Meldungen)
    const paths = new Map();
    for (const it of validated) {
      if (!it.msgs) continue;
      const k = firmKey(it), seen = new Set();
      for (const m of it.msgs) {
        if (m.s !== "error" && m.s !== "warning") continue;
        const p = normPath(m.p) || "(ohne Pfad)";
        let r = paths.get(p);
        if (!r) paths.set(p, r = { path: p, errFiles: 0, warnFiles: 0, firms: new Set(), rules: new Map(), count: 0 });
        r.count++;
        const code = ruleKey(m.c, m.t);
        r.rules.set(code, (r.rules.get(code) || 0) + 1);
        const sk = p + "\u0000" + m.s;
        if (seen.has(sk)) continue;
        seen.add(sk);
        if (m.s === "error") r.errFiles++; else r.warnFiles++;
        if (k) r.firms.add(k);
      }
    }

    return { all, list, dupSkipped, checked, validated, withMsgs, groups: [...groups.values()], notes: [...notes.values()],
      heat, pairs, clusters, overview, dist, topics: [...topics.values()], scen: [...scen.values()], paths: [...paths.values()] };
  }

  const topRules = (m, n = 5) => [...m].sort((x, y) => y[1] - x[1] || COLL.compare(x[0], y[0])).slice(0, n).map(([c, k]) => `${c} (${k})`).join(", ");
  const sevBadge = (s) => `<span class="fe-sev ${s}">${esc(SEV_LABEL[s])}</span>`;
  const codeBadge = (c, sev = "error") => `<span class="br-code sev-${sev}">${esc(c)}</span>`;
  const pctCol = (h, f, title) => ({ h, title, r: true, html: (r) => fmtPct(f(r)), csv: (r) => csvPct(f(r)), sort: (r) => f(r) });
  const setCol = (h, k, title) => ({ h, title, r: true, html: (r) => fmtInt(r[k].size), csv: (r) => r[k].size, sort: (r) => r[k].size });

  // Zellfarbe: eine Farbe (Akzent), hell nach dunkel; ab etwa der Hälfte weiße Schrift
  const heatStyle = (v, max) => {
    if (!v) return "";
    const a = 0.12 + 0.78 * (v / Math.max(1, max));
    return `background: rgba(27, 77, 158, ${a.toFixed(2)});${a > 0.5 ? " color: #fff;" : ""}`;
  };

  function renderErrors(b) {
    b.fe.lastRender = performance.now();
    const d = b.feData = computeErrors(b);
    $("#fe-scope").innerHTML = anScopeLine(b, d);
    if (!d.checked.length) {
      $("#fe-body").innerHTML = `<div class="card"><div class="b-wait">Noch keine geprüften Rechnungen${b.filterFn ? " für diesen Filter" : ""}.</div></div>`;
      return;
    }
    const v = d.validated.length;
    const msgNote = d.withMsgs < d.checked.length
      ? ` <b>Nur ${fmtInt(d.withMsgs)} von ${fmtInt(d.checked.length)} Rechnungen haben Meldungen</b> (nach einem Import ohne „…-meldungen.json“ fehlen sie).` : "";
    const html = [];

    // Überblick
    const o = d.overview, pv = (n) => fmtPct(o.v ? n / o.v : null);
    const tile = (cls, l, val, sub, tip) => `<div class="an-tile ${cls}" title="${esc(tip)}"><div class="an-tile-l">${esc(l)}</div><div class="an-tile-v">${val}</div><div class="an-tile-s">${sub}</div></div>`;
    const tiles = [
      tile("", "Geprüfte Rechnungen", fmtInt(o.v), o.np ? `dazu ${fmtInt(o.np)} nicht geprüft` : "mit Regelprüfung", "Rechnungen, die gegen die Regeln geprüft wurden; Bezugsgröße der Anteile"),
      tile("acc", "Fehlerfrei", fmtInt(o.clean), `${pv(o.clean)} · ohne Warnungen`, "Keine Fehler und keine Warnungen (Hinweise zählen nicht)"),
      tile("np", "Nur Warnungen", fmtInt(o.warnOnly), pv(o.warnOnly), "Keine Fehler, aber mindestens eine Warnung"),
      tile("rej", "Mit Fehlern", fmtInt(o.withErr), `${pv(o.withErr)} · davon ${fmtInt(o.rejected)} abgelehnt`, "Mindestens ein Fehler; abgelehnt = mindestens ein Zurückweisungsgrund, der Rest ist tolerierbar"),
      tile("", "Ø Fehlerregeln", fmtDec(o.withErr ? o.ruleSum / o.withErr : null), `je Rechnung mit Fehlern · Ø ${fmtDec(o.withErr ? o.msgSum / o.withErr : null)} Meldungen`, "Verschiedene verletzte Regeln je Rechnung mit Fehlern; eine Regel kann mehrfach gemeldet werden"),
      tile("", "Verletzte Regeln", fmtInt(o.rules), `davon ${fmtInt(o.rejRules)} zur Ablehnung`, "Verschiedene Regeln mit mindestens einem Fehler; „zur Ablehnung“ = auf der Liste der Zurückweisungsgründe"),
    ].join("");
    const kv = [["Geprüfte Rechnungen", o.v, null], ["Nicht geprüft", o.np, null], ["Fehlerfrei", o.clean, o.clean / o.v], ["Nur Warnungen", o.warnOnly, o.warnOnly / o.v],
      ["Mit Fehlern", o.withErr, o.withErr / o.v], ["davon abgelehnt", o.rejected, o.rejected / o.v], ["davon nur tolerierbare Fehler", o.withErr - o.rejected, (o.withErr - o.rejected) / o.v],
      ["Ø Fehlerregeln je Rechnung mit Fehlern", o.withErr ? o.ruleSum / o.withErr : null, null, true], ["Ø Fehlermeldungen je Rechnung mit Fehlern", o.withErr ? o.msgSum / o.withErr : null, null, true],
      ["Verletzte Regeln", o.rules, null], ["davon Zurückweisungsgründe", o.rejRules, null]];
    b.an.tables.feover = { name: "fehler-ueberblick", rows: kv, cols: [
      { h: "Kennzahl", csv: (r) => csvText(r[0]) },
      { h: "Wert", csv: (r) => (r[3] ? csvDec(r[1]) : r[1]) },
      { h: "Anteil an geprüften", csv: (r) => (r[2] == null ? "" : csvPct(r[2])) }] };
    const maxBin = Math.max(1, ...d.dist.map((r) => r.n));
    // Balken nach Zurückweisungsgründen: abzulehnen, nur tolerierbare Fehler, ohne Fehler
    const segs = (rej, tol, ok, total) => [["rej", rej, "abzulehnen"], ["tol", tol, "nur tolerierbare Fehler"], ["ok", ok, "ohne Fehler"]]
      .filter(([, n]) => n).map(([k, n, l]) => `<span class="fe-seg ${k}" style="flex-grow:${n}" title="${esc(`${l}: ${fmtInt(n)} (${fmtPct(total ? n / total : null)})`)}"></span>`).join("");
    const tolN = o.withErr - o.rejected, okN = o.clean + o.warnOnly;
    const legend = [["rej", "abzulehnen", o.rejected], ["tol", "nur tolerierbare Fehler", tolN], ["ok", "ohne Fehler", okN]]
      .map(([k, l, n]) => `<span class="an-leg"><span class="an-sw fe-${k}"></span>${l} <b>${fmtInt(n)}</b> (${fmtPct(o.v ? n / o.v : null)})</span>`).join("");
    const rejBar = `<h4 class="an-sub">Ergebnis nach den Zurückweisungsgründen</h4><div class="an-legend">${legend}</div>
      <div class="fe-stack fe-stack-total" role="img" aria-label="${esc(`${fmtInt(o.rejected)} abzulehnen, ${fmtInt(tolN)} nur tolerierbare Fehler, ${fmtInt(okN)} ohne Fehler`)}">${segs(o.rejected, tolN, okN, o.v)}</div>`;
    html.push(anCard("Überblick", csvBtn("feover", "CSV Kennzahlen") + csvBtn("dist", "CSV Verteilung"),
      `<div class="an-tiles">${tiles}</div>${rejBar}<h4 class="an-sub">Verschiedene Fehlerregeln je Rechnung</h4>` + anTable(b, "dist", [
        { h: "Fehlerregeln", html: (r) => esc(r.label), csv: (r) => csvText(r.label), sort: (r) => r.lo },
        intCol("Rechnungen", "n"),
        pctCol("Anteil", (r) => (o.v ? r.n / o.v : null), "Anteil an den geprüften Rechnungen"),
        { h: "", cls: "fe-bar-cell", htmlOnly: true, sort: (r) => r.n, html: (r) => (r.n
          ? `<span class="fe-stack" style="width:${((r.n / maxBin) * 100).toFixed(1)}%">${r.lo ? segs(r.rej, r.n - r.rej, 0, r.n) : segs(0, 0, r.n, r.n)}</span>` : "") },
        intCol("davon abzulehnen", "rej", "Mit mindestens einem Fehler aus der Liste der Zurückweisungsgründe"),
        { h: "nur tolerierbar", r: true, title: "Fehler vorhanden, aber keiner davon ist Zurückweisungsgrund",
          html: (r) => fmtInt(r.lo ? r.n - r.rej : 0), csv: (r) => (r.lo ? r.n - r.rej : 0), sort: (r) => (r.lo ? r.n - r.rej : 0) },
      ], d.dist, { sort: { i: 0, dir: 1 }, click: true, file: "fehler-verteilung",
        rowTitle: () => "Klick zeigt diese Rechnungen in der Liste" }),
      `Bezugsgröße sind die ${fmtInt(o.v)} Rechnungen mit Regelprüfung. Gezählt werden verschiedene Regeln je Rechnung: ein falscher
       Steuerbetrag verletzt oft BR-CO-14, BR-CO-17 und BR-S-09 zugleich und zählt dann als 3 Regeln. Warnungen und Hinweise zählen hier nicht als Fehler.
       Rot sind Rechnungen mit mindestens einem Fehler aus der Liste der Zurückweisungsgründe, gelb Rechnungen, deren Fehler alle tolerierbar
       sind; ändert sich die Liste, ändern sich die Balken mit.`));

    // Fehler nach Thema
    html.push(anCard("Fehler nach Thema", csvBtn("topics"), anTable(b, "topics", [
      { h: "Thema", html: (r) => `<span title="${esc(r.tip)}">${esc(r.name)}</span>`, csv: (r) => csvText(r.name), sort: (r) => r.name },
      { h: "Regeln", r: true, title: "Verschiedene Regeln dieses Themas mit Fehler oder Warnung", html: (r) => `<span title="${esc([...r.codes].sort(COLL.compare).join(", "))}">${fmtInt(r.codes.size)}</span>`,
        csv: (r) => r.codes.size, sort: (r) => r.codes.size },
      intCol("Rechnungen mit Fehler", "errFiles"),
      pctCol("Anteil", (r) => (v ? r.errFiles / v : null), "Anteil an den geprüften Rechnungen"),
      intCol("davon Zurückweisungsgrund", "rejFiles", "Mindestens ein Fehler des Themas steht auf der Liste der Zurückweisungsgründe"),
      intCol("Rechnungen mit Warnung", "warnFiles"),
      setCol("Firmen", "firms", "Firmen mit Fehlern in diesem Thema"),
      { h: "Häufigste Fehler", cls: "fe-codes", html: (r) => esc(topRules(r.errRules, 4) || "–"), csv: (r) => csvText(topRules(r.errRules, 50)), sort: (r) => topRules(r.errRules, 1) },
    ], d.topics, { sort: { i: 2, dir: -1 }, click: true, file: "fehler-themen", empty: "Keine Fehler oder Warnungen.",
      rowTitle: () => "Klick zeigt die Rechnungen mit Fehlern in diesem Thema in der Liste" }),
    `Fachliche Sicht auf die Fehler: Jede Regel wird dem Bereich der Rechnung zugeordnet, den ihr Text zuerst nennt (Rechnungsfeld BT
     oder Gruppe BG nach EN 16931), z. B. BR-CO-14 „Invoice total VAT amount (BT-110)“ → Beträge und Steuern. Der Tooltip beim Thema
     nennt die Felder, bei „Regeln“ die Codes.`));

    // Regelgruppen
    html.push(anCard("Fehler nach Regelgruppe", csvBtn("groups"), anTable(b, "groups", [
      { h: "Regelgruppe", html: (r) => `<span title="${esc(r.tip)}">${esc(r.name)}</span>`, csv: (r) => csvText(r.name), sort: (r) => r.name },
      { h: "Regeln", r: true, title: "Verschiedene Regeln dieser Gruppe mit Fehler oder Warnung", html: (r) => `<span title="${esc([...r.rules].sort(COLL.compare).join(", "))}">${fmtInt(r.rules.size)}</span>`,
        csv: (r) => r.rules.size, sort: (r) => r.rules.size },
      intCol("Rechnungen mit Fehler", "errFiles"),
      pctCol("Anteil", (r) => (v ? r.errFiles / v : null), "Anteil an den geprüften Rechnungen"),
      intCol("davon Zurückweisungsgrund", "rejFiles", "Mindestens ein Fehler der Gruppe steht auf der Liste der Zurückweisungsgründe"),
      intCol("nur tolerierte", "tolFiles", "Fehler der Gruppe vorhanden, aber keiner davon ist Zurückweisungsgrund"),
      intCol("Rechnungen mit Warnung", "warnFiles"),
      setCol("Firmen", "firms", "Firmen mit Fehlern dieser Gruppe"),
      intCol("Vorkommen", "count", "Fehler und Warnungen insgesamt"),
      { h: "Regeln (Liste)", csvOnly: true, csv: (r) => csvText([...r.rules].sort(COLL.compare).join(", ")), html: () => "", sort: () => null },
    ], d.groups, { sort: { i: 2, dir: -1 }, file: "fehler-regelgruppen", empty: "Keine Fehler oder Warnungen." }),
    `Herkunft der Regeln: Schemafehler kommen aus der XSD-Prüfung, alle anderen aus den Schematron-Regeln. Bezugsgröße sind die
     ${fmtInt(v)} Rechnungen mit Regelprüfung. Der Tooltip bei „Regeln“ nennt die Codes.`));

    // Warnungen und Hinweise
    const sevs = b.fe.noteSev;
    const notes = d.notes.filter((r) => sevs.has(r.sev));
    const chip = (s, l) => `<button class="btn small${sevs.has(s) ? " active" : ""}" data-fe-sev="${s}">${l} <span class="an-chip-n">${fmtInt(d.notes.filter((r) => r.sev === s).length)}</span></button>`;
    html.push(anCard("Warnungen und Hinweise", csvBtn("notes"),
      `<div class="an-toolbar"><div class="an-chips">${chip("warning", "Warnungen")}${chip("information", "Hinweise")}</div></div>` + anTable(b, "notes", [
        { h: "Regel", html: (r) => codeBadge(r.code, r.sev), csv: (r) => csvText(r.code), sort: (r) => r.code },
        { h: "Schweregrad", html: (r) => sevBadge(r.sev), csv: (r) => SEV_LABEL[r.sev], sort: (r) => SEV_ORDER[r.sev] },
        { h: "Meldung", cls: "br-label", html: (r) => `<span title="${esc(r.label)}">${esc(r.label)}</span>`, csv: (r) => csvText(r.label), sort: (r) => r.label },
        intCol("Rechnungen", "files"), pctCol("Anteil", (r) => (v ? r.files / v : null)), setCol("Firmen", "firms"), intCol("Vorkommen", "count"),
      ], notes, { sort: { i: 3, dir: -1 }, click: true, file: "warnungen-hinweise", empty: "Keine Warnungen oder Hinweise für diese Auswahl.",
        rowTitle: () => "Klick zeigt die Rechnungen mit dieser Meldung in der Liste" }),
      `Warnungen und Hinweise machen eine Rechnung nie „nicht konform“, zeigen aber, was Lieferanten verbessern könnten.
       Hinweise stehen nur in den Meldungen.${msgNote}`));

    // Regel × Firma
    html.push(anCard("Regel × Firma", csvBtn("heat"), heatHtml(b, d.heat),
      `Je Zelle die Zahl der Rechnungen der Firma mit dieser Regel; je dunkler, desto mehr. Zeilen: die Firmen mit den meisten betroffenen Rechnungen,
       Spalten: die häufigsten Regeln. Klick auf eine Zelle zeigt die Rechnungen in der Liste. Das CSV enthält alle Firmen und Regeln.`));

    // Gemeinsame Fehler
    html.push(anCard("Fehler, die zusammen auftreten", csvBtn("clusters", "CSV Gruppen") + csvBtn("pairs", "CSV Paare"),
      `<h4 class="an-sub">Gruppen</h4>` + anTable(b, "clusters", [
        { h: "Regeln", cls: "fe-codes", html: (r) => r.codes.map((c) => `<span title="${esc(b.rules.get(c)?.label || "")}">${codeBadge(c)}</span>`).join(" "),
          csv: (r) => csvText(r.codes.join(" + ")), sort: (r) => r.codes.length },
        intCol("Rechnungen mit allen", "allN"), intCol("mit mindestens einer", "anyN"),
        pctCol("Übereinstimmung", (r) => r.share, "Rechnungen mit allen Regeln / Rechnungen mit mindestens einer"),
        setCol("Firmen", "firms"),
        { h: "Zurückweisungsgründe", r: true, title: "Wie viele der Regeln auf der Liste der Zurückweisungsgründe stehen", html: (r) => `${r.rej} von ${r.codes.length}`, csv: (r) => r.rej, sort: (r) => r.rej },
      ], d.clusters, { sort: { i: 1, dir: -1 }, click: true, file: "fehler-gruppen", empty: "Keine Regeln, die regelmäßig zusammen auftreten.",
        rowTitle: () => "Klick zeigt die Rechnungen mit allen Regeln der Gruppe in der Liste" })
      + `<h4 class="an-sub">Paare</h4>` + anTable(b, "pairs", [
        { h: "Regel A", html: (r) => codeBadge(r.a), csv: (r) => csvText(r.a), sort: (r) => r.a },
        { h: "Regel B", html: (r) => codeBadge(r.c), csv: (r) => csvText(r.c), sort: (r) => r.c },
        intCol("gemeinsam", "n", "Rechnungen mit beiden Fehlern"), intCol("A gesamt", "na"), intCol("B gesamt", "nc"),
        pctCol("B bei A", (r) => r.ab, "Anteil der Rechnungen mit A, die auch B haben"),
        pctCol("A bei B", (r) => r.ba, "Anteil der Rechnungen mit B, die auch A haben"),
        pctCol("Übereinstimmung", (r) => r.jac, "gemeinsam / mindestens einer der beiden"),
      ], d.pairs, { sort: { i: 2, dir: -1 }, file: "fehler-paare", empty: "Keine zwei Fehler kommen in mindestens zwei Rechnungen gemeinsam vor." }),
      `Viele Fehler haben eine gemeinsame Ursache: Ein falscher Steuerbetrag verletzt z. B. BR-CO-14, BR-CO-17 und BR-S-09 zugleich.
       <b>Gruppen</b> verbinden Regeln, deren Paare zu mindestens 80 % übereinstimmen; <b>Paare</b> zeigt alle Fehlerpaare, die in mindestens
       zwei Rechnungen gemeinsam vorkommen. Gezählt werden nur Fehler, keine Warnungen.`));

    // Nach Prüfszenario
    html.push(anCard("Nach Prüfszenario", csvBtn("scen"), anTable(b, "scen", [
      { h: "Prüfszenario", html: (r) => esc(r.name), csv: (r) => csvText(r.name), sort: (r) => r.name },
      intCol("Rechnungen", "n"), intCol("mit Fehlern", "withErr"),
      pctCol("Fehlerquote", (r) => (r.n - r.np ? r.withErr / (r.n - r.np) : null), "Rechnungen mit mindestens einem Fehler / geprüfte Rechnungen"),
      intCol("angenommen", "acc"), intCol("abgelehnt", "rej"), quoteCol,
      { h: "Ø Fehler", r: true, title: "Fehlermeldungen je Rechnung", html: (r) => (r.n ? (r.errs / r.n).toLocaleString("de-DE", { maximumFractionDigits: 1 }) : "–"),
        csv: (r) => (r.n ? (r.errs / r.n).toFixed(1).replace(".", ",") : ""), sort: (r) => (r.n ? r.errs / r.n : null) },
      { h: "Ø Warnungen", r: true, html: (r) => (r.n ? (r.warns / r.n).toLocaleString("de-DE", { maximumFractionDigits: 1 }) : "–"),
        csv: (r) => (r.n ? (r.warns / r.n).toFixed(1).replace(".", ",") : ""), sort: (r) => (r.n ? r.warns / r.n : null) },
      { h: "Häufigste Fehler", cls: "an-codes", html: (r) => esc(topRules(r.rules) || "–"), csv: (r) => csvText(topRules(r.rules, 20)), sort: (r) => r.rules.size },
    ], d.scen, { sort: { i: 1, dir: -1 }, file: "fehler-szenarien" }),
    `Welcher Validator welche Rechnung geprüft hat: XRechnung und EN 16931 mit der KoSIT-Konfiguration, ZUGFeRD/Factur-X EXTENDED und BASIC
     mit den FeRD-Regeln. „(kein Prüfszenario)“ sind nicht geprüfte Rechnungen, z. B. ZUGFeRD MINIMUM.`));

    // Fehlerstellen
    const pathEl = (p) => p.split("/").slice(-3).join(" / ");
    html.push(anCard("Fehlerstellen", csvBtn("paths"), anTable(b, "paths", [
      { h: "Element", html: (r) => `<span class="fe-path" title="${esc(r.path)}">${esc(pathEl(r.path))}</span>`, csv: (r) => csvText(pathEl(r.path)), sort: (r) => pathEl(r.path) },
      { h: "Pfad", csvOnly: true, csv: (r) => csvText(r.path), html: () => "", sort: (r) => r.path },
      intCol("Rechnungen mit Fehler", "errFiles"), intCol("mit Warnung", "warnFiles"), setCol("Firmen", "firms"),
      { h: "Regeln", cls: "an-codes", html: (r) => esc(topRules(r.rules)), csv: (r) => csvText(topRules(r.rules, 50)), sort: (r) => r.rules.size },
      intCol("Vorkommen", "count"),
    ], d.paths, { sort: { i: 2, dir: -1 }, file: "fehlerstellen", empty: d.withMsgs ? "Keine Fehler oder Warnungen." : "Keine Meldungen vorhanden (Import ohne „…-meldungen.json“)." }),
    `Die Elemente, an denen Fehler und Warnungen gemeldet werden: der XPath aus dem Prüfbericht ohne Namensräume und Positionen, sodass
     z. B. alle Rechnungspositionen zusammenfallen. Angezeigt sind die letzten drei Elemente, der Tooltip und das CSV nennen den ganzen Pfad.
     Schemafehler nennen keinen Pfad, nur Zeile und Spalte; Regeln, die die Rechnung als Ganzes prüfen (z. B. BR-DE-15), stehen unter
     „(ganze Rechnung)“.${msgNote}`));

    $("#fe-body").innerHTML = html.join("");
  }

  function heatHtml(b, h) {
    const nR = b.fe.heatSize, rules = h.rules.slice(0, nR), firms = h.firms.slice(0, nR);
    b.fe.heat = { rules, firms, h };
    // CSV: alle Paare Firma/Regel (lang), für Pivot-Tabellen
    const rows = [];
    for (const k of h.firms) for (const c of h.rules) { const n = h.cell.get(k + "\u0000" + c); if (n) rows.push({ k, c, n }); }
    b.an.tables.heat = { name: "regel-firma", rows, cols: [
      { h: "Firma", csv: (r) => csvText(h.firmName(r.k)) }, { h: "Regel", csv: (r) => csvText(r.c) },
      { h: "Rechnungen mit Regel", csv: (r) => r.n }, { h: "Rechnungen der Firma (geprüft)", csv: (r) => h.firmChecked.get(r.k) || 0 },
      { h: "Schweregrad", csv: (r) => SEV_LABEL[b.rules.get(r.c)?.severity] || "" }] };
    const controls = `<div class="an-toolbar"><label class="br-opt"><input type="checkbox" id="fe-heat-warn"${b.fe.heatWarn ? " checked" : ""}> Warnungen einbeziehen</label>
      <label class="br-opt">Größe <select id="fe-heat-size">${HEAT_SIZES.map((n) => `<option${n === nR ? " selected" : ""}>${n}</option>`).join("")}</select> Regeln × Firmen</label></div>`;
    if (!rules.length) return controls + `<div class="b-wait">Keine Fehler${b.fe.heatWarn ? " oder Warnungen" : ""}.</div>`;
    let max = 1;
    for (const k of firms) for (const c of rules) max = Math.max(max, h.cell.get(k + "\u0000" + c) || 0);
    const head = `<tr><th class="fe-heat-corner">Firma <span class="fe-heat-n">geprüft</span></th>${rules.map((c) =>
      `<th class="fe-heat-col" title="${esc(c + (b.rules.get(c)?.label ? "\n" + b.rules.get(c).label : ""))}"><span>${esc(c)}</span></th>`).join("")}</tr>`;
    const body = firms.map((k, fi) => `<tr><th class="fe-heat-row" title="${esc(h.firmName(k))}">${esc(h.firmName(k))} <span class="fe-heat-n">${fmtInt(h.firmChecked.get(k))}</span></th>${
      rules.map((c, ri) => {
        const n = h.cell.get(k + "\u0000" + c) || 0;
        return `<td class="fe-heat-cell${n ? " on" : ""}" style="${heatStyle(n, max)}"${n ? ` data-fe-cell="${fi}:${ri}"` : ""}
          title="${esc(`${h.firmName(k)} · ${c}: ${n} von ${h.firmChecked.get(k)} geprüften Rechnungen`)}">${n || ""}</td>`;
      }).join("")}</tr>`).join("");
    const cut = h.rules.length > nR || h.firms.length > nR
      ? `<p class="batch-note">Gezeigt: ${fmtInt(rules.length)} von ${fmtInt(h.rules.length)} Regeln und ${fmtInt(firms.length)} von ${fmtInt(h.firms.length)} Firmen.</p>` : "";
    return controls + `<div class="tbl-wrap"><table class="fe-heat">${head}${body}</table></div>` + cut;
  }

  function showErrors() {
    const b = state.batch;
    state.item = null;
    showView("errors");
    $("#fe-dedup").checked = b.an.dedup;
    renderErrors(b);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Klicks nur auf der Fehlerseite (Tabellen, Sortieren und CSV laufen über wireAnalysis)
  function wireErrors() {
    const body = $("#fe-body");
    body.addEventListener("click", (e) => {
      const b = state.batch;
      if (!b) return;
      const sev = e.target.closest("[data-fe-sev]");
      if (sev) {
        const s = b.fe.noteSev, k = sev.dataset.feSev;
        if (s.has(k) && s.size > 1) s.delete(k); else s.add(k);
        renderErrors(b);
        return;
      }
      const cellEl = e.target.closest("[data-fe-cell]");
      if (cellEl && b.fe.heat) {
        const [fi, ri] = cellEl.dataset.feCell.split(":").map(Number);
        const { rules, firms, h } = b.fe.heat;
        b.view.firm = { label: h.firmName(firms[fi]), nrs: h.firmNrs.get(firms[fi]) };
        b.view.rule = rules[ri];
        anGoList(b);
      }
    });
    body.addEventListener("change", (e) => {
      const b = state.batch;
      if (!b) return;
      if (e.target.id === "fe-heat-warn") { b.fe.heatWarn = e.target.checked; renderErrors(b); }
      else if (e.target.id === "fe-heat-size") { b.fe.heatSize = Number(e.target.value); renderErrors(b); }
    });
    $("#fe-dedup").addEventListener("change", (e) => {
      const b = state.batch;
      if (!b) return;
      b.an.dedup = e.target.checked;
      renderErrors(b);
    });
    $("#fe-back").addEventListener("click", () => go("#/liste"));
    $("#fe-analysis").addEventListener("click", () => go("#/auswertung"));
    const open = () => { const b = state.batch; if (!b) return; if (!el.batch.hidden) b.scrollY = window.scrollY; go("#/fehler"); };
    $("#btn-batch-errors").addEventListener("click", open);
    $("#an-errors").addEventListener("click", open);
  }

  /* ------------------ Zurückweisungsgründe bearbeiten ------------------- */

  // Editor unter #/zurueckweisung; "Zurück" führt in die Ansicht, aus der er geöffnet wurde
  function openReject() {
    if (location.hash === "#/zurueckweisung") return;
    if (state.batch && !el.batch.hidden) state.batch.scrollY = window.scrollY;
    state.rejectFrom = true;
    go("#/zurueckweisung");
  }

  function showReject() {
    showView("reject");
    renderReject();
    window.scrollTo({ top: 0 });
  }

  function closeReject() {
    if (state.rejectFrom) { state.rejectFrom = false; history.back(); return; }
    go(state.batch ? "#/liste" : state.res && !state.item ? "#/rechnung" : "");
  }

  function renderRejectHead() {
    const n = reject.entries.length;
    $("#rj-summary").innerHTML = `${fmtInt(n)} ${n === 1 ? "Eintrag" : "Einträge"} · `
      + (reject.unsaved ? "<strong>Änderungen nicht gespeichert</strong>"
        : reject.custom ? "eigene Liste, gespeichert in <code>einstellungen/zurueckweisungsgruende.json</code>" : "Standardliste (unverändert)")
      + (reject.status ? `<span class="b-meta">${esc(reject.status)}</span>` : "");
    const err = $("#rj-error");
    err.hidden = !reject.error;
    err.textContent = reject.error;
  }

  // Bedeutung eines Eintrags: Erklärung der Regel bzw. Hinweis, was ein Muster erfasst
  function rejectMeaning(e) {
    if (/^[^*]+\*$/.test(e.code)) return `Alle Fehlercodes, die mit „${e.code.slice(0, -1)}“ beginnen.`;
    if (e.code.includes("*")) return "Alle Fehlercodes, die auf das Muster passen (* steht für beliebige Zeichen).";
    // Codes sind groß geschrieben (BR-…), Schemafehler klein (cvc-…): bei abweichender Eingabe beides versuchen
    const info = window.RuleInfo?.explain(e.code, "") || window.RuleInfo?.explain(e.code.toUpperCase(), "");
    return info?.detail || info?.family || "";
  }

  // Fehlercodes der aktuellen Prüfung (Stapelliste und geöffnete Rechnung), die als tolerierbar gelten
  function toleratedNow() {
    const out = new Map();
    for (const r of state.batch?.rules.values() || []) {
      if (r.severity === "error" && r.files && !isRejectCode(r.code)) out.set(r.code, { code: r.code, label: r.label, files: r.files });
    }
    for (const m of state.res?.validation?.messages || []) {
      const key = ruleKey(m.code, m.text);
      if (m.severity === "error" && !isRejectCode(key) && !out.has(key)) out.set(key, { code: key, label: shortText(m.text), files: null });
    }
    return [...out.values()].sort((x, y) => (y.files || 0) - (x.files || 0) || COLL.compare(x.code, y.code));
  }

  function renderReject() {
    renderRejectHead();
    const q = $("#rj-search").value.trim().toLowerCase();
    const kind = (e) => (e.except ? 2 : e.code.includes("*") ? 0 : 1);   // Muster, Codes, Ausnahmen
    const rows = reject.entries
      .map((e) => ({ e, mean: rejectMeaning(e) }))
      .filter(({ e, mean }) => !q || `${e.code} ${e.note} ${mean}`.toLowerCase().includes(q))
      .sort((x, y) => kind(x.e) - kind(y.e) || COLL.compare(x.e.code, y.e.code));
    el.rejectBody.innerHTML = rows.length ? rows.map(({ e, mean }) => `<tr data-code="${esc(e.code)}">
        <td><span class="br-code">${esc(e.code)}</span>${e.code.includes("*") ? `<span class="rj-tag">Muster</span>` : ""}${e.except
          ? `<span class="rj-tag ex" title="Dieser Code gilt trotz eines passenden Musters als tolerierbar">Ausnahme</span>` : ""}</td>
        <td class="rj-mean">${esc(mean)}</td>
        <td><input class="rj-note" value="${esc(e.note)}" title="${esc(e.note)}" maxlength="500" placeholder="Begründung…" aria-label="Begründung zu ${esc(e.code)}"></td>
        <td class="r"><button class="btn small rj-del" title="Eintrag von der Liste nehmen">Entfernen</button></td></tr>`).join("")
      : `<tr><td colspan="4" class="b-wait">${reject.entries.length ? "Kein Eintrag passt zur Suche."
        : "Die Liste ist leer: Kein Fehler führt zu „nicht konform“, alle Fehler gelten als tolerierbar."}</td></tr>`;

    const tol = toleratedNow();
    $("#rj-tol-card").hidden = !tol.length;
    $("#rj-tol tbody").innerHTML = tol.map((t) => `<tr>
        <td><span class="br-code">${esc(t.code)}</span></td>
        <td class="rj-mean" title="${esc(t.label)}">${esc(t.label)}</td>
        <td class="r">${t.files == null ? "–" : fmtInt(t.files)}</td>
        <td class="r"><button class="btn small" data-rj-toggle="${esc(t.code)}">Als Zurückweisungsgrund aufnehmen</button></td></tr>`).join("");
  }

  async function rejectImport(file) {
    try {
      reject.entries = rejectParse(await file.text());
      rejectChanged();   // speichert und stuft alles neu ein
    } catch (e) {
      reject.error = `${file.name}: ${e.message}.`;
    }
    renderRejectHead();
  }

  function rejectReset() {
    rejectSet(rejectDefaults(), false);
    rejectSave();
    rejectApplied();
  }

  /* ---------------------- Zeile öffnen (#/liste/<Nr.>) ---------------------- */

  function openItem(b, nr) {
    const it = b.byNr.get(nr);
    if (!it || !openable(it)) { history.replaceState(null, "", "#/liste"); showBatch(); return; }
    if (!el.batch.hidden) b.scrollY = window.scrollY;
    state.backIsList = !!state.navFromList;
    state.navFromList = false;
    if (it.file) { analyzeBlob(it.file, it.file.name, it); return; }
    renderBatchDoc(b, it);
    state.item = it;
    showView("doc");
    window.scrollTo({ top: 0 });
  }

  // Importierte Zeile ohne Datei: Eckdaten und Meldungen aus dem Import
  function renderBatchDoc(b, it) {
    const failed = it.status === "failed";
    const cls = failed ? "err" : it.cls === "none" ? "warn" : it.cls;
    const icon = { ok: "✓", err: "✕", tol: "≈", warn: "!" }[cls] || "?";
    const counts = failed || it.cls === "none" ? "" : ` · ${it.errors} Fehler · ${it.warnings} Warnungen · ${it.infos} Hinweise`;
    el.bdStatus.className = "status " + cls;
    el.bdStatus.innerHTML = `
      <div class="status-icon">${icon}</div>
      <div>
        <div class="status-title">${esc(failed ? "nicht lesbar" : it.verdict)}</div>
        <div class="status-sub">Nr. ${it.nr} · aus dem Import${esc(counts)}</div>
      </div>
      <div class="status-file">${esc(it.path)}
        <button class="btn small" data-back>← Zur Liste</button></div>`;
    const rows = [
      ["Nr.", it.nr], ["Datei", it.path], ["Ergebnis", failed ? "nicht lesbar" : it.verdict],
      ["Rechnungsnummer", it.number], ["Rechnungsdatum", plainDate(it.issueDate)],
      ["Verkäufer", it.seller], ["USt-IdNr. Verkäufer", it.sellerVat], ["Käufer", it.buyer],
      ["Format", it.format], ["Profil", it.profile], ["Prüfszenario", it.scenario],
      ["Zu zahlen", it.due != null && it.due !== "" ? money(it.due, it.currency) : ""],
      ["Fällig am", plainDate(it.dueDate)], ["Meldung", it.message],
      ["Doppelt mit", dupList(it, (d) => `Nr. ${d.nr}`, ", ")],
      ["Prüflauf", fmtRun(b.run)],
    ].filter(([, v]) => v != null && v !== "");
    // money() liefert bereits maskiertes HTML, alles andere wird hier maskiert
    el.bdKv.innerHTML = rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${k === "Zu zahlen" ? v : esc(v)}</td></tr>`).join("");
    if (!it.msgs) {
      el.bdCount.textContent = "–";
      el.bdMsgs.innerHTML = `<div class="val-empty">Für diese Zeile wurden keine Meldungen importiert. Die Meldungen
        stehen in der Datei „…-meldungen.json“ desselben Prüflaufs (Importieren…).</div>`;
    } else {
      el.bdCount.textContent = it.msgs.length;
      el.bdCount.className = "pill " + (it.errors ? "" : "ok");
      redrawMsgs(el.bdMsgs, it.msgs.length ? valGroupsHtml(it.msgs.map(unpackMsg), "all", false)
        : `<div class="val-empty">${it.cls === "ok" ? "✓ Keine Regelverstöße gefunden." : "Keine Prüfmeldungen."}</div>`);
    }
  }

  /* ------------------------------ Exporte ------------------------------- */

  /* CSV für Excel (deutsch): Semikolon, Dezimalkomma, UTF-8 mit BOM. Textfelder, die mit
     = + - @ beginnen, bekommen ein Hochkomma vorangestellt (keine Formeln aus fremden Rechnungen). */
  function csvText(v) {
    let s = v == null ? "" : String(v).replace(/\s+/g, " ").trim();   // Zeilenumbrüche aus dem XML
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function csvNum(v) {
    const n = numOrNull(v);
    return n == null ? "" : n.toFixed(2).replace(".", ",");
  }
  const CSV_COLS = [
    ["Nr.", (it) => it.nr],
    ["Datei", (it) => csvText(it.path)],
    ["Ergebnis", (it) => csvText(it.status === "failed" ? "nicht lesbar" : it.verdict)],
    ["Fehler", (it) => it.errors ?? ""], ["Warnungen", (it) => it.warnings ?? ""], ["Hinweise", (it) => it.infos ?? ""],
    ["Rechnungsnummer", (it) => csvText(it.number)],
    ["Rechnungsdatum", (it) => csvText(plainDate(it.issueDate))],
    ["Verkäufer", (it) => csvText(it.seller)], ["USt-IdNr. Verkäufer", (it) => csvText(it.sellerVat)],
    ["Käufer", (it) => csvText(it.buyer)],
    ["Format", (it) => csvText(it.format)], ["Profil", (it) => csvText(it.profile)],
    ["Prüfszenario", (it) => csvText(it.scenario)],
    ["Zu zahlen", (it) => csvNum(it.due)], ["Währung", (it) => csvText(it.currency)],
    ["Fällig am", (it) => csvText(plainDate(it.dueDate))],
    ["PDF-Auffälligkeiten", (it) => it.pdfIssues ?? ""],
    ["Fehlerregeln", (it) => csvText(itemErrorCodes(it).join(", "))],
    ["Zurückweisungsgründe", (it) => csvText(rejectCodesOf(it).join(", "))],
    ["Warnungsregeln", (it) => csvText((it.codes || []).filter((c) => c.severity === "warning").map((c) => c.code).join(", "))],
    ["Doppelt mit Nr.", (it) => csvText(dupList(it, (d) => d.nr, ", "))],
    ["Meldung", (it) => csvText(it.message)],
  ];
  const MSG_COLS = ["Nr.", "Datei", "Schweregrad", "Code", "Zurückweisungsgrund", "Meldung", "Pfad", "Zeile"];

  const BOM = "﻿";
  // Liste der angezeigten Zeilen in der angezeigten Reihenfolge
  function listCsvParts(items) {
    return [BOM + CSV_COLS.map(([h]) => h).join(";") + "\r\n"]
      .concat(items.map((it) => CSV_COLS.map(([, f]) => f(it)).join(";") + "\r\n"));
  }
  // Eine Zeile je Meldung, verknüpft über die Nr.
  function msgsCsvParts(items) {
    const out = [BOM + MSG_COLS.join(";") + "\r\n"];
    for (const it of items) {
      for (const m of it.msgs || []) {
        const rej = m.s === "error" ? (isRejectCode(ruleKey(m.c, m.t)) ? "ja" : "nein") : "";
        out.push([it.nr, csvText(it.path), SEV_LABEL[m.s], csvText(m.c), rej, csvText(m.t), csvText(m.p), m.l ?? ""].join(";") + "\r\n");
      }
    }
    return out;
  }

  const LIST_FORMAT = "xrechnung-viewer/liste", MSGS_FORMAT = "xrechnung-viewer/meldungen";
  const LIST_FIELDS = ["nr", "path", "status", "cls", "verdict", "errors", "warnings", "infos", "message", "number",
    "issueDate", "dueDate", "currency", "seller", "sellerVat", "buyer", "profile", "scenario", "format", "due", "pdfIssues", "codes"];

  // JSON in Teilen (je Eintrag), damit auch 20.000 Zeilen keinen riesigen String brauchen
  function jsonParts(head, entries) {
    const parts = [JSON.stringify(head).slice(0, -1) + ',"items":['];
    entries.forEach((e, i) => parts.push((i ? "," : "") + JSON.stringify(e)));
    parts.push("]}\n");
    return parts;
  }
  function listJsonParts(b, items) {
    const used = new Set();
    items.forEach((it) => it.codes?.forEach((c) => used.add(c.code)));
    const rules = [...used].map((code) => { const r = b.rules.get(code); return { code, severity: r?.severity, label: r?.label }; });
    // rejectList: Stand der Liste beim Export (nur zur Nachvollziehbarkeit; beim Import gilt die aktuelle Liste)
    const head = { format: LIST_FORMAT, version: 1, run: b.run, exported: new Date().toISOString(), skipped: b.skipped, rules,
      rejectList: reject.entries.map((e) => e.code) };
    return jsonParts(head, items.map((it) => {
      const o = {};
      for (const k of LIST_FIELDS) if (it[k] !== undefined && it[k] !== null && it[k] !== "") o[k] = it[k];
      return o;
    }));
  }
  function msgsJsonParts(b, items) {
    const head = { format: MSGS_FORMAT, version: 1, run: b.run, exported: new Date().toISOString() };
    return jsonParts(head, items.filter((it) => it.msgs).map((it) => ({ nr: it.nr, path: it.path, messages: it.msgs.map(unpackMsg) })));
  }

  // Dateiname aus dem Start des Prüflaufs: Liste und Meldungen eines Laufs haben denselben Anfang
  function exportStem(b) {
    const d = new Date(b.run);
    if (isNaN(d)) return `pruefung-${today()}`;
    const p = (n) => String(n).padStart(2, "0");
    return `pruefung-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }

  function saveBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const today = () => new Date().toISOString().slice(0, 10);

  async function runExport(kind) {
    const b = state.batch;
    if (!b) return;
    el.batchError.hidden = true;
    const items = exportItems(b);
    if (!items.length) { batchMessage("Es gibt noch keine geprüften Zeilen zum Exportieren.", true); return; }
    const stem = exportStem(b);
    const withMsgs = items.filter((it) => it.msgs);
    if ((kind === "msgs-csv" || kind === "msgs-json") && !withMsgs.length) {
      batchMessage("Für die angezeigten Zeilen liegen keine Meldungen vor (nach einem Import nur, wenn auch die Meldungen importiert wurden).", true);
      return;
    }
    try {
      if (kind === "list-csv") saveBlob(new Blob(listCsvParts(items), { type: "text/csv;charset=utf-8" }), `${stem}-liste.csv`);
      else if (kind === "msgs-csv") saveBlob(new Blob(msgsCsvParts(withMsgs), { type: "text/csv;charset=utf-8" }), `${stem}-meldungen.csv`);
      else if (kind === "list-json") saveBlob(new Blob(listJsonParts(b, items), { type: "application/json" }), `${stem}-liste.json`);
      else if (kind === "msgs-json") saveBlob(new Blob(msgsJsonParts(b, withMsgs), { type: "application/json" }), `${stem}-meldungen.json`);
      else if (kind === "zip") await downloadZip(b, items, stem);
    } catch (e) {
      batchMessage(e.message, true);
    }
  }

  /* Prüfberichte als ZIP (ohne Bibliothek). Die Berichte werden schon beim Prüfen mit
     CompressionStream("deflate-raw") gepackt; das ergibt direkt die Daten für ZIP-Methode 8. */

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  async function packBytes(bytes) {
    const crc = crc32(bytes);
    if (typeof CompressionStream === "function") {
      try {
        const data = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).blob();
        return { data, crc, size: bytes.length, method: 8 };
      } catch { /* unten unkomprimiert */ }
    }
    return { data: new Blob([bytes]), crc, size: bytes.length, method: 0 };
  }

  // entries: { name, data: Blob, crc, size, method }. Dateinamen in UTF-8 (Bit 11), kein ZIP64.
  function zipBlob(entries) {
    if (entries.length > 0xFFFF) throw new Error("Zu viele Dateien für ein ZIP (höchstens 65535).");
    const enc = new TextEncoder();
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const local = [], central = [];
    let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const csize = e.data.size;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, e.method, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
      lh.setUint32(14, e.crc, true); lh.setUint32(18, csize, true); lh.setUint32(22, e.size, true);
      lh.setUint16(26, name.length, true);
      local.push(lh.buffer, name, e.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true); ch.setUint16(10, e.method, true); ch.setUint16(12, time, true);
      ch.setUint16(14, date, true); ch.setUint32(16, e.crc, true); ch.setUint32(20, csize, true);
      ch.setUint32(24, e.size, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(ch.buffer, name);
      offset += 30 + name.length + csize;
      if (offset > 0xFFFFFFFF) throw new Error("Das ZIP würde größer als 4 GB.");
    }
    const cdSize = central.reduce((s, p) => s + p.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...local, ...central, end.buffer], { type: "application/zip" });
  }

  // Ordnerstruktur aus dem Pfad behalten, ohne "..", "." und leere Teile
  function reportEntryName(path, used) {
    const parts = path.split(/[\\/]+/).filter((p) => p && p !== "." && p !== "..");
    const base = (parts.join("/") || "rechnung").replace(/\.[^./]+$/, "");
    let name = `${base}-pruefbericht.html`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}-pruefbericht-${n}.html`;
    used.add(name.toLowerCase());
    return name;
  }

  async function downloadZip(b, items, stem) {
    const withReport = items.filter((it) => it.report);
    if (!withReport.length) {
      batchMessage(b.imported ? "Nach einem Import sind keine Prüfberichte vorhanden – exportieren lassen sich Liste und Meldungen."
        : "Für die angezeigten Zeilen gibt es noch keine Prüfberichte.", true);
      return;
    }
    batchMessage("ZIP wird erstellt…", false);
    const lists = [
      [`${stem}-liste.csv`, listCsvParts(items)],
      [`${stem}-meldungen.csv`, msgsCsvParts(items)],
      [`${stem}-liste.json`, listJsonParts(b, items)],
      [`${stem}-meldungen.json`, msgsJsonParts(b, items)],
    ];
    const used = new Set(lists.map(([n]) => n.toLowerCase()));
    const entries = withReport.map((it) => ({ name: reportEntryName(it.path, used), ...it.report }));
    for (const [name, parts] of lists) {
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      entries.push({ name, ...(await packBytes(bytes)) });
    }
    saveBlob(zipBlob(entries), `${stem}-pruefberichte.zip`);
    el.batchInfo.hidden = true;
  }

  /* ------------------------------ Import -------------------------------- */

  /* Import der JSON-Exporte: Liste (…-liste.json) und/oder Meldungen (…-meldungen.json).
     Beide tragen die Kennung des Prüflaufs (run); Meldungen werden nur einer Liste desselben
     Laufs zugeordnet, Zeile für Zeile über die Nr. und zur Kontrolle über den Dateipfad. */

  async function runImport(files) {
    try {
      const docs = [];
      for (const f of files) {
        let j;
        try { j = JSON.parse(await f.text()); } catch { throw new Error(`${f.name}: keine gültige JSON-Datei.`); }
        if (j?.format !== LIST_FORMAT && j?.format !== MSGS_FORMAT) throw new Error(`${f.name}: kein Export der Stapelprüfung dieses Viewers.`);
        if (j.version !== 1) throw new Error(`${f.name}: Exportversion ${j.version} wird nicht unterstützt.`);
        if (!Array.isArray(j.items)) throw new Error(`${f.name}: Einträge fehlen.`);
        docs.push(j);
      }
      const lists = docs.filter((j) => j.format === LIST_FORMAT), msgs = docs.filter((j) => j.format === MSGS_FORMAT);
      if (lists.length > 1 || msgs.length > 1) throw new Error("Bitte höchstens eine Liste und eine Meldungsdatei auf einmal importieren.");
      let b = state.batch;
      if (lists.length) b = batchFromList(lists[0]);
      else if (!b) throw new Error("Zu den Meldungen fehlt die Liste. Bitte die Liste (…-liste.json) zuerst oder zusammen mit den Meldungen importieren.");
      else if (b.running) throw new Error("Die Prüfung läuft noch. Meldungen lassen sich erst danach importieren.");
      const info = [];
      if (lists.length) info.push(`Liste mit ${fmtInt(b.items.length)} Zeilen importiert (Prüflauf ${fmtRun(b.run)}).`);
      if (msgs.length) {
        const r = attachMsgs(b, msgs[0]);   // wirft bei fremdem Prüflauf, bevor etwas geändert ist
        info.push(`Meldungen für ${fmtInt(r.matched)} Zeilen zugeordnet.`);
        if (r.missing) info.push(`${fmtInt(r.missing)} Einträge ohne passende Zeile in der Liste übersprungen.`);
        const without = b.items.filter((it) => !it.msgs && it.status === "done").length;
        if (without) info.push(`${fmtInt(without)} Zeilen ohne Meldungen im Import.`);
      } else if (lists.length) {
        info.push("Meldungen je Dokument lassen sich mit „Importieren…“ ergänzen (…-meldungen.json desselben Laufs).");
      }
      if (lists.length) installBatch(b);
      else { b.dirty = true; if (location.hash.startsWith("#/liste")) showBatch(); else go("#/liste"); }
      batchMessage(info.join(" "), false);
    } catch (e) {
      if (state.batch && location.hash.startsWith("#/liste")) batchMessage(e.message, true);
      else showError(e.message);
    }
  }

  const str = (v) => (v == null || v === "" ? undefined : String(v));
  const int = (v) => (Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : undefined);

  function batchFromList(j) {
    const seen = new Set();
    const items = j.items.map((x) => {
      const nr = Number(x?.nr);
      if (!Number.isInteger(nr) || nr < 1) throw new Error("Liste: ungültige Nr. in einem Eintrag.");
      if (seen.has(nr)) throw new Error(`Liste: Nr. ${nr} kommt doppelt vor.`);
      seen.add(nr);
      const failed = x.status === "failed";
      const it = {
        nr, path: str(x.path) || `(ohne Namen ${nr})`, file: null, status: failed ? "failed" : "done",
        cls: CLS_SET.has(x.cls) ? x.cls : "warn", verdict: str(x.verdict) || "",
        errors: int(x.errors) ?? 0, warnings: int(x.warnings) ?? 0, infos: int(x.infos) ?? 0,
        message: str(x.message) || "", pdfIssues: int(x.pdfIssues) ?? 0,
        codes: (Array.isArray(x.codes) ? x.codes : []).filter((c) => c && c.code != null).map((c) => ({
          code: String(c.code), severity: c.severity === "warning" ? "warning" : "error", count: int(c.count) || 1 })),
      };
      for (const k of ["number", "issueDate", "dueDate", "currency", "seller", "sellerVat", "buyer", "profile", "scenario", "format"]) it[k] = str(x[k]);
      it.due = numOrNull(x.due) ?? undefined;
      classifyItem(it);   // nach der aktuellen Liste der Zurückweisungsgründe, nicht nach der beim Export
      return it;
    }).sort((a, b) => a.nr - b.nr);
    items.forEach((it, idx) => { it.idx = idx; });
    const b = newBatch(items, { run: str(j.run) || "(unbekannt)", skipped: int(j.skipped) || 0, imported: true, tookMs: null });
    for (const r of Array.isArray(j.rules) ? j.rules : []) {
      if (r?.code != null) ensureRule(b, String(r.code), r.severity === "warning" ? "warning" : "error", str(r.label));
    }
    for (const it of items) {
      countItem(b, it);
      if (it.status !== "done") continue;
      for (const c of it.codes) ensureRule(b, c.code, c.severity, "");
      registerDuplicates(b, it);
      registerRules(b, it);
      noteProfile(b, it);
    }
    return b;
  }

  function attachMsgs(b, j) {
    if (String(j.run) !== b.run) {
      throw new Error(`Die Meldungen stammen aus einem anderen Prüflauf (${fmtRun(j.run)}) als die Liste (${fmtRun(b.run)}). `
        + "Liste und Meldungen müssen aus demselben Lauf exportiert sein.");
    }
    // erst alles prüfen, dann zuordnen: bei einem Fehler bleibt die Liste unverändert
    const plan = [];
    let missing = 0;
    for (const e of j.items) {
      const it = b.byNr.get(Number(e?.nr));
      if (!it) { missing++; continue; }
      if (String(e.path) !== it.path) {
        throw new Error(`Nr. ${it.nr} gehört in der Liste zu „${it.path}“, in den Meldungen zu „${e.path}“ – Liste und Meldungen passen nicht zusammen.`);
      }
      if (!Array.isArray(e.messages)) throw new Error(`Meldungen: Nr. ${it.nr} hat keine Meldungsliste.`);
      plan.push([it, e.messages]);
    }
    for (const [it, list] of plan) it.msgs = packMsgs(b, list.filter((m) => m && typeof m === "object"));
    return { matched: plan.length, missing };
  }

  // Nach einem Import: Dateien wieder zuordnen (gleicher Pfad, sonst gleicher Pfad ohne den obersten
  // Ordner, sonst eindeutiger Dateiname), damit sich die Zeilen mit allen Details öffnen lassen
  function attachFiles(files) {
    const b = state.batch;
    if (!b) return;
    const list = files.map((f) => ({ file: f, path: f.webkitRelativePath || f.name }));
    const keys = [(p) => p, (p) => p.split("/").slice(1).join("/"), (p) => p.split("/").pop()];
    const maps = keys.map((key) => {
      const m = new Map();
      for (const x of list) { const k = key(x.path).toLowerCase(); if (k) m.set(k, m.has(k) ? null : x.file); }
      return m;
    });
    let n = 0;
    const open = b.items.filter((it) => !it.file);
    for (const it of open) {
      for (let i = 0; i < keys.length; i++) {
        const f = maps[i].get(keys[i](it.path).toLowerCase());
        if (f) { it.file = f; n++; break; }
      }
    }
    b.dirty = true;
    renderBatch(b);
    batchMessage(`${fmtInt(n)} von ${fmtInt(open.length)} Dateien zugeordnet.`
      + (n < open.length ? " Die übrigen Zeilen zeigen weiter nur die importierten Angaben." : ""), false);
  }

  /* ------------------------------ Events ------------------------------- */

  el.btnBrowse.addEventListener("click", () => el.fileInput.click());
  el.fileInput.addEventListener("change", () => {
    handleFiles([...(el.fileInput.files || [])]);
    el.fileInput.value = "";
  });
  el.btnFolder.addEventListener("click", () => el.folderInput.click());
  el.folderInput.addEventListener("change", () => {
    handleFiles([...(el.folderInput.files || [])]);
    el.folderInput.value = "";
  });
  el.btnImport.addEventListener("click", () => el.importInput.click());
  $("#btn-batch-import").addEventListener("click", () => el.importInput.click());
  el.importInput.addEventListener("change", () => {
    const files = [...(el.importInput.files || [])];
    el.importInput.value = "";
    if (files.length) runImport(files);
  });
  $("#btn-batch-attach").addEventListener("click", () => el.attachInput.click());
  el.attachInput.addEventListener("change", () => {
    const files = [...(el.attachInput.files || [])];
    el.attachInput.value = "";
    if (files.length) attachFiles(files);
  });

  ["dragenter", "dragover"].forEach((ev) => el.dropzone.addEventListener(ev, (e) => {
    e.preventDefault(); el.dropzone.classList.add("drag");
  }));
  ["dragleave", "drop"].forEach((ev) => el.dropzone.addEventListener(ev, (e) => {
    e.preventDefault(); el.dropzone.classList.remove("drag");
  }));
  el.dropzone.addEventListener("drop", (e) => {
    if (!e.dataTransfer) return;
    collectDropped(e.dataTransfer).then(handleFiles, (err) => showError("Dateien konnten nicht gelesen werden: " + err.message));
  });
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => e.preventDefault());
  el.dzBatch.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(b.dataset.go); });

  $$(".tab-btn").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

  el.validation.addEventListener("click", (e) => {
    const b = e.target.closest(".val-goto");
    if (b) { gotoLine(b.dataset.line); return; }
    if (rejectClick(e)) return;
    toggleValItem(e);
  });
  el.bdMsgs.addEventListener("click", (e) => { if (!rejectClick(e)) toggleValItem(e); });
  $$(".btn-report-dl").forEach((b) => b.addEventListener("click", downloadReport));

  // Importierte Zeile: zurück zur Liste, Datei auswählen und vollständig öffnen
  el.bdStatus.addEventListener("click", (e) => { if (e.target.closest("[data-back]")) backToList(); });
  $("#bd-pick").addEventListener("click", () => $("#bd-file").click());
  $("#bd-file").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    const it = state.item;
    if (!f || !it) return;
    it.file = f;
    analyzeBlob(f, f.name, it);
  });

  // Zeile öffnen: eigene Adresse, damit Zurück im Browser wieder in die Liste führt
  el.batchTable.addEventListener("click", (e) => {
    const tr = e.target.closest("tr.b-open");
    if (!tr || !state.batch) return;
    state.navFromList = true;
    go("#/liste/" + tr.dataset.nr);
  });
  $("#btn-batch-new").addEventListener("click", resetToStart);

  // Export-Menü: Eintrag wählen, Menü schließen; Klick daneben schließt es auch
  const exportMenu = $("#batch-export");
  exportMenu.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-export]");
    if (!btn) return;
    exportMenu.open = false;
    runExport(btn.dataset.export);
  });
  document.addEventListener("click", (e) => { if (exportMenu.open && !exportMenu.contains(e.target)) exportMenu.open = false; });

  // Ergebnisfilter, Suche, Spaltenfilter, Sortierung (Spaltenkopf: aufsteigend -> absteigend -> Dateireihenfolge)
  $("#batch-filters").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-bf]");
    const b = state.batch;
    if (!btn || !b) return;
    // Klick: nur dieses Ergebnis (erneuter Klick: wieder alle); Strg/⌘-Klick: hinzunehmen oder entfernen
    const r = b.view.results, v = btn.dataset.bf;
    if (v === "all") r.clear();
    else if (e.ctrlKey || e.metaKey) { if (r.has(v)) r.delete(v); else r.add(v); }
    else if (r.size === 1 && r.has(v)) r.clear();
    else { r.clear(); r.add(v); }
    syncResultControls(b);
    viewChanged(b);
  });
  let typingTimer = 0;
  const debounced = (fn) => { clearTimeout(typingTimer); typingTimer = setTimeout(fn, 200); };
  $("#batch-search").addEventListener("input", (e) => {
    const b = state.batch;
    if (!b) return;
    const q = e.target.value.trim().toLowerCase();
    debounced(() => { b.view.query = q; viewChanged(b); });
  });
  el.colFilter.addEventListener("input", (e) => {
    const b = state.batch;
    if (!b || !e.target.matches("input[data-cf]")) return;
    debounced(() => { readColFilters(b); viewChanged(b); });
  });
  el.colFilter.addEventListener("change", (e) => {
    const b = state.batch;
    if (!b || !e.target.matches(".msel input")) return;   // Eingabefelder laufen über "input"
    mselSync(e.target.closest(".msel"));
    readColFilters(b);
    viewChanged(b);
  });
  // Mehrfachauswahl: "Alle anzeigen" hebt die Auswahl der Spalte auf
  el.colFilter.addEventListener("click", (e) => {
    const btn = e.target.closest(".msel-clear");
    const b = state.batch;
    if (!btn || !b) return;
    const d = btn.closest(".msel");
    mselSet(d, []);
    d.open = false;
    readColFilters(b);
    viewChanged(b);
  });
  // geöffnete Liste an die Seite heften; nur eine zur Zeit offen
  el.colFilter.addEventListener("toggle", (e) => {
    if (!e.target.matches?.(".msel") || !e.target.open) return;
    closeMsels(e.target);
    exportMenu.open = false;
    mselPlace(e.target);
  }, true);
  document.addEventListener("click", (e) => { if (!e.target.closest(".msel")) closeMsels(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMsels(); });
  // beim Scrollen (Seite oder Tabelle, auch wenn ein Filter die Tabelle kürzt) folgt die Liste ihrem Feld
  const placeOpenMsels = () => $$(".msel[open]").forEach(mselPlace);
  document.addEventListener("scroll", (e) => { if (!e.target.closest?.(".msel-list")) placeOpenMsels(); }, true);
  window.addEventListener("resize", placeOpenMsels);
  $("#batch-clear").addEventListener("click", () => { if (state.batch) clearFilters(state.batch); });
  $$("#batch-table th[data-sort]").forEach((th) => th.addEventListener("click", () => {
    const b = state.batch;
    if (!b) return;
    const s = b.view.sort, key = th.dataset.sort;
    b.view.sort = s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null;
    sortBatch(b);
    renderTable(b);
  }));

  // Seiten: Knöpfe, Seitennummer, Zeilen je Seite (unten: danach an den Tabellenanfang)
  el.pagers.forEach((p) => {
    p.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-page]");
      const b = state.batch;
      if (!btn || !b) return;
      const pages = Math.ceil(b.visible.length / b.view.pageSize);
      const to = { first: 0, prev: b.view.page - 1, next: b.view.page + 1, last: pages - 1 }[btn.dataset.page];
      gotoPage(b, to, p.id === "batch-pager-bottom");
    });
    p.addEventListener("change", (e) => {
      const b = state.batch;
      if (!b) return;
      if (e.target.matches(".bp-input")) gotoPage(b, Number(e.target.value) - 1, false);
      else if (e.target.matches(".bp-size select")) {
        const first = b.view.page * b.view.pageSize;   // erste sichtbare Zeile bleibt sichtbar
        b.view.pageSize = Number(e.target.value);
        gotoPage(b, Math.floor(first / b.view.pageSize), false);
      }
    });
  });

  // Regelstatistik: Klick filtert die Tabelle auf die Dateien mit dieser Regel
  $("#batch-rules tbody").addEventListener("click", (e) => {
    if (rejectClick(e)) return;   // Zurückweisungsgrund umschalten, ohne die Tabelle zu filtern
    const tr = e.target.closest("tr[data-rule]");
    const b = state.batch;
    if (!tr || !b) return;
    b.view.rule = b.view.rule === tr.dataset.rule ? null : tr.dataset.rule;
    viewChanged(b);
  });
  $("#batch-firm-chip").addEventListener("click", (e) => {
    if (!e.target.closest(".b-chip-x") || !state.batch) return;
    state.batch.view.firm = null;
    viewChanged(state.batch);
  });
  $("#batch-rule-chip").addEventListener("click", (e) => {
    if (!e.target.closest(".b-chip-x") || !state.batch) return;
    state.batch.view.rule = null;
    viewChanged(state.batch);
  });
  $("#batch-rules-warn").addEventListener("change", () => { if (state.batch) renderRules(state.batch); });
  $("#batch-rules-more").addEventListener("click", () => {
    if (!state.batch) return;
    state.batch.rulesAll = !state.batch.rulesAll;
    renderRules(state.batch);
  });

  $$("[data-sev]").forEach((b) => b.addEventListener("click", () => {
    state.filter = b.dataset.sev;
    $$("[data-sev]").forEach((x) => x.classList.toggle("active", x === b));
    renderValidation(state.res.validation);
  }));

  // Zurückweisungsgründe: Editor öffnen, Einträge hinzufügen, ändern, entfernen, sichern
  $("#btn-reject").addEventListener("click", openReject);
  $("#rj-back").addEventListener("click", closeReject);
  $("#rj-add").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = $("#rj-code"), note = $("#rj-note");
    if (!rejectAdd(code.value, note.value, $("#rj-kind").value === "except" && !code.value.includes("*"))) { code.focus(); return; }
    code.value = "";
    note.value = "";
    code.focus();
  });
  $("#rj-search").addEventListener("input", renderReject);
  el.rejectBody.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-code]");
    if (tr && e.target.closest(".rj-del")) rejectRemove(tr.dataset.code);
  });
  // Begründung geändert: speichern, ohne die Tabelle neu zu zeichnen (sonst verliert das Feld den Fokus)
  el.rejectBody.addEventListener("change", (e) => {
    const code = e.target.closest("tr[data-code]")?.dataset.code;
    const entry = e.target.matches(".rj-note") && reject.entries.find((x) => x.code === code);
    if (!entry) return;
    entry.note = oneLine(e.target.value, 500);
    rejectChanged(true);
  });
  $("#rj-tol").addEventListener("click", rejectClick);
  $("#rj-export").addEventListener("click", () => saveBlob(new Blob([rejectJson()], { type: "application/json" }), "zurueckweisungsgruende.json"));
  $("#rj-import").addEventListener("click", () => $("#rj-file").click());
  $("#rj-file").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) rejectImport(f);
  });
  // Zurücksetzen erst beim zweiten Klick (innerhalb von 5 s), ohne Dialogfenster
  let resetArmed = 0;
  $("#rj-reset").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    const disarm = () => { clearTimeout(resetArmed); resetArmed = 0; btn.textContent = "Auf Standard zurücksetzen"; btn.classList.remove("danger"); };
    if (resetArmed) { disarm(); rejectReset(); return; }
    btn.textContent = "Wirklich zurücksetzen? Nochmal klicken";
    btn.classList.add("danger");
    resetArmed = setTimeout(disarm, 5000);
  });

  wireAnalysis();
  wireErrors();
  window.addEventListener("hashchange", route);
  loadSamples();
  el.rejectCount.textContent = reject.entries.length;
  rejectSaving = rejectLoad().catch(() => {});
  route();
})();
