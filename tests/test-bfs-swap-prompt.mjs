import assert from "node:assert/strict";
import { SWAP_FIELDS, composeObjectSwapPrompt, composeSwapPrompt, newSwapRow, normalizeSwapRows, swapLabel } from "../web/creator/bfs-swap-prompt.js";
import { initializeBfsSwapPrompt, resolvePendingBfsTarget, syncBfsGuidePrompt, writeBfsSwapPrompt } from "../web/creator/bfs-swap-card.js";

const tag = "@subject";
const render = row => composeSwapPrompt([{ tag, ...row }]);
const english = row => {
  const { text, issues } = render(row);
  assert.deepEqual(issues, []);
  return text;
};
const codes = rows => composeSwapPrompt(rows).issues.map(issue => issue.code);
const neutral = "Replace the person in the guide video with @subject. Keep the original movement, expressions, camera framing, and background.";
assert.equal(english({}), neutral);
assert.equal(english({person:"person"}), neutral);
assert.deepEqual(render({}).descriptions, ["the person"]);
assert.match(english({person:"man"}), /identify the man\./);
assert.match(english({person:"woman"}), /identify the woman\./);
assert.match(english({role:"main"}), /identify the main character\./);
const legacy = neutral.replace("the person", "the main person");
const legacyCard = () => ({prompt:legacy, bfs_swap_preset:{rows:[{tag}], block:legacy, pending:true}});
const tagged = Object.assign(legacyCard(), {aligned_guide:{enabled:true,asset:{handle:"ref-12"}}});
initializeBfsSwapPrompt(tagged, [{tag:"@actor"}]);
assert.equal(tagged.prompt, legacy.replace("the guide video","@ref-12").replace(tag,"@actor"));
assert.equal(tagged.bfs_swap_preset.block, tagged.prompt);
assert.deepEqual(tagged.bfs_swap_preset.rows, [{tag:"@actor"}]);
const prop = {source:"a cup",replacement:"a vase"};
assert.match(composeObjectSwapPrompt([prop],{medium:"video",guideTag:"@ref-9"}).text,/In @ref-9, replace/);
assert.doesNotMatch(composeObjectSwapPrompt([prop],{medium:"image",guideTag:"@ref-9"}).text,/@ref-9/);
assert.equal(composeSwapPrompt([{tag:"@ref-12"}],{guideTag:"@ref-12"}).text,"");
const authored = writeBfsSwapPrompt(tagged, [{person:"woman",x:"left",tag:"@actor"}]);
assert.match(authored,/At the start of @ref-12, identify/);
assert.match(authored,/Replace that person with @actor/);
tagged.aligned_guide.asset.handle = "ref-3";
tagged.prompt = "My prologue. " + authored + " My ending.";
const rebound = "My prologue. " + authored.replace("@ref-12","@ref-3") + " My ending.";
syncBfsGuidePrompt(tagged, "@ref-12");
assert.equal(tagged.prompt, rebound);
syncBfsGuidePrompt(tagged, "@ref-12");
assert.equal(tagged.prompt, rebound);
for (const text of ["", authored.replace("woman", "woman wearing sunglasses"), '"' + authored + '"']) {
  const changed = {...tagged, prompt:text, bfs_swap_preset:{rows:[{tag:"@actor"}],block:authored}};
  syncBfsGuidePrompt(changed, "@ref-12");
  assert.equal(changed.prompt, text);
}
for (const next of [tag, "@ref-3"]) {
  const card = legacyCard();
  initializeBfsSwapPrompt(card, []);
  assert.equal(card.prompt, legacy);
  resolvePendingBfsTarget(card, [{tag:next}]);
  assert.equal(card.prompt, legacy.replace(tag,next));
  assert.equal(card.bfs_swap_preset.block, card.prompt);
  assert.deepEqual(card.bfs_swap_preset.rows, [{tag:next}]);
  assert.equal(writeBfsSwapPrompt(card, [{tag:next}]), neutral.replace(tag,next));
}
for (const edited of ["User's person description.", ""]) {
  const card = {...legacyCard(), prompt:edited};
  resolvePendingBfsTarget(card, [{tag:"@ref-3"}]);
  assert.equal(card.prompt, edited);
  assert.equal(card.bfs_swap_preset.pending, undefined);
}
assert.deepEqual(newSwapRow(), {tag});
assert.equal(english({role:"student", age:"adult", person:"woman"}).includes("the adult woman who is a student"), true);
assert.match(english({x:"slightLeft",y:"slightDown",hairColor:"yellow",hairColor2:"orange",hairLength:"short",person:"woman"}), /the woman with short yellow or orange hair who is just below and to the left of center/);
assert.match(english({x:"farRight",y:"top"}), /near the upper right corner/);
assert.match(english({x:"center",y:"center"}), /in the center of the frame/);
assert.match(english({order:"left2"}), /second from the left/);
assert.doesNotMatch(english({order:"left2"}), /left side|left of center/);
assert.match(english({hairColor:"yellow",hairColor2:"orange",colorMode:"blend"}), /hair showing both yellow and orange/);
assert.match(english({hairColor:"yellow",custom:{hairColor2:"copper orange"}}), /matches either “yellow” or “copper orange”/);
assert.match(english({hairColor:"yellow",custom:{hairColor2:"copper orange"},colorMode:"blend"}), /both “yellow” and “copper orange”/);
assert.match(english({hairTexture:"perm",hairStyle:"ponytail",hairLength:"short",hairColor:"brown"}), /short permed brown hair tied in a ponytail/);
assert.match(english({hairStyle:"fringe"}), /with bangs/);
assert.match(english({hairStyle:"updo"}), /hair worn up/);
assert.match(english({hairStyle:"bun"}), /hair tied in a bun/);
assert.match(english({hairStyle:"braided"}), /(?:braided hair|hair (?:worn )?braided)/);
assert.doesNotMatch(english({hairStyle:"braided"}), /one braid|two braids|in braids/);
assert.match(english({role:"host",person:"woman"}), /the woman who is a host/);
assert.match(english({top:"tshirt", topSleeves:"short", outer:"jacket",outerMaterial:"leather",bottom:"jeans"}), /a short-sleeved T-shirt under a leather jacket, along with jeans/);
assert.match(english({top:"shirt"}), /wearing a shirt\./);
assert.match(english({top:"buttonUp"}), /wearing a button-up shirt\./);
assert.match(english({bottom:"trousers",bottomColor:"orange",bottomMaterial:"linen"}), /wearing orange linen trousers/);
assert.match(english({pose:"lying",support:"bed",action:"speaking"}), /is lying on a bed and speaking/);
assert.match(english({pose:"kneeling",support:"floor"}), /is kneeling on the floor/);
assert.match(english({pose:"leaning",support:"wall"}), /is leaning against a wall/);
assert.match(english({pose:"seated",support:"chair"}), /is sitting in a chair/);
assert.match(english({support:"wall",action:"speaking"}), /is near a wall and (?:is )?speaking/);
assert.match(english({pose:"leaning"}), /who is leaning\./);
assert.match(english({action:"turning"}), /who is looking back\./);
assert.match(english({pose:"lying",custom:{support:"a blue picnic blanket"}}), /a blue picnic blanket/);
assert.ok(codes([{tag,top:"tank",topSleeves:"long"}]).includes("incompatible-sleeves"));
assert.ok(codes([{tag,pose:"lying",action:"running"}]).includes("incompatible-motion"));

const vehicleRow = { tag, person:"woman", pose:"seated", support:"vehicle", depth:"front", action:"facing" };
const vehiclePrompt = "At the start of the guide video, identify the woman who is sitting inside a vehicle in the foreground and facing the camera. Replace that person with @subject throughout the shot. Keep the original movement, expressions, camera framing, and background. Leave everyone else unchanged.";
assert.equal(english(vehicleRow), vehiclePrompt);
assert.match(english({support:"vehicle",action:"facing"}), /is inside a vehicle and (?:is )?facing the camera/);
const supportMenu = SWAP_FIELDS.find(field => field.id === "support").options;
assert.match(supportMenu.find(option => option.id === "vehicle").label.ko, /안|내부/);
assert.match(supportMenu.find(option => option.id === "vehicleSide").label.ko, /옆/);
const poses = SWAP_FIELDS.find(field => field.id === "pose").options;
for (const pose of [undefined, ...poses.map(option => option.id)]) {
  const inside = english({pose, support:"vehicle"});
  assert.match(inside, /inside a vehicle/, pose);
  assert.doesNotMatch(inside, /beside|outside|against a vehicle|back seat|rear seat|passenger|driver|\b(?:car|bus|truck|seat)\b/i, pose);
  const beside = english({pose, support:"vehicleSide"});
  assert.match(beside, /beside a vehicle/, pose);
  assert.doesNotMatch(beside, /inside|against a vehicle/, pose);
}
const outsideRow = {...vehicleRow, support:"vehicleSide", tag:"@ref-2"};
for (const rows of [[vehicleRow, outsideRow], [outsideRow, vehicleRow]]) {
  const {text, issues} = composeSwapPrompt(rows);
  assert.deepEqual(issues, []);
  const lines = text.split("\n");
  rows.forEach((row, i) => {
    const ownLocation = row.support === "vehicle" ? "inside a vehicle" : "beside a vehicle";
    assert.ok(lines[i].includes(ownLocation));
    assert.deepEqual(lines[i].match(/@[\w-]+/g), [row.tag]);
  });
}

// Opening a card preserves its old text. Explicitly reapplying its saved recipe
// replaces only the generated block, including on the next reapply.
const legacyVehicleBlock = vehiclePrompt.replace("inside a vehicle", "beside a vehicle");
const frameBlock = block => "A handwritten introduction.\n\n" + block + "\n\nA handwritten final instruction.";
const vehicleCard = {
  prompt:frameBlock(legacyVehicleBlock),
  bfs_swap_preset:{rows:[vehicleRow], block:legacyVehicleBlock},
};
initializeBfsSwapPrompt(vehicleCard, [{tag}]);
assert.equal(vehicleCard.prompt, frameBlock(legacyVehicleBlock));
for (let pass = 0; pass < 2; pass++) {
  assert.equal(writeBfsSwapPrompt(vehicleCard, vehicleCard.bfs_swap_preset.rows), frameBlock(vehiclePrompt));
  assert.equal(vehicleCard.bfs_swap_preset.block, vehiclePrompt);
  assert.deepEqual(vehicleCard.bfs_swap_preset.rows, [vehicleRow]);
}

// Confirm every supported menu value can pair with every value in any other field.
// Conditions that could not describe one person at one instant are rejected explicitly.
let combinations = 0, conflicting = 0;
for (const [index, a] of SWAP_FIELDS.entries()) {
  for (const key of ["en","ko","ja","zh"]) {
    for (const item of [a, ...a.options]) assert.ok(item.label[key] && swapLabel(item, key + "-test") === item.label[key]);
  }
  assert.equal(new Set(a.options.map(option => option.id)).size, a.options.length);
  const custom = "unique clue " + a.id;
  const extra = a.id === "colorMode" ? {hairColor:"blue", hairColor2:"black"} : {};
  assert.ok(english({...extra, custom:{[a.id]:custom}}).includes(custom), a.id);
  for (const b of SWAP_FIELDS.slice(index + 1)) for (const av of ["", ...a.options.map(o => o.id)]) for (const bv of ["", ...b.options.map(o => o.id)]) {
    const sample = { [a.id]:av, [b.id]:bv };
    const {text, issues} = render(sample);
    combinations++;
    if (issues.length) {
      assert.ok(issues.every(issue => ["incompatible-sleeves","incompatible-motion"].includes(issue.code)), JSON.stringify(sample));
      assert.equal(text, "");
      conflicting++;
    } else {
      assert.deepEqual(text.match(/@[\w-]+/g), [tag]);
      assert.doesNotMatch(text, /undefined|null|\bnone\b|\b(?:the the|and and|is is|a an|with with)\b| {2}/i, JSON.stringify(sample));
      assert.ok(!/[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Han}]/u.test(text));
    }
  }
}

const examples = [
  {tag:"@subject",   person:"woman", hairColor:"orange", x:"slightLeft", custom:{role:"guide near the entrance"}},
  {tag:"@subject_2", person:"man", pose:"kneeling", support:"floor", custom:{role:"presenter near the window"}},
  {tag:"@ref-1", top:"polo", topColor:"blue", outer:"cardigan", bottom:"jeans", custom:{role:"visitor at the back"}},
  {tag:"@ref-2", pose:"lying", support:"sofa", role:"customer", custom:{role:"visitor near the exit"}},
];
for (const hair of [{}, {hairColor:"blue"}, {hairColor:"blue", hairColor2:"blue"}]) {
  assert.doesNotMatch(english({...hair, custom:{colorMode:"blue streaks"}}), /streaks/);
}
for (const medium of ["video","image","generic"]) {
  const options = {medium, allowDescription:true};
  const source = {person:"woman",pose:"seated",support:"vehicle"};
  const rows = [{...source, replacement:"the woman in the reference photo"}];
  const person = composeSwapPrompt(rows, options);
  assert.deepEqual(person.issues, []);
  assert.match(person.text, /sitting inside a vehicle/);
  assert.match(person.text, /Replace that person with the woman in the reference photo/);
  assert.deepEqual(person.text.match(/@subject/g), null);
  assert.equal(person.text.includes("guide video"), medium === "video");
  assert.equal(person.text.includes("throughout the shot"), medium === "video");
  assert.equal(person.text.includes("source image"), medium === "image");
  assert.deepEqual(composeSwapPrompt(rows).issues.map(i=>i.code), ["missing-tag"]);
  assert.deepEqual(composeSwapPrompt([{...rows[0],tag}], options).issues.map(i=>i.code), ["ambiguous-replacement"]);
  assert.deepEqual(composeSwapPrompt([{...source,replacement:"..."}], options).issues.map(i=>i.code), ["missing-replacement"]);
  assert.deepEqual(composeSwapPrompt([{...source,replacement:"a copy of @ref-1"}], options).issues.map(i=>i.code), ["invalid-replacement"]);
  const objects = [{source:"a mug",x:"left",replacement:"a water bottle"}, {source:"a mug",x:"right",tag:"@ref-2"}];
  const object = composeObjectSwapPrompt(objects, options);
  assert.deepEqual(object.issues, []);
  assert.match(object.text.split("\n")[0], /left.*a mug.*with a water bottle/);
  assert.match(object.text.split("\n")[1], /right.*a mug.*with @ref-2/);
  assert.deepEqual(composeObjectSwapPrompt([objects[0],{...objects[1],x:"left"}], options).issues.map(i=>i.code), ["ambiguous-source"]);
  assert.deepEqual(composeObjectSwapPrompt([{source:"@ref-1",tag}], options).issues.map(i=>i.code), ["source-tag"]);
}
let permutations = 0;
function ordered(prefix, remaining) {
  if (prefix.length) {
    const saved = JSON.stringify(prefix);
    const {text,issues,descriptions} = composeSwapPrompt(prefix);
    assert.deepEqual(issues, []);
    const tags = text.match(/@[\w-]+/g);
    assert.deepEqual(tags, prefix.map(e => e.tag));
    const lines = text.split("\n");
    for (const [i,owner] of prefix.entries()) {
      assert.ok(lines[i].includes(owner.custom.role));
      assert.ok(lines[i].includes("Replace that person with " + owner.tag + " throughout"));
      assert.deepEqual(lines[i].match(/@[\w-]+/g), [owner.tag]);
      for (const other of prefix.filter(e => e !== owner)) {
        assert.ok(!lines[i].includes(other.custom.role));
        assert.ok(!descriptions[i].includes(other.custom.role));
      }
    }
    assert.equal(JSON.stringify(prefix), saved);
    permutations++;
  }
  for (const owner of remaining) ordered([...prefix, owner], remaining.filter(e => e !== owner));
}
ordered([],examples);
assert.equal(permutations, 64);
assert.deepEqual(codes([]), ["invalid-count"]);
assert.deepEqual(codes([...examples,examples[0]]), ["invalid-count"]);
assert.deepEqual(codes([{tag:""}, {tag:"@bad tag",person:"man"}]), ["missing-tag","missing-source","invalid-tag"]);
assert.deepEqual(codes([{tag,custom:{role:"owns @ref-1"}}]), ["source-tag"]);
assert.deepEqual(codes([{tag,custom:{role:"same as <Subject 1>"}}]), ["source-tag"]);
const duplicate = [ {tag,x:"slightLeft",hairColor:"yellow",hairColor2:"orange"}, {tag:"@ref-1",x:"slightLeft",hairColor:"orange",hairColor2:"yellow",colorMode:"either"} ];
assert.deepEqual(composeSwapPrompt(duplicate).issues, [{code:"ambiguous-source", row:1, other:0}]);
const sameStyle = [{tag,top:"tank"}, {tag:"@ref-2",top:"tank",topSleeves:"sleeveless"}];
assert.deepEqual(codes(sameStyle), ["ambiguous-source"]);
const overlapping = [{tag,person:"woman",x:"left"}, {tag:"@ref-2",person:"woman",x:"left",hairLength:"short"}];
assert.deepEqual(codes(overlapping), ["ambiguous-source"]);
assert.deepEqual(codes([...overlapping].reverse()), ["ambiguous-source"]);
assert.deepEqual(codes([{...overlapping[0],hairLength:"long"}, overlapping[1]]), []);
assert.deepEqual(codes([{tag,pose:"standing"}, {tag,x:"right"}]), []);
const noisy = [{tag:" @ref-3 ",role:"typo",x:"left",junk:1,custom:{role:"  a  student  ",garbage:"x"}}];
assert.deepEqual(normalizeSwapRows(noisy), [{tag:"@ref-3",x:"left",custom:{role:"a student"}}]);
console.log(`PASS ${combinations} option pairs (${conflicting} contradictory pairs blocked), ${permutations} one-to-four-person orderings, all locale labels, free-entry, matching and persistence checks`);
