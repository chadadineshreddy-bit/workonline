import JSZip from "jszip";

export type SlideLayoutType = "title" | "title-content" | "two-column" | "image-caption" | "blank";

export interface PresentationSlide {
  id: string;
  layout: SlideLayoutType;
  title: string;
  subtitle?: string;
  body: string;
  rightColumn?: string;
  imageDataUrl?: string;
  notes?: string;
  bgColor: string;
  textColor: string;
  accentColor: string;
}

function escXml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function hexNoHash(color: string, fallback: string): string {
  const cleaned = (color || "").replace("#", "").trim();
  return /^[0-9A-Fa-f]{6}$/.test(cleaned) ? cleaned.toUpperCase() : fallback;
}

function buildParagraphsXml(text: string, fontSizePt: number, colorHex: string, bold = false, align: "l" | "ctr" = "l"): string {
  const lines = (text || "").split(/\r?\n/);
  return lines
    .map((line) => {
      const sz = Math.round(fontSizePt * 100);
      return `<a:p><a:pPr algn="${align}"/><a:r><a:rPr lang="en-US" sz="${sz}" b="${bold ? "1" : "0"}" dirty="0"><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill></a:rPr><a:t>${escXml(line)}</a:t></a:r></a:p>`;
    })
    .join("");
}

function buildTextShapeXml(
  id: number,
  name: string,
  xEmu: number,
  yEmu: number,
  wEmu: number,
  hEmu: number,
  paragraphsXml: string
): string {
  return `<p:sp>
    <p:nvSpPr>
      <p:cNvPr id="${id}" name="${escXml(name)}"/>
      <p:cNvSpPr txBox="1"/>
      <p:nvPr/>
    </p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${xEmu}" y="${yEmu}"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm>
      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      <a:noFill/>
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" rtlCol="0"/>
      <a:lstStyle/>
      ${paragraphsXml}
    </p:txBody>
  </p:sp>`;
}

/**
 * Compiles slides into a genuine editable .pptx (Office Open XML) archive using JSZip.
 * Standard 16:9 widescreen dimensions: 12192000 x 6858000 EMU (13.333 in x 7.5 in).
 */
export async function exportSlidesToPptxBlob(
  slides: PresentationSlide[],
  deckTitle: string
): Promise<Blob> {
  const zip = new JSZip();

  const slideW = 12192000;
  const slideH = 6858000;
  const mediaEntries: { ext: string; name: string; base64: string }[] = [];
  const slideContentTypes: string[] = [];
  const presentationSlideRels: string[] = [];
  const presentationSlideList: string[] = [];

  slides.forEach((slide, idx) => {
    const slideNum = idx + 1;
    const rId = `rId${slideNum + 1}`;
    const bgHex = hexNoHash(slide.bgColor, "070405");
    const fgHex = hexNoHash(slide.textColor, "FFFFFF");
    const accentHex = hexNoHash(slide.accentColor, "DC2626");

    slideContentTypes.push(
      `<Override PartName="/ppt/slides/slide${slideNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    );
    presentationSlideRels.push(
      `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${slideNum}.xml"/>`
    );
    presentationSlideList.push(`<p:sldId id="${256 + slideNum}" r:id="${rId}"/>`);

    const shapes: string[] = [];

    // Top Crimson Accent Bar shape
    shapes.push(`<p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="AccentBar"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="0" y="0"/><a:ext cx="${slideW}" cy="91440"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        <a:solidFill><a:srgbClr val="${accentHex}"/></a:solidFill>
      </p:spPr>
    </p:sp>`);

    let imageRelXml = "";
    let picXml = "";

    if (slide.imageDataUrl && slide.imageDataUrl.startsWith("data:image/")) {
      const match = slide.imageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (match) {
        const rawExt = match[1].toLowerCase() === "jpg" ? "jpeg" : match[1].toLowerCase();
        const mediaName = `image${slideNum}.${rawExt === "jpeg" ? "jpg" : rawExt}`;
        mediaEntries.push({ ext: rawExt === "jpeg" ? "jpg" : rawExt, name: mediaName, base64: match[2] });
        imageRelXml = `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`;

        const imgX = slide.layout === "image-caption" ? 700000 : 7200000;
        const imgY = 1650000;
        const imgW = slide.layout === "image-caption" ? 5400000 : 4200000;
        const imgH = 4200000;

        picXml = `<p:pic>
          <p:nvPicPr><p:cNvPr id="10" name="SlideImage"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
          <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
          <p:spPr><a:xfrm><a:off x="${imgX}" y="${imgY}"/><a:ext cx="${imgW}" cy="${imgH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        </p:pic>`;
      }
    }

    if (slide.layout === "title") {
      shapes.push(
        buildTextShapeXml(
          3,
          "Title",
          914400,
          2000000,
          10363200,
          1600000,
          buildParagraphsXml(slide.title, 40, fgHex, true, "ctr")
        )
      );
      if (slide.subtitle || slide.body) {
        shapes.push(
          buildTextShapeXml(
            4,
            "Subtitle",
            1400000,
            3800000,
            9392000,
            1400000,
            buildParagraphsXml(slide.subtitle || slide.body, 22, accentHex, false, "ctr")
          )
        );
      }
    } else if (slide.layout === "two-column") {
      shapes.push(
        buildTextShapeXml(
          3,
          "Title",
          700000,
          450000,
          10792000,
          950000,
          buildParagraphsXml(slide.title, 30, fgHex, true, "l")
        )
      );
      shapes.push(
        buildTextShapeXml(
          4,
          "LeftColumn",
          700000,
          1650000,
          5100000,
          4400000,
          buildParagraphsXml(slide.body, 18, fgHex, false, "l")
        )
      );
      shapes.push(
        buildTextShapeXml(
          5,
          "RightColumn",
          6392000,
          1650000,
          5100000,
          4400000,
          buildParagraphsXml(slide.rightColumn || "", 18, fgHex, false, "l")
        )
      );
    } else if (slide.layout === "image-caption") {
      shapes.push(
        buildTextShapeXml(
          3,
          "Title",
          700000,
          450000,
          10792000,
          950000,
          buildParagraphsXml(slide.title, 30, fgHex, true, "l")
        )
      );
      shapes.push(
        buildTextShapeXml(
          4,
          "CaptionBody",
          6500000,
          1750000,
          4900000,
          4100000,
          buildParagraphsXml(slide.body, 19, fgHex, false, "l")
        )
      );
    } else {
      shapes.push(
        buildTextShapeXml(
          3,
          "Title",
          700000,
          450000,
          10792000,
          950000,
          buildParagraphsXml(slide.title, 30, fgHex, true, "l")
        )
      );
      const bodyW = picXml ? 6100000 : 10792000;
      shapes.push(
        buildTextShapeXml(
          4,
          "Content",
          700000,
          1650000,
          bodyW,
          4500000,
          buildParagraphsXml(slide.body, 20, fgHex, false, "l")
        )
      );
    }

    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld name="${escXml(slide.title || `Slide ${slideNum}`)}">
    <p:bg>
      <p:bgPr>
        <a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill>
        <a:effectLst/>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapes.join("\n")}
      ${picXml}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

    zip.file(`ppt/slides/slide${slideNum}.xml`, slideXml);
    zip.file(
      `ppt/slides/_rels/slide${slideNum}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  ${imageRelXml}
</Relationships>`
    );
  });

  // Add media files
  const uniqueExts = new Set<string>();
  for (const m of mediaEntries) {
    zip.file(`ppt/media/${m.name}`, m.base64, { base64: true });
    uniqueExts.add(m.ext);
  }

  const imageDefaultTypes = Array.from(uniqueExts)
    .map((ext) => {
      const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      return `<Default Extension="${ext}" ContentType="${mime}"/>`;
    })
    .join("");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageDefaultTypes}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideContentTypes.join("\n  ")}
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
    ${presentationSlideList.join("\n    ")}
  </p:sldIdLst>
  <p:sldSz cx="${slideW}" cy="${slideH}" type="screen16x9"/>
  <p:notesSz cx="${slideH}" cy="${slideW}"/>
</p:presentation>`
  );

  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${presentationSlideRels.join("\n  ")}
  <Relationship Id="rId${slides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`
  );

  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${escXml(deckTitle)}">
  <a:themeElements>
    <a:clrScheme name="WorkOnline">
      <a:dk1><a:srgbClr val="070405"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="171114"/></a:dk2>
      <a:lt2><a:srgbClr val="E2D4D6"/></a:lt2>
      <a:accent1><a:srgbClr val="DC2626"/></a:accent1>
      <a:accent2><a:srgbClr val="F43F5E"/></a:accent2>
      <a:accent3><a:srgbClr val="38BDF8"/></a:accent3>
      <a:accent4><a:srgbClr val="10B981"/></a:accent4>
      <a:accent5><a:srgbClr val="F59E0B"/></a:accent5>
      <a:accent6><a:srgbClr val="A855F7"/></a:accent6>
      <a:hlink><a:srgbClr val="FB7185"/></a:hlink>
      <a:folHlink><a:srgbClr val="9E8E93"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="WorkOnline">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="WorkOnline">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`
  );

  return zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
}
