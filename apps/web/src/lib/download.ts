import { ApiClientError } from "./api-client";

function filenameFromDisposition(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match?.[1]?.trim() || null;
}

/**
 * Download a private API file with the session cookie. The browser is the only
 * thing that saves the file; the server decides the safe filename.
 */
export async function downloadApiFile(path: string, fallbackFilename: string): Promise<string> {
  const response = await fetch(`/api/v1${path}`, { method: "GET", credentials: "include" });
  if (!response.ok) {
    let message = "The file could not be downloaded.";
    try {
      const payload = (await response.json()) as { error?: { message?: string } };
      message = payload.error?.message ?? message;
    } catch {
      // Keep the safe fallback when the server did not return JSON.
    }
    throw new ApiClientError(message, response.status);
  }
  const blob = await response.blob();
  const filename = filenameFromDisposition(response.headers.get("content-disposition")) ?? fallbackFilename;
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1_000);
  return filename;
}
