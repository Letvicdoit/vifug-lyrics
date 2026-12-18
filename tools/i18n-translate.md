# Translating Vifug

The app and the website are written in English and shown in French, Spanish,
Portuguese, German and Swahili. The words come from dictionaries, English →
translation, one per language:

- the app: `packages/web/src/web/i18n/<lang>.json`, applied to every screen by
  `packages/web/src/web/lib/dom-translate.ts` (with i18next);
- the website and guide: `docs/i18n/<lang>.json`, applied by `docs/js/i18n.js`.

A few hundred strings are translated by hand in
`packages/web/src/web/lib/i18n-messages.ts` (the app) and in the table at the
top of `docs/js/i18n.js` (the website). Those win over the dictionaries.

## After changing text

1. Collect the English:
   - app: `bun tools/i18n-extract.ts` → `packages/web/src/web/i18n/strings.json`
   - website: `(cd docs && python3 -m http.server 4300) &` then
     `node tools/site-i18n-extract.cjs` → `docs/i18n/strings.json`
2. Translate what is new, for each of `fr es pt de sw`:

   ```
   python tools/i18n-translate.py fr packages/web/src/web/i18n/strings.json packages/web/src/web/i18n/fr.json
   python tools/i18n-translate.py fr docs/i18n/strings.json docs/i18n/fr.json
   ```

   Strings already in a dictionary are not touched, so hand corrections stay.
3. `bun test src/web/lib/dom-translate.test.ts` in `packages/web` checks every
   translation kept its `{0}` places and `<0>` elements.

## Models

OPUS-MT, from the University of Helsinki (Hugging Face `Helsinki-NLP`):

| Language | Model | Licence |
|---|---|---|
| French | opus-mt-tc-big-en-fr | CC-BY 4.0 |
| Spanish | opus-mt-tc-big-en-es | CC-BY 4.0 |
| Portuguese | opus-mt-tc-big-en-pt (`>>por<<`) | CC-BY 4.0 |
| German | opus-mt-en-de | CC-BY 4.0 |
| Swahili | opus-mt-en-sw | CC-BY 4.0 |

opus-mt-en-de and opus-mt-en-sw are published only as an old PyTorch pickle and a TensorFlow
`tf_model.h5`. Rather than unpickle it, convert the `.h5` weights:
`python tools/i18n-convert-h5.py opus-mt-en-de` (and `opus-mt-en-sw`), after downloading each repo's
`*.json`, `*.spm` and `tf_model.h5` into the Hugging Face cache; it writes
`models/<name>`.

These are machine translations: good enough to use the app, not polished. A
native speaker's corrections, made straight in the `<lang>.json` files, are
welcome, Swahili most of all.
