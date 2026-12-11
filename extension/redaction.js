const dialog = document.querySelector("#redaction");
const canvas = dialog.querySelector("canvas");
const context = canvas.getContext("2d");
const undo = dialog.querySelector("#undo-mask");
const cancel = dialog.querySelector("#cancel-redaction");
const save = dialog.querySelector("#save-redaction");
const status = dialog.querySelector("#redaction-status");

let bitmap;
let commit;
let masks = [];
let drag;
let saving = false;

function drawBox({ from, to }) {
  const left = Math.floor(Math.min(from.x, to.x));
  const top = Math.floor(Math.min(from.y, to.y));
  const right = Math.ceil(Math.max(from.x, to.x));
  const bottom = Math.ceil(Math.max(from.y, to.y));
  context.fillStyle = "#000";
  context.fillRect(left, top, right - left, bottom - top);
}

function render() {
  if (!bitmap) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  masks.forEach(drawBox);
  if (drag) drawBox(drag);
  undo.disabled = save.disabled = saving || Boolean(drag) || masks.length === 0;
}

function point(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - bounds.left) * canvas.width / bounds.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - bounds.top) * canvas.height / bounds.height))
  };
}

canvas.addEventListener("pointerdown", event => {
  if (!bitmap || saving || drag || event.button !== 0) return;
  const from = point(event);
  drag = { id: event.pointerId, from, to: from };
  canvas.setPointerCapture(event.pointerId);
  render();
});

canvas.addEventListener("pointermove", event => {
  if (drag?.id !== event.pointerId) return;
  drag.to = point(event);
  render();
});

canvas.addEventListener("pointerup", event => {
  if (drag?.id !== event.pointerId) return;
  drag.to = point(event);
  if (Math.abs(drag.to.x - drag.from.x) >= 2 && Math.abs(drag.to.y - drag.from.y) >= 2) {
    masks.push(drag);
  }
  drag = undefined;
  render();
});

canvas.addEventListener("lostpointercapture", event => {
  if (drag?.id !== event.pointerId) return;
  drag = undefined;
  render();
});

undo.addEventListener("click", () => {
  masks.pop();
  render();
});

cancel.addEventListener("click", () => dialog.close());
dialog.addEventListener("cancel", event => {
  if (saving) event.preventDefault();
});
dialog.addEventListener("close", () => {
  bitmap?.close();
  bitmap = undefined;
  commit = undefined;
  masks = [];
  drag = undefined;
  canvas.width = canvas.height = 0;
});

save.addEventListener("click", async () => {
  if (saving || drag || !masks.length) return;
  saving = true;
  cancel.disabled = true;
  status.textContent = "Saving…";
  render();
  try {
    const screenshot = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!screenshot) throw new Error("Could not create the redacted screenshot.");
    await commit(screenshot);
    dialog.close();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    saving = false;
    cancel.disabled = false;
    if (dialog.open) render();
  }
});

export async function openRedaction(screenshot, saveScreenshot) {
  if (dialog.open) return;
  status.textContent = "Loading screenshot…";
  undo.disabled = save.disabled = true;
  commit = saveScreenshot;
  dialog.showModal();
  try {
    const image = await createImageBitmap(screenshot);
    if (!dialog.open || commit !== saveScreenshot) {
      image.close();
      return;
    }
    bitmap = image;
    canvas.width = image.width;
    canvas.height = image.height;
    status.textContent = "";
    render();
  } catch {
    if (dialog.open && commit === saveScreenshot) status.textContent = "Could not open this screenshot.";
  }
}
