#!/usr/bin/env python3
# music2sid – export Demucs v4 (HTDemucs) to ONNX
# (c) IT-DUMMKOPFEN, GPL-3.0. Demucs: (c) Meta Platforms, MIT licence.
#
# The STFT / iSTFT is not exported (complex numbers do not survive ONNX export); the app does
# it in JavaScript (src/core/audio/stft.js) exactly like demucs/spec.py + HTDemucs._spec/_ispec.
#
#   inputs : mix  [1, 2, L]           stereo segment, L = segment length (343980 for 7.8 s)
#            mag  [1, 4, 2048, T]     complex-as-channels spectrogram of the segment (CaC)
#   outputs: spec [1, S, 4, 2048, T]  CaC spectrogram of each source (before iSTFT)
#            wave [1, S, 2, L]        time-branch output of each source
#   source = iSTFT(spec) + wave
#
# usage: python3 export_demucs.py <model name|random> <out.onnx> [--check]
import sys, math, json
import torch
import torch.nn.functional as F
from einops import rearrange


class Core(torch.nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, mix, mag):
        m = self.m
        x = mag
        B, C, Fq, T = x.shape
        mean = x.mean(dim=(1, 2, 3), keepdim=True)
        std = x.std(dim=(1, 2, 3), keepdim=True)
        x = (x - mean) / (1e-5 + std)
        xt = mix
        meant = xt.mean(dim=(1, 2), keepdim=True)
        stdt = xt.std(dim=(1, 2), keepdim=True)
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
        if m.crosstransformer:
            if m.bottom_channels:
                b, c, f, t = x.shape
                x = rearrange(x, "b c f t-> b c (f t)")
                x = m.channel_upsampler(x)
                x = rearrange(x, "b c (f t)-> b c f t", f=f)
                xt = m.channel_upsampler_t(xt)
            x, xt = m.crosstransformer(x, xt)
            if m.bottom_channels:
                x = rearrange(x, "b c f t-> b c (f t)")
                x = m.channel_downsampler(x)
                x = rearrange(x, "b c (f t)-> b c f t", f=f)
                xt = m.channel_downsampler_t(xt)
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


def load(name):
    from demucs.htdemucs import HTDemucs
    if name == 'random':
        torch.manual_seed(0)
        m = HTDemucs(sources=['drums', 'bass', 'other', 'vocals', 'guitar', 'piano'])
    else:
        from demucs.pretrained import get_model
        bag = get_model(name)
        m = bag.models[0] if hasattr(bag, 'models') else bag
    m.eval()
    return m


def main():
    name, out = sys.argv[1], sys.argv[2]
    check = '--check' in sys.argv
    m = load(name)
    try:
        torch.backends.mha.set_fastpath_enabled(False)  # the fused attention kernel has no ONNX export
    except Exception:
        pass
    L = int(m.segment * m.samplerate)
    torch.manual_seed(1)
    mix = torch.randn(1, 2, L) * 0.1
    z = m._spec(mix)
    mag = m._magnitude(z)
    core = Core(m).eval()
    with torch.no_grad():
        torch.onnx.export(core, (mix, mag), out, input_names=['mix', 'mag'], output_names=['spec', 'wave'],
                          opset_version=17, do_constant_folding=True, dynamo=False)
    meta = {'sources': list(m.sources), 'samplerate': m.samplerate, 'segment_samples': L,
            'nfft': m.nfft, 'hop': m.hop_length, 'frames': int(mag.shape[-1]), 'model': name}
    with open(out.replace('.onnx', '.json'), 'w') as f:
        json.dump(meta, f, indent=1)
    print(json.dumps(meta))
    if check:
        import onnxruntime as ort, numpy as np
        with torch.no_grad():
            ref = m(mix).numpy()
            spec, wave = core(mix, mag)
            zout = m._mask(z, spec)
            mine = (m._ispec(zout, L) + wave).numpy()
        print('wrapper vs torch max diff', float(np.abs(ref - mine).max()), 'ref max', float(np.abs(ref).max()))
        s = ort.InferenceSession(out)
        o = s.run(None, {'mix': mix.numpy(), 'mag': mag.numpy()})
        print('onnx vs torch spec diff', float(np.abs(o[0] - spec.numpy()).max()), 'wave diff', float(np.abs(o[1] - wave.numpy()).max()))
        # reference data for the JavaScript STFT test
        np.save(out.replace('.onnx', '_ref_mix.npy'), mix.numpy())
        np.save(out.replace('.onnx', '_ref_mag.npy'), mag.numpy())
        np.save(out.replace('.onnx', '_ref_out.npy'), ref)
        np.save(out.replace('.onnx', '_ref_spec.npy'), spec.numpy())
        np.save(out.replace('.onnx', '_ref_wave.npy'), wave.numpy())


if __name__ == '__main__':
    main()
