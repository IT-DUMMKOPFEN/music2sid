// music2sid – AI model registry (built-in and optional models)
// (c) IT-DUMMKOPFEN, GPL-3.0
// Optional models are downloaded on first use from the release "models-v2" of the music2sid repository
// (exported by .github/workflows/models2.yml). Each model keeps its own licence.

export const MODEL_BASE = 'https://github.com/IT-DUMMKOPFEN/music2sid/releases/download/models-v2/';

export const MODELS = {
  htdemucs_6s: {
    short: 'Demucs 6s',
    task: 'separate', builtin: true, files: ['htdemucs_6s.json', 'htdemucs_6s.onnx'], sizeMB: 115,
    name: 'Demucs v4 – htdemucs_6s', by: 'Meta (Défossez et al.)', license: 'MIT',
    de: '6 Spuren: Drums, Bass, Gesang, Gitarre, Piano, Rest. Schnell, Standard.',
    en: '6 parts: drums, bass, vocals, guitar, piano, other. Fast, default.',
  },
  htdemucs_ft: {
    short: 'Demucs ft',
    task: 'separate', files: ['htdemucs_ft.json', 'htdemucs_ft_0.onnx', 'htdemucs_ft_1.onnx', 'htdemucs_ft_2.onnx', 'htdemucs_ft_3.onnx'], sizeMB: 700,
    name: 'Demucs v4 – htdemucs_ft', by: 'Meta (Défossez et al.)', license: 'MIT', speed: 3,
    de: 'Vier fein abgestimmte Modelle, je eins für Drums, Bass, Rest und Gesang. Sauberer als 6s, etwa dreimal so langsam. Gitarre und Piano kommen weiter aus htdemucs_6s.',
    en: 'Four fine-tuned models, one each for drums, bass, other and vocals. Cleaner than 6s, about three times slower. Guitar and piano still come from htdemucs_6s.',
  },
  bs_roformer: {
    short: 'BS-RoFormer',
    task: 'separate', files: ['bs_roformer.json', 'bs_roformer.onnx', 'bs_roformer.onnx.data'], sizeMB: 530,
    name: 'BS-RoFormer (4 Spuren / 4 stems)', by: 'ZFTurbo (MVSep), Architektur ByteDance / lucidrains', license: 'MIT', speed: 30,
    de: 'Band-Split-RoPE-Transformer, eins der besten Trennmodelle für Drums, Bass, Gesang und Rest. Sehr langsam auf der CPU. Gitarre und Piano kommen weiter aus htdemucs_6s.',
    en: 'Band-split RoPE transformer, one of the best models for drums, bass, vocals and other. Very slow on the CPU. Guitar and piano still come from htdemucs_6s.',
  },
  melband_kim: {
    short: 'Mel-Band RoFormer',
    task: 'vocals', files: ['melband_kim.json', 'melband_kim.onnx', 'melband_kim.onnx.data'], sizeMB: 920,
    name: 'Mel-Band RoFormer – Vocals', by: 'Kimberley Jensen (Training mit ZFTurbo-Code)', license: 'MIT / GPL-3.0', speed: 30,
    de: 'Stellt den Gesang besonders sauber frei (weniger Instrumente im Gesang). Sehr langsam auf der CPU.',
    en: 'Isolates vocals particularly cleanly (less instrument bleed). Very slow on the CPU.',
  },
  drumsep: {
    short: 'DrumSep',
    task: 'drums', files: ['drumsep.json', 'drumsep.onnx', 'drumsep.onnx.data'], sizeMB: 335,
    name: 'DrumSep', by: 'Iñaki Goyeneche (inagoy)', license: 'MIT', speed: 1,
    de: 'Zerlegt die Drum-Spur in Kick, Snare, Becken und Toms. Jede Trommel bekommt ihre eigene Anschlag-Erkennung.',
    en: 'Splits the drum part into kick, snare, cymbals and toms. Every drum gets its own onset detection.',
  },
  larsnet: {
    short: 'LarsNet',
    task: 'drums', files: ['larsnet.json', 'larsnet_kick.onnx', 'larsnet_snare.onnx', 'larsnet_toms.onnx', 'larsnet_hihat.onnx', 'larsnet_cymbals.onnx'], sizeMB: 200,
    name: 'LarsNet', by: 'A. I. Mezza et al., Politecnico di Milano', license: 'CC BY-NC 4.0', nc: true, speed: 1,
    de: 'Zerlegt die Drum-Spur in Kick, Snare, Toms, HiHat und Becken. Nur für nicht-kommerzielle Nutzung.',
    en: 'Splits the drum part into kick, snare, toms, hi-hat and cymbals. Non-commercial use only.',
  },
  basic_pitch: {
    short: 'Basic Pitch',
    task: 'notes', builtin: true, files: ['basic_pitch.onnx'], sizeMB: 0.2,
    name: 'Basic Pitch', by: 'Spotify', license: 'Apache-2.0',
    de: 'Notenerkennung (mehrstimmig).', en: 'Note detection (polyphonic).',
  },
};

export const DEFAULT_AI = { separate: 'htdemucs_6s', vocals: 'none', drums: 'drumsep_or_dsp' };
