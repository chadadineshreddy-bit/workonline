"use client";

import React, { useEffect, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import {
  Camera,
  CreditCard,
  FileText,
  ImagePlus,
  RotateCw,
  Sliders,
  Trash2,
  Download,
  Check,
  AlertCircle,
  X,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { PdfResultCard } from "@/components/pdf/pdf-result-card";
import { triggerBlobDownload } from "@/lib/pdf/pdf-utils";

type ScanFilter = "original" | "magic" | "bw" | "grayscale";
type ScanMode = "document" | "id-card";

interface ScannedPage {
  id: string;
  name: string;
  sourceUrl: string;
  filter: ScanFilter;
  brightness: number; // -40 to 40
  contrast: number; // -40 to 60
  rotation: number; // 0, 90, 180, 270
  cropTop: number; // 0-35%
  cropBottom: number; // 0-35%
  cropLeft: number; // 0-35%
  cropRight: number; // 0-35%
  processedDataUrl?: string;
}

async function processImageWithFilters(page: ScannedPage): Promise<string> {
  const img = new Image();
  img.src = page.sourceUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to load scanned image."));
  });

  const sx = Math.round((img.naturalWidth * page.cropLeft) / 100);
  const sy = Math.round((img.naturalHeight * page.cropTop) / 100);
  const sw = Math.max(
    10,
    Math.round(img.naturalWidth * (1 - (page.cropLeft + page.cropRight) / 100))
  );
  const sh = Math.max(
    10,
    Math.round(img.naturalHeight * (1 - (page.cropTop + page.cropBottom) / 100))
  );

  // Cap max dimension so mobile memory stays light
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const rotated = page.rotation === 90 || page.rotation === 270;
  const canvas = document.createElement("canvas");
  canvas.width = rotated ? dh : dw;
  canvas.height = rotated ? dw : dh;

  const ctx = canvas.getContext("2d");
  if (!ctx) return page.sourceUrl;

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((page.rotation * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();

  if (
    page.filter !== "original" ||
    page.brightness !== 0 ||
    page.contrast !== 0
  ) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;

    const effBrightness =
      page.filter === "magic" ? page.brightness + 16 : page.brightness;
    const effContrast =
      page.filter === "magic" ? page.contrast + 28 : page.contrast;
    const factor =
      (259 * (effContrast + 255)) / (255 * (259 - effContrast));

    for (let i = 0; i < data.length; i += 4) {
      let r = factor * (data[i] - 128) + 128 + effBrightness;
      let g = factor * (data[i + 1] - 128) + 128 + effBrightness;
      let b = factor * (data[i + 2] - 128) + 128 + effBrightness;

      if (page.filter === "grayscale") {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = lum;
      } else if (page.filter === "bw") {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const val = lum > 138 ? 255 : 18;
        r = g = b = val;
      } else if (page.filter === "magic") {
        // Push very bright paper pixels toward crisp white
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 188) {
          r = g = b = 252;
        }
      }

      data[i] = Math.max(0, Math.min(255, r));
      data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas.toDataURL("image/jpeg", 0.88);
}

export function PdfScannerTool() {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [mode, setMode] = useState<ScanMode>("document");
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showLiveCamera, setShowLiveCamera] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    fileName: string;
    fileSize: number;
    downloadUrl: string;
  } | null>(null);

  const activePage = pages.find((p) => p.id === activeId) || pages[0] || null;

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      setCameraStream(null);
    }
    setShowLiveCamera(false);
  };

  useEffect(() => {
    return () => {
      if (cameraStream) cameraStream.getTracks().forEach((t) => t.stop());
    };
  }, [cameraStream]);

  const startLiveCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      setCameraStream(stream);
      setShowLiveCamera(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      // Fallback to native file camera picker if permission denied or desktop has no webcam
      cameraInputRef.current?.click();
    }
  };

  const addImageDataUrl = async (dataUrl: string, label: string) => {
    const newPage: ScannedPage = {
      id: Math.random().toString(36).slice(2, 9),
      name: label,
      sourceUrl: dataUrl,
      filter: "magic",
      brightness: 0,
      contrast: 0,
      rotation: 0,
      cropTop: 0,
      cropBottom: 0,
      cropLeft: 0,
      cropRight: 0,
    };
    const processed = await processImageWithFilters(newPage);
    newPage.processedDataUrl = processed;

    setPages((prev) => {
      const next = mode === "id-card" ? [...prev, newPage].slice(0, 2) : [...prev, newPage];
      return next;
    });
    setActiveId(newPage.id);
  };

  const captureLiveFrame = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    await addImageDataUrl(dataUrl, `Scan ${pages.length + 1}`);
    if (mode === "id-card" && pages.length + 1 >= 2) {
      stopCamera();
    }
  };

  const handleFilesSelected = async (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setError(null);
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (!f.type.startsWith("image/")) continue;
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.readAsDataURL(f);
      });
      await addImageDataUrl(dataUrl, f.name);
    }
  };

  const updateActivePage = async (patch: Partial<ScannedPage>) => {
    if (!activePage) return;
    const updated: ScannedPage = { ...activePage, ...patch };
    const processed = await processImageWithFilters(updated);
    updated.processedDataUrl = processed;
    setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const movePage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleExportPdf = async () => {
    if (pages.length === 0) return;
    setIsExporting(true);
    setError(null);

    try {
      const pdfDoc = await PDFDocument.create();
      const A4_W = 595.28;
      const A4_H = 841.89;

      if (mode === "id-card") {
        // Place Front & Back ID sides on 1 clean A4 page
        const pdfPage = pdfDoc.addPage([A4_W, A4_H]);
        const cardMaxW = 360;
        const cardMaxH = 240;

        for (let i = 0; i < Math.min(2, pages.length); i++) {
          const dataUrl = pages[i].processedDataUrl || pages[i].sourceUrl;
          const bytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
          const img = await pdfDoc.embedJpg(bytes);
          const scale = Math.min(cardMaxW / img.width, cardMaxH / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const x = (A4_W - drawW) / 2;
          const y = i === 0 ? A4_H - 90 - drawH : A4_H - 410 - drawH;
          pdfPage.drawImage(img, { x, y, width: drawW, height: drawH });
        }
      } else {
        for (const p of pages) {
          const dataUrl = p.processedDataUrl || p.sourceUrl;
          const bytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
          const img = await pdfDoc.embedJpg(bytes);
          const pdfPage = pdfDoc.addPage([A4_W, A4_H]);
          const margin = 24;
          const maxW = A4_W - margin * 2;
          const maxH = A4_H - margin * 2;
          const scale = Math.min(maxW / img.width, maxH / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          pdfPage.drawImage(img, {
            x: (A4_W - drawW) / 2,
            y: (A4_H - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }
      }

      const outBytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(outBytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const outputName =
        mode === "id-card"
          ? `ID-Card-Scan-${Date.now()}.pdf`
          : `Scanned-Document-${Date.now()}.pdf`;

      setResult({ fileName: outputName, fileSize: blob.size, downloadUrl: url });
      triggerBlobDownload(blob, outputName);
    } catch (err: any) {
      setError(err?.message || "Failed to generate scanned PDF.");
    } finally {
      setIsExporting(false);
    }
  };

  if (result) {
    return (
      <PdfResultCard
        title="Scanned PDF Ready!"
        message={
          mode === "id-card"
            ? "Front & back ID card pages combined cleanly onto an A4 sheet."
            : `Scanned ${pages.length} page${pages.length === 1 ? "" : "s"} offline.`
        }
        fileName={result.fileName}
        fileSize={result.fileSize}
        downloadUrl={result.downloadUrl}
        onReset={() => {
          URL.revokeObjectURL(result.downloadUrl);
          setResult(null);
        }}
        actionLabel="Download Scanned PDF"
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Scanner Mode & Capture Controls */}
      <div className="rounded-2xl bg-[#140E11] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode("document")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-all ${
              mode === "document"
                ? "bg-[#DC2626] border-[#DC2626] text-white"
                : "bg-white/5 border-white/10 text-[#E2D4D6]"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Multi-Page Document Scan</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("id-card")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-all ${
              mode === "id-card"
                ? "bg-[#DC2626] border-[#DC2626] text-white"
                : "bg-white/5 border-white/10 text-[#E2D4D6]"
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>ID Card Scanner (Front + Back)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => handleFilesSelected(e.target.files)}
            className="hidden"
          />
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            accept="image/*"
            onChange={(e) => handleFilesSelected(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            onClick={startLiveCamera}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-[0_0_16px_rgba(220,38,38,0.35)]"
          >
            <Camera className="w-4 h-4" />
            <span>Camera Scan</span>
          </button>
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ImagePlus className="w-4 h-4 text-[#FB7185]" />
            <span>Import Photos</span>
          </button>
        </div>
      </div>

      {/* Live Camera Modal Overlay */}
      {showLiveCamera && (
        <div className="rounded-2xl bg-black border border-[#DC2626]/40 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs text-white">
            <span className="font-bold">Point camera at receipt, notes, or ID card</span>
            <button type="button" onClick={stopCamera} className="p-1.5 rounded-lg bg-white/10">
              <X className="w-4 h-4" />
            </button>
          </div>
          <video ref={videoRef} autoPlay playsInline muted className="w-full max-h-96 rounded-xl bg-black object-contain" />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={captureLiveFrame}
              className="px-6 py-3 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-lg"
            >
              <Camera className="w-4 h-4" />
              <span>Snap Page ({pages.length} captured)</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs text-[#FB7185]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Workspace */}
      {pages.length === 0 ? (
        <div
          onClick={() => uploadInputRef.current?.click()}
          className="cursor-pointer rounded-3xl border-2 border-dashed border-white/15 hover:border-[#DC2626]/50 bg-white/[0.03] p-10 text-center space-y-3"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 text-[#FB7185] flex items-center justify-center">
            <Camera className="w-7 h-7" />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white">
            {mode === "id-card"
              ? "Scan Front & Back of your ID Card"
              : "Scan Pages, Notes, Receipts, or Whiteboards"}
          </h3>
          <p className="text-xs text-[#9E8E93] max-w-md mx-auto">
            Use your phone camera or import photos, crop edges cleanly, apply Magic Document filters, and export a crisp multi-page PDF 100% offline.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Page Strip */}
          <div className="lg:col-span-3 rounded-2xl bg-[#140E11] border border-white/10 p-3 space-y-2 max-h-[560px] overflow-y-auto">
            <div className="text-xs font-bold text-white px-1">
              {mode === "id-card" ? "ID Sides (Front / Back)" : `Pages (${pages.length})`}
            </div>
            {pages.map((p, idx) => (
              <div
                key={p.id}
                className={`p-2 rounded-xl border transition-all flex items-center gap-2 ${
                  activePage?.id === p.id
                    ? "bg-red-500/15 border-[#DC2626]"
                    : "bg-white/5 border-white/10"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveId(p.id)}
                  className="flex items-center gap-2 flex-1 min-w-0 text-left"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.processedDataUrl || p.sourceUrl}
                    alt={p.name}
                    className="w-12 h-14 object-cover rounded border border-white/15 bg-white shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {mode === "id-card" ? (idx === 0 ? "Front Side" : "Back Side") : `Page ${idx + 1}`}
                    </p>
                    <p className="text-[10px] text-[#9E8E93] uppercase">{p.filter}</p>
                  </div>
                </button>
                <div className="flex flex-col gap-0.5">
                  <button type="button" onClick={() => movePage(idx, -1)} className="p-1 text-[#9E8E93] hover:text-white">
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button type="button" onClick={() => movePage(idx, 1)} className="p-1 text-[#9E8E93] hover:text-white">
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPages((prev) => prev.filter((item) => item.id !== p.id))}
                    className="p-1 text-[#9E8E93] hover:text-red-400"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Center Preview */}
          {activePage && (
            <div className="lg:col-span-5 rounded-2xl bg-[#090608] border border-white/10 p-4 flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activePage.processedDataUrl || activePage.sourceUrl}
                alt="Scanned preview"
                className="max-h-[480px] rounded-xl object-contain shadow-2xl border border-white/15"
              />
            </div>
          )}

          {/* Crop, Filter & Export Controls */}
          {activePage && (
            <div className="lg:col-span-4 rounded-2xl bg-[#140E11] border border-white/10 p-4 space-y-4">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#9E8E93] mb-2 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#FB7185]" />
                  Scan Enhancement Filter
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "magic", label: "Magic Document" },
                      { id: "bw", label: "Crisp B&W Scan" },
                      { id: "grayscale", label: "Grayscale" },
                      { id: "original", label: "Original Color" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => updateActivePage({ filter: f.id })}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-all ${
                        activePage.filter === f.id
                          ? "bg-[#DC2626] border-[#DC2626] text-white"
                          : "bg-white/5 border-white/10 text-[#E2D4D6]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between text-[#E2D4D6] mb-1">
                    <span>Brightness</span>
                    <span>{activePage.brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    value={activePage.brightness}
                    onChange={(e) => updateActivePage({ brightness: Number(e.target.value) })}
                    className="w-full accent-[#DC2626]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[#E2D4D6] mb-1">
                    <span>Contrast</span>
                    <span>{activePage.contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-40}
                    max={60}
                    value={activePage.contrast}
                    onChange={(e) => updateActivePage({ contrast: Number(e.target.value) })}
                    className="w-full accent-[#DC2626]"
                  />
                </div>
              </div>

              {/* Manual Edge Crop */}
              <div className="space-y-2 text-xs pt-2 border-t border-white/10">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-[#9E8E93]">
                    Edge Crop (%)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateActivePage({ rotation: (activePage.rotation + 90) % 360 })
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#FB7185] hover:text-white"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Rotate 90°
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-[#9E8E93]">
                    Top ({activePage.cropTop}%)
                    <input
                      type="range"
                      min={0}
                      max={35}
                      value={activePage.cropTop}
                      onChange={(e) => updateActivePage({ cropTop: Number(e.target.value) })}
                      className="w-full accent-[#DC2626]"
                    />
                  </label>
                  <label className="text-[11px] text-[#9E8E93]">
                    Bottom ({activePage.cropBottom}%)
                    <input
                      type="range"
                      min={0}
                      max={35}
                      value={activePage.cropBottom}
                      onChange={(e) => updateActivePage({ cropBottom: Number(e.target.value) })}
                      className="w-full accent-[#DC2626]"
                    />
                  </label>
                  <label className="text-[11px] text-[#9E8E93]">
                    Left ({activePage.cropLeft}%)
                    <input
                      type="range"
                      min={0}
                      max={35}
                      value={activePage.cropLeft}
                      onChange={(e) => updateActivePage({ cropLeft: Number(e.target.value) })}
                      className="w-full accent-[#DC2626]"
                    />
                  </label>
                  <label className="text-[11px] text-[#9E8E93]">
                    Right ({activePage.cropRight}%)
                    <input
                      type="range"
                      min={0}
                      max={35}
                      value={activePage.cropRight}
                      onChange={(e) => updateActivePage({ cropRight: Number(e.target.value) })}
                      className="w-full accent-[#DC2626]"
                    />
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={isExporting}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(220,38,38,0.4)] hover:opacity-95 disabled:opacity-50"
              >
                {isExporting ? (
                  <span>Generating PDF...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Save as Scanned PDF</span>
                    <Download className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
