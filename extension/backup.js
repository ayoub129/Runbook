import { checksum, createZip } from "./export.js";
import { cleanMarker } from "./marker.js";

// A backup is a ZIP holding library.json and one PNG per screenshot. It uses
// the same stored (uncompressed) ZIP format as guide exports.
const format = "runbook-pack-backup";
const version = 1;
const limits = { guides: 5000, steps: 20000, title: 240, instructions: 20000, note: 500, name: 120, intro: 4000 };
const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export async function createBackup(guides) {
  const images = [];
  const library = {
    format,
    version,
    createdAt: new Date().toISOString(),
    guides: guides.map((guide, guideIndex) => ({
      createdAt: guide.createdAt ?? null,
      name: guide.name ?? "",
      intro: guide.intro ?? "",
      steps: guide.steps.map((step, stepIndex) => {
        let screenshot = null;
        if (step.screenshot) {
          screenshot = "images/guide-" + (guideIndex + 1) + "-step-" + (stepIndex + 1) + ".png";
          images.push({ name: screenshot, content: step.screenshot });
        }
        return {
          title: step.title ?? "",
          instructions: step.instructions ?? "",
          screenshot,
          screenshotNote: step.screenshotNote ?? "",
          marker: step.marker ?? null
        };
      })
    }))
  };
  const json = new Blob([JSON.stringify(library, null, 2)], { type: "application/json" });
  return createZip([{ name: "library.json", content: json }, ...images]);
}

function damaged() {
  return new Error("This file is not a Runbook Pack backup, or it is damaged.");
}

// Read the stored ZIP entries written by createZip. Other ZIP files are refused.
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 65535); at--) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw damaged();

  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files = new Map();
  const decode = new TextDecoder();
  for (let index = 0; index < count; index++) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw damaged();
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decode.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;

    if (method !== 0 || local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw damaged();
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + size > bytes.length) throw damaged();
    const content = bytes.subarray(start, start + size);
    if (checksum(content) !== crc) throw damaged();
    files.set(name, content);
  }
  return files;
}

function text(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export async function readBackup(file) {
  const files = readZip(new Uint8Array(await file.arrayBuffer()));
  let library;
  try {
    library = JSON.parse(new TextDecoder().decode(files.get("library.json")));
  } catch {
    throw damaged();
  }
  if (library?.format !== format || !Array.isArray(library.guides)) throw damaged();
  if (library.version > version) {
    throw new Error("This backup came from a newer version of Runbook Pack. Update the extension, then try again.");
  }

  let stepCount = 0;
  const guides = library.guides.slice(0, limits.guides).map(guide => {
    const steps = Array.isArray(guide?.steps) ? guide.steps : [];
    stepCount += steps.length;
    if (stepCount > limits.steps) throw new Error("This backup has more steps than Runbook Pack can restore at once.");
    return {
      createdAt: typeof guide.createdAt === "number" ? guide.createdAt : Date.now(),
      name: text(guide.name, limits.name).trim(),
      intro: text(guide.intro, limits.intro).trim(),
      steps: steps.map(step => {
        const image = typeof step?.screenshot === "string" ? files.get(step.screenshot) : undefined;
        const isPng = image && pngSignature.every((byte, index) => image[index] === byte);
        const restored = {
          title: text(step?.title, limits.title) || "Untitled step",
          instructions: text(step?.instructions, limits.instructions),
          screenshot: isPng ? new Blob([image], { type: "image/png" }) : null
        };
        const note = text(step?.screenshotNote, limits.note);
        if (!restored.screenshot) {
          restored.screenshotNote = step?.screenshot ? "The screenshot was missing from the backup." : note;
        }
        const marker = restored.screenshot && cleanMarker(step?.marker);
        if (marker) restored.marker = marker;
        return restored;
      })
    };
  }).filter(guide => guide.steps.length > 0);

  if (!guides.length) throw new Error("This backup has no saved steps to restore.");
  return guides;
}
