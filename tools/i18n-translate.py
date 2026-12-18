"""Machine-translate Vifug's English into the app's other languages.

    python tools/i18n-translate.py <lang> <strings.json> <out.json>

<strings.json> is a list of English strings (from tools/i18n-extract.ts for the
app, tools/site-i18n-extract.cjs for the website). <out.json> is the
dictionary, English -> translation; strings already in it are kept, so a run
after a change only translates what is new. Edit a translation in <out.json>
by hand and it stays.

The models are the University of Helsinki's OPUS-MT (Marian) models, run on
this machine with Hugging Face transformers (pip install torch transformers
sentencepiece h5py). They are licensed CC-BY 4.0 / Apache-2.0. Swahili's
model is published only in older formats; tools/i18n-translate.md says how to
convert it.

Numbered places ({0}) and inline elements (<0>Save</0>, <1/>) must come back
exactly; when a sentence loses one, its words between them are translated
piece by piece instead.
"""
import json, os, re, sys, time, torch
from transformers import MarianMTModel, MarianTokenizer
torch.set_num_threads(int(os.environ.get("THREADS", "4")))
MODELS = {
  "fr": ("Helsinki-NLP/opus-mt-tc-big-en-fr", ""),
  "es": ("Helsinki-NLP/opus-mt-tc-big-en-es", ""),
  "pt": ("Helsinki-NLP/opus-mt-tc-big-en-pt", ">>por<< "),
  "de": (os.environ.get("DE_MODEL", "models/opus-mt-en-de"), ""),  # converted from tf_model.h5 like Swahili's
  "sw": (os.environ.get("SW_MODEL", "models/opus-mt-en-sw"), ""),  # converted from tf_model.h5, see tools/i18n-translate.md
}
lang, src, cpath = sys.argv[1], sys.argv[2], sys.argv[3]
name, pre = MODELS[lang]
tok = MarianTokenizer.from_pretrained(name)
# A CTranslate2 copy of the model (ct2-transformers-converter --quantization int8
# --output_dir $CT2/<lang>) runs about three times faster; else transformers.
ct2_dir = os.path.join(os.environ.get("CT2", "ct2"), lang)
if os.path.isdir(ct2_dir):
    import ctranslate2
    ct2 = ctranslate2.Translator(ct2_dir, device="cpu", intra_threads=int(os.environ.get("THREADS", "4")))
    model = None
else:
    ct2 = None
    model = MarianMTModel.from_pretrained(name, use_safetensors=True).eval()
cache = json.load(open(cpath)) if os.path.exists(cpath) else {}
mtc = {}  # raw MT memo: source piece -> output

TOKEN = re.compile(r"\{\d+\}|</?\d+/?>")
# Symbols the models do not know and drop: kept out of what they are given.
SYMBOLS = "→←↑↓›‹»«•·✓✔×—–|/+=#@%&★▶▸◂◀⌘⌥⇧"
SPLIT = re.compile(r"(\{\d+\}|</?\d+/?>|\s*[" + re.escape(SYMBOLS) + r"]\s*)")
def toks(s): return sorted(TOKEN.findall(s)) + sorted(c for c in s if c in SYMBOLS)
def valid(src, out): return toks(out) == toks(src) and out.strip() and len(out) <= 4 * len(src) + 20

# Swahili's model sometimes answers in English (software-menu phrases it learnt,
# "print operation status" for "Done"): then the English original is better.
ENGLISH = set("the of and to a in is it for on with as at by this that from or be are your you print operation status stock label menu item".split())
def english_answer(src, out):
    words = re.findall(r"[A-Za-z]{2,}", out.lower())
    if not words: return False
    src_words = set(re.findall(r"[A-Za-z]{2,}", src.lower()))
    eng = sum(1 for w in words if w in ENGLISH or w in src_words)
    return eng / len(words) >= 0.5

def mt(pieces):
    todo = [p for p in dict.fromkeys(pieces) if p not in mtc]
    todo.sort(key=len)
    B = 24
    for i in range(0, len(todo), B):
        batch = todo[i:i+B]
        if ct2:
            src = [tok.convert_ids_to_tokens(tok.encode(pre + p, truncation=True, max_length=400)) for p in batch]
            res = ct2.translate_batch(src, beam_size=3, max_decoding_length=int(max(map(len, src)) * 2 + 10))
            for p, r in zip(batch, res):
                mtc[p] = tok.decode(tok.convert_tokens_to_ids(r.hypotheses[0]), skip_special_tokens=True)
            continue
        with torch.no_grad():
            enc = tok([pre + p for p in batch], return_tensors="pt", padding=True, truncation=True, max_length=400)
            out = model.generate(**enc, num_beams=3, max_new_tokens=int(enc["input_ids"].shape[1] * 2 + 10))
        for p, o in zip(batch, tok.batch_decode(out, skip_special_tokens=True)):
            mtc[p] = o
    return [mtc[p] for p in pieces]

# Words the models get wrong for Vifug, put right after translating.
GLOSSARY = {
  "es": {r"\bbatidora\b": "mezclador", r"\bla mezclador\b": "el mezclador"},
  "fr": {r"\bmélangeur\b": "mixeur"},
}

def edge(src, out):
    """Keep the source's leading/trailing spaces and punctuation habits."""
    lead = re.match(r"^\s*", src).group(); trail = re.search(r"\s*$", src).group()
    out = out.strip()
    for pat, rep in GLOSSARY.get(lang, {}).items(): out = re.sub(pat, rep, out)
    if src.rstrip().endswith("…"): out = re.sub(r"(\.\.\.|…)?$", "", out.rstrip()) .rstrip(".") + "…"
    elif src.rstrip().endswith("...") and not out.endswith("..."): out = out.rstrip(".") + "..."
    if not re.search(r"[.!?:;]$", src.rstrip()) and re.search(r"[^.]\.$", out) and len(src) < 60: out = out[:-1]
    return lead + out + trail

def split_long(s):
    if len(s) < 300: return [s]
    parts = re.split(r"(?<=[.!?])\s+(?=[A-Z<{])", s)
    return parts

def seg_translate(s):
    """Fallback: translate the words between placeholders and tags one piece at a time."""
    parts = SPLIT.split(s)
    words = [p for p in parts if p and not SPLIT.fullmatch(p) and re.search(r"[A-Za-z]{2}", p)]
    res = dict(zip(words, mt(words)))
    return "".join(edge(p, res[p]) if p in res else p for p in parts)

def translate(strings):
    for s in strings:
        if s not in cache and not re.search(r"[A-Za-z]{3}", TOKEN.sub("", s)): cache[s] = s
    for s in strings:  # earlier results that lost a place or a symbol are done again
        if s in cache and cache[s] != s and not valid(s, cache[s]): del cache[s]
        elif s in cache and lang == "sw" and english_answer(s, cache[s]): cache[s] = s
    strings = [s for s in strings if s not in cache]
    print(lang, len(strings), "to translate", flush=True)
    t0 = time.time()
    for n in range(0, len(strings), 96):
        chunk = strings[n:n+96]
        pieces = {s: split_long(s) for s in chunk}
        flat = [p for s in chunk for p in pieces[s]]
        outs = dict(zip(flat, mt(flat)))
        for s in chunk:
            o = " ".join(outs[p].strip() for p in pieces[s])
            o = edge(s, o)
            if not valid(s, o):
                o = seg_translate(s)
            if lang == "sw" and english_answer(s, o):
                o = s
            cache[s] = o
        json.dump(dict(sorted(cache.items())), open(cpath, "w"), ensure_ascii=False, indent=0)
        print(lang, n + len(chunk), "/", len(strings), round(time.time() - t0), "s", flush=True)

translate(list(dict.fromkeys(json.load(open(src)))))
# Leave out what is the same as the English, and what the source no longer has.
keep = set(json.load(open(src)))
json.dump({k: v for k, v in sorted(cache.items()) if k in keep and v != k}, open(cpath, "w"), ensure_ascii=False, indent=0)
