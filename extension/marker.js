// A click marker is stored as fractions of the screenshot ({ x, y, w, h } in
// 0..1), so it is not part of the image itself. The review page and popup show
// it as an overlay; exports draw it into a copy of the screenshot.

const color = "#ff5a1f";

// Accept only a well-formed box inside the screenshot. Markers come from web
// pages and backup files, so nothing else is trusted.
export function cleanMarker(value) {
  if (!value || typeof value !== "object") return null;
  const marker = {};
  for (const key of ["x", "y", "w", "h"]) {
    const number = value[key];
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0 || number > 1) return null;
    marker[key] = number;
  }
  return marker.w > 0 && marker.h > 0 && marker.x + marker.w <= 1.001 && marker.y + marker.h <= 1.001 ? marker : null;
}

export function wrapWithMarker(image, marker) {
  if (!marker) return image;
  const frame = document.createElement("span");
  frame.className = "marker-frame";
  const box = document.createElement("span");
  box.className = "click-marker";
  box.setAttribute("aria-hidden", "true");
  box.style.left = marker.x * 100 + "%";
  box.style.top = marker.y * 100 + "%";
  box.style.width = marker.w * 100 + "%";
  box.style.height = marker.h * 100 + "%";
  image.replaceWith(frame);
  frame.append(image, box);
  return frame;
}

export async function drawMarker(screenshot, marker) {
  if (!marker) return screenshot;
  const bitmap = await createImageBitmap(screenshot);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0);

    const unit = Math.max(1, bitmap.width / 1280);
    const pad = 5 * unit;
    const line = 3 * unit;
    const left = marker.x * bitmap.width - pad;
    const top = marker.y * bitmap.height - pad;
    const width = marker.w * bitmap.width + pad * 2;
    const height = marker.h * bitmap.height + pad * 2;
    const radius = Math.min(10 * unit, width / 2, height / 2);

    context.beginPath();
    context.roundRect(left, top, width, height, radius);
    context.fillStyle = "rgb(255 90 31 / 12%)";
    context.fill();
    context.lineWidth = line;
    context.strokeStyle = color;
    context.stroke();
    return await canvas.convertToBlob({ type: "image/png" });
  } finally {
    bitmap.close();
  }
}
