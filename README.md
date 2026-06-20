# Practice Quiz Helper

A small Chrome extension that reads quiz questions from supported pages, searches a local CSV answer bank, highlights the best answers, and copies the top answer to the clipboard when you run a manual search.

## Features

- Auto-detects quiz questions from AhaSlides pages.
- Falls back through several selectors and page blocks when class names change.
- Searches `answer-bank.csv` locally, without a server.
- Shows the top 3 closest answer matches.
- Makes answers visually prominent in the popup.
- Copies the top answer to the clipboard after you click **Find Answer** or paste/type a manual question.
- Allows manual question input when auto-detection is unavailable.
- Lets you drag-select an image-question region and OCR it with local Tesseract.

## Supported Pages

The extension is configured for:

- `https://*.ahaslides.com/*`
- `https://ahaslides.com/*`
- `https://*.ahaslides.eu/*`
- `https://ahaslides.eu/*`
- `http://localhost/*`
- `http://127.0.0.1/*`

Update `manifest.json` if you need to support another quiz host.

## Install In Chrome

1. Open Chrome and go to `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this project folder.
5. Open or reload the quiz page.
6. Click the extension icon.

After changing `manifest.json`, always reload the extension from `chrome://extensions`, then reload the quiz page.

## Usage

1. Open a supported quiz page.
2. Click the extension icon.
3. The detected question should appear in the text area.
4. The extension searches `answer-bank.csv`.
5. The top answer is highlighted. Click **Find Answer** to copy it to the clipboard.

If no question is detected, paste or type the question manually and click **Find Answer**.

## Image Question OCR

Native Tesseract cannot run directly inside a Chrome extension, so image OCR uses a small local helper server included in this repo.

1. Install Tesseract and the language packs you need.
   - Ubuntu/Debian: `sudo apt install tesseract-ocr tesseract-ocr-eng tesseract-ocr-vie`
   - macOS: `brew install tesseract tesseract-lang`
2. Start the local OCR helper:

```bash
python3 ocr-server.py
```

3. Open or reload the quiz page.
4. Click the extension icon.
5. Click **Select Image Region for OCR**.
6. Drag around the image question on the page.
7. Open the extension popup again after OCR completes.

The recognized text is stored as the current question and searched against `answer-bank.csv`.

## CSV Format

The extension expects `answer-bank.csv` to include at least these columns:

```csv
question,answer
"Question text","Answer text"
```

Extra columns are allowed. The current file includes columns such as `STT`, `question`, `Phân nhóm câu hỏi`, `Phân loại PnL`, and `answer`.

## Project Files

- `manifest.json`: Chrome extension configuration, permissions, and supported URL matches.
- `background.js`: Captures selected regions, crops screenshots, and sends them to local Tesseract OCR.
- `content.js`: Runs on quiz pages, detects the current question, and stores it in Chrome storage.
- `popup.html`: Popup UI and styles.
- `popup.js`: Loads the CSV, searches answers, renders results, and copies the top answer.
- `ocr-server.py`: Local HTTP helper that calls the installed `tesseract` command.
- `answer-bank.csv`: Local question and answer database.

## Troubleshooting

If the popup says no question was detected:

1. Reload the extension in `chrome://extensions`.
2. Reload the quiz page.
3. Make sure the page URL matches one of the patterns in `manifest.json`.
4. Open the popup again.

If Chrome shows a clipboard warning, reload the extension after confirming `clipboardWrite` is present in `manifest.json`.

If OCR says the local server is not running, start `python3 ocr-server.py` and try again.

If OCR returns an error about missing language data, install the matching Tesseract language pack or change the language setting in `background.js`.

## Notes

Chrome extension popups close automatically when they lose focus. This is browser behavior and cannot be disabled from normal popup code.
