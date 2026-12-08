# The One — Web Scraper

A Chrome/Edge Manifest V3 extension that reads the active tab after you click **Find data**, shows a preview, and saves results as CSV or JSON.

## Install in Chrome or Edge

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select this `scraper-extension` folder.
4. Pin **Page Scraper** from the extensions menu for easy access.

## Use

- **Text** collects text elements matching the editable selector (headings, paragraphs, list items, and captions by default).
- **Headings** collects H1 through H6 text and heading levels.
- **Tables** collects rows from HTML tables, using table headers as column names.
- **Links** collects link text and destination URLs.
- **Images** collects alt text, dimensions, and image URLs. **Save images** downloads the image files where the URLs permit it.
- **Audio and video** collects media URLs, posters, and duration when available.
- **Email addresses** finds email-like text and `mailto:` links.
- **Phone numbers** finds phone-like text and `tel:` links.
- **Prices** finds common currency symbols and codes, including USD, EUR, GBP, BDT, and INR.
- **Page metadata** collects the title, URL, description, and metadata tags.
- **Custom data (CSS)** collects one record per matching item. For example, set the item selector to `article.product` and fields to:

  ```text
  Title | h2 | text
  Price | .price | text
  Link | a | href
  Product ID | article | attr:data-id
  ```

Field value types are `text`, `html`, `href`, `src`, `value`, and `attr:ATTRIBUTE_NAME`. Omit the third part to get text by default, except links and images return their URLs automatically.

Choose a collection type and click **Apply & Scrape** to scan the current page's loaded content. Check the preview, choose CSV or JSON, and click **Download data**. The browser will ask where to save the file. In Images mode, **Save images** also downloads the image files into a folder under Downloads.

The ten common types (text, headings, tables, links, images, audio/video, emails, phone numbers, prices, and page metadata) each have a separate mode; custom CSS extraction is also available. The extension only requests access to the tab you activate it on, plus permission to save downloads. It scans content currently loaded in that page's DOM. It cannot see content that has not loaded yet or data a page never exposes to the browser, and browser-protected pages (such as extension stores and some internal browser pages) cannot be scraped. It does not bypass logins, paywalls, or other access controls.
