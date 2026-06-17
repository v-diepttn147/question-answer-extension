const statusEl = document.getElementById("status");
const questionInput = document.getElementById("questionInput");
const searchBtn = document.getElementById("searchBtn");
const resultEl = document.getElementById("result");

let answerBank = [];

loadCsvFromExtension();

searchBtn.addEventListener("click", () => {
  const question = questionInput.value.trim();

  if (!question) {
    resultEl.innerHTML = "Please enter a question.";
    return;
  }

  if (!answerBank.length) {
    resultEl.innerHTML = "Answer bank is not loaded.";
    return;
  }

  const matches = findBestMatches(question, answerBank, 3);

  if (!matches.length) {
    resultEl.innerHTML = "No close match found.";
    return;
  }

  resultEl.innerHTML = matches
    .map(
      (m, index) => `
        <div class="answer">
          <div><b>#${index + 1} Answer:</b> ${escapeHtml(m.answer)}</div>
          <div><b>Score:</b> ${(m.score * 100).toFixed(1)}%</div>
          <div><b>Matched question:</b> ${escapeHtml(m.question)}</div>
        </div>
      `,
    )
    .join("");
});

async function loadCsvFromExtension() {
  try {
    const url = chrome.runtime.getURL("answer-bank.csv");
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Failed to load CSV: ${response.status}`);
    }

    const csvText = await response.text();
    const rows = parseCsv(csvText);

    answerBank = rows
      .map((row) => ({
        question: row.question || row.Question || "",
        answer: row.answer || row.Answer || "",
      }))
      .filter((item) => item.question && item.answer);

    statusEl.textContent = `Loaded ${answerBank.length} Q&A pairs.`;
  } catch (error) {
    console.error(error);
    statusEl.textContent = "Failed to load answer-bank.csv.";
  }
}

function findBestMatches(question, bank, limit = 3) {
  return bank
    .map((item) => ({
      question: item.question,
      answer: item.answer,
      score: fuzzyScore(question, item.question),
    }))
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

  const intersection = [...tokensA].filter((token) =>
    tokensB.has(token),
  ).length;
  const union = new Set([...tokensA, ...tokensB]).size;

  return union === 0 ? 0 : intersection / union;
}

function partialContainScore(a, b) {
  if (a.includes(b) || b.includes(a)) return 1;

  const shortText = a.length < b.length ? a : b;
  const longText = a.length < b.length ? b : a;

  const shortTokens = shortText.split(" ");
  const longTokens = new Set(longText.split(" "));

  const matched = shortTokens.filter((token) => longTokens.has(token)).length;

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
    Array(b.length + 1).fill(0),
  );

  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;

      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }

  return dp[a.length][b.length];
}

function parseCsv(csvText) {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.trim());

  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row = {};

    headers.forEach((header, index) => {
      row[header] = values[index]?.trim() || "";
    });

    return row;
  });
}

function splitCsvLine(line) {
  const result = [];
  let current = "";
  let insideQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"' && nextChar === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
    } else if (char === "," && !insideQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }

  result.push(current);
  return result;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
