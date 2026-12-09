# THE ONE — Ultimate Scrapper

A Chrome/Edge Manifest V3 extension that scans the active tab, previews results, and exports data in several formats.

## Install in Chrome or Edge

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this repository folder (the one containing `manifest.json`).
4. Pin **The One** from the extensions menu for easy access.

## Use

- **Text** collects text elements matching the editable selector (headings, paragraphs, list items, and captions by default).
- **Headings** collects H1 through H6 text and heading levels.
- **Tables** collects rows from HTML tables, using table headers as column names.
- **Links** collects link text and destination URLs.
- **Images** collects alt text, dimensions, and image URLs. **Save images** downloads the image files where the URLs permit it.
- **Video** and **Audio** are separate collection modes. Each detects directly exposed files in media elements, download links, preload links, and common media metadata. Resolution and format details appear when the page exposes variants.
- **Downloadable files** finds common direct file links and embedded sources, lets you select results, and downloads the selected files.
- **Email addresses** finds email-like text and `mailto:` links.
- **Phone numbers** finds phone-like text and `tel:` links.
- **Prices** finds common currency symbols and codes, including USD, EUR, GBP, BDT, and INR.
- **Page metadata** collects the title, URL, description, and metadata tags.
- **Structured data (JSON-LD)** extracts structured data blocks from the page.
- **Form fields** collects visible form field details; password, hidden, file, and submit controls are skipped.
- **Custom data (CSS)** collects one record per matching item. For example, set the item selector to `article.product` and fields to:

  ```text
  Title | h2 | text
  Price | .price | text
  Link | a | href
  Product ID | article | attr:data-id
  ```

Field value types are `text`, `html`, `href`, `src`, `value`, and `attr:ATTRIBUTE_NAME`. Omit the third part to get text by default, except links and images return their URLs automatically.

Choose a collection type and click **Apply & Scrape** to scan the current page's loaded content. Enable **Load more page content** to scroll the page and trigger lazy-loaded items first. Enable **Follow links on this site** to visit up to 100 same-origin HTML pages, one at a time with an adjustable delay. Optionally limit the crawl to a path such as `/blog/`; each exported row includes its source URL. Crawling honors `robots.txt`, uses read-only GET requests, skips `nofollow` links and common action paths, and never leaves the current origin. Other pages are read as returned HTML; JavaScript-only content on those pages may not appear. Use **Remove duplicate rows** and the preview filter to manage large results, then copy JSON or download as CSV, TSV, or JSON. Downloads include a sanitized page title in the filename. In Images mode, **Save images** also downloads image files into a folder under Downloads.

In Custom mode, you can save named CSS extraction setups and reuse them on matching pages. Set a repeated item selector such as `article.product`, then define fields as `Name | selector | value type`.

The extension only requests access to the tab you activate it on, plus permissions for local storage, clipboard copy, and downloads. It scans the active page's regular DOM and open Shadow DOM. Scrolling can reveal some lazy-loaded items. It does not bypass browser/site access controls. Closed Shadow DOM, browser-protected pages (such as extension stores and some internal browser pages), and content not exposed to the browser cannot be scraped.

The media picker only offers direct audio/video files with a recognizable extension or MIME type. Quality and format choices appear only when the page exposes separate variants. It does not generate resolution variants, extract audio from video, or convert formats. YouTube and similar segmented streaming players do not expose a direct downloadable file through this extension.
