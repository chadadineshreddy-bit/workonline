"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";

/**
 * AmbientScrollExperience
 * High-FPS scroll progress bar (GPU scaleX transform, zero per-frame React re-renders)
 * and lightweight Back-to-Top button. Heavy aurora/blur layers are restricted to large desktops
 * so mobile phones & tablets maintain silky 60-120Hz scroll performance.
 */
export function AmbientScrollExperience() {
  const [showScrollTop, setShowScrollTop] = useState(false);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const lastShowRef = useRef(false);

  useEffect(() => {
    let ticking = false;

    function updateOnFrame() {
      const currentY = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.min(1, Math.max(0, currentY / docHeight)) : 0;

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }

      const shouldShow = currentY > 380;
      if (shouldShow !== lastShowRef.current) {
        lastShowRef.current = shouldShow;
        setShowScrollTop(shouldShow);
      }

      ticking = false;
    }

    function handleScroll() {
      if (!ticking) {
        window.requestAnimationFrame(updateOnFrame);
        ticking = true;
      }
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    updateOnFrame();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      {/* 1. GPU-Composited Scroll Progress Bar */}
      <div className="fixed top-0 left-0 right-0 h-[2.5px] z-[60] pointer-events-none overflow-hidden">
        <div
          ref={progressBarRef}
          className="w-full h-full bg-gradient-to-r from-[#DC2626] via-[#FB7185] to-[#DC2626] origin-left will-change-transform"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {/* 2. Subtle Desktop-Only Spatial Background (Hidden on Mobile/Tablet for 120Hz Smoothness) */}
      <div className="hidden lg:block fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute inset-0 bg-cyber-grid opacity-25" />
        <div className="absolute -top-36 left-1/2 -translate-x-1/2 w-[720px] h-[420px] rounded-full bg-[#DC2626]/12 blur-[90px]" />
      </div>

      {/* 3. Back-to-Top Pill */}
      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          aria-label="Scroll to top"
          className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-40 p-3 rounded-full bg-[#171114]/95 border border-white/20 text-[#E2D4D6] hover:text-white shadow-lg transition-transform duration-150 active:scale-95 focus:outline-none cursor-pointer"
        >
          <ArrowUp className="w-4 h-4 text-white" />
        </button>
      )}
    </>
  );
}
