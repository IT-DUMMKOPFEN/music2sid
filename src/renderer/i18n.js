// music2sid – UI texts (Deutsch / English)
export const T = {
  de: {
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
    stemsHead: 'Getrennte Spuren (KI)', stemsEmpty: 'Nach dem Öffnen zerlegt die KI das Stück in Drums, Bass, Gesang, Gitarre, Piano und Rest.', saveStems: 'Als WAV speichern',
    stemNames: { drums: 'Drums', bass: 'Bass', vocals: 'Gesang', guitar: 'Gitarre', piano: 'Piano', other: 'Rest (Synth, Streicher …)' },
    trunc: 'Achtung: Das Stück passt nicht ganz in den C64-Speicher bzw. die 208 Patterns und wurde gekürzt. Mit weniger SIDs oder weniger Akkord-Stimmen passt mehr hinein.',
    ggtNote: (n) => n === 2 ? '2 SIDs: gespeichert als .sid (PSID v3) und .sng für GoatTracker Stereo.'
      : n <= 8 ? `${n} SIDs: gespeichert als .sid (PSID v5) und .ggt für C64 GrooveGoat${n === 6 ? ' (als 8-SID-Song, SID 7 und 8 bleiben still)' : ''}.`
        : n === 12 ? '12 SIDs: eine .sid (PSID v5, $D400–$D560). GrooveGoat kann höchstens 8 SIDs, deshalb zwei .ggt: _A (SID 1–8) und _B (SID 9–12).'
          : '16 SIDs: PSID v5 beschreibt höchstens 15 SIDs. Gespeichert werden zwei gleichzeitig startende 8-SID-Tunes _A.sid und _B.sid (und zwei .ggt) plus eine WAV-Aufnahme aller 16 SIDs.',
    ovf: 'Hinweis: Tabellen fast voll – einige Effekte wurden vereinfacht.',
    close: 'Schließen', cancel: 'Abbrechen',
    sidChips: 'SID-Chips', sidHint: 'Mehr SIDs = mehr Stimmen (3 je SID): mehr Spuren und Akkorde klingen gleichzeitig. 2 SIDs: GoatTracker Stereo (.sng), 4–8 SIDs: C64 GrooveGoat (.ggt), 12/16 SIDs: siehe Hinweis nach dem Konvertieren.',
    busyTitle: 'Die KI hört zu …', busyNote: 'Beim ersten Mal und bei langen Stücken dauert das einen Moment (etwa so lange wie das Stück, auf schnellen Rechnern kürzer). Alles läuft lokal auf deinem Rechner.',
    stModels: 'KI-Modelle laden', stSeparate: 'Spuren trennen (Demucs)', stNotes: 'Noten erkennen (Basic Pitch)', stDrums: 'Schlagzeug erkennen', stTempo: 'Tempo und Takt finden', stBuild: 'SID bauen',
    roles: {
      kick: 'Bassdrum', snare: 'Snare', tom: 'Toms', hihat: 'HiHat', cymbal: 'Becken', bass: 'Bass', vocal_lead: 'Gesang (Lead)', vocal_choir: 'Chor',
      guitar_lead: 'Gitarre (Melodie)', guitar_chords: 'Gitarre (Akkorde)', piano_lead: 'Piano (Melodie)', piano_chords: 'Piano (Akkorde)',
      other_lead: 'Synth / Lead', other_chords: 'Flächen / Begleitung',
    },
  },
  en: {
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
    stemsHead: 'Separated parts (AI)', stemsEmpty: 'After opening, the AI splits the piece into drums, bass, vocals, guitar, piano and the rest.', saveStems: 'Save as WAV',
    stemNames: { drums: 'Drums', bass: 'Bass', vocals: 'Vocals', guitar: 'Guitar', piano: 'Piano', other: 'Other (synth, strings …)' },
    trunc: 'Note: the piece does not fully fit into the C64 memory or the 208 patterns and has been shortened. With fewer SIDs or fewer chord voices more of it fits.',
    ggtNote: (n) => n === 2 ? '2 SIDs: saved as .sid (PSID v3) and .sng for GoatTracker Stereo.'
      : n <= 8 ? `${n} SIDs: saved as .sid (PSID v5) and .ggt for C64 GrooveGoat${n === 6 ? ' (as an 8-SID song, SID 7 and 8 stay silent)' : ''}.`
        : n === 12 ? '12 SIDs: one .sid (PSID v5, $D400–$D560). GrooveGoat supports at most 8 SIDs, so there are two .ggt files: _A (SID 1–8) and _B (SID 9–12).'
          : '16 SIDs: PSID v5 describes at most 15 SIDs. Saved as two 8-SID tunes _A.sid and _B.sid that start together (and two .ggt files) plus a WAV recording of all 16 SIDs.',
    ovf: 'Note: tables nearly full – some effects were simplified.',
    close: 'Close', cancel: 'Cancel',
    sidChips: 'SID chips', sidHint: 'More SIDs = more voices (3 per SID): more parts and chords sound at the same time. 2 SIDs: GoatTracker Stereo (.sng), 4–8 SIDs: C64 GrooveGoat (.ggt), 12/16 SIDs: see the note after converting.',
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
<li><b>2, 4, 6, 8, 12 oder 16 SIDs</b> (6 bis 48 Stimmen). Bei wenigen Stimmen entscheidet der Arranger, was wichtig ist: Gesang bzw. Melodie, Bass, Bassdrum und Snare zuerst, dann Begleitung. Drums werden mit Bass oder Melodie auf einer Stimme kombiniert.</li>
<li><b>Vorhören</b> mit eingebautem 6502- und SID-Emulator (6581/8580), A/B-Vergleich mit dem Original, Stimmen stumm/solo, Lautstärke (Standard 80 %).</li>
<li><b>Speichern:</b> .sid (eigener GoatTracker-kompatibler Player ab $1000) und je nach SID-Anzahl .sng für GoatTracker Stereo oder .ggt für C64 GrooveGoat.</li>
</ol>
<h3>Gut zu wissen</h3>
<ul>
<li>Die KI läuft komplett auf deinem Rechner, es wird nichts hochgeladen.</li>
<li>Gesang wird als Melodie gespielt (Lead-Instrument), Text kann der SID nicht.</li>
<li>Das Ergebnis ist eine Umsetzung, keine perfekte Kopie: Erkennung von Noten in dichten Mischungen ist schwer. Klare Aufnahmen mit wenigen Instrumenten klappen am besten.</li>
<li>12 SIDs passen als eine PSID-v5-Datei ($D400–$D560). 16 SIDs gehen über das PSID-Format hinaus (höchstens 15 SIDs): Es entstehen zwei 8-SID-Tunes, die zusammen gestartet werden, plus eine WAV-Aufnahme.</li>
</ul>`,
  en: `<h2>How music2sid works</h2>
<ol>
<li><b>Open music</b> or drag &amp; drop it onto the window: MP3, FLAC or WAV (also OGG, M4A, AIFF).</li>
<li><b>Separation:</b> the AI <i>Demucs</i> (Meta, MIT licence) splits the piece into six parts: drums, bass, vocals, guitar, piano and other (synth, strings, brass …). You can listen to every part and save it as WAV.</li>
<li><b>Note detection:</b> the AI <i>Basic Pitch</i> (Spotify, Apache-2.0) finds the notes of every part with onset, length, pitch and velocity, also polyphonic. Each part gives one melody voice (the top, loudest line; the lowest for the bass) and up to six chord voices. For vocals this means <b>lead</b> and <b>choir</b>.</li>
<li><b>Drums:</b> kick, snare, toms, hi-hat and cymbals are detected separately in the drum part.</li>
<li><b>Tempo and bars</b> come from the onsets; notes are placed on a 16th grid. If the tempo is off (half or double), fix it on the left with ½ or ×2 or type it in.</li>
<li><b>SID instruments:</b> for every part music2sid cuts out a typical note and lets the mod2sid classifier listen to it. It picks a SID instrument from the library (more than 160) and fits the envelope. In the table you can swap every instrument and compare original and SID.</li>
<li><b>2, 4, 6, 8, 12 or 16 SIDs</b> (6 to 48 voices). With few voices the arranger decides what matters: vocal or melody, bass, kick and snare first, then the backing. Drums are combined with bass or melody on one voice.</li>
<li><b>Preview</b> with the built-in 6502 and SID emulator (6581/8580), A/B against the original, mute/solo voices, volume (default 80 %).</li>
<li><b>Save:</b> .sid (own GoatTracker-compatible player at $1000) and, depending on the SID count, .sng for GoatTracker Stereo or .ggt for C64 GrooveGoat.</li>
</ol>
<h3>Good to know</h3>
<ul>
<li>The AI runs entirely on your computer, nothing is uploaded.</li>
<li>Vocals are played as a melody (lead instrument); the SID cannot sing lyrics.</li>
<li>The result is an arrangement, not a perfect copy: detecting notes in dense mixes is hard. Clear recordings with few instruments work best.</li>
<li>12 SIDs fit into one PSID v5 file ($D400–$D560). 16 SIDs go beyond the PSID format (at most 15 SIDs): you get two 8-SID tunes that are started together, plus a WAV recording.</li>
</ul>`,
};
