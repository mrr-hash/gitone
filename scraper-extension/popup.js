const modeSelect = document.querySelector("#mode");
const customOptions = document.querySelector("#custom-options");
const scrapeButton = document.querySelector("#scrape");
const downloadButton = document.querySelector("#download");
const downloadImagesButton = document.querySelector("#download-images");
const statusBox = document.querySelector("#status");
const resultsBox = document.querySelector("#results");
const textOptions = document.querySelector("#text-options");
let records = [];

modeSelect.addEventListener("change", () => {
  customOptions.hidden = modeSelect.value !== "custom";
  textOptions.hidden = modeSelect.value !== "text";
});

scrapeButton.addEventListener("click", async () => {
  setStatus("Scanning the current page…");
  scrapeButton.disabled = true;
  downloadButton.disabled = true;
  downloadImagesButton.hidden = true;
  resultsBox.hidden = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab was found.");
    const config = {
      mode: modeSelect.value,
      itemSelector: document.querySelector("#item-selector").value.trim(),
      textSelector: document.querySelector("#text-selector").value.trim(),
      fields: parseFields(document.querySelector("#fields").value)
    };
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapePage,
      args: [config]
    });
    records = injected.result || [];
    if (!records.length) {
      setStatus("No data found. Try another collection type or CSS selector.");
      return;
    }
    renderPreview(records);
    document.querySelector("#count").textContent = `${records.length} record${records.length === 1 ? "" : "s"} found`;
    resultsBox.hidden = false;
    downloadButton.disabled = false;
    downloadImagesButton.hidden = modeSelect.value !== "images";
    setStatus("Preview ready. Download when it looks right.");
  } catch (error) {
    setStatus(error.message || "Could not read this page. Open a regular website and try again.", true);
  } finally {
    scrapeButton.disabled = false;
  }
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
  const content = format === "json" ? JSON.stringify(records, null, 2) : toCsv(records);
  const mime = format === "json" ? "application/json" : "text/csv;charset=utf-8";
  const blobUrl = URL.createObjectURL(new Blob(["\uFEFF", content], { type: mime }));
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  try {
    await chrome.downloads.download({ url: blobUrl, filename: `page-scrape-${stamp}.${format}`, saveAs: true });
    setStatus("Download started.");
  } catch (error) {
    setStatus(error.message || "Download failed.", true);
  } finally {
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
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
      td.textContent = String(row[column] ?? "");
      tr.append(td);
    }
    body.append(tr);
  }
  table.replaceChildren(head, body);
}

function toCsv(rows) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  return [columns.map(quote).join(","), ...rows.map((row) => columns.map((key) => quote(row[key])).join(","))].join("\r\n");
}

function setStatus(message, isError = false) {
  statusBox.textContent = message;
  statusBox.classList.toggle("error", isError);
}

// This function runs in the page, so it must not depend on variables outside it.
function scrapePage(config) {
  const cleanText = (node) => (node?.innerText || node?.textContent || "").trim().replace(/\s+/g, " ");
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

  if (config.mode === "text") {
    const selector = config.textSelector || "h1, h2, h3, p, li, blockquote, figcaption";
    return [...document.querySelectorAll(selector)].map((node, index) => ({ Index: index + 1, Element: node.tagName.toLowerCase(), Text: cleanText(node) }))
      .filter((record) => record.Text);
  }

  if (config.mode === "headings") {
    return [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((node, index) => ({ Index: index + 1, Level: node.tagName.toLowerCase(), Text: cleanText(node) }))
      .filter((record) => record.Text);
  }

  if (config.mode === "tables") {
    return [...document.querySelectorAll("table")].flatMap((table, tableIndex) => {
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
    return [...document.querySelectorAll("a[href]")].map((link) => ({ Text: cleanText(link), URL: absolute(link.getAttribute("href")) }))
      .filter((record) => record.Text || record.URL);
  }

  if (config.mode === "images") {
    return [...document.images].map((image, index) => ({ Index: index + 1, Alt: image.alt || "", Title: image.title || "", Width: image.naturalWidth || image.width || "", Height: image.naturalHeight || image.height || "", URL: absolute(image.currentSrc || image.getAttribute("src")) }))
      .filter((record) => record.URL);
  }

  if (config.mode === "media") {
    return [...document.querySelectorAll("audio, video, audio source, video source")].map((node, index) => {
      const media = node.matches("source") ? node.parentElement : node;
      const source = node.getAttribute("src") || media?.currentSrc || media?.getAttribute("src") || "";
      return { Index: index + 1, Type: media?.tagName.toLowerCase() || "media", Source: absolute(source), Poster: absolute(media?.getAttribute("poster") || ""), DurationSeconds: Number.isFinite(media?.duration) ? media.duration : "" };
    }).filter((record) => record.Source);
  }

  if (config.mode === "metadata") {
    const data = [...document.querySelectorAll("meta[name], meta[property], link[rel='canonical']")].map((node) => ({
      Name: node.getAttribute("name") || node.getAttribute("property") || node.getAttribute("rel") || "",
      Content: node.getAttribute("content") || node.getAttribute("href") || ""
    })).filter((record) => record.Content);
    data.unshift({ Name: "title", Content: document.title }, { Name: "url", Content: location.href }, { Name: "description", Content: document.querySelector('meta[name="description"]')?.content || "" });
    return data.filter((record) => record.Content);
  }

  if (config.mode === "emails") {
    const text = document.body?.innerText || document.body?.textContent || "";
    const found = new Set([...text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((match) => match[0]));
    for (const link of document.querySelectorAll('a[href^="mailto:"]')) {
      const address = link.getAttribute("href").slice(7).split(/[?;]/, 1)[0];
      if (address) {
        try { found.add(decodeURIComponent(address)); } catch { found.add(address); }
      }
    }
    return [...found].map((email, index) => ({ Index: index + 1, Email: email }));
  }

  if (config.mode === "phones") {
    const text = document.body?.innerText || document.body?.textContent || "";
    const matches = text.match(/\+?\d[\d\s().-]{5,}\d/g) || [];
    const found = new Set(matches.map((value) => value.trim()).filter((value) => {
      const digits = value.replace(/\D/g, "");
      return digits.length >= 7 && digits.length <= 15;
    }));
    for (const link of document.querySelectorAll('a[href^="tel:"]')) {
      const phone = link.getAttribute("href").slice(4).trim();
      if (phone) found.add(phone);
    }
    return [...found].map((phone, index) => ({ Index: index + 1, Phone: phone }));
  }

  if (config.mode === "prices") {
    const text = document.body?.innerText || document.body?.textContent || "";
    const currencyPattern = /(?:[$€£¥₹৳]\s?\d[\d,.]*(?:\s?\d)?|\b(?:USD|EUR|GBP|BDT|INR|CAD|AUD)\s?\d[\d,.]*|\d[\d,.]*\s?(?:USD|EUR|GBP|BDT|INR|CAD|AUD)\b)/gi;
    const found = new Set((text.match(currencyPattern) || []).map((price) => price.trim().replace(/\s+/g, " ")));
    return [...found].map((price, index) => ({ Index: index + 1, Price: price }));
  }

  if (config.mode === "custom") {
    if (!config.fields.length) throw new Error("Add at least one field as Name | CSS selector | value type.");
    const items = config.itemSelector ? [...document.querySelectorAll(config.itemSelector)] : [document];
    return items.map((item) => {
      const record = {};
      for (const field of config.fields) {
        const node = item.querySelector(field.selector);
        record[field.name] = extractValue(node, field.type);
      }
      return record;
    }).filter((record) => Object.values(record).some(Boolean));
  }
  return [];
}
