import { guideUsage, newGuide, saveStep } from "./steps.js";
import { cleanMarker } from "./marker.js";
import { compareVersions, earlyKey, getPlan, lastFreeForAllVersion } from "./license.js";
import { config } from "./config.js";

// People who installed before Pro existed keep every feature.
chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  if (reason === "update" && previousVersion && compareVersions(previousVersion, lastFreeForAllVersion) <= 0) {
    chrome.storage.local.set({ [earlyKey]: true }).catch(() => {});
  }
});

// Free plan: a new guide is refused once the limit of guides with steps is
// reached. Checked before anything changes, so a refused request leaves any
// running recording alone.
async function startNewGuide() {
  const [plan, usage] = await Promise.all([getPlan(), guideUsage()]);
  if (!plan.pro && usage.currentHasSteps && usage.count >= config.freeGuideLimit) {
    throw new Error("The free plan includes " + config.freeGuideLimit + " guides. Upgrade to Pro for unlimited " +
      "guides, or delete a guide in My guides to make room.");
  }
  await stopRecording();
  await newGuide();
}

const recordingKey = "recording";
const captureInterval = 550;
let queue = Promise.resolve();
let lastCapture = 0;

function enqueue(task) {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

function originOf(url) {
  return /^https?:\/\//.test(url ?? "") ? new URL(url).origin : null;
}

async function getRecording() {
  return (await chrome.storage.session.get(recordingKey))[recordingKey];
}

async function setRecording(recording) {
  await chrome.storage.session.set({ [recordingKey]: recording });
}

function updateBadge(tabId, text) {
  return chrome.action.setBadgeText({ tabId, text }).catch(() => {});
}

function installClickListener(token) {
  globalThis.runbookClickListener?.abort();
  const controller = new AbortController();
  globalThis.runbookClickListener = controller;

  const clean = text => (text ?? "").replace(/\s+/g, " ").trim();

  // Name the control the way a reader would see it: its accessible label,
  // visible text, input value, tooltip, or image alt text.
  function labelOf(element) {
    let label = clean(element.getAttribute("aria-label"));
    if (!label) {
      const ids = clean(element.getAttribute("aria-labelledby")).split(" ").filter(Boolean);
      label = clean(ids.map(id => document.getElementById(id)?.textContent).join(" "));
    }
    if (!label) label = clean(element.matches("input") ? element.value : element.innerText);
    if (!label) label = clean(element.getAttribute("title"));
    if (!label) label = clean(element.querySelector("img[alt]")?.alt);
    return label.length > 60 ? label.slice(0, 59).trimEnd() + "…" : label;
  }

  // Store the control's box as fractions of the viewport so it maps onto the
  // screenshot at any device pixel ratio or zoom level.
  function markerOf(element) {
    const rect = element.getBoundingClientRect();
    const width = window.innerWidth || document.documentElement.clientWidth;
    const height = window.innerHeight || document.documentElement.clientHeight;
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(width, rect.right);
    const bottom = Math.min(height, rect.bottom);
    if (!width || !height || right - left < 1 || bottom - top < 1) return null;
    const marker = { x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height };
    // A box covering most of the page would point at nothing in particular.
    return marker.w * marker.h > 0.4 ? null : marker;
  }

  const selector = "a[href], button, input[type=button], input[type=submit], [role=button], [role=link]";

  function send(type, event) {
    if (!event.isTrusted || event.button !== 0) return;
    const target = event.target.closest?.(selector);
    if (!target) return;

    chrome.runtime.sendMessage({
      type,
      token,
      title: document.title.slice(0, 240),
      label: labelOf(target),
      marker: markerOf(target)
    }).then(result => {
      if (result?.inactive) controller.abort();
    }).catch(() => {});
  }

  // Pressing the mouse button starts the screenshot while the page still shows
  // the control. The click that follows turns that screenshot into a step.
  document.addEventListener("pointerdown", event => send("prepare-click", event), { capture: true, signal: controller.signal });
  document.addEventListener("click", event => send("record-click", event), { capture: true, signal: controller.signal });
}

function injectRecorder(recording) {
  return chrome.scripting.executeScript({
    target: { tabId: recording.tabId },
    func: installClickListener,
    args: [recording.token]
  });
}

async function addRecordingTab(tabId, windowId, start) {
  const existing = await getRecording();
  if (start && existing?.active) throw new Error("A recording is already running.");
  if (!start && !existing?.active) throw new Error("Start a recording first.");
  const recording = start ? { token: crypto.randomUUID(), active: true, tabs: [], missed: 0 } : existing;
  if (recording.tabs.some(tab => tab.tabId === tabId)) return recording;

  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab?.id !== tabId || !originOf(tab?.url)) {
    throw new Error("Open Runbook Pack on a regular web page to add that tab. For the mock portal, use the local demo server.");
  }
  const entry = { tabId, windowId, origin: originOf(tab.url) };
  try {
    await injectRecorder({ ...entry, token: recording.token });
  } catch {
    throw new Error("Chrome could not record this page. Try another website.");
  }

  const next = { ...recording, tabs: [...recording.tabs, entry], notice: "" };
  await setRecording(next);
  await updateBadge(tabId, "REC");
  return next;
}

async function stopRecording() {
  const recording = await getRecording();
  if (!recording?.active) return recording;

  pressed.clear();
  const next = { ...recording, active: false, tabs: [], notice: "Recording stopped." };
  await setRecording(next);
  await Promise.all(recording.tabs.map(async ({ tabId }) => {
    await updateBadge(tabId, "");
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => globalThis.runbookClickListener?.abort()
    }).catch(() => {});
  }));
  return next;
}

async function removeRecordingTab(tabId, reason, token) {
  const recording = await getRecording();
  if (!recording?.active || (token && token !== recording.token) ||
      !recording.tabs.some(tab => tab.tabId === tabId)) return;
  const tabs = recording.tabs.filter(tab => tab.tabId !== tabId);
  await setRecording({ ...recording, tabs, active: tabs.length > 0, notice: reason });
  await updateBadge(tabId, "");
}

async function requireActiveTab(tabId, windowId, origin) {
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  const tabOrigin = originOf(tab?.url);
  if (tab?.id !== tabId) throw new Error("The tab changed before the screenshot finished.");
  if (!tabOrigin || (origin && origin !== tabOrigin)) {
    throw new Error("The tab left the page or site Runbook Pack could capture.");
  }
  return tab;
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Also read by popup.js. On unless the user turns it off.
const hideSettingKey = "hideSensitiveFields";

async function shouldHideSensitive() {
  const stored = await chrome.storage.local.get(hideSettingKey);
  return stored[hideSettingKey] !== false;
}

// Runs in the page. Marks fields that look like passwords, emails, phone
// numbers, card or account numbers, or secrets, and masks them until the
// screenshot is taken. Resolves once the browser has painted the change.
function maskSensitiveFields() {
  const skipped = new Set(["hidden", "button", "submit", "reset", "checkbox", "radio", "range", "color", "file", "image"]);
  const sensitiveTypes = new Set(["password", "email", "tel"]);
  const hint = /pass|pwd|secret|token|otp|one-time|pin\b|card|cc-?(num|csc|exp)|cvv|cvc|csc|iban|swift|routing|account.?(num|no)|ssn|social.?sec|tax.?id|e-?mail|phone|mobile|\btel\b/i;
  const emailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const cardLike = /^(?:\d[ -]?){12,18}\d$/;

  for (const field of document.querySelectorAll("input, textarea")) {
    const type = (field.getAttribute("type") ?? "text").toLowerCase();
    if (skipped.has(type)) continue;
    const value = (field.value ?? "").trim();
    const hints = [field.name, field.id, field.getAttribute("autocomplete"), field.getAttribute("aria-label"), field.placeholder].join(" ");
    if (sensitiveTypes.has(type) || hint.test(hints) || emailLike.test(value) || cardLike.test(value)) {
      field.setAttribute("data-runbook-masked", "");
    }
  }

  let style = document.getElementById("runbook-pack-mask");
  if (!style) {
    style = document.createElement("style");
    style.id = "runbook-pack-mask";
    style.textContent = "[data-runbook-masked]{-webkit-text-security:disc!important;filter:blur(5px)!important}";
    (document.head ?? document.documentElement).append(style);
  }

  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)));
    setTimeout(() => resolve(true), 150);
  });
}

function unmaskSensitiveFields() {
  document.getElementById("runbook-pack-mask")?.remove();
  for (const field of document.querySelectorAll("[data-runbook-masked]")) field.removeAttribute("data-runbook-masked");
}

async function hideSensitive(tabId) {
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId }, func: maskSensitiveFields });
    if (result?.result !== true) throw new Error();
  } catch {
    // Never fall back to an unmasked screenshot while the setting is on.
    await showSensitive(tabId);
    throw new Error("Runbook Pack could not hide sensitive fields on this page, so it skipped the screenshot.");
  }
}

function showSensitive(tabId) {
  return chrome.scripting.executeScript({ target: { tabId }, func: unmaskSensitiveFields }).catch(() => {});
}

async function captureStep(tabId, windowId, origin) {
  const wait = captureInterval - (Date.now() - lastCapture);
  if (wait > 0) await delay(wait);
  let tab = await requireActiveTab(tabId, windowId, origin);

  if (origin) {
    const deadline = Date.now() + 3000;
    while (tab.status === "loading" && Date.now() < deadline) {
      await delay(100);
      tab = await requireActiveTab(tabId, windowId, origin);
    }
    if (tab.status === "loading") throw new Error("The page was still loading.");
  }

  const hide = await shouldHideSensitive();
  if (hide) await hideSensitive(tabId);

  let screenshotUrl;
  try {
    lastCapture = Date.now();
    screenshotUrl = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  } catch {
    throw new Error("Chrome could not capture this tab. Try a regular website.");
  } finally {
    if (hide) await showSensitive(tabId);
  }

  const current = await requireActiveTab(tabId, windowId, origin);
  if (current.url !== tab.url) {
    throw new Error("The active page changed during capture. Try again.");
  }

  const screenshot = await (await fetch(screenshotUrl)).blob();
  return { title: current.title || "Untitled step", screenshot, url: current.url };
}

function clickLabel(value) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 80);
}


// Screenshots taken when a control is pressed, waiting for the click that
// follows. Keyed by tab; a newer press replaces an older one.
const pressed = new Map();
const pressTimeout = 5000;

async function recordingEntry(message, sender) {
  const recording = await getRecording();
  const entry = recording?.tabs?.find(tab => tab.tabId === sender.tab?.id);
  if (!recording?.active || message.token !== recording.token || !entry ||
      sender.frameId !== 0 || originOf(sender.url) !== entry.origin) {
    return {};
  }
  return { recording, entry };
}

async function prepareClick(message, sender) {
  const { entry } = await recordingEntry(message, sender);
  if (!entry) return { inactive: true };

  const press = { url: sender.url, marker: cleanMarker(message.marker), at: Date.now() };
  pressed.set(entry.tabId, press);
  try {
    press.capture = await captureStep(entry.tabId, entry.windowId, entry.origin);
  } catch {
    // The click falls back to a screenshot of its own.
  }
  return {};
}

async function recordClick(message, sender) {
  const { recording, entry } = await recordingEntry(message, sender);
  if (!entry) return { inactive: true };

  const label = clickLabel(message.label);
  const press = pressed.get(entry.tabId);
  pressed.delete(entry.tabId);
  let step;
  try {
    // Prefer the screenshot from when the control was pressed: it still shows
    // the control. Keyboard activation has no press, so capture right away.
    let capture, marker;
    if (press?.capture && press.url === sender.url && Date.now() - press.at < pressTimeout) {
      capture = press.capture;
      marker = press.marker;
    } else {
      capture = await captureStep(entry.tabId, entry.windowId, entry.origin);
      marker = cleanMarker(message.marker);
    }
    step = { title: label ? 'Click "' + label + '"' : capture.title, screenshot: capture.screenshot };
    // The control's position only matches a screenshot of the page it was on.
    // If the page changed first, the marker would point at nothing.
    if (marker && capture.url === sender.url) step.marker = marker;
  } catch (error) {
    // Chrome can only screenshot the active tab. Preserve the click when its
    // screenshot is unavailable, without taking a picture of the next tab.
    const title = typeof message.title === "string" ? message.title.trim().slice(0, 240) : "";
    step = {
      title: label ? 'Click "' + label + '"' : title || "Untitled step",
      screenshot: null,
      screenshotNote: error.message
    };
  }

  try {
    await saveStep(step);
  } catch {
    await setRecording({ ...recording, missed: recording.missed + 1 });
  }
  return {};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const fromPopup = sender.url === chrome.runtime.getURL("popup.html");
  const fromReview = sender.url === chrome.runtime.getURL("review.html");
  const fromPage = message?.type === "record-click" || message?.type === "prepare-click";
  if (!fromPopup && !(fromReview && message?.type === "new-guide") && !fromPage) return;

  const task = enqueue(async () => {
    if (message.type === "new-guide" && (fromPopup || fromReview)) {
      await startNewGuide();
      return { recording: await getRecording() };
    }
    if (!fromPopup) {
      return message.type === "prepare-click" ? prepareClick(message, sender) : recordClick(message, sender);
    }

    switch (message.type) {
      case "get-recording":
        return { recording: await getRecording() };
      case "start-recording":
        return { recording: await addRecordingTab(message.tabId, message.windowId, true) };
      case "add-recording-tab":
        return { recording: await addRecordingTab(message.tabId, message.windowId, false) };
      case "stop-recording":
        return { recording: await stopRecording() };
      case "capture-step":
        const { title, screenshot } = await captureStep(message.tabId, message.windowId);
        await saveStep({ title, screenshot });
        return {};
      default:
        throw new Error("Unknown Runbook Pack action.");
    }
  });

  task.then(
    result => respond({ ok: true, ...result }),
    error => respond({ ok: false, message: error.message })
  );
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status !== "complete") return;

  // Install on the new document without waiting for the prior click's screenshot.
  getRecording().then(async recording => {
    if (!recording?.active) return;
    const entry = recording.tabs.find(item => item.tabId === tabId);
    if (!entry) return;

    if (originOf(tab.url) === entry.origin) {
      await injectRecorder({ ...entry, token: recording.token });
    } else {
      await enqueue(() => removeRecordingTab(tabId, "A recorded tab left its site.", recording.token));
    }
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener(tabId => {
  enqueue(() => removeRecordingTab(tabId, "A recorded tab closed.")).catch(() => {});
});

chrome.tabs.onDetached.addListener(tabId => {
  enqueue(() => removeRecordingTab(tabId, "A recorded tab moved to another window. Add it again to resume.")).catch(() => {});
});
