import { guideUsage, listGuides, listSteps } from "./steps.js";
import { wrapWithMarker } from "./marker.js";
import { getPlan } from "./license.js";
import { config } from "./config.js";

const newGuide = document.querySelector("#new-guide");
const guideTitle = document.querySelector("#guide-title");
const addTab = document.querySelector("#add-tab");
const record = document.querySelector("#record");
const recordingState = document.querySelector("#recording-state");
const capture = document.querySelector("#capture");
const status = document.querySelector("#status");
const count = document.querySelector("#count");
const empty = document.querySelector("#empty");
const list = document.querySelector("#steps");
const previewUrls = [];

function clearPreviews() {
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls.length = 0;
}

async function renderPlan() {
  const plan = await getPlan();
  const line = document.querySelector("#plan");
  const link = document.querySelector("#plan-link");
  if (plan.pro) {
    document.querySelector("#plan-text").textContent = plan.source === "early" ? "Pro · early supporter" : "Pro";
    link.hidden = true;
  } else {
    const { count } = await guideUsage();
    document.querySelector("#plan-text").textContent = "Free plan · " + Math.min(count, config.freeGuideLimit) +
      " of " + config.freeGuideLimit + " guides";
    link.hidden = false;
  }
  line.hidden = false;
}

async function renderSteps() {
  const [guide] = await listGuides();
  const steps = await listSteps(guide.id);
  guideTitle.textContent = "Current guide · " + (guide.name?.trim() || "Guide " + guide.id);
  await renderPlan();
  list.replaceChildren();
  clearPreviews();
  count.textContent = "(" + steps.length + ")";
  empty.hidden = steps.length > 0;

  for (const step of steps) {
    const item = document.createElement("li");
    const title = document.createElement("p");
    title.textContent = step.title;
    item.append(title);
    if (step.screenshot) {
      const preview = document.createElement("img");
      preview.loading = "lazy";
      preview.alt = "Screenshot of " + step.title;
      preview.src = URL.createObjectURL(step.screenshot);
      previewUrls.push(preview.src);
      item.append(preview);
      wrapWithMarker(preview, step.marker);
    } else {
      const note = document.createElement("small");
      note.textContent = "No screenshot. " + (step.screenshotNote ?? "");
      item.append(note);
    }
    list.append(item);
  }
}

window.addEventListener("pagehide", clearPreviews);

// Must match hideSettingKey in capture.js.
const hideSensitive = document.querySelector("#hide-sensitive");
const hideKey = "hideSensitiveFields";
hideSensitive.checked = (await chrome.storage.local.get(hideKey))[hideKey] !== false;
hideSensitive.addEventListener("change", async () => {
  await chrome.storage.local.set({ [hideKey]: hideSensitive.checked });
  status.textContent = hideSensitive.checked
    ? "Sensitive fields will be hidden in new screenshots."
    : "Sensitive fields will appear in new screenshots. Check them before sharing.";
});
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

let recording;

function showRecording(nextRecording) {
  recording = nextRecording;
  record.dataset.active = String(Boolean(recording?.active));
  record.textContent = recording?.active ? "Stop recording" : "Start recording";
  let message = recording?.notice ?? "";
  const included = recording?.tabs?.some(item => item.tabId === tab?.id);
  addTab.hidden = !recording?.active || included;
  if (recording?.active) {
    const total = recording.tabs.length;
    const scope = included ? "This tab is included." : "This tab is outside the recording.";
    message = ("Recording " + total + (total === 1 ? " tab. " : " tabs. ") + scope + " " + message).trim();
  }
  if (recording?.missed) message += " Missed captures: " + recording.missed + ".";
  recordingState.textContent = message;
}

async function send(type) {
  const result = await chrome.runtime.sendMessage({ type, tabId: tab?.id, windowId: tab?.windowId });
  if (!result?.ok) throw new Error(result?.message ?? "The capture service did not respond.");
  return result;
}

async function run(action) {
  newGuide.disabled = true;
  addTab.disabled = true;
  record.disabled = true;
  capture.disabled = true;
  try {
    await action();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    newGuide.disabled = false;
    addTab.disabled = false;
    record.disabled = false;
    capture.disabled = false;
  }
}

newGuide.addEventListener("click", () => run(async () => {
  showRecording((await send("new-guide")).recording);
  await renderSteps();
  status.textContent = "Ready for a new guide.";
}));

record.addEventListener("click", () => run(async () => {
  status.textContent = recording?.active ? "Finishing recording…" : "Starting recording…";
  const result = await send(recording?.active ? "stop-recording" : "start-recording");
  showRecording(result.recording);
  status.textContent = result.recording?.active ? "" : "Guide saved. Choose New guide for a clean draft.";
  await renderSteps();
}));

addTab.addEventListener("click", () => run(async () => {
  status.textContent = "Adding tab…";
  showRecording((await send("add-recording-tab")).recording);
  status.textContent = "Tab added.";
}));

capture.addEventListener("click", () => run(async () => {
  status.textContent = "Capturing…";
  await send("capture-step");
  status.textContent = "Step saved.";
  await renderSteps();
}));

await run(async () => {
  showRecording((await send("get-recording")).recording);
  await renderSteps();
});


