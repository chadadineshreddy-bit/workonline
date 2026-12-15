"use client";

import React, { useRef, useState } from "react";
import { UploadCloud, FileText, ArrowRight, AlertCircle, Trash2 } from "lucide-react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { PdfResultCard } from "@/components/pdf/pdf-result-card";
import { importDocxFile } from "@/lib/docx/docx-import";
import { getSafeFileName, triggerBlobDownload } from "@/lib/pdf/pdf-utils";
import { formatBytes } from "@/lib/utils";

type BlockItem = {
  text: string;
  isHeading: boolean;
  level: number;
};

function extractBlocksFromHtml(html: string): BlockItem[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const blocks: BlockItem[] = [];

  const nodes = doc.body.querySelectorAll("h1, h2, h3, h4, p, li, tr");
  nodes.forEach((node) => {
    const tag = node.tagName.toLowerCase();
    const raw = (node.textContent || "").replace(/\s+/g, " ").trim();
    if (!raw) return;

    if (tag === "li") {
      blocks.push({ text: `• ${raw}`, isHeading: false, level: 0 });
    } else if (tag.startsWith("h")) {
      const level = Number(tag.slice(1)) || 2;
      blocks.push({ text: raw, isHeading: true, level });
    } else {
      blocks.push({ text: raw, isHeading: false, level: 0 });
    }
  });

  if (blocks.length === 0) {
    const plain = (doc.body.textContent || "").trim();
    if (plain) {
      plain.split(/\n+/).forEach((line) => {
        const clean = line.trim();
        if (clean) blocks.push({ text: clean, isHeading: false, level: 0 });
      });
    }
  }

  return blocks;
}

// Sanitize characters outside Windows-1252 so pdf-lib standard fonts never throw
function toWinAnsiSafe(input: string): string {
  return input
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, "-")
    .replace(/–/g, "-")
    .replace(/•/g, "*")
    .replace(/[^\x20-\xFF]/g, " ");
}

export function WordToPdfTool() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [pageSize, setPageSize] = useState<"a4" | "letter">("a4");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [result, setResult] = useState<{
    fileName: string;
    fileSize: number;
    originalSize: number;
    downloadUrl: string;
  } | null>(null);

  const handleFileChange = (selected: File | null) => {
    setError(null);
    setResult(null);
    if (!selected) return;
    const ext = selected.name.toLowerCase();
    if (!ext.endsWith(".docx") && !ext.endsWith(".txt") && !ext.endsWith(".html") && !ext.endsWith(".md")) {
      setError("Please select a .docx, .txt, .md, or .html document.");
      return;
    }
    setFile(selected);
  };

  const handleConvert = async () => {
    if (!file) return;
    setIsProcessing(true);
    setError(null);

    try {
      let blocks: BlockItem[] = [];
      const lower = file.name.toLowerCase();

      if (lower.endsWith(".docx")) {
        const parsed = await importDocxFile(file);
        if (!parsed.success) {
          throw new Error(parsed.error || "Unable to read .docx file.");
        }
        blocks = extractBlocksFromHtml(parsed.html);
      } else {
        const text = await file.text();
        if (lower.endsWith(".html") || lower.endsWith(".htm")) {
          blocks = extractBlocksFromHtml(text);
        } else {
          blocks = text
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const isMdHeading = /^#{1,3}\s+/.test(line);
              return {
                text: line.replace(/^#{1,6}\s+/, ""),
                isHeading: isMdHeading,
                level: isMdHeading ? 2 : 0,
              };
            });
        }
      }

      if (blocks.length === 0) {
        blocks = [{ text: file.name, isHeading: true, level: 1 }];
      }

      const pdfDoc = await PDFDocument.create();
      const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      const width = pageSize === "a4" ? 595.28 : 612;
      const height = pageSize === "a4" ? 841.89 : 792;
      const marginX = 52;
      const marginTop = 54;
      const marginBottom = 52;
      const maxLineWidth = width - marginX * 2;

      let page = pdfDoc.addPage([width, height]);
      let cursorY = height - marginTop;

      const ensureSpace = (needed: number) => {
        if (cursorY - needed < marginBottom) {
          page = pdfDoc.addPage([width, height]);
          cursorY = height - marginTop;
        }
      };

      for (const block of blocks) {
        const safeText = toWinAnsiSafe(block.text);
        const fontSize = block.isHeading ? (block.level === 1 ? 18 : 14) : 11;
        const lineHeight = fontSize * 1.42;
        const font = block.isHeading ? boldFont : regularFont;
        const words = safeText.split(/\s+/).filter(Boolean);

        const lines: string[] = [];
        let currentLine = "";

        for (const word of words) {
          const testLine = currentLine ? `${currentLine} ${word}` : word;
          const lineWidth = font.widthOfTextAtSize(testLine, fontSize);
          if (lineWidth > maxLineWidth && currentLine) {
            lines.push(currentLine);
            currentLine = word;
          } else {
            currentLine = testLine;
          }
        }
        if (currentLine) lines.push(currentLine);

        if (block.isHeading) {
          cursorY -= 6;
        }

        for (const line of lines) {
          ensureSpace(lineHeight);
          page.drawText(line, {
            x: marginX,
            y: cursorY,
            size: fontSize,
            font,
            color: block.isHeading ? rgb(0.08, 0.08, 0.1) : rgb(0.16, 0.18, 0.22),
          });
          cursorY -= lineHeight;
        }

        cursorY -= block.isHeading ? 6 : 5;
      }

      const bytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const outputName = getSafeFileName(file.name, ".pdf");

      setPageCount(pdfDoc.getPageCount());
      setResult({
        fileName: outputName,
        fileSize: blob.size,
        originalSize: file.size,
        downloadUrl: url,
      });

      triggerBlobDownload(blob, outputName);
    } catch (err: any) {
      setError(err?.message || "Failed to generate PDF from Word document.");
    } finally {
      setIsProcessing(false);
    }
  };

  if (result) {
    return (
      <PdfResultCard
        title="Word Converted to PDF!"
        message={`Generated a clean ${pageCount}-page selectable PDF offline.`}
        fileName={result.fileName}
        fileSize={result.fileSize}
        originalSize={result.originalSize}
        downloadUrl={result.downloadUrl}
        onReset={() => {
          URL.revokeObjectURL(result.downloadUrl);
          setResult(null);
          setFile(null);
        }}
        actionLabel="Download PDF"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div
        onClick={() => inputRef.current?.click()}
        className="cursor-pointer rounded-3xl border-2 border-dashed border-white/15 hover:border-[#DC2626]/50 bg-white/[0.03] p-8 sm:p-12 text-center transition-all"
      >
        <input
          ref={inputRef}
          type="file"
          accept=".docx,.txt,.html,.htm,.md"
          onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
          className="hidden"
        />
        <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 text-[#FB7185] flex items-center justify-center mb-4">
          <UploadCloud className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-white">Select Word Document (.docx)</h3>
        <p className="text-xs text-[#9E8E93] mt-1">
          Supports .docx, .txt, .md, and .html — converted completely offline on your device.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs font-medium text-[#FB7185]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {file && (
        <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 text-[#FB7185] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{file.name}</p>
                <p className="text-xs text-[#9E8E93]">{formatBytes(file.size)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFile(null)}
              className="p-2 rounded-lg text-[#9E8E93] hover:text-white hover:bg-white/10"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/10">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#9E8E93] font-semibold">Page Size:</span>
              <button
                type="button"
                onClick={() => setPageSize("a4")}
                className={`px-3 py-1.5 rounded-lg font-bold border ${
                  pageSize === "a4"
                    ? "bg-[#DC2626] border-[#DC2626] text-white"
                    : "bg-white/5 border-white/15 text-[#E2D4D6]"
                }`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPageSize("letter")}
                className={`px-3 py-1.5 rounded-lg font-bold border ${
                  pageSize === "letter"
                    ? "bg-[#DC2626] border-[#DC2626] text-white"
                    : "bg-white/5 border-white/15 text-[#E2D4D6]"
                }`}
              >
                US Letter
              </button>
            </div>

            <button
              type="button"
              onClick={handleConvert}
              disabled={isProcessing}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold text-sm shadow-[0_0_20px_rgba(220,38,38,0.4)] hover:scale-[1.01] transition-all disabled:opacity-50"
            >
              <span>{isProcessing ? "Building PDF..." : "Convert to PDF"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
