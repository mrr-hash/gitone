const modeSelect = document.querySelector("#mode");
const customOptions = document.querySelector("#custom-options");
const scrapeButton = document.querySelector("#scrape");
const downloadButton = document.querySelector("#download");
const downloadImagesButton = document.querySelector("#download-images");
const downloadFilesButton = document.querySelector("#download-files");
const downloadMediaButton = document.querySelector("#download-media");
const downloadVideoButton = document.querySelector("#download-video");
const downloadAudioButton = document.querySelector("#download-audio");
const mediaActions = document.querySelector("#media-actions");
const mediaDialog = document.querySelector("#media-dialog");
const mediaFileSelect = document.querySelector("#media-file");
const mediaKindSelect = document.querySelector("#media-kind");
const saveMediaButton = document.querySelector("#save-media-file");
const copyButton = document.querySelector("#copy");
const presetList = document.querySelector("#preset-list");
const statusBox = document.querySelector("#status");
const resultsBox = document.querySelector("#results");
const textOptions = document.querySelector("#text-options");
let records = [];
let pageTitle = "page";
let downloadableMedia = [];
let visibleMedia = [];
const selectedFileIndexes = new Set();

const extensionEnabledToggle = document.querySelector("#extension-enabled");
const extensionStateReady = chrome.storage.local.get({ scraperEnabled: true }).then(({ scraperEnabled }) => {
  extensionEnabledToggle.checked = scraperEnabled;
  updateExtensionState();
});
extensionEnabledToggle.addEventListener("change", async () => {
  await extensionStateReady;
  await chrome.storage.local.set({ scraperEnabled: extensionEnabledToggle.checked });
  updateExtensionState();
});

function updateExtensionState() {
  const enabled = extensionEnabledToggle.checked;
  for (const button of [scrapeButton, downloadButton, copyButton, downloadImagesButton, downloadFilesButton, downloadMediaButton, downloadVideoButton, downloadAudioButton]) {
    if (button) button.disabled = !enabled || button.dataset.busy === "true";
  }
  document.querySelector(".extension-toggle strong").textContent = enabled ? "Scraper is on" : "Scraper is off";
  statusBox.textContent = enabled ? "Ready to scan the current page." : "Turn the scraper on to scan a page.";
}

modeSelect.addEventListener("change", () => {
  customOptions.hidden = modeSelect.value !== "custom";
  textOptions.hidden = modeSelect.value !== "text";
  mediaActions.hidden = !["video", "audio"].includes(modeSelect.value);
  downloadVideoButton.hidden = modeSelect.value !== "video";
  downloadAudioButton.hidden = modeSelect.value !== "audio";
  if (modeSelect.value === "custom" && !presetList.dataset.loaded) refreshPresets().then(() => { presetList.dataset.loaded = "true"; });
});

document.querySelector("#crawl-site").addEventListener("change", (event) => {
  document.querySelector("#crawl-options").hidden = !event.target.checked;
});

scrapeButton.addEventListener("click", async () => {
  const crawling = document.querySelector("#crawl-site").checked;
  const maxPages = Number(document.querySelector("#page-limit").value);
  setStatus(crawling ? `Scanning up to ${maxPages} same-site pages…` : document.querySelector("#auto-scroll").checked ? "Loading page content, then scanning…" : "Scanning the current page…");
  scrapeButton.disabled = true;
  downloadButton.disabled = true;
  copyButton.disabled = true;
  downloadImagesButton.hidden = true;
  downloadFilesButton.hidden = true;
  downloadMediaButton.hidden = true;
  mediaActions.hidden = true;
  resultsBox.hidden = true;
  records = [];
  selectedFileIndexes.clear();
  document.querySelector("#preview-filter").value = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab was found.");
    pageTitle = tab.title || "page";
    const config = {
      mode: modeSelect.value,
      itemSelector: document.querySelector("#item-selector").value.trim(),
      textSelector: document.querySelector("#text-selector").value.trim(),
      autoScroll: document.querySelector("#auto-scroll").checked,
      crawl: crawling,
      maxPages,
      crawlPrefix: document.querySelector("#crawl-prefix").value.trim(),
      crawlDelay: Number(document.querySelector("#crawl-delay").value),
      removeDuplicates: document.querySelector("#deduplicate").checked,
      fields: parseFields(document.querySelector("#fields").value)
    };
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
      args: [config]
    });
    const scanResult = injected.result || { records: [], pagesVisited: 1, pagesFailed: 0, robotsBlocked: 0 };
    records = scanResult.records || [];
    if (!records.length) {
      setStatus(modeSelect.value === "audio" || modeSelect.value === "video"
        ? `No direct ${modeSelect.value} files were found. This page may load media through a player or stream that does not expose a downloadable file.`
        : `No data found across ${scanResult.pagesVisited} page${scanResult.pagesVisited === 1 ? "" : "s"}. Try another collection type or selector.`);
      return;
    }
    renderPreview(records);
    const fieldCount = new Set(records.flatMap((record) => Object.keys(record))).size;
    const pageCount = scanResult.pagesVisited || new Set(records.map((record) => record.SourcePage).filter(Boolean)).size || 1;
    document.querySelector("#count").textContent = `${records.length.toLocaleString()} records · ${fieldCount} fields`;
    resultsBox.hidden = false;
    downloadButton.disabled = false;
    copyButton.disabled = false;
    downloadImagesButton.hidden = modeSelect.value !== "images";
    downloadFilesButton.hidden = modeSelect.value !== "files";
    downloadFilesButton.disabled = modeSelect.value === "files";
    if (modeSelect.value === "files") updateFileDownloadLabel();
    downloadMediaButton.hidden = !["video", "audio"].includes(modeSelect.value);
    mediaActions.hidden = !["video", "audio"].includes(modeSelect.value);
    downloadVideoButton.hidden = modeSelect.value !== "video";
    downloadAudioButton.hidden = modeSelect.value !== "audio";
    downloadVideoButton.disabled = modeSelect.value !== "video" || !records.some((record) => record.Type === "video" && /^https?:\/\//i.test(record.Source) && mediaFileExtension(record));
    downloadAudioButton.disabled = modeSelect.value !== "audio" || !records.some((record) => record.Type === "audio" && /^https?:\/\//i.test(record.Source) && mediaFileExtension(record));
    document.querySelector("#video-count").textContent = `${records.filter((record) => record.Type === "video" && /^https?:\/\//i.test(record.Source) && mediaFileExtension(record)).length} files found`;
    document.querySelector("#audio-count").textContent = `${records.filter((record) => record.Type === "audio" && /^https?:\/\//i.test(record.Source) && mediaFileExtension(record)).length} files found`;
    const failedText = scanResult.pagesFailed ? ` ${scanResult.pagesFailed} page request${scanResult.pagesFailed === 1 ? "" : "s"} could not be read.` : "";
    const robotsText = scanResult.robotsBlocked ? ` ${scanResult.robotsBlocked} page${scanResult.robotsBlocked === 1 ? " was" : "s were"} skipped by robots.txt.` : "";
    setStatus(`Preview ready from ${pageCount} page${pageCount === 1 ? "" : "s"}.${failedText}${robotsText}`);
  } catch (error) {
    setStatus(error.message || "Could not read this page. Open a regular website and try again.", true);
  } finally {
    scrapeButton.disabled = false;
  }
});

downloadMediaButton.addEventListener("click", () => {
  downloadableMedia = records.filter((record) => record.Type === modeSelect.value && /^https?:\/\//i.test(record.Source) && mediaFileExtension(record) && !/\.(?:m3u8|mpd|m4s|ts)(?:$|[?#])/i.test(record.Source));
  const unique = new Map(downloadableMedia.map((record) => [`${record.Type}:${record.Source}`, record]));
  downloadableMedia = [...unique.values()];
  renderMediaChoices();
  mediaDialog.showModal();
});

downloadVideoButton.addEventListener("click", () => openMediaPicker("video"));
downloadAudioButton.addEventListener("click", () => openMediaPicker("audio"));

function openMediaPicker(kind) {
  downloadableMedia = records.filter((record) => ["audio", "video"].includes(record.Type) && /^https?:\/\//i.test(record.Source) && mediaFileExtension(record) && !/\.(?:m3u8|mpd|m4s|ts)(?:$|[?#])/i.test(record.Source));
  const unique = new Map(downloadableMedia.map((record) => [`${record.Type}:${record.Source}`, record]));
  downloadableMedia = [...unique.values()];
  mediaKindSelect.value = kind;
  renderMediaChoices();
  mediaDialog.showModal();
}

mediaKindSelect.addEventListener("change", renderMediaChoices);

function renderMediaChoices() {
  const kind = mediaKindSelect.value;
  visibleMedia = downloadableMedia.filter((record) => record.Type === kind);
  mediaFileSelect.replaceChildren();
  visibleMedia.forEach((record, index) => {
    const address = new URL(record.Source);
    const quality = record.Quality || (record.Width && record.Height ? `${record.Height}p` : "");
    const duration = Number.isFinite(Number(record.DurationSeconds)) && Number(record.DurationSeconds) > 0
      ? `${Math.floor(record.DurationSeconds / 60)}:${String(Math.floor(record.DurationSeconds % 60)).padStart(2, "0")}` : "";
    const parts = [record.Type, quality, record.Format || mediaFileExtension(record).toUpperCase(), duration];
    const label = `${parts.filter(Boolean).join(" · ")} · ${address.hostname}${address.pathname}`;
    mediaFileSelect.add(new Option(label.slice(0, 120), String(index)));
  });
  const hasDirectMedia = visibleMedia.length > 0;
  mediaFileSelect.disabled = !hasDirectMedia;
  saveMediaButton.disabled = !hasDirectMedia;
  document.querySelector("#media-note").textContent = hasDirectMedia
    ? "Downloads the selected original file. No audio extraction or format conversion is performed."
    : `No direct ${kind} file with a recognizable format is exposed on this page.`;
}

saveMediaButton.addEventListener("click", async () => {
  const selected = visibleMedia[Number(mediaFileSelect.value)];
  if (!selected) return;
  saveMediaButton.disabled = true;
  try {
    const parsed = new URL(selected.Source);
    let filename = decodeURIComponent(parsed.pathname.split("/").pop() || selected.Name || "media").replace(/[<>:"/\\|?*]/g, "_").slice(-120);
    const extension = mediaFileExtension(selected);
    if (!/\.[a-z0-9]{2,8}$/i.test(filename) && extension) filename = `${filename || "media"}.${extension}`;
    await chrome.downloads.download({ url: selected.Source, filename: `page-scrape-media/${filename || "media"}`, saveAs: true });
    mediaDialog.close();
    setStatus("Media download started in its original format.");
  } catch (error) {
    document.querySelector("#media-note").textContent = error.message || "The media URL could not be downloaded.";
  } finally {
    saveMediaButton.disabled = downloadableMedia.length === 0;
  }
});

function mediaFileExtension(media) {
  const supported = new Set(["3g2", "3gp", "amv", "asf", "avi", "drc", "f4v", "flv", "m2v", "m2ts", "m4v", "mkv", "mng", "mov", "mp2", "mp4", "mpe", "mpeg", "mpg", "mpv", "mxf", "nsv", "ogv", "qt", "rm", "rmvb", "roq", "svi", "vob", "webm", "wmv", "yuv", "mp3", "m4a", "m4b", "m4p", "m4r", "aac", "adts", "aif", "aiff", "aifc", "amr", "ape", "au", "caf", "dss", "dvf", "gsm", "mka", "midi", "mid", "mmf", "mpc", "msv", "oga", "ogg", "opus", "ra", "ram", "raw", "rf64", "sln", "tta", "voc", "vox", "wav", "wma", "wv", "8svx", "weba"]);
  try {
    const pathExtension = new URL(media.Source).pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
    if (pathExtension && supported.has(pathExtension)) return pathExtension;
  } catch { return ""; }
  const mimeExtensions = {
    "video/mp4": "mp4", "video/x-matroska": "mkv", "video/mkv": "mkv", "video/webm": "webm", "video/ogg": "ogv", "video/quicktime": "mov", "video/x-msvideo": "avi", "video/3gpp": "3gp",
    "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/wav": "wav", "audio/x-wav": "wav", "audio/flac": "flac", "audio/opus": "opus", "audio/webm": "weba"
  };
  return mimeExtensions[(media.MimeType || "").split(";")[0].trim().toLowerCase()] || "";
}

document.querySelector("#save-preset").addEventListener("click", async () => {
  const name = document.querySelector("#preset-name").value.trim();
  const fields = parseFields(document.querySelector("#fields").value);
  if (!name || !fields.length) return setStatus("Enter a setup name and at least one valid field.", true);
  const { scraperPresets = {} } = await chrome.storage.local.get("scraperPresets");
  scraperPresets[name] = { itemSelector: document.querySelector("#item-selector").value.trim(), fields: document.querySelector("#fields").value };
  await chrome.storage.local.set({ scraperPresets });
  await refreshPresets(name);
  setStatus(`Saved setup: ${name}`);
});

presetList.addEventListener("change", async () => {
  const { scraperPresets = {} } = await chrome.storage.local.get("scraperPresets");
  const preset = scraperPresets[presetList.value];
  if (!preset) return;
  document.querySelector("#item-selector").value = preset.itemSelector || "";
  document.querySelector("#fields").value = preset.fields || "";
  document.querySelector("#preset-name").value = presetList.value;
  modeSelect.value = "custom";
  modeSelect.dispatchEvent(new Event("change"));
  document.querySelector("#delete-preset").disabled = false;
  setStatus(`Loaded setup: ${presetList.value}`);
});

document.querySelector("#delete-preset").addEventListener("click", async () => {
  const name = presetList.value;
  if (!name) return;
  const { scraperPresets = {} } = await chrome.storage.local.get("scraperPresets");
  delete scraperPresets[name];
  await chrome.storage.local.set({ scraperPresets });
  await refreshPresets();
  document.querySelector("#preset-name").value = "";
  setStatus(`Deleted setup: ${name}`);
});

async function refreshPresets(selected = "") {
  const { scraperPresets = {} } = await chrome.storage.local.get("scraperPresets");
  presetList.replaceChildren(new Option("Choose a saved setup", ""));
  for (const name of Object.keys(scraperPresets).sort((a, b) => a.localeCompare(b))) {
    presetList.add(new Option(name, name));
  }
  presetList.value = selected;
  document.querySelector("#delete-preset").disabled = !selected;
}

downloadFilesButton.addEventListener("click", async () => {
  const selected = records.filter((record, index) => record.Source && selectedFileIndexes.has(Number(record.Index ?? index + 1)));
  if (!selected.length) return setStatus("Select at least one file in the results table.", true);
  let started = 0;
  for (const record of selected) {
    try {
      const name = (record.Name || "download").replace(/[<>:"/\\|?*]/g, "_").slice(-120);
      await chrome.downloads.download({ url: record.Source, filename: `page-scrape-files/${name}`, conflictAction: "uniquify" });
      started++;
    } catch { /* Continue with other selected files if one URL fails. */ }
  }
  setStatus(`Started ${started} of ${selected.length} selected file downloads.`, started === 0);
});

downloadImagesButton.addEventListener("click", async () => {
  const urls = [...new Set(records.map((record) => record.URL).filter((url) => /^https?:\/\//i.test(url)))];
  if (!urls.length) return setStatus("No downloadable image URLs were found.", true);
  downloadImagesButton.disabled = true;
  let started = 0;
  for (const url of urls) {
    try {
      const parsed = new URL(url);
      const leaf = decodeURIComponent(parsed.pathname.split("/").pop() || "image").replace(/[<>:"/\\|?*]/g, "_").slice(-120);
      await chrome.downloads.download({ url, filename: `page-scrape-images/${leaf || "image"}`, conflictAction: "uniquify" });
      started++;
    } catch { /* A failed image URL should not prevent the other downloads. */ }
  }
  setStatus(`Started ${started} of ${urls.length} image downloads${started < urls.length ? "; some URLs could not be downloaded" : ""}.`, started === 0);
  downloadImagesButton.disabled = false;
});

downloadButton.addEventListener("click", async () => {
  if (!records.length) return;
  const format = document.querySelector("#format").value;
  const content = format === "json" ? JSON.stringify(records, null, 2) : toDelimited(records, format === "tsv" ? "\t" : ",");
  const mime = format === "json" ? "application/json" : format === "tsv" ? "text/tab-separated-values;charset=utf-8" : "text/csv;charset=utf-8";
  const blobUrl = URL.createObjectURL(new Blob(["\uFEFF", content], { type: mime }));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const safeTitle = pageTitle.replace(/[<>:"/\\|?*]/g, "_").trim().slice(0, 70) || "page";
  try {
    await chrome.downloads.download({ url: blobUrl, filename: `${safeTitle}-scrape-${stamp}.${format}`, saveAs: true });
    setStatus("Download started.");
  } catch (error) {
    setStatus(error.message || "Download failed.", true);
  } finally {
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  }
});

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(records, null, 2));
    setStatus("Copied results as JSON.");
  } catch {
    setStatus("Could not copy to clipboard. Use Download data instead.", true);
  }
});

function parseFields(value) {
  return value.split(/\r?\n/).map((line) => {
    const [name, selector, type = ""] = line.split("|").map((part) => part.trim());
    return name && selector ? { name, selector, type: type.toLowerCase() } : null;
  }).filter(Boolean);
}

function renderPreview(rows) {
  const table = document.querySelector("#preview");
  if (modeSelect.value === "files") {
    rows = rows.map((row, index) => ({ Select: `<input class="file-select" id="file-${row.Index ?? index + 1}" type="checkbox" aria-label="Select ${row.Name || "file"}">`, ...row }));
  }
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const head = document.createElement("thead");
  const headRow = document.createElement("tr");
  for (const column of columns) {
    const th = document.createElement("th");
    th.textContent = column;
    headRow.append(th);
  }
  head.append(headRow);
  const body = document.createElement("tbody");
  for (const row of rows.slice(0, 15)) {
    const tr = document.createElement("tr");
    for (const column of columns) {
      const td = document.createElement("td");
      if (column === "Select" && modeSelect.value === "files") {
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "file-select";
        checkbox.dataset.index = String(row.Index ?? "");
        checkbox.checked = selectedFileIndexes.has(Number(row.Index));
        checkbox.setAttribute("aria-label", `Select ${row.Name || "file"}`);
        checkbox.addEventListener("change", () => {
          if (checkbox.checked) selectedFileIndexes.add(Number(checkbox.dataset.index));
          else selectedFileIndexes.delete(Number(checkbox.dataset.index));
          updateFileDownloadLabel();
        });
        td.append(checkbox);
      } else td.textContent = String(row[column] ?? "");
      tr.append(td);
    }
    body.append(tr);
  }
  table.replaceChildren(head, body);
}

function updateFileDownloadLabel() {
  const count = selectedFileIndexes.size;
  downloadFilesButton.textContent = count ? `Download ${count} selected` : "Select files to download";
  downloadFilesButton.disabled = count === 0;
}

document.querySelector("#preview-filter").addEventListener("input", () => {
  const query = document.querySelector("#preview-filter").value.trim().toLowerCase();
  const filtered = query ? records.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(query))) : records;
  renderPreview(filtered);
});

function toDelimited(rows, delimiter) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  return [columns.map(quote).join(delimiter), ...rows.map((row) => columns.map((key) => quote(row[key])).join(delimiter))].join("\r\n");
}

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle("error", isError);
}

// This function runs in the page, so it must not depend on variables outside it.
async function scrapePage(config) {
  let document = window.document;
  let currentPageUrl = location.href;
  const deepQueryAll = (root, selector) => {
    const matches = [];
    const seenRoots = new Set();
    const visit = (scope) => {
      if (!scope || seenRoots.has(scope)) return;
      seenRoots.add(scope);
      matches.push(...scope.querySelectorAll(selector));
      for (const element of scope.querySelectorAll("*")) if (element.shadowRoot) visit(element.shadowRoot);
    };
    visit(root);
    return [...new Set(matches)];
  };
  const deepQueryOne = (root, selector) => deepQueryAll(root, selector)[0] || null;
  const cleanText = (node) => (node?.innerText || node?.textContent || "").trim().replace(/\s+/g, " ");
  const pageText = () => [document.body?.innerText || document.body?.textContent || "", ...deepQueryAll(document, "*").filter((element) => element.shadowRoot).map((element) => element.shadowRoot.innerText || element.shadowRoot.textContent || "")].join(" ");
  const absolute = (value) => {
    try { return new URL(value, document.baseURI).href; } catch { return value || ""; }
  };
  const extractValue = (node, type) => {
    if (!node) return "";
    if (type === "html") return node.innerHTML;
    if (type === "value") return node.value ?? node.getAttribute("value") ?? "";
    if (type === "href") return absolute(node.getAttribute("href") || "");
    if (type === "src") return absolute(node.currentSrc || node.getAttribute("src") || "");
    if (type.startsWith("attr:")) return node.getAttribute(type.slice(5)) || "";
    if (node.matches("a[href]")) return absolute(node.getAttribute("href"));
    if (node.matches("img[src]")) return absolute(node.currentSrc || node.getAttribute("src"));
    return cleanText(node);
  };

  if (config.autoScroll && config.mode === "messages") {
    const scrollables = deepQueryAll(document, "*").filter((element) => {
      const style = getComputedStyle(element);
      return /(auto|scroll)/.test(`${style.overflowY} ${style.overflow}`) && element.scrollHeight > element.clientHeight + 100;
    }).sort((a, b) => b.scrollHeight - a.scrollHeight);
    const container = scrollables[0] || document.scrollingElement;
    let previousHeight = 0;
    let stableRounds = 0;
    for (let step = 0; step < 24; step++) {
      container.scrollTop = 0;
      await new Promise((resolve) => setTimeout(resolve, 250));
      const height = container.scrollHeight;
      stableRounds = height === previousHeight ? stableRounds + 1 : 0;
      previousHeight = height;
      if (stableRounds >= 3) break;
    }
  } else if (config.autoScroll) {
    const originalX = window.scrollX;
    const originalY = window.scrollY;
    let stableHeight = 0;
    for (let step = 0; step < 18; step++) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((resolve) => setTimeout(resolve, 140));
      const height = document.documentElement.scrollHeight;
      stableHeight = height === stableHeight ? stableHeight + 1 : 0;
      if (stableHeight >= 3) break;
    }
    window.scrollTo(originalX, originalY);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const extractPage = (pageUrl) => {
    currentPageUrl = pageUrl;
  if (config.mode === "text") {
    const selector = config.textSelector || "h1, h2, h3, p, li, blockquote, figcaption";
    return deepQueryAll(document, selector).map((node, index) => ({ Index: index + 1, Element: node.tagName.toLowerCase(), Text: cleanText(node) }))
      .filter((record) => record.Text);
  }

  if (config.mode === "messages") {
    const selectors = [
      '[data-testid*="msg-container"]', '[data-testid*="message"]',
      '[data-message-id]', '[data-list-item-id*="chat-messages"]',
      '[role="listitem"]', '[role="article"]', 'article'
    ];
    const candidates = [...new Set(selectors.flatMap((selector) => deepQueryAll(document, selector)))];
    const visible = candidates.filter((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    });
    const messages = visible.map((node) => {
      const text = cleanText(node);
      const time = node.querySelector("time")?.dateTime || cleanText(node.querySelector("time"));
      const author = node.getAttribute("data-pre-plain-text") || node.querySelector('[data-testid*="author"], [class*="author"], [class*="username"]')?.textContent?.trim() || "";
      return { Time: time, Author: author, Message: text, Source: location.href };
    }).filter((row) => row.Message && row.Message.length < 10000);
    const seen = new Set();
    return messages.filter((row) => {
      const key = `${row.Time}|${row.Author}|${row.Message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(-5000);
  }

  if (config.mode === "headings") {
    return deepQueryAll(document, "h1, h2, h3, h4, h5, h6").map((node, index) => ({ Index: index + 1, Level: node.tagName.toLowerCase(), Text: cleanText(node) }))
      .filter((record) => record.Text);
  }

  if (config.mode === "tables") {
    return deepQueryAll(document, "table").flatMap((table, tableIndex) => {
      const rows = [...table.querySelectorAll("tr")];
      if (!rows.length) return [];
      let headers = [...rows[0].querySelectorAll("th")].map(cleanText);
      const dataRows = headers.length ? rows.slice(1) : rows;
      if (!headers.length) headers = [...rows[0].querySelectorAll("td")].map((_, index) => `Column ${index + 1}`);
      return dataRows.map((row) => {
        const cells = [...row.querySelectorAll("th, td")];
        const record = { Table: cleanText(table.querySelector("caption")) || `Table ${tableIndex + 1}` };
        headers.forEach((header, index) => { record[header || `Column ${index + 1}`] = cleanText(cells[index]); });
        return record;
      }).filter((record) => Object.keys(record).length > 1);
    });
  }

  if (config.mode === "links") {
    return deepQueryAll(document, "a[href]").map((link) => ({ Text: cleanText(link), URL: absolute(link.getAttribute("href")) }))
      .filter((record) => record.Text || record.URL);
  }

  if (config.mode === "images") {
    return deepQueryAll(document, "img").map((image, index) => ({ Index: index + 1, Alt: image.alt || "", Title: image.title || "", Width: image.naturalWidth || image.width || "", Height: image.naturalHeight || image.height || "", URL: absolute(image.currentSrc || image.getAttribute("src")) }))
      .filter((record) => record.URL);
  }

  if (["video", "audio"].includes(config.mode)) {
    const seen = new Set();
    const records = [];
    const audioExtensions = new Set(["mp3", "m4a", "m4b", "m4p", "m4r", "aac", "adts", "aif", "aiff", "aifc", "amr", "ape", "au", "caf", "dss", "dvf", "gsm", "mka", "midi", "mid", "mmf", "mpc", "msv", "oga", "ogg", "opus", "ra", "ram", "raw", "rf64", "sln", "tta", "voc", "vox", "wav", "wma", "wv", "8svx", "weba"]);
    const videoExtensions = new Set(["3g2", "3gp", "amv", "asf", "avi", "drc", "f4v", "flv", "m2v", "m2ts", "m4v", "mkv", "mng", "mov", "mp2", "mp4", "mpe", "mpeg", "mpg", "mpv", "mxf", "nsv", "ogg", "ogv", "qt", "rm", "rmvb", "roq", "svi", "vob", "webm", "wmv", "yuv"]);
    const inferFormat = (url, mime) => {
      const extension = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
      if (extension && (audioExtensions.has(extension) || videoExtensions.has(extension))) return extension.toUpperCase();
      const type = (mime || "").split(";")[0].trim().toLowerCase();
      return ({ "video/mp4": "MP4", "video/x-matroska": "MKV", "video/mkv": "MKV", "video/webm": "WEBM", "video/quicktime": "MOV", "video/x-msvideo": "AVI", "audio/mpeg": "MP3", "audio/mp4": "M4A", "audio/aac": "AAC", "audio/ogg": "OGG", "audio/wav": "WAV", "audio/x-wav": "WAV", "audio/flac": "FLAC", "audio/opus": "OPUS", "audio/webm": "WEBA" })[type] || "";
    };
    const inferQuality = (source, node, media) => {
      const explicit = [node.getAttribute("label"), node.getAttribute("data-quality"), node.getAttribute("data-res"), node.getAttribute("res"), cleanText(node), source].filter(Boolean).join(" ");
      const match = explicit.match(/\b(144|240|360|480|540|720|1080|1440|2160)p\b/i);
      if (match) return `${match[1]}p`;
      const activeSource = !node.matches("source") || node.src === media?.currentSrc;
      return activeSource && media?.tagName === "VIDEO" && media.videoHeight ? `${media.videoHeight}p` : "";
    };
    const addMedia = (source, hintedType = "", mimeType = "", details = {}) => {
      if (!source) return;
      const url = absolute(source);
      if (/\.(?:m3u8|mpd|m4s|ts)(?:$|[?#])/i.test(url)) return;
      const parsed = new URL(url);
      const extension = parsed.pathname.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase() || "";
      const normalizedMime = (mimeType || "").split(";")[0].trim().toLowerCase();
      const type = hintedType || (normalizedMime.startsWith("audio/") || audioExtensions.has(extension) ? "audio" : normalizedMime.startsWith("video/") || videoExtensions.has(extension) ? "video" : "");
      if (!["audio", "video"].includes(type)) return;
      const key = `${type}:${url}`;
      if (seen.has(key)) return;
      seen.add(key);
      records.push({ Type: type, MimeType: mimeType, Format: inferFormat(url, mimeType), Source: url, ...details });
    };

    for (const [index, node] of deepQueryAll(document, "audio, video, audio source, video source, [data-audio], [data-video], [data-media], [data-src], [data-url]").entries()) {
      const media = node.matches("source") ? node.parentElement : node;
      const source = node.currentSrc || node.getAttribute("src") || node.getAttribute("data-src") || node.getAttribute("data-url") || node.getAttribute("data-audio") || node.getAttribute("data-video") || node.getAttribute("data-media") || media?.currentSrc || media?.getAttribute("src") || "";
      const poster = media?.getAttribute("poster") || "";
      const mimeType = node.getAttribute("type") || media?.getAttribute("type") || "";
      const width = media?.tagName === "VIDEO" && (!node.matches("source") || node.src === media.currentSrc) ? media.videoWidth || "" : "";
      const height = media?.tagName === "VIDEO" && (!node.matches("source") || node.src === media.currentSrc) ? media.videoHeight || "" : "";
      addMedia(source, media?.tagName.toLowerCase(), mimeType, { Index: index + 1, Quality: inferQuality(source, node, media), Width: width, Height: height, Poster: poster ? absolute(poster) : "", DurationSeconds: Number.isFinite(media?.duration) ? media.duration : "" });
    }
    const mediaHints = 'a[href], link[as="audio"][href], link[as="video"][href], meta[property="og:audio"], meta[property="og:video"], meta[property="og:audio:url"], meta[property="og:video:url"], meta[name="twitter:player:stream"], [data-audio], [data-video], [data-media], [data-src], [data-url]';
    for (const [index, node] of deepQueryAll(document, mediaHints).entries()) {
      const source = node.getAttribute("href") || node.getAttribute("content") || node.getAttribute("src") || node.getAttribute("data-src") || node.getAttribute("data-url") || node.getAttribute("data-audio") || node.getAttribute("data-video") || node.getAttribute("data-media") || "";
      const hint = (node.getAttribute("as") || node.getAttribute("property") || node.getAttribute("name") || "").toLowerCase();
      const typeHint = hint.includes("audio") ? "audio" : hint.includes("video") ? "video" : "";
      const mimeType = node.getAttribute("type") || "";
      const url = absolute(source);
      const extension = new URL(url).pathname.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase() || "";
      const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
      const inferredType = typeHint || (normalizedMime.startsWith("video/") || videoExtensions.has(extension) ? "video" : normalizedMime.startsWith("audio/") || audioExtensions.has(extension) ? "audio" : "");
      if (inferredType) addMedia(source, inferredType, mimeType, { Index: records.length + index + 1, Quality: inferQuality(source, node, null), Width: node.getAttribute("width") || "", Height: node.getAttribute("height") || "", Poster: "", DurationSeconds: "" });
    }
    for (const [index, link] of deepQueryAll(document, "a[href], source[src], audio[src], video[src]").entries()) {
      const source = link.getAttribute("href") || link.getAttribute("src") || "";
      const mime = link.getAttribute("type") || "";
      let extension = "";
      try { extension = new URL(absolute(source)).pathname.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase() || ""; } catch { continue; }
      const type = audioExtensions.has(extension) || mime.startsWith("audio/") ? "audio" : videoExtensions.has(extension) || mime.startsWith("video/") ? "video" : "";
      if (type === config.mode) addMedia(source, type, mime, { Index: records.length + index + 1, Name: link.getAttribute("download") || cleanText(link), Quality: inferQuality(source, link, null), Width: "", Height: "", Poster: "", DurationSeconds: "" });
    }
    const desiredType = config.mode;
    return records.filter((record) => record.Type === desiredType).map((record, index) => ({ Index: record.Index || index + 1, ...record }));
  }

  if (config.mode === "files") {
    const extensions = new Set("pdf zip rar 7z doc docx xls xlsx ppt pptx txt csv json xml apk exe msi dmg mp3 m4a aac wav ogg opus flac mp4 m4v mkv webm mov avi jpg jpeg png gif webp svg".split(" "));
    const found = new Map();
    for (const node of deepQueryAll(document, "a[href], img[src], source[src], video[src], audio[src], iframe[src], embed[src], object[data]")) {
      const raw = node.getAttribute("href") || node.getAttribute("src") || node.getAttribute("data") || "";
      if (!raw) continue;
      const url = absolute(raw);
      if (!/^https?:/i.test(url)) continue;
      let parsed;
      try { parsed = new URL(url); } catch { continue; }
      const extension = parsed.pathname.match(/\.([a-z0-9]{2,8})$/i)?.[1]?.toLowerCase() || "";
      const downloadName = node.getAttribute("download") || "";
      if (!extensions.has(extension) && !downloadName) continue;
      const name = downloadName || decodeURIComponent(parsed.pathname.split("/").pop() || "file");
      found.set(url, { Name: name, Type: extension ? extension.toUpperCase() : "File", Source: url, LinkText: cleanText(node) });
    }
    return [...found.values()];
  }

  if (config.mode === "metadata") {
    const data = deepQueryAll(document, "meta[name], meta[property], link[rel='canonical']").map((node) => ({
      Name: node.getAttribute("name") || node.getAttribute("property") || node.getAttribute("rel") || "",
      Content: node.getAttribute("content") || node.getAttribute("href") || ""
    })).filter((record) => record.Content);
    data.unshift({ Name: "title", Content: document.title }, { Name: "url", Content: currentPageUrl }, { Name: "description", Content: deepQueryOne(document, 'meta[name="description"]')?.content || "" });
    return data.filter((record) => record.Content);
  }

  if (config.mode === "structured") {
    const records = [];
    for (const script of deepQueryAll(document, 'script[type="application/ld+json"]')) {
      try {
        const parsed = JSON.parse(script.textContent || "null");
        const queue = (Array.isArray(parsed) ? parsed : [parsed]).filter(Boolean);
        while (queue.length) {
          const item = queue.shift();
          if (Array.isArray(item)) { queue.push(...item); continue; }
          if (!item || typeof item !== "object") continue;
          if (Array.isArray(item["@graph"])) queue.push(...item["@graph"]);
          records.push({ Type: Array.isArray(item["@type"]) ? item["@type"].join(", ") : item["@type"] || "JSON-LD", Name: item.name || item.headline || "", Data: JSON.stringify(item) });
        }
      } catch { /* Ignore malformed JSON-LD blocks and keep scanning the rest. */ }
    }
    return records.map((record, index) => ({ Index: index + 1, ...record }));
  }

  if (config.mode === "forms") {
    const records = [];
    for (const [formIndex, form] of deepQueryAll(document, "form").entries()) {
      const formName = form.name || form.id || `Form ${formIndex + 1}`;
      for (const field of deepQueryAll(form, "input, select, textarea")) {
        const type = (field.type || field.tagName).toLowerCase();
        if (["password", "hidden", "file", "submit", "reset", "button"].includes(type)) continue;
        const label = field.labels?.[0]?.innerText?.trim() || field.getAttribute("aria-label") || field.name || field.id || type;
        const value = type === "checkbox" || type === "radio" ? String(field.checked) : field.tagName === "SELECT" && field.multiple ? [...field.selectedOptions].map((option) => cleanText(option)).join(", ") : field.value || "";
        records.push({ Form: formName, Label: label, Name: field.name || "", Type: type, Required: field.required, Value: value });
      }
    }
    return records;
  }

  if (config.mode === "emails") {
    const text = pageText();
    const found = new Set([...text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((match) => match[0]));
    for (const link of deepQueryAll(document, 'a[href^="mailto:"]')) {
      const address = link.getAttribute("href").slice(7).split(/[?;]/, 1)[0];
      if (address) {
        try { found.add(decodeURIComponent(address)); } catch { found.add(address); }
      }
    }
    return [...found].map((email, index) => ({ Index: index + 1, Email: email }));
  }

  if (config.mode === "phones") {
    const text = pageText();
    const matches = text.match(/\+?\d[\d\s().-]{5,}\d/g) || [];
    const found = new Set(matches.map((value) => value.trim()).filter((value) => {
      const digits = value.replace(/\D/g, "");
      return digits.length >= 7 && digits.length <= 15;
    }));
    for (const link of deepQueryAll(document, 'a[href^="tel:"]')) {
      const phone = link.getAttribute("href").slice(4).trim();
      if (phone) found.add(phone);
    }
    return [...found].map((phone, index) => ({ Index: index + 1, Phone: phone }));
  }

  if (config.mode === "prices") {
    const text = pageText();
    const currencyPattern = /(?:[$€£¥₹৳]\s?\d[\d,.]*(?:\s?\d)?|\b(?:USD|EUR|GBP|BDT|INR|CAD|AUD)\s?\d[\d,.]*|\d[\d,.]*\s?(?:USD|EUR|GBP|BDT|INR|CAD|AUD)\b)/gi;
    const found = new Set((text.match(currencyPattern) || []).map((price) => price.trim().replace(/\s+/g, " ")));
    return [...found].map((price, index) => ({ Index: index + 1, Price: price }));
  }

  if (config.mode === "custom") {
    if (!config.fields.length) throw new Error("Add at least one field as Name | CSS selector | value type.");
    const items = config.itemSelector ? deepQueryAll(document, config.itemSelector) : [document];
    return items.map((item) => {
      const record = {};
      for (const field of config.fields) {
        const node = deepQueryOne(item, field.selector);
        record[field.name] = extractValue(node, field.type);
      }
      return record;
    }).filter((record) => Object.values(record).some(Boolean));
  }
  return [];
  };

  const initialUrl = new URL(location.href);
  initialUrl.hash = "";
  const startUrl = initialUrl.href;
  const startOrigin = initialUrl.origin;
  const pageLimit = config.crawl ? Math.min(Math.max(Number(config.maxPages) || 25, 1), 100) : 1;
  let crawlDelay = Math.min(Math.max(Number(config.crawlDelay) || 800, 400), 5000);
  let crawlPrefix = (config.crawlPrefix || "").trim();
  if (crawlPrefix && !crawlPrefix.startsWith("/")) crawlPrefix = `/${crawlPrefix}`;
  let robotsRules = [];
  let robotsAvailable = true;
  if (config.crawl) {
    try {
      const robotsUrl = new URL("/robots.txt", startOrigin);
      const response = await fetch(robotsUrl.href, { credentials: "same-origin", redirect: "follow", headers: { Accept: "text/plain" } });
      const robotsFinalUrl = new URL(response.url || robotsUrl.href);
      if (robotsFinalUrl.origin !== startOrigin) { robotsAvailable = false; robotsRules = [{ allow: false, path: "/" }]; }
      else if (response.status === 404 || response.status === 410) robotsRules = [];
      else if (!response.ok) robotsRules = [{ allow: false, path: "/" }];
      else {
        const robotsText = await response.text();
        if (robotsText.length > 1_000_000) robotsRules = [{ allow: false, path: "/" }];
        else {
          let group = null;
          const groups = [];
          for (const rawLine of robotsText.split(/\r?\n/)) {
            const line = rawLine.split("#", 1)[0].trim();
            const match = line.match(/^(user-agent|allow|disallow|crawl-delay):\s*(.*)$/i);
            if (!match) continue;
            const key = match[1].toLowerCase();
            const value = match[2].trim();
            if (key === "user-agent") {
              if (!group || group.rules.length || group.delayMs) { group = { agents: [], rules: [], delayMs: 0 }; groups.push(group); }
              group.agents.push(value.toLowerCase());
            } else if (group && key === "crawl-delay") {
              const seconds = Number(value);
              if (Number.isFinite(seconds) && seconds > 0) group.delayMs = Math.max(group.delayMs, seconds * 1000);
            } else if (group && value) {
              group.rules.push({ allow: key === "allow", path: value });
            }
          }
          const applicableGroups = groups.filter((candidate) => candidate.agents.includes("*"));
          robotsRules = applicableGroups.flatMap((candidate) => candidate.rules);
          crawlDelay = Math.max(crawlDelay, ...applicableGroups.map((candidate) => Math.min(candidate.delayMs, 60000)));
        }
      }
    } catch {
      robotsAvailable = false;
      robotsRules = [{ allow: false, path: "/" }];
    }
  }
  const isRobotsAllowed = (url) => {
    if (!robotsAvailable) return false;
    const path = url.pathname + url.search;
    const matched = robotsRules.filter((rule) => {
      const terminal = rule.path.endsWith("$");
      const rulePath = terminal ? rule.path.slice(0, -1) : rule.path;
      const regex = rulePath.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
      return new RegExp(`^${regex}${terminal ? "$" : ""}`).test(path);
    }).sort((a, b) => b.path.length - a.path.length);
    if (!matched.length) return true;
    const highestSpecificity = matched.filter((rule) => rule.path.length === matched[0].path.length);
    return highestSpecificity.some((rule) => rule.allow);
  };
  const queue = [startUrl];
  const queued = new Set(queue);
  const visited = new Set();
  const allRecords = [];
  const failedPages = new Set();
  const robotsBlockedUrls = new Set();

  while (queue.length && visited.size < pageLimit) {
    if (visited.size) await new Promise((resolve) => setTimeout(resolve, crawlDelay));
    const pageUrl = queue.shift();
    if (visited.has(pageUrl)) continue;
    visited.add(pageUrl);

    if (pageUrl !== startUrl) {
      try {
        const response = await fetch(pageUrl, { credentials: "same-origin", redirect: "follow", headers: { Accept: "text/html" } });
        if (!response.ok || !(response.headers.get("content-type") || "").includes("text/html")) { failedPages.add(pageUrl); continue; }
        const finalUrl = new URL(response.url || pageUrl);
        if (finalUrl.origin !== startOrigin) { failedPages.add(pageUrl); continue; }
        const html = await response.text();
        if (html.length > 5_000_000) { failedPages.add(pageUrl); continue; }
        document = new DOMParser().parseFromString(html, "text/html");
        const base = document.createElement("base");
        base.href = finalUrl.href;
        document.head.prepend(base);
      } catch { failedPages.add(pageUrl); continue; }
    }

    const pageRecords = extractPage(pageUrl);
    allRecords.push(...pageRecords.map((record) => ({ ...record, SourcePage: pageUrl })));

    if (config.crawl && queue.length + visited.size < 1000) {
      for (const link of deepQueryAll(document, "a[href]")) {
        if (link.relList?.contains("nofollow")) continue;
        try {
          const candidate = new URL(link.getAttribute("href"), pageUrl);
          if (candidate.origin !== startOrigin || !["http:", "https:"].includes(candidate.protocol)) continue;
          if (/(?:logout|log-out|signout|delete|remove|checkout|purchase|cart)/i.test(candidate.pathname + candidate.search)) continue;
          if (/\.(?:pdf|zip|rar|7z|png|jpe?g|gif|svg|webp|mp[34]|mkv|webm|woff2?|ttf|css|js)$/i.test(candidate.pathname)) continue;
          candidate.hash = "";
          for (const key of [...candidate.searchParams.keys()]) if (/^(utm_.+|fbclid|gclid)$/i.test(key)) candidate.searchParams.delete(key);
          if (crawlPrefix && !candidate.pathname.startsWith(crawlPrefix)) continue;
          if (!isRobotsAllowed(candidate)) { robotsBlockedUrls.add(candidate.href); continue; }
          const nextUrl = candidate.href;
          if (!queued.has(nextUrl) && !visited.has(nextUrl)) {
            queued.add(nextUrl);
            queue.push(nextUrl);
          }
        } catch { /* Ignore malformed links. */ }
        if (queue.length + visited.size >= 1000) break;
      }
    }
  }
  let finalRecords = allRecords;
  if (config.removeDuplicates) {
    const seenRecords = new Set();
    finalRecords = allRecords.filter((record) => {
      const { SourcePage, ...data } = record;
      const key = JSON.stringify(data);
      if (seenRecords.has(key)) return false;
      seenRecords.add(key);
      return true;
    });
  }
  return { records: finalRecords, pagesVisited: visited.size, pagesFailed: failedPages.size, robotsBlocked: robotsBlockedUrls.size };
}
