import { GoogleGenerativeAI } from "@google/generative-ai";
import { getPdfjs } from "@/lib/pdf/pdfjs-init";
import { extractDocxText } from "@/lib/docx/document-converters";
import { AiRequestPayload, AiResponsePayload, AiStatusResponse, DocumentChunk } from "./types";
import { splitPagesIntoChunks } from "./pdf-rag-pipeline";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");

const LOCAL_STORAGE_KEY = "workonline_gemini_api_key";
export const WORKONLINE_KEY_EVENT = "workonline_api_key_updated";

/**
 * Gets the client-side Gemini key if stored in browser localStorage.
 */
export function getClientGeminiKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(LOCAL_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

/**
 * Sets or removes the client-side Gemini key and dispatches an update event.
 */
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
 * Checks server-side AI configuration status or verifies client key.
 */
export async function checkAiStatus(testProbe: boolean = false): Promise<AiStatusResponse> {
  const clientKey = getClientGeminiKey();
  try {
    const headers: Record<string, string> = {};
    if (clientKey) {
      headers["x-gemini-api-key"] = clientKey;
    }
    const url = `${API_BASE_URL}${testProbe ? "/api/ai/status?test=true" : "/api/ai/status"}`;
    const res = await fetch(url, {
      headers,
      cache: "no-store",
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Fall back to direct client-key status when running standalone inside mobile app
  }

  if (clientKey) {
    return {
      configured: true,
      provider: "Google Gemini (Mobile Direct)",
      model: "gemini-2.5-flash",
      instructions: "Connected using your saved Gemini API key.",
    };
  }

  return {
    configured: false,
    provider: "Google Gemini",
    model: "gemini-2.5-flash",
    instructions: "Add your free Google Gemini API key in AI Settings to run AI tools directly inside the mobile app.",
  };
}

async function runDirectMobileGemini(prompt: string, systemInstruction?: string): Promise<AiResponsePayload> {
  const clientKey = getClientGeminiKey();
  if (!clientKey) {
    return {
      success: false,
      error: "AI requires either a backend server or your free Google Gemini API key saved in AI Settings.",
      code: "MISSING_KEY",
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(clientKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      ...(systemInstruction ? { systemInstruction } : {}),
    });
    const result = await model.generateContent(prompt);
    const text = result.response.text();
    return {
      success: true,
      result: text,
      provider: "google-gemini-mobile",
      model: "gemini-2.5-flash",
    };
  } catch (err: any) {
    return {
      success: false,
      error: "Mobile Gemini request failed: " + (err?.message || "Unknown error"),
      code: "PROVIDER_ERROR",
    };
  }
}

/**
 * Executes a task through the secure backend AI API, with mobile direct fallback when standalone.
 */
export async function executeAiTask(payload: AiRequestPayload): Promise<AiResponsePayload> {
  try {
    const clientKey = getClientGeminiKey();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (clientKey) {
      headers["x-gemini-api-key"] = clientKey;
    }

    const res = await fetch(`${API_BASE_URL}/api/ai/execute`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    if (res.ok || res.status === 400 || res.status === 500) {
      const data: AiResponsePayload = await res.json();
      return data;
    }
  } catch {
    // Offline / standalone app without backend route
  }

  const contextBlock = payload.context ? `\n\n--- CONTENT ---\n${payload.context}` : "";
  return runDirectMobileGemini(`${payload.prompt}${contextBlock}`, payload.systemInstruction);
}

/**
 * Executes a grounded question-answering request for an uploaded PDF.
 */
export async function chatWithPdf(
  question: string,
  chunks: DocumentChunk[],
  history?: { role: "user" | "assistant"; content: string }[]
): Promise<AiResponsePayload> {
  try {
    const clientKey = getClientGeminiKey();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (clientKey) {
      headers["x-gemini-api-key"] = clientKey;
    }

    const res = await fetch(`${API_BASE_URL}/api/ai/pdf-chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ question, chunks, history }),
    });

    if (res.ok || res.status === 400 || res.status === 500) {
      const data: AiResponsePayload = await res.json();
      return data;
    }
  } catch {
    // Offline / standalone app without backend route
  }

  const context = chunks
    .slice(0, 12)
    .map((c) => `[Page ${c.pageNumber}] ${c.text}`)
    .join("\n\n");
  return runDirectMobileGemini(
    `PDF Context:\n${context}\n\nQuestion: ${question}`,
    "Answer clearly using the provided PDF page excerpts and cite page numbers."
  );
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
