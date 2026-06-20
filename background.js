const OCR_SERVER_URL = "http://127.0.0.1:8765/ocr";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "OCR_REGION_SELECTED") return false;

  processOcrRegion(message, sender)
    .then((result) => sendResponse(result))
    .catch((error) => {
      const result = {
        ok: false,
        error: error?.message || String(error || "OCR failed."),
      };

      updateOcrStatus(result.error);
      sendResponse(result);
    });

  return true;
});

async function processOcrRegion(message, sender) {
  const tabId = sender.tab?.id;
  const windowId = sender.tab?.windowId;

  if (!tabId || !windowId) {
    throw new Error("Could not identify the selected tab.");
  }

  updateOcrStatus("Capturing selected region...");

  const screenshotUrl = await chrome.tabs.captureVisibleTab(windowId, {
    format: "png",
  });
  const croppedImage = await cropScreenshot(screenshotUrl, message.rect, message.viewport);

  updateOcrStatus("Running OCR with local Tesseract...");

  const ocrText = cleanText(await requestOcr(croppedImage));

  if (!ocrText) {
    throw new Error("Tesseract did not recognize any text in the selected region.");
  }

  await chrome.storage.local.set({
    currentQuestion: ocrText,
    currentQuestionSource: "ocr",
    currentQuestionUrl: sender.tab?.url || "",
    currentQuestionUpdatedAt: Date.now(),
    ocrStatus: "OCR complete. Open the popup to see the matched answer.",
    ocrStatusUpdatedAt: Date.now(),
  });

  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "OCR_REGION_RESULT",
      ok: true,
      text: ocrText,
    });
  } catch (_error) {
    // The tab may be gone or the content script may have been unloaded.
  }

  return { ok: true, text: ocrText };
}

async function cropScreenshot(screenshotUrl, rect, viewport) {
  if (!rect || rect.width < 4 || rect.height < 4) {
    throw new Error("Selected region is too small.");
  }

  const screenshotBlob = await (await fetch(screenshotUrl)).blob();
  const bitmap = await createImageBitmap(screenshotBlob);
  const scaleX = bitmap.width / Math.max(viewport?.width || 1, 1);
  const scaleY = bitmap.height / Math.max(viewport?.height || 1, 1);
  const sourceX = Math.max(0, Math.round(rect.left * scaleX));
  const sourceY = Math.max(0, Math.round(rect.top * scaleY));
  const sourceWidth = Math.min(bitmap.width - sourceX, Math.round(rect.width * scaleX));
  const sourceHeight = Math.min(bitmap.height - sourceY, Math.round(rect.height * scaleY));
  const canvas = new OffscreenCanvas(sourceWidth, sourceHeight);
  const ctx = canvas.getContext("2d");

  ctx.drawImage(
    bitmap,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    sourceWidth,
    sourceHeight,
  );

  const croppedBlob = await canvas.convertToBlob({ type: "image/png" });
  const base64 = arrayBufferToBase64(await croppedBlob.arrayBuffer());

  return `data:image/png;base64,${base64}`;
}

async function requestOcr(image) {
  let response;

  try {
    response = await fetch(OCR_SERVER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        image,
        lang: "eng+vie",
        psm: "6",
      }),
    });
  } catch (_error) {
    throw new Error(
      "Local OCR server is not running. Start it with: python3 ocr-server.py",
    );
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || "Local OCR server returned an error.");
  }

  return payload.text || "";
}

function updateOcrStatus(message) {
  chrome.storage.local.set({
    ocrStatus: message,
    ocrStatusUpdatedAt: Date.now(),
  });
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }

  return btoa(binary);
}

function cleanText(text) {
  return String(text).replace(/\s+/g, " ").trim();
}
