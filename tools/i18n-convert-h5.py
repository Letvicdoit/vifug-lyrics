"""Convert an OPUS-MT model published only as tf_model.h5 into a safetensors Marian model.

    python tools/i18n-convert-h5.py opus-mt-en-sw

Reads hf/hub/models--Helsinki-NLP--<name> (HF_HOME=hf), writes models/<name>.
The .h5 file holds plain arrays, so nothing in it is run."""
import h5py, glob, sys, torch
from transformers import MarianMTModel, MarianTokenizer, MarianConfig
name = sys.argv[1]
p = glob.glob(f'hf/hub/models--Helsinki-NLP--{name}/snapshots/*/')[0]
f = h5py.File(p + 'tf_model.h5')
cfg = MarianConfig.from_pretrained(p)
m = MarianMTModel(cfg)
sd = {}
def visit(k, v):
    if not isinstance(v, h5py.Dataset): return
    a = torch.from_numpy(v[()])
    if 'tf_marian_mt_model' in k:
        key = k.split('/', 2)[2].replace(':0', '').replace('/', '.')
        if key.endswith('.kernel'): key = key[:-7] + '.weight'; a = a.T.contiguous()
        key = key.replace('.gamma', '.weight').replace('.beta', '.bias').replace('embed_positions.embeddings', 'embed_positions.weight')
        sd[key] = a
    elif k.startswith('model/model.shared'): sd['model.shared.weight'] = a
    elif k.startswith('final_logits_bias'): sd['final_logits_bias'] = a
f.visititems(visit)
for k in ['model.encoder.embed_tokens.weight','model.decoder.embed_tokens.weight','lm_head.weight']: sd[k] = sd['model.shared.weight']
missing, unexpected = m.load_state_dict(sd, strict=False)
print('missing', missing, 'unexpected', unexpected)
m.save_pretrained(f'models/{name}'); MarianTokenizer.from_pretrained(p).save_pretrained(f'models/{name}')
