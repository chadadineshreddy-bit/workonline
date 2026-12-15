"use client";

import React, { useRef, useState } from "react";
import { UploadCloud, Download, RefreshCw, Image as ImageIcon, AlertCircle } from "lucide-react";
import { getSafeFileName, triggerBlobDownload } from "@/lib/pdf/pdf-utils";
import { formatBytes } from "@/lib/utils";

type TargetFormat = "png" | "jpeg" | "webp";

export function ImageConverterTool() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [targetFormat, setTargetFormat] = useState<TargetFormat>("png");
  const [quality, setQuality] = useState(92);
  const [scalePercent, setScalePercent] = useState(100);
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [converted, setConverted] = useState<{
    blob: Blob;
    url: string;
    name: string;
    size: number;
    w: number;
    h: number;
  } | null>(null);

  const handleSelectFile = (selected: File | null) => {
    setError(null);
    setConverted(null);
    if (!selected) return;
    if (!selected.type.startsWith("image/")) {
      setError("Please select a valid image file (PNG, JPG, WebP, BMP, GIF, SVG).");
      return;
    }

    const url = URL.createObjectURL(selected);
    const img = new Image();
    img.onload = () => {
      setDimensions({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = url;
    setFile(selected);
    setPreviewUrl(url);
  };

  const handleConvert = async () => {
    if (!file || !previewUrl) return;
    setIsConverting(true);
    setError(null);

    try {
      const img = new Image();
      img.src = previewUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not decode source image."));
      });

      const outW = Math.max(1, Math.round((img.naturalWidth * scalePercent) / 100));
      const outH = Math.max(1, Math.round((img.naturalHeight * scalePercent) / 100));
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable.");

      // Fill white background for JPEG since it does not support alpha transparency
      if (targetFormat === "jpeg") {
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, outW, outH);
      }

      ctx.drawImage(img, 0, 0, outW, outH);

      const mimeType =
        targetFormat === "jpeg"
          ? "image/jpeg"
          : targetFormat === "webp"
          ? "image/webp"
          : "image/png";

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error("Browser failed to encode target format."));
          },
          mimeType,
          targetFormat === "png" ? undefined : quality / 100
        );
      });

      const ext = targetFormat === "jpeg" ? ".jpg" : `.${targetFormat}`;
      const outputName = getSafeFileName(file.name, ext);
      const url = URL.createObjectURL(blob);

      setConverted({
        blob,
        url,
        name: outputName,
        size: blob.size,
        w: outW,
        h: outH,
      });

      triggerBlobDownload(blob, outputName);
    } catch (err: any) {
      setError(err?.message || "Image conversion failed.");
    } finally {
      setIsConverting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div
        onClick={() => fileInputRef.current?.click()}
        className="cursor-pointer rounded-3xl border-2 border-dashed border-white/15 hover:border-[#DC2626]/50 bg-white/[0.03] p-8 sm:p-10 text-center transition-all"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
          className="hidden"
        />
        <div className="w-12 h-12 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 text-[#FB7185] flex items-center justify-center mb-3">
          <UploadCloud className="w-6 h-6" />
        </div>
        <h3 className="text-base sm:text-lg font-bold text-white">
          {file ? file.name : "Tap to choose an image to convert"}
        </h3>
        <p className="text-xs text-[#9E8E93] mt-1">
          Convert JPG, PNG, WebP, BMP, GIF, and SVG offline at native resolution.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs font-medium text-[#FB7185]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {file && previewUrl && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex flex-col items-center justify-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={converted?.url || previewUrl}
              alt="Preview"
              className="max-h-60 rounded-xl object-contain bg-black/40 border border-white/10"
            />
            <div className="text-xs text-[#9E8E93] flex items-center gap-3">
              <span className="flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5 text-[#FB7185]" />
                {dimensions ? `${dimensions.w} × ${dimensions.h} px` : "Loaded"}
              </span>
              <span>•</span>
              <span>{formatBytes(file.size)}</span>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-white/[0.04] border border-white/10 p-5 space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#9E8E93] mb-2">
                Output Format
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["png", "jpeg", "webp"] as TargetFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setTargetFormat(fmt)}
                    className={`py-2.5 rounded-xl font-bold text-xs uppercase border transition-all ${
                      targetFormat === fmt
                        ? "bg-[#DC2626] border-[#DC2626] text-white shadow-sm"
                        : "bg-white/5 border-white/10 text-[#E2D4D6] hover:bg-white/10"
                    }`}
                  >
                    {fmt === "jpeg" ? "JPG / JPEG" : fmt}
                  </button>
                ))}
              </div>
            </div>

            {targetFormat !== "png" && (
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-semibold text-[#E2D4D6]">Quality</span>
                  <span className="font-bold text-white">{quality}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-[#DC2626]"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="font-semibold text-[#E2D4D6]">Scale / Resize</span>
                <span className="font-bold text-white">{scalePercent}%</span>
              </div>
              <div className="flex gap-2">
                {[100, 75, 50, 25].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setScalePercent(pct)}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold border ${
                      scalePercent === pct
                        ? "bg-red-500/20 border-[#DC2626] text-white"
                        : "bg-white/5 border-white/10 text-[#9E8E93]"
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={handleConvert}
                disabled={isConverting}
                className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold text-sm shadow-[0_0_20px_rgba(220,38,38,0.35)] hover:scale-[1.01] transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${isConverting ? "animate-spin" : ""}`} />
                <span>{isConverting ? "Converting..." : `Convert & Save .${targetFormat === "jpeg" ? "jpg" : targetFormat}`}</span>
              </button>

              {converted && (
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(converted.blob, converted.name)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
                >
                  <Download className="w-4 h-4" />
                  <span>Save Again ({formatBytes(converted.size)})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
