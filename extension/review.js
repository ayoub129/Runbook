import {
  deleteGuide, deleteStep, guideUsage, importGuides, listGuides, listSteps, moveStep, readLibrary, updateGuide, updateStep
} from "./steps.js";
import { createBackup, readBackup } from "./backup.js";
import { exportFormats, exportGuide, guideHtmlFile } from "./export.js";
import { openRedaction } from "./redaction.js";
import { wrapWithMarker } from "./marker.js";
import { activateLicense, deactivateLicense, getPlan, storeConfigured } from "./license.js";
import { config } from "./config.js";

const list = document.querySelector("#steps");
const template = document.querySelector("#step-template");
const status = document.querySelector("#status");
const empty = document.querySelector("#empty");
const download = document.querySelector("#download");
const guidePicker = document.querySelector("#guide-picker");
const newGuide = document.querySelector("#new-guide");
const zipName = document.querySelector("#zip-name");
const exportFormat = document.querySelector("#export-format");
const guideName = document.querySelector("#guide-name");
const guideIntro = document.querySelector("#guide-intro");
const previews = [];
const formatKey = "runbook-export-format";

let plan = { pro: false };

function renderFormats() {
  const selected = exportFormat.value;
  exportFormat.replaceChildren(...Object.entries(exportFormats).map(([value, { label, pro }]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label + (pro && !plan.pro ? " · Pro" : "");
    return option;
  }));
  if (selected) exportFormat.value = selected;
}
renderFormats();
try {
  const saved = localStorage.getItem(formatKey);
  if (saved in exportFormats) exportFormat.value = saved;
} catch {
  // The default format is fine without storage.
}

let guideId;
let guides = [];

function currentGuide() {
  return guides.find(guide => guide.id === guideId);
}

function guideLabel(guide) {
  return guide.name?.trim() || "Guide " + guide.id;
}

function safeBase(value) {
  const base = value.trim().replace(/\.(zip|html?|md|pdf)$/i, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  const reserved = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(base);
  return base && (reserved ? "_" : "") + base;
}

function defaultBase() {
  const slug = (currentGuide()?.name ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 60);
  return slug || "runbook-guide-" + guideId;
}

function downloadName(value) {
  return (safeBase(value) || defaultBase()) + exportFormats[exportFormat.value].extension;
}

function updatePlaceholder() {
  zipName.placeholder = defaultBase() + exportFormats[exportFormat.value].extension;
}

async function loadGuides(selectCurrent = false) {
  guides = await listGuides();
  const current = guides[0];
  if (selectCurrent || !guideId) guideId = current.id;

  guidePicker.replaceChildren(...guides.map(guide => {
    const option = document.createElement("option");
    option.value = guide.id;
    const kind = guide.id === current.id ? " · Current" : guide.restoredAt ? " · Restored" : " · History";
    option.textContent = guideLabel(guide) + kind;
    return option;
  }));
  guidePicker.value = guideId;
  guideName.value = currentGuide()?.name ?? "";
  guideIntro.value = currentGuide()?.intro ?? "";
  newGuide.disabled = false;
}
let pending = Promise.resolve();

function queue(task) {
  pending = pending.then(task).catch(error => {
    status.textContent = error.message || "Could not update the draft.";
  });
}

async function render() {
  const steps = await listSteps(guideId);
  for (const url of previews.splice(0)) URL.revokeObjectURL(url);
  list.replaceChildren();
  empty.hidden = steps.length !== 0;
  download.disabled = steps.length === 0;
  updatePlaceholder();

  steps.forEach((step, index) => {
    const node = template.content.cloneNode(true);
    const title = node.querySelector("input");
    const instructions = node.querySelector("textarea");
    const image = node.querySelector("img");
    const up = node.querySelector('[data-action="up"]');
    const down = node.querySelector('[data-action="down"]');
    title.value = step.title;
    instructions.value = step.instructions ?? "";
    title.setAttribute("aria-label", "Title for step " + (index + 1));
    instructions.setAttribute("aria-label", "Instructions for step " + (index + 1));
    const redact = node.querySelector('[data-action="redact"]');
    if (step.screenshot) {
      redact.addEventListener("click", () => openRedaction(step.screenshot, async screenshot => {
        const revision = step.screenshotRevision ?? 0;
        try {
          await updateStep(step.id, { screenshot, screenshotRevision: revision + 1 }, revision);
        } catch {
          throw new Error("Could not save the redaction. Close the editor and reload the guide before retrying.");
        }
        queue(async () => {
          await render();
          status.textContent = "Redacted screenshot saved.";
        });
      }));
      image.src = URL.createObjectURL(step.screenshot);
      previews.push(image.src);
      if (step.marker) {
        wrapWithMarker(image, step.marker);
        const hideMarker = node.querySelector('[data-action="marker"]');
        hideMarker.hidden = false;
        hideMarker.addEventListener("click", () => queue(async () => {
          await updateStep(step.id, { marker: null });
          await render();
          status.textContent = "Click marker hidden.";
        }));
      }
    } else {
      const note = document.createElement("p");
      note.textContent = "No screenshot. " + (step.screenshotNote ?? "");
      image.replaceWith(note);
      redact.remove();
    }

    for (const field of [title, instructions]) {
      field.addEventListener("change", () => {
        const value = field.value;
        queue(async () => {
          await updateStep(step.id, { [field.name]: value });
          status.textContent = "Draft saved.";
        });
      });
    }

    up.disabled = index === 0;
    down.disabled = index === steps.length - 1;
    up.addEventListener("click", () => changeOrder(step.id, -1));
    down.addEventListener("click", () => changeOrder(step.id, 1));
    node.querySelector('[data-action="delete"]').addEventListener("click", () => {
      if (!window.confirm("Delete this step and its screenshot from the draft?")) return;
      queue(async () => {
        await deleteStep(step.id);
        await render();
        status.textContent = "Step deleted.";
      });
    });
    list.append(node);
  });
}

function changeOrder(id, direction) {
  queue(async () => {
    await moveStep(guideId, id, direction);
    await render();
    status.textContent = "Step moved.";
  });
}

// Print a self-contained copy of the guide from a hidden frame. Chrome's print
// dialog offers Save as PDF, so no PDF library or server is needed.
async function printGuide(guide, steps, fileBase) {
  const html = (await guideHtmlFile(guide, steps))
    .replace(/<title>[^<]*<\/title>/, "<title>" + fileBase.replace(/[&<>]/g, "-") + "</title>");
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Printable guide";
  await new Promise(resolve => {
    frame.addEventListener("load", resolve, { once: true });
    frame.srcdoc = html;
    document.body.append(frame);
  });
  await Promise.all([...frame.contentDocument.images].map(image => image.decode().catch(() => {})));
  frame.contentWindow.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 1000), { once: true });
  frame.contentWindow.print();
}

exportFormat.addEventListener("change", () => {
  try {
    localStorage.setItem(formatKey, exportFormat.value);
  } catch {
    // Remembering the format is only a convenience.
  }
  updatePlaceholder();
});

download.addEventListener("click", () => {
  const requestedName = zipName.value;
  const format = exportFormat.value;
  queue(async () => {
    const steps = await listSteps(guideId);
    if (!steps.length) {
      status.textContent = "Capture at least one step to export a guide.";
      return;
    }
    const guide = currentGuide();
    if (exportFormats[format].pro && !plan.pro) {
      status.textContent = exportFormats[format].label + " is a Pro format. The HTML + images ZIP is free.";
      document.querySelector("#pro").scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (format === "pdf") {
      status.textContent = "Preparing PDF…";
      await printGuide(guide, steps, safeBase(requestedName) || defaultBase());
      status.textContent = "In the print window, choose Save as PDF as the destination.";
      return;
    }
    status.textContent = "Preparing download…";
    saveFile(await exportGuide(guide, steps, format, { footer: !plan.pro }), downloadName(requestedName));
    status.textContent = "Download started.";
  });
});

for (const field of [guideName, guideIntro]) {
  field.addEventListener("change", () => {
    const id = guideId;
    const fields = { name: guideName.value.trim(), intro: guideIntro.value.trim() };
    queue(async () => {
      await updateGuide(id, fields);
      await loadGuides();
      updatePlaceholder();
      status.textContent = "Guide details saved.";
    });
  });
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

document.querySelector("#backup").addEventListener("click", () => queue(async () => {
  const guides = (await readLibrary()).filter(guide => guide.steps.length > 0);
  if (!guides.length) {
    status.textContent = "There are no saved steps to back up yet.";
    return;
  }
  status.textContent = "Preparing backup…";
  const date = new Date().toISOString().slice(0, 10);
  saveFile(await createBackup(guides), "runbook-pack-backup-" + date + ".zip");
  const steps = guides.reduce((total, guide) => total + guide.steps.length, 0);
  status.textContent = "Backup started: " + guides.length + (guides.length === 1 ? " guide, " : " guides, ") +
    steps + (steps === 1 ? " step." : " steps.") + " Keep the file somewhere safe.";
}));

const restoreFile = document.querySelector("#restore-file");
document.querySelector("#restore").addEventListener("click", () => restoreFile.click());
restoreFile.addEventListener("change", () => {
  const [file] = restoreFile.files;
  restoreFile.value = "";
  if (!file) return;
  queue(async () => {
    status.textContent = "Reading backup…";
    const guides = await readBackup(file);
    const steps = guides.reduce((total, guide) => total + guide.steps.length, 0);
    const summary = guides.length + (guides.length === 1 ? " guide" : " guides") + " with " +
      steps + (steps === 1 ? " step" : " steps");
    if (!window.confirm("Restore " + summary + "? They are added next to your current guides. Nothing is replaced or deleted.")) {
      status.textContent = "Restore canceled.";
      return;
    }
    await importGuides(guides);
    // Show the newest restored guide. The empty guide after it is the current one.
    const [, restored] = await listGuides();
    guideId = restored.id;
    await loadGuides();
    zipName.value = "";
    await render();
    status.textContent = "Restored " + summary + ". Find them under Open guide, marked Restored.";
  });
});

guidePicker.addEventListener("change", () => {
  const selected = Number(guidePicker.value);
  queue(async () => {
    guideId = selected;
    zipName.value = "";
    await loadGuides();
    await render();
    status.textContent = "";
  });
});

newGuide.addEventListener("click", () => {
  newGuide.disabled = true;
  queue(async () => {
    try {
      const result = await chrome.runtime.sendMessage({ type: "new-guide" });
      if (!result?.ok) throw new Error(result?.message ?? "Could not start a new guide.");
      await loadGuides(true);
      zipName.value = "";
      await render();
      status.textContent = "New guide ready. Start recording from the toolbar.";
    } finally {
      newGuide.disabled = false;
    }
  });
});

// Pro panel: plan status, buying, and activating a license key.
const planStatus = document.querySelector("#plan-status");
const upgrade = document.querySelector("#upgrade");
const proActive = document.querySelector("#pro-active");
const buy = document.querySelector("#buy");
const licenseInput = document.querySelector("#license-key");
const activate = document.querySelector("#activate");

document.querySelector("[data-free-limit]").textContent = config.freeGuideLimit + " guides";
buy.textContent = "Buy Pro · " + config.price + " one-time";
if (config.checkoutUrl) buy.href = config.checkoutUrl;

async function renderPlan() {
  plan = await getPlan();
  renderFormats();
  upgrade.hidden = plan.pro;
  proActive.hidden = plan.source !== "license";
  if (plan.source === "early") {
    planStatus.textContent = "Included for you as an early supporter. Thank you!";
  } else if (plan.pro) {
    planStatus.textContent = "Active on this browser.";
  } else {
    const { count } = await guideUsage();
    planStatus.textContent = "Free plan · " + Math.min(count, config.freeGuideLimit) + " of " +
      config.freeGuideLimit + " guides used" + (count > config.freeGuideLimit ? " (" + count + " saved)" : "");
  }
  const ready = storeConfigured();
  buy.toggleAttribute("aria-disabled", !ready);
  buy.classList.toggle("unavailable", !ready);
  activate.disabled = !ready;
  if (!ready) buy.removeAttribute("href");
}

buy.addEventListener("click", event => {
  if (!storeConfigured()) {
    event.preventDefault();
    status.textContent = "Pro is not available to buy yet.";
  }
});

activate.addEventListener("click", () => {
  const key = licenseInput.value;
  activate.disabled = true;
  queue(async () => {
    try {
      status.textContent = "Activating…";
      await activateLicense(key);
      licenseInput.value = "";
      await renderPlan();
      status.textContent = "Pro is active. Thank you for supporting Runbook Pack!";
    } finally {
      activate.disabled = !storeConfigured();
    }
  });
});

document.querySelector("#deactivate").addEventListener("click", () => {
  if (!window.confirm("Deactivate Pro on this browser? You can then use your key in another browser.")) return;
  queue(async () => {
    status.textContent = "Deactivating…";
    await deactivateLicense();
    await renderPlan();
    status.textContent = "Pro was deactivated on this browser. Your guides are unchanged.";
  });
});

document.querySelector("#delete-guide").addEventListener("click", () => {
  const guide = currentGuide();
  if (!guide) return;
  const isCurrent = guide.id === guides[0]?.id;
  const message = isCurrent
    ? "Delete all steps in the current guide? The empty guide stays ready for your next recording. This cannot be undone."
    : "Delete \"" + guideLabel(guide) + "\" and all its steps? This cannot be undone.";
  if (!window.confirm(message)) return;
  queue(async () => {
    await deleteGuide(guide.id);
    await loadGuides(!isCurrent);
    zipName.value = "";
    await render();
    await renderPlan();
    status.textContent = isCurrent ? "Current guide emptied." : "Guide deleted.";
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && ("license" in changes || "earlySupporter" in changes)) queue(renderPlan);
});

queue(async () => {
  await loadGuides();
  await render();
  await renderPlan();
});
