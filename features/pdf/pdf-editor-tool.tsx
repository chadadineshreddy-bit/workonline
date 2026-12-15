"use client";

import React, { useEffect, useRef, useState } from "react";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Trash2,
  Type,
  Stamp,
  Droplets,
  PenTool,
  Highlighter,
  ImagePlus,
  Eraser,
  AlertCircle,
} from "lucide-react";
import { PdfDropzone } from "@/components/pdf/pdf-dropzone";
import { PdfResultCard } from "@/components/pdf/pdf-result-card";
import { getSafeFileName, triggerBlobDownload, validatePdfFile } from "@/lib/pdf/pdf-utils";

type EditorToolMode = "text" | "sign" | "highlight" | "image" | "stamp" | "watermark";

interface PdfAnnotationItem {
  id: string;
  pageNumber: number; // 1-indexed, 0 = all pages
  kind: EditorToolMode;
  content: string;
  imageDataUrl?: string;
  xPercent: number;
  yPercent: number;
  fontSize: number;
  color: "dark" | "red" | "blue";
}

function hexColorToRgb(color: PdfAnnotationItem["color"]) {
  if (color === "red") return rgb(0.86, 0.15, 0.15);
  if (color === "blue") return rgb(0.09, 0.36, 0.74);
  return rgb(0.08, 0.1, 0.14);
}

export function PdfEditorTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [toolMode, setToolMode] = useState<EditorToolMode>("text");
  const [annotations, setAnnotations] = useState<PdfAnnotationItem[]>([]);

  const [textInput, setTextInput] = useState("Approved / Signed");
  const [fontSize, setFontSize] = useState(16);
  const [color, setColor] = useState<PdfAnnotationItem["color"]>("red");
  const [xPercent, setXPercent] = useState(18);
  const [yPercent, setYPercent] = useState(75);
  const [applyAllPages, setApplyAllPages] = useState(false);
  const [addPageNumbersOnSave, setAddPageNumbersOnSave] = useState(false);

  // Freehand E-Signature pad state
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingSigRef = useRef(false);
  const [sigHasInk, setSigHasInk] = useState(false);

  // Image embed input
  const imgUploadRef = useRef<HTMLInputElement>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    fileName: string;
    fileSize: number;
    originalSize: number;
    downloadUrl: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocProxyRef = useRef<any>(null);

  const renderPage = async (pageNum: number) => {
    const proxy = pdfDocProxyRef.current;
    const canvas = canvasRef.current;
    if (!proxy || !canvas) return;
    try {
      const page = await proxy.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.35 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      await page.render({ canvasContext: ctx, viewport }).promise;
    } catch {
      // Ignore transient cancel during rapid page switching
    }
  };

  useEffect(() => {
    if (pdfDocProxyRef.current) {
      renderPage(currentPage);
    }
  }, [currentPage]);

  const handleFilesSelected = async (selected: File[]) => {
    setError(null);
    setResult(null);
    if (selected.length === 0) return;

    const file = selected[0];
    const check = await validatePdfFile(file);
    if (!check.valid) {
      setError(check.error || "Invalid PDF file.");
      return;
    }

    try {
      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const data = await file.arrayBuffer();
      const proxy = await pdfjsLib.getDocument({ data }).promise;
      pdfDocProxyRef.current = proxy;
      setTotalPages(proxy.numPages);
      setCurrentPage(1);
      setFiles([file]);
      setTimeout(() => renderPage(1), 60);
    } catch (err: any) {
      setError(err?.message || "Failed to load PDF preview.");
    }
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * 100;
    const clickYFromBottom = ((rect.bottom - e.clientY) / rect.height) * 100;
    setXPercent(Math.max(2, Math.min(88, Math.round(clickX))));
    setYPercent(Math.max(4, Math.min(94, Math.round(clickYFromBottom))));
  };

  // E-Signature pad pointer handlers
  const getSigCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startSigDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    isDrawingSigRef.current = true;
    setSigHasInk(true);
    const { x, y } = getSigCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle =
      color === "red" ? "#DC2626" : color === "blue" ? "#1D4ED8" : "#0F172A";
  };

  const moveSigDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingSigRef.current || !sigCanvasRef.current) return;
    const ctx = sigCanvasRef.current.getContext("2d");
    if (!ctx) return;
    const { x, y } = getSigCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endSigDraw = () => {
    isDrawingSigRef.current = false;
  };

  const clearSigPad = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setSigHasInk(false);
  };

  const addSignatureAnnotation = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas || !sigHasInk) return;
    const dataUrl = canvas.toDataURL("image/png");
    setAnnotations((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).slice(2, 9),
        pageNumber: applyAllPages ? 0 : currentPage,
        kind: "sign",
        content: "E-Signature",
        imageDataUrl: dataUrl,
        xPercent,
        yPercent,
        fontSize,
        color,
      },
    ]);
  };

  const handleInsertImage = async (file: File | null) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setAnnotations((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).slice(2, 9),
          pageNumber: applyAllPages ? 0 : currentPage,
          kind: "image",
          content: file.name,
          imageDataUrl: dataUrl,
          xPercent,
          yPercent,
          fontSize,
          color,
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const addAnnotation = (kind: EditorToolMode, customText?: string) => {
    const content = (customText ?? textInput).trim();
    if (!content && kind !== "highlight") return;
    setAnnotations((prev) => [
      ...prev,
      {
        id: Math.random().toString(36).slice(2, 9),
        pageNumber: applyAllPages || kind === "watermark" ? 0 : currentPage,
        kind,
        content: kind === "highlight" ? "Highlight" : content,
        xPercent,
        yPercent,
        fontSize: kind === "watermark" ? 44 : fontSize,
        color,
      },
    ]);
  };

  const handleSavePdf = async () => {
    if (files.length === 0) return;
    setIsExporting(true);
    setError(null);

    try {
      const bytes = await files[0].arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes);
      const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const pages = pdfDoc.getPages();
      const total = pages.length;

      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        const pageNum = index + 1;
        const { width, height } = page.getSize();
        const itemsForPage = annotations.filter(
          (a) => a.pageNumber === 0 || a.pageNumber === pageNum
        );

        for (const item of itemsForPage) {
          const safeContent = item.content.replace(/[^\x20-\xFF]/g, " ");
          const drawColor = hexColorToRgb(item.color);

          if ((item.kind === "sign" || item.kind === "image") && item.imageDataUrl) {
            const imgBytes = await fetch(item.imageDataUrl).then((r) => r.arrayBuffer());
            const isPng = item.imageDataUrl.startsWith("data:image/png");
            const embedded = isPng
              ? await pdfDoc.embedPng(imgBytes)
              : await pdfDoc.embedJpg(imgBytes);
            const targetW = item.kind === "sign" ? 130 : 120;
            const scale = targetW / embedded.width;
            const targetH = embedded.height * scale;
            const x = (item.xPercent / 100) * Math.max(40, width - targetW - 20);
            const y = (item.yPercent / 100) * Math.max(40, height - targetH - 20);
            page.drawImage(embedded, { x, y, width: targetW, height: targetH });
          } else if (item.kind === "highlight") {
            const x = (item.xPercent / 100) * Math.max(40, width - 140);
            const y = (item.yPercent / 100) * Math.max(40, height - 30);
            page.drawRectangle({
              x,
              y,
              width: 140,
              height: Math.max(14, item.fontSize + 4),
              color: rgb(1, 0.92, 0.23),
              opacity: 0.42,
            });
          } else if (item.kind === "watermark") {
            page.drawText(safeContent.toUpperCase(), {
              x: width * 0.18,
              y: height * 0.42,
              size: 42,
              font,
              color: drawColor,
              opacity: 0.22,
              rotate: degrees(38),
            });
          } else if (item.kind === "stamp") {
            const padX = 10;
            const boxH = item.fontSize + 12;
            const textW = font.widthOfTextAtSize(safeContent.toUpperCase(), item.fontSize);
            const x = (item.xPercent / 100) * Math.max(40, width - textW - 40);
            const y = (item.yPercent / 100) * Math.max(40, height - 40);
            page.drawRectangle({
              x: x - padX,
              y: y - 5,
              width: textW + padX * 2,
              height: boxH,
              borderColor: drawColor,
              borderWidth: 2,
              opacity: 0.9,
            });
            page.drawText(safeContent.toUpperCase(), {
              x,
              y,
              size: item.fontSize,
              font,
              color: drawColor,
            });
          } else {
            const x = (item.xPercent / 100) * Math.max(40, width - 80);
            const y = (item.yPercent / 100) * Math.max(40, height - 40);
            page.drawText(safeContent, {
              x,
              y,
              size: item.fontSize,
              font,
              color: drawColor,
            });
          }
        }

        if (addPageNumbersOnSave) {
          const label = `Page ${pageNum} of ${total}`;
          const tw = font.widthOfTextAtSize(label, 10);
          page.drawText(label, {
            x: (width - tw) / 2,
            y: 22,
            size: 10,
            font,
            color: rgb(0.3, 0.3, 0.35),
          });
        }
      }

      const outBytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const outputName = getSafeFileName(files[0].name, "-edited.pdf");

      setResult({
        fileName: outputName,
        fileSize: blob.size,
        originalSize: files[0].size,
        downloadUrl: url,
      });

      triggerBlobDownload(blob, outputName);
    } catch (err: any) {
      setError(err?.message || "Failed to save edited PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  if (result) {
    return (
      <PdfResultCard
        title="Edited PDF Saved!"
        message={`Applied ${annotations.length} edit${annotations.length === 1 ? "" : "s"}${addPageNumbersOnSave ? " + page numbers" : ""} offline.`}
        fileName={result.fileName}
        fileSize={result.fileSize}
        originalSize={result.originalSize}
        downloadUrl={result.downloadUrl}
        onReset={() => {
          URL.revokeObjectURL(result.downloadUrl);
          setResult(null);
          setFiles([]);
          setAnnotations([]);
        }}
        actionLabel="Download Edited PDF"
      />
    );
  }

  return (
    <div className="space-y-6">
      {files.length === 0 ? (
        <PdfDropzone
          onFilesSelected={handleFilesSelected}
          multiple={false}
          acceptTypes=".pdf"
          title="Drop your PDF to edit, e-sign, highlight & annotate"
          description="Tap anywhere on the page to place text, handwritten signature, images, highlights & stamps offline"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Live Interactive Page Preview (Tap to place position!) */}
          <div className="lg:col-span-7 rounded-2xl bg-black/50 border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 inline-flex items-center gap-1 font-bold"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <span className="font-bold text-[#E2D4D6]">
                Page {currentPage} of {totalPages} • Tap page to set cursor ({xPercent}%, {yPercent}%)
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 inline-flex items-center gap-1 font-bold"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="relative overflow-auto max-h-[580px] flex justify-center bg-[#070405] rounded-xl p-3">
              <div
                onClick={handlePreviewClick}
                className="relative inline-block cursor-crosshair"
                title="Click or tap anywhere to set placement position"
              >
                <canvas ref={canvasRef} className="max-w-full h-auto rounded shadow-lg" />

                {/* Active Tap Marker */}
                <div
                  style={{ left: `${xPercent}%`, bottom: `${yPercent}%` }}
                  className="absolute w-3.5 h-3.5 -ml-1.5 -mb-1.5 rounded-full bg-[#DC2626] ring-4 ring-red-500/35 pointer-events-none"
                />

                {/* Overlay preview for current page annotations */}
                {annotations
                  .filter((a) => a.pageNumber === 0 || a.pageNumber === currentPage)
                  .map((a) =>
                    (a.kind === "sign" || a.kind === "image") && a.imageDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={a.id}
                        src={a.imageDataUrl}
                        alt={a.content}
                        style={{ left: `${a.xPercent}%`, bottom: `${a.yPercent}%` }}
                        className="absolute w-24 h-auto pointer-events-none object-contain"
                      />
                    ) : a.kind === "highlight" ? (
                      <div
                        key={a.id}
                        style={{ left: `${a.xPercent}%`, bottom: `${a.yPercent}%` }}
                        className="absolute w-28 h-4 bg-yellow-300/50 pointer-events-none rounded-sm"
                      />
                    ) : (
                      <div
                        key={a.id}
                        style={{
                          left: `${a.kind === "watermark" ? 20 : a.xPercent}%`,
                          bottom: `${a.kind === "watermark" ? 45 : a.yPercent}%`,
                          fontSize:
                            a.kind === "watermark"
                              ? "24px"
                              : `${Math.max(10, a.fontSize * 0.85)}px`,
                          color:
                            a.color === "red"
                              ? "#DC2626"
                              : a.color === "blue"
                              ? "#1D4ED8"
                              : "#111827",
                        }}
                        className={`absolute pointer-events-none font-bold px-2 py-0.5 ${
                          a.kind === "stamp"
                            ? "border-2 border-current uppercase"
                            : a.kind === "watermark"
                            ? "opacity-30 -rotate-35 uppercase tracking-widest"
                            : ""
                        }`}
                      >
                        {a.content}
                      </div>
                    )
                  )}
              </div>
            </div>
          </div>

          {/* Editor Tool Controls */}
          <div className="lg:col-span-5 rounded-2xl bg-[#140E11] border border-white/10 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">PDF Editor Tools</h3>
              <button
                type="button"
                onClick={() => {
                  setFiles([]);
                  setAnnotations([]);
                }}
                className="text-xs text-[#9E8E93] hover:text-white underline"
              >
                Change PDF
              </button>
            </div>

            {/* Tool Selector Tabs */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  { id: "text", label: "Text", icon: Type },
                  { id: "sign", label: "E-Sign", icon: PenTool },
                  { id: "highlight", label: "Highlight", icon: Highlighter },
                  { id: "image", label: "Image", icon: ImagePlus },
                  { id: "stamp", label: "Stamp", icon: Stamp },
                  { id: "watermark", label: "Watermark", icon: Droplets },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setToolMode(t.id)}
                    className={`py-2 px-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 border transition-all ${
                      toolMode === t.id
                        ? "bg-[#DC2626] border-[#DC2626] text-white"
                        : "bg-white/5 border-white/10 text-[#E2D4D6]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tool Specific Controls */}
            {toolMode === "sign" ? (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-white">Draw Signature Below</span>
                  <button
                    type="button"
                    onClick={clearSigPad}
                    className="inline-flex items-center gap-1 text-[#9E8E93] hover:text-white"
                  >
                    <Eraser className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
                <canvas
                  ref={sigCanvasRef}
                  width={360}
                  height={120}
                  onPointerDown={startSigDraw}
                  onPointerMove={moveSigDraw}
                  onPointerUp={endSigDraw}
                  onPointerLeave={endSigDraw}
                  className="w-full h-28 rounded-xl bg-white touch-none border border-white/20 cursor-crosshair"
                />
                <button
                  type="button"
                  disabled={!sigHasInk}
                  onClick={addSignatureAnnotation}
                  className="w-full py-2 rounded-xl bg-white/15 hover:bg-white/20 text-xs font-bold text-white disabled:opacity-40"
                >
                  Place Signature at Tap Position
                </button>
              </div>
            ) : toolMode === "image" ? (
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 text-center space-y-2">
                <input
                  ref={imgUploadRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleInsertImage(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => imgUploadRef.current?.click()}
                  className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <ImagePlus className="w-4 h-4 text-[#FB7185]" />
                  <span>Choose Image / Photo to Insert</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {toolMode !== "highlight" && (
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Type text, stamp, or watermark..."
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-[#DC2626]"
                  />
                )}
                <button
                  type="button"
                  onClick={() => addAnnotation(toolMode)}
                  className="w-full py-2.5 rounded-xl bg-white/15 hover:bg-white/20 text-xs font-bold text-white"
                >
                  Add {toolMode.toUpperCase()} at ({xPercent}%, {yPercent}%)
                </button>
              </div>
            )}

            {/* Shared Color, Size, Placement Options */}
            <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-white/10">
              <div className="flex items-center gap-1.5">
                {(["red", "blue", "dark"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full border-2 ${
                      color === c ? "border-white scale-110" : "border-transparent opacity-70"
                    } ${c === "red" ? "bg-[#DC2626]" : c === "blue" ? "bg-blue-600" : "bg-slate-900"}`}
                    title={`Color: ${c}`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[#9E8E93]">Size:</span>
                <select
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="bg-black/50 border border-white/15 rounded-lg px-2 py-1 text-white"
                >
                  {[10, 12, 14, 16, 20, 24, 30].map((s) => (
                    <option key={s} value={s} className="bg-[#140E11] text-white">
                      {s}pt
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-[#E2D4D6]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyAllPages}
                  onChange={(e) => setApplyAllPages(e.target.checked)}
                  className="accent-[#DC2626]"
                />
                <span>Apply next edit to all {totalPages} pages</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addPageNumbersOnSave}
                  onChange={(e) => setAddPageNumbersOnSave(e.target.checked)}
                  className="accent-[#DC2626]"
                />
                <span>Include Page Numbers (Page X of {totalPages}) on export</span>
              </label>
            </div>

            {/* Queued Edits */}
            <div className="space-y-1.5 max-h-32 overflow-y-auto pt-2 border-t border-white/10">
              {annotations.length === 0 ? (
                <p className="text-[11px] text-[#9E8E93] italic">
                  Tap any spot on the page preview, choose a tool above, and add annotations.
                </p>
              ) : (
                annotations.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs"
                  >
                    <span className="truncate text-white">
                      [{item.kind.toUpperCase()}] {item.content} (
                      {item.pageNumber === 0 ? "All" : `P${item.pageNumber}`})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setAnnotations((prev) => prev.filter((a) => a.id !== item.id))
                      }
                      className="text-[#9E8E93] hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={handleSavePdf}
              disabled={isExporting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(220,38,38,0.4)] hover:opacity-95 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isExporting ? "Saving PDF..." : "Export Edited PDF"}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs font-medium text-[#FB7185]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
