/**
 * WorkOnline PDF Utilities & Validation
 * Provides robust file signature checks, validation, and safe helpers.
 */

export interface ValidationResult {
  valid: boolean;
  error?: string;
  isPasswordProtected?: boolean;
}

/**
 * Validates a PDF file by checking extension, MIME type, size limit,
 * and binary file signature (%PDF- magic bytes).
 */
export async function validatePdfFile(
  file: File,
  maxSizeMB: number = 50
): Promise<ValidationResult> {
  // 1. Check file existence
  if (!file) {
    return { valid: false, error: "No file was selected." };
  }

  // 2. Extension check
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith(".pdf")) {
    return {
      valid: false,
      error: `Invalid file extension. Expected a .pdf document, received "${file.name}".`,
    };
  }

  // 3. MIME type check
  if (file.type && file.type !== "application/pdf" && file.type !== "application/x-pdf") {
    return {
      valid: false,
      error: "Invalid file type. Please upload a genuine PDF file.",
    };
  }

  // 4. File size check
  const maxBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      valid: false,
      error: `File size exceeds the ${maxSizeMB}MB safety limit (${(file.size / (1024 * 1024)).toFixed(1)}MB). Please choose a smaller file.`,
    };
  }

  if (file.size === 0) {
    return { valid: false, error: "The uploaded file is empty (0 bytes)." };
  }

  // 5. Binary header signature check (%PDF-)
  try {
    const slice = file.slice(0, 10);
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const header = new TextDecoder().decode(bytes);

    if (!header.includes("%PDF-")) {
      return {
        valid: false,
        error: "File signature validation failed. This file is not a valid PDF or has been corrupted.",
      };
    }
  } catch (err) {
    return {
      valid: false,
      error: "Unable to read file binary signature. File may be damaged.",
    };
  }

  return { valid: true };
}

/**
 * Validates an image file (for JPG to PDF tool).
 */
export function validateImageFile(
  file: File,
  maxSizeMB: number = 25
): { valid: boolean; error?: string } {
  if (!file) return { valid: false, error: "No file selected." };

  const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
  const lowerName = file.name.toLowerCase();
  const validExts = [".jpg", ".jpeg", ".png", ".webp"];

  const hasValidExt = validExts.some((ext) => lowerName.endsWith(ext));
  if (!hasValidExt || (!validTypes.includes(file.type) && file.type)) {
    return {
      valid: false,
      error: `Unsupported image format (${file.name}). Please upload JPG, PNG, or WebP images.`,
    };
  }

  if (file.size > maxSizeMB * 1024 * 1024) {
    return {
      valid: false,
      error: `Image ${file.name} exceeds ${maxSizeMB}MB limit.`,
    };
  }

  return { valid: true };
}

/**
 * Generates a clean, safe filename with a custom suffix or extension.
 */
export function getSafeFileName(
  originalName: string,
  suffix: string,
  extension?: string
): string {
  const base = originalName.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
  if (!extension) {
    if (suffix.startsWith(".")) return `${base}${suffix}`;
    if (suffix.startsWith("-")) return suffix.includes(".") ? `${base}${suffix}` : `${base}${suffix}.pdf`;
    return `${base}-${suffix}.pdf`;
  }
  const ext = extension.startsWith(".") ? extension : `.${extension}`;
  return `${base}-${suffix}${ext}`;
}

function inferMimeType(filename: string, blobType?: string): string {
  if (blobType && blobType !== "application/octet-stream") return blobType;
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  switch (ext) {
    case "pdf":
      return "application/pdf";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "svg":
      return "image/svg+xml";
    case "zip":
      return "application/zip";
    case "csv":
      return "text/csv";
    case "html":
    case "htm":
      return "text/html";
    case "txt":
    case "md":
      return "text/plain";
    default:
      return "application/octet-stream";
  }
}

export async function readBlobFromUrl(url: string): Promise<Blob> {
  try {
    const res = await fetch(url);
    if (res.ok || url.startsWith("blob:") || url.startsWith("data:")) {
      return await res.blob();
    }
  } catch {
    // Fallback to XHR for Android WebView blob:// / data: URLs
  }

  return new Promise<Blob>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "blob";
    xhr.onload = () => {
      if (xhr.response) resolve(xhr.response as Blob);
      else reject(new Error("Empty blob response"));
    };
    xhr.onerror = () => reject(new Error("Failed to read local blob URL"));
    xhr.send();
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Triggers a download for a Blob object.
 * On native Android (Capacitor), saves directly into Phone Storage (`Downloads/WorkOnline/<filename>`)
 * using MediaStore (PhoneStoragePlugin) with Documents fallback, and fires an in-app toast notification.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;

  void (async () => {
    const safeFilename = filename.replace(/[\\/:*?"<>|]/g, "_");
    const mimeType = inferMimeType(safeFilename, blob.type);

    try {
      const { Capacitor, registerPlugin } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const base64Data = await blobToBase64(blob);

        // 1. Primary: Native MediaStore Downloads/WorkOnline/<filename>
        try {
          const PhoneStorage = registerPlugin<{
            saveToDownloads(opts: {
              filename: string;
              mimeType: string;
              data: string;
            }): Promise<{ uri: string; savedPath: string }>;
          }>("PhoneStorage");

          const saved = await PhoneStorage.saveToDownloads({
            filename: safeFilename,
            mimeType,
            data: base64Data,
          });

          window.dispatchEvent(
            new CustomEvent("workonline:file-saved", {
              detail: {
                filename: safeFilename,
                savedPath: saved.savedPath || `Downloads/WorkOnline/${safeFilename}`,
                uri: saved.uri,
                blob,
              },
            })
          );
          return;
        } catch {
          // Fallback to Capacitor Filesystem Directory.Documents
        }

        const { Filesystem, Directory } = await import("@capacitor/filesystem");
        const savedDoc = await Filesystem.writeFile({
          path: `WorkOnline/${safeFilename}`,
          data: base64Data,
          directory: Directory.Documents,
          recursive: true,
        });

        window.dispatchEvent(
          new CustomEvent("workonline:file-saved", {
            detail: {
              filename: safeFilename,
              savedPath: `Documents/WorkOnline/${safeFilename}`,
              uri: savedDoc.uri,
              blob,
            },
          })
        );
        return;
      }
    } catch {
      // Fall back to standard browser anchor download
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  })();
}

/**
 * Downloads a local blob:// or data: URL via triggerBlobDownload so Capacitor WebView handles it natively.
 */
export async function triggerUrlDownload(url: string, filename: string): Promise<void> {
  const blob = await readBlobFromUrl(url);
  triggerBlobDownload(blob, filename);
}

/**
 * Parses page ranges string into 0-indexed page numbers.
 * Examples: "1-3, 5, 8-10" => [0, 1, 2, 4, 7, 8, 9]
 */
export function parsePageRanges(rangeStr: string, totalPages: number): number[] {
  if (!rangeStr.trim()) return [];

  const pagesSet = new Set<number>();
  const parts = rangeStr.split(",");

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes("-")) {
      const [startStr, endStr] = trimmed.split("-").map((s) => s.trim());
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);

      if (!isNaN(start) && !isNaN(end)) {
        const min = Math.max(1, Math.min(start, end));
        const max = Math.min(totalPages, Math.max(start, end));
        for (let i = min; i <= max; i++) {
          pagesSet.add(i - 1); // 0-indexed
        }
      }
    } else {
      const pageNum = parseInt(trimmed, 10);
      if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
        pagesSet.add(pageNum - 1);
      }
    }
  }

  return Array.from(pagesSet).sort((a, b) => a - b);
}
