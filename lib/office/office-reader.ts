import JSZip from "jszip";

export interface ParsedExcelSheet {
  name: string;
  rows: string[][];
}

export interface ParsedPptxSlide {
  index: number;
  title: string;
  lines: string[];
  images: string[];
}

function getColumnIndexFromRef(cellRef: string): number {
  const letters = cellRef.replace(/[^A-Z]/gi, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

/**
 * Lightweight offline XLSX parser using JSZip + DOMParser (0 extra dependencies).
 */
export async function parseXlsxFile(file: Blob): Promise<ParsedExcelSheet[]> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // 1. Read shared strings table
  const sharedStrings: string[] = [];
  const ssFile = zip.file("xl/sharedStrings.xml");
  if (ssFile) {
    const ssXml = await ssFile.async("string");
    const ssDoc = parser.parseFromString(ssXml, "application/xml");
    const siNodes = Array.from(ssDoc.getElementsByTagName("si"));
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName("t"));
      sharedStrings.push(tNodes.map((n) => n.textContent || "").join(""));
    }
  }

  // 2. Read sheet names from workbook.xml
  const sheetNames: string[] = [];
  const wbFile = zip.file("xl/workbook.xml");
  if (wbFile) {
    const wbXml = await wbFile.async("string");
    const wbDoc = parser.parseFromString(wbXml, "application/xml");
    const sheets = Array.from(wbDoc.getElementsByTagName("sheet"));
    sheets.forEach((s, idx) => {
      sheetNames.push(s.getAttribute("name") || `Sheet ${idx + 1}`);
    });
  }

  // 3. Parse xl/worksheets/sheet*.xml sorted numerically
  const worksheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/\d+/)?.[0] || 0);
      const nb = Number(b.match(/\d+/)?.[0] || 0);
      return na - nb;
    });

  const sheets: ParsedExcelSheet[] = [];

  for (let sIdx = 0; sIdx < worksheetPaths.length; sIdx++) {
    const path = worksheetPaths[sIdx];
    const xmlStr = await zip.file(path)!.async("string");
    const doc = parser.parseFromString(xmlStr, "application/xml");
    const rowNodes = Array.from(doc.getElementsByTagName("row"));

    const rows: string[][] = [];
    let maxCols = 0;

    for (const rowNode of rowNodes.slice(0, 500)) {
      const cells = Array.from(rowNode.getElementsByTagName("c"));
      const rowArr: string[] = [];

      for (const cell of cells) {
        const ref = cell.getAttribute("r") || "";
        const colIdx = ref ? getColumnIndexFromRef(ref) : rowArr.length;
        const cellType = cell.getAttribute("t") || "";
        const vNode = cell.getElementsByTagName("v")[0];
        const isNode = cell.getElementsByTagName("is")[0];

        let value = "";
        if (cellType === "s" && vNode) {
          const idx = Number(vNode.textContent || 0);
          value = sharedStrings[idx] ?? "";
        } else if (cellType === "inlineStr" && isNode) {
          value = isNode.textContent || "";
        } else if (vNode) {
          value = vNode.textContent || "";
        }

        while (rowArr.length <= colIdx) rowArr.push("");
        rowArr[colIdx] = value;
        if (rowArr.length > maxCols) maxCols = rowArr.length;
      }

      if (rowArr.some((c) => c.trim() !== "")) {
        rows.push(rowArr);
      }
    }

    // Pad rows to rectangular width (cap at 40 cols for UI performance)
    const finalCols = Math.min(40, maxCols);
    const normalized = rows.map((r) => {
      const sliced = r.slice(0, finalCols);
      while (sliced.length < finalCols) sliced.push("");
      return sliced;
    });

    sheets.push({
      name: sheetNames[sIdx] || `Sheet ${sIdx + 1}`,
      rows: normalized,
    });
  }

  return sheets;
}

/**
 * Lightweight offline PPTX reader using JSZip + DOMParser.
 */
export async function parsePptxFile(file: Blob): Promise<ParsedPptxSlide[]> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/\d+/)?.[0] || 0);
      const nb = Number(b.match(/\d+/)?.[0] || 0);
      return na - nb;
    });

  // Preload media assets map
  const mediaDataMap = new Map<string, string>();
  const mediaPaths = Object.keys(zip.files).filter((p) => /^ppt\/media\//i.test(p));
  for (const mp of mediaPaths) {
    const ext = mp.split(".").pop()?.toLowerCase() || "png";
    const mime =
      ext === "jpg" || ext === "jpeg"
        ? "image/jpeg"
        : ext === "gif"
        ? "image/gif"
        : ext === "webp"
        ? "image/webp"
        : "image/png";
    const b64 = await zip.file(mp)!.async("base64");
    const fileName = mp.split("/").pop() || "";
    mediaDataMap.set(fileName, `data:${mime};base64,${b64}`);
  }

  const slides: ParsedPptxSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const sp = slidePaths[i];
    const xmlStr = await zip.file(sp)!.async("string");
    const doc = parser.parseFromString(xmlStr, "application/xml");

    // Extract paragraphs cleanly (<a:p>)
    const paragraphs: string[] = [];
    const pNodes = Array.from(doc.getElementsByTagName("a:p"));
    const pFallback = pNodes.length > 0 ? pNodes : Array.from(doc.getElementsByTagNameNS("*", "p"));

    for (const p of pFallback) {
      const textRuns = Array.from(p.getElementsByTagNameNS("*", "t"));
      const combined = textRuns.map((t) => t.textContent || "").join("").trim();
      if (combined) paragraphs.push(combined);
    }

    // Check slide rels for embedded images
    const slideNum = sp.match(/\d+/)?.[0] || String(i + 1);
    const relPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    const slideImages: string[] = [];
    const relFile = zip.file(relPath);
    if (relFile) {
      const relXml = await relFile.async("string");
      const relDoc = parser.parseFromString(relXml, "application/xml");
      const rels = Array.from(relDoc.getElementsByTagName("Relationship"));
      for (const rel of rels) {
        const target = rel.getAttribute("Target") || "";
        if (target.includes("../media/")) {
          const imgName = target.split("/").pop() || "";
          const dataUrl = mediaDataMap.get(imgName);
          if (dataUrl) slideImages.push(dataUrl);
        }
      }
    }

    slides.push({
      index: i + 1,
      title: paragraphs[0] || `Slide ${i + 1}`,
      lines: paragraphs.slice(1),
      images: slideImages,
    });
  }

  return slides;
}
