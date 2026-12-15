import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Camera } from "lucide-react";
import { PdfScannerTool } from "@/features/pdf/pdf-scanner-tool";

export const metadata: Metadata = {
  title: "PDF Camera & ID Card Scanner — WorkOnline",
  description:
    "Scan paper documents, notes, receipts, and Front + Back ID cards using your phone camera with crop & magic contrast filters offline.",
};

export default function DocumentScannerPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div>
        <Link
          href="/documents"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E8E93] hover:text-white mb-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Document Studio
        </Link>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <Camera className="w-7 h-7 text-[#DC2626]" />
          <span>PDF Camera &amp; ID Card Scanner</span>
        </h1>
        <p className="text-xs sm:text-sm text-[#9E8E93] mt-1">
          Capture documents or Front + Back ID cards with manual edge cropping, Magic Scan contrast, and instant multi-page PDF export offline.
        </p>
      </div>

      <PdfScannerTool />
    </div>
  );
}
