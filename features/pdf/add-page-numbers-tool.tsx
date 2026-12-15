"use client";

import React, { useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { Hash, Droplets, Download, AlertCircle } from "lucide-react";
import { PdfDropzone } from "@/components/pdf/pdf-dropzone";
import { PdfResultCard } from "@/components/pdf/pdf-result-card";
import { getSafeFileName, triggerBlobDownload, validatePdfFile } from "@/lib/pdf/pdf-utils";

type NumberPosition = "bottom-center" | "bottom-right" | "bottom-left" | "top-right";
type NumberFormat = "page-of-n" | "n-slash-total" | "number-only";

export function AddPageNumbersTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [enableNumbers, setEnableNumbers] = useState(true);
  const [position, setPosition] = useState<NumberPosition>("bottom-center");
  const [formatStyle, setFormatStyle] = useState<NumberFormat>("page-of-n");
  const [fontSize, setFontSize] = useState(11);
  const [skipFirstPage, setSkipFirstPage] = useState(false);

  const [enableWatermark, setEnableWatermark] = useState(false);
  const [watermarkText, setWatermarkText] = useState("CONFIDENTIAL");
  const [watermarkOpacity, setWatermarkOpacity] = useState(20);

  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    fileName: string;
    fileSize: number;
    originalSize: number;
    downloadUrl: string;
  } | null>(null);

  const handleFilesSelected = async (selected: File[]) => {
    setError(null);
    setResult(null);
    if (selected.length === 0) return;
    const check = await validatePdfFile(selected[0]);
    if (!check.valid) {
      setError(check.error || "Invalid PDF file.");
      return;
    }
    setFiles([selected[0]]);
  };

  const handleApply = async () => {
    if (files.length === 0) return;
    setIsExporting(true);
    setError(null);

    try {
      const bytes = await files[0].arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes);
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const pages = pdfDoc.getPages();
      const total = pages.length;

      pages.forEach((page, index) => {
        const pageNum = index + 1;
        const { width, height } = page.getSize();

        if (enableNumbers && !(skipFirstPage && pageNum === 1)) {
          const label =
            formatStyle === "page-of-n"
              ? `Page ${pageNum} of ${total}`
              : formatStyle === "n-slash-total"
              ? `${pageNum} / ${total}`
              : `${pageNum}`;
          const textW = font.widthOfTextAtSize(label, fontSize);
          let x = (width - textW) / 2;
          let y = 24;

          if (position === "bottom-right") x = width - textW - 32;
          else if (position === "bottom-left") x = 32;
          else if (position === "top-right") {
            x = width - textW - 32;
            y = height - 28;
          }

          page.drawText(label, {
            x,
            y,
            size: fontSize,
            font,
            color: rgb(0.25, 0.25, 0.3),
          });
        }

        if (enableWatermark && watermarkText.trim()) {
          const safeText = watermarkText.trim().replace(/[^\x20-\xFF]/g, " ");
          page.drawText(safeText, {
            x: width * 0.18,
            y: height * 0.42,
            size: 42,
            font,
            color: rgb(0.82, 0.15, 0.18),
            opacity: Math.max(0.05, Math.min(0.8, watermarkOpacity / 100)),
            rotate: degrees(38),
          });
        }
      });

      const outBytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const outputName = getSafeFileName(files[0].name, "-numbered.pdf");

      setResult({
        fileName: outputName,
        fileSize: blob.size,
        originalSize: files[0].size,
        downloadUrl: url,
      });
      triggerBlobDownload(blob, outputName);
    } catch (err: any) {
      setError(err?.message || "Failed to update PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  if (result) {
    return (
      <PdfResultCard
        title="PDF Numbered & Exported!"
        message="Your customized page numbers and watermarks have been embedded cleanly."
        fileName={result.fileName}
        fileSize={result.fileSize}
        originalSize={result.originalSize}
        downloadUrl={result.downloadUrl}
        onReset={() => {
          URL.revokeObjectURL(result.downloadUrl);
          setResult(null);
          setFiles([]);
        }}
        actionLabel="Download PDF"
      />
    );
  }

  return (
    <div className="space-y-6">
      <PdfDropzone
        onFilesSelected={handleFilesSelected}
        multiple={false}
        acceptTypes=".pdf"
        title="Drop your PDF to add Page Numbers & Watermark"
        description="Custom positions, Skip Cover Page toggle, and transparent watermarks offline"
      />

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs text-[#FB7185]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {files.length > 0 && (
        <div className="rounded-2xl bg-[#140E11] border border-white/10 p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Page Numbers Box */}
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
              <label className="flex items-center justify-between text-xs font-bold text-white cursor-pointer">
                <span className="flex items-center gap-2">
                  <Hash className="w-4 h-4 text-[#FB7185]" />
                  Add Page Numbers
                </span>
                <input
                  type="checkbox"
                  checked={enableNumbers}
                  onChange={(e) => setEnableNumbers(e.target.checked)}
                  className="accent-[#DC2626]"
                />
              </label>

              {enableNumbers && (
                <div className="space-y-3 text-xs pt-2 border-t border-white/10">
                  <div>
                    <label className="block text-[#9E8E93] mb-1">Position</label>
                    <select
                      value={position}
                      onChange={(e) => setPosition(e.target.value as NumberPosition)}
                      className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
                    >
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="top-right">Top Right</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[#9E8E93] mb-1">Format</label>
                      <select
                        value={formatStyle}
                        onChange={(e) => setFormatStyle(e.target.value as NumberFormat)}
                        className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
                      >
                        <option value="page-of-n">Page 1 of N</option>
                        <option value="n-slash-total">1 / N</option>
                        <option value="number-only">1</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[#9E8E93] mb-1">Font Size</label>
                      <select
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="w-full bg-black/50 border border-white/15 rounded-lg px-2.5 py-1.5 text-white"
                      >
                        {[9, 10, 11, 12, 14, 16].map((s) => (
                          <option key={s} value={s}>
                            {s}pt
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[#E2D4D6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipFirstPage}
                      onChange={(e) => setSkipFirstPage(e.target.checked)}
                      className="accent-[#DC2626]"
                    />
                    <span>Skip Cover Page (Page 1)</span>
                  </label>
                </div>
              )}
            </div>

            {/* Watermark Box */}
            <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
              <label className="flex items-center justify-between text-xs font-bold text-white cursor-pointer">
                <span className="flex items-center gap-2">
                  <Droplets className="w-4 h-4 text-sky-400" />
                  Add Diagonal Watermark
                </span>
                <input
                  type="checkbox"
                  checked={enableWatermark}
                  onChange={(e) => setEnableWatermark(e.target.checked)}
                  className="accent-[#DC2626]"
                />
              </label>

              {enableWatermark && (
                <div className="space-y-3 text-xs pt-2 border-t border-white/10">
                  <div>
                    <label className="block text-[#9E8E93] mb-1">Watermark Text</label>
                    <input
                      type="text"
                      value={watermarkText}
                      onChange={(e) => setWatermarkText(e.target.value)}
                      className="w-full bg-black/50 border border-white/15 rounded-lg px-3 py-1.5 text-white outline-none focus:border-[#DC2626]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[#9E8E93] mb-1">
                      <span>Opacity</span>
                      <span>{watermarkOpacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={65}
                      value={watermarkOpacity}
                      onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                      className="w-full accent-[#DC2626]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleApply}
            disabled={isExporting || (!enableNumbers && !enableWatermark)}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(220,38,38,0.4)] hover:opacity-95 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? "Applying to PDF..." : "Apply & Download PDF"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
