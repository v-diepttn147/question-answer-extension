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
  if (message?.type !== "GET_QUESTION") return false;

  const question = getQuestionText();

  if (question) {
    lastQuestion = question;
  }

  sendResponse({ question });
  return false;
});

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
