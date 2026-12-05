import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.font.*;
import org.apache.pdfbox.pdmodel.common.filespecification.*;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import java.io.*;
import java.nio.file.*;
import java.util.Map;

/** Baut ein Test-PDF mit eingebetteter Rechnungs-XML (ZUGFeRD/Factur-X-Container). */
public class MakeZugferd {
    public static void main(String[] a) throws Exception {
        byte[] xml = Files.readAllBytes(Paths.get(a[0]));
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 14);
                cs.newLineAtOffset(50, 780);
                cs.showText("ZUGFeRD/Factur-X Testdokument - siehe eingebettete XML");
                cs.endText();
            }
            PDComplexFileSpecification fs = new PDComplexFileSpecification();
            fs.setFile("ZUGFeRD-invoice.xml");
            PDEmbeddedFile ef = new PDEmbeddedFile(doc, new ByteArrayInputStream(xml));
            ef.setSubtype("text/xml");
            ef.setSize(xml.length);
            fs.setEmbeddedFile(ef);
            PDEmbeddedFilesNameTreeNode tree = new PDEmbeddedFilesNameTreeNode();
            tree.setNames(Map.of("ZUGFeRD-invoice.xml", fs));
            PDDocumentNameDictionary names = new PDDocumentNameDictionary(doc.getDocumentCatalog());
            names.setEmbeddedFiles(tree);
            doc.getDocumentCatalog().setNames(names);
            doc.save(a[1]);
        }
        System.out.println("written " + a[1]);
    }
}
