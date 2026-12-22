/**
 * Uploads one file to /api/upload (same form fields as api.uploadFile) and reports progress,
 * so each photo tile can show its own percentage. Abortable when the photo is removed.
 */
export function uploadWithProgress(
  file: File,
  userId: number,
  category: "posts" | "videos",
  onProgress: (percent: number) => void,
): { promise: Promise<string>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<string>((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    form.append("userId", String(userId));
    form.append("category", category);
    xhr.open("POST", "/api/upload");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const url = JSON.parse(xhr.responseText)?.url;
          if (typeof url === "string" && url) { onProgress(100); resolve(url); return; }
        } catch { /* falls through */ }
      }
      reject(new Error(`Upload: ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Upload: network"));
    xhr.onabort = () => reject(new DOMException("aborted", "AbortError"));
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}
