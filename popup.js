const questionStatusEl = document.getElementById("questionStatus");
const questionInput = document.getElementById("questionInput");
const searchBtn = document.getElementById("searchBtn");
const ocrRegionBtn = document.getElementById("ocrRegionBtn");
const resultEl = document.getElementById("result");
let answerBank = [];
let manualInputActive = false;
let lastRenderedQuestion = "";

init();

async function init() {
  answerBank = await loadAnswerBank();
  await loadDetectedQuestion();
}

async function loadDetectedQuestion() {
  const { question: liveQuestion, error } = await getQuestionFromActiveTab();

  if (liveQuestion) {
    setQuestion(liveQuestion, "Question auto-detected from current page.");
    return;
  }

  const result = await chrome.storage.local.get([
    "currentQuestion",
    "currentQuestionSource",
    "currentQuestionUrl",
    "currentQuestionUpdatedAt",
  ]);

  const question = result.currentQuestion || "";
  const updatedAt = result.currentQuestionUpdatedAt || 0;

  const isFresh = Date.now() - updatedAt < 60_000;

  if (question && isFresh) {
    const source = result.currentQuestionSource === "ocr" ? "OCR" : "page";
    setQuestion(question, `Question auto-detected from ${source}.`);
  } else {
    questionInput.value = "";
    questionStatusEl.textContent = error
      ? `No question detected. ${error}`
      : "No question detected. Paste or type the question manually.";
  }
}

async function getQuestionFromActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) return { question: "", error: "No active tab found." };

  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      type: "GET_QUESTION",
    });

    return { question: response?.question || "", error: "" };
  } catch (error) {
    if (!chrome.scripting?.executeScript) {
      return {
        question: "",
        error: getContentScriptErrorMessage(tab, error),
      };
    }

    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: extractQuestionFromPage,
      });
      const question = results?.[0]?.result || "";

      if (question) {
        return { question, error: "" };
      }

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"],
      });

      const response = await chrome.tabs.sendMessage(tab.id, {
        type: "GET_QUESTION",
      });

      return { question: response?.question || "", error: "" };
    } catch (injectionError) {
      return {
        question: "",
        error: getInjectionErrorMessage(tab, injectionError || error),
      };
    }
  }
}

function getContentScriptErrorMessage(tab, error) {
  const message = error?.message || String(error || "");

  if (tab.url && !isSupportedPageUrl(tab.url)) {
    return `This URL is not matched by manifest.json: ${tab.url}`;
  }

  if (message.includes("Receiving end does not exist")) {
    return "Content script is not running. Reload the quiz page after reloading the extension.";
  }

  return message
    ? `Content script unavailable: ${message}`
    : "Content script is unavailable. Reload the quiz page after reloading the extension.";
}

function isSupportedPageUrl(url) {
  return (
    /^https:\/\/([^/]+\.)?ahaslides\.com\//.test(url) ||
    /^https:\/\/([^/]+\.)?ahaslides\.eu\//.test(url) ||
    /^http:\/\/localhost\//.test(url) ||
    /^http:\/\/127\.0\.0\.1\//.test(url)
  );
}

function extractQuestionFromPage() {
  function cleanText(text) {
    return String(text).replace(/\s+/g, " ").trim();
  }

  function isLikelyQuestion(text) {
    if (!text) return false;
    if (text.length < 5 || text.length > 900) return false;

    const ignoredTexts = [
      "submit",
      "correct answer",
      "time's up",
      "type your answer",
    ];

    return !ignoredTexts.some((ignored) => text.toLowerCase().includes(ignored));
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

  function getText(el) {
    const directText = cleanText(
      Array.from(el.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join(" "),
    );

    return directText || cleanText(el.innerText || el.textContent || "");
  }

  const trustedSelectors = [
    "h2.slide-title-style p",
    "h2.slide-title-style",
    ".content-presentation h1",
    ".content-presentation h2 p",
    ".content-presentation h2",
  ];

  for (const selector of trustedSelectors) {
    for (const el of document.querySelectorAll(selector)) {
      const text = getText(el);

      if (isVisible(el) && isLikelyQuestion(text)) return text;
    }
  }

  const generalSelectors = [
    "[data-testid*='question']",
    "[data-testid*='Question']",
    "[class*='question']",
    "[class*='Question']",
    "[class*='quiz'] h1",
    "[class*='quiz'] h2",
    "[class*='slide'] h1",
    "[class*='slide'] h2",
    "h1",
    "h2",
    "h3",
    "p",
  ];

  const candidates = [];

  for (const selector of generalSelectors) {
    for (const el of document.querySelectorAll(selector)) {
      if (!isVisible(el)) continue;

      const text = getText(el);

      if (!isLikelyQuestion(text)) continue;

      const rect = el.getBoundingClientRect();
      let score = 0;

      if (text.includes("?") || text.includes("？")) score += 20;
      if (/(^|\s)(gì|nào|ai|đâu|khi nào|tại sao|vì sao|bao nhiêu)(\?|$)/i.test(text)) {
        score += 15;
      }
      if (rect.top >= 0 && rect.top < window.innerHeight * 0.75) score += 10;
      if (text.length >= 20 && text.length <= 220) score += 10;

      candidates.push({ text, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.text || "";
}

function getInjectionErrorMessage(tab, error) {
  const message = error?.message || String(error || "");

  if (tab.url && !/^https?:\/\//.test(tab.url)) {
    return "Chrome cannot read this kind of page.";
  }

  if (message.includes("Cannot access contents of url")) {
    return "The page URL is not allowed by manifest.json.";
  }

  if (message.includes("Receiving end does not exist")) {
    return "Content script is not running on this tab.";
  }

  return message
    ? `Content script error: ${message}`
    : "Open DevTools for the popup to see the content-script error.";
}

function setQuestion(question, status) {
  questionInput.value = question;
  questionStatusEl.textContent = status;
  renderAnswerForQuestion(question, { copyAnswer: false });
}

searchBtn.addEventListener("click", () => {
  manualInputActive = true;
  renderAnswerForQuestion(questionInput.value, { copyAnswer: true });
});

ocrRegionBtn.addEventListener("click", async () => {
  manualInputActive = false;
  questionStatusEl.textContent = "Select the image-question region on the page...";
  resultEl.innerHTML = "";

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) {
    questionStatusEl.textContent = "No active tab found.";
    return;
  }

  try {
    await ensureContentScript(tab);
    await chrome.storage.local.set({
      ocrStatus: "Drag around the image question on the page.",
      ocrStatusUpdatedAt: Date.now(),
    });
    await chrome.tabs.sendMessage(tab.id, { type: "START_REGION_OCR" });
    window.close();
  } catch (error) {
    questionStatusEl.textContent = getInjectionErrorMessage(tab, error);
  }
});

async function ensureContentScript(tab) {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "GET_QUESTION" });
  } catch (_error) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"],
    });
  }
}

function renderAnswerForQuestion(questionValue, { copyAnswer }) {
  const question = questionValue.trim();

  if (!question) {
    resultEl.innerHTML = "Please paste or type a question.";
    lastRenderedQuestion = "";
    return;
  }

  if (!answerBank.length) {
    resultEl.innerHTML = "Answer bank could not be loaded.";
    lastRenderedQuestion = "";
    return;
  }

  const matches = findBestMatches(question, answerBank, 3);

  if (!matches.length) {
    resultEl.innerHTML = "No close match found.";
    lastRenderedQuestion = question;
    return;
  }

  resultEl.innerHTML = matches
    .map(
      (m, index) => `
        <div class="answer">
          <div class="answer-rank">#${index + 1} Answer</div>
          <div class="answer-value">${escapeHtml(m.answer)}</div>
          <div class="answer-meta"><b>Score:</b> ${(m.score * 100).toFixed(1)}%</div>
          <div class="matched-question"><b>Matched question:</b> ${escapeHtml(m.question)}</div>
        </div>
      `,
    )
    .join("");

  lastRenderedQuestion = question;

  if (copyAnswer) {
    copyTopAnswer(matches[0].answer);
  } else {
    questionStatusEl.textContent =
      "Answer found. Click Find Answer to copy it to clipboard.";
  }
}

async function copyTopAnswer(answer) {
  try {
    await navigator.clipboard.writeText(answer);
    questionStatusEl.textContent = "Top answer copied to clipboard.";
  } catch (_error) {
    questionStatusEl.textContent =
      "Top answer found, but clipboard copy was blocked.";
  }
}

let typingTimer = null;

questionInput.addEventListener("focus", () => {
  manualInputActive = true;
});

questionInput.addEventListener("input", () => {
  manualInputActive = true;
  clearTimeout(typingTimer);

  typingTimer = setTimeout(() => {
    if (questionInput.value.trim()) {
      renderAnswerForQuestion(questionInput.value, { copyAnswer: true });
    }
  }, 250);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  if (changes.ocrStatus?.newValue && !changes.currentQuestion?.newValue) {
    questionStatusEl.textContent = changes.ocrStatus.newValue;
  }

  if (!changes.currentQuestion?.newValue) return;
  if (manualInputActive && changes.currentQuestionSource?.newValue !== "ocr") return;
  if (changes.currentQuestion.newValue === lastRenderedQuestion) return;

  const source = changes.currentQuestionSource?.newValue === "ocr" ? "OCR" : "page";
  setQuestion(changes.currentQuestion.newValue, `Question auto-detected from ${source}.`);
});

async function loadAnswerBank() {
  try {
    const response = await fetch(chrome.runtime.getURL("answer-bank.csv"));
    const csv = await response.text();
    const rows = parseCsv(csv);
    const header = rows.shift() || [];
    const questionIndex = findHeaderIndex(header, "question");
    const answerIndex = findHeaderIndex(header, "answer");

    if (questionIndex === -1 || answerIndex === -1) return [];

    return rows
      .map((row) => ({
        question: cleanText(row[questionIndex] || ""),
        answer: cleanText(row[answerIndex] || ""),
      }))
      .filter((row) => row.question && row.answer);
  } catch (_error) {
    return [];
  }
}

function findHeaderIndex(header, name) {
  return header.findIndex(
    (cell) => cleanText(cell).replace(/^\uFEFF/, "").toLowerCase() === name,
  );
}

function parseCsv(csv) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const char = csv[i];
    const nextChar = csv[i + 1];

    if (char === '"' && inQuotes && nextChar === '"') {
      cell += '"';
      i += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") i += 1;

      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function findBestMatches(question, bank, limit) {
  const questionTokens = tokenize(question);

  return bank
    .map((entry) => ({
      ...entry,
      score: similarity(questionTokens, tokenize(entry.question)),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function similarity(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return 0;

  const aSet = new Set(aTokens);
  const bSet = new Set(bTokens);
  const intersection = [...aSet].filter((token) => bSet.has(token)).length;
  const union = new Set([...aSet, ...bSet]).size;

  return intersection / union;
}

function tokenize(text) {
  return cleanText(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/i)
    .filter((token) => token.length > 1);
}

function cleanText(text) {
  return String(text).replace(/\s+/g, " ").trim();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
