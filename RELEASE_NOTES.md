# music2sid 0.1.0

First version.

- MP3 / FLAC / WAV → C64 SID with AI: Demucs v4 stem separation (drums, bass, vocals, guitar, piano, other), Basic Pitch note detection, drum transcription, tempo/beat/downbeat detection.
- SID instruments chosen by the mod2sid classifier from a cut-out note of each part; envelopes fitted.
- 2, 4, 6, 8, 12 or 16 SIDs; GoatTracker Stereo .sng, C64 GrooveGoat .ggt (split into two files above 8 SIDs); 16 SIDs as two synchronous 8-SID tunes + WAV.
- Preview with 6502/SID emulation, A/B against the original, stems player, piano roll, volume (80 % default).
