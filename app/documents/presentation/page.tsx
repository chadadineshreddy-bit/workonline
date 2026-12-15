import { Metadata } from "next";
import { PresentationStudio } from "@/components/editor/presentation-studio";

export const metadata: Metadata = {
  title: "PowerPoint Presentation Studio — WorkOnline",
  description:
    "Create, edit, present fullscreen slideshows, and export genuine Microsoft PowerPoint (.pptx) decks 100% offline.",
};

export default function PresentationPage() {
  return <PresentationStudio />;
}
