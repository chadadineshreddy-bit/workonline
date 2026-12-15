"use client";

import React, { useState } from "react";
import Link from "next/link";
import { FileText, ArrowRight, AlertCircle, Sparkles, FileEdit } from "lucide-react";
import { PdfDropzone } from "@/components/pdf/pdf-dropzone";
import { PdfResultCard } from "@/components/pdf/pdf-result-card";
import { convertPdfToWordHtml } from "@/lib/pdf/pdf-to-word";
import { exportHtmlToDocxBlob } from "@/lib/docx/docx-export";
import { getSafeFileName, triggerBlobDownload, validatePdfFile } from "@/lib/pdf/pdf-utils";

export function PdfToWordTool() {
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [result, setResult] = useState<{
    fileName: string;
    fileSize: number;
    originalSize: number;
    downloadUrl: string;
  } | null>(null);

  const handleFilesSelected = async (selectedFiles: File[]) => {
    setError(null);
    setResult(null);
    setPreviewHtml(null);
    if (selectedFiles.length === 0) return;

    const file = selectedFiles[0];
    const validation = await validatePdfFile(file);
    if (!validation.valid) {
      setError(validation.error || "Invalid PDF file.");
      return;
    }
    setFiles([file]);
  };

  const handleConvert = async () => {
    if (files.length === 0) return;
    const file = files[0];
    setIsProcessing(true);
    setError(null);

    try {
      const parsed = await convertPdfToWordHtml(file);
      if (!parsed.success || !parsed.html) {
        throw new Error(parsed.error || "Failed to extract text from PDF.");
      }

      const docxBlob = await exportHtmlToDocxBlob(parsed.html, parsed.title);
      const url = URL.createObjectURL(docxBlob);
      const outputName = getSafeFileName(file.name, ".docx");

      setPageCount(parsed.pageCount);
      setPreviewHtml(parsed.html);
      setResult({
        fileName: outputName,
        fileSize: docxBlob.size,
        originalSize: file.size,
        downloadUrl: url,
      });

      triggerBlobDownload(docxBlob, outputName);
    } catch (err: any) {
      setError(err?.message || "Conversion failed. Please try another PDF.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    if (result?.downloadUrl) URL.revokeObjectURL(result.downloadUrl);
    setFiles([]);
    setResult(null);
    setPreviewHtml(null);
    setError(null);
  };

  const openInWordEditor = () => {
    if (!previewHtml || files.length === 0) return;
    localStorage.setItem("docuflow_document_html", previewHtml);
    localStorage.setItem(
      "docuflow_document_title",
      files[0].name.replace(/\.pdf$/i, "")
    );
  };

  if (result) {
    return (
      <div className="space-y-6">
        <PdfResultCard
          title="PDF Converted to Editable Word (.docx)"
          message={`Extracted ${pageCount} page${pageCount === 1 ? "" : "s"} offline into a clean .docx document.`}
          fileName={result.fileName}
          fileSize={result.fileSize}
          originalSize={result.originalSize}
          downloadUrl={result.downloadUrl}
          onReset={handleReset}
          actionLabel="Download .DOCX"
        />

        {previewHtml && (
          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-white">Extracted Document Preview</h4>
                <p className="text-xs text-[#9E8E93]">Open directly inside the mobile-friendly Word Editor to continue formatting.</p>
              </div>
              <Link
                href="/documents/editor"
                onClick={openInWordEditor}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-bold hover:opacity-95 shadow-sm"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>Edit in Word Studio</span>
              </Link>
            </div>
            <div
              className="max-h-72 overflow-y-auto rounded-xl bg-white text-slate-900 p-4 text-xs prose max-w-none"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PdfDropzone
        onFilesSelected={handleFilesSelected}
        multiple={false}
        acceptTypes=".pdf"
        title="Drop your PDF to convert to Word (.docx)"
        description="100% offline extraction — no server upload"
      />

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-3 text-xs font-medium text-[#FB7185]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {files.length > 0 && (
        <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 text-[#FB7185] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white truncate max-w-xs">{files[0].name}</p>
              <p className="text-xs text-[#9E8E93]">Ready to extract headings &amp; paragraphs to OOXML .docx</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConvert}
            disabled={isProcessing}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white font-bold text-sm shadow-[0_0_20px_rgba(220,38,38,0.4)] hover:scale-[1.01] transition-all disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isProcessing ? "Converting..." : "Convert to Word (.docx)"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
