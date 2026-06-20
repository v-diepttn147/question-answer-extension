(() => {
if (window.__practiceQuizHelperCleanup) {
  window.__practiceQuizHelperCleanup();
}

let lastQuestion = "";

function getQuestionText() {
  const selectorQuestion = getQuestionFromSelectors();

  if (selectorQuestion) return selectorQuestion;

  const blockQuestion = getQuestionFromBlocks();

  if (blockQuestion) return blockQuestion;

  return findLikelyQuestionText(document);
}

function getQuestionFromSelectors() {
  const candidates = [];

  for (const { selector, trustVisibility } of getQuestionSelectors()) {
    for (const el of queryAll(selector)) {
      const text = getElementText(el);
      const visible = isVisible(el);

      if (!isLikelyQuestion(text)) continue;
      if (!visible && !trustVisibility) continue;

      candidates.push({
        text,
        visible,
        score: scoreQuestionCandidate(text, el.getBoundingClientRect()),
      });
    }
  }

  const visibleCandidates = candidates.filter((candidate) => candidate.visible);
  const usableCandidates = visibleCandidates.length ? visibleCandidates : candidates;

  usableCandidates.sort((a, b) => b.score - a.score);

  return usableCandidates[0]?.text || "";
}

function getQuestionSelectors() {
  return [
    { selector: "h2.slide-title-style p", trustVisibility: true },
    { selector: "h2.slide-title-style", trustVisibility: true },
    { selector: ".content-presentation h1", trustVisibility: true },
    { selector: ".content-presentation h2 p", trustVisibility: true },
    { selector: ".content-presentation h2", trustVisibility: true },
    { selector: "[data-testid*='question']", trustVisibility: false },
    { selector: "[data-testid*='Question']", trustVisibility: false },
    { selector: "[aria-label*='question']", trustVisibility: false },
    { selector: "[aria-label*='Question']", trustVisibility: false },
    { selector: "[class*='question']", trustVisibility: false },
    { selector: "[class*='Question']", trustVisibility: false },
    { selector: "[class*='quiz'] h1", trustVisibility: false },
    { selector: "[class*='quiz'] h2", trustVisibility: false },
    { selector: "[class*='Quiz'] h1", trustVisibility: false },
    { selector: "[class*='Quiz'] h2", trustVisibility: false },
    { selector: "[class*='slide'] h1", trustVisibility: false },
    { selector: "[class*='slide'] h2", trustVisibility: false },
    { selector: "[class*='Slide'] h1", trustVisibility: false },
    { selector: "[class*='Slide'] h2", trustVisibility: false },
    { selector: "[role='heading']", trustVisibility: false },
    { selector: "h1", trustVisibility: false },
    { selector: "h2", trustVisibility: false },
  ];
}

function getQuestionFromBlocks() {
  for (const root of getQuestionRoots()) {
    const question = findLikelyQuestionText(root);

    if (question) return question;
  }

  return "";
}

function getQuestionRoots() {
  const roots = [];
  const selectors = [
    ".content-presentation",
    "[class*='presentation']",
    "[class*='Presentation']",
    "[class*='quiz']",
    "[class*='Quiz']",
    "[class*='slide']",
    "[class*='Slide']",
    "[data-testid*='audience']",
    "[data-testid*='Audience']",
    "#app",
  ];

  for (const selector of selectors) {
    roots.push(...queryAll(selector));
  }

  roots.push(document.body);

  return roots.filter(Boolean).filter((root, index, all) => all.indexOf(root) === index);
}

function queryAll(selector, root = document) {
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch (error) {
    console.warn("[Quiz Helper] Ignoring selector:", selector, error);
    return [];
  }
}

function isLikelyQuestion(text) {
  if (!text) return false;
  if (text.length < 5) return false;
  if (text.length > 900) return false;

  const ignoredTexts = [
    "submit",
    "correct answer",
    "time's up",
    "type your answer",
  ];

  return !ignoredTexts.some((ignored) => text.toLowerCase().includes(ignored));
}

function cleanText(text) {
  return String(text).replace(/\s+/g, " ").trim();
}

function getElementText(el) {
  const directText = cleanText(
    Array.from(el.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join(" "),
  );

  if (directText && directText.length <= 900) {
    return directText;
  }

  return cleanText(el.innerText || el.textContent || "");
}

function isVisible(el) {
  const style = window.getComputedStyle(el);
  const rect = el.getBoundingClientRect();

  return (
    style.display !== "none" &&
    style.visibility !== "hidden" &&
    rect.width > 0 &&
    rect.height > 0
  );
}

function findLikelyQuestionText(root) {
  const candidates = [];
  const elements = queryAll("h1, h2, h3, p, div, span, [role='heading']", root);

  for (const el of elements) {
    if (!isVisible(el)) continue;
    if (isNoisyElement(el)) continue;

    const text = getElementText(el);

    if (!isLikelyQuestion(text)) continue;

    candidates.push({
      text,
      score: scoreQuestionCandidate(text, el.getBoundingClientRect()),
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  return candidates[0]?.text || "";
}

function isNoisyElement(el) {
  const text = cleanText(el.innerText || el.textContent || "");

  if (!text) return true;
  if (text.length > 1200) return true;
  if (el.querySelectorAll("img, svg, button, input, textarea").length > 5) return true;

  return false;
}

function scoreQuestionCandidate(text, rect) {
  let score = 0;
  const lowerText = text.toLowerCase();

  if (text.includes("?")) score += 20;
  if (text.includes("？")) score += 20;
  if (/^(what|which|who|where|when|why|how)\b/i.test(text)) score += 15;
  if (/(^|\s)(gì|nào|ai|đâu|khi nào|tại sao|vì sao|bao nhiêu)(\?|$)/i.test(lowerText)) {
    score += 15;
  }
  if (rect.top >= 0 && rect.top < window.innerHeight * 0.75) score += 10;
  if (rect.width > 200) score += 5;
  if (text.length >= 20 && text.length <= 220) score += 10;

  return score;
}

function scanQuestion() {
  const question = getQuestionText();

  if (!question || question === lastQuestion) return;

  lastQuestion = question;

  chrome.storage.local.set({
    currentQuestion: question,
    currentQuestionSource: "auto",
    currentQuestionUrl: window.location.href,
    currentQuestionUpdatedAt: Date.now(),
  });

  console.log("[Quiz Helper] Detected question:", question);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "START_REGION_OCR") {
    startRegionSelection();
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "OCR_REGION_RESULT") {
    showOcrToast(
      message.ok
        ? "OCR complete. Open the extension popup for the answer."
        : message.error || "OCR failed.",
    );
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type !== "GET_QUESTION") return false;

  const question = getQuestionText();

  if (question) {
    lastQuestion = question;
  }

  sendResponse({ question });
  return false;
});

let regionOverlay = null;
let regionBox = null;
let regionToast = null;
let regionStart = null;

function startRegionSelection() {
  stopRegionSelection();

  regionOverlay = document.createElement("div");
  regionOverlay.style.cssText = [
    "position: fixed",
    "inset: 0",
    "z-index: 2147483647",
    "cursor: crosshair",
    "background: rgba(15, 23, 42, 0.12)",
    "user-select: none",
  ].join(";");

  regionBox = document.createElement("div");
  regionBox.style.cssText = [
    "position: fixed",
    "display: none",
    "border: 2px solid #1677ff",
    "background: rgba(22, 119, 255, 0.16)",
    "box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.18)",
    "pointer-events: none",
  ].join(";");

  const hint = document.createElement("div");
  hint.textContent = "Drag around the image question. Press Esc to cancel.";
  hint.style.cssText = [
    "position: fixed",
    "top: 16px",
    "left: 50%",
    "transform: translateX(-50%)",
    "padding: 8px 12px",
    "border-radius: 6px",
    "background: #111827",
    "color: #fff",
    "font: 13px/1.4 Arial, sans-serif",
    "box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2)",
    "pointer-events: none",
  ].join(";");

  regionOverlay.append(regionBox, hint);
  document.documentElement.appendChild(regionOverlay);
  document.addEventListener("keydown", handleRegionKeydown, true);
  regionOverlay.addEventListener("mousedown", handleRegionMouseDown);
}

function stopRegionSelection() {
  document.removeEventListener("keydown", handleRegionKeydown, true);

  if (regionOverlay) {
    regionOverlay.remove();
  }

  regionOverlay = null;
  regionBox = null;
  regionStart = null;
}

function handleRegionKeydown(event) {
  if (event.key === "Escape") {
    event.preventDefault();
    stopRegionSelection();
    showOcrToast("OCR selection cancelled.");
  }
}

function handleRegionMouseDown(event) {
  event.preventDefault();

  regionStart = {
    x: event.clientX,
    y: event.clientY,
  };

  updateRegionBox(regionStart.x, regionStart.y, regionStart.x, regionStart.y);
  regionOverlay.addEventListener("mousemove", handleRegionMouseMove);
  regionOverlay.addEventListener("mouseup", handleRegionMouseUp, { once: true });
}

function handleRegionMouseMove(event) {
  event.preventDefault();
  updateRegionBox(regionStart.x, regionStart.y, event.clientX, event.clientY);
}

function handleRegionMouseUp(event) {
  event.preventDefault();
  regionOverlay.removeEventListener("mousemove", handleRegionMouseMove);

  const rect = getNormalizedRect(regionStart.x, regionStart.y, event.clientX, event.clientY);
  stopRegionSelection();

  if (rect.width < 8 || rect.height < 8) {
    showOcrToast("Selected region is too small.");
    return;
  }

  showOcrToast("OCR processing selected region...");

  chrome.runtime.sendMessage(
    {
      type: "OCR_REGION_SELECTED",
      rect,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
    },
    (response) => {
      if (chrome.runtime.lastError) {
        showOcrToast(chrome.runtime.lastError.message);
        return;
      }

      if (!response?.ok) {
        showOcrToast(response?.error || "OCR failed.");
      }
    },
  );
}

function updateRegionBox(startX, startY, endX, endY) {
  const rect = getNormalizedRect(startX, startY, endX, endY);

  regionBox.style.display = "block";
  regionBox.style.left = `${rect.left}px`;
  regionBox.style.top = `${rect.top}px`;
  regionBox.style.width = `${rect.width}px`;
  regionBox.style.height = `${rect.height}px`;
}

function getNormalizedRect(startX, startY, endX, endY) {
  const left = Math.max(0, Math.min(startX, endX));
  const top = Math.max(0, Math.min(startY, endY));
  const right = Math.min(window.innerWidth, Math.max(startX, endX));
  const bottom = Math.min(window.innerHeight, Math.max(startY, endY));

  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function showOcrToast(message) {
  if (regionToast) {
    window.clearTimeout(regionToast.hideTimer);
    regionToast.remove();
  }

  regionToast = document.createElement("div");
  regionToast.textContent = message;
  regionToast.style.cssText = [
    "position: fixed",
    "right: 16px",
    "bottom: 16px",
    "z-index: 2147483647",
    "max-width: 320px",
    "padding: 10px 12px",
    "border-radius: 6px",
    "background: #111827",
    "color: #fff",
    "font: 13px/1.4 Arial, sans-serif",
    "box-shadow: 0 8px 24px rgba(0, 0, 0, 0.24)",
  ].join(";");

  regionToast.hideTimer = window.setTimeout(() => {
    regionToast?.remove();
    regionToast = null;
  }, 5000);

  document.documentElement.appendChild(regionToast);
}

let observer = null;
let scanTimer = null;

function startScanning() {
  if (!document.body) {
    window.setTimeout(startScanning, 100);
    return;
  }

  observer = new MutationObserver(() => {
    scanQuestion();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  scanQuestion();
  scanTimer = window.setInterval(scanQuestion, 1000);
}

window.__practiceQuizHelperCleanup = () => {
  if (observer) observer.disconnect();
  if (scanTimer) window.clearInterval(scanTimer);
};

startScanning();
})();
