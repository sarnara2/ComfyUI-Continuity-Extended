import { t } from "./i18n.js";
import * as S from "./state.js";

export function planSelectedCardRenders(piece, cardIds, missing = new Set()) {
  const passes = S.passes(piece);
  const byIndex = new Map();
  for (const pass of passes) {
    for (let i = pass.start; i < pass.end; i++) byIndex.set(i, pass);
  }
  const cardIndices = new Map(piece.segments.map((card, index) => [card.card_id, index]));
  const authored = JSON.parse(S.serializeTimelineForGeneration(piece));
  const jobs = [];
  for (const id of new Set(cardIds)) {
    const pass = byIndex.get(cardIndices.get(id));
    if (!pass || !S.passShot(pass)) continue;
    const job = { generate: new Set(), keep: new Set(), fixed: new Set(), clips: new Set() };
    const addSource = (index, { fixed = false, optional = false, filename = null } = {}) => {
      const donor = byIndex.get(index);
      const head = donor?.segments[0];
      const file = S.isClip(head) ? head.filename : S.takeOn(head)?.filename;
      if (file && !missing.has(file) && (!filename || filename === file)) {
        (S.isClip(head) ? job.clips : job.keep).add(donor.start);
        if (fixed && !S.isClip(head)) job.fixed.add(donor.start);
      } else if (!head || fixed || S.isClip(head) || S.isHeld(head)) {
        if (!optional) {
          throw new Error(t("A required take on card {number} is missing or locked.", { number: (donor?.start ?? index) + 1 }));
        }
      } else if (!optional) addPass(donor);
    };
    const addPass = ({ start, end, segments: [head] }) => {
      if (job.generate.has(start)) return;
      job.generate.add(start);
      if (start && (S.continues(head) || S.continuesAudio(head))) {
        addSource(S.continueSource(head, start) - 1);
      }
      if (start && S.continues(head) && head.seam_handoff === "clown" && head.seam_clown_source) {
        const source = head.seam_clown_source;
        const sourceIndex = source === S.CLOWN_PREVIOUS ? start - 1 : cardIndices.get(source);
        if (sourceIndex === undefined || sourceIndex >= start) {
          throw new Error(t("Card {number} has an invalid motion source.", { number: start + 1 }));
        }
        addSource(sourceIndex);
      }
      const pin = S.cleanSeamPin(head.seam_pin);
      for (const source of [pin?.left, pin?.right]) {
        if (source) addSource(cardIndices.get(source.card_id) ?? start, { fixed: true, filename: source.filename });
      }
      const useExisting = S.storyboardPolicy(piece) === "all" && S.storyboardCards(head, start) === null;
      for (const index of S.storyboardIndices(piece, start)) addSource(index, { optional: useExisting });
      const next = piece.segments[end];
      if (S.isClip(next) && (S.continues(next) || S.continuesAudio(next))) addSource(end);
    };
    addPass(pass);

    // A shared unfinished predecessor must generate once in the same queue
    // item. Independent items keep the order in which the user selected them.
    const shared = jobs.filter(other => [...other.generate].some(index => job.generate.has(index)));
    if (shared.length) {
      const at = jobs.indexOf(shared[0]);
      for (const other of shared) {
        for (const key of ["generate", "keep", "fixed", "clips"]) {
          for (const index of other[key]) job[key].add(index);
        }
        jobs.splice(jobs.indexOf(other), 1);
      }
      jobs.splice(at, 0, job);
    } else jobs.push(job);
  }

  return jobs.map(job => {
    const data = structuredClone(authored);
    for (const { start, end, segments: [head] } of passes) {
      if (S.isClip(head)) continue;
      if (job.fixed.has(start) && job.generate.has(start)) {
        throw new Error(t("Card {number} is also a fixed clip source. Queue its render separately.", { number: start + 1 }));
      }
      for (const card of data.segments.slice(start, end)) {
        if (job.generate.has(start)) delete card.hold;
        else {
          card.hold = true;
          if (!job.keep.has(start)) delete card.take;
        }
      }
    }
    data.selected_render = true;
    data.selected_render_clips = [...job.clips].map(index => data.segments[index].card_id);
    data.retain_adopted_takes = true;
    return data;
  });
}
