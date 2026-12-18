/** Direct-to-R2 single PUT with honest browser upload progress.
 * This is NOT multipart/resumable. Never proxy audio through the app server.
 */
export function uploadAudioWithProgress(
  url: string,
  file: Blob,
  headers: Record<string, string>,
  onProgress: (percent: number) => void,
  onRequest?: (request: XMLHttpRequest | null) => void,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    onRequest?.(request);
    request.open('PUT', url);
    Object.entries(headers).forEach(([name, value]) =>
      request.setRequestHeader(name, value),
    );
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        // 100% is only shown after R2 acknowledges the full upload.
        onProgress(Math.min(99, Math.floor((event.loaded / event.total) * 100)));
      }
    };
    request.onload = () => {
      onRequest?.(null);
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve(request.getResponseHeader('ETag'));
      } else {
        // Same-origin API responses include a safe error code and request ID.
        // Preserve these for troubleshooting instead of hiding every failure
        // behind the same generic HTTP 500 toast. Never display raw server logs.
        let detail = '';
        try {
          if (new URL(url, window.location.href).origin === window.location.origin) {
            const payload = JSON.parse(request.responseText) as {
              error?: { message?: string };
              requestId?: string;
            };
            const message = payload.error?.message;
            if (message && typeof message === 'string') detail = ` ${message}`;
          }
        } catch {
          // R2 or proxy errors can return non-JSON responses.
        }
        const requestId = request.getResponseHeader('x-request-id');
        reject(
          new Error(
            `Audio storage rejected the upload (HTTP ${request.status}).${detail}` +
              (requestId ? ` Reference: ${requestId}.` : ''),
          ),
        );
      }
    };
    request.onerror = () => {
      onRequest?.(null);
      reject(
        new Error('Audio storage connection failed. Check Cloudflare R2 CORS and retry.'),
      );
    };
    request.onabort = () => {
      onRequest?.(null);
      reject(
        new Error('Upload cancelled. The original audio file remains on your device.'),
      );
    };
    try {
      request.send(file);
    } catch (error) {
      onRequest?.(null);
      reject(error);
    }
  });
}
