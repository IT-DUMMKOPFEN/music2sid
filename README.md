<p align="center"><img src="build/icon.png" width="160" alt="music2sid"></p>

# music2sid

**Musik → C64-SID**: MP3, FLAC oder WAV öffnen, die KI zerlegt das Stück in Spuren (Drums, Bass, Gesang, Gitarre, Piano, Rest), erkennt die Noten, ordnet passende SID-Instrumente zu und baut daraus ein SID für **1, 2, 4, 6 oder 8 SIDs**, dazu GoatTracker- bzw. C64-GrooveGoat-Songs zum Weiterbearbeiten.
App für **macOS (Apple Silicon + Intel), Windows und Linux**, Oberfläche Deutsch/Englisch, kostenlos und quelloffen (GPL-3.0). *Done by IT-DUMMKOPFEN.*

[English below](#english)

![music2sid](docs/screenshot.png)

---

## Funktionen

- **Einlesen**: MP3, FLAC, WAV (auch OGG, M4A, AIFF). Per Drag & Drop oder „Musik öffnen“.
- **Spuren trennen (KI)**: Standard ist [Demucs v4](https://github.com/facebookresearch/demucs) (`htdemucs_6s`, Meta, MIT-Lizenz) trennt **Drums, Bass, Gesang, Gitarre, Piano und Rest** (Synth, Streicher, Bläser …). Jede Spur lässt sich einzeln anhören und als WAV speichern.
- **Zusätzliche KI-Modelle** (wählbar, werden beim ersten Gebrauch aus dem Release [models-v2](https://github.com/IT-DUMMKOPFEN/music2sid/releases/tag/models-v2) geladen, jedes behält seine eigene Lizenz):

  | Modell | Aufgabe | Lizenz | Größe |
  |---|---|---|---|
  | Demucs htdemucs_ft (Meta) | bessere Trennung von Drums, Bass, Gesang (etwa 3× so langsam) | MIT | 700 MB |
  | BS-RoFormer (ZFTurbo) | eins der besten Trennmodelle für Drums, Bass, Gesang (auf der CPU sehr langsam) | MIT | 530 MB |
  | Mel-Band RoFormer Vocals (Kimberley Jensen) | Gesang besonders sauber freistellen (sehr langsam) | MIT / GPL-3.0 | 920 MB |
  | DrumSep (inagoy) | Drums → Kick, Snare, Becken, Toms | MIT | 335 MB |
  | LarsNet (Politecnico di Milano) | Drums → Kick, Snare, Toms, HiHat, Becken | CC BY-NC 4.0 (nur nicht-kommerziell) | 200 MB |

  Gitarre und Piano kommen immer aus htdemucs_6s. Mit „Neu analysieren“ lassen sich die Ergebnisse vergleichen. Mit einem Drum-Modell bekommt jede Trommel ihre eigene Anschlag-Erkennung, dazu werden Übersprechungen zwischen den Trommeln herausgefiltert.
- **Noten erkennen (KI)**: [Basic Pitch](https://github.com/spotify/basic-pitch) (Spotify, Apache-2.0) erkennt in jeder Spur die Noten mit Anschlag, Länge, Tonhöhe und Lautstärke, auch mehrstimmig.
  - Aus jeder Spur entsteht eine **Melodie-Stimme** (die oberste, lauteste Linie, beim Bass die tiefste) und bis zu sechs **Akkord-Stimmen**.
  - Beim Gesang heißt das **Lead** und **Chor**.
- **Schlagzeug**: In der Drum-Spur werden Bassdrum, Snare, Toms, HiHat (offen/geschlossen) und Becken in drei Frequenzbändern getrennt erkannt.
- **Tempo und Takt**: Das Tempo kommt aus der Autokorrelation der Anschläge, die Schläge aus einem Dynamic-Programming-Beat-Tracker, der Takt-Anfang aus Bassdrum und Bass. Die Noten werden auf ein 16tel-Raster gelegt. Liegt das Tempo falsch, korrigierst du es mit ½ oder ×2 oder trägst es ein.
- **SID-Instrumente**: Für jede Spur schneidet music2sid einen typischen, möglichst freistehenden Ton aus. Der KI-Klassifizierer aus [mod2sid](https://github.com/IT-DUMMKOPFEN/mod2sid) hört ihn sich an und wählt innerhalb der Instrumentenfamilie der Spur ein Instrument aus der Bibliothek (über 160 SID-Instrumente). Die Hüllkurve (ADSR) wird an den Ton angepasst.
  - Die Tonhöhe kommt aus der Notenerkennung, so gibt es keine Oktavfehler.
  - Jedes Instrument lässt sich tauschen, Original und SID kannst du vergleichen. Die App lernt deine Wahl.
- **1, 2, 4, 6 oder 8 SIDs** (3 bis 24 Stimmen):
  - Bei wenigen Stimmen bevorzugt der Arranger Gesang bzw. Melodie, Bass, Bassdrum und Snare. Drums werden mit Bass oder Melodie auf einer Stimme kombiniert.
  - „Akkord-Stimmen je Instrument“ steuert, wie viel Begleitung übernommen wird (Auto: mehr bei mehr SIDs).
- **Vorhören** mit eingebautem 6502- und SID-Emulator (6581/8580): A/B-Vergleich mit dem Original (zeitlich synchron), Stimmen stumm/solo, Oszilloskop, Notenansicht, **Lautstärkeregler (Standard 80 %)**.
- **KI-Instrumente (Sound-Matching)**: Für jede Spur baut eine Instrumenten-KI im Hintergrund ein eigenes SID-Instrument: Wellenform-Abfolge, Pulsbreite und Modulation, ADSR, Filter und Filterfahrt, bei Drums Rauschen, Körper und Tonhöhen-Abfall. Sie spielt Hunderte Kandidaten im SID-Emulator des gewählten Chips (8580 oder 6581) und vergleicht sie mit einem echten Ton der Spur (Log-Mel-Spektrogramm über die Zeit). Ist das Ergebnis deutlich näher als das beste Bibliotheks-Instrument, wird es verwendet. Code: `src/core/soundmatch.js`, `src/core/kiinstr.js`, läuft in Web Workern.
- **Spuren auswählen**: Bei den getrennten Spuren entscheidet ein Häkchen „SID“, was konvertiert wird, z. B. nur Bass und Drums. Mit DrumSep oder LarsNet lassen sich auch einzelne Trommeln wählen. Die frei werdenden Stimmen bekommen die übrigen Spuren. Mit dem Häkchen „WAV“ speichert „Auswahl als WAV“ die gewählten Spuren einzeln (44,1 kHz Stereo), „Alle Drums als WAV“ jede Trommel als eigene Datei (mit DrumSep oder LarsNet).
- **Speichern**:

  | SIDs | Dateien |
  |---|---|
  | 1 | `.sid` (PSID v2) + `.sng` für GoatTracker 2 |
  | 2 | `.sid` (PSID v3, zweiter SID auf $D420) + `.sng` für GoatTracker Stereo |
  | 4, 6, 8 | `.sid` (PSID v5, SIDs ab $D400 in $20-Schritten) + `.ggt` für C64 GrooveGoat (6 SIDs als 8-SID-Song) |

  Der Player liegt ab $1000 und ist GoatTracker-kompatibel.

## Installation

Einzelne Downloads (kein ZIP) unter **[Releases → latest](https://github.com/IT-DUMMKOPFEN/music2sid/releases/tag/latest)**. Diese Seite wird bei jeder Änderung neu gebaut. Versionen (`v…`) stehen unter [Releases](https://github.com/IT-DUMMKOPFEN/music2sid/releases):

| System | Datei |
|---|---|
| macOS Apple Silicon | `music2sid-…-mac-arm64.dmg` |
| macOS Intel | `music2sid-…-mac-x64.dmg` |
| Windows 10/11 | `music2sid-…-win-x64-setup.exe` (Installer) oder `…-portable.exe` |
| Linux | `music2sid-…-linux-x86_64.AppImage` (`chmod +x`) oder `…-linux-amd64.deb` |

Die KI-Modelle (rund 115 MB) sind in der App enthalten. Alles läuft lokal auf deinem Rechner, es wird nichts hochgeladen.

Die Programme sind nicht signiert:
- **macOS:** beim ersten Start Rechtsklick → Öffnen, oder `xattr -cr /Applications/music2sid.app`
- **Windows:** bei der SmartScreen-Warnung „Weitere Informationen“ → „Trotzdem ausführen“

## Selbst bauen

```bash
npm install
# KI-Modelle nach ./models (aus dem Release models-v1, siehe unten)
gh release download models-v1 -R IT-DUMMKOPFEN/music2sid -D models
npm start                          # App starten
npm run dist:mac                   # macOS arm64 + x64 (auf einem Mac)
npm run dist:win                   # Windows Installer + Portable
npm run dist:linux                 # AppImage + deb
node tools/test/selftest.mjs       # Kern-Selbsttest (ohne Modelle)
node tools/cli.mjs lied.mp3 --sids 4 --out ausgabe --render 30   # Kommandozeile (braucht ffmpeg)
```

GitHub Actions baut bei jedem Push auf `main` für macOS (arm64 + x64), Windows und Linux (`.github/workflows/build.yml`); ein Tag `v*` erstellt ein Release.

### KI-Modelle

`.github/workflows/models.yml` exportiert die Modelle einmalig nach ONNX und legt sie ins Release `models-v1`:

- `tools/models/export_demucs.py` lädt `htdemucs_6s`, exportiert nur das Netz (Opset 17). STFT und iSTFT laufen in JavaScript (`src/core/audio/demucs.js`), genau wie in Demucs selbst. Mit `--check` vergleicht das Skript ONNX und PyTorch.
- Basic Pitch bringt sein ONNX-Modell im Python-Paket mit (`nmp.onnx`).

`.github/workflows/models2.yml` exportiert die Zusatzmodelle mit `tools/models/export_models.py` ins Release `models-v2`. Jeder Export prüft ONNX gegen PyTorch und die Hülle (STFT außerhalb) gegen das Originalmodell. RoFormer-Modelle werden mit 4-s-Abschnitten exportiert, weil die Aufmerksamkeit über die Zeit sonst zu viel Speicher für WebAssembly braucht. Große Modelle liegen als ONNX External Data vor (`.onnx.data`).

Die Modelle laufen mit [ONNX Runtime Web](https://onnxruntime.ai/) (WebAssembly, MIT) in einem eigenen Prozess. Das funktioniert ohne native Erweiterungen gleich auf allen Systemen.

Geprüft: Die JavaScript-STFT/iSTFT um Demucs stimmt mit PyTorch überein (max. Abweichung 1e-5). Die Basic-Pitch-Nachbearbeitung liefert dieselben Noten wie das Original-Python-Paket.

## Technik

| Teil | Datei |
|---|---|
| Ablauf Audio → KI → virtuelles Modul → SID | `src/core/music.js` |
| Demucs: STFT, Segmente mit Überblendung, iSTFT, Modell-Bags (htdemucs_ft), DrumSep | `src/core/audio/demucs.js` |
| BS-/Mel-Band-RoFormer, LarsNet, STFT wie in PyTorch | `src/core/audio/roformer.js`, `larsnet.js`, `stft.js` |
| Modell-Liste, Laden, Download | `src/core/models.js`, `src/main/models.mjs`, `src/main/main.cjs` |
| Basic Pitch: Inferenz und Notenbildung | `src/core/audio/notes.js` |
| Schlagzeug-Erkennung | `src/core/audio/drums.js` |
| Tempo, Beats, Takt-Anfang | `src/core/audio/tempo.js` |
| Spuren → Melodie/Akkord-Kanäle, Instrument-Samples, Patterns | `src/core/audio/transcribe.js` |
| KI-Prozess (ONNX Runtime Web) | `src/main/ai-worker.mjs`, `src/main/ort.mjs` |
| Klassifizierer, Bibliothek, Arranger, Player, SID-Emulation, SNG/GGT | aus mod2sid (`src/core/*.js`) |
| Electron-App | `src/main/`, `src/renderer/` |

**Grenzen:** Notenerkennung in dichten Mischungen ist schwer. Klare Aufnahmen mit wenigen Instrumenten werden am besten. Der SID hat keine Lautstärke pro Stimme, die Dynamik läuft über das Sustain-Level. Gesang wird als Melodie gespielt. Das Tempo ist im SID konstant, Stücke mit freiem Tempo laufen deshalb auseinander.

## Lizenz und Credits

GPL-3.0, siehe [LICENSE](LICENSE).

- Demucs v4 / htdemucs_6s, htdemucs_ft: Meta Platforms, MIT-Lizenz (Code und Gewichte)
- BS-RoFormer (4 Spuren): ZFTurbo, MIT · Mel-Band RoFormer Vocals: Kimberley Jensen, MIT/GPL-3.0 · Code der RoFormer: ZFTurbo/Music-Source-Separation-Training und lucidrains/BS-RoFormer, MIT
- DrumSep: Iñaki Goyeneche (inagoy), MIT · LarsNet: A. I. Mezza et al., Politecnico di Milano, CC BY-NC 4.0 (nur nicht-kommerziell; wird getrennt von der App geladen)
- Basic Pitch: Spotify AB, Apache-2.0 (die Notenbildung in `notes.js` ist eine Portierung)
- ONNX Runtime Web: Microsoft, MIT
- SID-Teil aus [mod2sid](https://github.com/IT-DUMMKOPFEN/mod2sid) (IT-DUMMKOPFEN, GPL-3.0). SNG-Format von GoatTracker 2 (Lasse Öörni / Cadaver), GGT-Format von [C64 GrooveGoat](https://github.com/IT-DUMMKOPFEN/C64GrooveGoat)

---

## English

**music2sid** turns music (**MP3, FLAC, WAV**, also OGG/M4A/AIFF) into **C64 SID music** on **1, 2, 4, 6 or 8 SIDs**, plus GoatTracker (.sng) or C64 GrooveGoat (.ggt) songs. It is an Electron app for macOS (Apple Silicon + Intel), Windows and Linux, free and open source (GPL-3.0).

- **AI stem separation** with Demucs v4 (`htdemucs_6s`, MIT): drums, bass, vocals, guitar, piano, other. You can listen to every stem and save it as WAV.
- **Optional models** (downloaded on first use, each keeps its licence): htdemucs_ft (MIT), BS-RoFormer (MIT), Mel-Band RoFormer vocals (MIT/GPL-3.0), DrumSep (MIT) and LarsNet (CC BY-NC 4.0, non-commercial only). Drum models give every drum its own onset detection.
- **AI note detection** with Basic Pitch (Apache-2.0), polyphonic. Every stem becomes a melody voice and up to six chord voices; for vocals that is **lead** and **choir**.
- **Drums**: kick, snare, toms, hi-hat (open/closed) and cymbals. **Tempo, beats and downbeat** are detected and the notes are put on a 16th grid. The tempo can be halved, doubled or typed in.
- **SID instruments**: a typical note of every part is cut out and classified by the mod2sid AI within the part's instrument family. The envelope is fitted. The pitch comes from the note detection, so there are no octave errors. Instruments can be swapped, and the app learns your choices.
- **1–8 SIDs**: the arranger prefers vocal/melody, bass, kick and snare when voices are scarce. “Chord voices per instrument” sets how much of the backing is kept.
- **Preview** with the built-in 6502 + SID emulator (6581/8580), time-synchronous A/B against the original, mute/solo, piano-roll view, **volume slider (default 80 %)**.
- **Files**: 1 SID → PSID v2 + GoatTracker 2 .sng. 2 SIDs → PSID v3 + GoatTracker Stereo .sng. 4/6/8 → PSID v5 + C64 GrooveGoat .ggt (6 as an 8-SID song).
- Models run locally with ONNX Runtime Web (WebAssembly) in a separate process; nothing is uploaded. The JavaScript STFT/iSTFT around Demucs matches PyTorch (max. difference 1e-5), and the Basic Pitch post-processing gives the same notes as the original Python package.

AI instruments: an instrument AI builds an own SID instrument for every part by sound matching in the SID emulation of the chosen chip (8580 or 6581) and uses it where it is clearly closer to the original than the library.

Choosing parts: a “SID” tick on every separated part (and on single drums with a drum model) decides what is converted, e.g. only bass and drums.

Installation: single downloads (no ZIP) under [Releases → latest](https://github.com/IT-DUMMKOPFEN/music2sid/releases/tag/latest). The apps are unsigned: on macOS right-click → Open (or `xattr -cr /Applications/music2sid.app`), on Windows “More info” → “Run anyway”.
