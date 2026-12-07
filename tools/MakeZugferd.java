import org.apache.pdfbox.cos.*;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDMetadata;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.common.filespecification.*;
import org.apache.pdfbox.pdmodel.font.*;
import org.apache.pdfbox.pdmodel.graphics.color.PDOutputIntent;
import java.awt.color.ColorSpace;
import java.awt.color.ICC_Profile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

/**
 * Baut ein Test-PDF mit eingebetteter Rechnungs-XML (ZUGFeRD/Factur-X-Container).
 *
 * Aufruf: java -cp lib\pdfbox-app-3.0.8.jar tools\MakeZugferd.java rechnung.xml ausgabe.pdf [--ohne-pdfa]
 *
 * Standard ist ein PDF/A-3b mit allem, was Factur-X verlangt: XMP-Metadaten (pdfaid, Factur-X-
 * Angaben samt PDF/A-Erweiterungsschema), OutputIntent mit sRGB-Profil, eingebettete Schrift
 * (Liberation Sans aus PDFBox, SIL Open Font License), Anhang mit AFRelationship und /AF-Eintrag.
 * Mit --ohne-pdfa entsteht ein einfaches PDF mit Anhang, aber ohne PDF/A-Merkmale (Fehlerfall).
 */
public class MakeZugferd {
    public static void main(String[] a) throws Exception {
        byte[] xml = Files.readAllBytes(Paths.get(a[0]));
        boolean pdfa = !(a.length > 2 && "--ohne-pdfa".equals(a[2]));
        String level = conformanceLevel(new String(xml, StandardCharsets.UTF_8));
        String fileName = !pdfa ? "ZUGFeRD-invoice.xml" : "XRECHNUNG".equals(level) ? "xrechnung.xml" : "factur-x.xml";

        try (PDDocument doc = new PDDocument()) {
            doc.setVersion(1.7f);
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            PDFont font;
            if (pdfa) {
                try (InputStream ttf = PDFont.class.getResourceAsStream("/org/apache/pdfbox/resources/ttf/LiberationSans-Regular.ttf")) {
                    font = PDType0Font.load(doc, ttf);
                }
            } else {
                font = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            }
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(font, 14);
                cs.newLineAtOffset(50, 780);
                cs.showText("ZUGFeRD/Factur-X Testdokument - siehe eingebettete XML");
                cs.newLineAtOffset(0, -22);
                cs.setFont(font, 11);
                cs.showText(pdfa ? "PDF/A-3b, Profil " + level : "einfaches PDF ohne PDF/A-Merkmale (Fehlerfall)");
                cs.endText();
            }

            Calendar now = Calendar.getInstance();
            PDComplexFileSpecification fs = new PDComplexFileSpecification();
            fs.setFile(fileName);
            PDEmbeddedFile ef = new PDEmbeddedFile(doc, new ByteArrayInputStream(xml));
            ef.setSubtype("text/xml");
            ef.setSize(xml.length);
            if (pdfa) {
                fs.setFileUnicode(fileName);
                fs.setFileDescription("Rechnungsdaten (" + level + ")");
                fs.getCOSObject().setName(COSName.getPDFName("AFRelationship"), "Alternative");
                ef.setModDate(now);
                fs.setEmbeddedFileUnicode(ef);
            }
            fs.setEmbeddedFile(ef);
            PDEmbeddedFilesNameTreeNode tree = new PDEmbeddedFilesNameTreeNode();
            tree.setNames(Map.of(fileName, fs));
            PDDocumentNameDictionary names = new PDDocumentNameDictionary(doc.getDocumentCatalog());
            names.setEmbeddedFiles(tree);
            PDDocumentCatalog cat = doc.getDocumentCatalog();
            cat.setNames(names);

            if (pdfa) {
                COSArray af = new COSArray();
                af.add(fs.getCOSObject());
                cat.getCOSObject().setItem(COSName.AF, af);

                PDOutputIntent oi = new PDOutputIntent(doc,
                        new ByteArrayInputStream(ICC_Profile.getInstance(ColorSpace.CS_sRGB).getData()));
                oi.setInfo("sRGB IEC61966-2.1");
                oi.setOutputCondition("sRGB IEC61966-2.1");
                oi.setOutputConditionIdentifier("sRGB IEC61966-2.1");
                oi.setRegistryName("http://www.color.org");
                cat.addOutputIntent(oi);

                String title = "ZUGFeRD/Factur-X Testdokument";
                PDDocumentInformation info = doc.getDocumentInformation();
                info.setTitle(title);
                info.setProducer("XRechnung Viewer MakeZugferd");
                info.setCreationDate(now);
                info.setModificationDate(now);

                PDMetadata md = new PDMetadata(doc);
                md.importXMPMetadata(xmp(title, fileName, level, now).getBytes(StandardCharsets.UTF_8));
                cat.setMetadata(md);
            }
            doc.save(a[1]);
        }
        System.out.println("written " + a[1] + (pdfa ? " (PDF/A-3b, " + level + ", " + fileName + ")" : " (ohne PDF/A)"));
    }

    /**
     * XMP-ConformanceLevel aus der Spezifikationskennung (BT-24) der XML. Bricht ab, wenn die XML
     * keine CII ist (ZUGFeRD/Factur-X kennt nur CII) oder das Profil keinem ZUGFeRD-Profil entspricht.
     */
    static String conformanceLevel(String xml) {
        var m = java.util.regex.Pattern.compile(
                "GuidelineSpecifiedDocumentContextParameter>\\s*<(?:\\w+:)?ID[^>]*>([^<]*)<").matcher(xml);
        if (!m.find()) throw new IllegalArgumentException(
                "Keine CII-Rechnung mit Spezifikationskennung (BT-24) – ZUGFeRD/Factur-X bettet nur CII ein.");
        String id = m.group(1).trim();
        String s = id.toLowerCase(Locale.ROOT);
        if (s.equals("urn:cen.eu:en16931:2017")) return "EN 16931";
        if (s.contains("xrechnung")) return "XRECHNUNG";
        var fx = java.util.regex.Pattern.compile("[12]p0:(minimum|basicwl|basic|extended)\\b").matcher(s);
        if (fx.find()) return fx.group(1).equals("basicwl") ? "BASIC WL" : fx.group(1).toUpperCase(Locale.ROOT);
        throw new IllegalArgumentException("Spezifikationskennung „" + id + "“ entspricht keinem ZUGFeRD-/Factur-X-Profil.");
    }

    static String xmp(String title, String fileName, String level, Calendar now) {
        String date = String.format("%tFT%<tT%<tz", now).replaceAll("(\\d\\d)(\\d\\d)$", "$1:$2");
        return """
            <?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
            <x:xmpmeta xmlns:x="adobe:ns:meta/">
             <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
              <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
               <pdfaid:part>3</pdfaid:part>
               <pdfaid:conformance>B</pdfaid:conformance>
              </rdf:Description>
              <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
               <dc:format>application/pdf</dc:format>
               <dc:title><rdf:Alt><rdf:li xml:lang="x-default">%1$s</rdf:li></rdf:Alt></dc:title>
              </rdf:Description>
              <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
               <xmp:CreateDate>%4$s</xmp:CreateDate>
               <xmp:ModifyDate>%4$s</xmp:ModifyDate>
              </rdf:Description>
              <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
               <pdf:Producer>XRechnung Viewer MakeZugferd</pdf:Producer>
              </rdf:Description>
              <rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
               <fx:DocumentType>INVOICE</fx:DocumentType>
               <fx:DocumentFileName>%2$s</fx:DocumentFileName>
               <fx:Version>1.0</fx:Version>
               <fx:ConformanceLevel>%3$s</fx:ConformanceLevel>
              </rdf:Description>
              <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/"
                  xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
               <pdfaExtension:schemas>
                <rdf:Bag>
                 <rdf:li rdf:parseType="Resource">
                  <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
                  <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
                  <pdfaSchema:prefix>fx</pdfaSchema:prefix>
                  <pdfaSchema:property>
                   <rdf:Seq>
                    <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentFileName</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>name of the embedded XML invoice file</pdfaProperty:description></rdf:li>
                    <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentType</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>INVOICE</pdfaProperty:description></rdf:li>
                    <rdf:li rdf:parseType="Resource"><pdfaProperty:name>Version</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The actual version of the Factur-X XML schema</pdfaProperty:description></rdf:li>
                    <rdf:li rdf:parseType="Resource"><pdfaProperty:name>ConformanceLevel</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The conformance level of the embedded Factur-X data</pdfaProperty:description></rdf:li>
                   </rdf:Seq>
                  </pdfaSchema:property>
                 </rdf:li>
                </rdf:Bag>
               </pdfaExtension:schemas>
              </rdf:Description>
             </rdf:RDF>
            </x:xmpmeta>
            <?xpacket end="w"?>""".formatted(title, fileName, level, date);
    }
}
