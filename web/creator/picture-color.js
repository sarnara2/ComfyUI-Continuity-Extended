import { el } from "./dom.js";

export function rgbHex(red, green, blue) {
  return "#" + [red, green, blue].map(channel => Math.round(channel).toString(16).padStart(2, "0")).join("");
}

export function pictureColor(label, initial) {
  let value = initial;
  const preview = el("span", { class: "mmc-picture-color-preview", "aria-hidden": true });
  const hex = el("input", { type: "text", maxlength: 7, spellcheck: "false", autocomplete: "off",
    "aria-label": label("Hex color"), value });
  const button = el("button", { type: "button", class: "mmc-ghost mmc-picture-color-toggle",
    "aria-expanded": false, "aria-label": label("Brush color"), title: label("Brush color"),
    onclick: () => {
      panel.hidden = !panel.hidden;
      button.setAttribute("aria-expanded", String(!panel.hidden));
    },
  }, [preview, el("span", { text: label("Brush color") })]);
  const set = color => {
    value = hex.value = color.toLowerCase();
    preview.style.backgroundColor = value;
  };
  hex.addEventListener("input", () => {
    const color = hex.value.trim();
    if (/^#?[\da-f]{6}$/i.test(color)) set(color.startsWith("#") ? color : "#" + color);
  });
  hex.addEventListener("blur", () => { hex.value = value; });

  const hue = el("input", { type: "range", min: 0, max: 359, value: 0, "aria-label": label("Hue") });
  const field = el("canvas", { class: "mmc-picture-color-field", width: 256, height: 96,
    "aria-label": label("Shade palette") });
  const ctx = field.getContext("2d", { willReadFrequently: true });
  function draw() {
    ctx.fillStyle = "hsl(" + hue.value + " 100% 50%)";
    ctx.fillRect(0, 0, field.width, field.height);
    const white = ctx.createLinearGradient(0, 0, field.width, 0);
    white.addColorStop(0, "#fff");
    white.addColorStop(1, "#fff0");
    ctx.fillStyle = white;
    ctx.fillRect(0, 0, field.width, field.height);
    const black = ctx.createLinearGradient(0, 0, 0, field.height);
    black.addColorStop(0, "#0000");
    black.addColorStop(1, "#000");
    ctx.fillStyle = black;
    ctx.fillRect(0, 0, field.width, field.height);
  }
  hue.addEventListener("input", draw);
  const pick = event => {
    const rect = field.getBoundingClientRect();
    const pixel = (offset, span, size) => Math.min(size - 1, Math.max(0, Math.floor(offset / span * size)));
    const x = pixel(event.clientX - rect.left, rect.width, field.width);
    const y = pixel(event.clientY - rect.top, rect.height, field.height);
    const rgb = ctx.getImageData(x, y, 1, 1).data;
    set(rgbHex(rgb[0], rgb[1], rgb[2]));
  };
  field.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    field.setPointerCapture(event.pointerId);
    pick(event);
  });
  field.addEventListener("pointermove", event => {
    if (field.hasPointerCapture(event.pointerId)) pick(event);
  });
  const panel = el("div", { class: "mmc-picture-color-panel", hidden: true }, [
    field, hue, el("label", {}, [el("span", { text: label("Hex color") }), hex]),
  ]);
  const root = el("div", { class: "mmc-picture-color" }, [button, panel]);
  draw();
  set(initial);
  return {
    root,
    get value() { return value; },
    set value(color) { set(color); },
    close() {
      if (panel.hidden) return false;
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      return true;
    },
  };
}

