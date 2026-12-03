"""Locale data and the real lookup/interpolation contract, without ComfyUI.

    python tests/test_locales.py

Translations are data, but duplicate English keys silently discard an earlier
translation and a dropped {slot} silently hides a value. Check the source pairs
before importing the dictionaries: an ordinary JS import alone loses duplicates.
This does not judge prose quality or claim that every runtime-built key exists.
"""

import ast
from collections import Counter
import json
from pathlib import Path
import re

import layout
from harness import check, passed

layout.skip_without_node()
LANGUAGES = ("ko", "ja", "zh")
CATALOG_IMPORT = re.compile(
    r'^import \{ (\w+)(?: as (\w+))? \} from "(\.{1,2}/[\w-]+\.js)";[ \t]*$',
    re.MULTILINE,
)
SLOTS = re.compile(r"\{(\w+)\}", re.ASCII)
# These three author-facing labels have established per-feature wording. The
# imports appear before the existing overrides and native JS order is checked.
SHARED_OVERRIDES = {"Rounded vowels", "Open folder {name}", "Person"}
ENGLISH_INFLECTIONS = {
    "asked for {value1} shot{value2} and got {value3} — try again, or use a larger model": {"value2"},
    "this shot already cites {value1} pictures, and its {value2} screen{value3} need{value4} {value5} more of the {value6} — take a picture off it, or a screen": {"value3", "value4"},
    "{value1} pictures and {value2} screen tracker{value3} is more than this model reads ({value4}: {value5}) — take a picture off, or a screen": {"value3"},
}


def source_pairs(source, language, shared=None):
    """Read the catalog's quoted string pairs, including two on the same line.

    Keep the tiny data format explicit rather than parsing arbitrary JavaScript.
    Whitespace, comments and a trailing comma are accepted; computed properties
    or executable values are not part of these translation catalogs.
    """
    source = CATALOG_IMPORT.sub("", source)
    header = re.match(r"\s*(?://[^\n]*\n\s*)*export const "
                      + language + r"\s*=\s*\{", source)
    if not header:
        raise ValueError(f"{language}: expected an exported dictionary")
    decoder = json.JSONDecoder()
    pos, pairs = header.end(), []

    whitespace = re.compile(r"(?:\s+|//[^\n]*(?:\n|$)|/\*[\s\S]*?\*/)")
    spreads = re.compile(r"\.\.\.(\w+)\s*,")

    def space(index):
        while True:
            match = whitespace.match(source, index)
            if not match:
                return index
            index = match.end()

    while True:
        pos = space(pos)
        if source[pos:pos + 1] == "}":
            pos = space(pos + 1)
            if source[pos:pos + 1] == ";":
                pos = space(pos + 1)
            if pos != len(source):
                raise ValueError(f"{language}: unexpected code after dictionary")
            return pairs
        spread = spreads.match(source, pos)
        if spread:
            if shared is None or spread[1] not in shared:
                raise ValueError(f"{language}: unknown shared dictionary {spread[1]}")
            pairs.extend(shared[spread[1]].items())
            pos = spread.end()
            continue
        key, pos = decoder.raw_decode(source, pos)
        pos = space(pos)
        if source[pos:pos + 1] != ":":
            raise ValueError(f"{language}: expected ':' after {key!r}")
        value, pos = decoder.raw_decode(source, space(pos + 1))
        if not isinstance(key, str) or not isinstance(value, str):
            raise ValueError(f"{language}: catalog entries must be string pairs")
        pairs.append((key, value))
        pos = space(pos)
        if source[pos:pos + 1] == ",":
            pos += 1
        elif source[pos:pos + 1] != "}":
            raise ValueError(f"{language}: expected ',' after {key!r}")


def project_and_folder_error_keys():
    """First-party project and picker errors reach the UI as dynamic keys."""
    keys = set()
    for relative in ("creator/projects.py", "creator/project_copy.py", "creator/project_video_outputs.py",
                     "creator/routes/projects.py", "creator/folders.py"):
        path = Path(layout.ROOT) / relative
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"), filename=str(path))):
            if isinstance(node, ast.Call) and node.args:
                name = getattr(node.func, "id", None) or getattr(node.func, "attr", None)
                message = node.args[0]
                if (name in {"ProjectError", "FolderError"} and isinstance(message, ast.Constant)
                        and isinstance(message.value, str)):
                    keys.add(message.value)
            elif isinstance(node, ast.Dict):
                for key, message in zip(node.keys, node.values):
                    if (isinstance(key, ast.Constant) and key.value == "error"
                            and isinstance(message, ast.Constant) and isinstance(message.value, str)):
                        keys.add(message.value)
    return keys


# Guard the checker itself against the shadowing and same-line cases it covers.
fixture = 'export const ko = {"a": "1", "b": "2", /* note */ "a": "3",};'
check("source reader retains repeated and same-line pairs", source_pairs(fixture, "ko"),
      [("a", "1"), ("b", "2"), ("a", "3")])

catalogs = {}
sources = {language: Path(layout.js("locales", f"{language}.js")).read_text(encoding="utf-8")
           for language in LANGUAGES}
imports = {language: CATALOG_IMPORT.findall(source) for language, source in sources.items()}
shared_catalogs = layout.run("""
import {pathToFileURL} from 'node:url';
const root = pathToFileURL(process.argv[1] + '/locales/');
const dictionaries = {};
for (const [language, imports] of Object.entries(JSON.parse(process.argv[2]))) {
  const shared = {};
  for (const [name, alias, relative] of imports) {
    shared[alias || name] = (await import(new URL(relative, root)))[name];
  }
  dictionaries[language] = shared;
}
console.log(JSON.stringify(dictionaries));
""", layout.WEB_ROOT, imports, catalog={})
project_and_folder_errors = project_and_folder_error_keys()
project_and_folder_errors.update({
    "Local project recovery storage is unavailable.",
    "Local project recovery was interrupted.",
    "Project changed after creation.",
    "Recovery belongs to a different project.",
})
for language in LANGUAGES:
    source = sources[language]
    shared = shared_catalogs[language]
    pairs = source_pairs(source, language, shared)
    direct = source_pairs(source, language, {name: {} for name in shared})
    check(f"{language}: unique keys in primary dictionary", len(dict(direct)), len(direct))
    duplicates = [key for key, count in Counter(key for key, _ in pairs).items()
                  if count > 1 and not (count == 2 and key in SHARED_OVERRIDES)]
    check(f"{language}: no shadowed English keys", duplicates, [])
    catalogs[language] = dict(pairs)
    check(f"{language}: no missing project or folder error translation",
          project_and_folder_errors - catalogs[language].keys(), set())
    for key, value in pairs:
        check(f"{language}: nonempty translation of {key!r}", bool(value.strip()), True)
        required = Counter(SLOTS.findall(key))
        for suffix in ENGLISH_INFLECTIONS.get(key, ()):
            del required[suffix]
        check(f"{language}: interpolation slots in {key!r}", Counter(SLOTS.findall(value)), required)
    check(f"{language}: same UI key set", set(catalogs[language]), set(catalogs["ko"]))

# Node-search names and descriptions are a second, independent locale surface.
definitions = {}
for language in LANGUAGES:
    path = Path(layout.ROOT) / "locales" / language / "nodeDefs.json"
    def no_duplicates(pairs):
        keys = [key for key, _ in pairs]
        check(f"{language}: nodeDefs has no duplicate JSON keys", len(set(keys)), len(keys))
        return dict(pairs)
    definitions[language] = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=no_duplicates)
    check(f"{language}: same node IDs", set(definitions[language]), set(definitions["ko"]))
    for node_id, fields in definitions[language].items():
        check(f"{language}: node fields for {node_id}", set(fields), {"display_name", "description"})
        for field, value in fields.items():
            check(f"{language}: nonempty {node_id}.{field}", isinstance(value, str) and bool(value.strip()), True)

SCRIPT = r"""
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const root = pathToFileURL(process.argv[1] + '/');
const {t} = await import(new URL('i18n.js', root));
const {st} = await import(new URL('sheet-locales.js', root));
const {imageSheetText} = await import(new URL('sheet-image-style.js', root));
const catalogs = {};
for (const lang of ['ko', 'ja', 'zh']) {
  catalogs[lang] = (await import(new URL(`locales/${lang}.js`, root)))[lang];
}
let selected;
globalThis.app = {extensionManager: {setting: {get(key) {
  assert.equal(key, 'Comfy.Locale');
  return selected;
}}}};
const key = 'Add image';
for (const [locale, lang] of [['ko', 'ko'], ['ko-KR', 'ko'], ['ja', 'ja'],
                            ['ja-JP', 'ja'], ['zh', 'zh'], ['zh-CN', 'zh'], ['zh-TW', 'zh']]) {
  selected = locale;
  assert.equal(t(key), catalogs[lang][key]);
  // Exercise every actual translation through the runtime, not a mock lookup.
  for (const [english, value] of Object.entries(catalogs[lang])) {
    const params = Object.fromEntries([...english.matchAll(/\{(\w+)\}/g)]
      .map(([, name]) => [name, `<${name}>`]));
    assert.equal(t(english), value);
    assert.equal(t(english, params), value.replace(/\{(\w+)\}/g, (_, name) => params[name]));
  }
}
selected = 'en';
assert.equal(t(key), key);
selected = 'fr-FR';
assert.equal(t(key), key);
selected = 'ko';
const missing = '__locale_test__ {zero} {flag} {unset}';
assert.equal(t(missing, {zero: 0, flag: false}), '__locale_test__ 0 false {unset}');
assert.equal(t(missing), missing);
for (const lookup of [t, st, imageSheetText]) {
  for (const source of ['toString', 'constructor', '__proto__']) {
    assert.equal(lookup(source), source);
    assert.equal(lookup(source, {}), source);
  }
  assert.equal(lookup('Unknown {toString}', {}), 'Unknown {toString}');
  assert.equal(lookup('Unknown {toString}', {toString: 'value'}), 'Unknown value');
}
// Changing the frontend setting takes effect on the next call.
assert.equal(t(key), catalogs.ko[key]);
selected = 'ja';
assert.equal(t(key), catalogs.ja[key]);
Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {language: 'zh-CN'}});
selected = undefined;
assert.equal(t(key), catalogs.zh[key]);
globalThis.app.extensionManager.setting.get = () => {throw new Error('not ready');};
assert.equal(t(key), catalogs.zh[key]);
delete globalThis.app;
delete globalThis.navigator;
assert.equal(t(key), key);
console.log(JSON.stringify(catalogs));
"""

reflected = layout.run(SCRIPT, layout.WEB_ROOT, catalog={})
for language in LANGUAGES:
    check(f"{language}: source reader agrees with native JS import", reflected[language], catalogs[language])
passed("locale catalogs, node definitions, fallback and interpolation passed")
