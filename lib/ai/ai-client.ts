import { getPdfjs } from "@/lib/pdf/pdfjs-init";
import { extractDocxText } from "@/lib/docx/document-converters";
import { AiRequestPayload, AiResponsePayload, AiStatusResponse, DocumentChunk } from "./types";
import { splitPagesIntoChunks } from "./pdf-rag-pipeline";
import { runOfflineAiTask, runOfflinePdfChat } from "./offline-ai-engine";

const LOCAL_STORAGE_KEY = "workonline_gemini_api_key";
export const WORKONLINE_KEY_EVENT = "workonline_api_key_updated";

export function getClientGeminiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(LOCAL_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setClientGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const cleanKey = key ? key.trim() : "";
    if (!cleanKey) {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    } else {
      localStorage.setItem(LOCAL_STORAGE_KEY, cleanKey);
    }
    window.dispatchEvent(new CustomEvent(WORKONLINE_KEY_EVENT, { detail: { key: cleanKey } }));
  } catch {}
}

/**
 * Checks AI status. Always reports ready because WorkOnline includes an on-device Offline AI Engine.
 */
export async function checkAiStatus(_testProbe: boolean = false): Promise<AiStatusResponse> {
  const clientKey = getClientGeminiKey();
  if (clientKey && typeof navigator !== "undefined" && navigator.onLine) {
    return {
      configured: true,
      provider: "Google Gemini + Offline AI",
      model: "gemini-2.5-flash",
      source: "client",
      instructions: "Cloud Gemini key configured with instant offline fallback.",
    };
  }

  return {
    configured: true,
    provider: "WorkOnline On-Device AI",
    model: "offline-engine-v1",
    source: "client",
    instructions: "100% offline AI active on device — no internet or API key required.",
  };
}

async function tryOptionalCloudGemini(prompt: string, systemInstruction?: string): Promise<AiResponsePayload | null> {
  const clientKey = getClientGeminiKey();
  if (!clientKey || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return null;
  }

  try {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    const genAI = new GoogleGenerativeAI(clientKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const result = await model.generateContent(prompt);
    return {
      success: true,
      result: result.response.text(),
      provider: "google-gemini",
      model: "gemini-2.5-flash",
    };
  } catch {
    return null;
  }
}

/**
 * Executes an AI task completely offline on-device (or via optional user Gemini key when online).
 */
export async function executeAiTask(payload: AiRequestPayload): Promise<AiResponsePayload> {
  const clientKey = getClientGeminiKey();

  // Optional cloud upgrade only if user explicitly configured a Gemini key and is online
  if (clientKey) {
    const contextBlock = payload.context ? `\n\n--- CONTENT ---\n${payload.context}` : "";
    const cloudResult = await tryOptionalCloudGemini(
      `${payload.prompt}${contextBlock}`,
      payload.systemInstruction
    );
    if (cloudResult) return cloudResult;
  }

  // On-device 100% Offline AI Engine (zero network, instant response)
  return runOfflineAiTask(payload);
}

/**
 * Executes grounded PDF Q&A completely offline on-device (or via optional user key when online).
 */
export async function chatWithPdf(
  question: string,
  chunks: DocumentChunk[],
  _history?: { role: "user" | "assistant"; content: string }[]
): Promise<AiResponsePayload> {
  const clientKey = getClientGeminiKey();
  if (clientKey && chunks.length > 0) {
    const context = chunks
      .slice(0, 12)
      .map((c) => `[Page ${c.pageNumber}] ${c.text}`)
      .join("\n\n");
    const cloudResult = await tryOptionalCloudGemini(
      `PDF Context:\n${context}\n\nQuestion: ${question}`,
      "Answer clearly using the provided PDF page excerpts and cite page numbers."
    );
    if (cloudResult) return cloudResult;
  }

  return runOfflinePdfChat(question, chunks);
}

/**
 * Extracts text from an uploaded PDF file in the browser, preserving page numbers.
 */
export async function extractTextFromPdf(file: File): Promise<{
  pages: { pageNumber: number; text: string }[];
  chunks: DocumentChunk[];
  totalText: string;
  isScannedOrEmpty: boolean;
}> {
  const pdfjs = await getPdfjs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;

  const pages: { pageNumber: number; text: string }[] = [];
  let combinedText = "";

  for (let i = 1; i <= pdfDoc.numPages; i++) {
    const page = await pdfDoc.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item: any) => item.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    pages.push({ pageNumber: i, text: pageText });
    if (pageText) {
      combinedText += (combinedText ? "\n\n" : "") + `[Page ${i}]\n` + pageText;
    }
  }

  const chunks = splitPagesIntoChunks(pages);
  const isScannedOrEmpty = combinedText.trim().length < 40;

  return {
    pages,
    chunks,
    totalText: combinedText,
    isScannedOrEmpty,
  };
}

/**
 * Extracts text from an uploaded DOCX or TXT file.
 */
export async function extractTextFromDoc(file: File): Promise<{
  text: string;
  filename: string;
}> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".docx")) {
    const { text } = await extractDocxText(file);
    return { text, filename: file.name };
  }

  if (lowerName.endsWith(".txt") || lowerName.endsWith(".md")) {
    const text = await file.text();
    return { text, filename: file.name };
  }

  throw new Error(`Unsupported file type: ${file.name}. Please upload PDF, DOCX, or TXT.`);
}
