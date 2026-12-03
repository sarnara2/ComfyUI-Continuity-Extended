import { el, icon, mountOverlay } from "./dom.js";
import { imageSheetText as t, installImageSheetStyles } from "./sheet-image-style.js";

export function mountSheetOverlay(overlay, close) {
  overlay.addEventListener("keydown", event => {
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const controls = [...overlay.querySelectorAll("button,input,select,textarea,a[href],[tabindex]")]
      .filter(control => control.tabIndex >= 0 && !control.matches(":disabled") && control.getClientRects().length);
    const edge = event.shiftKey ? controls[0] : controls.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
  });
  return mountOverlay(overlay, close);
}

const FACE_MARKS = ["neutral", "smile", "surprise", "frown"];
const accents = {
  "Three-quarter": "quarter-left", "Three-quarter left": "quarter-left",
  "Left three-quarter": "quarter-left", "Three-quarter right": "quarter-right",
  "Right three-quarter": "quarter-right", "Side profile": "profile-left",
  "Left profile": "profile-left", "Right profile": "profile-right", Back: "back",
};
const displayName = choice => t(choice?.label ?? "Choose an option");
const shortViews = {
  "Left three-quarter": "L ¾", "Right three-quarter": "R ¾",
  "Three-quarter left": "L ¾", "Three-quarter right": "R ¾",
  "Left profile": "L side", "Right profile": "R side",
  "Face close-up": "Face",
};

function portrait(direction = "front", expression = null) {
  return el("span", { class: "mmc-sheet-figure " + direction + (expression ? " " + expression : "") },
    [el("i", { class: "mmc-sheet-figure-head" }), el("i", { class: "mmc-sheet-figure-body" })]);
}

function visualView(view, { expression = null, portraitSide = null } = {}) {
  return el("span", {
    class: "mmc-sheet-visual-view" + (portraitSide ? " mmc-sheet-visual-portrait" : ""),
    "data-sheet-portrait-side": portraitSide,
  }, [
    portrait(accents[view] ?? "front", expression),
    el("small", {}, [
      el("span", { class: "mmc-sheet-visual-label", text: t(view) }),
      shortViews[view] ? el("span", { class: "mmc-sheet-visual-label-compact", text: t(shortViews[view]) }) : null,
    ]),
  ]);
}

function viewsPreview(views, columns, { face = false, expressions = false, ratio = null, closeupLayout = false } = {}) {
  const style = { "--sheet-columns": String(Math.max(1, columns)), ...(ratio ? { "--sheet-body-ratio": String(ratio) } : {}) };
  const classes = ["mmc-sheet-visual-views", face ? "closeups" : "", ratio ? "composed" : "",
    closeupLayout ? "mmc-sheet-closeup-turnaround" : ""].filter(Boolean).join(" ");
  return el("span", { class: classes, style },
    views.map((view, index) => visualView(view, { expression: expressions ? FACE_MARKS[index] : null })));
}

const frames = (count, className = "") => el("span", { class: "mmc-sheet-visual-frames " + className },
  Array.from({ length: count }, () => el("i")));

function faceRow(mode) {
  if (mode === "angles") return viewsPreview(["Front", "Three-quarter", "Side profile", "Back"], 4, { face: true });
  if (mode === "expressions") return viewsPreview(["Neutral", "Smile", "Surprised", "Frown"], 4, { face: true, expressions: true });
  return null;
}

function wideViews(views, { portraitSide, portraitWeight, aspectRatio }) {
  const closeUp = visualView("Face close-up", { portraitSide });
  const portraitColumn = `minmax(0,${portraitWeight}fr)`;
  const bodyColumns = `repeat(${views.length},minmax(0,1fr))`;
  const panels = views.map(view => visualView(view));
  return el("span", {
    class: "mmc-sheet-visual-views mmc-sheet-visual-wide",
    "data-sheet-wide-aspect": aspectRatio,
    style: {
      "--sheet-wide-columns": portraitSide === "right" ? bodyColumns + " " + portraitColumn : portraitColumn + " " + bodyColumns,
      "--sheet-wide-aspect": aspectRatio.replace(":", " / "),
    },
  }, portraitSide === "right" ? [...panels, closeUp] : [closeUp, ...panels]);
}

function layoutPreview(visual) {
  const views = visual.viewRows?.flat() ?? visual.views ?? [];
  if (visual.singlePortrait) {
    return el("span", { class: "mmc-sheet-single-portrait", style: { aspectRatio: visual.aspectRatio.replace(":", " / ") } },
      [visualView(views[0])]);
  }
  const columns = visual.columns ?? visual.viewRows?.[0]?.length ?? views.length;
  const wide = ["left", "right"].includes(visual.portraitSide);
  const bodies = wide ? wideViews(views, visual) : viewsPreview(views, columns, {
    ratio: visual.ratio, face: visual.closeups, closeupLayout: visual.closeups,
  });
  const faces = faceRow(visual.faces);
  if (!visual.ratio && !faces && !visual.photo) return bodies;
  return el("span", { class: "mmc-sheet-visual-composite", style: {
    "--sheet-composite-width": wide ? "440px" : columns < views.length ? "212px" : "296px",
  } }, [
    visual.photo ? el("span", { class: "mmc-sheet-visual-reference" }, [
      el("img", { src: visual.photo, alt: "" }), el("small", { text: t("Reference photo") }),
    ]) : null,
    el("span", { class: "mmc-sheet-visual-composite-rows" }, [bodies, faces]),
  ]);
}

/** Schematic previews carry no media or model dependencies. */
export function sheetPreview(visual) {
  if (!visual) return null;
  let sample;
  switch (visual.kind) {
  case "layout":
    sample = layoutPreview(visual);
    break;
  case "framing":
    sample = el("span", { class: "mmc-sheet-visual-framing " + (visual.mode === "full" ? "full" : "source") },
      [portrait(), el("i", { class: "crop" })]);
    break;
  case "proportion":
    sample = el("span", { class: "mmc-sheet-visual-proportion" }, [
      el("i", { style: { "--sheet-panel-ratio": String(visual.ratio) } }),
      el("small", { text: visual.label ?? "1 : " + visual.ratio }),
    ]);
    break;
  case "faces":
    sample = faceRow(visual.mode) ?? frames(1);
    break;
  case "output":
    sample = frames(visual.mode === "views" ? visual.count ?? 4 : visual.mode === "source" ? 2 : 1,
      visual.mode === "source" ? "with-source" : "");
    break;
  case "resolution":
    sample = el("span", { class: "mmc-sheet-visual-resolution", style: { "--sheet-resolution": String(visual.pixels / 16) } },
      [el("b", { text: visual.label ?? visual.pixels + " MP" })]);
    break;
  case "speed":
    sample = el("span", { class: "mmc-sheet-visual-speed" },
      Array.from({ length: visual.steps }, (_, index) => el("i", { text: String(index + 1) })));
    break;
  case "grain":
    sample = el("span", { class: "mmc-sheet-visual-grain", style: { "--sheet-grain": String((3 - visual.level) / 3) } });
    break;
  case "model":
    sample = el("span", { class: "mmc-sheet-visual-model" }, [icon("model", 16), el("b", { text: t(visual.label ?? "Model file") })]);
    break;
  default:
    return null;
  }
  return el("span", { class: "mmc-sheet-visual", "data-sheet-preview": visual.kind, "aria-hidden": "true" }, [sample]);
}

/** A compact button with a keyboard-accessible, visual option dialog. */
export function sheetChoice({ label, value, options, onPick, disabled = false, note = null, scrollable = false, onOpen, onClose }) {
  const current = options.find(choice => String(choice.id) === String(value));
  const title = t(label);
  const anchor = el("button", {
    type: "button", class: "mmc-sheet-choice", disabled,
    "aria-label": title, "aria-haspopup": "dialog", "aria-expanded": false, "data-sheet-choice": label,
    title: [displayName(current), current?.metric].filter(Boolean).join(" · "),
    "aria-description": current?.metric ? displayName(current) + " · " + current.metric : undefined,
    onclick: () => openChoices(anchor, { label, title, current, options, onPick, note, scrollable, onOpen, onClose }),
  }, [el("span", { text: displayName(current) }),
    current?.metric ? el("small", { class: "mmc-sheet-choice-metric", text: current.metric }) : null, icon("chevron", 12)]);
  return anchor;
}

function openChoices(anchor, { label, title, current, options, onPick, note, scrollable, onOpen, onClose }) {
  if (anchor.getAttribute("aria-expanded") === "true") return;
  installImageSheetStyles();
  anchor.setAttribute("aria-expanded", "true");
  const grid = el("div", { class: "mmc-sheet-choice-grid", role: "group", "aria-label": title });
  const pager = scrollable ? null : el("div", { class: "mmc-sheet-choice-pager" });
  const small = matchMedia("(max-width: 360px) and (max-height: 680px), (max-height: 490px)").matches;
  const pageSize = small ? 2 : matchMedia("(max-width: 490px), (max-height: 660px)").matches ? 4 : 6;
  const searchable = options.length > 6;
  let page = scrollable ? 0 : Math.floor(Math.max(0, options.indexOf(current)) / pageSize);
  let filter = "";
  let closeOverlay;
  const owner = anchor.closest(".mmc-overlay");
  const observer = new MutationObserver(() => { if (!anchor.isConnected) close(false); });
  function close(restore = true) {
    if (!closeOverlay) return;
    observer.disconnect();
    closeOverlay();
    closeOverlay = null;
    onClose?.(close);
    anchor.setAttribute("aria-expanded", "false");
    if (restore) anchor.focus();
  }
  function choose(id) {
    close(false);
    onPick(id);
    const replacement = anchor.isConnected ? anchor : [...(owner ?? document).querySelectorAll(".mmc-sheet-choice")]
      .find(button => button.dataset.sheetChoice === label);
    replacement?.focus();
  }
  function draw() {
    const visible = options.filter(choice => !filter || displayName(choice).toLocaleLowerCase().includes(filter));
    const pageCount = pager ? Math.max(1, Math.ceil(visible.length / pageSize)) : 1;
    page = Math.min(page, pageCount - 1);
    const items = pager ? visible.slice(page * pageSize, (page + 1) * pageSize) : visible;
    grid.replaceChildren(...items.map(choice => el("button", {
      type: "button", class: "mmc-sheet-choice-option" + (choice.visual ? "" : " text-only"),
      disabled: choice.disabled, "aria-pressed": choice === current, "data-sheet-option": String(choice.id),
      onclick: () => choose(choice.id),
    }, [
      sheetPreview(choice.visual),
      el("span", { class: "mmc-sheet-choice-option-name", text: displayName(choice) }),
      choice.metric ? el("small", { class: "mmc-sheet-choice-metric", text: choice.metric }) : null,
      choice.detail ? el("span", { class: "mmc-sheet-choice-option-detail", text: t(choice.detail) }) : null,
    ])));
    if (!items.length) grid.append(el("p", { class: "mmc-sheet-note", text: t("No matching options") }));
    if (!pager) return;
    const move = (text, delta, disabled) => el("button", {
      type: "button", class: "mmc-sheet-button", disabled, text: t(text), onclick: () => { page += delta; draw(); pager.querySelector("button:not(:disabled)")?.focus(); },
    });
    pager.replaceChildren(...(pageCount > 1 ? [
      move("Previous", -1, page === 0),
      el("span", { "aria-live": "polite", text: (page + 1) + " / " + pageCount }),
      move("Next", 1, page === pageCount - 1),
    ] : []));
  }
  const exit = el("button", {
    type: "button", class: "mmc-close", text: "✕", "aria-label": t("Close"), onclick: () => close(),
  });
  const search = searchable ? el("input", {
    type: "search", placeholder: t("Find an option"), "aria-label": t("Find an option"),
    oninput: event => { filter = event.target.value.trim().toLocaleLowerCase(); page = 0; draw(); grid.scrollTop = 0; },
  }) : null;
  const panel = el("section", {
    class: "mmc-sheet-choice-dialog" + (scrollable ? " is-scrollable" : ""),
    role: "dialog", "aria-modal": "true", "aria-label": title,
  }, [
    el("header", { class: "mmc-sheet-choice-head" }, [el("h3", { text: title }), exit]),
    note ? el("p", { class: "mmc-sheet-note", text: t(note) }) : null, search, grid, pager,
  ]);
  const overlay = el("div", {
    class: "mmc-overlay mmc-image-sheet-overlay mmc-sheet-choice-overlay",
    onclick: event => { if (event.target === overlay) close(); },
  }, [panel]);
  closeOverlay = mountSheetOverlay(overlay, close);
  onOpen?.(close);
  if (owner) observer.observe(document.body, { childList: true, subtree: true });
  draw();
  (grid.querySelector('[aria-pressed="true"]:not(:disabled)') ?? search ?? grid.querySelector("button:not(:disabled)") ?? exit).focus();
}
