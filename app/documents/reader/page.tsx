import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BookOpenCheck } from "lucide-react";
import { AllDocumentReaderTool } from "@/features/pdf/all-document-reader-tool";

export const metadata: Metadata = {
  title: "All-Document Reader & File Manager — WorkOnline",
  description:
    "Open and read PDF, Word, Excel, PowerPoint, and TXT files offline. Supports password-protected PDFs, thumbnails, favorites, and dark reading mode.",
};

export default function DocumentReaderPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/documents"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9E8E93] hover:text-white mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Document Studio
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <BookOpenCheck className="w-7 h-7 text-[#DC2626]" />
            <span>All-Document Reader &amp; File Manager</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#9E8E93] mt-1">
            Read PDFs (including password-protected files), Word, Excel, PowerPoint &amp; TXT offline with page thumbnails &amp; favorites.
          </p>
        </div>
      </div>

      <AllDocumentReaderTool />
    </div>
  );
}
