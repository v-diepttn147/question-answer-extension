let answerBank = [];
let lastQuestion = "";

loadBank();
createOverlay();
observePage();

chrome.storage.onChanged.addListener((changes) => {
  if (changes.answerBank) {
    answerBank = changes.answerBank.newValue || [];
  }
});

async function loadBank() {
  const result = await chrome.storage.local.get("answerBank");
  answerBank = result.answerBank || [];
}

function observePage() {
  const observer = new MutationObserver(() => {
    debounce(scanQuestion, 150);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  scanQuestion();
}

let debounceTimer = null;

function debounce(fn, delay) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(fn, delay);
}

function scanQuestion() {
  const questionText = findLikelyQuestionText();

  if (!questionText || questionText === lastQuestion) return;

  lastQuestion = questionText;

  const matches = findBestMatches(questionText, answerBank, 3);
  updateOverlay(questionText, matches);
}

function findLikelyQuestionText() {
  const candidates = [];

  const elements = Array.from(
    document.querySelectorAll("h1, h2, h3, p, div, span")
  );

  for (const el of elements) {
    const text = cleanText(el.innerText || "");

    if (!text) continue;
    if (text.length < 8) continue;
    if (text.length > 350) continue;
    if (!isVisible(el)) continue;

    const rect = el.getBoundingClientRect();

    candidates.push({
      text,
      score: scoreQuestionCandidate(text, rect)
    });
  }

  candidates.sort((a, b) => b.score - a.score);

  return candidates[0]?.text || "";
}

function scoreQuestionCandidate(text, rect) {
  let score = 0;

  if (text.includes("?")) score += 20;
  if (/^(what|which|who|where|when|why|how)\b/i.test(text)) score += 15;
  if (rect.top > 40 && rect.top < window.innerHeight * 0.75) score += 10;
  if (rect.width > 200) score += 5;
  if (text.length >= 20 && text.length <= 180) score += 10;

  return score;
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

function findBestMatches(question, bank, limit = 3) {
  return bank
    .map((item) => {
      const score = fuzzyScore(question, item.question);

      return {
        question: item.question,
        answer: item.answer,
        score
      };
    })
    .filter((item) => item.score > 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function fuzzyScore(a, b) {
  const na = normalize(a);
  const nb = normalize(b);

  if (!na || !nb) return 0;

  const tokenScore = tokenJaccardScore(na, nb);
  const partialScore = partialContainScore(na, nb);
  const editScore = normalizedEditSimilarity(na, nb);

  return tokenScore * 0.55 + partialScore * 0.25 + editScore * 0.2;
}

function normalize(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenJaccardScore(a, b) {
  const tokensA = new Set(a.split(" ").filter(Boolean));
  const tokensB = new Set(b.split(" ").filter(Boolean));

  const intersection = [...tokensA].filter((t) => tokensB.has(t)).length;
  const union = new Set([...tokensA, ...tokensB]).size;

  return union === 0 ? 0 : intersection / union;
}

function partialContainScore(a, b) {
  if (a.includes(b) || b.includes(a)) return 1;

  const shortText = a.length < b.length ? a : b;
  const longText = a.length < b.length ? b : a;

  const shortTokens = shortText.split(" ");
  const longTokens = new Set(longText.split(" "));

  const matched = shortTokens.filter((t) => longTokens.has(t)).length;

  return shortTokens.length === 0 ? 0 : matched / shortTokens.length;
}

function normalizedEditSimilarity(a, b) {
  const maxLen = Math.max(a.length, b.length);

  if (maxLen === 0) return 1;

  const distance = levenshteinDistance(a, b);

  return 1 - distance / maxLen;
}

function levenshteinDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(0)
  );

  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;

      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[a.length][b.length];
}

function cleanText(text) {
  return text.replace(/\s+/g, " ").trim();
}

function createOverlay() {
  const overlay = document.createElement("div");

  overlay.id = "practice-quiz-helper-overlay";
  overlay.style.position = "fixed";
  overlay.style.right = "16px";
  overlay.style.bottom = "16px";
  overlay.style.zIndex = "999999";
  overlay.style.width = "360px";
  overlay.style.maxHeight = "420px";
  overlay.style.overflowY = "auto";
  overlay.style.background = "white";
  overlay.style.color = "black";
  overlay.style.border = "1px solid #ccc";
  overlay.style.borderRadius = "10px";
  overlay.style.boxShadow = "0 4px 16px rgba(0,0,0,0.25)";
  overlay.style.padding = "12px";
  overlay.style.fontFamily = "Arial, sans-serif";
  overlay.style.fontSize = "14px";

  overlay.innerHTML = `
    <strong>Practice Quiz Helper</strong>
    <div id="pqh-content" style="margin-top: 8px;">
      Waiting for question...
    </div>
  `;

  document.body.appendChild(overlay);
}

function updateOverlay(questionText, matches) {
  const content = document.getElementById("pqh-content");

  if (!content) return;

  if (!answerBank.length) {
    content.innerHTML = `No answer bank loaded. Upload CSV from the extension popup.`;
    return;
  }

  if (!matches.length) {
    content.innerHTML = `
      <div><b>Detected:</b> ${escapeHtml(questionText)}</div>
      <hr />
      <div>No close match found.</div>
    `;
    return;
  }

  content.innerHTML = `
    <div><b>Detected:</b> ${escapeHtml(questionText)}</div>
    <hr />
    ${matches
      .map(
        (m) => `
          <div style="margin-bottom: 10px;">
            <div><b>Answer:</b> ${escapeHtml(m.answer)}</div>
            <div style="font-size: 12px; opacity: 0.75;">
              Score: ${(m.score * 100).toFixed(1)}%
            </div>
            <div style="font-size: 12px; opacity: 0.75;">
              Matched Q: ${escapeHtml(m.question)}
            </div>
          </div>
        `
      )
      .join("")}
  `;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
