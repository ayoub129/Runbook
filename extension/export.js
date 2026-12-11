import { drawMarker } from "./marker.js";
import { config } from "./config.js";

const encode = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) {
    byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0);
  }
  return byte;
});

export function checksum(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function header(length, signature) {
  const view = new DataView(new ArrayBuffer(length));
  view.setUint32(0, signature, true);
  return view;
}

// ZIP records use the stored method. PNG screenshots are already compressed.
export async function createZip(files) {
  const parts = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  if (files.length > 65535) throw new Error("This guide has too many files to export.");

  for (const { name, content } of files) {
    const filename = encode.encode(name);
    const bytes = new Uint8Array(await content.arrayBuffer());
    const crc = checksum(bytes);
    const local = header(30, 0x04034b50);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, filename.length, true);

    const central = header(46, 0x02014b50);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(14, 33, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, bytes.length, true);
    central.setUint32(24, bytes.length, true);
    central.setUint16(28, filename.length, true);
    central.setUint32(42, offset, true);

    parts.push(local.buffer, filename, content);
    directory.push(central.buffer, filename);
    offset += local.byteLength + filename.length + bytes.length;
    directorySize += central.byteLength + filename.length;
    if (offset + directorySize + 22 > 0xffffffff) {
      throw new Error("This guide is too large to export. Remove some steps and try again.");
    }
  }

  const end = header(22, 0x06054b50);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], { type: "application/zip" });
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

// Backslash-escape characters Markdown would treat as formatting, so titles
// and instructions read exactly as typed. Line breaks become hard breaks.
function escapeMarkdown(text) {
  return text.replace(/([\\`*_{}[\]<>#|!~])/g, "\\$1").replace(/^(\s*)([-+])(\s)/gm, "$1\\$2$3").replace(/^(\s*)(\d+)\.(\s)/gm, "$1$2\\.$3")
    .replace(/\r?\n/g, "  \n");
}

export function guideTitle(guide) {
  return guide?.name?.trim() || "Runbook guide";
}

// Screenshots with their click markers drawn in, ready to export.
async function prepareSteps(steps) {
  return Promise.all(steps.map(async (step, index) => ({
    number: index + 1,
    title: step.title?.trim() || "Untitled step",
    instructions: step.instructions?.trim() ?? "",
    image: step.screenshot ? await drawMarker(step.screenshot, step.marker) : null
  })));
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read a screenshot."));
    reader.readAsDataURL(blob);
  });
}

const styles = [
  "body{max-width:900px;margin:36px auto;padding:0 20px;font:17px/1.5 system-ui,sans-serif;color:#15263d}",
  "h1{margin:0 0 8px;line-height:1.2}.intro{color:#3c4d63}.meta{margin:0 0 24px;color:#5d6b7c;font-size:14px}",
  "section{border-top:1px solid #ddd;padding:24px 0 32px}h2{margin:0;line-height:1.3}",
  "p{font-size:19px;margin:16px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}",
  "img{display:block;max-width:100%;height:auto;margin-top:24px;border:1px solid #e1e6ea}",
  "@media print{body{margin:0;max-width:none;font-size:13px}p{font-size:14px}h2{break-after:avoid}",
  "img{break-inside:avoid;max-height:80vh;width:auto}section{padding:16px 0 20px}}",
  "footer{border-top:1px solid #ddd;padding:16px 0 8px;color:#5d6b7c;font-size:14px}footer a{color:inherit}"
].join("");

// options.footer adds the "Made with Runbook Pack" line used on the free plan.
function renderHtml(guide, steps, imageSource, { footer = false } = {}) {
  const title = escapeHtml(guideTitle(guide));
  const intro = guide?.intro?.trim() ? '<p class="intro">' + escapeHtml(guide.intro.trim()) + '</p>' : "";
  const count = steps.length + (steps.length === 1 ? " step" : " steps");
  const sections = steps.map(step => {
    const body = step.instructions ? '<p>' + escapeHtml(step.instructions) + '</p>' : "";
    const image = step.image
      ? '<img src="' + imageSource(step) + '" alt="Screenshot for step ' + step.number + '">'
      : "";
    return '<section><h2>' + step.number + '. ' + escapeHtml(step.title) + '</h2>' + body + image + '</section>';
  });
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>' + title + '</title>',
    '<style>' + styles + '</style></head><body><main><h1>' + title + '</h1>' + intro,
    '<p class="meta">' + count + '</p>',
    ...sections,
    footer ? '<footer>Made with <a href="' + escapeHtml(config.websiteUrl) + '">Runbook Pack</a></footer>' : '',
    '</main></body></html>'
  ].join("\n");
}

function renderMarkdown(guide, steps, { footer = false } = {}) {
  const lines = ["# " + escapeMarkdown(guideTitle(guide)), ""];
  if (guide?.intro?.trim()) lines.push(escapeMarkdown(guide.intro.trim()), "");
  for (const step of steps) {
    lines.push("## " + step.number + ". " + escapeMarkdown(step.title), "");
    if (step.instructions) lines.push(escapeMarkdown(step.instructions), "");
    if (step.image) lines.push("![Screenshot for step " + step.number + "](" + imageName(step) + ")", "");
  }
  if (footer) lines.push("---", "", "Made with [Runbook Pack](" + config.websiteUrl + ")", "");
  return lines.join("\n");
}

function imageName(step) {
  return "images/step-" + step.number + ".png";
}

function imageFiles(steps) {
  return steps.filter(step => step.image).map(step => ({ name: imageName(step), content: step.image }));
}

// A single HTML file with screenshots embedded, used for the HTML download
// and for printing to PDF.
export async function guideHtmlFile(guide, steps, options = {}) {
  const prepared = await prepareSteps(steps);
  const sources = new Map();
  for (const step of prepared) if (step.image) sources.set(step, await blobToDataUrl(step.image));
  return renderHtml(guide, prepared, step => sources.get(step), options);
}

export const exportFormats = {
  zip: { label: "HTML + images (ZIP)", extension: ".zip", pro: false },
  html: { label: "Single HTML file", extension: ".html", pro: true },
  markdown: { label: "Markdown + images (ZIP)", extension: ".zip", pro: true },
  pdf: { label: "PDF (print)", extension: ".pdf", pro: true }
};

export async function exportGuide(guide, steps, format = "zip", options = {}) {
  if (format === "html") {
    return new Blob([await guideHtmlFile(guide, steps, options)], { type: "text/html" });
  }
  const prepared = await prepareSteps(steps);
  if (format === "markdown") {
    const markdown = new Blob([renderMarkdown(guide, prepared, options)], { type: "text/markdown" });
    return createZip([{ name: "guide.md", content: markdown }, ...imageFiles(prepared)]);
  }
  const html = new Blob([renderHtml(guide, prepared, imageName, options)], { type: "text/html" });
  return createZip([{ name: "guide.html", content: html }, ...imageFiles(prepared)]);
}
