(() => {
  "use strict";

  const MARKER = "claude-artifact-diff";
  const DOWNLOAD_FILE_RE =
    /\/api\/organizations\/[^/]+\/conversations\/([^/]+)\/wiggle\/download-file\?path=(.+)/;

  const originalFetch = window.fetch;

  window.fetch = async function (...args) {
    const request = args[0];
    const url =
      typeof request === "string"
        ? request
        : request instanceof Request
          ? request.url
          : String(request);

    const match = url.match(DOWNLOAD_FILE_RE);

    if (!match) {
      return originalFetch.apply(this, args);
    }

    const conversationId = match[1];
    const filePath = decodeURIComponent(match[2]);

    const response = await originalFetch.apply(this, args);

    const clone = response.clone();

    clone.text().then((body) => {
      window.postMessage(
        {
          type: MARKER,
          action: "file-captured",
          conversationId,
          filePath,
          body,
          timestamp: Date.now(),
          url,
        },
        "*"
      );
    }).catch((err) => {
      console.warn("[ArtifactDiff/interceptor] Failed to read response body:", err);
    });

    return response;
  };

  console.log("[ArtifactDiff/interceptor] fetch patched — watching for download-file responses.");
})();
