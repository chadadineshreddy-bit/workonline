"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  FileText,
  FileSpreadsheet,
  Presentation,
  File as FileIcon,
  Star,
  Trash2,
  Download,
  UploadCloud,
  Search,
  Lock,
  Unlock,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Moon,
  Sun,
  Printer,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  X,
  FolderOpen,
  LayoutGrid,
  ScrollText,
} from "lucide-react";
import { importDocxFile } from "@/lib/docx/docx-import";
import { parseXlsxFile, parsePptxFile, ParsedExcelSheet, ParsedPptxSlide } from "@/lib/office/office-reader";
import { triggerBlobDownload } from "@/lib/pdf/pdf-utils";
import { formatBytes } from "@/lib/utils";

type DocKind = "pdf" | "word" | "excel" | "ppt" | "text" | "image";

interface StoredDocRecord {
  id: string;
  name: string;
  kind: DocKind;
  mimeType: string;
  size: number;
  starred: boolean;
  updatedAt: number;
  lastViewed: number;
  buffer: ArrayBuffer;
}

const DB_NAME = "workonline_library_v1";
const STORE_NAME = "documents";

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllStoredDocs(): Promise<StoredDocRecord[]> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result || []) as StoredDocRecord[]);
    req.onerror = () => reject(req.error);
  });
}

async function putStoredDoc(doc: StoredDocRecord): Promise<void> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(doc);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function removeStoredDoc(id: string): Promise<void> {
  const db = await openLibraryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function detectKind(fileName: string): DocKind {
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx" || ext === "doc" || ext === "rtf") return "word";
  if (ext === "xlsx" || ext === "xls" || ext === "csv") return "excel";
  if (ext === "pptx" || ext === "ppt") return "ppt";
  if (["png", "jpg", "jpeg", "webp", "bmp", "gif"].includes(ext)) return "image";
  return "text";
}

function parseCsvRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .slice(0, 500)
    .map((line) => {
      const cells: string[] = [];
      let cur = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === "," && !inQuotes) {
          cells.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      cells.push(cur.trim());
      return cells;
    });
}

export function AllDocumentReaderTool() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [docs, setDocs] = useState<StoredDocRecord[]>([]);
  const [filterKind, setFilterKind] = useState<"all" | "starred" | DocKind>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeDoc, setActiveDoc] = useState<StoredDocRecord | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // PDF reader states
  const [pdfProxy, setPdfProxy] = useState<any>(null);
  const [pdfNumPages, setPdfNumPages] = useState(0);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfZoom, setPdfZoom] = useState(1.15);
  const [pdfRotation, setPdfRotation] = useState(0);
  const [pdfDarkMode, setPdfDarkMode] = useState(false);
  const [pdfScrollMode, setPdfScrollMode] = useState<"single" | "continuous">("single");
  const [pdfThumbs, setPdfThumbs] = useState<{ page: number; dataUrl: string }[]>([]);
  const [showThumbSidebar, setShowThumbSidebar] = useState(true);
  const [pdfNeedsPassword, setPdfNeedsPassword] = useState(false);
  const [pdfPasswordInput, setPdfPasswordInput] = useState("");
  const [pdfPasswordError, setPdfPasswordError] = useState<string | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement>(null);
  const continuousContainerRef = useRef<HTMLDivElement>(null);

  // Non-PDF viewer states
  const [wordHtml, setWordHtml] = useState<string>("");
  const [excelSheets, setExcelSheets] = useState<ParsedExcelSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [sheetSearch, setSheetSearch] = useState("");
  const [pptSlides, setPptSlides] = useState<ParsedPptxSlide[]>([]);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [plainText, setPlainText] = useState("");
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);

  // Load saved files from IndexedDB on mount
  useEffect(() => {
    getAllStoredDocs()
      .then((items) => {
        items.sort((a, b) => b.lastViewed - a.lastViewed);
        setDocs(items);
      })
      .catch(() => {
        // IndexedDB blocked or unavailable
      });
  }, []);

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const imported: StoredDocRecord[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const buffer = await f.arrayBuffer();
      const record: StoredDocRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: f.name,
        kind: detectKind(f.name),
        mimeType: f.type || "application/octet-stream",
        size: f.size,
        starred: false,
        updatedAt: f.lastModified || Date.now(),
        lastViewed: Date.now(),
        buffer,
      };
      await putStoredDoc(record).catch(() => {});
      imported.push(record);
    }

    setDocs((prev) => {
      const merged = [...imported, ...prev].sort((a, b) => b.lastViewed - a.lastViewed);
      return merged;
    });

    if (imported[0]) {
      openDocument(imported[0]);
    }
  };

  const renderPdfPageToCanvas = async (proxy: any, pageNum: number, scale: number, rot: number) => {
    const canvas = pdfCanvasRef.current;
    if (!proxy || !canvas) return;
    try {
      const page = await proxy.getPage(pageNum);
      const viewport = page.getViewport({ scale, rotation: rot });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      await page.render({ canvasContext: ctx, viewport }).promise;
    } catch {
      // Ignore canceled render during fast zoom/turn
    }
  };

  const renderContinuousPages = async (proxy: any, numPages: number, scale: number, rot: number) => {
    const container = continuousContainerRef.current;
    if (!proxy || !container) return;
    container.innerHTML = "";
    const limit = Math.min(numPages, 40);
    for (let p = 1; p <= limit; p++) {
      const page = await proxy.getPage(p);
      const viewport = page.getViewport({ scale, rotation: rot });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.className = "max-w-full h-auto rounded shadow-lg bg-white mb-4 mx-auto";
      const ctx = canvas.getContext("2d");
      if (ctx) {
        container.appendChild(canvas);
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
    }
  };

  const loadPdfWithOptionalPassword = async (record: StoredDocRecord, password?: string) => {
    setViewerError(null);
    setPdfPasswordError(null);
    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const dataCopy = new Uint8Array(record.buffer.slice(0));
    try {
      const loadingTask = pdfjsLib.getDocument({
        data: dataCopy,
        password: password || undefined,
      });
      const proxy = await loadingTask.promise;
      setPdfNeedsPassword(false);
      setPdfProxy(proxy);
      setPdfNumPages(proxy.numPages);
      setPdfPage(1);
      setPdfRotation(0);

      // Build quick thumbnails (first 16 pages to keep UI instant)
      const thumbs: { page: number; dataUrl: string }[] = [];
      const thumbLimit = Math.min(proxy.numPages, 16);
      for (let i = 1; i <= thumbLimit; i++) {
        const page = await proxy.getPage(i);
        const vp = page.getViewport({ scale: 0.25 });
        const c = document.createElement("canvas");
        c.width = vp.width;
        c.height = vp.height;
        const ctx = c.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          thumbs.push({ page: i, dataUrl: c.toDataURL("image/jpeg", 0.7) });
        }
      }
      setPdfThumbs(thumbs);
      setTimeout(() => renderPdfPageToCanvas(proxy, 1, pdfZoom, 0), 50);
    } catch (err: any) {
      if (err?.name === "PasswordException" || String(err?.message).toLowerCase().includes("password")) {
        setPdfNeedsPassword(true);
        if (password) {
          setPdfPasswordError("Incorrect password. Please try again.");
        }
      } else {
        setViewerError(err?.message || "Failed to open PDF file.");
      }
    }
  };

  const openDocument = async (record: StoredDocRecord) => {
    setIsLoadingDoc(true);
    setViewerError(null);
    setPdfProxy(null);
    setPdfThumbs([]);
    setPdfNeedsPassword(false);
    setWordHtml("");
    setExcelSheets([]);
    setPptSlides([]);
    setPlainText("");
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImagePreviewUrl(null);

    const updatedRecord = { ...record, lastViewed: Date.now() };
    setActiveDoc(updatedRecord);
    putStoredDoc(updatedRecord).catch(() => {});
    setDocs((prev) => prev.map((d) => (d.id === record.id ? updatedRecord : d)));

    try {
      const blob = new Blob([record.buffer], { type: record.mimeType });
      if (record.kind === "pdf") {
        await loadPdfWithOptionalPassword(record);
      } else if (record.kind === "word") {
        const lower = record.name.toLowerCase();
        if (lower.endsWith(".docx")) {
          const f = new File([blob], record.name, { type: record.mimeType });
          const res = await importDocxFile(f);
          if (!res.success) throw new Error(res.error || "Unable to open Word file.");
          setWordHtml(res.html);
        } else {
          const text = await blob.text();
          setWordHtml(`<pre style="white-space:pre-wrap;font-family:inherit;">${text.replace(/</g, "&lt;")}</pre>`);
        }
      } else if (record.kind === "excel") {
        if (record.name.toLowerCase().endsWith(".csv")) {
          const text = await blob.text();
          setExcelSheets([{ name: record.name, rows: parseCsvRows(text) }]);
        } else {
          const sheets = await parseXlsxFile(blob);
          setExcelSheets(sheets.length > 0 ? sheets : [{ name: "Sheet 1", rows: [["Empty workbook"]] }]);
        }
        setActiveSheetIdx(0);
      } else if (record.kind === "ppt") {
        const slides = await parsePptxFile(blob);
        setPptSlides(slides);
        setActiveSlideIdx(0);
      } else if (record.kind === "image") {
        setImagePreviewUrl(URL.createObjectURL(blob));
      } else {
        const txt = await blob.text();
        setPlainText(txt);
      }
    } catch (err: any) {
      setViewerError(err?.message || "Unable to preview this file format.");
    } finally {
      setIsLoadingDoc(false);
    }
  };

  useEffect(() => {
    if (!pdfProxy) return;
    if (pdfScrollMode === "single") {
      renderPdfPageToCanvas(pdfProxy, pdfPage, pdfZoom, pdfRotation);
    } else {
      renderContinuousPages(pdfProxy, pdfNumPages, pdfZoom, pdfRotation);
    }
  }, [pdfProxy, pdfPage, pdfZoom, pdfRotation, pdfScrollMode, pdfNumPages]);

  const filteredDocs = useMemo(() => {
    return docs.filter((d) => {
      if (filterKind === "starred" && !d.starred) return false;
      if (filterKind !== "all" && filterKind !== "starred" && d.kind !== filterKind) return false;
      if (searchQuery.trim() && !d.name.toLowerCase().includes(searchQuery.toLowerCase().trim())) {
        return false;
      }
      return true;
    });
  }, [docs, filterKind, searchQuery]);

  const toggleStar = (doc: StoredDocRecord) => {
    const next = { ...doc, starred: !doc.starred };
    putStoredDoc(next).catch(() => {});
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? next : d)));
    if (activeDoc?.id === doc.id) setActiveDoc(next);
  };

  const commitRename = (doc: StoredDocRecord) => {
    const clean = renameValue.trim();
    if (!clean) {
      setRenamingId(null);
      return;
    }
    const next = { ...doc, name: clean };
    putStoredDoc(next).catch(() => {});
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? next : d)));
    if (activeDoc?.id === doc.id) setActiveDoc(next);
    setRenamingId(null);
  };

  const deleteDoc = (id: string) => {
    removeStoredDoc(id).catch(() => {});
    setDocs((prev) => prev.filter((d) => d.id !== id));
    if (activeDoc?.id === id) setActiveDoc(null);
  };

  const getKindIcon = (kind: DocKind) => {
    switch (kind) {
      case "pdf":
        return <FileText className="w-4 h-4 text-[#FB7185]" />;
      case "word":
        return <FileText className="w-4 h-4 text-sky-400" />;
      case "excel":
        return <FileSpreadsheet className="w-4 h-4 text-emerald-400" />;
      case "ppt":
        return <Presentation className="w-4 h-4 text-amber-400" />;
      default:
        return <FileIcon className="w-4 h-4 text-[#E2D4D6]" />;
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Upload & File Filter Bar */}
      <div className="rounded-2xl bg-[#140E11] border border-white/10 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.pptx,.ppt,.txt,.md,.png,.jpg,.jpeg,.webp"
            onChange={(e) => handleImportFiles(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-bold shadow-[0_0_18px_rgba(220,38,38,0.35)] hover:opacity-95"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Open Files (PDF / Word / Excel / PPT / TXT)</span>
          </button>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "starred", label: "Starred" },
                { id: "pdf", label: "PDF" },
                { id: "word", label: "Word" },
                { id: "excel", label: "Excel" },
                { id: "ppt", label: "PPT" },
                { id: "text", label: "TXT" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterKind(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                  filterKind === tab.id
                    ? "bg-[#DC2626] text-white"
                    : "bg-white/5 text-[#9E8E93] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-64">
          <Search className="w-3.5 h-3.5 text-[#9E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved files..."
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder-[#9E8E93] outline-none focus:border-[#DC2626]"
          />
        </div>
      </div>

      {/* Main Split: File Manager Library + Active Document Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left File Manager List */}
        <div className={`${activeDoc ? "lg:col-span-4" : "lg:col-span-12"} rounded-2xl bg-[#140E11] border border-white/10 p-4 space-y-3`}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#FB7185]" />
              Offline Document Library ({filteredDocs.length})
            </span>
            <span className="text-[11px] text-[#9E8E93]">Stored locally on device</span>
          </div>

          {filteredDocs.length === 0 ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-xl border border-dashed border-white/15 py-10 px-4 text-center space-y-2 hover:border-[#DC2626]/40"
            >
              <p className="text-sm font-bold text-white">No files in this view yet</p>
              <p className="text-xs text-[#9E8E93]">
                Tap &quot;Open Files&quot; to read any PDF (even password-protected), Word (.docx), Excel (.xlsx / .csv), PowerPoint (.pptx), or TXT document completely offline.
              </p>
            </div>
          ) : (
            <div className={`grid gap-2 max-h-[540px] overflow-y-auto ${activeDoc ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"}`}>
              {filteredDocs.map((doc) => {
                const isSelected = activeDoc?.id === doc.id;
                return (
                  <div
                    key={doc.id}
                    className={`p-3 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                      isSelected
                        ? "bg-red-500/15 border-[#DC2626]"
                        : "bg-white/[0.03] border-white/10 hover:bg-white/[0.06]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openDocument(doc)}
                      className="flex items-start gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <div className="w-8 h-8 rounded-lg bg-black/50 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                        {getKindIcon(doc.kind)}
                      </div>
                      <div className="min-w-0 flex-1">
                        {renamingId === doc.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameValue}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => commitRename(doc)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename(doc);
                            }}
                            className="w-full bg-black/60 border border-[#DC2626] rounded px-1.5 py-0.5 text-xs text-white outline-none"
                          />
                        ) : (
                          <p className="text-xs font-bold text-white truncate">{doc.name}</p>
                        )}
                        <p className="text-[10px] text-[#9E8E93] mt-0.5">
                          {doc.kind.toUpperCase()} • {formatBytes(doc.size)} •{" "}
                          {new Date(doc.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleStar(doc)}
                        title={doc.starred ? "Remove favorite" : "Star file"}
                        className="p-1.5 rounded-lg hover:bg-white/10"
                      >
                        <Star className={`w-3.5 h-3.5 ${doc.starred ? "fill-amber-400 text-amber-400" : "text-[#9E8E93]"}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(doc.id);
                          setRenameValue(doc.name);
                        }}
                        title="Rename"
                        className="p-1.5 rounded-lg hover:bg-white/10 text-[#9E8E93] hover:text-white"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerBlobDownload(new Blob([doc.buffer], { type: doc.mimeType }), doc.name)}
                        title="Download / Share"
                        className="p-1.5 rounded-lg hover:bg-white/10 text-[#9E8E93] hover:text-white"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDoc(doc.id)}
                        title="Delete"
                        className="p-1.5 rounded-lg hover:bg-white/10 text-[#9E8E93] hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Universal Viewer */}
        {activeDoc && (
          <div className="lg:col-span-8 rounded-2xl bg-[#140E11] border border-white/10 overflow-hidden flex flex-col">
            {/* Viewer Header Toolbar */}
            <div className="px-4 py-2.5 bg-black/50 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {getKindIcon(activeDoc.kind)}
                <span className="font-bold text-white truncate max-w-[200px] sm:max-w-xs">{activeDoc.name}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {activeDoc.kind === "pdf" && pdfProxy && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowThumbSidebar((v) => !v)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold ${
                        showThumbSidebar ? "bg-red-500/20 border-[#DC2626] text-white" : "bg-white/5 border-white/15 text-[#E2D4D6]"
                      }`}
                      title="Toggle page thumbnails"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfScrollMode((m) => (m === "single" ? "continuous" : "single"))}
                      className="px-2 py-1.5 rounded-lg bg-white/5 border border-white/15 text-[#E2D4D6] hover:text-white inline-flex items-center gap-1 text-[11px] font-bold"
                      title="Switch Continuous / Page View"
                    >
                      <ScrollText className="w-3.5 h-3.5" />
                      <span>{pdfScrollMode === "single" ? "Page" : "Continuous"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-bold text-[#E2D4D6] w-10 text-center">{Math.round(pdfZoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setPdfZoom((z) => Math.min(2.4, +(z + 0.15).toFixed(2)))}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfRotation((r) => (r + 90) % 360)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white"
                      title="Rotate 90 degrees"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfDarkMode((d) => !d)}
                      className={`p-1.5 rounded-lg ${pdfDarkMode ? "bg-amber-500/20 text-amber-300" : "bg-white/5 text-white"}`}
                      title="Toggle Dark Reading Mode"
                    >
                      {pdfDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-white"
                  title="Print Document"
                >
                  <Printer className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDoc(null)}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-red-600/40 text-white"
                  title="Close Reader"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Reader Content Body */}
            <div className="p-4 min-h-[480px] max-h-[680px] overflow-auto bg-[#090608]">
              {isLoadingDoc && (
                <div className="py-20 text-center text-xs text-[#9E8E93] font-semibold">
                  Opening document offline...
                </div>
              )}

              {viewerError && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-[#FB7185]">
                  {viewerError}
                </div>
              )}

              {/* Password-Protected PDF Unlock Prompt */}
              {pdfNeedsPassword && (
                <div className="max-w-sm mx-auto my-12 p-6 rounded-2xl bg-[#140E11] border border-white/15 text-center space-y-4">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 text-[#FB7185] flex items-center justify-center">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Password-Protected PDF</h4>
                    <p className="text-xs text-[#9E8E93] mt-1">
                      Enter the document password to unlock and read offline.
                    </p>
                  </div>
                  <input
                    type="password"
                    value={pdfPasswordInput}
                    onChange={(e) => setPdfPasswordInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && activeDoc) {
                        loadPdfWithOptionalPassword(activeDoc, pdfPasswordInput);
                      }
                    }}
                    placeholder="Enter PDF password..."
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white outline-none focus:border-[#DC2626]"
                  />
                  {pdfPasswordError && <p className="text-xs text-red-400">{pdfPasswordError}</p>}
                  <button
                    type="button"
                    onClick={() => activeDoc && loadPdfWithOptionalPassword(activeDoc, pdfPasswordInput)}
                    className="w-full py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock &amp; Read PDF</span>
                  </button>
                </div>
              )}

              {/* PDF Viewer */}
              {activeDoc.kind === "pdf" && pdfProxy && !pdfNeedsPassword && (
                <div className="flex gap-4">
                  {showThumbSidebar && pdfThumbs.length > 0 && (
                    <div className="hidden sm:flex flex-col gap-2 w-24 shrink-0 max-h-[600px] overflow-y-auto pr-1">
                      {pdfThumbs.map((t) => (
                        <button
                          key={t.page}
                          type="button"
                          onClick={() => {
                            setPdfScrollMode("single");
                            setPdfPage(t.page);
                          }}
                          className={`p-1 rounded-lg border transition-all ${
                            pdfPage === t.page
                              ? "border-[#DC2626] bg-red-500/20"
                              : "border-white/10 bg-white/5 hover:border-white/30"
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={t.dataUrl} alt={`Page ${t.page}`} className="w-full rounded" />
                          <span className="block text-[10px] font-bold text-[#E2D4D6] mt-1">P.{t.page}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex-1 flex flex-col items-center space-y-3 min-w-0">
                    {pdfScrollMode === "single" ? (
                      <>
                        <div className="flex items-center gap-3 text-xs text-white bg-black/60 border border-white/10 px-3 py-1.5 rounded-full">
                          <button
                            type="button"
                            disabled={pdfPage <= 1}
                            onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                            className="disabled:opacity-30 hover:text-[#FB7185]"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="font-bold">
                            Page {pdfPage} / {pdfNumPages}
                          </span>
                          <button
                            type="button"
                            disabled={pdfPage >= pdfNumPages}
                            onClick={() => setPdfPage((p) => Math.min(pdfNumPages, p + 1))}
                            className="disabled:opacity-30 hover:text-[#FB7185]"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="overflow-auto max-w-full">
                          <canvas
                            ref={pdfCanvasRef}
                            style={pdfDarkMode ? { filter: "invert(0.92) hue-rotate(180deg)" } : undefined}
                            className="max-w-full h-auto rounded-lg shadow-2xl bg-white"
                          />
                        </div>
                      </>
                    ) : (
                      <div
                        ref={continuousContainerRef}
                        style={pdfDarkMode ? { filter: "invert(0.92) hue-rotate(180deg)" } : undefined}
                        className="w-full flex flex-col items-center"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Word Reader */}
              {activeDoc.kind === "word" && wordHtml && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <Link
                      href="/documents/editor"
                      onClick={() => {
                        localStorage.setItem("docuflow_document_html", wordHtml);
                        localStorage.setItem("docuflow_document_title", activeDoc.name.replace(/\.[^/.]+$/, ""));
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-bold hover:opacity-95"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Open &amp; Edit in Word Studio</span>
                    </Link>
                  </div>
                  <div
                    className="bg-white text-slate-900 rounded-xl p-6 sm:p-8 shadow-xl prose max-w-none text-sm"
                    dangerouslySetInnerHTML={{ __html: wordHtml }}
                  />
                </div>
              )}

              {/* Excel / CSV Reader */}
              {activeDoc.kind === "excel" && excelSheets.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {excelSheets.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveSheetIdx(idx)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            activeSheetIdx === idx
                              ? "bg-[#DC2626] text-white"
                              : "bg-white/5 text-[#9E8E93] hover:text-white"
                          }`}
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={sheetSearch}
                      onChange={(e) => setSheetSearch(e.target.value)}
                      placeholder="Filter cells..."
                      className="px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white outline-none"
                    />
                  </div>
                  <div className="overflow-auto rounded-xl border border-white/15 bg-[#120D10] max-h-[540px]">
                    <table className="w-full text-xs text-left border-collapse">
                      <tbody>
                        {excelSheets[activeSheetIdx]?.rows
                          .filter((row) =>
                            !sheetSearch.trim() ||
                            row.some((c) => c.toLowerCase().includes(sheetSearch.toLowerCase().trim()))
                          )
                          .map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className={rIdx === 0 ? "bg-red-500/15 font-bold text-white" : "border-t border-white/10 text-[#E2D4D6]"}
                            >
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-3 py-2 border-r border-white/10 whitespace-nowrap">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* PowerPoint Reader */}
              {activeDoc.kind === "ppt" && pptSlides.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-white">
                    <button
                      type="button"
                      disabled={activeSlideIdx <= 0}
                      onClick={() => setActiveSlideIdx((i) => Math.max(0, i - 1))}
                      className="px-3 py-1.5 rounded-lg bg-white/10 disabled:opacity-40 font-bold"
                    >
                      Prev Slide
                    </button>
                    <span className="font-bold">
                      Slide {activeSlideIdx + 1} of {pptSlides.length}
                    </span>
                    <button
                      type="button"
                      disabled={activeSlideIdx >= pptSlides.length - 1}
                      onClick={() => setActiveSlideIdx((i) => Math.min(pptSlides.length - 1, i + 1))}
                      className="px-3 py-1.5 rounded-lg bg-white/10 disabled:opacity-40 font-bold"
                    >
                      Next Slide
                    </button>
                  </div>
                  {pptSlides[activeSlideIdx] && (
                    <div className="aspect-video rounded-2xl bg-[#181014] border border-white/15 p-6 sm:p-10 flex flex-col justify-center space-y-4 shadow-2xl">
                      <h3 className="text-xl sm:text-2xl font-extrabold text-white">
                        {pptSlides[activeSlideIdx].title}
                      </h3>
                      {pptSlides[activeSlideIdx].lines.length > 0 && (
                        <ul className="space-y-2 text-xs sm:text-sm text-[#E2D4D6] list-disc pl-5">
                          {pptSlides[activeSlideIdx].lines.map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      )}
                      {pptSlides[activeSlideIdx].images.length > 0 && (
                        <div className="flex flex-wrap gap-3 pt-2">
                          {pptSlides[activeSlideIdx].images.map((src, i) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={i} src={src} alt="Slide visual" className="max-h-40 rounded-lg object-contain" />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Image Viewer */}
              {activeDoc.kind === "image" && imagePreviewUrl && (
                <div className="flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imagePreviewUrl} alt={activeDoc.name} className="max-h-[580px] rounded-xl object-contain" />
                </div>
              )}

              {/* Plain Text / Markdown Viewer */}
              {activeDoc.kind === "text" && (
                <div className="rounded-xl bg-[#120D10] border border-white/10 p-5 text-xs sm:text-sm text-[#E2D4D6] whitespace-pre-wrap font-mono leading-relaxed">
                  {plainText || "Empty text file."}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
