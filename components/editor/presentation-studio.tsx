"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Plus,
  Copy,
  Trash2,
  Play,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  Home,
  Presentation,
  X,
  Palette,
  Layout,
  Check,
} from "lucide-react";
import {
  PresentationSlide,
  SlideLayoutType,
  exportSlidesToPptxBlob,
} from "@/lib/pptx/pptx-export";
import { triggerBlobDownload } from "@/lib/pdf/pdf-utils";

const STORAGE_KEY = "workonline_presentation_deck_v1";

const SLIDE_THEMES = [
  { id: "obsidian", name: "Obsidian Crimson", bg: "#070405", text: "#FFFFFF", accent: "#DC2626" },
  { id: "light", name: "Classic White", bg: "#FFFFFF", text: "#0F172A", accent: "#DC2626" },
  { id: "navy", name: "Midnight Sapphire", bg: "#0F172A", text: "#F8FAFC", accent: "#38BDF8" },
  { id: "ivory", name: "Executive Ivory", bg: "#FAF7F2", text: "#1E293B", accent: "#B91C1C" },
];

const INITIAL_SLIDES: PresentationSlide[] = [
  {
    id: "slide-1",
    layout: "title",
    title: "WorkOnline Presentation Deck",
    subtitle: "Created 100% Offline • Ready for PowerPoint (.pptx) & PDF",
    body: "",
    notes: "Welcome your audience and introduce the core theme of your presentation.",
    bgColor: "#070405",
    textColor: "#FFFFFF",
    accentColor: "#DC2626",
  },
  {
    id: "slide-2",
    layout: "title-content",
    title: "Key Objectives & Highlights",
    body: "• Clear visual storytelling across mobile and desktop\n• Direct inline editing with instant auto-save\n• Genuine Microsoft PowerPoint (.pptx) export\n• Fullscreen slideshow presenter mode",
    notes: "Walk through each bullet point clearly.",
    bgColor: "#070405",
    textColor: "#FFFFFF",
    accentColor: "#DC2626",
  },
  {
    id: "slide-3",
    layout: "two-column",
    title: "Comparison & Action Plan",
    body: "Phase 1 — Preparation\n• Gather key metrics\n• Structure slide flow\n• Insert high-res visuals",
    rightColumn: "Phase 2 — Delivery\n• Rehearse speaker notes\n• Present in fullscreen mode\n• Share .pptx or PDF",
    notes: "Contrast left and right columns.",
    bgColor: "#070405",
    textColor: "#FFFFFF",
    accentColor: "#DC2626",
  },
];

export function PresentationStudio() {
  const [deckTitle, setDeckTitle] = useState("WorkOnline Pitch Deck");
  const [slides, setSlides] = useState<PresentationSlide[]>(INITIAL_SLIDES);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPresenting, setIsPresenting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [showLayoutPicker, setShowLayoutPicker] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.title) setDeckTitle(parsed.title);
        if (Array.isArray(parsed.slides) && parsed.slides.length > 0) {
          setSlides(parsed.slides);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ title: deckTitle, slides }));
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1200);
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  }, [deckTitle, slides]);

  useEffect(() => {
    if (!isPresenting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setActiveIndex((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === "Escape") {
        setIsPresenting(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isPresenting, slides.length]);

  const currentSlide = slides[activeIndex] || slides[0];

  const updateCurrentSlide = (patch: Partial<PresentationSlide>) => {
    setSlides((prev) =>
      prev.map((s, idx) => (idx === activeIndex ? { ...s, ...patch } : s))
    );
  };

  const addSlide = (layout: SlideLayoutType = "title-content") => {
    const base = currentSlide || INITIAL_SLIDES[0];
    const newSlide: PresentationSlide = {
      id: `slide-${Date.now()}`,
      layout,
      title: layout === "blank" ? "" : "New Slide Title",
      subtitle: layout === "title" ? "Add a subtitle here" : "",
      body:
        layout === "title"
          ? ""
          : layout === "image-caption"
          ? "Describe this image or key takeaway here."
          : "• First key point\n• Second key point\n• Third key point",
      rightColumn: layout === "two-column" ? "• Right column point 1\n• Right column point 2" : "",
      notes: "",
      bgColor: base.bgColor,
      textColor: base.textColor,
      accentColor: base.accentColor,
    };
    const nextSlides = [...slides];
    nextSlides.splice(activeIndex + 1, 0, newSlide);
    setSlides(nextSlides);
    setActiveIndex(activeIndex + 1);
    setShowLayoutPicker(false);
  };

  const duplicateCurrentSlide = () => {
    const copy: PresentationSlide = { ...currentSlide, id: `slide-${Date.now()}` };
    const nextSlides = [...slides];
    nextSlides.splice(activeIndex + 1, 0, copy);
    setSlides(nextSlides);
    setActiveIndex(activeIndex + 1);
  };

  const deleteCurrentSlide = () => {
    if (slides.length <= 1) return;
    const nextSlides = slides.filter((_, i) => i !== activeIndex);
    setSlides(nextSlides);
    setActiveIndex(Math.max(0, Math.min(activeIndex, nextSlides.length - 1)));
  };

  const moveSlide = (dir: -1 | 1) => {
    const target = activeIndex + dir;
    if (target < 0 || target >= slides.length) return;
    const nextSlides = [...slides];
    const [item] = nextSlides.splice(activeIndex, 1);
    nextSlides.splice(target, 0, item);
    setSlides(nextSlides);
    setActiveIndex(target);
  };

  const applyThemeToAll = (theme: (typeof SLIDE_THEMES)[number]) => {
    setSlides((prev) =>
      prev.map((s) => ({
        ...s,
        bgColor: theme.bg,
        textColor: theme.text,
        accentColor: theme.accent,
      }))
    );
    setShowThemePicker(false);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (dataUrl) {
        updateCurrentSlide({
          imageDataUrl: dataUrl,
          layout: currentSlide.layout === "title" ? "image-caption" : currentSlide.layout,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleExportPptx = async () => {
    setIsExporting(true);
    try {
      const blob = await exportSlidesToPptxBlob(slides, deckTitle);
      const safeName = `${deckTitle.replace(/[^a-zA-Z0-9_-]/g, "_") || "presentation"}.pptx`;
      triggerBlobDownload(blob, safeName);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4 text-white pb-8">
      {/* Top Action Header */}
      <div className="rounded-2xl bg-[#100C0E] border border-white/10 p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Link
            href="/"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white shrink-0"
            title="Home"
          >
            <Home className="w-4 h-4 text-[#FB7185]" />
          </Link>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#DC2626] to-[#B91C1C] flex items-center justify-center shrink-0 shadow-md">
            <Presentation className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={deckTitle}
              onChange={(e) => setDeckTitle(e.target.value)}
              aria-label="Presentation title"
              className="w-full max-w-xs bg-transparent border-b border-transparent focus:border-[#DC2626] text-sm sm:text-base font-bold text-white outline-none truncate"
            />
            <div className="flex items-center gap-2 text-[11px] text-[#9E8E93]">
              <span>Slide {activeIndex + 1} of {slides.length}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <Check className="w-3 h-3" /> {savedNotice ? "Saving..." : "Saved Offline"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsPresenting(true)}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 text-emerald-400" />
            <span>Present</span>
          </button>

          <button
            type="button"
            onClick={handleExportPptx}
            disabled={isExporting}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] hover:to-[#DC2626] text-xs font-bold text-white inline-flex items-center gap-1.5 shadow-md disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? "Exporting..." : "Export .PPTX"}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:inline-flex px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Quick Slide Toolbar (Touch-Friendly) */}
      <div className="rounded-2xl bg-[#140E11] border border-white/10 p-2.5 flex items-center gap-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => addSlide("title-content")}
          className="px-3 py-2 rounded-xl bg-[#DC2626]/15 hover:bg-[#DC2626]/25 border border-[#DC2626]/30 text-xs font-bold text-[#FB7185] inline-flex items-center gap-1.5 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Slide</span>
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowLayoutPicker(!showLayoutPicker);
              setShowThemePicker(false);
            }}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Layout className="w-3.5 h-3.5 text-sky-400" />
            <span>Layout</span>
          </button>
          {showLayoutPicker && (
            <div className="absolute left-0 top-full mt-1.5 w-48 rounded-xl bg-[#171114] border border-white/15 shadow-2xl p-1.5 z-30 space-y-1">
              {(
                [
                  { id: "title", label: "Title Slide" },
                  { id: "title-content", label: "Title & Content" },
                  { id: "two-column", label: "Two Columns" },
                  { id: "image-caption", label: "Image & Caption" },
                  { id: "blank", label: "Blank Slide" },
                ] as { id: SlideLayoutType; label: string }[]
              ).map((lay) => (
                <button
                  key={lay.id}
                  type="button"
                  onClick={() => {
                    updateCurrentSlide({ layout: lay.id });
                    setShowLayoutPicker(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold ${
                    currentSlide.layout === lay.id
                      ? "bg-[#DC2626] text-white"
                      : "hover:bg-white/10 text-[#E2D4D6]"
                  }`}
                >
                  {lay.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowThemePicker(!showThemePicker);
              setShowLayoutPicker(false);
            }}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Palette className="w-3.5 h-3.5 text-amber-400" />
            <span>Theme</span>
          </button>
          {showThemePicker && (
            <div className="absolute left-0 top-full mt-1.5 w-52 rounded-xl bg-[#171114] border border-white/15 shadow-2xl p-1.5 z-30 space-y-1">
              {SLIDE_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyThemeToAll(t)}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold hover:bg-white/10 flex items-center gap-2.5"
                >
                  <span
                    className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                    style={{ backgroundColor: t.bg }}
                  />
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
        >
          <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
          <span>Add Image</span>
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleImageUpload}
          className="hidden"
        />

        <button
          type="button"
          onClick={duplicateCurrentSlide}
          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0"
          title="Duplicate Slide"
        >
          <Copy className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Duplicate</span>
        </button>

        <button
          type="button"
          onClick={() => moveSlide(-1)}
          disabled={activeIndex === 0}
          className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-40 shrink-0"
          title="Move Slide Earlier"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => moveSlide(1)}
          disabled={activeIndex === slides.length - 1}
          className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-40 shrink-0"
          title="Move Slide Later"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={deleteCurrentSlide}
          disabled={slides.length <= 1}
          className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-rose-400 disabled:opacity-40 ml-auto shrink-0"
          title="Delete Slide"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Workspace: Slide Filmstrip + Active 16:9 Slide Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Slides Filmstrip (Horizontal on Mobile, Sidebar on Desktop) */}
        <div className="lg:col-span-3 flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-y-auto lg:max-h-[600px] pb-2 lg:pb-0">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className={`min-w-[140px] lg:min-w-0 lg:w-full rounded-xl p-2.5 text-left border transition-all shrink-0 ${
                idx === activeIndex
                  ? "border-[#DC2626] ring-2 ring-[#DC2626]/30 bg-[#171114]"
                  : "border-white/10 bg-[#100C0E] hover:border-white/25"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-bold text-[#9E8E93] mb-1.5">
                <span>Slide {idx + 1}</span>
                <span className="uppercase">{s.layout}</span>
              </div>
              <div
                className="aspect-video rounded-lg p-2 overflow-hidden border border-white/10 flex flex-col justify-center"
                style={{ backgroundColor: s.bgColor, color: s.textColor }}
              >
                <p className="text-[10px] font-extrabold truncate">{s.title || "Untitled Slide"}</p>
                <p className="text-[8px] opacity-70 line-clamp-2 mt-0.5">
                  {s.subtitle || s.body || "Blank content"}
                </p>
              </div>
            </button>
          ))}
        </div>

        {/* Active 16:9 Slide Canvas + Speaker Notes */}
        <div className="lg:col-span-9 space-y-4">
          <div
            className="w-full rounded-2xl border border-white/15 shadow-2xl overflow-hidden flex flex-col justify-between min-h-[280px] sm:min-h-[420px] p-5 sm:p-10 relative"
            style={{
              backgroundColor: currentSlide.bgColor,
              color: currentSlide.textColor,
            }}
          >
            {/* Top Accent Bar */}
            <div
              className="absolute top-0 left-0 right-0 h-2"
              style={{ backgroundColor: currentSlide.accentColor }}
            />

            {currentSlide.layout === "title" ? (
              <div className="my-auto text-center space-y-4 max-w-2xl mx-auto w-full pt-4">
                <input
                  type="text"
                  value={currentSlide.title}
                  onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                  placeholder="Tap to enter presentation title..."
                  className="w-full bg-transparent text-center text-2xl sm:text-4xl font-black outline-none border-b border-transparent focus:border-white/25 pb-2"
                  style={{ color: currentSlide.textColor }}
                />
                <textarea
                  value={currentSlide.subtitle || ""}
                  onChange={(e) => updateCurrentSlide({ subtitle: e.target.value })}
                  placeholder="Tap to add subtitle, presenter name, or date..."
                  rows={2}
                  className="w-full bg-transparent text-center text-sm sm:text-lg font-medium outline-none resize-none"
                  style={{ color: currentSlide.accentColor }}
                />
              </div>
            ) : (
              <div className="space-y-4 pt-3 flex-1 flex flex-col">
                <input
                  type="text"
                  value={currentSlide.title}
                  onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                  placeholder="Slide Title..."
                  className="w-full bg-transparent text-xl sm:text-3xl font-extrabold outline-none border-b border-current/15 pb-2"
                  style={{ color: currentSlide.textColor }}
                />

                {currentSlide.layout === "two-column" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
                    <textarea
                      value={currentSlide.body}
                      onChange={(e) => updateCurrentSlide({ body: e.target.value })}
                      placeholder="Left column content..."
                      rows={7}
                      className="w-full bg-black/10 rounded-xl p-3 text-sm sm:text-base leading-relaxed outline-none resize-none border border-current/15"
                      style={{ color: currentSlide.textColor }}
                    />
                    <textarea
                      value={currentSlide.rightColumn || ""}
                      onChange={(e) => updateCurrentSlide({ rightColumn: e.target.value })}
                      placeholder="Right column content..."
                      rows={7}
                      className="w-full bg-black/10 rounded-xl p-3 text-sm sm:text-base leading-relaxed outline-none resize-none border border-current/15"
                      style={{ color: currentSlide.textColor }}
                    />
                  </div>
                ) : (
                  <div
                    className={`grid gap-4 flex-1 ${
                      currentSlide.imageDataUrl || currentSlide.layout === "image-caption"
                        ? "grid-cols-1 sm:grid-cols-2 items-center"
                        : "grid-cols-1"
                    }`}
                  >
                    {currentSlide.imageDataUrl ? (
                      <div className="relative rounded-xl overflow-hidden border border-white/20 bg-black/20">
                        <img
                          src={currentSlide.imageDataUrl}
                          alt="Slide visual"
                          className="w-full max-h-56 object-contain mx-auto"
                        />
                        <button
                          type="button"
                          onClick={() => updateCurrentSlide({ imageDataUrl: undefined })}
                          className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-red-600"
                          title="Remove Image"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : currentSlide.layout === "image-caption" ? (
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="h-44 rounded-xl border-2 border-dashed border-current/25 flex flex-col items-center justify-center gap-2 text-xs font-semibold opacity-80 hover:opacity-100"
                      >
                        <ImageIcon className="w-7 h-7" />
                        <span>Tap to Upload Slide Image</span>
                      </button>
                    ) : null}

                    <textarea
                      value={currentSlide.body}
                      onChange={(e) => updateCurrentSlide({ body: e.target.value })}
                      placeholder="Tap to type slide bullet points or content..."
                      rows={7}
                      className="w-full h-full min-h-[170px] bg-transparent text-sm sm:text-lg leading-relaxed outline-none resize-none"
                      style={{ color: currentSlide.textColor }}
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] opacity-60 pt-3">
              <span>{deckTitle}</span>
              <span>{activeIndex + 1} / {slides.length}</span>
            </div>
          </div>

          {/* Speaker Notes Box */}
          <div className="rounded-2xl bg-[#100C0E] border border-white/10 p-4 space-y-2">
            <label className="text-xs font-bold text-[#9E8E93] uppercase tracking-wider block">
              Speaker Notes (Slide {activeIndex + 1})
            </label>
            <textarea
              value={currentSlide.notes || ""}
              onChange={(e) => updateCurrentSlide({ notes: e.target.value })}
              placeholder="Add talking points or presenter notes for this slide..."
              rows={2}
              className="w-full rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs sm:text-sm text-white placeholder-[#9E8E93] outline-none focus:border-[#DC2626] resize-none"
            />
          </div>
        </div>
      </div>

      {/* Fullscreen Slideshow Mode */}
      {isPresenting && (
        <div
          className="fixed inset-0 z-[80] flex flex-col justify-between p-6 sm:p-12"
          style={{
            backgroundColor: currentSlide.bgColor,
            color: currentSlide.textColor,
          }}
        >
          <div
            className="absolute top-0 left-0 right-0 h-2"
            style={{ backgroundColor: currentSlide.accentColor }}
          />

          <div className="flex items-center justify-between z-10">
            <span className="text-xs font-bold opacity-70">
              {deckTitle} • Slide {activeIndex + 1} of {slides.length}
            </span>
            <button
              type="button"
              onClick={() => setIsPresenting(false)}
              className="px-3 py-1.5 rounded-xl bg-black/50 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1"
            >
              <X className="w-4 h-4" />
              <span>Exit</span>
            </button>
          </div>

          <div className="my-auto max-w-5xl mx-auto w-full space-y-6">
            {currentSlide.layout === "title" ? (
              <div className="text-center space-y-4">
                <h1 className="text-3xl sm:text-6xl font-black tracking-tight">{currentSlide.title}</h1>
                {currentSlide.subtitle && (
                  <p className="text-lg sm:text-2xl font-medium" style={{ color: currentSlide.accentColor }}>
                    {currentSlide.subtitle}
                  </p>
                )}
              </div>
            ) : (
              <>
                <h2 className="text-2xl sm:text-5xl font-extrabold border-b border-current/20 pb-4">
                  {currentSlide.title}
                </h2>
                {currentSlide.layout === "two-column" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 text-base sm:text-2xl whitespace-pre-wrap leading-relaxed">
                    <div>{currentSlide.body}</div>
                    <div>{currentSlide.rightColumn}</div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 items-center">
                    {currentSlide.imageDataUrl && (
                      <img
                        src={currentSlide.imageDataUrl}
                        alt="Slide visual"
                        className="w-full max-h-[55vh] object-contain rounded-xl"
                      />
                    )}
                    <div
                      className={`text-base sm:text-2xl whitespace-pre-wrap leading-relaxed ${
                        currentSlide.imageDataUrl ? "" : "sm:col-span-2"
                      }`}
                    >
                      {currentSlide.body}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 z-10">
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => Math.max(0, prev - 1))}
              disabled={activeIndex === 0}
              className="px-4 py-2.5 rounded-xl bg-black/50 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => Math.min(slides.length - 1, prev + 1))}
              disabled={activeIndex === slides.length - 1}
              className="px-4 py-2.5 rounded-xl bg-[#DC2626] text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
