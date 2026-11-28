#!/usr/bin/env python3
# music2sid – export the optional separation models to ONNX (network only, STFT/iSTFT in JavaScript)
# (c) IT-DUMMKOPFEN, GPL-3.0. Models: see LICENSES in the release notes of models-v2.
#
#   demucs   <name>  <out_prefix>                         htdemucs_ft (bag of 4) and other demucs models
#   drumsep  <ckpt>  <zft_config> <out_prefix>            DrumSep (inagoy, HDemucs, via ZFTurbo checkpoint)
#   roformer <bs|mel> <zft_config> <ckpt|random> <out>    BS-RoFormer / Mel-Band RoFormer (ZFTurbo code)
#   larsnet  <weights_dir|random> <larsnet_repo> <out_prefix>
# Every export writes <out>.onnx (+ .json) and checks ONNX against PyTorch on random input.
import sys, os, json, math
import numpy as np
import torch
import torch.nn.functional as F

try:
    torch.backends.mha.set_fastpath_enabled(False)
except Exception:
    pass
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from export_demucs import Core as DemucsCore  # noqa: E402


def onnx_check(path, feeds, refs):
    import onnxruntime as ort
    s = ort.InferenceSession(path)
    outs = s.run(None, {k: v.numpy() for k, v in feeds.items()})
    for o, r in zip(outs, refs):
        d = float(np.abs(o - r.numpy()).max()); m = float(np.abs(r.numpy()).max())
        print(f'  onnx vs torch: max diff {d:.3g} (ref max {m:.3g})')
        assert d <= 1e-3 * max(1.0, m), 'ONNX output differs'


def export(core, args, names, outs, path, dynamic=None):
    with torch.no_grad():
        refs = core(*args)
        refs = refs if isinstance(refs, tuple) else (refs,)
        torch.onnx.export(core, args, path, input_names=names, output_names=outs, opset_version=17,
                          do_constant_folding=True, dynamo=False, dynamic_axes=dynamic)
    onnx_check(path, dict(zip(names, args)), refs)


# ------------------------------------------------------------------ Demucs family (HTDemucs + HDemucs)
class HDemucsCore(torch.nn.Module):
    """HDemucs (v3) network between _spec and _ispec, same interface as export_demucs.Core."""
    def __init__(self, m):
        super().__init__(); self.m = m

    def forward(self, mix, mag):
        m = self.m
        x = mag
        B, C, Fq, T = x.shape
        mean = x.mean(dim=(1, 2, 3), keepdim=True); std = x.std(dim=(1, 2, 3), keepdim=True)
        x = (x - mean) / (1e-5 + std)
        xt = mix
        meant = xt.mean(dim=(1, 2), keepdim=True); stdt = xt.std(dim=(1, 2), keepdim=True)
        xt = (xt - meant) / (1e-5 + stdt)
        saved, saved_t, lengths, lengths_t = [], [], [], []
        for idx, encode in enumerate(m.encoder):
            lengths.append(x.shape[-1])
            inject = None
            if idx < len(m.tencoder):
                lengths_t.append(xt.shape[-1])
                tenc = m.tencoder[idx]
                xt = tenc(xt)
                if not tenc.empty:
                    saved_t.append(xt)
                else:
                    inject = xt
            x = encode(x, inject)
            if idx == 0 and m.freq_emb is not None:
                frs = torch.arange(x.shape[-2], device=x.device)
                emb = m.freq_emb(frs).t()[None, :, :, None].expand_as(x)
                x = x + m.freq_emb_scale * emb
            saved.append(x)
        x = torch.zeros_like(x)
        xt = torch.zeros_like(x)
        for idx, decode in enumerate(m.decoder):
            skip = saved.pop(-1)
            x, pre = decode(x, skip, lengths.pop(-1))
            offset = m.depth - len(m.tdecoder)
            if idx >= offset:
                tdec = m.tdecoder[idx - offset]
                length_t = lengths_t.pop(-1)
                if tdec.empty:
                    pre = pre[:, :, 0]
                    xt, _ = tdec(pre, None, length_t)
                else:
                    skip = saved_t.pop(-1)
                    xt, _ = tdec(xt, skip, length_t)
        S = len(m.sources)
        x = x.view(B, S, -1, Fq, T)
        x = x * std[:, None] + mean[:, None]
        L = mix.shape[-1]
        xt = xt.view(B, S, -1, L)
        xt = xt * stdt[:, None] + meant[:, None]
        return x, xt


def demucs_one(m, path, seg_samples=None):
    from demucs.htdemucs import HTDemucs
    m.eval()
    ht = isinstance(m, HTDemucs)
    if ht:
        L = int(m.segment * m.samplerate)
    else:
        L = m.valid_length(seg_samples or 441000) if hasattr(m, 'valid_length') else int(math.ceil((seg_samples or 441000) / 4096) * 4096)
    torch.manual_seed(1)
    mix = torch.randn(1, 2, L) * 0.1
    mag = m._magnitude(m._spec(mix))
    core = (DemucsCore(m) if ht else HDemucsCore(m)).eval()
    export(core, (mix, mag), ['mix', 'mag'], ['spec', 'wave'], path)
    # end-to-end check of the wrapper (the JS code does _mask/_ispec like this)
    with torch.no_grad():
        ref = m(mix)
        spec, wave = core(mix, mag)
        mine = m._ispec(m._mask(m._spec(mix), spec), L) + wave
    d = float((ref - mine).abs().max())
    print(f'  wrapper vs model: {d:.3g}')
    assert d < 1e-3
    return {'segment_samples': L, 'frames': int(mag.shape[-1]), 'sources': list(m.sources), 'arch': 'htdemucs' if ht else 'hdemucs'}


def cmd_demucs(name, prefix):
    from demucs.pretrained import get_model
    bag = get_model(name)
    models = bag.models if hasattr(bag, 'models') else [bag]
    weights = bag.weights if hasattr(bag, 'weights') else [[1.0] * len(models[0].sources)]
    meta = {'family': 'demucs', 'name': name, 'samplerate': 44100, 'sources': list(models[0].sources), 'models': []}
    for i, m in enumerate(models):
        f = f'{prefix}_{i}.onnx' if len(models) > 1 else f'{prefix}.onnx'
        info = demucs_one(m, f)
        meta['models'].append({'file': os.path.basename(f), 'weights': list(map(float, weights[i])), **info})
    json.dump(meta, open(prefix + '.json', 'w'), indent=1)
    print(json.dumps(meta)[:400])


def _patch_eye():
    # HDemucs' LocalState attention uses torch.eye(bool) -> EyeLike, which ONNX Runtime does not implement for bool
    orig = torch.eye

    def eye(n, *a, dtype=None, device=None, **k):
        if dtype is torch.bool:
            i = torch.arange(n, device=device)
            return i[:, None] == i[None, :]
        return orig(n, *a, dtype=dtype, device=device, **k)
    torch.eye = eye


def cmd_drumsep(ckpt, cfg_path, prefix):
    import yaml
    _patch_eye()
    from demucs.hdemucs import HDemucs
    st = torch.load(ckpt, map_location='cpu', weights_only=False)
    if isinstance(st, dict) and 'klass' in st:
        from demucs.states import load_model
        m = load_model(st)
    else:
        cfg = yaml.load(open(cfg_path), Loader=yaml.FullLoader)
        kw = dict(cfg['hdemucs'])
        m = HDemucs(sources=cfg['training']['instruments'], audio_channels=2, samplerate=44100, **kw)
        if isinstance(st, dict) and 'state_dict' in st:
            st = st['state_dict']
        if isinstance(st, dict) and 'state' in st:
            st = st['state']
        m.load_state_dict(st)
    info = demucs_one(m, prefix + '.onnx', 441000)
    meta = {'family': 'demucs', 'name': 'drumsep', 'samplerate': 44100, 'sources': list(m.sources),
            'models': [{'file': os.path.basename(prefix) + '.onnx', 'weights': [1.0] * len(m.sources), **info}]}
    json.dump(meta, open(prefix + '.json', 'w'), indent=1)
    print(json.dumps(meta))


# ------------------------------------------------------------------ RoFormers (ZFTurbo code)
class RoformerCore(torch.nn.Module):
    """stft_ri [1, F*S, T, 2] ('b (f s) t c') -> complex masks [1, N, F*S, T, 2] (averaged for Mel-Band)."""
    def __init__(self, m, mel):
        super().__init__(); self.m = m; self.mel = mel

    def forward(self, stft_repr):
        from einops import rearrange, pack, unpack
        m = self.m
        if self.mel:
            x = stft_repr[:, m.freq_indices]
        else:
            x = stft_repr
        x = rearrange(x, 'b f t c -> b t (f c)')
        x = m.band_split(x)
        store = [None] * len(m.layers)
        for i, block in enumerate(m.layers):
            if len(block) == 3:
                lin, time_t, freq_t = block
                x, ft_ps = pack([x], 'b * d'); x = lin(x); x, = unpack(x, ft_ps, 'b * d')
            else:
                time_t, freq_t = block
            if getattr(m, 'skip_connection', False):
                for j in range(i):
                    x = x + store[j]
            x = rearrange(x, 'b t f d -> b f t d'); x, ps = pack([x], '* t d'); x = time_t(x); x, = unpack(x, ps, '* t d')
            x = rearrange(x, 'b f t d -> b t f d'); x, ps = pack([x], '* f d'); x = freq_t(x); x, = unpack(x, ps, '* f d')
            if getattr(m, 'skip_connection', False):
                store[i] = x
        if hasattr(m, 'final_norm'):
            x = m.final_norm(x)
        mask = torch.stack([fn(x) for fn in m.mask_estimators], dim=1)
        mask = rearrange(mask, 'b n t (f c) -> b n f t c', c=2)
        if self.mel:
            b, n, f, t, c = mask.shape
            idx = m.freq_indices.view(1, 1, -1, 1, 1).expand(b, n, f, t, c)
            summed = torch.zeros(b, n, stft_repr.shape[1], t, c, dtype=mask.dtype).scatter_add(2, idx, mask)
            denom = m.num_bands_per_freq.repeat_interleave(m.audio_channels).view(1, 1, -1, 1, 1)
            mask = summed / denom.clamp(min=1e-8)
        return mask


def cmd_roformer(kind, cfg_path, ckpt, out):
    import yaml
    sys.path.insert(0, os.environ.get('ZFT', '/tmp/zft'))
    cfg = yaml.load(open(cfg_path), Loader=yaml.FullLoader)
    mc = dict(cfg['model'])
    mc['flash_attn'] = False
    mel = kind == 'mel'
    if mel:
        from models.bs_roformer.mel_band_roformer import MelBandRoformer as M
    else:
        from models.bs_roformer.bs_roformer import BSRoformer as M
    for k in list(mc):
        if k in ('multi_stft_resolutions_window_sizes', 'freqs_per_bands') and isinstance(mc[k], list):
            mc[k] = tuple(mc[k])
    import inspect
    allowed = set(inspect.signature(M.__init__).parameters)
    mc = {k: v for k, v in mc.items() if k in allowed}
    m = M(**mc)
    if ckpt != 'random':
        sd = torch.load(ckpt, map_location='cpu', weights_only=False)
        if isinstance(sd, dict) and 'state_dict' in sd:
            sd = sd['state_dict']
        m.load_state_dict(sd)
    else:
        torch.manual_seed(0)
    m.eval()
    # shorter chunks than in training: the attention over time needs (frames^2) memory, which the
    # WebAssembly runtime (4 GB) cannot afford for 8-11 s chunks; 4 s chunks with 4x overlap work well
    chunk = int(os.environ.get('ROFORMER_CHUNK', 176400))
    sk = m.stft_kwargs
    torch.manual_seed(1)
    audio = torch.randn(1, 2, chunk) * 0.1
    win = m.stft_window_fn(device='cpu')
    z = torch.stft(audio.reshape(2, chunk), **sk, window=win, return_complex=True)
    zr = torch.view_as_real(z)  # [2, F, T, 2]
    from einops import rearrange
    stft_ri = rearrange(zr.unsqueeze(0), 'b s f t c -> b (f s) t c').contiguous()
    core = RoformerCore(m, mel).eval()
    export(core, (stft_ri,), ['stft'], ['mask'], out + '.onnx')
    with torch.no_grad():
        ref = m(audio)
        if ref.dim() == 3:
            ref = ref.unsqueeze(1)
        mask = core(stft_ri)
        Z = torch.view_as_complex(stft_ri.unsqueeze(1).contiguous()) * torch.view_as_complex(mask.contiguous())
        Z = rearrange(Z, 'b n (f s) t -> (b n s) f t', s=2)
        if getattr(m, 'zero_dc', True):
            Z[:, 0] = 0.
        rec = torch.istft(Z, **sk, window=win, return_complex=False, length=chunk).view(1, -1, 2, chunk)
    d = float((ref - rec).abs().max())
    print(f'  wrapper vs model: {d:.3g}')
    assert d < 1e-3
    instr = cfg['training'].get('instruments') or []
    tgt = cfg['training'].get('target_instrument')
    sources = [tgt] if (mc.get('num_stems', 1) == 1 and tgt) else instr[:mc.get('num_stems', len(instr))]
    meta = {'family': 'roformer', 'kind': kind, 'samplerate': 44100, 'chunk_size': chunk, 'n_fft': sk['n_fft'], 'hop': sk['hop_length'],
            'win': sk['win_length'], 'normalized': bool(sk['normalized']), 'zero_dc': bool(getattr(m, 'zero_dc', True)),
            'frames': int(stft_ri.shape[2]), 'sources': sources, 'num_overlap': int(cfg.get('inference', {}).get('num_overlap', 4)),
            'file': os.path.basename(out) + '.onnx'}
    json.dump(meta, open(out + '.json', 'w'), indent=1)
    print(json.dumps(meta))
    if '--refs' in sys.argv:
        np.save(out + '_ref_audio.npy', audio.numpy()); np.save(out + '_ref_out.npy', ref.numpy())


# ------------------------------------------------------------------ LarsNet (CC BY-NC 4.0)
class LarsCore(torch.nn.Module):
    def __init__(self, unet):
        super().__init__(); self.u = unet

    def forward(self, mag):  # [1, 2, 2048, 512] magnitude (frequencies trimmed to 2048) -> mask
        return self.u.produce_mask(mag)


def cmd_larsnet(wdir, repo, prefix):
    sys.path.insert(0, repo)
    from unet import UNet
    stems = ['kick', 'snare', 'toms', 'hihat', 'cymbals']
    meta = {'family': 'larsnet', 'samplerate': 44100, 'n_fft': 4096, 'hop': 1024, 'F': 2048, 'T': 512, 'sources': stems, 'files': []}
    for s in stems:
        u = UNet(input_size=(2, 2048, 512), device='cpu')
        if wdir != 'random':
            ck = torch.load(os.path.join(wdir, s, f'pretrained_{s}_unet.pth'), map_location='cpu', weights_only=False)
            u.load_state_dict(ck['model_state_dict'])
        u.eval()
        torch.manual_seed(1)
        mag = torch.rand(1, 2, 2048, 512)
        export(LarsCore(u).eval(), (mag,), ['mag'], ['mask'], f'{prefix}_{s}.onnx')
        meta['files'].append(os.path.basename(f'{prefix}_{s}.onnx'))
    json.dump(meta, open(prefix + '.json', 'w'), indent=1)
    print(json.dumps(meta))


if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'demucs':
        cmd_demucs(sys.argv[2], sys.argv[3])
    elif c == 'drumsep':
        cmd_drumsep(sys.argv[2], sys.argv[3], sys.argv[4])
    elif c == 'roformer':
        cmd_roformer(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5])
    elif c == 'larsnet':
        cmd_larsnet(sys.argv[2], sys.argv[3], sys.argv[4])
    else:
        raise SystemExit(__doc__)
