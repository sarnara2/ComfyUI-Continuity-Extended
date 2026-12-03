import { localizeDiagnostic, renderDiagnostic } from "./server-messages.js";
import { revealContent } from "./content-motion.js";
import { chooseRemoval, referencedMediaPaths, removalResultText, showRemovalNotice } from "./delete-choice.js";
import { parseMediaPath } from "./output-path.js";
// The asset picker modal: tabs, search, upload, a grid of the selected folder, and
// a slot counter that stops you selecting more than the model accepts.

import { el, ICONS, svg, icon, mountOverlay, dismissable, placeNear } from "./dom.js";
import { listAssets, listingTruncated, listedFolders, makeFolder, removeFolder,
         viewUrl, stillUrl, upload, moveAsset, probeAudio,
         removeMediaFiles, pickerMediaKey as visibilityKey, setPickerMediaHidden, loadPickerPrefs, savePickerPrefs, buildPlate,
         cutPanel, uploadRefMod, download, listExternalFolders, chooseExternalFolder,
         listExternalAssets, checkExternalAssets, importExternalAssets, removeExternalFolder,
         relinkExternalFolder, rememberExternalFile } from "./api.js";
import { openTrim, trimLabel } from "./trim.js";
import { openPicture, cropLabel } from "./picture.js";
import { greyField } from "./subject.js";
import { VIDEO_RULES } from "./canvas.js";
import { aspectGlyph } from "./pills.js";
import { t } from "./i18n.js";
import { readViewPrefs, patchViewPrefs, pickerViewContext, pickerViewKind } from "./viewprefs.js";
import { discardPickedPaths, pickerSelectionContext, readPickedPaths, writePickedPaths } from "./picker-checks.js";
import { takeSlate, turner } from "./slate.js";
import { memberFromMod } from "./presets.js";
import { queueState, watch as watchQueue, dropQueued } from "./queue.js";
import { takeOptions, takeWord } from "./state.js";
import { FolderPreviewLoader, folderPreviewTile } from "./folder-preview.js";
import { listProjectPickerAssets, projectPickerPath } from "./picker-project.js";
import { noteDeletedProjectReferences } from "./project-reference-status.js";

// "renders" is a tab, not a kind: it browses the output folder instead of a
// slice of the input one, and the files under it keep their own kinds — a
// picked render is attached as the video it is.
//
// Everything else about it is the same folder: shelves, stars, organize mode,
// drag-to-move and delete all work there exactly as they do on the input tabs,
// because a finished render needs filing more than an uploaded clip does. The
// only thing the gallery cannot do is take an upload, since renders arrive by
// being rendered. `activeAssets` is what keeps that one implementation: it is
// the list the current tab is looking at, and every organize path goes through
// it rather than reaching for `this.assets`.
const KIND_LABEL = { image: "Image", video: "Video", audio: "Audio",
                     renders: "Renders", guides: "Guide", refmods: "RefMod", meshes: "Meshes" };
const ACCEPT = { image: "image/*", video: "video/*", audio: "audio/*",
                 guides: "image/*,video/*", refmods: ".safetensors" };
const PROJECT_REFERENCE_TABS = ["image", "video", "audio"];

const PLATE_EDGES = [1024, 2048, 4096];
const PLATE_SHAPES = VIDEO_RULES.aspects.filter(([, ratio]) => ratio >= 1)
  .sort((a, b) => b[1] - a[1]);

function platePreviewKey(asset, panel, plate) {
  return JSON.stringify([panel.path, asset.mtime, panel.crop, panel.points,
                         plate.model, plate.segment, plate.backdrop]);
}

// Where the ControlNet bench writes, and so the whole of what the guide tab
// shows. Mirrors `control.SUBFOLDER`.
//
// A tab and not a kind, exactly as "renders" is one: that tab browses a
// different *folder* while its files keep their own kinds, and this browses a
// different *corner* of the input folder while its files stay clips and stills. Both are
// the same idea — a tab is a place to look, a kind is what a file is — and
// making the guide a fourth kind would have meant teaching the caps, the
// grammar and compile.py about a kind that does not exist.
const GUIDE_SUBFOLDER = "continuity/control";
const isGuide = (asset) =>
  (asset.kind === "video" || asset.kind === "image")
  && (asset.subfolder || "").startsWith(GUIDE_SUBFOLDER);
// What a configured video cell says about itself, short enough for the badge.
const TRACK_BADGE = { "picture+sound": "sound", "picture": "silent", "sound": "sound only" };
// How many cells the grid materialises per batch. A folder of hundreds of
// files used to become hundreds of cells and thumbnail requests at once, which
// froze the browser; now a sentinel at the bottom fetches the next batch as it
// scrolls into view.
const PAGE_SIZE = 60;
// Where lazy scrolling stops and pages begin. Within a page cells still arrive
// in PAGE_SIZE batches; past it a pager appears, because a ten-thousand-file
// folder should be jumped through, not scrolled end to end.
const PER_PAGE = 240;
const VIEW_MODES = ["large", "small", "details"];
const VIEW_LABEL = { large: "Large thumbnails", small: "Small thumbnails", details: "Details" };
const relativeDirectory = (value) => typeof value === "string" && value.length <= 1024
  && !/[\\\u0000-\u001f\u007f]/.test(value) && !value.startsWith("/")
  && (value === "" || value.split("/").every((part) => part && part !== "." && part !== "..")) ? value : "";
const FOLDER_WIDTH_KEY = "mmc.picker.folder-width";
let rememberedFolderWidth = null;
let folderWidthStorageUnavailable = false;
let pickerSequence = 0;

/** A face count the way the image-to-3D tool writes one: 200k, 1.2M. */
const meshFaces = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);

/** The small chevron the shelf row points with: sideways between crumbs, and
 *  on a chip that has folders inside it. CSS turns it. */
function chevron(cls) {
  const mark = icon("chevron", 12);
  mark.classList.add(cls);
  return mark;
}

/**
 * @param {object} options
 * @param {string[]} options.kinds        tabs to show, in order
 * @param {string} options.kind           tab to open on
 * @param {(kind:string)=>{used:number,max:number,filesLeft:number}} options.capacity
 *   how many slots the caller's buckets have left. **Optional.** Omitted means
 *   the caller is not bounded by reference slots at all — the sound lane is
 *   bounded by the length of the piece, not by a bucket — and the picker then
 *   counts what is selected instead of pricing it against a maximum. It used to
 *   be read unconditionally, so a caller that had no slots to report crashed the
 *   modal on mount rather than being told it had to invent some.
 * @param {boolean} options.single        pick exactly one (start/end frame)
 * @param {boolean} [options.forceAudioTrack=false] keep video soundtrack references in the audio quota across tabs
 * @param {string} options.only           show only this kind, on every tab the
 *   renders one included — a swap has to be the kind whose handle it inherits
 * @param {boolean} options.viewOnly      browse and play, select nothing — the
 *   Timeline's gallery, which has no segment to attach a pick to
 * @param {string} options.selectionPurpose explicit UI-check memory scope; no
 *   workflow attachment is made until the caller receives an explicit commit
 * @param {boolean} [options.rememberSelection=false] fresh checks per opening;
 *   true explicitly remembers checks between openings. Tab choices and view
 *   preferences remain available within a fresh opening.
 * @param {object} options.referenceOptions initial {takes, ref_size}, with
 *   per-file overrides and selection-wide defaults; allowedTakes may narrow
 *   the real vocabulary per kind for a caller with a fixed-purpose slot
 * @returns {Promise<Array|null>} chosen assets, or null if cancelled
 */
import { projectOwner } from "./project-scope.js";
import { importProjectFiles, uploadProjectFile } from "./project-editor.js";

export function openPicker(options) {
  if (options.signal?.aborted) return Promise.resolve(null);
  const owner = options.projectOwner ?? projectOwner();
  const context = { ...options, projectOwner: options.browse ? null : owner };
  return new Promise((resolve) => {
    const abort = () => picker.close(null);
    const picker = new Picker(context, result => {
      options.signal?.removeEventListener("abort", abort);
      resolve(result);
    });
    picker.mount();
    options.signal?.addEventListener("abort", abort, { once: true });
  });
}

export class Picker {
  constructor(options, resolve) {
    this.options = options;
    this.resolve = resolve;
    this.boundProjectId = options.projectOwner?.session?.current?.id ?? null;
    this.viewContext = pickerViewContext(options);
    const view = readViewPrefs(this.viewContext);
    this.kind = pickerViewKind(options, view.kind);
    this.query = (view.query ?? "").toLowerCase();
    this.viewQuery = view.query ?? "";
    this.sortOrder = view.sort ?? "recent";  // view order only; selected files keep click order
    this.viewMode = VIEW_MODES.includes(view.view) ? view.view : "large";
    this.rememberedExternal = Object.hasOwn(view, "externalFolder") ? view.externalFolder : null;
    this.externalDirectory = relativeDirectory(view.directory ?? "");
    this.externalDirectories = [];
    this.externalParent = null;
    // Expansion belongs to the navigation tree, not to the selected files or
    // current listing request. Expanding a folder never selects or imports it.
    this.treeNodes = new Map();
    this.treeExpanded = new Set();
    this.folderHistories = new Map();
    this.relinkingFolder = null;
    this.pendingFavoriteProofs = new Map();
    this.sourceAliases = new Map(); // Imported copy -> original registered token.
    this.selectionRevision = 0;
    this.checksReady = false;
    // RAM for this opening only: tab roundtrips keep checks, but reopening
    // cannot bring a detached reference back from an earlier selection.
    this.sessionChecks = options.rememberSelection === true ? null : new Map();
    this.pickAnchor = null;    // separate from organize's marks and preview clicks
    this.selected = [];   // asset rows, in click order
    this.assets = [];
    this.projectAssets = [];
    this.projectListingId = null;
    this.projectTruncated = false;
    this.projectLoadError = null;
    this.projectDeleteEnabled = false;
    this.renders = [];    // the output folder, only fetched when the tab exists
    // Saved references, out of the model folders: a third place, like renders,
    // whose rows keep their own kinds (a mod is a picture or a clip). See
    // `creator/refmod.py`.
    this.mods = [];
    // The image-to-3D tool's shelf: a fourth place, of GLBs, each shown by the
    // picture it was lifted from. See `creator/lift.py`, `shelf`.
    this.meshes = [];
    this.externalFolders = [];
    this.externalFolder = null;
    this.externalAssets = [];
    this.externalFavoriteRows = [];
    this.externalFavoriteRequest = null;
    this.externalTruncated = false;
    this.folderSummaryCache = new Map();
    this.listingSequence = 0;
    this.builtinLoaded = false;
    this.materializing = null;
    this.loaded = false;
    // Which shelf the grid shows: "all", "fav", or an input subfolder. Shelves
    // are shared across tabs — a folder is a place, not a kind.
    this.shelf = "all";
    // Set once the first listing has landed and the remembered folder has been
    // opened; every later reload leaves the shelf alone.
    this.restored = false;
    this.prefs = { favorites: [], lastShelf: {} };
    this.hiddenMedia = new Set();
    // path -> {trim, track}. Set only for files the user opened the segment
    // editor on; everything else is attached whole and silent, as before.
    this.settings = new Map();
    this.referenceDefaults = options.referenceOptions && !options.viewOnly
      ? { takes: options.referenceOptions.takes || "full",
          ref_size: options.referenceOptions.ref_size === "match" ? "match" : "max" }
      : null;
    this.referenceChanges = new Set();
    // Organize mode: clicks mark files for moving or deleting instead of
    // picking them. Its own list, because `selected` means "attach to the
    // node" and is bounded by slots — marking is bounded by nothing.
    this.organize = false;
    this.organizeProjectId = null;
    this.marked = [];   // paths, in click order
    // Lazy grid state: which page is open, how many of its rows have cells,
    // and the cells themselves by path so a click can update one instead of
    // rebuilding all.
    this.page = 0;
    this.visibleCount = PAGE_SIZE;
    this.cells = new Map();

    // ---- the sheet ---------------------------------------------------------
    //
    // `options.plate` is the family's answer to "how is a sheet made"
    // (`state.plateSpec`): the backdrop its panels sit on, whether a fresh pick
    // starts out cut, the matte model, the canvas — plus `sheet: true` on a
    // family whose image references *are* one composite sheet (LTX 2.5), and
    // the panels of a sheet already attached, which is what makes pairing
    // survive reopening the picker.
    // Every picker can cut. A caller with a piece hands in its family's spec
    // (`S.plateSpec`); one without — a swap, a keyframe, a bench — gets the
    // plain one, the matte weights left for the server to resolve
    // (`plate.default_models`). The scissors are one thing on every surface,
    // and a picker that only cut where its caller remembered to say so was
    // how a swap came to open a poorer editor than an attachment.
    this.plate = options.plate || { backdrop: 0.5, cut: false, model: "", segment: "",
                                    width: 1280, height: 704, sheet: false };
    // path -> whether that picture is cut out of its background. Absent means
    // the family's default, so a picture the user has not touched follows the
    // family and one they have touched stays where they put it.
    this.cuts = new Map((options.plate?.panels ?? [])
      .map((panel) => [panel.path, Boolean(panel.cut)]));
    // path -> [x, y, w, h] fractions of the canvas: where the user put that
    // panel in the sheet editor. Absent means the grid cell, which is where
    // every panel sat before arranging existed.
    this.rects = new Map((options.plate?.panels ?? [])
      .filter((panel) => panel.rect).map((panel) => [panel.path, [...panel.rect]]));
    // path -> [{x, y, include}]: the SAM clicks that said which subject the
    // scissors mean. Fractions of the source picture, so they survive resizes.
    this.points = new Map((options.plate?.panels ?? [])
      .filter((panel) => panel.points?.length)
      .map((panel) => [panel.path, panel.points.map((point) => ({ ...point }))]));
    // The framing each seeded panel already wears rides in through the same
    // per-file settings a segment does, so the picture editor opens on it.
    for (const panel of options.plate?.panels ?? []) {
      const setting = panel.crop ? { crop: { ...panel.crop } } : {};
      if (this.referenceDefaults && this.referenceTakes({ kind: "image", path: panel.path }).includes(panel.takes)) {
        setting.takes = panel.takes;
      }
      if (Object.keys(setting).length) this.settings.set(panel.path, setting);
    }
    // The connected group: paths, in layout order. On a sheet family every
    // selected image is a panel and this stays empty; elsewhere it is what
    // Connect built, and it holds until the sheet is taken off the piece.
    this.sheet = this.plate?.sheet ? [] : (this.plate?.panels ?? []).map((p) => p.path);
    const { width, height, keepSize } = this.plate;
    const edge = Math.max(width, height);
    this.openingSheetFormat = keepSize && edge <= PLATE_EDGES.at(-1)
      ? { width, height, edge, shape: edge / Math.min(width, height), tall: height > width } : null;
    this.sheetFormat = this.openingSheetFormat;
    this.committing = false;   // a commit that has to build the sheet first, in flight
    this.queuedPlate = null;   // the prompt id of a cut sheet waiting its turn
    // path -> {key, url, pending}: the grid's own cut previews, from the same
    // in-memory route the sheet stage reads. A cell whose scissors are on shows
    // the cutout itself — the chip's promise is the picture, not a state.
    this.cutUrls = new Map();
  }

  mount() {
    const pickerId = ++pickerSequence;
    this.grid = el("div", { class: "mmc-grid", onscroll: () => this.hideFileInfo() });
    this.search = el("input", {
      class: "mmc-search mmc-picker-search",
      type: "search",
      "aria-label": t("Search..."),
      placeholder: t("Search..."),
      value: this.viewQuery,
      oninput: (event) => {
        this.query = event.target.value.toLowerCase();
        patchViewPrefs(this.viewContext, { query: event.target.value });
        this.pickAnchor = null;
        this.page = 0;
        this.visibleCount = PAGE_SIZE;
        this.renderGrid();
      },
    });

    // One kind is a title, not a choice: a lone tab-button (the timeline's
    // view-only gallery is all renders) would be a control that does nothing.
    // Same static head the timeline modal has. selectTab still walks this
    // list, and setAttribute works the same on a span.
    this.tabs = this.options.kinds.length === 1
      ? [el("span", { class: "mmc-tab", "aria-selected": "true", text: t(KIND_LABEL[this.kind]) })]
      : this.options.kinds.map((kind) =>
          el("button", {
            class: "mmc-tab",
            "aria-selected": kind === this.kind,
            onclick: () => this.selectTab(kind),
            text: t(KIND_LABEL[kind]),
          }));

    this.slots = el("span", { class: "mmc-slots" });
    // Children come from renderFoot: picking and organizing want different rows.
    this.foot = el("div", { class: "mmc-modal-foot" });
    // Floats bottom-left, mirroring the foot; renderPager fills it, and hides
    // it entirely while everything fits on one page.
    this.pager = el("div", { class: "mmc-pager" });

    this.backFolder = this.folderArrow("back", "Go back one folder");
    this.forwardFolder = this.folderArrow("forward", "Go forward one folder");
    this.folderNavigation = el("div", { class: "mmc-picker-folder-nav" }, [this.backFolder, this.forwardFolder]);
    this.breadcrumbs = el("nav", { class: "mmc-picker-breadcrumbs", "aria-label": t("Current folder path") });
    this.favoriteMore = el("button", { class: "mmc-shelf mmc-picker-favorite-more", type: "button",
      hidden: true, title: t("Favorite folders"), "aria-label": t("Favorite folders"),
      "aria-expanded": false, "aria-haspopup": "dialog", onclick: () => this.openFolderFavorites() });
    this.shelfRow = el("div", { class: "mmc-shelves" }, [
      this.folderNavigation, el("span", { class: "mmc-picker-favorites-label", text: t("Favorite folders") }),
      this.favoriteMore,
    ]);
    this.folderTree = el("div", { class: "mmc-picker-tree", "aria-label": t("Folders") });
    this.folderTools = el("div", { class: "mmc-picker-folder-tools" });
    this.relinkResult = el("div", { class: "mmc-picker-relink-result", role: "status", hidden: true });
    this.addFolderButton = el("button", {
      type: "button", class: "mmc-add-folder", text: t("+ Add folder"),
      title: t("Choose a folder on this machine. Only the selected folder is refreshed."),
      onclick: () => this.addExternalFolder(),
    });
    this.refreshFoldersButton = el("button", {
      type: "button", class: "mmc-picker-tree-refresh", title: t("Refresh folders"),
      "aria-label": t("Refresh folders"), onclick: () => this.refreshFolders(),
    }, [icon("rewind", 14)]);
    this.sidebar = el("aside", { class: "mmc-picker-sidebar", id: `mmc-picker-folders-${pickerId}` }, [
      el("div", { class: "mmc-picker-tree-head" }, [el("strong", { text: t("Folders") }),
        this.addFolderButton, this.refreshFoldersButton]),
      this.folderTools,
      this.relinkResult,
      this.folderTree,
    ]);
    this.viewButtons = VIEW_MODES.map((mode) => el("button", {
      type: "button", class: "mmc-picker-view-opt", text: t(VIEW_LABEL[mode]),
      "aria-pressed": String(this.viewMode === mode), onclick: () => this.setViewMode(mode),
    }));
    this.viewControls = el("div", { class: "mmc-picker-view-modes", "aria-label": t("File display mode") }, this.viewButtons);
    this.sortSelect = el("select", {
      class: "mmc-picker-sort", "aria-label": t("File display order"),
      title: t("Sort the displayed files only; selected files keep their order."),
      onchange: () => {
        this.sortOrder = this.sortSelect.value;
        patchViewPrefs(this.viewContext, { sort: this.sortOrder });
        this.pickAnchor = null;
        this.anchor = null;
        this.lastClick = null;
        this.page = 0;
        this.visibleCount = PAGE_SIZE;
        this.renderGrid();
        this.grid.scrollTop = 0;
      },
    }, [el("option", { value: "recent", text: t("Recently modified") }),
        el("option", { value: "name", text: t("Filename order") })]);
    this.sortSelect.value = this.sortOrder;
    this.sortControl = el("label", { class: "mmc-picker-sort-control" }, [this.sortSelect]);
    this.fileInfo = el("div", {
      class: "mmc-file-info", id: `mmc-file-info-${pickerId}`, role: "tooltip", hidden: true,
    });
    const resizeLabel = t("Resize folder pane");
    this.folderSplit = el("div", {
      class: "mmc-picker-folder-split", role: "separator", tabindex: 0, title: resizeLabel,
      "aria-label": resizeLabel, "aria-orientation": "vertical", "aria-controls": this.sidebar.id,
      onpointerdown: event => this.startFolderResize(event),
      onpointermove: event => this.moveFolderResize(event),
      onpointerup: event => this.endFolderResize(event, true),
      onpointercancel: event => this.endFolderResize(event),
      onlostpointercapture: event => this.endFolderResize(event),
      onkeydown: event => this.resizeFoldersWithKey(event),
    });
    this.workspace = el("div", { class: "mmc-picker-workspace" }, [
      el("div", { class: "mmc-picker-main" }, [this.breadcrumbs, this.grid, this.pager, this.foot]),
      this.folderSplit, this.sidebar,
    ]);
    this.folderWidth = rememberedFolderWidth;
    if (!folderWidthStorageUnavailable) {
      try {
        const width = Number(localStorage.getItem(FOLDER_WIDTH_KEY));
        this.folderWidth = Number.isSafeInteger(width) && width > 0 ? width : null;
      } catch { folderWidthStorageUnavailable = true; }
    }
    this.setFolderWidth(this.folderWidth);
    this.modal = el("div", { class: `mmc-modal mmc-picker mmc-picker-view-${this.viewMode}` }, [
      el("div", { class: "mmc-modal-head" }, [
        el("div", { class: "mmc-picker-tabs" }, this.tabs),
        this.search,
        el("button", { class: "mmc-close", type: "button", title: t("Close"),
          "aria-label": t("Close"), onclick: () => this.close(null) }, [icon("close", 15)]),
      ]),
      el("div", { class: "mmc-modal-bar" }, [
        this.shelfRow,
        this.viewControls,
        this.sortControl,
        el("button", {
          class: "mmc-organize",
          "aria-pressed": false,
          title: t("Select files to move between folders or delete"),
          onclick: () => this.setOrganize(!this.organize),
        }, [icon("folder", 14), el("span", { text: t("Organize") })]),
        el("button", { class: "mmc-upload", text: t("+  Upload {kind}", { kind: t(KIND_LABEL[this.kind].toLowerCase()) }), onclick: () => this.pickFile() }),
      ]),
      this.workspace,
      this.fileInfo,
    ]);
    this.uploadButton = this.modal.querySelector(".mmc-upload");
    this.organizeButton = this.modal.querySelector(".mmc-organize");
    if (this.kind === "renders") this.uploadButton.style.display = "none";
    if (this.kind === "refmods") { this.organizeButton.style.display = "none"; this.uploadButton.textContent = this.uploadLabel(); }
    if (this.kind === "meshes") this.hideFolderTools();
    this.modal.style.position = "relative";

    this.overlay = el("div", {
      class: "mmc-overlay",
      onpointerdown: (event) => { if (event.target === this.overlay) this.close(null); },
      // A drag that ends anywhere but a shelf chip stops here. Left to bubble,
      // it reaches ComfyUI's own document drop handler, which reads the drag as
      // a file to import and tries to write a file named after the thumbnail's
      // URL into the input folder.
      ondragover: (event) => event.preventDefault(),
      ondrop: (event) => { event.preventDefault(); event.stopPropagation(); },
    }, [this.modal]);

    this.unmount = mountOverlay(this.overlay, () => this.close(null));
    this.updateFolderSplit();
    if (typeof ResizeObserver !== "undefined") {
      this.folderSplitObserver = new ResizeObserver(() => {
        if (!this.folderSplit.offsetWidth) this.endFolderResize();
        this.updateFolderSplit();
      });
      this.folderSplitObserver.observe(this.workspace);
      this.favoriteResizeObserver = new ResizeObserver(() => this.fitFolderFavorites());
      this.favoriteResizeObserver.observe(this.shelfRow);
    }

    this.renderFoot();
    this.load();
    setTimeout(() => {
      if (!this.closed && !this.overlay.contains(document.activeElement)) this.search.focus();
    }, 30);
  }

  folderWidthBounds() {
    const handle = this.folderSplit.offsetWidth;
    if (!handle) return null;
    const style = getComputedStyle(this.workspace);
    const read = name => parseFloat(style.getPropertyValue(`--mmc-picker-${name}`));
    const min = read("folder-min");
    const max = Math.max(min, Math.min(read("folder-max"), this.workspace.clientWidth - handle - read("files-min")));
    return { min, max };
  }

  updateFolderSplit() {
    const bounds = this.folderWidthBounds();
    if (!bounds) return;
    this.folderSplit.setAttribute("aria-valuemin", bounds.min);
    this.folderSplit.setAttribute("aria-valuemax", bounds.max);
    this.folderSplit.setAttribute("aria-valuenow", this.sidebar.offsetWidth);
  }

  setFolderWidth(width, remember = false) {
    this.folderWidth = width;
    if (width === null) this.workspace.style.removeProperty("--mmc-picker-folder-width");
    else this.workspace.style.setProperty("--mmc-picker-folder-width", `${width}px`);
    this.updateFolderSplit();
    if (!remember) return;
    rememberedFolderWidth = width;
    if (folderWidthStorageUnavailable) return;
    try { localStorage.setItem(FOLDER_WIDTH_KEY, String(width)); }
    catch { folderWidthStorageUnavailable = true; }
  }

  startFolderResize(event) {
    if (event.button !== 0 || !event.isPrimary || this.folderDrag) return;
    const bounds = this.folderWidthBounds();
    if (!bounds || bounds.min === bounds.max) return;
    event.preventDefault();
    this.hideFileInfo();
    this.folderSplit.focus({ preventScroll: true });
    this.folderDrag = { id: event.pointerId, x: event.clientX, width: this.sidebar.offsetWidth, saved: this.folderWidth };
    this.folderSplit.setPointerCapture(event.pointerId);
    this.folderSplit.classList.add("dragging");
  }

  moveFolderResize(event) {
    const drag = this.folderDrag;
    if (drag?.id !== event.pointerId) return;
    const bounds = this.folderWidthBounds();
    if (!bounds) return this.endFolderResize(event);
    const width = Math.round(drag.width + drag.x - event.clientX);
    this.setFolderWidth(Math.max(bounds.min, Math.min(bounds.max, width)));
  }

  endFolderResize(event, remember = false) {
    const drag = this.folderDrag;
    if (!drag || (event && drag.id !== event.pointerId)) return;
    this.folderDrag = null;
    this.folderSplit.classList.remove("dragging");
    if (this.folderSplit.hasPointerCapture(drag.id)) this.folderSplit.releasePointerCapture(drag.id);
    if (!remember || this.sidebar.offsetWidth === drag.width) this.setFolderWidth(drag.saved);
    else this.setFolderWidth(this.folderWidth, true);
  }

  resizeFoldersWithKey(event) {
    const { key } = event;
    if (this.folderDrag || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    const bounds = this.folderWidthBounds();
    if (!bounds) return;
    event.preventDefault();
    event.stopPropagation();
    const current = this.sidebar.offsetWidth;
    const next = key === "Home" ? bounds.min : key === "End" ? bounds.max
      : current + (key === "ArrowLeft" ? 16 : -16);
    const width = Math.max(bounds.min, Math.min(bounds.max, next));
    if (width !== current) this.setFolderWidth(width, true);
  }

  async load({ force = false, refreshRegistry = false, motion = false } = {}) {
    if (!this.projectIsCurrent()) { this.close(null); return; }
    if (force) {
      this.folderSummaryCache.clear();
      this.externalFavoriteRequest = null;
      this.externalFavoriteRows = [];
    }
    const sequence = ++this.listingSequence;
    try {
      if (!this.restored) {
        const [prefs, registry] = await Promise.all([loadPickerPrefs(), listExternalFolders()]);
        if (this.closed || sequence !== this.listingSequence) return;
        if (!this.projectIsCurrent()) { this.close(null); return; }
        this.prefs = prefs;
        this.hiddenMedia = new Set(prefs.hiddenMedia);
        this.externalFolders = registry.folders ?? [];
        const remembered = this.rememberedExternal ?? prefs.externalFolder;
        this.externalFolder = this.kind !== "meshes" && !this.referenceProject()
          ? this.externalFolders.find((folder) => folder.id === remembered)?.id ?? null
          : null;
        if (!this.externalFolder) this.externalDirectory = "";
      } else if (refreshRegistry) {
        const registry = await listExternalFolders();
        if (this.closed || sequence !== this.listingSequence) return;
        const folders = registry.folders ?? [];
        for (const { id } of this.externalFolders) {
          if (!folders.some(folder => folder.id === id)) this.discardExternalFolder(id);
        }
        this.externalFolders = folders;
        if (this.externalFolder && !folders.some(folder => folder.id === this.externalFolder)) {
          this.externalFolder = null;
          this.externalDirectory = "";
          this.shelf = "all";
          this.pickAnchor = null;
          this.lastClick = null;
          patchViewPrefs(this.viewContext, { externalFolder: "", directory: "" });
          this.updateFolderTools();
        }
      }
      if (this.externalFolder) {
        this.shelf = "all";
        await this.refreshExternal({ sequence });
        if (this.closed || sequence !== this.listingSequence) return;
        // These paths already belong to the attached sheet, so restoring its
        // known panels does not need a walk of any other media folder.
        if (!this.restored) this.selected = (this.plate?.panels ?? []).map((panel) => ({
          path: panel.path, kind: "image", name: panel.path.split("/").pop(),
          subfolder: "", size: 0, mtime: 0,
        }));
        this.restored = true;
        await this.restorePicked();
        if (this.closed || sequence !== this.listingSequence) return;
        this.renderGrid();
        this.renderFoot();
        if (this.plate?.edit && !this.editOpened && this.sheetPanels().length) {
          this.editOpened = true;
          this.openSheet();
        }
        return;
      }
      const project = this.options.projectOwner?.session?.current;
      const [assets, renders, mods, meshes, projectListing] = await Promise.all([
        !project?.id || this.options.kinds.includes("guides") ? listAssets({ force }) : [],
        this.options.kinds.includes("renders") ? listAssets({ force, root: "output" }) : [],
        this.options.kinds.includes("refmods") ? listAssets({ force, root: "refmods" }) : [],
        this.options.kinds.includes("meshes") ? listAssets({ force, root: "meshes" }) : [],
        project?.id && this.options.kinds.some(kind => PROJECT_REFERENCE_TABS.includes(kind))
          ? listProjectPickerAssets(this.options.projectOwner, project).catch(error => ({ error: error.message }))
          : null,
      ]);
      if (this.closed || sequence !== this.listingSequence) return;
      if (!this.projectIsCurrent()) { this.close(null); return; }
      if (this.options.projectOwner?.session?.current?.id !== project?.id) return this.load({ force, motion });
      this.assets = assets;
      this.projectAssets = projectListing?.assets ?? [];
      this.projectListingId = project?.id ?? null;
      this.projectTruncated = projectListing?.truncated === true;
      this.projectLoadError = projectListing?.error ?? null;
      this.projectDeleteEnabled = projectListing?.canDelete === true;
      this.renders = renders;
      this.mods = mods;
      this.meshes = meshes;
      this.builtinLoaded = true;
      this.loadError = null;
      // A mark on a file the listing no longer has is a mark on nothing.
      this.marked = this.marked.filter((p) => this.activeAssets().some((a) => a.path === p));
      this.loaded = true;
      // First listing: open where this root was last left. Only the first, and
      // only if nothing has been clicked — a reload after a move must not drag
      // the user back out of the folder they are working in.
      if (!this.restored) {
        this.restored = true;
        this.shelf = this.rememberedShelf();
        this.revealTreePath(this.currentFolder(this.here()));
        // Re-opened on a card that already carries a sheet: the pictures it
        // was made of come back selected and paired, in the order they are
        // laid out, so changing one panel is changing one panel rather than
        // building the sheet again from nothing. A source that has since been
        // deleted simply is not there — the sheet keeps the panel until the
        // selection is committed, which is the same bargain every attached
        // file has.
        this.selected = (this.plate?.panels ?? [])
          .map((panel) => this.referenceAssets().find((a) => a.path === panel.path)
                       ?? this.renders.find((a) => a.path === panel.path))
          .filter(Boolean);
      }
      if (!this.checksReady) await this.restorePicked();
      if (this.closed || sequence !== this.listingSequence) return;
    } catch (error) {
      if (this.closed || sequence !== this.listingSequence) return;
      this.assets = [];
      this.renders = [];
      this.mods = [];
      this.meshes = [];
      this.loaded = true;
      this.loadError = error.message;
    }
    this.updateFolderTools();
    this.renderShelves();
    this.renderGrid();
    this.renderFoot();
    if (motion) revealContent(this.grid);
    // Sent here to edit an attached sheet (the card's "Edit sheet…" and
    // "Combine…"):
    // the editor is the point, so it opens itself over the grid.
    if (this.plate?.edit && !this.editOpened && this.sheetPanels().length) {
      this.editOpened = true;
      this.openSheet();
    }
  }

  updateFolderTools() {
    const external = Boolean(this.externalFolder);
    const project = this.referenceProject();
    const projectOrganize = external || this.canDeleteProjectReferences(project?.id);
    this.organizeButton.style.display = !external && (project && !projectOrganize || ["refmods", "meshes"].includes(this.kind)) ? "none" : "";
    this.organizeButton.querySelector("span").textContent = t(project ? "Manage references" : "Organize");
    this.organizeButton.title = t(project ? "Select project references to delete" : "Select files to move between folders or delete");
    this.uploadButton.style.display = external || ["renders", "meshes"].includes(this.kind) ? "none" : "";
    this.addFolderButton.style.display = this.kind === "meshes" ? "none" : "";
    if (this.organize && this.organizeProjectId !== (external ? null : project?.id ?? null)) this.setOrganize(false);
  }

  selectionContext() {
    if (this.options.forceAudioTrack) return null;
    const options = this.sessionChecks ? { ...this.options, rememberSelection: true } : this.options;
    return pickerSelectionContext(options, this.kind);
  }

  rememberPicked() {
    if (!this.checksReady || this.options.viewOnly) return;
    const context = this.selectionContext();
    if (!context) return;
    const paths = this.selected.map((asset) => this.sourceAliases.get(asset.path) ?? asset.path);
    if (this.sessionChecks) this.sessionChecks.set(context, paths);
    else writePickedPaths(context, paths);
  }

  /** Checks are a UI memory, never an attachment or an old edit recipe. */
  async restorePicked() {
    if (this.checksReady || this.closed) return;
    const kind = this.kind, context = this.selectionContext(), revision = this.selectionRevision;
    if (!context) { this.checksReady = true; return; }
    const paths = this.sessionChecks ? this.sessionChecks.get(context) ?? [] : readPickedPaths(context);
    const known = this.builtinAssets();
    const byPath = new Map(known.map((asset) => [asset.path, asset]));
    const external = paths.filter((path) => path.startsWith("external:"));
    let verified = true;
    if (external.length && kind !== "meshes") {
      // Validation is optional UI restoration. Fresh builtin files remain
      // usable while another directory's registered tokens are being checked.
      if (this.loaded && !this.grid.childElementCount) {
        this.renderShelves(); this.renderGrid(); this.renderFoot();
      }
      try {
        const result = await checkExternalAssets({ paths: external, kind: kind === "guides" ? "renders" : kind });
        for (const asset of result.assets ?? []) byPath.set(asset.path, asset);
      } catch {
        // A temporary metadata error must not erase a previously saved check.
        verified = false;
      }
    }
    if (this.closed || kind !== this.kind || context !== this.selectionContext()
        || revision !== this.selectionRevision || this.checksReady) return;
    this.selected = [];
    for (const path of paths) {
      const asset = byPath.get(path);
      if (!asset || !this.tabAllows(asset) || !this.room(this.targetKind(asset))) continue;
      this.selected.push(asset);
    }
    this.checksReady = verified;
    this.syncSelected({ remember: false });
    this.renderFoot();
  }

  tabAllows(asset) {
    if (this.hiddenMedia.has(visibilityKey(asset))) return false;
    if (this.options.forceAudioTrack && !["audio", "video"].includes(asset.kind)) return false;
    if (asset.path.startsWith("external:")) {
      const grant = asset.path.slice("external:".length).split("/")[0];
      // A metadata response issued before the user revoked a shortcut can
      // arrive afterward. Only still-registered sources may regain checks.
      if (!this.externalFolders.some((folder) => folder.id === grant)) return false;
    }
    if (this.options.only && asset.kind !== this.options.only) return false;
    if (this.kind === "guides") return asset.path.startsWith("external:")
      ? ["image", "video"].includes(asset.kind) : isGuide(asset);
    if (["renders", "refmods", "meshes"].includes(this.kind)) return true;
    return asset.kind === this.kind;
  }

  async refreshExternal({ sequence = ++this.listingSequence, motion = false } = {}) {
    if (!this.projectIsCurrent()) { this.close(null); return; }
    // Reloads/navigation see edits made outside the picker too. Sorting and
    // filtering the current listing can still reuse its brief summary cache.
    this.folderSummaryCache.clear();
    const folder = this.externalFolder, kind = this.kind, directory = this.externalDirectory;
    if (!folder) return;
    this.loaded = false;
    this.loadError = null;
    this.updateFolderTools();
    this.renderFolderNavigation();
    this.renderGrid();
    try {
      const result = await listExternalAssets({ folder, kind: kind === "guides" ? "renders" : kind, directory });
      if (this.closed || sequence !== this.listingSequence || folder !== this.externalFolder || kind !== this.kind || directory !== this.externalDirectory) return;
      if (!this.projectIsCurrent()) { this.close(null); return; }
      this.externalAssets = result.assets ?? [];
      this.externalTruncated = result.truncated === true;
      this.externalDirectory = relativeDirectory(result.directory ?? directory);
      this.externalDirectories = (result.folders ?? []).filter((row) => typeof row?.name === "string"
        && row.directory && relativeDirectory(row.directory) === row.directory
        && row.directory.split("/").slice(0, -1).join("/") === this.externalDirectory);
      this.externalParent = result.parent == null ? null : relativeDirectory(result.parent);
      this.cacheTreeListing({ source: "external", root: folder, path: this.externalDirectory }, result);
      this.revealTreePath({ source: "external", root: folder, path: this.externalDirectory });
      patchViewPrefs(this.viewContext, { externalFolder: folder, directory: this.externalDirectory });
    } catch (error) {
      if (this.closed || sequence !== this.listingSequence || folder !== this.externalFolder || kind !== this.kind) return;
      this.externalAssets = [];
      this.externalDirectories = [];
      this.externalTruncated = false;
      this.loadError = error.message;
      this.externalParent = directory ? directory.split("/").slice(0, -1).join("/") : null;
    }
    this.loaded = true;
    this.renderShelves();
    this.renderGrid();
    this.renderFoot();
    if (motion) revealContent(this.grid);
  }

  setViewMode(mode) {
    if (!VIEW_MODES.includes(mode) || mode === this.viewMode) return;
    this.lastClick = null; // A view-control click breaks a file double-click.
    this.modal.classList.remove(`mmc-picker-view-${this.viewMode}`);
    this.viewMode = mode;
    this.modal.classList.add(`mmc-picker-view-${mode}`);
    this.viewButtons.forEach((button, index) => button.setAttribute("aria-pressed", String(VIEW_MODES[index] === mode)));
    patchViewPrefs(this.viewContext, { view: mode });
    this.renderGrid();
    if (this.loaded) revealContent(this.grid);
  }

  openExternalDirectory(directory) {
    if (!this.externalFolder || relativeDirectory(directory) !== directory) return;
    const motion = directory !== this.externalDirectory;
    this.rememberFolderNavigation(this.currentFolder(directory));
    this.pickAnchor = null; this.lastClick = null;
    this.externalDirectory = directory;
    this.page = 0; this.visibleCount = PAGE_SIZE;
    return this.refreshExternal({ motion });
  }

  renderFolderTools() {
    const path = this.here();
    const fixed = this.externalFolder || this.referenceProject() || ["meshes", "refmods"].includes(this.kind);
    const remove = fixed ? null : this.emptyShelfChip(path);
    this.folderTools.hidden = Boolean(fixed);
    this.folderTools.replaceChildren(...(fixed ? [] : [this.newShelfChip(path)]), ...(remove ? [remove] : []));
  }

  selectExternalFolder(id) {
    return this.navigateFolder({ source: "external", root: id, path: "" });
  }

  async addExternalFolder() {
    if (this.addFolderButton.disabled) return;
    this.addFolderButton.disabled = true;
    try {
      const result = await chooseExternalFolder();
      if (this.closed || !result?.folder) return;
      const folder = this.externalFolders.find(item => item.fixed && item.id === result.folder.id) ?? result.folder;
      this.invalidateExternalTree(folder.id);
      this.externalFolders = [...this.externalFolders.filter((item) => item.id !== folder.id), folder];
      await this.selectExternalFolder(folder.id);
    } catch (error) {
      if (!this.closed) this.warn(error.message);
    } finally {
      this.addFolderButton.disabled = false;
    }
  }

  invalidateExternalTree(id) {
    this.externalFavoriteRequest = null;
    this.externalFavoriteRows = [];
    const prefix = `external:${id}:`;
    for (const key of this.treeNodes.keys()) {
      if (key.slice(key.indexOf(":") + 1).startsWith(prefix)) this.treeNodes.delete(key);
    }
  }

  async chooseNewFolderLocation(id) {
    const original = this.externalFolders.find(folder => folder.id === id);
    if (!original || this.relinkingFolder || this.closed) return;
    const prefix = `external:${id}/`;
    const paths = new Set();
    const collect = (path) => { if (path?.startsWith(prefix)) paths.add(path); };
    for (const path of this.prefs.favorites) collect(path);
    for (const asset of this.selected) collect(this.sourceAliases.get(asset.path) ?? asset.path);
    for (const path of [...this.sheet, ...this.marked]) collect(path);
    for (const checks of this.sessionChecks?.values() ?? []) for (const path of checks) collect(path);
    this.relinkingFolder = id;
    this.renderFolderTree();
    try {
      await Promise.all([...paths].map(path => this.pendingFavoriteProofs.get(path)).filter(Boolean));
      if (this.closed || !this.externalFolders.some(entry => entry.id === id)) return;
      const { folder, report } = await relinkExternalFolder(id, [...paths]);
      if (this.closed || !this.externalFolders.some(entry => entry.id === id) || !report) return;
      this.showRelinkResult(folder?.name ?? original.name, Boolean(folder), report);
      if (!folder || folder.id !== id) return;
      this.externalFolders = this.externalFolders.map(entry => entry.id === id ? folder : entry);
      this.invalidateExternalTree(id);
      this.folderSummaryCache.clear();
      const unavailable = new Set(report.unavailableTokens ?? []);
      // Edited copies already belong to the project. Keep those copies selected
      // even when a saved check can no longer use its original external token.
      for (const [copy, source] of this.sourceAliases) if (unavailable.has(source)) this.sourceAliases.delete(copy);
      this.selected = this.selected.filter(asset => !unavailable.has(asset.path));
      this.sheet = this.sheet.filter(path => !unavailable.has(path));
      this.marked = this.marked.filter(path => !unavailable.has(path));
      for (const [context, checks] of this.sessionChecks ?? []) {
        this.sessionChecks.set(context, checks.filter(path => !unavailable.has(path)));
      }
      ++this.selectionRevision;
      this.rememberPicked();
      if (this.externalFolder === id) await this.refreshExternal();
      else {
        this.renderShelves();
        this.renderGrid();
        this.renderFoot();
      }
      if (!this.closed && !this.checksReady) await this.restorePicked();
    } catch (error) {
      if (!this.closed) this.warn(error.message);
    } finally {
      this.relinkingFolder = null;
      if (!this.closed) this.renderFolderTree();
    }
  }

  showRelinkResult(name, applied, report) {
    const title = t(applied ? "Location updated: {name}" : "No files matched. Kept the previous location for {name}.", { name });
    const result = this.relinkResult;
    const header = el("div", { class: "mmc-picker-relink-head" }, [
      el("strong", { text: title }), el("button", { type: "button", class: "mmc-external-forget", text: "×",
        "aria-label": t("Close"), onclick: () => { result.hidden = true; } }),
    ]);
    const groups = [];
    for (const [key, label] of [
      ["verified", "Verified files ({count})"], ["changed", "Changed contents ({count})"],
      ["missing", "Missing files ({count})"], ["unverified", "No previous file fingerprint ({count})"],
    ]) {
      const files = report[key] ?? [];
      if (!files.length) continue;
      const group = el("details", {}, [el("summary", { text: t(label, { count: files.length }) })]);
      group.addEventListener("toggle", () => {
        if (group.open && group.children.length === 1) group.appendChild(el("div", { text: files.join("\n") }));
      });
      groups.push(group);
    }
    if (!groups.length) groups.push(el("span", { text: t("No saved files to verify.") }));
    result.replaceChildren(header, ...groups);
    result.hidden = false;
  }

  discardExternalFolder(id) {
    this.invalidateExternalTree(id);
    for (const key of this.treeExpanded) {
      if (key.startsWith(`external:${id}:`)) this.treeExpanded.delete(key);
    }
    this.prefs = { ...this.prefs, folderFavorites: (this.prefs.folderFavorites || [])
      .filter((folder) => folder.source !== "external" || folder.root !== id) };
    const previousCount = this.selected.length;
    this.selected = this.selected.filter((asset) => !asset.path.startsWith(`external:${id}/`));
    this.sheet = this.sheet.filter((path) => !path.startsWith(`external:${id}/`));
    if (previousCount !== this.selected.length) {
      ++this.selectionRevision;
      this.rememberPicked();
    }
  }

  async forgetExternalFolder(id) {
    try {
      await removeExternalFolder(id);
      if (this.closed) return;
      this.externalFolders = this.externalFolders.filter((folder) => folder.id !== id);
      this.discardExternalFolder(id);
      savePickerPrefs(this.prefs);
      if (this.externalFolder === id) {
        // Canonical copies already edited or attached remain valid. A shortcut
        // being removed cannot remove any file on either side of the import.
        this.setShelf("all");
      }
      this.renderShelves();
      this.renderFoot();
    } catch (error) {
      if (!this.closed) this.warn(error.message);
    }
  }

  /** Import only touched files before a legacy editor or attachment reads them. */
  async materializeRows(rows) {
    if (this.materializing) await this.materializing;
    if (this.closed || !this.projectIsCurrent()) return false;
    const owner = this.options.projectOwner;
    const expectedProject = owner?.session?.current?.id;
    if (rows.some(asset => asset.path.startsWith("project-ref:") && !projectPickerPath(asset.path, expectedProject))) {
      throw new Error(t("The active project changed."));
    }
    const project = owner && rows.some(row => ["image", "audio", "video"].includes(row.kind))
      ? await owner.ensureProjectForMedia() : null;
    if (this.closed || !this.projectIsCurrent()) return false;
    if (expectedProject && project !== expectedProject) throw new Error(t("The active project changed."));
    if (project) this.boundProjectId = project;
    const external = rows.filter(asset => project
      ? ["image", "audio", "video"].includes(asset.kind)
        && !asset.path.startsWith("project-ref:" + project + "/")
        && !asset.path.startsWith("atlas:") && !asset.path.endsWith(" [temp]")
      : asset.path.startsWith("external:"));
    if (!external.length) return true;
    const operation = (async () => {
      const imported = project
        ? await importProjectFiles(project, external.map(asset => asset.path))
        : await importExternalAssets(external.map(asset => this.referencePick(asset, false)));
      if (project && (owner.disposed || owner.session.current?.id !== project)) throw new Error(t("The active project changed."));
      if (this.closed) return false;
      if (imported.length !== external.length || imported.some((row) => !row?.path || row.path.startsWith("external:"))) {
        throw new Error(t("The selected files could not all be imported."));
      }
      external.forEach((asset, index) => {
        const before = asset.path, picked = imported[index];
        this.sourceAliases.set(picked.path, this.sourceAliases.get(before) ?? before);
        if (this.pickAnchor === before) this.pickAnchor = picked.path;
        for (const map of [this.settings, this.cuts, this.rects, this.points]) {
          if (!map.has(before)) continue;
          map.set(picked.path, map.get(before));
          map.delete(before);
        }
        this.sheet = this.sheet.map((path) => path === before ? picked.path : path);
        this.selected = this.selected.map((row) => row.path === before ? asset : row);
        const held = this.cutUrls.get(before);
        if (held?.url) URL.revokeObjectURL(held.url);
        this.cutUrls.delete(before);
        if (this.prefs.favorites.includes(before) && !this.prefs.favorites.includes(picked.path)) {
          this.prefs = { ...this.prefs, favorites: [...this.prefs.favorites, picked.path] };
          savePickerPrefs(this.prefs);
        }
        // Asset rows are shared by the grid and selection; changing the one row
        // keeps crop/trim options and the user's selection on that same file.
        Object.assign(asset, picked);
      });
      this.rememberPicked();
      this.renderGrid();
      this.renderFoot();
      return true;
    })();
    this.materializing = operation;
    try { return await operation; }
    finally { if (this.materializing === operation) this.materializing = null; }
  }

  selectTab(kind) {
    if (kind === this.kind || !this.options.kinds.includes(kind)) return;
    this.rememberPicked();
    ++this.selectionRevision;
    this.checksReady = false;
    this.pickAnchor = null; this.lastClick = null;
    this.page = 0; this.visibleCount = PAGE_SIZE;
    if (this.externalFolder) ++this.listingSequence;
    const previous = this.kind;
    this.kind = kind;
    patchViewPrefs(this.viewContext, { kind });
    // Voice references share one audio quota across the audio and video tabs.
    // In other pickers each tab restores its own checks and discards the sheet.
    if (!this.options.forceAudioTrack) this.selected = [];
    this.sheet = [];
    for (const tab of this.tabs) tab.setAttribute("aria-selected", String(tab.textContent === t(KIND_LABEL[kind])));
    // Nothing uploads into the output folder: renders arrive by being rendered.
    // Organizing them is another matter — see the note at the top of the file.
    // Nothing uploads into the mod folders either, and nothing is organized
    // there: a mod is made by keeping a cast member, and the move and delete
    // routes act on the two media roots alone.
    this.uploadButton.style.display = kind === "renders" ? "none" : "";
    this.organizeButton.style.display = kind === "refmods" ? "none" : "";
    if (kind === "refmods" && this.organize) this.setOrganize(false);
    if (kind !== "renders" && kind !== "meshes") this.uploadButton.textContent = this.uploadLabel();
    if (kind === "meshes") this.hideFolderTools();
    this.addFolderButton.style.display = kind === "meshes" ? "none" : "";
    this.updateFolderTools();
    if (this.externalFolder && kind !== "meshes") {
      this.page = 0;
      this.visibleCount = PAGE_SIZE;
      this.refreshExternal({ motion: true }).then(() => this.restorePicked());
      return;
    }
    if (this.externalFolder) {
      this.externalFolder = null;
      this.externalDirectory = "";
      patchViewPrefs(this.viewContext, { externalFolder: "", directory: "" });
      this.prefs = { ...this.prefs, externalFolder: null };
      savePickerPrefs(this.prefs);
      if (!this.builtinLoaded) return this.load({ force: true, motion: true });
      this.loaded = true;
      this.loadError = null;
    }
    if (!this.builtinLoaded) return this.load({ motion: true });
    // Shelves are shared between the input tabs — a folder is a place, not a
    // kind — but the output folder is a different place, so crossing that line
    // opens where that root was last left rather than on a shelf that is not
    // there.
    if (this.rootKey() !== this.rootKeyOf(previous)) {
      this.shelf = this.rememberedShelf();
      this.marked = [];
    }
    this.page = 0;
    this.visibleCount = PAGE_SIZE;
    this.renderShelves();
    this.renderGrid();
    this.renderFoot();
    if (this.loaded) revealContent(this.grid);
    this.restorePicked();
  }

  // ---- shelves -------------------------------------------------------------

  isFav(path) {
    return this.prefs.favorites.includes(path);
  }

  toggleFav(asset) {
    const removing = this.isFav(asset.path);
    const favorites = removing
      ? this.prefs.favorites.filter((p) => p !== asset.path)
      : [...this.prefs.favorites, asset.path];
    this.prefs = { ...this.prefs, favorites };
    savePickerPrefs(this.prefs);
    if (!removing && asset.path.startsWith("external:") && !this.pendingFavoriteProofs.has(asset.path)) {
      const path = asset.path;
      const request = rememberExternalFile(path).catch(error => {
        if (!this.closed && this.isFav(path)) this.warn(error.message);
      }).finally(() => this.pendingFavoriteProofs.delete(path));
      this.pendingFavoriteProofs.set(path, request);
    }
    this.renderShelves();
    // On the favorites shelf a star changes what is visible; anywhere else it
    // only changes the one cell.
    if (this.shelf === "fav") this.renderGrid();
    else this.refreshCell(asset);
  }

  /** The Meshes tab takes no upload and organizes nothing: a mesh arrives by
   *  being built, and the move and delete routes act on the media roots, which
   *  would leave the papers beside a moved GLB behind. */
  hideFolderTools() {
    this.uploadButton.style.display = "none";
    this.organizeButton.style.display = "none";
    this.addFolderButton.style.display = "none";
    if (this.organize) this.setOrganize(false);
  }

  /** The listing the current tab is browsing. The one place that knows the
   *  renders tab reads a different folder; everything organize-related goes
   *  through it, which is why there is only one implementation of any of it. */
  activeAssets() {
    const rows = this.externalFolder ? this.externalAssets
      : this.shelf === "fav" && !this.organize ? [...this.builtinAssets(), ...this.externalFavoriteRows]
      : this.builtinAssets();
    return this.hiddenMedia.size ? rows.filter(row => !this.hiddenMedia.has(visibilityKey(row))) : rows;
  }

  async loadExternalFavorites() {
    if (this.externalFolder || this.shelf !== "fav" || this.organize || this.kind === "meshes") return;
    const registered = new Set(this.externalFolders.map(folder => folder.id));
    const paths = this.prefs.favorites.filter(path => path.startsWith("external:")
      && registered.has(path.slice("external:".length).split("/")[0]));
    const kind = this.kind === "guides" ? "renders" : this.kind;
    const key = JSON.stringify([kind, paths]);
    if (this.externalFavoriteRequest?.key === key) return;
    const request = { key, failed: false };
    this.externalFavoriteRequest = request;
    this.externalFavoriteRows = [];
    if (!paths.length) return;
    const rows = [];
    try {
      // The metadata endpoint accepts 256 saved tokens per request.
      for (let i = 0; i < paths.length; i += 256) {
        const result = await checkExternalAssets({ paths: paths.slice(i, i + 256), kind, rememberFavorites: true });
        if (this.closed || request !== this.externalFavoriteRequest) return;
        rows.push(...(result.assets ?? []));
      }
      this.externalFavoriteRows = rows;
      if (!this.externalFolder && this.shelf === "fav" && !this.organize) this.renderGrid();
    } catch (error) {
      request.failed = true;
      if (!this.closed && request === this.externalFavoriteRequest && this.shelf === "fav" && !this.externalFolder) this.warn(error.message);
    }
  }

  /** Keep the built-in shelf metadata separate from the folder being shown.
   *  External browsing changes the grid, not the shortcuts back to input or
   *  output. These already-loaded rows never trigger another root scan. */
  builtinAssets() {
    return this.kind === "renders" ? this.renders
      : this.kind === "refmods" ? this.mods
        : this.kind === "meshes" ? this.meshes
          : this.kind === "guides" ? this.assets : this.referenceAssets();
  }

  projectIsCurrent() {
    const owner = this.options.projectOwner;
    return !owner?.disposed && (!this.boundProjectId || this.boundProjectId === owner?.session?.current?.id);
  }

  referenceProject(kind = this.kind) {
    if (!PROJECT_REFERENCE_TABS.includes(kind) || !this.projectIsCurrent()) return null;
    const project = this.options.projectOwner?.session?.current;
    return project?.id ? project : null;
  }

  referenceAssets() {
    const owner = this.options.projectOwner;
    const id = owner?.session?.current?.id;
    if (!id) return this.assets;
    return id === this.projectListingId && this.projectIsCurrent() ? this.projectAssets : [];
  }

  canDeleteProjectReferences(id) {
    return Boolean(id && this.projectDeleteEnabled && this.projectListingId === id && this.projectIsCurrent()
      && this.options.projectOwner?.session?.current?.id === id);
  }

  /** The label the upload button wears when it is not uploading. */
  uploadLabel() {
    // A mod is imported rather than uploaded: it is a file made elsewhere,
    // and it lands in the model folder, not the input folder.
    if (this.kind === "refmods") return t("+  Import RefMod");
    return t("+  Upload {kind}", { kind: t(KIND_LABEL[this.kind].toLowerCase()) });
  }

  /** Take the rows an upload just produced into the input listing, newest
   *  first, which is the order the server sorts in. Uploads only ever land in
   *  input, so `renders` is not touched and does not have to be re-read. */
  absorb(added) {
    const restored = added.map(visibilityKey).filter(key => this.hiddenMedia.has(key));
    if (restored.length) {
      for (const key of restored) this.hiddenMedia.delete(key);
      void setPickerMediaHidden(restored, false).catch(error => this.warn(error.message));
    }
    const merge = (list, next) => [...next, ...list.filter(asset => !next.some(row => row.path === asset.path))];
    const id = this.options.projectOwner?.session?.current?.id;
    if (id) {
      const current = id === this.projectListingId ? this.projectAssets : [];
      this.projectAssets = merge(current, added.filter(asset => projectPickerPath(asset.path, id)));
      this.projectListingId = id;
    } else {
      this.assets = merge(this.assets, added);
    }
    this.renderShelves();
    this.renderGrid();
  }

  /** Which root the tab is browsing, as the server names it. */
  rootName() {
    return this.kind === "renders" ? "output"
      : this.kind === "refmods" || this.kind === "meshes" ? this.kind : "input";
  }

  /** Which root the tab is browsing. The shelf is remembered per root, not per
   *  kind: the image and video tabs share a folder, so they share the place in
   *  it they were left. */
  rootKey() {
    return this.rootKeyOf(this.kind);
  }

  rootKeyOf(kind) {
    const project = this.referenceProject(kind);
    if (project) return `project:${project.id}`;
    return kind === "renders" || kind === "refmods" || kind === "meshes" ? kind : "input";
  }

  /** Open where the picker was last left. A remembered folder that has since
   *  been renamed, emptied out or deleted is not a place any more, so the
   *  fallback is the whole folder rather than an empty grid nobody asked for. */
  rememberedShelf() {
    if (this.referenceProject()) return "all";
    const shelf = this.prefs.lastShelf?.[this.rootKey()] ?? "all";
    if (shelf === "all" || shelf === "fav") return shelf;
    return this.folders().includes(shelf) ? shelf : "all";
  }

  /** Write the shelf down as the place to open on next time. Through the same
   *  prefs file the stars go in, so it follows the ComfyUI user across browsers
   *  rather than living in one machine's localStorage. */
  rememberShelf() {
    if (this.referenceProject()) return;
    const key = this.rootKey();
    if (this.prefs.lastShelf?.[key] === this.shelf) return;
    this.prefs = { ...this.prefs, lastShelf: { ...this.prefs.lastShelf, [key]: this.shelf } };
    savePickerPrefs(this.prefs);
  }

  /** Every place a file can live, as the disk has them.
   *
   *  One source, and it is the filesystem: the listing walks the root and says
   *  which directories are under it, empty ones included. Nothing is added from
   *  memory — a shelf the picker remembers and the disk does not is a shelf that
   *  outlives the folder it named, which is exactly what went wrong (#40).
   *
   *  A nested path still brings its ancestors, because a walk can miss one an
   *  asset path implies: the subfolders of the files are folded in for the same
   *  reason, so a listing and its rows can never disagree about where a file is.
   *  Sorted. */
  folders() {
    if (this.referenceProject()) return [];
    const seen = new Set();
    const add = (path) => {
      const parts = path.split("/");
      for (let i = 1; i <= parts.length; i++) seen.add(parts.slice(0, i).join("/"));
    };
    for (const name of listedFolders(this.rootName())) add(name);
    for (const asset of this.builtinAssets()) if (asset.subfolder) add(asset.subfolder);
    return [...seen].sort((a, b) => a.localeCompare(b));
  }

  /** The folders one step inside `parent` — "" is the root. The shelf row
   *  shows a level at a time, not the whole tree flattened: an output folder
   *  dated by day and cut by take has hundreds of leaves, and all of them at
   *  once is a wall of chips with a gallery hiding behind it. */
  childFolders(parent) {
    const prefix = parent ? `${parent}/` : "";
    return this.folders().filter((folder) =>
      folder !== parent && folder.startsWith(prefix) && !folder.slice(prefix.length).includes("/"));
  }

  /** Is `subfolder` that folder or anywhere under it? Browsing a folder shows
   *  everything it holds, however deep — the child chips narrow from there, so
   *  no folder is ever an empty room with the files one level down. */
  under(subfolder, folder) {
    if (!folder) return true;
    const sub = subfolder || "";
    return sub === folder || sub.startsWith(`${folder}/`);
  }

  /** The folder being browsed. "all" and the star are shelves, not places, so
   *  both sit at the root. */
  here() {
    if (this.externalFolder) return "";
    return this.shelf === "all" || this.shelf === "fav" ? "" : this.shelf;
  }

  setShelf(shelf, { record = true } = {}) {
    const folder = this.referenceProject();
    const motion = Boolean(this.externalFolder) || this.shelf !== shelf;
    if (record) this.rememberFolderNavigation({
      source: folder ? "project" : "builtin", root: folder?.id ?? this.rootName(),
      path: shelf === "all" || shelf === "fav" ? "" : shelf, favoriteFiles: shelf === "fav",
    });
    if (shelf === "fav" && this.externalFavoriteRequest?.failed) this.externalFavoriteRequest = null;
    this.pickAnchor = null; this.lastClick = null;
    this.page = 0; this.visibleCount = PAGE_SIZE;
    if (this.externalFolder) {
      ++this.listingSequence;
      this.externalFolder = null;
      this.externalDirectory = "";
      patchViewPrefs(this.viewContext, { externalFolder: "", directory: "" });
      this.prefs = { ...this.prefs, externalFolder: null };
      savePickerPrefs(this.prefs);
      this.loadError = null;
      this.updateFolderTools();
      if (!this.builtinLoaded) {
        this.shelf = shelf;
        this.rememberShelf();
        this.load({ force: true, motion });
        return;
      }
    }
    this.loaded = this.builtinLoaded;
    this.shelf = shelf;
    this.revealTreePath(this.currentFolder(this.here()));
    this.rememberShelf();
    this.page = 0;
    this.visibleCount = PAGE_SIZE;
    this.renderShelves();
    this.renderGrid();
    if (motion && this.loaded) revealContent(this.grid);
  }

  currentFolder(path) {
    if (this.externalFolder) return { source: "external", root: this.externalFolder, path };
    const project = this.referenceProject();
    return project ? { source: "project", root: project.id, path: "" }
      : { source: "builtin", root: this.rootName(), path };
  }

  folderFavoriteKey(folder) {
    return `${folder.source}:${folder.root}:${folder.path}`;
  }

  folderName(folder) {
    if (folder.source === "project") return this.referenceProject()?.title || t("Untitled");
    if (folder.path) return folder.path.split("/").pop();
    if (folder.source === "external") return this.externalFolders.find((row) => row.id === folder.root)?.name || t("Folder root");
    return t({ input: "Input folder", output: "Output folder", refmods: "RefMod", meshes: "Meshes" }[folder.root] || "Folder root");
  }

  folderAvailable(folder) {
    if (folder.source === "project") return folder.root === this.referenceProject()?.id;
    return folder.source === "external"
      ? this.kind !== "meshes" && this.externalFolders.some((row) => row.id === folder.root)
      : folder.source === "builtin" && folder.root === this.rootName();
  }

  isFolderFavorite(folder) {
    const key = this.folderFavoriteKey(folder);
    return (this.prefs.folderFavorites || []).some((row) => this.folderFavoriteKey(row) === key);
  }

  toggleFolderFavorite(folder) {
    const key = this.folderFavoriteKey(folder);
    const favorites = this.prefs.folderFavorites || [];
    const favorite = this.isFolderFavorite(folder);
    if (!favorite && (!this.folderAvailable(folder) || favorites.length >= 256)) return;
    const folderFavorites = favorite ? favorites.filter((row) => this.folderFavoriteKey(row) !== key)
      : [...favorites, { source: folder.source, root: folder.root, path: folder.path }];
    this.prefs = { ...this.prefs, folderFavorites };
    savePickerPrefs(this.prefs);
    this.renderShelves();
  }

  navigateFolder(folder, { record = true } = {}) {
    if (!this.projectIsCurrent()) { this.close(null); return; }
    if (!this.folderAvailable(folder) || relativeDirectory(folder.path) !== folder.path) return;
    this.revealTreePath(folder);
    if (folder.source !== "external") return this.setShelf(folder.favoriteFiles ? "fav" : folder.path || "all", { record });
    const motion = !this.sameFolder(this.folderLocation(), folder);
    if (record) this.rememberFolderNavigation(folder);
    this.pickAnchor = null; this.lastClick = null;
    this.externalFolder = folder.root;
    this.externalDirectory = folder.path;
    this.shelf = "all";
    this.page = 0; this.visibleCount = PAGE_SIZE; this.marked = [];
    this.prefs = { ...this.prefs, externalFolder: folder.root };
    savePickerPrefs(this.prefs);
    patchViewPrefs(this.viewContext, { externalFolder: folder.root, directory: folder.path });
    return this.refreshExternal({ motion });
  }

  folderLocation() {
    const current = this.currentFolder(this.externalFolder ? this.externalDirectory : this.here());
    return { ...current, favoriteFiles: !this.externalFolder && this.shelf === "fav" };
  }

  folderHistory() {
    const root = this.rootKey();
    if (!this.folderHistories.has(root)) this.folderHistories.set(root, { back: [], forward: [] });
    return this.folderHistories.get(root);
  }

  sameFolder(left, right) {
    return this.folderFavoriteKey(left) === this.folderFavoriteKey(right)
      && Boolean(left.favoriteFiles) === Boolean(right.favoriteFiles);
  }

  rememberFolderNavigation(destination) {
    const current = this.folderLocation();
    if (!this.restored || this.sameFolder(current, destination)) return;
    const history = this.folderHistory();
    history.back.push(current);
    history.forward.length = 0;
  }

  availableFolderHistory(direction) {
    const current = this.folderLocation();
    let folders;
    return this.folderHistory()[direction].findLastIndex(folder =>
      this.folderAvailable(folder) && !this.sameFolder(folder, current)
      && (folder.source !== "builtin" || !folder.path || (folders ??= new Set(this.folders())).has(folder.path)));
  }

  stepFolderHistory(direction) {
    const index = this.availableFolderHistory(direction);
    if (index < 0) return;
    const { back, forward } = this.folderHistory();
    const stack = direction === "back" ? back : forward;
    const [target] = stack.splice(index);
    (direction === "back" ? forward : back).push(this.folderLocation());
    return this.navigateFolder(target, { record: false });
  }

  folderArrow(direction, label) {
    const arrow = icon("arrowUp", 15);
    arrow.classList.add(`mmc-picker-arrow-${direction}`);
    return el("button", { type: "button", class: "mmc-picker-folder-step",
      title: t(label), "aria-label": t(label), disabled: true,
      onclick: () => this.stepFolderHistory(direction),
    }, [arrow]);
  }

  renderFolderNavigation() {
    if (!this.breadcrumbs) return;
    this.backFolder.disabled = this.availableFolderHistory("back") < 0;
    this.forwardFolder.disabled = this.availableFolderHistory("forward") < 0;
    const folder = this.folderLocation();
    const key = [this.folderFavoriteKey(folder), folder.favoriteFiles];
    const old = this.breadcrumbs.dataset.path;
    const path = JSON.stringify(key);
    if (old === path) return;
    this.breadcrumbs.dataset.path = path;
    const crumbs = [{ ...folder, path: "", favoriteFiles: false }];
    const levels = folder.path.split("/").filter(Boolean);
    for (let index = 0; index < levels.length; index++) {
      crumbs.push({ ...folder, path: levels.slice(0, index + 1).join("/") });
    }
    if (folder.favoriteFiles) crumbs.push(folder);
    this.breadcrumbs.replaceChildren(...crumbs.flatMap((crumb, index) => {
      const label = crumb.favoriteFiles ? t("Favorite files") : this.folderName(crumb);
      const last = index === crumbs.length - 1;
      const control = last ? el("span", { class: "mmc-picker-crumb", "aria-current": "location",
        text: label, title: label }) : el("button", { class: "mmc-picker-crumb", type: "button",
        text: label, title: label, onclick: () => this.navigateFolder(crumb) });
      return index ? [chevron("mmc-picker-crumb-divider"), control] : [icon("folder", 15), control];
    }));
    this.breadcrumbs.scrollLeft = this.breadcrumbs.scrollWidth;
  }

  treeKey(folder) {
    return `${this.kind}:${this.folderFavoriteKey(folder)}`;
  }

  revealTreePath(folder) {
    const parts = folder.path ? folder.path.split("/") : [];
    for (let i = 0; i <= parts.length; i++) {
      const path = parts.slice(0, i).join("/");
      this.treeExpanded.add(this.folderFavoriteKey({ ...folder, path }));
      // Keep the remembered branch visible while its parents are being listed.
      if (folder.source === "external" && i < parts.length) {
        const key = this.treeKey({ ...folder, path });
        const node = this.treeNodes.get(key) || { folders: [], loaded: false };
        const directory = parts.slice(0, i + 1).join("/");
        if (!node.folders.some((row) => row.directory === directory)) {
          node.folders = [...node.folders, { name: parts[i], directory }];
        }
        this.treeNodes.set(key, node);
      }
    }
  }

  cacheTreeListing(folder, result, key = this.treeKey(folder)) {
    const folders = (result.folders || []).filter((row) => typeof row?.name === "string"
      && row.directory && relativeDirectory(row.directory) === row.directory
      && row.directory.split("/").slice(0, -1).join("/") === folder.path);
    this.treeNodes.set(key, { loaded: true, folders, truncated: result.truncated === true });
  }

  toggleTreeFolder(folder) {
    if (!this.folderAvailable(folder)) return;
    const key = this.folderFavoriteKey(folder);
    if (this.treeExpanded.has(key)) {
      this.treeExpanded.delete(key);
    } else {
      this.treeExpanded.add(key);
      const node = this.treeNodes.get(this.treeKey(folder));
      if (node?.error) this.treeNodes.set(this.treeKey(folder), { folders: node.folders });
    }
    this.renderFolderTree(key);
  }

  async loadTreeFolder(folder) {
    const key = this.treeKey(folder), kind = this.kind;
    const old = this.treeNodes.get(key);
    if (old?.pending || old?.loaded || old?.error) return;
    const pending = { folders: old?.folders || [], pending: true };
    this.treeNodes.set(key, pending);
    try {
      const result = await listExternalAssets({ folder: folder.root, kind: kind === "guides" ? "renders" : kind, directory: folder.path });
      if (this.closed || this.treeNodes.get(key) !== pending || !this.externalFolders.some((row) => row.id === folder.root)) return;
      this.cacheTreeListing(folder, result, key);
    } catch (error) {
      if (this.closed || this.treeNodes.get(key) !== pending) return;
      this.treeNodes.set(key, { folders: pending.folders, error: error.message || t("Folder unavailable") });
    }
    if (!this.closed && kind === this.kind) this.renderFolderTree();
  }

  async refreshFolders() {
    if (this.refreshingFolders) return;
    this.refreshingFolders = true;
    this.refreshFoldersButton.disabled = true;
    this.refreshFoldersButton.setAttribute("aria-busy", "true");
    this.treeNodes.clear();
    this.page = 0; this.visibleCount = PAGE_SIZE;
    try {
      await this.load({ force: true, refreshRegistry: true });
    } finally {
      this.refreshingFolders = false;
      this.refreshFoldersButton.disabled = false;
      this.refreshFoldersButton.removeAttribute("aria-busy");
    }
  }

  folderDropTarget(node, folder) {
    if (folder.source !== "builtin" || !["input", "output"].includes(folder.root)) return node;
    node.addEventListener("dragover", (event) => {
      if (!this.dragging || this.externalFolder) return;
      event.preventDefault(); node.classList.add("drop");
    });
    node.addEventListener("dragleave", () => node.classList.remove("drop"));
    node.addEventListener("drop", (event) => {
      event.preventDefault(); event.stopPropagation(); node.classList.remove("drop");
      if (this.dragging && !this.externalFolder) this.moveTo(folder.path || "all");
    });
    return node;
  }

  renderFolderTree(toggled = null) {
    if (!this.folderTree) return;
    const scrollTop = this.folderTree.scrollTop;
    const active = document.activeElement;
    const restoreFocus = toggled != null && this.folderTree.contains(active)
      && active.matches(".mmc-picker-tree-toggle");
    let toggledButton;
    const currentFolder = this.folderLocation();
    const current = this.folderFavoriteKey(currentFolder);
    const rows = [], toLoad = [];
    // Build once: broad built-in libraries can have thousands of folders.
    const children = new Map();
    for (const path of this.folders()) {
      const parent = path.split("/").slice(0, -1).join("/");
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push({ name: path.split("/").pop(), directory: path });
    }
    const append = (folder, depth, branches = [], isLast = true) => {
      const key = this.folderFavoriteKey(folder), name = this.folderName(folder);
      const node = folder.source === "external" ? this.treeNodes.get(this.treeKey(folder)) : null;
      const nested = folder.source === "builtin" ? children.get(folder.path) || [] : node?.folders || [];
      const expanded = this.treeExpanded.has(key);
      const canExpand = nested.length > 0 || (folder.source === "external" && !node?.loaded);
      const activePath = !currentFolder.favoriteFiles && folder.source === currentFolder.source
        && folder.root === currentFolder.root && this.under(currentFolder.path, folder.path);
      const row = el("div", { class: "mmc-picker-tree-row", "data-nested": depth > 0 ? "true" : null,
        "data-on-path": activePath ? "true" : null });
      row.style.setProperty("--mmc-tree-depth", String(depth));
      if (depth) {
        row.appendChild(el("span", { class: "mmc-picker-tree-branches", "aria-hidden": "true" }, [
          ...branches.flatMap((show, index) => show ? [el("span", { class: "mmc-picker-tree-stem",
            style: { "--mmc-tree-lane": index } })] : []),
          el("span", { class: `mmc-picker-tree-elbow${isLast ? " last" : ""}`,
            style: { "--mmc-tree-lane": depth - 1 } }),
        ]));
      }
      const toggle = el("button", { type: "button", class: "mmc-picker-tree-toggle",
        "aria-label": t(expanded ? "Collapse {name}" : "Expand {name}", { name }),
        "aria-expanded": String(expanded), disabled: !canExpand,
        onclick: () => this.toggleTreeFolder(folder) }, [chevron("mmc-tree-chevron")]);
      if (key === toggled) {
        toggle.dataset.treeToggled = "";
        toggledButton = toggle;
      }
      row.appendChild(toggle);
      row.appendChild(this.folderDropTarget(el("button", { type: "button", class: "mmc-picker-tree-link",
        title: folder.path || this.externalFolders.find((entry) => entry.id === folder.root)?.path || name,
        "aria-current": current === key && this.shelf !== "fav" ? "location" : null,
        onclick: () => this.navigateFolder(folder) }, [icon("folder", 14),
          el("span", { class: "mmc-picker-tree-name", text: name })]), folder));
      if (folder.source !== "project") {
        const favorite = this.isFolderFavorite(folder);
        row.appendChild(el("button", { type: "button", class: "mmc-picker-tree-star",
          title: t(favorite ? "Remove folder from favorites" : "Add folder to favorites"),
          "aria-label": `${t(favorite ? "Remove folder from favorites" : "Add folder to favorites")}: ${name}`,
          "aria-pressed": String(favorite), onclick: () => this.toggleFolderFavorite(folder) }, [icon("star", 14)]));
      }
      if (folder.source === "project" && !folder.path && this.canDeleteProjectReferences(folder.root)) {
        row.appendChild(el("button", { type: "button", class: "mmc-picker-tree-delete mmc-picker-reference-delete",
          title: t("Delete all project references"), "aria-label": t("Delete all project references"), "aria-haspopup": "dialog",
          disabled: this.projectTruncated || !this.projectAssets.some(row => !this.hiddenMedia.has(visibilityKey(row))),
          onclick: event => this.confirmAssetRemoval(this.projectAssets.filter(row => !this.hiddenMedia.has(visibilityKey(row))), event.currentTarget),
        }, [icon("trash", 14)]));
      }
      if (folder.source === "external" && !folder.path && !this.externalFolders.find(item => item.id === folder.root)?.fixed) {
        const busy = this.relinkingFolder === folder.root;
        row.appendChild(el("button", { type: "button", class: "mmc-picker-relink", disabled: Boolean(this.relinkingFolder),
          text: t(busy ? "Checking files…" : "Set new location"), "aria-busy": busy,
          title: t("Set new location for {name}", { name }), "aria-label": t("Set new location for {name}", { name }),
          onclick: () => this.chooseNewFolderLocation(folder.root) }));
        row.appendChild(el("button", {
          type: "button", class: "mmc-external-forget", text: "×", disabled: busy,
          title: t("Remove this folder shortcut. Its files are not deleted."),
          "aria-label": t("Remove folder shortcut: {name}", { name }), onclick: () => this.forgetExternalFolder(folder.root),
        }));
      }
      rows.push(row);
      if (!expanded) return;
      if (folder.source === "external" && !node?.loaded && !node?.pending && !node?.error) toLoad.push(folder);
      if (node?.pending || node?.error || (folder.source === "external" && !node?.loaded)) {
        const status = el("div", { class: "mmc-picker-tree-status" });
        status.style.setProperty("--mmc-tree-depth", String(depth));
        if (node?.error) status.appendChild(el("span", { role: "status",
          title: localizeDiagnostic(node.error), text: t("Folder unavailable") }));
        else status.appendChild(el("span", { class: "mmc-picker-tree-loading", role: "status" }, [
          el("span", { class: "mmc-picker-spinner", "aria-hidden": "true" }), el("span", { text: t("Loading…") }),
        ]));
        rows.push(status);
      }
      const childBranches = depth ? [...branches, !isLast] : branches;
      nested.forEach((child, index) =>
        append({ ...folder, path: child.directory }, depth + 1, childBranches, index === nested.length - 1));
      if (node?.truncated) rows.push(el("div", { class: "mmc-picker-tree-empty", text: t("Folder list is incomplete.") }));
    };
    const project = this.referenceProject();
    const root = this.rootName();
    if (project) append({ source: "project", root: project.id, path: "" }, 0);
    else if (root !== "input") append({ source: "builtin", root, path: "" }, 0);
    const fixed = this.kind !== "meshes" && this.externalFolders.find(folder => folder.fixed);
    if (fixed) append({ source: "external", root: fixed.id, path: "" }, 0);
    rows.push(el("button", { type: "button", class: "mmc-picker-tree-link mmc-picker-file-favorites",
      "aria-current": !this.externalFolder && this.shelf === "fav" ? "location" : null,
      onclick: () => this.setShelf("fav") }, [icon("star", 14), el("span", { text: t("Favorite files") })]));
    if (this.kind !== "meshes") for (const folder of this.externalFolders) {
      if (folder.id !== fixed?.id) append({ source: "external", root: folder.id, path: "" }, 0);
    }
    this.folderTree.replaceChildren(...rows);
    this.folderTree.scrollTop = scrollTop;
    if (restoreFocus) toggledButton?.focus({ preventScroll: true });
    // Start requests after painting. Pending records deduplicate later renders.
    for (const folder of toLoad) this.loadTreeFolder(folder);
  }

  shelfFavorites() {
    const scoped = this.referenceProject();
    return (this.prefs.folderFavorites || []).filter((folder) => folder.source === "external"
      ? this.kind !== "meshes" : !scoped && folder.root === this.rootName());
  }

  folderFavoriteChip(folder, current) {
    const name = this.folderName(folder);
    const wrapper = el("div", { class: "mmc-external-folder mmc-picker-folder-favorite" });
    wrapper.appendChild(this.folderDropTarget(el("button", {
      type: "button", class: "mmc-shelf", title: `${this.folderName({ ...folder, path: "" })} / ${folder.path}`,
      "aria-selected": String(this.shelf !== "fav" && current === this.folderFavoriteKey(folder)),
      disabled: !this.folderAvailable(folder), onclick: () => {
        this.closeFolderFavorites?.();
        this.navigateFolder(folder);
      },
    }, [icon("folder", 13), el("span", { class: "mmc-shelf-name", text: name })]), folder));
    wrapper.appendChild(el("button", {
      type: "button", class: "mmc-external-forget", text: "×",
      title: t("Remove folder from favorites"),
      "aria-label": `${t("Remove folder from favorites")}: ${name}`,
      onclick: (event) => { event.stopPropagation(); this.toggleFolderFavorite(folder); },
    }));
    return wrapper;
  }

  renderShelves() {
    this.closeFolderFavorites?.();
    this.renderFolderTools();
    this.renderFolderNavigation();
    this.shelfRow.style.display = "";
    const strip = el("div", { class: "mmc-shelf-strip" });
    const current = this.folderFavoriteKey(this.folderLocation());
    const favorites = this.shelfFavorites();
    for (const folder of favorites) strip.appendChild(this.folderFavoriteChip(folder, current));
    if (!favorites.length) {
      const hint = t("Star a folder in the folder tree to pin it here.");
      strip.appendChild(el("span", { class: "mmc-picker-tree-empty", text: hint, title: hint }));
    }
    if (this.favoriteStrip) this.favoriteStrip.replaceWith(strip);
    else this.shelfRow.insertBefore(strip, this.favoriteMore);
    this.favoriteStrip = strip;
    this.fitFolderFavorites();
    this.renderFolderTree();
  }

  fitFolderFavorites() {
    const strip = this.favoriteStrip;
    if (!strip?.isConnected) return;
    const chips = [...strip.querySelectorAll(".mmc-picker-folder-favorite")];
    const more = this.favoriteMore;
    const end = chip => chip.offsetLeft + chip.offsetWidth;
    const last = chips.at(-1);
    more.hidden = true;
    const overflow = last && end(last) > strip.clientWidth;
    if (overflow) {
      // Measure with room for all digits the counter can need.
      more.textContent = `+${chips.length}`;
      more.hidden = false;
    }
    const width = strip.clientWidth;
    let hidden = 0;
    for (const chip of chips) {
      const clipped = end(chip) > width;
      if (clipped && chip.contains(document.activeElement)) more.focus();
      chip.inert = clipped;
      chip.classList.toggle("off-strip", clipped);
      if (clipped) hidden++;
    }
    const visible = chips.length - hidden;
    if (visible !== this.visibleFavoriteCount) this.closeFolderFavorites?.();
    this.visibleFavoriteCount = visible;
    more.hidden = hidden === 0;
    if (hidden) more.textContent = `+${hidden}`;
  }

  openFolderFavorites() {
    const more = this.favoriteMore;
    const name = t("Favorite folders");
    const current = this.folderFavoriteKey(this.folderLocation());
    const list = el("div", { class: "mmc-picker-favorite-list" });
    const search = el("input", { class: "mmc-search", type: "search",
      placeholder: t("Search..."), "aria-label": t("Search...") });
    const panel = el("div", { class: "mmc-pop mmc-picker-favorite-menu", role: "dialog", "aria-label": name },
      [el("strong", { text: name }), search, list]);
    const rows = this.shelfFavorites().slice(this.visibleFavoriteCount)
      .map(folder => this.folderFavoriteChip(folder, current));
    list.append(...rows);
    search.addEventListener("input", () => {
      const query = search.value.trim().toLocaleLowerCase();
      for (const row of rows) {
        row.hidden = !row.querySelector(".mmc-shelf").title.toLocaleLowerCase().includes(query);
      }
      list.scrollTop = 0;
    });
    document.body.appendChild(panel);
    placeNear(panel, more, { above: false });
    more.setAttribute("aria-expanded", "true");
    this.closeFolderFavorites = dismissable(panel, () => {
      this.closeFolderFavorites = null;
      more.setAttribute("aria-expanded", "false");
      if (!this.closed && !more.hidden) more.focus({ preventScroll: true });
    });
    search.focus();
  }

  /** The trailing "+" that flips into a name field. A new shelf is the folder:
   *  the name goes straight to `mkdir` and the next listing finds it there.
   *
   *  It used to be a name the picker remembered until a file landed on it, which
   *  is how a shelf came to outlive its directory (#40). Making it now costs one
   *  round trip and means the row is never showing a place that is not there.
   *
   *  It lands inside the folder being browsed, so the row makes the tree it
   *  navigates. */
  newShelfChip(parent = "") {
    const add = el("button", { class: "mmc-shelf mmc-shelf-new", text: "+", title: t("New shelf") });
    add.addEventListener("click", () => {
      const field = el("input", {
        class: "mmc-shelf-input", type: "text", placeholder: t("shelf name"),
        onkeydown: (event) => {
          event.stopPropagation();
          if (event.key === "Escape") this.renderShelves();
          if (event.key !== "Enter") return;
          const typed = field.value.trim().replace(/^\/+|\/+$/g, "");
          if (!typed || /(^|\/)\.|\\/.test(typed)) { this.warn(t("Shelf names cannot start with a dot.")); return; }
          this.addShelf(parent ? `${parent}/${typed}` : typed);
        },
        onblur: () => this.renderShelves(),
      });
      add.replaceWith(field);
      field.focus();
    });
    return add;
  }

  /** The "throw this shelf away" chip, or null where there is nothing to throw.
   *
   *  Only over an empty folder, and only the one being browsed. A shelf used to
   *  be a name nobody could get rid of because nobody could see it; it is a
   *  directory now, and a directory somebody made by mistake has to be
   *  removable from where they made it. Full ones are a file manager's job —
   *  the server refuses those, and this does not offer them.
   *
   *  Asks once, the way Delete does: the press is irreversible and it sits at
   *  the end of a row you click along. */
  emptyShelfChip(here) {
    if (!here) return null;
    if (this.childFolders(here).length) return null;
    if (this.activeAssets().some((asset) => this.under(asset.subfolder, here))) return null;
    const label = el("span", { text: t("Remove shelf") });
    const node = el("button", {
      class: "mmc-shelf mmc-shelf-drop",
      title: t("Remove this empty folder from the disk."),
      onclick: () => {
        if (node.classList.contains("armed")) { this.dropShelf(here); return; }
        node.classList.add("armed");
        label.textContent = t("Really remove?");
        setTimeout(() => { if (node.isConnected) this.renderShelves(); }, 5000);
      },
    }, [icon("close", 13), label]);
    return node;
  }

  /** Make the folder, then open it. A refusal — a name the server will not take,
   *  a read-only disk — leaves the row exactly as it was and says why, which is
   *  the honest answer now that a shelf is a thing that can fail to exist. */
  async addShelf(name) {
    try {
      await makeFolder(this.rootName(), name);
    } catch (error) {
      this.warn(error.message);
      this.renderShelves();
      return;
    }
    await this.load({ force: true });
    this.setShelf(name);
  }

  /** Throw away the shelf being browsed, which the server allows only while it
   *  is empty. Back up to its parent afterwards — the place you were is gone. */
  async dropShelf(name) {
    try {
      await removeFolder(this.rootName(), name);
    } catch (error) {
      this.warn(error.message);
      return;
    }
    const parent = name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : "all";
    await this.load({ force: true });
    this.setShelf(parent);
  }

  /** Drop a dragged cell onto a shelf. In organize mode a marked cell carries
   *  the whole marked set with it — drag and the Move to… menu are two doors
   *  to the same room. */
  async moveTo(folder) {
    if (this.externalFolder) return;
    const dragged = this.dragging;
    this.dragging = null;
    if (!dragged) return;
    const batch = this.organize && this.marked.includes(dragged.path)
      ? this.activeAssets().filter((asset) => this.marked.includes(asset.path))
      : [dragged];
    await this.moveMany(batch, folder === "all" ? "" : folder);
  }

  /** Move files into a subfolder of the folder they are in ("" is its root),
   *  carrying each one's
   *  star, segment settings, mark and selection over to its new path. Per-file
   *  failures (a name collision, say) skip that file rather than the batch. */
  async moveMany(batch, target) {
    if (this.externalFolder || batch.some((asset) => asset.path.startsWith("external:"))) return;
    const failures = [];
    for (const asset of batch) {
      if ((asset.subfolder || "") === target) continue;
      try {
        const path = await moveAsset(asset.path, target);
        const rename = (p) => (p === asset.path ? path : p);
        this.prefs = { ...this.prefs, favorites: this.prefs.favorites.map(rename) };
        if (this.settings.has(asset.path)) {
          this.settings.set(path, this.settings.get(asset.path));
          this.settings.delete(asset.path);
        }
        this.marked = this.marked.map(rename);
        for (const chosen of this.selected) {
          if (chosen.path === asset.path) { chosen.path = path; chosen.subfolder = target; }
        }
      } catch (error) {
        failures.push(t("{name}: {error}", { name: asset.name, error: localizeDiagnostic(error) }));
      }
    }
    savePickerPrefs(this.prefs);
    await this.load({ force: true });
    this.renderFoot();
    if (failures.length) {
      this.warn(failures.length === 1 ? failures[0]
        : t("{count} files stayed put — {first}", { count: failures.length, first: failures[0] }));
    }
  }

  // ---- organize mode -------------------------------------------------------

  setOrganize(on) {
    const project = this.referenceProject();
    if (on && !this.externalFolder && project && !this.canDeleteProjectReferences(project.id)) return;
    if (this.organize === on) return;
    this.organize = on;
    this.organizeProjectId = on && !this.externalFolder ? project?.id ?? null : null;
    this.marked = [];
    this.anchor = null;
    this.pickAnchor = null;
    this.organizeButton.setAttribute("aria-pressed", String(on));
    this.renderGrid();
    this.renderFoot();
  }

  mark(asset) {
    const at = this.marked.indexOf(asset.path);
    if (at >= 0) this.marked.splice(at, 1);
    else this.marked.push(asset.path);
    this.anchor = asset.path;
    this.syncSelected();
    this.renderFoot();
  }

  /** Shift-click: mark everything from the last cell clicked to this one, in
   *  the grid's order. Additive on purpose — a run never unmarks anything, so
   *  a shift-click on the wrong tile costs one click to undo rather than the
   *  selection. The anchor moves to this cell, so runs chain: first, last,
   *  then the next last. With no anchor yet it is a plain click. */
  markRun(asset) {
    const rows = this.visible();
    const from = rows.findIndex((a) => a.path === this.anchor);
    const to = rows.findIndex((a) => a.path === asset.path);
    if (from < 0 || to < 0) { this.mark(asset); return; }
    const run = rows.slice(Math.min(from, to), Math.max(from, to) + 1);
    this.marked = [...new Set([...this.marked, ...run.map((a) => a.path)])];
    this.anchor = asset.path;
    this.syncSelected();
    this.renderFoot();
  }

  /** Import a displayed range additively, with the same buckets as a normal
   *  pick. Marks, single-file pickers and preview-only galleries stay separate.
   *  Settings are kept by path; choosing a range never opens an editor or
   *  changes an existing selection's order, trim, crop or reference options. */
  pickRun(asset) {
    if (this.options.single || this.options.viewOnly || this.organize) return;
    const rows = this.visible();
    const from = rows.findIndex((row) => row.path === this.pickAnchor);
    const to = rows.findIndex((row) => row.path === asset.path);
    if (from < 0 || to < 0) { this.toggle(asset); return; }
    const chosen = new Set(this.selected.map((row) => row.path));
    for (const row of rows.slice(Math.min(from, to), Math.max(from, to) + 1)) {
      if (chosen.has(row.path) || !this.room(this.targetKind(row))) continue;
      this.selected.push(row);
      chosen.add(row.path);
    }
    this.pickAnchor = asset.path;
    this.syncSelected();
    this.renderFoot();
  }

  markedAssets() {
    return this.activeAssets().filter((asset) => this.marked.includes(asset.path));
  }

  /** The Move to… popover: every shelf, the root, and a field for a new one.
   *  Picking a destination moves the whole marked set. */
  moveMenu() {
    const menu = el("div", { class: "mmc-move-menu" });
    const go = (target) => { close(); this.moveMany(this.markedAssets(), target); };
    menu.appendChild(el("button", { class: "mmc-move-opt", onclick: () => go("") },
      [icon("image", 13), el("span", {
        text: this.kind === "renders" ? t("Output folder (root)") : t("Input folder (root)") })]));
    // The whole tree, but read as a tree: each folder under the one it sits in,
    // named by its own last step. A flat column of full paths is unreadable
    // once the output folder is a few days deep.
    for (const folder of this.folders()) {
      const depth = folder.split("/").length - 1;
      const option = el("button", { class: "mmc-move-opt", title: folder, onclick: () => go(folder) },
        [icon("folder", 13), el("span", { text: folder.slice(folder.lastIndexOf("/") + 1) })]);
      option.style.paddingLeft = `${10 + depth * 14}px`;
      menu.appendChild(option);
    }
    // The same rules as newShelfChip: a name that needs rewriting is refused.
    const field = el("input", {
      class: "mmc-shelf-input", type: "text", placeholder: t("New folder…"),
      onkeydown: (event) => {
        event.stopPropagation();
        if (event.key === "Escape") { close(); return; }
        if (event.key !== "Enter") return;
        const name = field.value.trim().replace(/^\/+|\/+$/g, "");
        if (!name || /(^|\/)\.|\\/.test(name)) { this.warn(t("Folder names cannot start with a dot.")); return; }
        go(name);
      },
    });
    menu.appendChild(field);
    this.modal.appendChild(menu);
    const close = dismissable(menu);
  }

  confirmDelete() {
    if (!this.deleteButton || !this.marked.length) return;
    const marked = new Set(this.marked);
    const assets = this.organizeProjectId ? this.projectAssets.filter(row => marked.has(row.path)) : this.markedAssets();
    void this.confirmAssetRemoval(assets, this.deleteButton);
  }

  async confirmAssetRemoval(assets, trigger) {
    if (this.closed || this.removeController || !assets.length || !this.projectIsCurrent()) return;
    const owner = this.options.projectOwner;
    const project = owner?.session?.current;
    const id = project?.id;
    const current = () => !this.closed && this.projectIsCurrent() && owner?.session?.current?.id === id;
    const controller = this.removeController = new AbortController();
    try {
      const paths = assets.map(row => row.path);
      const mode = await chooseRemoval({ trigger, signal: controller.signal, count: paths.length, targets: paths,
        displayTarget: path => {
          const external = this.externalFolders.find(folder => path.startsWith(`external:${folder.id}/`));
          if (external?.path) return `${external.path.replace(/[\\/]$/, "")}/${path.slice(10 + external.id.length)}`;
          const asset = assets.find(row => row.path === path);
          if (project?.folder && asset?.name && projectPickerPath(path, id)) return `${project.folder}/references/${asset.name}`;
          return path;
        },
        nodeDetail: t("Hide these files in the file browser. Existing attachments and local files are kept.") });
      if (!mode || !current()) return;
      let removed = [], retained = [], failed = [];
      if (mode === "local") {
        const protectedPaths = referencedMediaPaths(owner?.capture?.(), paths);
        const eligible = paths.filter(path => !protectedPaths.has(path));
        const result = eligible.length ? await removeMediaFiles(eligible, id) : { removed: [], retained: [], failed: [] };
        removed = result.removed;
        retained = [...result.retained, ...[...protectedPaths].map(path => ({ path, reason: "in_use" }))];
        failed = result.failed;
        if (id) noteDeletedProjectReferences(id, removed.filter(path => projectPickerPath(path, id)));
      }
      const hide = mode === "node" ? paths : [];
      if (hide.length) {
        const keys = new Set(hide);
        const prefs = await setPickerMediaHidden(assets.filter(row => keys.has(row.path)).map(visibilityKey), true);
        this.hiddenMedia = new Set(prefs.hiddenMedia);
        this.prefs = prefs;
      }
      const gone = new Set([...hide, ...removed]);
      discardPickedPaths(path => gone.has(path));
      if (current()) {
        const deleted = new Set(removed);
        this.projectAssets = this.projectAssets.filter(row => !deleted.has(row.path));
        this.selected = this.selected.filter(row => !gone.has(row.path));
        this.marked = this.marked.filter(path => !gone.has(path));
        this.sheet = this.sheet.filter(path => !gone.has(path));
        if (!this.sheet.length) this.sheetFormat = this.openingSheetFormat;
        for (const [context, checks] of this.sessionChecks ?? []) this.sessionChecks.set(context, checks.filter(path => !gone.has(path)));
        for (const path of gone) {
          const url = this.cutUrls.get(path)?.url;
          if (url) URL.revokeObjectURL(url);
          for (const map of [this.settings, this.cuts, this.rects, this.points, this.cutUrls, this.sourceAliases]) map.delete(path);
        }
        this.pickAnchor = this.anchor = this.lastClick = null;
        ++this.selectionRevision;
        if (this.prefs.favorites.some(path => gone.has(path))) {
          this.prefs = { ...this.prefs, favorites: this.prefs.favorites.filter(path => !gone.has(path)) };
          savePickerPrefs(this.prefs);
        }
        this.folderSummaryCache.clear();
        await this.load({ force: true });
      }
      const message = removalResultText({ retained, failed });
      if (message) showRemovalNotice(message);
    } catch (error) {
      showRemovalNotice(localizeDiagnostic(error.message));
    } finally {
      if (this.removeController === controller) this.removeController = null;
    }
  }

  visible() {
    // "All" leaves out the derived shelves — the `_plates` composites the
    // picker itself writes. A sheet is made *of* the grid's pictures, and a
    // folder of them mixed back in offers every old sheet as a panel for the
    // next one. They stay reachable on their own shelf.
    const onShelf = this.externalFolder ? () => true : this.shelf === "all"
      ? (asset) => !(asset.subfolder || "").split("/")[0].startsWith("_")
      : this.shelf === "fav" ? (asset) => this.isFav(asset.path)
        : (asset) => this.under(asset.subfolder, this.shelf);
    // "renders" is a tab and not a kind, so it shows every kind the output
    // folder holds — a still and the clip it seeded are both renders. Unless
    // the caller is replacing one file with another, where anything but that
    // kind is a pick it would have to refuse.
    const only = this.options.only;
    // The guide tab stays the bench's folder with `only` set — a pre-stage asks
    // for still tracings, not for every picture in the input folder.
    const external = asset => this.externalFolder || asset.path.startsWith("external:");
    const onKind = only && this.kind === "guides" ? (asset) => (external(asset) || isGuide(asset)) && asset.kind === only
      : only ? (asset) => asset.kind === only
      : this.kind === "renders" ? () => true
      // Mods are a place too, and every one is a reference of its own kind.
      : this.kind === "refmods" ? () => true
      : this.kind === "meshes" ? () => true
      // The guide tab is a place, not a kind: everything the bench has traced,
      // clips and stills, and nothing else in the input folder.
      : this.kind === "guides" ? (asset) => external(asset) ? ["image", "video"].includes(asset.kind) : isGuide(asset)
      : (asset) => asset.kind === this.kind;
    const rows = this.activeAssets().filter((asset) =>
      onKind(asset) && onShelf(asset) && (!this.options.forceAudioTrack || this.tabAllows(asset))
      && (!this.query || asset.path.toLowerCase().includes(this.query)));
    // Sort a filtered copy, not the source listing or the attachment list.
    // Recent means the existing modification time, not last usage or a probe.
    const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
    const nameOrder = (a, b) => compare(String(a.name ?? a.path), String(b.name ?? b.path))
      || compare(String(a.path), String(b.path));
    const modified = (asset) => Number.isFinite(asset.mtime) ? asset.mtime : 0;
    return rows.sort(this.sortOrder === "name" ? nameOrder
      : (a, b) => modified(b) - modified(a) || nameOrder(a, b));
  }

  /** The slot a selection will actually take. A video kept for its soundtrack
   *  alone costs an audio slot and no video one — the same rule state.js and
   *  compile.py bucket by — so the counter has to follow it across tabs. */
  targetKind(asset) {
    return this.pickedTrack(asset) === "sound" ? "audio" : asset.kind;
  }

  pickedTrack(asset) {
    if (asset.kind !== "video") return undefined;
    return this.options.forceAudioTrack ? "sound" : this.settings.get(asset.path)?.track ?? asset.track;
  }

  claimed(kind) {
    let count = this.selected.filter((asset) => this.targetKind(asset) === kind).length;
    // A connected group attaches as one file, so it claims one image slot —
    // except on a sheet family, where the slots *are* panels and every picture
    // costs one. Mirrors how the two grammars count: H3's `Grammar.refuse`
    // counts attachments, `LTX25Grammar.refuse` counts panels.
    const group = this.sheetFamily() ? 0 : this.sheetPanels().length;
    if (kind === "image" && group > 1) count -= group - 1;
    return count;
  }

  /** How many files the selection will attach as — the group is one of them. */
  claimedFiles() {
    const group = this.sheetFamily() ? 0 : this.sheetPanels().length;
    return this.selected.length - (group > 1 ? group - 1 : 0);
  }

  /**
   * Does what is selected fit in `kind`'s bucket, with `extra` more files on top?
   * `extra: 1` asks whether one more can be added; `0` re-checks a selection that
   * has just moved between buckets.
   */
  fits(kind, extra = 0) {
    if (this.options.single) return this.selected.length + extra <= 1;
    // No buckets to price against — see `openPicker`'s `capacity`.
    if (!this.options.capacity) return true;
    const { used, max, filesLeft } = this.options.capacity(kind);
    // filesLeft is the shared total and reads the same whichever bucket is
    // asked, so every selection counts against it, not just this bucket's.
    return used + this.claimed(kind) + extra <= max && this.claimedFiles() + extra <= filesLeft;
  }

  room(kind) {
    return this.fits(kind, 1);
  }

  renderGrid() {
    this.folderPreviews?.dispose();
    this.folderPreviews = null;
    this.renderFolderTools();
    this.hideFileInfo();
    this.observer?.disconnect();
    this.observer = null;
    this.cells.clear();
    this.grid.replaceChildren();
    this.pages = 1;
    this.renderPager();
    if (!this.loaded) {
      this.grid.appendChild(el("div", { class: "mmc-empty", text: t("Loading…") }));
      return;
    }
    const project = this.referenceProject();
    const loadError = this.loadError ?? (!this.externalFolder && project ? this.projectLoadError : null);
    if (loadError) {
      this.grid.appendChild(renderDiagnostic(el("div", { class: "mmc-empty", role: "status" }),
        loadError, { action: "Could not read the folder." }));
      return;
    }
    this.loadExternalFavorites();
    const folders = this.externalFolder ? this.externalDirectories.filter((folder) =>
      !this.query || folder.directory.toLowerCase().includes(this.query)).map((folder) => ({ ...folder, folder: true })) : [];
    const compareFolders = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
    folders.sort((a, b) => compareFolders(a.name, b.name));
    const rows = [...folders, ...this.visible()];
    if (!rows.length) {
      this.grid.appendChild(el("div", {
        class: "mmc-empty",
        text: this.query
          ? (this.kind === "renders"
              ? t("No renders matching “{query}”.", { query: this.query })
              : t("No {kind} files matching “{query}”.", { kind: t(this.kind), query: this.query }))
          : this.externalFolder || project && this.shelf !== "fav"
            ? t("No {kind} files in this folder.", { kind: t(KIND_LABEL[this.kind].toLowerCase()) })
          : this.kind === "refmods"
            ? t("No RefMods yet — import a .safetensors and they join the cast, or save "
              + "a cast member's pictures from their card.")
          : this.kind === "meshes" && this.shelf === "all"
            ? t("No meshes yet. Build one in Image to 3D and it is kept here.")
          : this.shelf === "fav"
            ? t("No favorites yet — hover a file and hit the star.")
            : this.shelf !== "all"
              ? this.kind === "renders"
                ? t("Nothing on this shelf yet — drag renders here, or point a node's output folder at it.")
                : t("Nothing on this shelf yet — drag files here, or upload while it is open.")
              : this.kind === "renders"
                ? t("Nothing in the output folder yet — queue a render.")
                : t("No {kind} files in the input folder yet — upload one.", { kind: t(this.kind) }),
      }));
      return;
    }
    // Clamp rather than reset: a delete that empties the last page should land
    // on the new last page, not back at the first.
    this.pages = Math.ceil(rows.length / PER_PAGE);
    this.page = Math.min(this.page, this.pages - 1);
    this.gridRows = rows.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE);
    if (this.externalFolder && folders.length) this.folderPreviews = new FolderPreviewLoader({
      root: this.grid, folder: this.externalFolder, cache: this.folderSummaryCache,
    });
    this.renderPager();
    this.appendCells(0);
  }

  setPage(page) {
    if (page === this.page || page < 0 || page >= this.pages) return;
    this.page = page;
    this.visibleCount = PAGE_SIZE;
    this.renderGrid();
    this.grid.scrollTop = 0;
  }

  /** The page numbers worth a button: first, last, and the current page's
   *  neighbours, with a gap marker over each run left out. */
  pageList() {
    const want = new Set([0, this.pages - 1, this.page - 1, this.page, this.page + 1]);
    const list = [];
    for (let i = 0; i < this.pages; i++) {
      if (want.has(i)) list.push(i);
      else if (list[list.length - 1] !== "gap") list.push("gap");
    }
    return list;
  }

  renderPager() {
    if (this.pages <= 1) {
      this.pager.style.display = "none";
      return;
    }
    this.pager.style.display = "";
    const button = (label, page, { current = false, disabled = false } = {}) =>
      el("button", {
        class: "mmc-page", text: label,
        "aria-current": current,
        disabled: disabled || null,
        onclick: () => this.setPage(page),
      });
    this.pager.replaceChildren(
      button("‹", this.page - 1, { disabled: this.page === 0 }),
      ...this.pageList().map((p) => p === "gap"
        ? el("span", { class: "mmc-page-gap", text: "…" })
        : button(String(p + 1), p, { current: p === this.page })),
      button("›", this.page + 1, { disabled: this.page === this.pages - 1 }),
    );
  }

  /** Materialise cells from `from` up to `visibleCount`. When rows remain, a
   *  sentinel cell watches the grid's own scrollport and appends the next
   *  batch as it comes into view — already-built cells are never touched, so
   *  their thumbnails are never re-fetched. */
  appendCells(from) {
    const to = Math.min(this.visibleCount, this.gridRows.length);
    for (const asset of this.gridRows.slice(from, to)) {
      if (asset.folder) {
        const tile = this.folderCell(asset);
        this.grid.appendChild(tile.node);
        this.folderPreviews?.watch(tile.node, asset.directory, tile.apply);
        continue;
      }
      const cell = this.cell(asset);
      this.cells.set(asset.path, cell);
      this.grid.appendChild(cell);
    }
    if (to >= this.gridRows.length) {
      // The very end of the listing: if the server capped it, this is the one
      // place a browsing user can be told the folder holds more.
      const truncated = this.externalFolder ? this.externalTruncated
        : this.referenceProject() ? this.projectTruncated : listingTruncated(this.rootName());
      if (this.page === this.pages - 1 && truncated) {
        this.grid.appendChild(el("div", {
          class: "mmc-grid-note",
          text: t(this.externalFolder ? "Showing {count} files. More files exist in this folder." : "The folder holds more — only the newest {count} files are listed.", { count: this.activeAssets().length }),
        }));
      }
      return;
    }
    const sentinel = el("div", { class: "mmc-grid-sentinel" });
    this.grid.appendChild(sentinel);
    this.observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      this.observer.disconnect();
      sentinel.remove();
      this.visibleCount = to + PAGE_SIZE;
      this.appendCells(to);
    }, { root: this.grid, rootMargin: "300px" });
    this.observer.observe(sentinel);
  }

  folderCell(folder) {
    const tile = folderPreviewTile(folder, () => this.openExternalDirectory(folder.directory));
    const apply = summary => tile.apply(summary?.previews && this.hiddenMedia.size
      ? { ...summary, previews: summary.previews.filter(row => !this.hiddenMedia.has(visibilityKey(row))) } : summary);
    return { node: tile.node, apply };
  }

  /** Rebuild one cell in place — for a change that lives inside it, like its
   *  star or segment badge. Cells not yet materialised have nothing to show. */
  refreshCell(asset) {
    const old = this.cells.get(asset.path);
    if (!old) return;
    if (this.infoCell === old) this.hideFileInfo();
    const fresh = this.cell(asset);
    this.cells.set(asset.path, fresh);
    old.replaceWith(fresh);
  }

  /** Reflect the selection (or, organizing, the marks) onto the cells already
   *  in the DOM. This is what a click changes — rebuilding the whole grid for
   *  it re-created every cell and re-fired every thumbnail request, which is
   *  what made large folders freeze. */
  syncSelected({ remember = true } = {}) {
    if (remember && !this.organize) {
      ++this.selectionRevision;
      this.checksReady = true;
      this.rememberPicked();
    }
    for (const [path, cell] of this.cells) {
      const chosen = this.organize
        ? this.marked.includes(path)
        : this.selected.some((a) => a.path === path);
      cell.setAttribute("aria-selected", String(chosen));
      const check = cell.querySelector(".mmc-picker-check");
      if (check) check.checked = chosen;
      if (this.referenceDefaults) {
        const asset = this.selected.find((a) => a.path === path);
        if (!asset) continue;
        const picked = this.referencePick(asset, false);
        for (const field of cell.querySelectorAll(".mmc-reference-field")) {
          field.value = picked[field.name] ?? "";
        }
      }
    }
  }

  referenceFile(asset) {
    return this.referenceDefaults && this.referenceTakes(asset).length > 0;
  }

  referenceTakes(asset) {
    const picked = { ...asset, track: this.pickedTrack(asset), role: "reference" };
    const keys = takeOptions(picked);
    const kind = picked.kind === "audio" || picked.track === "sound" ? "audio" : picked.kind;
    const allowed = this.options.referenceOptions?.allowedTakes?.[kind];
    return allowed ? keys.filter((key) => allowed.includes(key)) : keys;
  }

  referenceSizeable(asset) {
    return this.referenceFile(asset) && !asset.mod
      && (asset.kind === "image" || asset.kind === "video") && this.targetKind(asset) !== "audio";
  }

  referencePick(asset, defaults = true) {
    const picked = { ...asset, ...(this.settings.get(asset.path) || {}) };
    if (this.options.forceAudioTrack && asset.kind === "video") picked.track = "sound";
    if (!this.referenceDefaults) return picked;
    if (!this.referenceFile(asset)) {
      delete picked.takes;
      delete picked.ref_size;
      return picked;
    }
    const wanted = picked.takes ?? this.referenceDefaults.takes;
    const keys = this.referenceTakes(picked);
    picked.takes = keys.includes(wanted) ? wanted : keys[0];
    if (this.referenceSizeable(asset)) {
      picked.ref_size = (picked.ref_size ?? this.referenceDefaults.ref_size) === "match" ? "match" : "max";
    } else delete picked.ref_size;
    if (!defaults) {
      for (const key of ["takes", "ref_size"]) {
        if (!Object.hasOwn(this.settings.get(asset.path) || {}, key)
            && !Object.hasOwn(asset, key) && !this.referenceChanges.has(key)
            && this.options.referenceOptions[key] === undefined) {
          delete picked[key];
        }
      }
    }
    return picked;
  }

  referenceFields(options, picked, change, sizeable) {
    const field = (name, keys, title) => {
      const unset = picked[name] === undefined;
      const mixed = !unset && !keys.includes(picked[name]);
      const select = el("select", {
        class: "mmc-reference-field", name, title, "aria-label": title,
        onchange: (event) => change(name, event.target.value),
      }, [...(unset || mixed ? [el("option", { value: "", disabled: true,
          text: t(unset ? "Default" : "Mixed") })] : []),
        ...keys.map((key) => el("option", {
        value: key, text: name === "takes" ? t(takeWord(key)) : t(key),
      }))]);
      select.value = unset || mixed ? "" : picked[name];
      return select;
    };
    return [field("takes", options, t("What to reference")),
      ...(sizeable ? [field("ref_size", ["max", "match"], t("Reference encoding size"))] : [])];
  }

  referenceControls(asset) {
    if (!this.referenceFile(asset) || this.organize) return null;
    const controls = el("div", {
      class: "mmc-cell-reference",
      onclick: (event) => event.stopPropagation(),
      onkeydown: (event) => event.stopPropagation(),
      onmousedown: (event) => event.stopPropagation(),
      draggable: false,
    }, this.referenceFields(this.referenceTakes(asset),
      this.referencePick(asset, false), (key, value) => {
        this.settings.set(asset.path, { ...this.settings.get(asset.path), [key]: value });
        this.renderFoot();
      }, this.referenceSizeable(asset)));
    return controls;
  }

  referenceBatch() {
    if (!this.referenceDefaults || !["image", "video", "audio", "renders", "refmods"].includes(this.kind)) return null;
    const files = this.selected.filter((asset) => this.referenceFile(asset));
    const rows = files.length ? files
      : [{ kind: ["image", "audio"].includes(this.kind) ? this.kind : "video", mod: this.kind === "refmods" }];
    const options = rows.map((asset) => this.referenceTakes(asset))
      .reduce((common, keys) => common.filter((key) => keys.includes(key)));
    if (!options.length) return null;
    const sizeable = rows.some((asset) => this.referenceSizeable(asset));
    const picked = {};
    for (const key of ["takes", "ref_size"]) {
      const applicable = rows.filter((asset) => key !== "ref_size" || this.referenceSizeable(asset));
      const values = applicable.flatMap((asset) => [this.referencePick(asset, false)[key],
        this.referencePick({ kind: asset.kind, track: asset.track, mod: asset.mod }, false)[key]]);
      if (!values.length || values.every((value) => value === undefined)) continue;
      const unique = new Set(values);
      picked[key] = unique.size === 1 ? values[0] : "mixed";
    }
    return el("div", {
      class: "mmc-picker-reference",
      title: t("Applies to selected files and new selections. Each selected file can override these settings."),
    }, [el("span", { text: t("Selected / new files") }),
      ...this.referenceFields(options, picked, (key, value) => {
        this.referenceDefaults[key] = value;
        this.referenceChanges.add(key);
        for (const asset of files) {
          if (key === "ref_size" && !this.referenceSizeable(asset)) continue;
          this.settings.set(asset.path, { ...this.settings.get(asset.path), [key]: value });
        }
        this.syncSelected();
      }, sizeable)]);
  }

  /** Only facts already on the listing row. In particular, this must not call
   *  probe(), decode media or walk a folder just because a tile was hovered. */
  fileFacts(asset) {
    const facts = [[t("File type"), `${t(KIND_LABEL[asset.kind] || asset.kind)}${asset.mod ? " · RefMod" : ""}`],
      [t("File path"), asset.path]];
    if (Number.isFinite(asset.size) && asset.size >= 0) {
      const unit = asset.size >= 1048576 ? "MiB" : asset.size >= 1024 ? "KiB" : "B";
      const scale = unit === "MiB" ? 1048576 : unit === "KiB" ? 1024 : 1;
      facts.push([t("File size"), `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(asset.size / scale)} ${unit}`]);
    }
    if (Number.isFinite(asset.width) && asset.width > 0 && Number.isFinite(asset.height) && asset.height > 0) {
      facts.push([t("Dimensions"), `${asset.width} × ${asset.height}`]);
    }
    if (Number.isFinite(asset.duration) && asset.duration > 0) {
      facts.push([t("Duration"), t("{seconds} s", { seconds: new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(asset.duration) })]);
    }
    if (Number.isFinite(asset.mtime) && asset.mtime > 0) {
      const date = new Date(asset.mtime * 1000);
      if (Number.isFinite(date.getTime())) facts.push([t("Modified"), date.toLocaleString()]);
    }
    return facts;
  }

  showFileInfo(asset, cell, delayed = false) {
    this.hideFileInfo();
    const show = () => {
      if (this.closed || this.dragging || !cell.isConnected || !this.fileInfo) return;
      this.infoCell = cell;
      this.fileInfo.replaceChildren(el("div", { class: "mmc-file-info-name", text: asset.name || asset.path }),
        el("dl", {}, this.fileFacts(asset).flatMap(([label, value]) =>
          [el("dt", { text: label }), el("dd", { text: value })])),
        el("div", { class: "mmc-file-info-hint", text: t(this.options.viewOnly ? "Click to view" : "Double-click to view") }));
      this.fileInfo.hidden = false;
      cell.setAttribute("aria-describedby", this.fileInfo.id);
      const modal = this.modal.getBoundingClientRect(), tile = cell.getBoundingClientRect();
      const box = this.fileInfo.getBoundingClientRect();
      const left = Math.max(8, Math.min(tile.left - modal.left, modal.width - box.width - 8));
      const below = tile.bottom - modal.top + 8;
      const top = below + box.height <= modal.height - 8 ? below : tile.top - modal.top - box.height - 8;
      this.fileInfo.style.left = `${left}px`;
      this.fileInfo.style.top = `${Math.max(8, Math.min(top, modal.height - box.height - 8))}px`;
    };
    if (delayed) this.infoTimer = setTimeout(show, 250);
    else show();
  }

  hideFileInfo() {
    clearTimeout(this.infoTimer);
    this.infoTimer = null;
    this.infoCell?.removeAttribute("aria-describedby");
    this.infoCell = null;
    if (this.fileInfo) this.fileInfo.hidden = true;
  }

  cell(asset) {
    const chosen = this.organize
      ? this.marked.includes(asset.path)
      : this.selected.some((a) => a.path === asset.path);
    // A div rather than a button: the segment badge is itself a button, and a
    // button inside a button is not something the DOM is willing to lay out.
    const cell = el("div", {
      class: "mmc-cell",
      role: "button",
      tabindex: "0",
      "aria-selected": chosen,
      "aria-label": this.options.viewOnly && !this.organize
        ? asset.path + " — " + t("Click to view") : t("{path} — double-click to view", { path: asset.path }),
      // Double-clicks are detected by hand rather than with dblclick: the
      // second click re-toggles first, so viewing leaves the selection exactly
      // where it stood, and viewOnly grids get a single-click view.
      // A shift-click would start selecting the page's text and images.
      onmousedown: (event) => {
        this.hideFileInfo();
        if (event.shiftKey && (this.organize || (!this.options.single && !this.options.viewOnly))) event.preventDefault();
      },
      onmouseenter: () => this.showFileInfo(asset, cell, true),
      onmouseleave: () => { if (!cell.contains(document.activeElement)) this.hideFileInfo(); },
      onfocusin: () => this.showFileInfo(asset, cell),
      onfocusout: (event) => { if (!cell.contains(event.relatedTarget)) this.hideFileInfo(); },
      onclick: (event) => {
        if (this.organize && event.shiftKey) { this.markRun(asset); return; }
        if (event.shiftKey && !this.options.single && !this.options.viewOnly) {
          this.lastClick = null;
          this.pickRun(asset);
          return;
        }
        const now = Date.now();
        const double = this.lastClick
          && this.lastClick.path === asset.path && now - this.lastClick.at < 400;
        this.lastClick = double ? null : { path: asset.path, at: now };
        if (this.organize) {
          this.mark(asset);
          if (double) this.view(asset);
          return;
        }
        if (this.options.viewOnly) {
          if (!double) this.view(asset);
          return;
        }
        this.toggle(asset);
        if (double) this.view(asset);
      },
      onkeydown: (event) => {
        if (event.target !== cell) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (event.repeat) return;
        if (this.organize) (event.shiftKey ? this.markRun(asset) : this.mark(asset));
        else if (this.options.viewOnly) this.view(asset);
        else if (event.shiftKey && !this.options.single) this.pickRun(asset);
        else this.toggle(asset);
      },
    });

    const art = el("div", { class: "mmc-picker-cell-art" });
    const tools = el("div", { class: "mmc-picker-cell-tools" });
    cell.appendChild(art);
    cell.appendChild(tools);
    // Which route shows this file is `api.stillUrl`'s to know — the same
    // question the preset library's cards ask, answered in one place.
    const framing = this.panelCrop(asset);
    const still = framing && !asset.mod
      ? viewUrl(asset.path, { preview: true, version: asset.mtime, crop: framing })
      : stillUrl(asset);
    // A cut cell shows the cutout itself, on the family's own backdrop — the
    // scissors' promise is a picture, and this is it. The original stands in
    // until the matte lands; `previewCut` swaps the cell when it does.
    const cached = this.chipPossible(asset) && this.cutOf(asset)
      ? this.cutUrls.get(asset.path) : null;
    const held = cached?.key === platePreviewKey(asset, this.panelPayload(asset), this.plate)
      ? cached : null;
    if (held?.url) {
      cell.classList.add("cutout");
      cell.style.background = greyField(this.plate.backdrop);
    }
    if (still) {
      // Filenames reach the DOM only as attributes/text, never as markup.
      const thumb = el("img", { src: held?.url ?? still, loading: "lazy", alt: asset.name });
      // A clip the decoder cannot open answers 404, and the cell falls back to
      // the same icon tile audio uses rather than showing a broken image.
      if (asset.kind === "video") {
        thumb.addEventListener("error", () => thumb.replaceWith(this.fallback(asset, "video")));
      }
      // A mod made elsewhere has no picture beside it until a render decodes
      // one; the cell says what it is rather than showing a broken image.
      if (asset.mod || asset.kind === "mesh") {
        thumb.addEventListener("error", () => thumb.replaceWith(this.fallback(asset, "cube")));
      }
      art.appendChild(thumb);
    } else {
      // A mesh kept without its papers has no picture to be shown by.
      art.appendChild(this.fallback(asset, asset.kind === "mesh" ? "cube" : "audio"));
    }

    art.appendChild(el("div", { class: "mmc-check" }));
    if (this.viewMode === "details" && !this.options.viewOnly) {
      cell.appendChild(el("input", { type: "checkbox", class: "mmc-picker-check", checked: chosen,
        "aria-label": t("Select {name}", { name: asset.name || asset.path }),
        onmousedown: (event) => event.stopPropagation(),
        onclick: (event) => { event.stopPropagation(); this.lastClick = null; },
        onchange: (event) => {
          if (this.organize) this.mark(asset); else this.toggle(asset);
          event.target.checked = this.organize ? this.marked.includes(asset.path)
            : this.selected.some((row) => row.path === asset.path);
        } }));
    }
    // Paired: this picture is a panel of the connected sheet, and the number is
    // where it sits — the same numbering the sheet editor and the card use.
    if (!this.organize && this.sheet.includes(asset.path)) {
      const number = this.sheetPanels().findIndex((a) => a.path === asset.path);
      if (number >= 0) {
        tools.appendChild(el("div", { class: "mmc-cell-sheet", text: `⧉ ${number + 1}` }));
      }
    }
    // The sweep while a cutout is on its way: the cell is about to change.
    if (this.chipPossible(asset) && held?.pending) {
      art.appendChild(el("div", { class: "mmc-plate-scan" }));
    }
    // No segment badge while organizing: configuring a segment selects the
    // file for attachment, which is exactly not what a mark means.
    // A mod has no segment to cut and no soundtrack to bring; what it wears
    // instead is what it costs — the grid it was pooled to and the tokens it
    // spends — which is the one fact a row of mods is read for.
    if (asset.mod) {
      tools.appendChild(el("div", {
        class: "mmc-cell-mod",
        title: asset.description || "",
        text: `${asset.space && asset.space !== "h3_video" ? `${asset.space_label} · ` : ""}${
          t(asset.source === "stack" ? "stack" : asset.mode === "training" ? "compressed" : "full")} · ${
          t("{count} tokens", { count: asset.tokens ?? 0 })}`,
      }));
    } else if (asset.kind === "mesh") {
      // What a mesh is read for at a glance: how heavy it is.
      if (asset.lift?.faces) {
        tools.appendChild(el("div", { class: "mmc-cell-mod",
                                     text: t("{count} faces", { count: meshFaces(asset.lift.faces) }) }));
      }
    } else if (!this.organize) {
      if (asset.kind !== "image") tools.appendChild(this.badge(asset));
      if (asset.kind !== "audio") tools.appendChild(this.cropBadge(asset));
    }
    cell.appendChild(el("div", { class: "mmc-cell-name", text: asset.name }));
    const referenceControls = this.referenceControls(asset);
    if (referenceControls) cell.appendChild(referenceControls);
    if (this.viewMode === "details") {
      cell.appendChild(el("dl", { class: "mmc-picker-detail-meta" },
        this.fileFacts(asset).flatMap(([label, value]) => [
          el("dt", { class: "mmc-picker-detail-label", text: label }),
          el("dd", { class: "mmc-picker-detail-value", text: value }),
        ])));
    }

    // Stars and dragging on every tab, renders included: a finished clip is the
    // thing most worth starring, and where a render was *written* is not where
    // it has to stay — the keeper gets dragged out of the dated folder it
    // landed in and onto a shelf of its own.
    const starred = this.isFav(asset.path);
    tools.appendChild(el("button", {
      class: `mmc-cell-star${starred ? " on" : ""}`,
      title: starred ? t("Remove from favorites") : t("Add to favorites"),
      onclick: (event) => { event.stopPropagation(); this.toggleFav(asset); },
    }, [icon("star", 13)]));
    // What made it, one place further in again: straight to the back of the
    // card, where the prompt can be copied and the settings put on the node.
    if (this.turnable(asset)) {
      cell.appendChild(el("button", {
        class: "mmc-cell-made", title: t("What made this — copy its prompt, or use its settings"),
        onclick: (event) => { event.stopPropagation(); this.view(asset, { turned: true }); },
      }, [icon("flip", 13)]));
    }
    // Download beside it, on the star's terms: quiet until hovered. The one way
    // a file on a remote box reaches the machine the browser is on. A mod is
    // left out — its .safetensors is downloaded from its own row's menu.
    if (!asset.mod) {
      tools.appendChild(el("button", {
        class: "mmc-cell-save", title: t("Download"),
        onclick: (event) => { event.stopPropagation(); download(asset.path); },
      }, [icon("download", 13)]));
    }
    const project = this.referenceProject();
    if (!this.organize && !asset.mod && asset.kind !== "mesh" && (this.externalFolder || !project || this.canDeleteProjectReferences(project.id))) {
      tools.appendChild(el("button", { type: "button", class: "mmc-picker-cell-delete mmc-picker-reference-delete",
        title: t("Delete"), "aria-label": t("Remove {name}", { name: asset.name }),
        "aria-haspopup": "dialog", onclick: event => {
          event.stopPropagation();
          void this.confirmAssetRemoval([asset], event.currentTarget);
        },
      }, [icon("trash", 13)]));
    }

    // A file's home is worth a caption whenever the row above does not already
    // say it: the full path out on All, and the part below here when the grid
    // is showing what a folder holds further down.
    const here = this.here();
    const home = asset.subfolder || "";
    if (home && home !== here) {
      cell.appendChild(el("div", {
        class: "mmc-cell-home",
        text: here ? home.slice(here.length + 1) : home,
      }));
    }

    // Organizing is dragging: the cell rides to a shelf chip. The chips take
    // it from `this.dragging` — dataTransfer only carries strings.
    // A mod's home is the model folders; the shelves are input's.
    cell.draggable = !this.externalFolder && !this.referenceProject()
      && !asset.path.startsWith("external:") && !asset.mod && asset.kind !== "mesh";
    cell.addEventListener("dragstart", (event) => {
      if (!cell.draggable) { event.preventDefault(); return; }
      this.dragging = asset;
      this.hideFileInfo();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", asset.path);
      this.modal.classList.add("dragging");
    });
    cell.addEventListener("dragend", () => {
      this.dragging = null;
      this.modal.classList.remove("dragging");
    });
    return cell;
  }

  /** The icon tile a cell shows when there is no picture to show: every audio
   *  file, and a video whose first frame could not be decoded. */
  fallback(asset, kind) {
    return el("div", { class: "mmc-cell-fallback" }, [svg(ICONS[kind], 26), el("span", { text: asset.name })]);
  }

  /** The segment/sound button on a video or audio cell. Hidden until the cell is
   *  hovered or selected unless it has something to say, so a grid of untouched
   *  files stays as quiet as it was before. */
  badge(asset) {
    const setting = this.settings.get(asset.path);
    const parts = [];
    if (setting?.trim) parts.push(trimLabel(setting));
    // An explicit track choice or the sound-only picker makes the track known.
    const track = this.pickedTrack(asset);
    if (track) parts.push(t(TRACK_BADGE[track]));
    const summary = parts.join(" · ");
    const hint = asset.kind === "video" && !this.options.forceAudioTrack
      ? t("Use only part of this clip, bring its soundtrack along, or take the sound on its own")
      : t("Use only part of this file");
    return el("button", {
      class: `mmc-cell-trim${parts.length ? " set" : ""}`,
      "aria-label": [t("Segment"), summary].filter(Boolean).join(" · "),
      title: summary ? hint + "\n" + summary : hint,
      onclick: (event) => { event.stopPropagation(); this.editSegment(asset); },
    }, [icon("scissors", 12), el("span", { text: summary || t("Segment") })]);
  }

  /** The picture editor's door on a cell — the segment badge's twin, quiet
   *  on the same terms, and the one door: the window, the turn, the mirror,
   *  and where the family can cut, the scissors and the clicks that say which
   *  subject they mean. The label reads what is set, so a cut cell says so
   *  where the scissors chip used to sit. */
  cropBadge(asset) {
    const framing = this.settings.get(asset.path)?.crop ?? null;
    const label = [this.chipPossible(asset) && this.cutOf(asset) ? t("cut out") : "",
                   cropLabel(framing)].filter(Boolean).join(" · ");
    const hint = this.chipPossible(asset)
      ? t("Crop this picture to the part that is the reference, turn or mirror it, "
        + "and choose the subject the scissors cut out")
      : t("Crop this picture to the part that is the reference, or turn and mirror it");
    return el("button", {
      class: `mmc-cell-trim mmc-cell-crop${label ? " set" : ""}`,
      "aria-label": [t("Edit"), label].filter(Boolean).join(" · "),
      title: label ? hint + "\n" + label : hint,
      onclick: (event) => { event.stopPropagation(); this.editPicture(asset); },
    }, [icon("edit", 12), el("span", { text: label || t("Edit") })]);
  }

  async editPicture(asset) {
    try { if (!await this.materializeRows([asset])) return; }
    catch (error) { this.warn(error.message); return; }
    const setting = this.settings.get(asset.path) || {};
    const canCut = this.chipPossible(asset);
    const result = await openPicture({
      path: asset.path,
      kind: asset.kind,
      crop: setting.crop ?? null,
      trim: setting.trim ?? null,
      aspect: this.options.aspect ?? null,
      cutout: canCut ? { plate: this.plate, cut: this.cutOf(asset),
                         points: this.points.get(asset.path) ?? [] } : null,
    });
    if (!result) return;
    const next = { ...setting };
    if (result.crop) next.crop = result.crop;
    else delete next.crop;
    this.settings.set(asset.path, next);
    if (canCut) {
      if (result.points.length) this.points.set(asset.path, result.points);
      else this.points.delete(asset.path);
      this.cuts.set(asset.path, result.cut);
    }
    // Editing a file is how you say you want it, the way cutting a segment is.
    if (!this.selected.some((a) => a.path === asset.path)) this.toggle(asset);
    if (canCut) this.previewCut(asset);
    else this.refreshCell(asset);
    this.renderFoot();
  }

  async editSegment(asset) {
    try { if (!await this.materializeRows([asset])) return; }
    catch (error) { this.warn(error.message); return; }
    const setting = this.settings.get(asset.path) || {};
    const result = await openTrim({
      path: asset.path,
      kind: asset.kind,
      trim: setting.trim ?? null,
      // undefined until the editor has been opened once: the track switch shows
      // the default rather than a stale "picture".
      track: this.pickedTrack(asset),
      showTrack: asset.kind === "video" && !this.options.forceAudioTrack,
      // Passed straight through from whoever opened the picker: a file is
      // trimmed here before it is attached, and the card it is about to be
      // attached to is the one it will be read against.
      cardSeconds: this.options.cardSeconds,
    });
    if (!result) return;
    // Stored even when it matches the default, because "the user looked at this
    // and left the sound off" has to outrank the on-by-default rule. The
    // framing, set in the other editor, rides along untouched.
    this.settings.set(asset.path, { ...setting, ...result });
    const selected = this.selected.some((a) => a.path === asset.path);
    // Switching to sound-only moves the file between buckets, and the one it
    // lands in may be full. Say so and put the choice back rather than letting a
    // selection through that compile.py would refuse.
    if (selected && !this.fits(this.targetKind(asset))) {
      this.settings.set(asset.path, { ...setting, ...result, track: setting.track });
      this.refreshCell(asset);   // the segment still changed, even if the track did not
      this.warn(t("No {kind} slot left for {name}.", { kind: t(this.targetKind(asset)), name: asset.name }));
      return;
    }
    this.refreshCell(asset);
    // Configuring a file is how you say you want it: select it if it wasn't.
    if (!selected) this.toggle(asset);
    else this.renderFoot();
  }

  /** A transient line in the footer, where the slot counter already is — the
   *  picker has no other place to answer back. */
  /** A line in the foot for a few seconds. `quiet` says it in the plain
   *  colour — a caption, not a warning. */
  warn(message, { ms = 4000, quiet = false } = {}) {
    this.slots.textContent = localizeDiagnostic(message);
    this.slots.classList.toggle("full", !quiet);
    clearTimeout(this.warnTimer);
    this.warnTimer = setTimeout(() => this.renderFoot(), ms);
  }

  /** Full size, in an overlay above the modal: a video plays with the
   *  browser's controls and its sound, an image just gets the room the grid
   *  cell could not give it. Opened by double-click on any tab. */
  /** Whether a file has a back to turn to: something these nodes rendered,
   *  which is the only kind of file that carries what made it. */
  turnable(asset) {
    return !asset.mod && (asset.kind === "image" || asset.kind === "video")
      && parseMediaPath(asset.path).type === "output";
  }

  view(asset, { turned = false } = {}) {
    let unmount;
    // A mesh is shown by its picture here; the tool is where it is walked around.
    if (asset.kind === "mesh" && !stillUrl(asset)) return;
    const media = asset.kind === "mesh"
      ? el("img", { class: "mmc-light-media", src: stillUrl(asset), alt: asset.name })
      : asset.kind === "audio"
      ? el("audio", { class: "mmc-light-audio", src: viewUrl(asset.path), controls: true, autoplay: true })
      : asset.kind === "video" && !asset.mod
        ? el("video", { class: "mmc-light-media", src: viewUrl(asset.path), controls: true, autoplay: true, loop: true })
        : el("img", { class: "mmc-light-media", src: viewUrl(asset.path), alt: asset.name });
    // A render turns over to what made it, as a take on the fullscreen lip
    // does — and from there back onto the node this gallery was opened from.
    let turn = null;
    let shown = media;
    if (this.turnable(asset)) {
      shown = el("div", { class: "mmc-light-card" }, [media]);
      const made = turner(shown, media, () => takeSlate({
        source: { path: asset.path, kind: asset.kind }, name: asset.name, media,
        home: this.options.home ?? null,
      }));
      shown.appendChild(made.button);
      turn = made.turn;
    }
    const overlay = el("div", {
      class: "mmc-overlay",
      onpointerdown: (event) => { if (event.target === overlay) unmount(); },
    }, [
      el("div", { class: "mmc-light" }, [shown, el("div", { class: "mmc-light-name", text: asset.name })]),
    ]);
    unmount = mountOverlay(overlay, () => unmount());
    if (turned) turn?.();
  }

  // ---- the sheet ------------------------------------------------------------
  //
  // What used to happen invisibly at render time — the subject lifted off its
  // background, the pictures laid out as one composite — happens in the open.
  // The scissors live on the grid cells themselves; the modal here is for
  // *combining* pictures, opened by Combine… (or, on a sheet family, on the
  // way out through Add). It shows the picture the model will actually be
  // handed and rebuilds it as you work. `creator/plate.py` does the making.

  /** Whether this family's image references *are* the panels of one composite
   *  sheet (LTX 2.5). There the whole image selection is the sheet and the
   *  compiler refuses loose seconds; elsewhere (H3) a sheet is something
   *  Connect builds out of part of the selection, and it rides as one
   *  reference among the others. */
  sheetFamily() {
    return Boolean(this.plate?.sheet);
  }

  /** Whether a sheet can be made in this session at all. Not while organizing,
   *  not for a single-pick caller (a keyframe is one frame of the video, not a
   *  sheet of references), and only on the tabs pictures live on. */
  sheetsPossible() {
    if (!this.plate || this.organize || this.options.viewOnly) return false;
    return this.kind === "image" || this.kind === "renders";
  }

  /** The images selected, in click order. Renders count: a character you
   *  generated last night is a better reference than a photograph of somebody
   *  else. */
  selectedImages() {
    return this.selected.filter((asset) => asset.kind === "image");
  }

  /** The panels of the sheet, as asset rows in layout order. On a sheet family
   *  that is every selected image; elsewhere it is the connected group —
   *  `this.sheet`'s order, minus anything since deselected. */
  sheetPanels() {
    const images = this.selectedImages();
    if (this.sheetFamily()) return images;
    const byPath = new Map(images.map((asset) => [asset.path, asset]));
    return this.sheet.map((path) => byPath.get(path)).filter(Boolean);
  }

  /** Whether this picture is cut out. The family's default until somebody says
   *  otherwise about this particular file. */
  cutOf(asset) {
    return this.cuts.has(asset.path) ? this.cuts.get(asset.path) : Boolean(this.plate?.cut);
  }

  /** Whether a cell's picture can be cut: a still, not a saved reference, in
   *  a session that is picking rather than organizing or browsing. Nothing
   *  about the caller — a swap, a keyframe and a fresh attachment all open
   *  the same editor with the same scissors in it. */
  chipPossible(asset) {
    return Boolean(this.plate) && asset.kind === "image" && !asset.mod
      && !this.organize && !this.options.viewOnly;
  }

  /** Fetch the cutout a cut cell shows, from the same in-memory route the
   *  sheet stage reads. One matte per press, no debounce — the runs of clicks
   *  that need one happen in the subject view, which has its own. */
  previewCut(asset) {
    if (asset.path.startsWith("external:")) {
      this.materializeRows([asset]).then((ready) => { if (ready) this.previewCut(asset); })
        .catch((error) => { if (!this.closed) this.warn(error.message); });
      return;
    }
    const panel = this.panelPayload(asset);
    const previous = this.cutUrls.get(asset.path);
    const key = platePreviewKey(asset, panel, this.plate);
    if (panel.cut && previous?.key === key) { this.refreshCell(asset); return; }
    if (previous?.url) URL.revokeObjectURL(previous.url);
    this.cutUrls.delete(asset.path);
    if (!panel.cut) { this.refreshCell(asset); return; }
    const request = { key };
    this.cutUrls.set(asset.path, request);
    this.refreshCell(asset);
    cutPanel({ model: this.plate.model, segment: this.plate.segment, panels: [panel] })
      .then((url) => {
        if (this.cutUrls.get(asset.path) !== request) { URL.revokeObjectURL(url); return; }
        request.url = url;
        this.refreshCell(asset);
      })
      .catch((error) => {
        if (this.cutUrls.get(asset.path) !== request) return;
        this.cutUrls.delete(asset.path);
        this.warn(error.message);
        this.refreshCell(asset);
      });
  }

  panelCrop(asset) {
    const setting = this.settings.get(asset.path);
    return setting && Object.hasOwn(setting, "crop") ? setting.crop : asset.crop ?? null;
  }

  /** Whether `panels` add up to a file that has to be built at all.
   *
   *  One picture, used whole, *is* the reference — there is no layout to make
   *  and no matte to take, so attaching it is attaching it, and writing a
   *  byte-identical copy into `_plates/` would be a second file to keep track
   *  of for nothing. Everything else is a plate: two pictures need laying out,
   *  and one that is cut needs making. */
  sheetNeeded(panels = this.sheetPanels(), format = null) {
    return panels.length > 1
      || (panels.length === 1
          && (Boolean(format) || this.cutOf(panels[0]) || this.rects.has(panels[0].path)));
  }

  sheetSpec(format) {
    return format ? { ...this.plate, width: format.width, height: format.height, force_canvas: true } : this.plate;
  }

  /** One panel as the plate routes read it: path, scissors, and — only where
   *  they exist — the arrangement and the clicks. The rect is rounded to the
   *  1e-4 the server hashes at, so a re-accepted sheet finds its own file. */
  panelPayload(asset) {
    const points = this.points.get(asset.path) ?? [];
    const rect = this.rects.get(asset.path);
    const crop = this.panelCrop(asset);
    return {
      path: asset.path,
      cut: this.cutOf(asset),
      ...(rect ? { rect: rect.map((v) => Math.round(v * 1e4) / 1e4) } : {}),
      ...(this.cutOf(asset) && points.length ? { points } : {}),
      ...(crop ? { crop } : {}),
    };
  }

  /** Redraw the pairing badges on the cells named — after the group changes,
   *  the numbers behind it change too. Cells not materialised have nothing to
   *  show and `refreshCell` skips them. */
  refreshSheetCells(paths) {
    for (const path of paths) {
      const asset = this.selected.find((a) => a.path === path)
        ?? this.activeAssets().find((a) => a.path === path);
      if (asset) this.refreshCell(asset);
    }
  }

  /** The answer a built sheet closes with: the composite the card attaches,
   *  and the pictures it was laid out from. `Editor.attachAssets` turns it
   *  into the one entry. */
  sheetAnswer(built, panels) {
    const settings = panels.length === 1 ? this.referencePick(panels[0], false) : {
      ...(this.referenceChanges.has("ref_size") || this.options.referenceOptions?.ref_size
        ? { ref_size: this.referenceDefaults.ref_size } : {}),
    };
    return {
      plate: true,
      kind: "image",
      path: built.path,
      name: built.path.split("/").pop(),
      width: built.width,
      height: built.height,
      ...(this.referenceDefaults ? {
        ...(settings.ref_size ? { ref_size: settings.ref_size } : {}),
        ...(settings.takes ? { takes: settings.takes } : {}),
      } : {}),
      panels: panels.map((asset) => ({ ...this.panelPayload(asset),
        ...(this.referenceFile(asset) && this.referencePick(asset, false).takes
          ? { takes: this.referencePick(asset, false).takes } : {}),
      })),
    };
  }

  /** Draft a sheet over the picker. Only confirmation returns the draft. */
  openSheet() {
    if (this.repaintSheet || this.closed) return;
    if (this.selectedImages().some((asset) => asset.path.startsWith("external:"))) {
      this.materializeRows(this.selectedImages()).then((ready) => { if (ready) this.openSheet(); })
        .catch((error) => { if (!this.closed) this.warn(error.message); });
      return;
    }
    const inSheet = new Set(this.sheet);
    const initialOrder = this.sheetFamily()
      ? this.selectedImages()
      : [...this.sheetPanels(), ...this.selectedImages().filter((asset) => !inSheet.has(asset.path))];
    const baseWidth = this.plate.width || 1280, baseHeight = this.plate.height || 704;
    const baseEdge = Math.max(baseWidth, baseHeight);
    const baseShape = baseEdge / Math.min(baseWidth, baseHeight);
    let draft = {
      order: initialOrder,
      cuts: new Map(this.cuts),
      rects: new Map(this.rects),
      points: new Map(this.points),
      crops: new Map(initialOrder.map((asset) => [asset.path, this.panelCrop(asset)])),
      format: this.sheetFormat,
    };
    const undo = [], redo = [];
    let picked = initialOrder[0]?.path ?? null;
    let saving = false, editing = false, closed = false, buildError = "";
    let drag = null, moving = false, fetchTimer = null;
    const previews = new Map();

    const snapshot = () => ({
      order: [...draft.order], cuts: new Map(draft.cuts), rects: new Map(draft.rects),
      points: new Map(draft.points), crops: new Map(draft.crops), format: draft.format,
    });
    const remember = (before) => {
      undo.push(before);
      if (undo.length > 40) undo.shift();
      redo.length = 0;
    };
    const change = (apply) => {
      if (saving || closed) return;
      remember(snapshot());
      apply();
      schedule();
    };
    const travel = (from, to) => {
      if (saving || !from.length) return;
      to.push(snapshot());
      draft = from.pop();
      schedule();
    };

    const cut = (asset) => draft.cuts.get(asset.path) ?? Boolean(this.plate.cut);
    const dimensions = () => draft.format ?? { width: baseWidth, height: baseHeight };
    const shapeOf = (format) => format?.shape ?? baseShape;
    const orientationOf = (format) => format?.tall ?? baseHeight > baseWidth;
    const outputEdge = () => draft.format?.edge ?? Math.min(baseEdge, PLATE_EDGES.at(-1));
    const setFormat = (shape, tall, edge) => {
      if (draft.format?.shape === shape && draft.format.tall === tall && draft.format.edge === edge) return;
      const short = Math.max(1, Math.round(edge / shape));
      const width = tall ? short : edge, height = tall ? edge : short;
      change(() => { draft.format = { shape, tall, edge, width, height }; });
    };
    const round4 = (value) => Math.round(value * 1e4) / 1e4;
    const clampTo = (value, low, high) => Math.min(high, Math.max(low, value));
    const rectOf = (asset, index) => {
      const custom = draft.rects.get(asset.path);
      if (custom) return custom;
      const { width, height } = dimensions();
      const cols = Math.ceil(Math.sqrt(draft.order.length));
      const rows = Math.ceil(draft.order.length / cols);
      const cellWidth = Math.max(1, Math.floor(width / cols)) / width;
      const cellHeight = Math.max(1, Math.floor(height / rows)) / height;
      return [(index % cols) * cellWidth, Math.floor(index / cols) * cellHeight, cellWidth, cellHeight];
    };
    const payload = (asset) => {
      const rect = draft.rects.get(asset.path);
      const points = draft.points.get(asset.path);
      const crop = draft.crops.get(asset.path);
      return {
        path: asset.path, cut: cut(asset),
        ...(rect ? { rect: rect.map(round4) } : {}),
        ...(cut(asset) && points?.length ? { points } : {}),
        ...(crop ? { crop } : {}),
      };
    };

    // Reject both old pixels and late responses as soon as a draft changes.
    // The request object also distinguishes A → B → A while the first A loads.
    const keyOf = (asset) => platePreviewKey(asset, payload(asset), this.plate);
    const srcOf = (asset) => {
      const preview = previews.get(asset.path);
      if (cut(asset) && preview?.key === keyOf(asset) && preview.url) return preview.url;
      const crop = draft.crops.get(asset.path);
      return crop ? viewUrl(asset.path, { preview: true, version: asset.mtime, crop }) : stillUrl(asset);
    };
    const fetchCuts = () => {
      if (closed || saving) return;
      for (const asset of draft.order) {
        if (!cut(asset) || previews.has(asset.path)) continue;
        const request = { key: keyOf(asset), pending: true };
        previews.set(asset.path, request);
        cutPanel({ model: this.plate.model, segment: this.plate.segment,
                   preview_backdrop: this.plate.backdrop, panels: [payload(asset)] })
          .then((url) => {
            if (previews.get(asset.path) !== request) { URL.revokeObjectURL(url); return; }
            Object.assign(request, { url, pending: false });
            render();
          })
          .catch((error) => {
            if (previews.get(asset.path) !== request) return;
            Object.assign(request, { error: error.message, pending: false });
            render();
          });
      }
      render();
    };
    const schedule = () => {
      clearTimeout(fetchTimer);
      const keys = new Map(draft.order.filter(cut).map((asset) => [asset.path, keyOf(asset)]));
      for (const [path, preview] of previews) {
        if (keys.get(path) === preview.key) continue;
        if (preview.url) URL.revokeObjectURL(preview.url);
        previews.delete(path);
      }
      if (!draft.order.some((asset) => asset.path === picked)) picked = draft.order[0]?.path ?? null;
      fetchTimer = setTimeout(fetchCuts, 250);
      render();
    };

    const stage = el("div", { class: "mmc-plate-stage" });
    stage.style.background = greyField(this.plate.backdrop);
    const pick = (asset, box) => {
      if (picked === asset.path) return;
      picked = asset.path;
      for (const other of stage.querySelectorAll(".mmc-st-panel.picked")) other.classList.remove("picked");
      box?.classList.add("picked");
      for (const thumb of strip.children) thumb.classList.toggle("picked", thumb.dataset.path === picked);
      renderTools();
    };
    const position = (box, [left, top, width, height]) => {
      Object.assign(box.style, { left: (left * 100) + "%", top: (top * 100) + "%",
                                width: (width * 100) + "%", height: (height * 100) + "%" });
    };
    const startMove = (event, box, asset, index, grip) => {
      if (saving || moving || event.button !== 0) return;
      const stageRect = stage.getBoundingClientRect();
      const from = rectOf(asset, index);
      const sx = event.clientX, sy = event.clientY;
      const target = grip || box;
      const before = snapshot();
      let changed = false;
      moving = true;
      target.setPointerCapture(event.pointerId);
      const onMove = (ev) => {
        if (ev.pointerId !== event.pointerId) return;
        const px = ev.clientX - sx, py = ev.clientY - sy;
        if (!changed && Math.hypot(px, py) < 2) return;
        const dx = px / Math.max(1, stageRect.width);
        const dy = py / Math.max(1, stageRect.height);
        const rect = grip
          ? [from[0], from[1], clampTo(from[2] + dx, 0.04, 2), clampTo(from[3] + dy, 0.04, 2)]
          : [clampTo(from[0] + dx, 0.03 - from[2], 0.97),
             clampTo(from[1] + dy, 0.03 - from[3], 0.97), from[2], from[3]];
        draft.rects.set(asset.path, rect);
        position(box, rect);
        changed = true;
      };
      const done = (ev) => {
        if (ev.pointerId !== event.pointerId) return;
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", done);
        target.removeEventListener("pointercancel", done);
        target.removeEventListener("lostpointercapture", done);
        moving = false;
        if (changed) {
          if (ev.type === "pointerup") remember(before);
          else draft = before;
        }
        render();
      };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", done);
      target.addEventListener("pointercancel", done);
      target.addEventListener("lostpointercapture", done);
    };
    const panelEl = (asset, index) => {
      const box = el("div", {
        class: "mmc-st-panel" + (asset.path === picked ? " picked" : ""),
        title: t("{name} — drag to place, corner to resize", { name: asset.name }),
      });
      position(box, rectOf(asset, index));
      box.style.zIndex = String(index + 1);
      box.appendChild(el("img", { class: "mmc-st-img", src: srcOf(asset),
                                  alt: asset.name, draggable: "false" }));
      box.appendChild(el("span", { class: "mmc-st-no", text: String(index + 1) }));
      const grip = el("div", { class: "mmc-st-grip", title: t("Resize") });
      const down = (event, handle) => {
        if (saving || event.button !== 0) return;
        event.stopPropagation();
        event.preventDefault();
        pick(asset, box);
        startMove(event, box, asset, index, handle);
      };
      grip.addEventListener("pointerdown", (event) => down(event, grip));
      box.appendChild(grip);
      if (cut(asset) && (previews.get(asset.path)?.pending ?? !previews.has(asset.path))) {
        box.appendChild(el("div", { class: "mmc-plate-scan" }));
      }
      box.addEventListener("pointerdown", (event) => down(event, null));
      return box;
    };

    const tool = (label, onclick, props = {}, children = []) => el("button", {
      type: "button", class: "mmc-pill mmc-plate-tool", text: label, onclick, ...props,
    }, children);
    const group = (label, buttons) => el("div", { class: "mmc-plate-format-group",
      role: "group", "aria-label": label }, [
      el("span", { class: "mmc-plate-format-label", text: label }), ...buttons,
    ]);
    const directions = [false, true].map((tall) => tool(t(tall ? "Tall" : "Wide"), () => {
      if (orientationOf(draft.format) !== tall) setFormat(shapeOf(draft.format), tall, outputEdge());
    }));
    const shapeLabels = PLATE_SHAPES.map(() => el("span"));
    const shapes = PLATE_SHAPES.map(([, shape], index) => tool(null, () => {
      setFormat(shape, orientationOf(draft.format), outputEdge());
    }, {}, [shapeLabels[index]]));
    const defaultSize = tool(t("Opening size"), () => {
      if (draft.format !== this.openingSheetFormat) change(() => { draft.format = this.openingSheetFormat; });
    }, { title: t("Restore the sheet’s opening size") });
    const resolutions = PLATE_EDGES.map((edge) => tool((edge / 1024) + "K", () => {
      setFormat(shapeOf(draft.format), orientationOf(draft.format), edge);
    }, { title: t("{pixels} px on the long edge", { pixels: edge }) }));
    const formatBar = el("div", { class: "mmc-plate-format" }, [
      group(t("Aspect Ratio"), [...directions, ...shapes]),
      group(t("Resolution"), [defaultSize, ...resolutions]),
    ]);

    const pickedAsset = () => draft.order.find((asset) => asset.path === picked);
    const which = el("span", { class: "mmc-plate-which" });
    const cutButton = tool(t("Cut out"), () => {
      const asset = pickedAsset();
      if (asset) change(() => draft.cuts.set(asset.path, !cut(asset)));
    }, { "aria-label": t("Cut out") });
    const subjectButton = tool(t("Edit…"), async () => {
      const asset = pickedAsset();
      if (!asset || saving || editing) return;
      editing = true;
      renderTools();
      try {
        const { width, height } = dimensions();
        const got = await openPicture({
          path: asset.path, kind: "image", crop: draft.crops.get(asset.path) ?? null,
          aspect: { ratio: width / height, label: width + " × " + height },
          cutout: { plate: this.plate, cut: cut(asset), points: draft.points.get(asset.path) ?? [] },
        });
        if (got && JSON.stringify([got.crop, got.cut, got.points]) !== JSON.stringify(
          [draft.crops.get(asset.path) ?? null, cut(asset), draft.points.get(asset.path) ?? []])) {
          change(() => {
            draft.crops.set(asset.path, got.crop ?? null);
            draft.cuts.set(asset.path, got.cut);
            if (got.points.length) draft.points.set(asset.path, got.points);
            else draft.points.delete(asset.path);
          });
        }
      } catch (error) {
        buildError = error.message;
      } finally {
        editing = false;
        render();
      }
    }, { title: t("Crop this panel to the part that is the reference, turn or mirror it, "
                    + "and choose the subject the scissors cut out") });
    const autoButton = tool(t("Auto-arrange"), () => change(() => draft.rects.clear()),
      { title: t("Put every panel back in its grid cell") });
    const undoButton = tool(t("Undo"), () => travel(undo, redo));
    const redoButton = tool(t("Redo"), () => travel(redo, undo));
    const retryButton = tool(t("Retry"), () => {
      for (const [path, preview] of previews) if (preview.error) previews.delete(path);
      schedule();
    });
    const tools = el("div", { class: "mmc-plate-tools" },
                     [which, cutButton, subjectButton, autoButton, undoButton, redoButton, retryButton]);
    const caliper = el("div", { class: "mmc-plate-caliper" });
    const say = el("div", { class: "mmc-plate-say", role: "status" });
    const strip = el("div", { class: "mmc-plate-strip" });
    const okButton = el("button", { class: "mmc-add", onclick: () => finish() });
    const cancelButton = tool(t("Cancel"), () => shut());

    const cell = (asset, index) => {
      const on = cut(asset);
      const box = el("div", {
        class: "mmc-pl-cell" + (on ? " cut" : "") + (asset.path === picked ? " picked" : ""),
        "data-path": asset.path,
        title: t("{name} — drag to rearrange, click to select", { name: asset.name }),
        onclick: () => { if (!saving) { picked = asset.path; render(); } },
      }, [
        el("img", { class: "mmc-pl-thumb", src: srcOf(asset), alt: asset.name, draggable: "false" }),
        el("span", { class: "mmc-pl-no", text: String(index + 1) }),
        el("button", {
          class: "mmc-pl-cut" + (on ? " on" : ""), "aria-pressed": on, "aria-label": t("Cut out"),
          title: t(on ? "Keep the background" : "Cut out"), disabled: saving,
          onclick: (event) => {
            event.stopPropagation();
            change(() => draft.cuts.set(asset.path, !on));
          },
        }, [icon("scissors", 12)]),
        el("button", {
          class: "mmc-pl-x", text: "✕", disabled: saving,
          title: t("Take {name} off the sheet", { name: asset.name }),
          onclick: (event) => {
            event.stopPropagation();
            change(() => { draft.order = draft.order.filter((panel) => panel.path !== asset.path); });
          },
        }),
      ]);
      box.draggable = !saving;
      box.addEventListener("dragstart", (event) => {
        drag = index;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", "");
      });
      box.addEventListener("dragover", (event) => {
        event.preventDefault();
        if (drag !== null) event.dataTransfer.dropEffect = "move";
      });
      box.addEventListener("drop", (event) => {
        if (drag === null) return;
        event.preventDefault();
        event.stopPropagation();
        const from = drag;
        drag = null;
        if (from !== index) change(() => {
          const [moved] = draft.order.splice(from, 1);
          draft.order.splice(index, 0, moved);
        });
        else render();
      });
      box.addEventListener("dragend", () => { drag = null; render(); });
      return box;
    };

    const renderTools = () => {
      const asset = pickedAsset();
      const on = Boolean(asset && cut(asset));
      const blocked = saving || editing;
      which.textContent = asset ? t("Panel {n}", { n: draft.order.indexOf(asset) + 1 }) : "";
      cutButton.textContent = t(on ? "Keep the background" : "Cut out");
      cutButton.setAttribute("aria-pressed", String(on));
      cutButton.disabled = subjectButton.disabled = !asset || blocked;
      autoButton.disabled = !draft.rects.size || blocked;
      undoButton.disabled = !undo.length || blocked;
      redoButton.disabled = !redo.length || blocked;
      retryButton.style.display = [...previews.values()].some((preview) => preview.error) ? "" : "none";
      retryButton.disabled = blocked;
    };
    const renderFormat = (width, height) => {
      const tall = orientationOf(draft.format);
      const edge = Math.max(width, height), short = Math.min(width, height);
      directions.forEach((button, i) => button.setAttribute("aria-pressed", String(Boolean(i) === tall)));
      PLATE_SHAPES.forEach(([label, ratio], i) => {
        const wanted = tall ? label.split(":").reverse().join(":") : label;
        if (shapeLabels[i].textContent !== wanted) {
          shapeLabels[i].textContent = wanted;
          shapes[i].replaceChildren(aspectGlyph(tall ? 1 / ratio : ratio, 14), shapeLabels[i]);
        }
        shapes[i].setAttribute("aria-pressed", String(Math.abs(edge / ratio - short) < 1));
      });
      defaultSize.setAttribute("aria-pressed", String(draft.format === this.openingSheetFormat
        && !PLATE_EDGES.includes(edge)));
      resolutions.forEach((button, i) => button.setAttribute("aria-pressed", String(edge === PLATE_EDGES[i])));
      for (const button of [...directions, ...shapes, defaultSize, ...resolutions]) button.disabled = saving;
    };
    const render = () => {
      if (closed || moving || drag !== null) return;
      const { width, height } = dimensions();
      stage.style.aspectRatio = width + " / " + height;
      stage.style.setProperty("--mmc-plate-ratio", width / height);
      stage.replaceChildren(...draft.order.map(panelEl));
      renderFormat(width, height);

      const parts = [t("{count} panels", { count: draft.order.length }), width + " × " + height];
      const cutCount = draft.order.filter(cut).length;
      if (cutCount) parts.push(t("{count} cut out", { count: cutCount }));
      if (draft.order.some((asset) => draft.rects.has(asset.path))) parts.push(t("arranged by hand"));
      caliper.textContent = parts.join("  ·  ");

      const failure = buildError || [...previews.values()].find((preview) => preview.error)?.error;
      say.textContent = failure ? localizeDiagnostic(failure) : "";
      say.classList.toggle("bad", Boolean(failure));
      say.style.display = failure ? "" : "none";
      renderTools();
      strip.replaceChildren(...draft.order.map(cell));
      okButton.textContent = saving
        ? (this.queuedPlate && queueState().remaining > 1 ? t("Waiting for the render…") : t("Laying it out…"))
        : this.sheetFamily() ? t("Add sheet") : t("Use this sheet");
      okButton.disabled = !draft.order.length || saving || editing;
      cancelButton.disabled = saving && !this.queuedPlate;
    };

    const commitDraft = (keepPreviews = false) => {
      const placed = new Set(draft.order.map((asset) => asset.path));
      for (const { path } of initialOrder) {
        if (!placed.has(path)) this.rects.delete(path);
      }
      for (const asset of draft.order) {
        const { path } = asset;
        this.cuts.set(path, cut(asset));
        for (const [live, edited] of [[this.rects, draft.rects], [this.points, draft.points]]) {
          if (edited.has(path)) live.set(path, edited.get(path));
          else live.delete(path);
        }
        this.settings.set(path, { ...this.settings.get(path), crop: draft.crops.get(path) });
        const preview = previews.get(path);
        if (keepPreviews && preview?.url) {
          const prior = this.cutUrls.get(path)?.url;
          if (prior) URL.revokeObjectURL(prior);
          this.cutUrls.set(path, preview);
          previews.delete(path);
        }
      }
      if (this.sheetFamily()) {
        this.selected = this.selected.filter((asset) => asset.kind !== "image" || placed.has(asset.path));
      }
    };
    const finish = async () => {
      if (saving || editing || !draft.order.length) return;
      const needed = draft.order.length > 1
        || draft.order.some((asset) => draft.format || cut(asset) || draft.rects.has(asset.path));
      // A cutout made from the picker alone keeps its native size. Inside the
      // sheet editor, the displayed canvas is the output even for one panel.
      const format = draft.format ?? (needed && draft.order.length === 1 && baseEdge <= PLATE_EDGES.at(-1)
        ? { ...dimensions(), edge: baseEdge, shape: baseShape, tall: baseHeight > baseWidth } : null);
      if (this.sheetFamily()) {
        if (!needed) {
          commitDraft();
          shut(true);
          this.close([this.referencePick(draft.order[0], false)]);
          return;
        }
        saving = true;
        buildError = "";
        render();
        try {
          const built = await this.buildPlate({ ...this.sheetSpec(format), panels: draft.order.map(payload) });
          if (closed || this.closed) return;
          commitDraft();
          shut(true);
          this.close([this.sheetAnswer(built, draft.order)]);
        } catch (error) {
          if (closed || this.closed) return;
          saving = false;
          buildError = error.message;
          schedule();
        }
        return;
      }

      const before = this.sheet;
      commitDraft(true);
      this.sheet = needed ? draft.order.map((asset) => asset.path) : [];
      this.sheetFormat = format;
      shut(true);
      this.refreshSheetCells([...new Set([...before, ...draft.crops.keys()])]);
      this.renderFoot();
    };

    const sheetEl = el("div", { class: "mmc-plate-edit" }, [
      el("div", { class: "mmc-plate-title", text: t("Combine into one sheet") }),
      formatBar,
      el("div", { class: "mmc-plate-stage-wrap" }, [stage]),
      say, tools, caliper, strip,
      el("div", { class: "mmc-plate-foot" }, [cancelButton, okButton]),
    ]);
    const overlay = el("div", {
      class: "mmc-overlay mmc-plate-overlay",
      onpointerdown: (event) => { if (event.target === overlay) shut(); },
      ondragover: (event) => event.preventDefault(),
      ondrop: (event) => { event.preventDefault(); event.stopPropagation(); },
    }, [sheetEl]);
    const remove = mountOverlay(overlay, () => shut());
    this.repaintSheet = render;
    const shut = (confirmed = false) => {
      if (closed || (!confirmed && (editing || (saving && !this.queuedPlate)))) return;
      if (!confirmed && this.queuedPlate) {
        dropQueued(this.queuedPlate);
        this.plateBuild = null;
        this.queuedPlate = null;
      }
      closed = true;
      this.repaintSheet = null;
      this.closeSheet = null;
      clearTimeout(fetchTimer);
      for (const preview of previews.values()) if (preview.url) URL.revokeObjectURL(preview.url);
      previews.clear();
      remove();
    };
    this.closeSheet = () => shut(true);
    schedule();
  }

  toggle(asset) {
    if (this.options.viewOnly || (this.options.forceAudioTrack && !this.tabAllows(asset))) return;
    this.pickAnchor = asset.path;
    const at = this.selected.findIndex((a) => a.path === asset.path);
    if (at >= 0) this.selected.splice(at, 1);
    else if (this.options.single) this.selected = [asset];
    else if (this.room(this.targetKind(asset))) this.selected.push(asset);
    else return;  // at capacity: the counter already says why
    // Deselecting a paired picture takes it off the sheet too — the sheet is
    // made of selected pictures — and the badges behind it renumber.
    if (at >= 0 && this.sheet.includes(asset.path)) {
      this.sheet = this.sheet.filter((path) => path !== asset.path);
      this.rects.delete(asset.path);
      if (!this.sheet.length) this.sheetFormat = this.openingSheetFormat;
      this.refreshSheetCells([asset.path, ...this.sheet]);
    }
    this.syncSelected();
    this.renderFoot();
  }

  renderFoot() {
    clearTimeout(this.warnTimer);
    // viewOnly has nothing to commit, but organizing still needs its buttons.
    this.foot.style.display = this.options.viewOnly && !this.organize ? "none" : "";

    if (this.organize) {
      this.foot.classList.remove("mmc-reference-foot");
      this.slots.classList.remove("full");
      this.slots.textContent = this.marked.length
        ? t("{count} marked", { count: this.marked.length })
        : t("Click to mark, shift-click for a run");
      this.deleteButton = el("button", {
        class: "mmc-del", text: t("Delete"), disabled: !this.marked.length,
        onclick: () => this.confirmDelete(),
      });
      // Mark everything in sight — what makes clearing a shelf of hundreds of
      // stale files (a `_plates` folder full of old sheets, say) one press
      // instead of hundreds.
      const inView = this.visible();
      const allMarked = inView.length
        && inView.every((asset) => this.marked.includes(asset.path));
      this.foot.replaceChildren(...[
        this.slots,
        el("button", {
          class: "mmc-ghost", disabled: !inView.length,
          text: allMarked ? t("Unmark all") : t("Mark all"),
          onclick: () => {
            this.marked = allMarked ? []
              : [...new Set([...this.marked, ...inView.map((asset) => asset.path)])];
            this.renderGrid();
            this.renderFoot();
          },
        }),
        this.externalFolder || this.organizeProjectId ? null : el("button", {
          class: "mmc-ghost", text: t("Move to…"), disabled: !this.marked.length,
          onclick: () => this.moveMenu(),
        }),
        // One zip of the marked set, so a shelf of keepers comes off a remote
        // box in one press rather than a click per file.
        this.organizeProjectId ? null : el("button", {
          class: "mmc-ghost", text: t("Download {count}", { count: this.marked.length }),
          disabled: !this.marked.length,
          onclick: () => download(this.marked, { name: this.here().split("/").pop() || undefined }),
        }),
        this.deleteButton,
        el("button", { class: "mmc-add", text: t("Done"), onclick: () => this.setOrganize(false) }),
      ].filter(Boolean));
      return;
    }

    this.deleteButton = null;
    const panels = this.sheetFamily() ? [] : this.sheetPanels();
    // Named after what pressing it produces. On a sheet family the whole image
    // selection is one sheet — that is the family's grammar, not a choice — so
    // the button says so, and pressing it goes through the sheet editor where
    // the composite is looked at before it lands.
    this.addButton = el("button", {
      class: "mmc-add",
      text: this.sheetFamily() && this.selectedImages().length > 1 ? t("Add sheet") : t("Add"),
      title: this.externalFolder
        ? t("Selected files are copied into ComfyUI for use. The original files are unchanged.") : "",
      onclick: () => this.commit(),
    });
    const row = [
      this.slots,
      el("button", { class: "mmc-ghost", text: t("Cancel"), onclick: () => this.close(null) }),
      this.addButton,
    ];
    const referenceBatch = this.referenceBatch();
    if (referenceBatch) row.splice(1, 0, referenceBatch);
    // Combine: lay the selected pictures out as one sheet, which then attaches
    // as a single reference and stays paired until it is taken off the piece.
    // Only where that is a choice — a sheet family has no button because its
    // selection is the sheet already. Cutting is not why anybody comes here
    // any more: the scissors live on the cells.
    if (this.sheetsPossible() && !this.sheetFamily()) {
      const joinable = new Set([...panels.map((a) => a.path),
                               ...this.selectedImages().map((a) => a.path)]).size;
      row.splice(row.length - 1, 0, el("button", {
        class: "mmc-ghost mmc-connect",
        text: panels.length ? t("Edit sheet…") : t("Combine…"),
        title: t("Lay the selected pictures out as one sheet — arrange them on the shot's "
               + "canvas and attach the result as a single reference."),
        disabled: !(panels.length || joinable >= 2),
        onclick: () => this.openSheet(),
      }));
    }
    this.foot.classList.toggle("mmc-reference-foot", Boolean(referenceBatch));
    this.foot.replaceChildren(...row);
    if (this.options.single) {
      this.slots.textContent = this.selected.length ? t("1 selected") : t("Pick one");
      this.slots.classList.remove("full");
    } else if (!this.options.capacity) {
      // Nothing to fill, so nothing is reported as filling it: a caller with no
      // buckets gets a count. "0 / ∞ slots filled" would be a control pretending
      // to be a limit.
      this.slots.textContent = this.selected.length
        ? t("{count} selected", { count: this.selected.length })
        : t("Pick as many as you like");
      this.slots.classList.remove("full");
    } else {
      // The renders tab has no bucket of its own — a picked render is a video
      // and counts where a video counts.
      // Unless the opener only takes pictures: a pre-stage's renders tab is
      // counted in stills, the one kind it can attach.
      const bucket = this.options.forceAudioTrack ? "audio"
        : this.kind === "renders" ? (this.options.rendersBucket ?? "video")
        : this.kind === "refmods" ? "image" : this.kind;
      const { used, max } = this.options.capacity(bucket);
      const filled = used + this.claimed(bucket);
      // A clip taken for its sound alone is not in this tab's bucket, so it is
      // reported against the one it does land in rather than silently omitted.
      const elsewhere = this.selected.length - this.claimed(bucket);
      const audio = this.options.capacity("audio");
      this.slots.textContent = t("{filled} / {max} slots filled", { filled, max })
        + (elsewhere ? t(" · {used} / {max} audio", { used: audio.used + this.claimed("audio"), max: audio.max }) : "");
      this.slots.classList.toggle("full", filled >= max);
    }
    // The group is one of the slots, and the counter says which.
    if (panels.length > 1) {
      this.slots.textContent += t(" · sheet of {count}", { count: panels.length });
    }
    // A cut sheet is a matte per panel and takes its turn on the queue; while
    // that turn is somebody's render, the greyed Add says what it is waiting
    // on rather than just being grey (#89). Cancel still works, and it takes
    // the waiting job off the queue with it.
    if (this.committing && this.queuedPlate && queueState().remaining > 1) {
      this.slots.textContent = t("Waiting for the render…");
    }
    this.addButton.disabled = this.selected.length === 0 || this.committing;
  }

  /** `api.buildPlate`, remembering the queue entry while there is one, so a
   *  picker closed mid-wait can drop it. An uncut sheet never queues — the
   *  route answers it inside the request — and never lands here. */
  async buildPlate(body) {
    const owner = {};
    this.plateBuild = owner;
    let unwatch = null;
    try {
      return await buildPlate(body, {
        onQueued: (promptId) => {
          if (this.closed || this.plateBuild !== owner) { dropQueued(promptId); return; }
          this.queuedPlate = promptId;
          // The label follows the queue: "waiting" while a render is ahead,
          // "laying it out" once the sheet's own turn comes.
          unwatch = watchQueue(() => { this.renderFoot(); this.repaintSheet?.(); });
        },
      });
    } finally {
      unwatch?.();
      if (this.plateBuild === owner) {
        this.plateBuild = null;
        this.queuedPlate = null;
      }
    }
  }

  pickFile() {
    if (this.closed || !this.projectIsCurrent()) return;
    const input = el("input", { type: "file", accept: ACCEPT[this.kind], multiple: !this.options.single });
    input.style.display = "none";
    input.addEventListener("change", async () => {
      const files = Array.from(input.files || []);
      input.remove();
      if (!files.length) return;
      this.uploadButton.disabled = true;
      this.uploadButton.textContent = t("Uploading…");
      // An upload lands on the shelf being looked at — that is what makes a
      // shelf a place rather than a filter.
      const into = this.shelf === "all" || this.shelf === "fav" ? "" : this.shelf;
      try {
        const added = [];
        // A .safetensors on the RefMod tab goes to models/refmods, read as a
        // mod on the way in; the row comes back and the tab is re-read.
        if (this.kind === "refmods") {
          // A RefMod is a character: the file lands, and a cast member named
          // after it is filed in the library at the same time, so it is in
          // the roster the next "From the library" opens on.
          for (const file of files) {
            const mod = await uploadRefMod(file, into);
            added.push(mod);
            await memberFromMod(mod).catch(() => {});
          }
          this.uploadButton.textContent = this.uploadLabel();
          await this.load({ force: true });
          return;
        }
        const owner = this.options.projectOwner;
        const expectedProject = owner?.session?.current?.id;
        const project = owner ? await owner.ensureProjectForMedia() : null;
        if (this.closed || !this.projectIsCurrent()) return;
        if (expectedProject && project !== expectedProject) throw new Error(t("The active project changed."));
        if (project) this.boundProjectId = project;
        for (const file of files) {
          if (this.closed || !this.projectIsCurrent()) return;
          added.push(project ? await uploadProjectFile(project, file) : await upload(file, into));
        }
        if (project && (owner.disposed || owner.session.current?.id !== project)) throw new Error(t("The active project changed."));
        // "Uploading…" stops when the uploading does. It used to stay up for the
        // re-listing that followed, so a finished upload read as a stuck one and
        // got reported as one (#4).
        this.uploadButton.textContent = this.uploadLabel();
        // Each row came back complete, so the grid redraws from what is already
        // known. A file neither the browser nor core can classify has no kind to
        // draw a cell with, and that one case reads the folder properly.
        if (added.every((asset) => asset.kind)) this.absorb(added);
        else await this.load({ force: true });
      } catch (error) {
        this.grid.replaceChildren(el("div", { class: "mmc-empty", text: t("Upload failed: {error}", { error: localizeDiagnostic(error) }) }));
      } finally {
        this.uploadButton.disabled = false;
        this.uploadButton.textContent = this.uploadLabel();
      }
    });
    document.body.appendChild(input);
    input.click();
  }

  async commit() {
    if (!this.selected.length || this.committing || this.closed || !this.projectIsCurrent()) return;
    if (this.options.forceAudioTrack && this.selected.some((asset) => asset.kind === "video")) {
      const selected = [...this.selected];
      const videos = selected.filter((asset) => asset.kind === "video");
      this.committing = true;
      this.renderFoot();
      const tracks = await Promise.all(videos.map((asset) => probeAudio(asset.path)));
      this.committing = false;
      if (this.closed) return;
      this.renderFoot();
      if (selected.length !== this.selected.length || selected.some((asset, i) => asset !== this.selected[i])) return;
      const silent = videos[tracks.indexOf(false)];
      if (silent) {
        this.warn(`${silent.name} — ${t("This clip has no audio track.")}`);
        return;
      }
    }
    if (this.options.projectOwner || this.selected.some((asset) => asset.path.startsWith("external:"))) {
      const selected = [...this.selected];
      this.committing = true;
      this.renderFoot();
      let failure;
      try {
        if (!await this.materializeRows(selected)) return;
      } catch (error) {
        failure = error;
      } finally {
        this.committing = false;
        if (!this.closed) this.renderFoot();
      }
      if (failure) { if (!this.closed) this.warn(failure.message); return; }
      if (this.closed) return;
      if (this.options.forceAudioTrack
          && (selected.length !== this.selected.length || selected.some((asset, i) => asset !== this.selected[i]))) return;
    }
    // On a sheet family the image selection *is* the sheet, and a *layout* is
    // confirmed by being looked at: two or more pictures still leave through
    // the editor. A lone cut picture no longer does — its cell has been
    // showing the cutout since the scissors were pressed, so there is nothing
    // left for the editor to reveal.
    if (this.sheetFamily() && this.selectedImages().length > 1) {
      this.openSheet();
      return;
    }
    const sheetPanels = this.sheetFamily() ? [] : this.sheetPanels();
    const panels = this.sheetNeeded(sheetPanels, this.sheetFormat) ? sheetPanels : [];
    const grouped = new Set(panels.map((asset) => asset.path));
    const loose = this.selected.filter((asset) => !grouped.has(asset.path));
    // A loose picture the scissors touched closes as a plate of one — the cut
    // baked exactly once, here, the way a sheet's is on Accept. The rest
    // attach as themselves.
    const cut = loose.filter((asset) => this.chipPossible(asset) && this.sheetNeeded([asset]));
    const plain = loose.filter((asset) => !cut.includes(asset))
      .map((asset) => this.referencePick(asset, false));
    if (!cut.length && !panels.length) {
      this.close(plain);
      return;
    }
    // Each group closes as one thing, because it is one thing: the file the
    // server wrote, and the pictures it was laid out from — `Editor.attachAssets`
    // turns each into one reference. Usually the file exists already (the
    // sheet editor or the chip's preview built its panels), so these awaits
    // are mostly stats; they are awaited anyway because the selection may have
    // changed since — a panel deselected from the grid.
    this.committing = true;
    this.renderFoot();
    try {
      const answers = [];
      if (panels.length) {
        const built = await this.buildPlate({ ...this.sheetSpec(this.sheetFormat),
          panels: panels.map((asset) => this.panelPayload(asset)) });
        if (this.closed) return;
        answers.push(this.sheetAnswer(built, panels));
      }
      for (const asset of cut) {
        const built = await this.buildPlate({ ...this.plate,
          panels: [this.panelPayload(asset)] });
        if (this.closed) return;
        answers.push(this.sheetAnswer(built, [asset]));
      }
      this.close([...answers, ...plain]);
    } catch (error) {
      this.committing = false;
      this.renderFoot();
      this.warn(error.message);
    }
  }

  close(result) {
    if (this.closed) return;
    this.rememberPicked();
    this.closed = true;
    this.removeController?.abort();
    this.closeFolderFavorites?.();
    this.folderPreviews?.dispose();
    this.closeSheet?.();
    this.hideFileInfo();
    ++this.listingSequence;
    clearTimeout(this.warnTimer);
    // Cancel while a cut sheet waits behind a render: the job would otherwise
    // run for nobody and write a plate nothing attaches.
    if (this.queuedPlate !== null) dropQueued(this.queuedPlate);
    for (const held of this.cutUrls.values()) {
      if (held.url) URL.revokeObjectURL(held.url);
    }
    this.cutUrls.clear();
    this.observer?.disconnect();
    this.folderSplitObserver?.disconnect();
    this.favoriteResizeObserver?.disconnect();
    this.endFolderResize();
    this.unmount();
    this.resolve(result);
  }
}
