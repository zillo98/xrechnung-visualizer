import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.*;
import java.util.Calendar;

/**
 * Baut ein einfaches Rechnungs-PDF ohne eingebettete XML – eine "sonstige Rechnung", keine
 * E-Rechnung. Dient als Beispiel fuer den Hinweis "keine elektronische Rechnung" im Viewer.
 *
 * Aufruf: java -cp lib\pdfbox-app-3.0.8.jar tools\MakePlainPdf.java samples\beispiel-pdf-ohne-e-rechnung.pdf
 */
public class MakePlainPdf {
    public static void main(String[] a) throws Exception {
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            PDFont reg = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDFont bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                text(cs, bold, 9, 50, 790, "Muster Handwerk GmbH · Beispielweg 1 · 10115 Berlin");
                text(cs, reg, 11, 50, 740, "Beispiel Kunde AG", "Rechnungsstraße 5", "80331 München");
                text(cs, bold, 18, 50, 650, "Rechnung");
                text(cs, reg, 10, 50, 625, "Rechnungsnummer: PDF-2026-001", "Rechnungsdatum: 01.12.2026",
                        "Leistungszeitraum: November 2026");
                text(cs, bold, 10, 50, 560, "Pos.   Bezeichnung                                   Menge        Preis        Betrag");
                text(cs, reg, 10, 50, 540, "1      Wartung Heizungsanlage                         1 Stk     450,00 €      450,00 €",
                        "2      Anfahrtspauschale                              1 Stk      45,00 €       45,00 €");
                text(cs, reg, 10, 330, 480, "Nettobetrag:            495,00 €", "Umsatzsteuer 19 %:       94,05 €");
                text(cs, bold, 11, 330, 445, "Rechnungsbetrag:        589,05 €");
                text(cs, reg, 9, 50, 380, "Zahlbar innerhalb von 14 Tagen ohne Abzug.",
                        "IBAN DE02 1203 0000 0000 2020 51 · USt-IdNr. DE123456789");
                text(cs, reg, 8, 50, 60, "Beispieldokument des XRechnung Viewers: reines PDF ohne strukturierte Rechnungsdaten.");
            }
            PDDocumentInformation info = doc.getDocumentInformation();
            info.setTitle("Rechnung PDF-2026-001");
            info.setAuthor("Muster Handwerk GmbH");
            info.setProducer("XRechnung Viewer MakePlainPdf");
            info.setCreationDate(Calendar.getInstance());
            doc.save(a[0]);
        }
        System.out.println("written " + a[0] + " (PDF ohne eingebettete XML)");
    }

    static void text(PDPageContentStream cs, PDFont f, float size, float x, float y, String... lines) throws Exception {
        cs.beginText();
        cs.setFont(f, size);
        cs.newLineAtOffset(x, y);
        for (int i = 0; i < lines.length; i++) {
            if (i > 0) cs.newLineAtOffset(0, -size * 1.5f);
            cs.showText(lines[i]);
        }
        cs.endText();
    }
}
