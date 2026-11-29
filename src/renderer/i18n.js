// music2sid – UI texts (Deutsch / English)
export const T = {
  de: {
    kiOpt: 'KI-Instrumente erzeugen (Sound-Matching)', kiTip: 'Die Instrumenten-KI baut für jede Spur ein eigenes SID-Instrument: Sie spielt Kandidaten im SID-Emulator (6581 oder 8580, wie eingestellt), vergleicht sie mit einem echten Ton der Spur und verbessert sie Schritt für Schritt. Die Prozentzahl sagt, um wie viel näher das KI-Instrument dem Original kommt als das beste Bibliotheks-Instrument.',
    kiCloser: (n) => `KI · ${n} % näher`,
    kiRunning: (a, b) => `– KI baut Instrumente … ${a}/${b}`, kiGroup: '★ KI-Instrument (für diese Spur gebaut)',
    useTip: 'Diese Spur ins SID übernehmen', useHint: 'Häkchen „SID“: nur diese Spuren werden konvertiert, z. B. nur Bass und Drums. Häkchen „WAV“: diese Spuren speichert „Auswahl als WAV“ einzeln (44,1 kHz Stereo). Mit einem Drum-Modell geht beides auch für einzelne Trommeln.', useNone: 'Mindestens eine Spur muss ins SID.',
    aiModels: 'KI-Modelle', aiSep: 'Trennung', aiVocals: 'Gesang', aiDrums: 'Schlagzeug', reanalyze: 'Neu analysieren', manageModels: 'Modelle …',
    optVocalsStd: 'aus der Trennung', optDsp: 'ohne KI (Frequenzbänder)', slow: 'langsam', dlSize: (mb) => `⇩ ${mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : mb + ' MB'}`,
    download: 'Herunterladen', remove: 'Löschen', installed: 'installiert', builtin: 'eingebaut', cancelDl: 'Abbrechen',
    modelsHead: 'KI-Modelle', modelsIntro: 'Die eingebauten Modelle reichen für alles. Die zusätzlichen Modelle werden beim ersten Gebrauch aus dem GitHub-Release von music2sid geladen und behalten ihre eigene Lizenz. Sie laufen wie alles andere lokal auf deinem Rechner.',
    ncNote: 'LarsNet ist nur für nicht-kommerzielle Nutzung freigegeben (CC BY-NC 4.0).', slowNote: 'RoFormer-Modelle sind auf der CPU sehr langsam: rechne mit einem Vielfachen der Stückdauer.',
    needDownload: (n) => `${n} ist noch nicht geladen.`, colModel: 'Modell', colTask: 'Aufgabe', colLic: 'Lizenz', colSize: 'Größe',
    tasks: { separate: 'Trennung', vocals: 'Gesang', drums: 'Schlagzeug', notes: 'Noten' }, usedModels: 'Verwendet',
    stSeparate2: 'Bessere Trennung', stVocals: 'Gesang freistellen',
    drumStemNames: { kick: 'Kick', bombo: 'Kick', snare: 'Snare', redoblante: 'Snare', toms: 'Toms', hihat: 'HiHat', cymbals: 'Becken', platillos: 'Becken/HiHat' },
    open: 'Musik öffnen', reconvert: 'Neu konvertieren', save: 'Speichern', help: 'Hilfe', info: 'Info',
    dropTitle: 'Musik hier ablegen', dropSub: 'oder „Musik öffnen“ klicken – MP3, FLAC oder WAV (auch OGG, M4A, AIFF)',
    song: 'Song', title: 'Titel', length: 'Länge', tempo: 'Tempo', key: 'Tonart', parts: 'Spuren', channels: 'Kanäle',
    halfTip: 'Halbes Tempo', doubleTip: 'Doppeltes Tempo',
    soundHead: 'Klang', soundMatch: 'Wellenform am Klang anpassen', soundMatchTip: 'Die KI vergleicht das Obertonspektrum jeder Spur mit Dreieck, Sägezahn und Rechteck verschiedener Pulsbreiten und nimmt die passendste SID-Wellenform.',
    noDrums: 'Keine Drums', noVocals: 'Ohne Gesang', cleanGuitar: 'Verzerrte Gitarren clean spielen', cleanGuitarTip: 'Verzerrte E-Gitarren werden nicht nachgebaut: eine cleane SID-Gitarre spielt die erkannte Note (Grundton, auch bei Power-Akkorden).',
    distGuitar: 'verzerrt', distGuitarClean: 'verzerrt → clean', distGuitarTip: 'Verzerrte E-Gitarre erkannt',
    volume: 'Lautstärke (Klick auf den Lautsprecher: stumm)',
    options: 'Einstellungen', model: 'SID-Modell', creativity: 'Kreativität bei „Neu konvertieren“', fitEnv: 'Hüllkurven an die Spuren anpassen',
    useFilter: 'SID-Filter verwenden', poly: 'Akkord-Stimmen je Instrument', polyTip: 'Wie viele gleichzeitige Töne von Gitarre, Piano, Chor und Flächen übernommen werden. Auto: mehr bei mehr SIDs.', auto: 'Auto',
    kiInfo: 'KI', kiAcc: 'Instrumenten-Erkennung (Klassifizierer)', family: 'Familie', classAcc: 'Klasse',
    srcSid: 'SID', srcOrig: 'Original', voice: 'Stimme', solo: 'Solo', mute: 'Stumm',
    arrangement: 'Stimmenverteilung (Spuren → SID-Stimmen)', dropped: 'nicht übernommen', instruments: 'Instrumente',
    colNr: '#', colPart: 'Spur', colKi: 'KI-Erkennung', colInstr: 'SID-Instrument', colOrig: 'Original', colSid: 'SID', colHits: 'Noten',
    manual: 'manuell', learned: 'gelernt', converting: 'Konvertiere …', ready: 'Fertig', decoding: 'Lese Audiodatei …',
    saved: 'Gespeichert', savedTo: 'Gespeichert:', reveal: 'Im Ordner zeigen', errLoad: 'Fehler', notLoaded: 'Noch keine Musik geladen',
    stats: (r) => `${r.sids} · ${r.patterns} Patterns · ${r.instr} Instrumente · SID ${r.size} Bytes`,
    variant: (n) => `Variante ${n}`, merged: 'kombiniert', theme: 'Hell/Dunkel', lang: 'Sprache',
    tabArr: 'Stimmen', tabRoll: 'Noten', tabLib: 'Instrumenten-Bibliothek', libHint: 'Klicke auf ▶ um ein Instrument anzuhören.',
    rollHint: 'Erkannte Noten aller Spuren (Farbe = Spur). Klick setzt die Abspielposition.',
    stemsHead: 'Getrennte Spuren (KI)', stemsEmpty: 'Nach dem Öffnen zerlegt die KI das Stück in Drums, Bass, Gesang, Gitarre, Piano und Rest.', saveStems: 'Als WAV speichern', saveSel: (n) => `Auswahl als WAV (${n})`, saveDrums: 'Alle Drums als WAV', wavTip: 'Diese Spur beim WAV-Export mitspeichern (44,1 kHz Stereo)', wavNone: 'Keine Spur für den WAV-Export angehakt.', drumsNeedModel: 'Einzelne Drums gibt es nur mit einem Drum-Modell (DrumSep oder LarsNet): links unter „Schlagzeug“ wählen und neu analysieren.',
    stemNames: { drums: 'Drums', bass: 'Bass', vocals: 'Gesang', guitar: 'Gitarre', piano: 'Piano', other: 'Rest (Synth, Streicher …)' },
    trunc: 'Achtung: Das Stück passt nicht ganz in den C64-Speicher bzw. die 208 Patterns und wurde gekürzt. Mit weniger SIDs oder weniger Akkord-Stimmen passt mehr hinein.',
    ggtNote: (n) => n === 1 ? '1 SID: gespeichert als .sid (PSID v2) und .sng für GoatTracker 2.' : n === 2 ? '2 SIDs: gespeichert als .sid (PSID v3) und .sng für GoatTracker Stereo.'
      : `${n} SIDs: gespeichert als .sid (PSID v5) und .ggt für C64 GrooveGoat${n === 6 ? ' (als 8-SID-Song, SID 7 und 8 bleiben still)' : ''}.`,
    ovf: 'Hinweis: Tabellen fast voll – einige Effekte wurden vereinfacht.',
    close: 'Schließen', cancel: 'Abbrechen',
    sidChips: 'SID-Chips', sidHint: 'Mehr SIDs = mehr Stimmen (3 je SID): mehr Spuren und Akkorde klingen gleichzeitig. 1 SID: GoatTracker 2 (.sng), 2 SIDs: GoatTracker Stereo (.sng), 4–8 SIDs: C64 GrooveGoat (.ggt). SIDs liegen ab $D400 in Schritten von $20.',
    busyTitle: 'Die KI hört zu …', busyNote: 'Beim ersten Mal und bei langen Stücken dauert das einen Moment (etwa so lange wie das Stück, auf schnellen Rechnern kürzer). Alles läuft lokal auf deinem Rechner.',
    stModels: 'KI-Modelle laden', stSeparate: 'Spuren trennen (Demucs)', stNotes: 'Noten erkennen (Basic Pitch)', stDrums: 'Schlagzeug erkennen', stTempo: 'Tempo und Takt finden', stBuild: 'SID bauen',
    roles: {
      kick: 'Bassdrum', snare: 'Snare', tom: 'Toms', hihat: 'HiHat', cymbal: 'Becken', bass: 'Bass', vocal_lead: 'Gesang (Lead)', vocal_choir: 'Chor',
      guitar_lead: 'Gitarre (Melodie)', guitar_chords: 'Gitarre (Akkorde)', piano_lead: 'Piano (Melodie)', piano_chords: 'Piano (Akkorde)',
      other_lead: 'Synth / Lead', other_chords: 'Flächen / Begleitung',
    },
  },
  en: {
    kiOpt: 'Create AI instruments (sound matching)', kiTip: 'The instrument AI builds an own SID instrument for every part: it plays candidates in the SID emulation (6581 or 8580, as set), compares them with a real note of the part and improves them step by step. The percentage says how much closer the AI instrument comes to the original than the best library instrument.',
    kiCloser: (n) => `AI · ${n} % closer`,
    kiRunning: (a, b) => `– AI is building instruments … ${a}/${b}`, kiGroup: '★ AI instrument (built for this part)',
    useTip: 'Use this part in the SID', useHint: 'Tick “SID”: only these parts are converted, e.g. just bass and drums. Tick “WAV”: “Selection as WAV” saves these parts as single files (44.1 kHz stereo). With a drum model both work for single drums too.', useNone: 'At least one part has to go into the SID.',
    aiModels: 'AI models', aiSep: 'Separation', aiVocals: 'Vocals', aiDrums: 'Drums', reanalyze: 'Analyse again', manageModels: 'Models …',
    optVocalsStd: 'from the separation', optDsp: 'without AI (frequency bands)', slow: 'slow', dlSize: (mb) => `⇩ ${mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : mb + ' MB'}`,
    download: 'Download', remove: 'Delete', installed: 'installed', builtin: 'built in', cancelDl: 'Cancel',
    modelsHead: 'AI models', modelsIntro: 'The built-in models are enough for everything. The additional models are downloaded on first use from the music2sid GitHub release and keep their own licence. Like everything else they run locally on your computer.',
    ncNote: 'LarsNet is licensed for non-commercial use only (CC BY-NC 4.0).', slowNote: 'RoFormer models are very slow on the CPU: expect several times the length of the piece.',
    needDownload: (n) => `${n} has not been downloaded yet.`, colModel: 'Model', colTask: 'Task', colLic: 'Licence', colSize: 'Size',
    tasks: { separate: 'Separation', vocals: 'Vocals', drums: 'Drums', notes: 'Notes' }, usedModels: 'Used',
    stSeparate2: 'Better separation', stVocals: 'Isolating vocals',
    drumStemNames: { kick: 'Kick', bombo: 'Kick', snare: 'Snare', redoblante: 'Snare', toms: 'Toms', hihat: 'Hi-hat', cymbals: 'Cymbals', platillos: 'Cymbals/hi-hat' },
    open: 'Open music', reconvert: 'Convert again', save: 'Save', help: 'Help', info: 'About',
    dropTitle: 'Drop music here', dropSub: 'or click “Open music” – MP3, FLAC or WAV (also OGG, M4A, AIFF)',
    song: 'Song', title: 'Title', length: 'Length', tempo: 'Tempo', key: 'Key', parts: 'Parts', channels: 'Channels',
    halfTip: 'Half tempo', doubleTip: 'Double tempo',
    soundHead: 'Sound', soundMatch: 'Match waveform to the sound', soundMatchTip: 'The AI compares the overtone spectrum of every part with triangle, saw and pulse waves of different widths and takes the closest SID waveform.',
    noDrums: 'No drums', noVocals: 'No vocals', cleanGuitar: 'Play distorted guitars clean', cleanGuitarTip: 'Distorted electric guitars are not imitated: a clean SID guitar plays the detected note (the root, also for power chords).',
    distGuitar: 'distorted', distGuitarClean: 'distorted → clean', distGuitarTip: 'Distorted electric guitar detected',
    volume: 'Volume (click the speaker to mute)',
    options: 'Settings', model: 'SID model', creativity: 'Creativity for “Convert again”', fitEnv: 'Fit envelopes to the parts',
    useFilter: 'Use SID filter', poly: 'Chord voices per instrument', polyTip: 'How many simultaneous notes of guitar, piano, choir and pads are kept. Auto: more with more SIDs.', auto: 'Auto',
    kiInfo: 'AI', kiAcc: 'Instrument recognition (classifier)', family: 'family', classAcc: 'class',
    srcSid: 'SID', srcOrig: 'Original', voice: 'Voice', solo: 'Solo', mute: 'Mute',
    arrangement: 'Voice allocation (parts → SID voices)', dropped: 'not used', instruments: 'Instruments',
    colNr: '#', colPart: 'Part', colKi: 'AI detection', colInstr: 'SID instrument', colOrig: 'Original', colSid: 'SID', colHits: 'Notes',
    manual: 'manual', learned: 'learned', converting: 'Converting …', ready: 'Ready', decoding: 'Reading audio file …',
    saved: 'Saved', savedTo: 'Saved:', reveal: 'Show in folder', errLoad: 'Error', notLoaded: 'No music loaded yet',
    stats: (r) => `${r.sids} · ${r.patterns} patterns · ${r.instr} instruments · SID ${r.size} bytes`,
    variant: (n) => `Variant ${n}`, merged: 'combined', theme: 'Light/Dark', lang: 'Language',
    tabArr: 'Voices', tabRoll: 'Notes', tabLib: 'Instrument library', libHint: 'Click ▶ to listen to an instrument.',
    rollHint: 'Detected notes of all parts (colour = part). Click to set the play position.',
    stemsHead: 'Separated parts (AI)', stemsEmpty: 'After opening, the AI splits the piece into drums, bass, vocals, guitar, piano and the rest.', saveStems: 'Save as WAV', saveSel: (n) => `Selection as WAV (${n})`, saveDrums: 'All drums as WAV', wavTip: 'Include this part in the WAV export (44.1 kHz stereo)', wavNone: 'No part ticked for the WAV export.', drumsNeedModel: 'Single drums need a drum model (DrumSep or LarsNet): choose it on the left under “Drums” and analyse again.',
    stemNames: { drums: 'Drums', bass: 'Bass', vocals: 'Vocals', guitar: 'Guitar', piano: 'Piano', other: 'Other (synth, strings …)' },
    trunc: 'Note: the piece does not fully fit into the C64 memory or the 208 patterns and has been shortened. With fewer SIDs or fewer chord voices more of it fits.',
    ggtNote: (n) => n === 1 ? '1 SID: saved as .sid (PSID v2) and .sng for GoatTracker 2.' : n === 2 ? '2 SIDs: saved as .sid (PSID v3) and .sng for GoatTracker Stereo.'
      : `${n} SIDs: saved as .sid (PSID v5) and .ggt for C64 GrooveGoat${n === 6 ? ' (as an 8-SID song, SID 7 and 8 stay silent)' : ''}.`,
    ovf: 'Note: tables nearly full – some effects were simplified.',
    close: 'Close', cancel: 'Cancel',
    sidChips: 'SID chips', sidHint: 'More SIDs = more voices (3 per SID): more parts and chords sound at the same time. 1 SID: GoatTracker 2 (.sng), 2 SIDs: GoatTracker Stereo (.sng), 4–8 SIDs: C64 GrooveGoat (.ggt). SIDs from $D400 in steps of $20.',
    busyTitle: 'The AI is listening …', busyNote: 'The first time and for long pieces this takes a while (about as long as the piece, less on fast computers). Everything runs locally on your computer.',
    stModels: 'Loading AI models', stSeparate: 'Separating parts (Demucs)', stNotes: 'Detecting notes (Basic Pitch)', stDrums: 'Detecting drums', stTempo: 'Finding tempo and bars', stBuild: 'Building the SID',
    roles: {
      kick: 'Kick', snare: 'Snare', tom: 'Toms', hihat: 'Hi-hat', cymbal: 'Cymbal', bass: 'Bass', vocal_lead: 'Lead vocal', vocal_choir: 'Choir',
      guitar_lead: 'Guitar (melody)', guitar_chords: 'Guitar (chords)', piano_lead: 'Piano (melody)', piano_chords: 'Piano (chords)',
      other_lead: 'Synth / lead', other_chords: 'Pads / backing',
    },
  },
};

export const CLASS_NAMES = {
  de: { kick: 'Bassdrum', snare: 'Snare', hihat: 'HiHat', cymbal: 'Becken', tom: 'Tom', perc: 'Perkussion', bass: 'Bass', lead: 'Lead',
    pad: 'Fläche', strings: 'Streicher', brass: 'Blechbläser', wood: 'Holzbläser', guitar: 'Gitarre', keys: 'Tasten', bell: 'Glocke',
    choir: 'Chor', chord: 'Akkord', fx: 'Effekt', speech: 'Stimme', beat: 'Drum-Loop' },
  en: { kick: 'Kick', snare: 'Snare', hihat: 'Hi-hat', cymbal: 'Cymbal', tom: 'Tom', perc: 'Percussion', bass: 'Bass', lead: 'Lead',
    pad: 'Pad', strings: 'Strings', brass: 'Brass', wood: 'Woodwind', guitar: 'Guitar', keys: 'Keys', bell: 'Bell',
    choir: 'Choir', chord: 'Chord', fx: 'FX', speech: 'Voice', beat: 'Drum loop' },
};

export const HELP = {
  de: `<h2>So funktioniert music2sid</h2>
<ol>
<li><b>Musik öffnen</b> oder per Drag &amp; Drop ins Fenster ziehen: MP3, FLAC oder WAV (auch OGG, M4A, AIFF).</li>
<li><b>Spuren trennen:</b> Die KI <i>Demucs</i> (Meta, MIT-Lizenz) zerlegt das Stück in sechs Spuren: Drums, Bass, Gesang, Gitarre, Piano und Rest (Synth, Streicher, Bläser …). Jede Spur kannst du einzeln anhören und als WAV speichern.</li>
<li><b>Noten erkennen:</b> Die KI <i>Basic Pitch</i> (Spotify, Apache-2.0) findet in jeder Spur die Noten mit Anschlag, Länge, Tonhöhe und Lautstärke, auch mehrstimmig. Aus jeder Spur wird eine Melodie-Stimme (die oberste, lauteste Linie, beim Bass die tiefste) und bis zu sechs Akkord-Stimmen. Beim Gesang heißt das: <b>Lead</b> und <b>Chor</b>.</li>
<li><b>Schlagzeug:</b> In der Drum-Spur werden Bassdrum, Snare, Toms, HiHat und Becken getrennt erkannt.</li>
<li><b>Tempo und Takt</b> werden aus den Anschlägen bestimmt. Die Noten landen auf einem 16tel-Raster. Liegt das Tempo daneben (halb oder doppelt), korrigierst du es links mit ½ bzw. ×2 oder trägst es ein.</li>
<li><b>SID-Instrumente:</b> Für jede Spur schneidet music2sid einen typischen Ton aus und lässt ihn vom Klassifizierer aus mod2sid anhören. Der wählt ein SID-Instrument aus der Bibliothek (über 160 Instrumente) und passt die Hüllkurve an. In der Tabelle kannst du jedes Instrument tauschen und Original und SID vergleichen.</li>
<li><b>1, 2, 4, 6 oder 8 SIDs</b> (3 bis 24 Stimmen). Bei wenigen Stimmen entscheidet der Arranger, was wichtig ist: Gesang bzw. Melodie, Bass, Bassdrum und Snare zuerst, dann Begleitung. Drums werden mit Bass oder Melodie auf einer Stimme kombiniert.</li>
<li><b>Vorhören</b> mit eingebautem 6502- und SID-Emulator (6581/8580), A/B-Vergleich mit dem Original, Stimmen stumm/solo, Lautstärke (Standard 80 %).</li>
<li><b>KI-Instrumente:</b> Für jede Spur baut die Instrumenten-KI im Hintergrund ein eigenes SID-Instrument (Wellenformen, Pulsbreite, Hüllkurve, Filter; bei Drums Rauschen, Körper und Tonhöhen-Abfall). Sie probiert Hunderte Varianten im SID-Emulator des eingestellten Chips (6581/8580) und vergleicht sie mit einem echten Ton der Spur. Ist das Ergebnis deutlich näher am Original als die Bibliothek, wird es automatisch verwendet (Markierung „KI“ in der Tabelle).</li>
<li><b>Spuren auswählen:</b> Bei den getrennten Spuren entscheidet das Häkchen „SID“, was konvertiert wird, z. B. nur Bass und Drums. Mit DrumSep oder LarsNet auch einzelne Trommeln. Das Häkchen „WAV“ legt fest, welche Spuren „Auswahl als WAV“ speichert (44,1 kHz Stereo, eine Datei pro Spur); „Alle Drums als WAV“ speichert jede Trommel einzeln.</li>
<li><b>KI-Modelle:</b> Links wählst du, welche KI trennt (Demucs 6s, Demucs ft oder BS-RoFormer), ob ein Spezialmodell den Gesang freistellt (Mel-Band RoFormer) und wie das Schlagzeug zerlegt wird (DrumSep, LarsNet oder ohne KI). Zusatzmodelle werden beim ersten Gebrauch geladen. Mit „Neu analysieren“ vergleichst du die Ergebnisse.</li>
<li><b>Speichern:</b> .sid (eigener GoatTracker-kompatibler Player ab $1000) und je nach SID-Anzahl .sng für GoatTracker 2 (1 SID), GoatTracker Stereo (2 SIDs) oder .ggt für C64 GrooveGoat (4–8 SIDs, 6 SIDs als 8-SID-Song).</li>
</ol>
<h3>Gut zu wissen</h3>
<ul>
<li>Die KI läuft komplett auf deinem Rechner, es wird nichts hochgeladen.</li>
<li>Gesang wird als Melodie gespielt (Lead-Instrument), Text kann der SID nicht.</li>
<li>Das Ergebnis ist eine Umsetzung, keine perfekte Kopie: Erkennung von Noten in dichten Mischungen ist schwer. Klare Aufnahmen mit wenigen Instrumenten klappen am besten.</li>
</ul>`,
  en: `<h2>How music2sid works</h2>
<ol>
<li><b>Open music</b> or drag &amp; drop it onto the window: MP3, FLAC or WAV (also OGG, M4A, AIFF).</li>
<li><b>Separation:</b> the AI <i>Demucs</i> (Meta, MIT licence) splits the piece into six parts: drums, bass, vocals, guitar, piano and other (synth, strings, brass …). You can listen to every part and save it as WAV.</li>
<li><b>Note detection:</b> the AI <i>Basic Pitch</i> (Spotify, Apache-2.0) finds the notes of every part with onset, length, pitch and velocity, also polyphonic. Each part gives one melody voice (the top, loudest line; the lowest for the bass) and up to six chord voices. For vocals this means <b>lead</b> and <b>choir</b>.</li>
<li><b>Drums:</b> kick, snare, toms, hi-hat and cymbals are detected separately in the drum part.</li>
<li><b>Tempo and bars</b> come from the onsets; notes are placed on a 16th grid. If the tempo is off (half or double), fix it on the left with ½ or ×2 or type it in.</li>
<li><b>SID instruments:</b> for every part music2sid cuts out a typical note and lets the mod2sid classifier listen to it. It picks a SID instrument from the library (more than 160) and fits the envelope. In the table you can swap every instrument and compare original and SID.</li>
<li><b>1, 2, 4, 6 or 8 SIDs</b> (3 to 24 voices). With few voices the arranger decides what matters: vocal or melody, bass, kick and snare first, then the backing. Drums are combined with bass or melody on one voice.</li>
<li><b>Preview</b> with the built-in 6502 and SID emulator (6581/8580), A/B against the original, mute/solo voices, volume (default 80 %).</li>
<li><b>AI instruments:</b> for every part the instrument AI builds its own SID instrument in the background (waveforms, pulse width, envelope, filter; for drums noise, body and pitch drop). It tries hundreds of variants in the SID emulation of the chosen chip (6581/8580) and compares them with a real note of the part. If the result is clearly closer to the original than the library, it is used automatically (“AI” tag in the table).</li>
<li><b>Choosing parts:</b> in the separated parts the “SID” tick decides what is converted, e.g. only bass and drums. With DrumSep or LarsNet also single drums. The “WAV” tick decides which parts “Selection as WAV” saves (44.1 kHz stereo, one file per part); “All drums as WAV” saves every drum separately.</li>
<li><b>AI models:</b> on the left you choose which AI separates (Demucs 6s, Demucs ft or BS-RoFormer), whether a special model isolates the vocals (Mel-Band RoFormer) and how the drums are split (DrumSep, LarsNet or without AI). Additional models are downloaded on first use. Use “Analyse again” to compare the results.</li>
<li><b>Save:</b> .sid (own GoatTracker-compatible player at $1000) and, depending on the SID count, .sng for GoatTracker 2 (1 SID), GoatTracker Stereo (2 SIDs) or .ggt for C64 GrooveGoat (4–8 SIDs, 6 SIDs as an 8-SID song).</li>
</ol>
<h3>Good to know</h3>
<ul>
<li>The AI runs entirely on your computer, nothing is uploaded.</li>
<li>Vocals are played as a melody (lead instrument); the SID cannot sing lyrics.</li>
<li>The result is an arrangement, not a perfect copy: detecting notes in dense mixes is hard. Clear recordings with few instruments work best.</li>
</ul>`,
};
