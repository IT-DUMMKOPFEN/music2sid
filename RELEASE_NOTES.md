# music2sid 0.2.0

## Neu / New

- **KI-Instrumente (Sound-Matching):** Für jede Spur baut eine Instrumenten-KI ein eigenes SID-Instrument (Wellenformen, Pulsbreite, ADSR, Filter; Drums mit Rauschen, Körper und Tonhöhen-Abfall) im Emulator des gewählten Chips. / An instrument AI builds an own SID instrument for every part in the emulation of the chosen chip.
- **6581 / 8580 umschaltbar, 8580 als Standard.** / Switchable 6581/8580, 8580 by default.
- **Zusätzliche KI-Modelle (Download beim ersten Gebrauch):** Demucs htdemucs_ft, BS-RoFormer, Mel-Band RoFormer (Gesang), DrumSep, LarsNet. / Optional models downloaded on first use.
- **Spuren auswählen:** Häkchen „SID“ – nur gewählte Spuren (auch einzelne Trommeln) kommen ins SID. / Choose which parts (and single drums) go into the SID.
- **WAV-Export:** gewählte Spuren einzeln und alle Drums einzeln, 44,1 kHz Stereo. / WAV export of selected parts and of every drum.
- **SID-Anzahl 1, 2, 4, 6 oder 8** (1 SID: GoatTracker 2 .sng). / 1, 2, 4, 6 or 8 SIDs.
- Einzelne Downloads für macOS (arm64/x64), Windows (Installer/Portable) und Linux (AppImage/deb). / Separate downloads per system.
- **KI-Drums klingen nach Drums:** kein Sustain mehr (der Ton hängt nicht bis zum nächsten Schlag), kein Filter (den hat im Song nur eine Stimme), klassische C64-Drum-Rezepte als Startpunkte, Vergleich der Lautstärkekurve, saubere Einzelschläge als Vorlage, Bassdrum aus der Drum-Spur nur im Bassbereich verglichen. / AI drums decay by themselves, need no filter, start from classic C64 recipes and are matched on isolated hits.
- KI-Drums: Schläge, auf die schnell der nächste folgt, werden bis zum nächsten Schlag im Klang und danach nur noch in der Lautstärke verglichen (mit typischem Ausklingen je Trommel); zusätzlicher Brumm/Rauschen zählt stärker als fehlende Obertöne. Handtrommeln (Conga, Djembe) werden als Toms erkannt. / AI drums are matched up to the next hit and by loudness after it; hand drums are detected as toms.
- Tempo-Erkennung bei kurzen Stücken und krummen Perioden verbessert (z. B. 129 statt 103 BPM); Bassdrum mit Rausch-Klick wird nicht mehr als Snare erkannt; DrumSep: elektronische Hi-Hats aus der Tom-Spur werden Hi-Hats. / Better tempo, kick/snare and DrumSep hi-hat detection.
- Analysewerkzeug für SID-Dateien (`tools/refsid.mjs`), Wiedergabe von Multispeed-Tunes. / SID analysis tool, multispeed playback.

# music2sid 0.1.0

First version: MP3 / FLAC / WAV → C64 SID with Demucs stem separation, Basic Pitch note detection, drum and tempo detection, mod2sid classifier, arranger and player.
