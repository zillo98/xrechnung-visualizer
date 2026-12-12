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
    batch: $("#batch"), batchSummary: $("#batch-summary"), batchTable: $("#batch-table tbody"), batchError: $("#batch-error"),
  };

  // batch: laufende/letzte Stapelprüfung (null = Einzelansicht ohne Liste)
  let state = { raw: "", name: "", res: null, filter: "all", batch: null };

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
    el.result.hidden = true;
    // In der Stapelprüfung (Öffnen einer Zeile) in der Liste melden, sonst unter der Dropzone
    if (state.batch) { showBatch(); el.batchError.hidden = false; el.batchError.textContent = msg; return; }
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

  async function analyzeBlob(body, name) {
    state.name = name;
    setBusy(true);
    try {
      const r = await fetch("/api/analyze?name=" + encodeURIComponent(name), {
        // X-Requested-With: vom Server verlangt, damit fremde Webseiten nicht hochladen können
        method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Requested-With": "XRechnungViewer" }, body,
      });
      const res = await r.json();
      if (!res.ok) throw new Error(res.error || "Unbekannter Fehler");
      state.res = res;
      state.raw = res.sourceXml || "";
      render(res);
      el.result.hidden = false;
      el.dropzone.hidden = true;
      el.batch.hidden = true;
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      showError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function setBusy(on) {
    el.btnBrowse.disabled = on;
    el.btnBrowse.textContent = on ? "Prüfe…" : "Dateien auswählen…";
    el.btnFolder.disabled = on;
    if (on) { el.dzError.hidden = true; el.batchError.hidden = true; }
  }

  /* ------------------------------ Render ------------------------------- */

  function render(res) {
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
    const blob = new Blob(["<!DOCTYPE html>\n" + html], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${base}-pruefbericht.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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
    return { cls: "err", icon: "✕", title: "Nicht konform – Dokument zurückweisen", short: "nicht konform" };
  }

  function renderStatus(m, v, res) {
    const s = v.summary || {};
    const errs = s.error || 0, warns = s.warning || 0, infos = s.information || 0;
    const { cls, icon, title } = verdict(m, v);

    const parts = [];
    if (errs) parts.push(`${errs} Fehler`);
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
        ${state.batch ? `<button class="btn small" id="btn-back">← Zur Liste</button>` : ""}
        <button class="btn small" id="btn-new">Neue Datei</button></div>`;
    $("#btn-new").addEventListener("click", resetToStart);
    $("#btn-back")?.addEventListener("click", showBatch);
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
    const groups = [
      ["error", "Fehler", "Das Dokument ist zurückzuweisen (EN 16931 / XRechnung-Regelwerk)."],
      ["warning", "Warnungen", "Empfehlungen – das Dokument bleibt formal gültig."],
      ["information", "Hinweise", "Zusätzliche Informationen zur Rechnung."],
    ];
    el.validation.innerHTML = groups.map(([sev, title, desc]) => {
      const list = msgs.filter((m) => m.severity === sev);
      if (!list.length) return "";
      const shown = state.filter === "all" || state.filter === sev;
      if (!shown) return "";
      return `<div class="val-group sev-${sev}">
        <div class="val-group-head">${esc(title)}<span class="vg-count">${list.length} · ${esc(desc)}</span></div>
        ${list.map((m) => `<div class="val-item" data-open="0">
          <div class="val-item-head">
            <span class="val-code">${dash(m.code)}</span>
            <span class="val-name">${esc(shortText(m.text))}</span>
            <span class="val-loc">${m.line ? `Zeile ${esc(m.line)}` : dash(m.pos)}</span>
          </div>
          <div class="val-detail">
            <div>${esc(m.text || "")}</div>
            ${m.path ? `<div class="val-path">Pfad: <code>${esc(m.path)}</code></div>` : ""}
            ${m.line ? `<button class="btn small val-goto" data-line="${esc(m.line)}">Zur Stelle im XML (Zeile ${esc(m.line)}${m.column ? `, Spalte ${esc(m.column)}` : ""}) →</button>` : ""}
            ${ruleInfo(m)}
          </div>
        </div>`).join("")}
      </div>`;
    }).join("") || `<div class="val-empty">Keine Einträge für diesen Filter.</div>`;

    $$(".val-item", el.validation).forEach((item) => {
      item.querySelector(".val-item-head").addEventListener("click", () => {
        item.dataset.open = item.dataset.open === "1" ? "0" : "1";
        item.classList.toggle("open");
      });
    });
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

  /* --------------------------- Stapelprüfung ---------------------------- */

  const SUPPORTED = /\.(xml|pdf)$/i;
  const MAX_BYTES = 20 * 1024 * 1024;   // Grenze des Servers je Upload
  const BATCH_WORKERS = 2;               // parallele Prüfungen (Server-Pool: 4)

  function resetToStart() {
    if (state.batch) state.batch.cancelled = true;
    state.batch = null;
    el.result.hidden = true;
    el.batch.hidden = true;
    el.dropzone.hidden = false;
    el.dzError.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Dateien (auch aus Ordnern) entgegennehmen: eine Datei -> Einzelansicht, mehrere -> Liste
  function handleFiles(files) {
    if (!files.length) return;
    if (files.length === 1) { analyzeFile(files[0].file || files[0]); return; }
    const list = files.map((f) => (f.file ? f : { file: f, path: f.webkitRelativePath || f.name }));
    const usable = list.filter((f) => SUPPORTED.test(f.file.name));
    const skipped = list.length - usable.length;
    if (!usable.length) { showError("Keine XML- oder PDF-Dateien gefunden."); return; }
    if (usable.length === 1) { analyzeFile(usable[0].file); return; }
    usable.sort((a, b) => a.path.localeCompare(b.path, "de", { numeric: true }));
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

  async function startBatch(files, skipped) {
    const batch = { items: files.map((f) => ({ ...f, status: "pending" })), skipped, cancelled: false, running: true };
    state.batch = batch;
    el.dzError.hidden = true;
    el.dropzone.hidden = true;
    el.result.hidden = true;
    el.batch.hidden = false;
    renderBatch();
    let next = 0;
    const worker = async () => {
      while (!batch.cancelled && next < batch.items.length) {
        const it = batch.items[next++];
        it.status = "running";
        renderBatchRow(it);
        await checkBatchItem(it);
        if (batch.cancelled) return;
        renderBatchRow(it);
        renderBatchSummary();
      }
    };
    await Promise.all(Array.from({ length: BATCH_WORKERS }, worker));
    batch.running = false;
    if (state.batch === batch) renderBatchSummary();
  }

  // Eine Datei prüfen; aufbewahrt wird nur die Zusammenfassung (nicht XML/HTML), damit auch
  // große Ordner den Browser-Speicher nicht füllen. Für die Details wird beim Öffnen neu geprüft.
  async function checkBatchItem(it) {
    if (it.file.size > MAX_BYTES) { it.status = "failed"; it.message = "Datei größer als 20 MB"; return; }
    try {
      const r = await fetch("/api/analyze?name=" + encodeURIComponent(it.file.name), {
        method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Requested-With": "XRechnungViewer" },
        body: it.file,
      });
      const res = await r.json();
      if (!res.ok) throw new Error(res.error || "Unbekannter Fehler");
      const m = res.model || {}, v = res.validation || {}, h = m.header || {}, t = m.totals || {};
      const vd = verdict(m, v);
      Object.assign(it, {
        status: "done", cls: vd.cls, verdict: vd.short,
        errors: v.summary?.error || 0, warnings: v.summary?.warning || 0, infos: v.summary?.information || 0,
        message: v.error ? v.error.split("\n")[0] : "",
        number: h.number, issueDate: h.issueDate, dueDate: h.dueDate, currency: h.currency,
        seller: m.seller?.name, buyer: m.buyer?.name, profile: h.profileName, scenario: v.scenario,
        due: t.due ?? t.grandTotal, format: res.format,
        pdfIssues: (res.pdfCheck?.checks || []).filter((c) => c.status !== "ok").length,
      });
    } catch (e) {
      it.status = "failed";
      it.message = e.message.split("\n")[0];
    }
  }

  function showBatch() {
    el.result.hidden = true;
    el.dropzone.hidden = true;
    el.batch.hidden = false;
    renderBatchSummary();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderBatch() {
    el.batchTable.innerHTML = state.batch.items.map((it, i) => `<tr data-i="${i}"></tr>`).join("");
    state.batch.items.forEach(renderBatchRow);
    renderBatchSummary();
  }

  function renderBatchRow(it) {
    if (!state.batch) return;
    const i = state.batch.items.indexOf(it);
    const tr = el.batchTable.querySelector(`tr[data-i="${i}"]`);
    if (!tr) return;
    const name = `<td class="b-file" title="${esc(it.path)}">${esc(it.path)}</td>`;
    tr.className = it.status === "done" ? "b-row b-open" : "b-row";
    if (it.status === "pending" || it.status === "running") {
      tr.innerHTML = `${name}<td colspan="8" class="b-wait">${it.status === "running" ? "wird geprüft…" : "wartet"}</td>`;
    } else if (it.status === "failed") {
      tr.innerHTML = `${name}<td><span class="b-verdict fail">nicht lesbar</span></td><td colspan="7" class="b-msg">${esc(it.message)}</td>`;
    } else {
      const counts = `${it.errors} / ${it.warnings} / ${it.infos}`;
      tr.innerHTML = `${name}
        <td><span class="b-verdict ${it.cls}" title="${esc(it.scenario || it.message || "")}">${esc(it.verdict)}</span>
          ${it.pdfIssues ? `<span class="b-pdf" title="Auffälligkeiten im PDF-Container">PDF: ${it.pdfIssues}</span>` : ""}</td>
        <td class="r">${counts}</td>
        <td title="${esc(it.number || "")}">${esc(it.number || "–")}</td>
        <td title="${esc(plainDate(it.issueDate) || "")}">${fmtDate(it.issueDate) || "–"}</td>
        <td title="${esc(it.seller || "")}">${esc(it.seller || "–")}</td><td title="${esc(it.profile || "")}">${esc(it.profile || "–")}</td>
        <td class="r">${money(it.due, it.currency)}</td><td>${fmtDate(it.dueDate) || "–"}</td>`;
    }
  }

  function renderBatchSummary() {
    const b = state.batch;
    if (!b) return;
    const done = b.items.filter((it) => it.status === "done" || it.status === "failed");
    const count = (pred) => b.items.filter(pred).length;
    const parts = [
      `${b.items.length} Dateien`,
      `<span class="b-sum ok">${count((it) => it.cls === "ok")} konform</span>`,
      `<span class="b-sum err">${count((it) => it.cls === "err")} nicht konform</span>`,
      `<span class="b-sum warn">${count((it) => it.cls === "warn")} nicht geprüft</span>`,
    ];
    const failed = count((it) => it.status === "failed");
    if (failed) parts.push(`<span class="b-sum fail">${failed} nicht lesbar</span>`);
    if (b.skipped) parts.push(`${b.skipped} übersprungen (kein XML/PDF)`);
    const progress = b.running ? `<span class="b-progress">Prüfe ${done.length} von ${b.items.length}…</span>` : "";
    el.batchSummary.innerHTML = parts.join(" · ") + progress;
  }

  // CSV für Excel (deutsch): Semikolon, Dezimalkomma, UTF-8 mit BOM. Textfelder, die mit
  // = + - @ beginnen, bekommen ein Hochkomma vorangestellt (keine Formeln aus fremden Rechnungen).
  function csvText(v) {
    let s = v == null ? "" : String(v).replace(/\s+/g, " ").trim();   // Zeilenumbrüche aus dem XML
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function csvNum(v) {
    const n = Number(v);
    return v == null || v === "" || !Number.isFinite(n) ? "" : n.toFixed(2).replace(".", ",");
  }
  const CSV_COLS = [
    ["Datei", (it) => csvText(it.path)],
    ["Ergebnis", (it) => csvText(it.status === "failed" ? "nicht lesbar" : it.verdict)],
    ["Fehler", (it) => it.errors ?? ""], ["Warnungen", (it) => it.warnings ?? ""], ["Hinweise", (it) => it.infos ?? ""],
    ["Rechnungsnummer", (it) => csvText(it.number)],
    ["Rechnungsdatum", (it) => csvText(plainDate(it.issueDate))],
    ["Verkäufer", (it) => csvText(it.seller)], ["Käufer", (it) => csvText(it.buyer)],
    ["Format", (it) => csvText(it.format)], ["Profil", (it) => csvText(it.profile)],
    ["Prüfszenario", (it) => csvText(it.scenario)],
    ["Zu zahlen", (it) => csvNum(it.due)], ["Währung", (it) => csvText(it.currency)],
    ["Fällig am", (it) => csvText(plainDate(it.dueDate))],
    ["PDF-Auffälligkeiten", (it) => it.pdfIssues ?? ""],
    ["Meldung", (it) => csvText(it.message)],
  ];

  function downloadBatchCsv() {
    const b = state.batch;
    if (!b) return;
    const rows = [CSV_COLS.map(([h]) => h).join(";")]
      .concat(b.items.filter((it) => it.status === "done" || it.status === "failed")
        .map((it) => CSV_COLS.map(([, f]) => f(it)).join(";")));
    const blob = new Blob(["﻿" + rows.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pruefung-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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

  $$(".tab-btn").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

  el.validation.addEventListener("click", (e) => {
    const b = e.target.closest(".val-goto");
    if (b) gotoLine(b.dataset.line);
  });
  $$(".btn-report-dl").forEach((b) => b.addEventListener("click", downloadReport));

  el.batchTable.addEventListener("click", (e) => {
    const tr = e.target.closest("tr.b-open");
    const it = tr && state.batch?.items[tr.dataset.i];
    if (it) analyzeBlob(it.file, it.file.name);
  });
  $("#btn-batch-csv").addEventListener("click", downloadBatchCsv);
  $("#btn-batch-new").addEventListener("click", resetToStart);

  $$("[data-sev]").forEach((b) => b.addEventListener("click", () => {
    state.filter = b.dataset.sev;
    $$("[data-sev]").forEach((x) => x.classList.toggle("active", x === b));
    renderValidation(state.res.validation);
  }));

  loadSamples();
})();
