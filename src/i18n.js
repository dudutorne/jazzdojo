// Interface language. The app is written in Catalan; English is applied on top by translating the text the page shows
// (static markup and everything the app renders later), so the rest of the code stays in one language.

const KEY = 'jd.lang';
export const LANGS = ['ca', 'en'];
export const LANG_NAMES = { ca: 'Català', en: 'English' };

export function getLang() {
  try {
    const v = localStorage.getItem(KEY);
    if (LANGS.includes(v)) return v;
  } catch (e) { /* storage unavailable */ }
  return guessLang();
}
/**
 * The first language for someone who hasn't chosen one, from where they are (time zone) and their browser languages:
 * in Catalonia, Andorra, the rest of Spain… Catalan (it's a Catalan app); elsewhere Catalan if the browser asks for it
 * (or Spanish, which reads it more easily than English), otherwise English.
 */
export function guessLang() {
  let tz = '', langs = [];
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* no Intl */ }
  try { langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map(l => String(l).toLowerCase()); } catch (e) { /* no navigator */ }
  if (/^(Europe\/Madrid|Europe\/Andorra|Atlantic\/Canary|Africa\/Ceuta)$/.test(tz)) return 'ca';
  for (const l of langs) {
    if (l.startsWith('ca')) return 'ca';
    if (l.startsWith('es')) return 'ca';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}
export function setLang(v) {
  try { localStorage.setItem(KEY, v); } catch (e) { /* storage unavailable */ }
}

const EN = {
  'Com funciona?': 'How it works', 'Com funciona': 'How it works',
  'JazzDojo et proposa arpegis sobre una progressió d\'acords. Està pensada per a progressions que et sàpigues de memòria, tot i que també hi ha l\'opció de visualitzar els acords.':
    'JazzDojo gives you arpeggios over a chord progression. It is meant for progressions you know by heart, although you can also choose to see the chords.',
  'Tria un exercici a «Exercicis». També en pots importar d\'iReal Pro, escriure els acords o crear-ne per cicles.':
    'Pick an exercise in “Exercises”. You can also import one from iReal Pro, type the chords or build one from cycles.',
  'Prem ▶. Després del compte d\'entrada sona la banda: baix, bateria i harmonia.':
    'Press ▶. After the count-in the band plays: bass, drums and harmony.',
  'Toca els graus que surten a la pantalla, per exemple 5 3 9 7 1, sobre l\'acord que sona. El número vermell és la primera nota.':
    'Play the degrees shown on screen, for example 5 3 9 7 1, over the chord that is sounding. The red number is the first note.',
  'Els acords surten sota els números. Amb l\'ull els pots amagar.':
    'The chords show under the numbers. The eye hides them.',
  'A Arpegis tries quins graus surten i quan canvien. A Mix, l\'estil, els instruments, el volum i el compte d\'entrada.':
    'In Arpeggios you choose which degrees appear and when they change. In Mix, the style, instruments, volume and count-in.',
  'A Acords tens la partitura: toca un acord i el botó ▶ que hi apareix per començar des d\'allà, o mantén-lo premut i arrossega per fer un bucle.':
    'Chords shows the chart: tap a chord and the ▶ button that appears to start from there, or press and hold it and drag to make a loop.',
  'Tecles: espai per tocar o fer pausa, A per mostrar l\'acord, E per editar els acords, Esc per aturar (i treure el bucle), fletxes amunt i avall per canviar el tempo.':
    'Keys: space to play or pause, A to show the chord, E to edit the chords, Esc to stop (and clear the loop), up and down arrows to change the tempo.',
  'Cicle de quartes · tots els acords de 9 i ♭9': 'Cycle of fourths · all the 9 and ♭9 chords',
  // top bar, stage
  'Exercicis': 'Exercises', 'Canvia el tema': 'Change theme', 'Canvia d\'exercici': 'Change exercise',
  'Canvi d\'acord': 'Chord change', 'Mostra l\'acord': 'Show chord', 'Chicken mode': 'Chicken mode',
  'Canvia l\'idioma': 'Change language', 'Idioma': 'Language',
  // tabs and arpeggio pane
  'Arpegis': 'Arpeggios', 'Mix': 'Mix', 'Acords': 'Chords',
  'Aleatoris': 'Random', 'Els meus patrons': 'My patterns', 'Origen dels arpegis': 'Arpeggio source',
  'Graus que poden sortir': 'Degrees that can appear', 'Notes per arpegi': 'Notes per arpeggio',
  'Menys notes': 'Fewer notes', 'Més notes': 'More notes',
  'Conjunt de patrons': 'Pattern set', 'Nom del conjunt': 'Set name', 'Patrons': 'Patterns', 'Nou': 'New', 'Esborra': 'Delete',
  'Separa els patrons amb comes: 13579, 53971, 1357. Per a l\'11 i el 13, separa els graus amb guions: 1-3-11-7. Posa b o # davant d\'un grau per alterar-lo: 1-b3-5-b7, 3-b9-#9-b13.':
    'Separate patterns with commas: 13579, 53971, 1357. For 11 and 13, separate the degrees with hyphens: 1-3-11-7. Put b or # before a degree to alter it: 1-b3-5-b7, 3-b9-#9-b13.',
  'Barrejats': 'Shuffled', 'En ordre': 'In order',
  'Quan canvia l\'arpegi': 'When the arpeggio changes', 'Cada acord': 'Every chord', 'Compassos': 'Bars', 'Cada': 'Every',
  'Cada quants compassos': 'Every how many bars', 'Menys': 'Less', 'Més': 'More',
  'Arpegi nou també quan canvia l\'acord': 'New arpeggio also when the chord changes',
  'A cada volta del bucle': 'On every pass of the loop', 'Arpegis nous': 'New arpeggios', 'Els mateixos': 'The same ones',
  'Antelació de l\'arpegi nou (temps)': 'Show the next arpeggio early (beats)',
  'Menys antelació': 'Less lead time', 'Més antelació': 'More lead time',
  // mix pane
  'Estil': 'Style', 'Swing': 'Swing', 'Bossa': 'Bossa', 'Pop': 'Pop', 'Balada': 'Ballad',
  'Harmonia': 'Harmony', 'Piano': 'Piano', 'Rhodes': 'Rhodes', 'Guitarra': 'Guitar', 'Synth': 'Synth',
  'Mesclador': 'Mixer', 'Arpegi': 'Arpeggio', 'Escolta l\'arpegi': 'Hear the arpeggio', 'Figura rítmica': 'Note value',
  'Negra': 'Quarter note', 'Corxera amb punt': 'Dotted eighth note', 'Corxera': 'Eighth note', 'Treset de corxeres': 'Eighth-note triplet', 'Semicorxera amb punt': 'Dotted sixteenth note', 'Semicorxera': 'Sixteenth note',
  'Digitació': 'Digits', 'Mostra-les totes': 'Show all', 'Més petit': 'Smaller', 'Més gran': 'Larger',
  'Baix': 'Bass', 'Bateria': 'Drums', 'General': 'Master',
  'Complexitat de l\'acompanyament': 'Accompaniment complexity',
  'Simple': 'Simple', 'Normal': 'Normal', 'Alta': 'High',
  'Compte d\'entrada': 'Count-in', 'Sense': 'None', '1 compàs': '1 bar', '2 compassos': '2 bars',
  'Sons reals: encara no carregats': 'Real sounds: not loaded yet', 'Sons reals carregats': 'Real sounds loaded',
  'No s\'han pogut carregar alguns sons: sonen sintetitzats': 'Some sounds could not be loaded: using synthesized sounds',
  'Carregant els sons reals… mentrestant sonen sintetitzats': 'Loading the real sounds… synthesized sounds meanwhile',
  'Els sons reals es carreguen quan prems ▶': 'The real sounds load when you press ▶',
  // chords pane
  'Partitura gran': 'Large chart', 'Tanca': 'Close', 'Enviat! Moltes gràcies.': 'Sent! Thank you very much.', 'No s\'ha pogut enviar. Comprova la connexió i torna-ho a provar.': 'Could not send it. Check the connection and try again.',
  'Descriu-lo i intentaré arreglar-lo. Obert a suggeriments també!': 'Describe it and I will try to fix it. Suggestions welcome too!', 'On fas servir JazzDojo': 'Where you use JazzDojo', 'Envia': 'Send', 'iPhone: icona a la pantalla d\'inici': 'iPhone: icon on the home screen', 'Ordinador: Safari': 'Computer: Safari', 'Ordinador: Chrome': 'Computer: Chrome', 'Ordinador: Firefox': 'Computer: Firefox', 'Ordinador: Edge': 'Computer: Edge', 'Altre / no ho sé': 'Other / not sure',
  'Has trobat un bug?': 'Found a bug?', 'Descripció del problema': 'Description of the problem', 'Què ha passat?': 'What happened?',
  'Si has trobat alguna cosa que no funciona bé, descriu-la i intentaré arreglar-la. També m\'agradarà rebre suggeriments.': 'If you have found something that does not work well, describe it and I will try to fix it. Suggestions are welcome too.',
  'Explica què estaves fent, què esperaves que passés i què ha passat. Ajuda molt saber des de quin aparell i navegador ho fas servir.': 'Explain what you were doing, what you expected to happen and what happened. It helps a lot to know which device and browser you use.',
  'Envia per correu': 'Send by e-mail', 'Escriu primer què ha passat.': 'First write what happened.',
  'S\'obrirà el teu programa de correu amb el missatge a punt per enviar. També pots escriure directament a': 'Your e-mail app will open with the message ready to send. You can also write directly to',
  'Toca des d\'aquí': 'Play from here', 'Repeteix': 'Repeat',
  // transport
  'Torna a començar': 'Back to start', 'Atura': 'Stop', 'Reprodueix': 'Play', 'Pausa': 'Pause', 'Bucle': 'Loop',
  'Sense bucle': 'No loop', 'Bucle de tot l\'exercici': 'Loop the whole exercise', 'Bucle del tram triat': 'Loop the selected section',
  'Agrupament': 'Grouping', 'Tempo': 'Tempo', 'Més lent': 'Slower', 'Més ràpid': 'Faster',
  'Arrossega amunt o avall per canviar de 5 en 5': 'Drag up or down to change in steps of 5',
  // library
  'Els meus exercicis': 'My exercises', '+ Afegeix': '+ Add', 'Cerca': 'Search', 'Filtres': 'Filters',
  'Cerca un exercici o un estàndard': 'Search an exercise or a standard',
  'Cap exercici coincideix amb la cerca.': 'No exercise matches the search.',
  'Encara no tens exercicis. Afegeix-ne un a «+ Afegeix».': 'You have no exercises yet. Add one with “+ Add”.',
  'Ara practiques': 'Now practising', 'Edita': 'Edit',
  'Importa d\'iReal Pro': 'Import from iReal Pro', 'A iReal Pro, obre la cançó o la llista i toca': 'In iReal Pro, open the song or playlist and tap',
  'Comparteix → Exporta → HTML': 'Share → Export → HTML', '(o copia l\'enllaç).': '(or copy the link).',
  'Tria aquí el fitxer .html o enganxa l\'enllaç': 'Pick the .html file here or paste the link', 'a la caixa.': 'into the box.',
  'Fitxer exportat d\'iReal Pro': 'File exported from iReal Pro', '…o enganxa aquí l\'enllaç irealb://…': '…or paste the irealb://… link here',
  'Escriu els acords': 'Write the chords',
  'Cada | és un compàs; dos acords dins un compàs es reparteixen el temps; % repeteix l\'acord anterior. Semidisminuït: Ch o Cm7b5 (amb ♭9: Chb9).':
    'Each | is a bar; two chords in one bar share it; % repeats the previous chord. Half-diminished: Ch or Cm7b5 (with ♭9: Chb9).',
  'Crea l\'exercici a partir del text': 'Create the exercise from the text',
  'Crea un exercici per cicles': 'Create an exercise from cycles',
  'Tipus d\'acord, en l\'ordre que els vols tocar': 'Chord types, in the order you want to play them',
  'Moviment': 'Movement', 'Comença a': 'Start on', 'Compassos per acord': 'Bars per chord', 'Compàs': 'Time signature',
  'Crea l\'exercici': 'Create the exercise',
  'Edita l\'exercici': 'Edit the exercise', 'Cancel·la': 'Cancel', 'Nom': 'Name',
  'Cada | és un compàs. % repeteix l\'acord anterior. Dos acords dins un compàs es reparteixen el temps. Semidisminuït: Ch o Cm7b5 (amb ♭9: Chb9).':
    'Each | is a bar. % repeats the previous chord. Two chords in one bar share it. Half-diminished: Ch or Cm7b5 (with ♭9: Chb9).',
  'Edita els acords': 'Edit the chords', 'Toca l\'acord que vols canviar.': 'Tap the chord you want to change.', 'Més opcions': 'More options', 'Acord': 'Chord', 'No reconec aquest acord. Semidisminuït: Ch o Cm7b5.': 'I don\'t recognise this chord. Half-diminished: Ch or Cm7b5.',
  'Tonalitat': 'Key', 'Dificultat (cinturó)': 'Difficulty (belt)', 'Objectius': 'Goals', 'Desa': 'Save', 'Desa com a còpia': 'Save as a copy',
  'p. ex. C, totes': 'e.g. C, all', 'totes': 'all', 'Sense nom': 'Untitled',
  'separats per comes: extensions, cicle de quartes, dominants alterats': 'comma-separated: extensions, cycle of fourths, altered dominants',
  'Blanc': 'White', 'Groc': 'Yellow', 'Taronja': 'Orange', 'Verd': 'Green', 'Blau': 'Blue', 'Marró': 'Brown', 'Negre': 'Black',
  'Bàsics': 'Basics',
  // built-in exercises and goals
  'Cicle de quartes · Δ9, 9, m9': 'Cycle of fourths · Δ9, 9, m9',
  'Cicle de quartes · m7, 7, Δ7 (2 compassos)': 'Cycle of fourths · m7, 7, Δ7 (2 bars)',
  'Menor: ø7, 7alt, mΔ7': 'Minor: ø7, 7alt, mΔ7',
  'cicle de quartes': 'cycle of fourths', 'dominants alterats': 'altered dominants', 'extensions': 'extensions', 'menor': 'minor',
  // cycle generator
  'Per quartes': 'By fourths', 'Per quintes': 'By fifths', 'Cromàtic ascendent': 'Chromatic up', 'Cromàtic descendent': 'Chromatic down',
  'Per tons ascendents': 'By whole steps up', 'Per tons descendents': 'By whole steps down',
  'Per terceres menors ascendents': 'By minor thirds up', 'Per terceres menors descendents': 'By minor thirds down',
  'Per terceres majors ascendents': 'By major thirds up', 'Per terceres majors descendents': 'By major thirds down',
  'Per trítons': 'By tritones', 'Aleatori (les 12, sense repetir)': 'Random (all 12, no repeats)',
  // messages
  'Toca un altre cop per esborrar': 'Tap again to delete',
  'Toca la paperera un altre cop per esborrar l\'exercici.': 'Tap the bin again to delete the exercise.',
  'No pots esborrar l\'únic exercici.': 'You can\'t delete the only exercise.',
  'És l\'únic': 'It\'s the only one',
  'No hi trobo cap cançó d\'iReal Pro. Tria el fitxer .html exportat o enganxa l\'enllaç irealb://. Per escriure acords a mà, fes servir «Escriu els acords».':
    'I can\'t find an iReal Pro song. Pick the exported .html file or paste the irealb:// link. To type chords by hand, use “Write the chords”.',
  'He trobat un enllaç d\'iReal Pro però no n\'he pogut llegir els acords.': 'I found an iReal Pro link but couldn\'t read its chords.',
  'Això és un enllaç d\'iReal Pro: enganxa\'l a «Importa d\'iReal Pro».': 'That\'s an iReal Pro link: paste it into “Import from iReal Pro”.',
  'Escriu almenys un acord.': 'Write at least one chord.',
  'Tria almenys un tipus d\'acord.': 'Pick at least one chord type.',
  'JazzDojo · fet per Edu Torné': 'JazzDojo · made by Edu Torné',
  // substitutions mode
  'digitacions': 'fingerings', 'substitucions': 'substitutions', 'Mode substitucions': 'Substitutions mode',
  'Digitacions / Substitucions': 'Fingerings / Substitutions', 'Substitucions': 'Substitutions',
  'Sets de substitucions': 'Substitution sets', 'Sense set': 'No set', 'Amaga les substitucions': 'Hide the substitutions', 'Amaga les substitucions (tecla A)': 'Hide the substitutions (A key)', 'Mostra les substitucions (tecla A)': 'Show the substitutions (A key)',
  'Afegeix una substitució': 'Add a substitution',
  'També pots escriure manualment la substitució si cliques el botó d\'editar': 'You can also type a substitution yourself: tap the edit button',
  'i selecciones l\'acord.': 'and pick the chord.',
  'Relatiu': 'Relative', 'Do mòbil': 'Movable do', 'Substitució': 'Substitution', 'Tritò': 'Tritone', 'Semitò': 'Half step',
  'Direcció': 'Direction', 'Totes': 'All', 'Tots': 'All', 'De quin acord': 'From which chord', 'On apareix': 'Where it appears',
  'Afegeix': 'Add', 'Acord en Do': 'Chord in C', 'Substitucions actives': 'Active substitutions', 'Random': 'Random',
  'Desa el set': 'Save set', 'Esborra-les totes': 'Clear all', 'Segur? Toca un altre cop': 'Sure? Tap again',
  'Nom del set': 'Set name', 'Treu': 'Remove', 'del': 'from', 'al': 'on', 'a': 'on', 'tots': 'all', 'en Do a': 'in C on', 'en Do al': 'in C on', 'igual': 'same',
  'Encara no n\'hi ha cap. Tria-la a dalt i prem «Afegeix».': 'None yet. Choose one above and press “Add”.',
  'A cada to i a cada volta del bucle': 'In each key and each lap of the loop', 'La mateixa': 'The same',
  'Diferent a cada to': 'Different in each key', 'Diferent a cada volta': 'Different each lap',
  'Canvia cada': 'Change every', 'volta': 'lap', 'voltes': 'laps', 'Mostra la següent un compàs abans': 'Show the next one a bar early',
  'Mostra les opcions': 'Show the options', 'Amaga les opcions': 'Hide the options',
  'Quantes voltes a tot l\'exercici': 'How many times through the whole exercise', 'Menys voltes': 'Fewer laps', 'Més voltes': 'More laps',
  'Nom per a les substitucions d\'ara': 'Name for the current substitutions', 'Ara fas servir': 'In use',
  'Encara no tens cap set. Posa les substitucions que vulguis, escriu un nom a dalt i prem «Desa».':
    'You have no sets yet. Set up the substitutions you want, type a name above and press “Save”.',
  'Primer afegeix alguna substitució.': 'Add a substitution first.',
  'Toca la paperera un altre cop per esborrar el set.': 'Tap the bin again to delete the set.',
  'No reconec aquest acord. Escriu-lo en Do, per exemple Fm7 o D♭7.': 'I don\'t recognise this chord. Write it in C, for example Fm7 or D♭7.',
  'No hi ha res per desfer.': 'Nothing to undo.', 'No hi ha res per refer.': 'Nothing to redo.', 'Desfet.': 'Undone.', 'Afinació real': 'Concert pitch', 'Instruments en Si♭': 'B♭ instruments', 'Instruments en Mi♭': 'E♭ instruments', 'Instruments en Fa': 'F instruments', 'afinació real: piano, guitarra, contrabaix, flauta, trombó': 'concert pitch: piano, guitar, bass, flute, trombone', 'trompeta, saxo tenor, saxo soprano, clarinet': 'trumpet, tenor sax, soprano sax, clarinet', 'saxo alt, saxo baríton': 'alto sax, baritone sax', 'trompa': 'French horn', 'Només canvien els noms dels acords. El so és el real.': 'Only the chord names change. The sound stays at concert pitch.', 'Transporta': 'Transpose', 'Amaga els acords': 'Hide the chords', 'Mostra els acords': 'Show the chords', 'Do': 'C', 'Si♭': 'B♭', 'Mi♭': 'E♭', 'Fa': 'F', 'Hi ha una versió nova de JazzDojo.': 'A new version of JazzDojo is out.', 'Actualitza': 'Update', 'Refet.': 'Redone.',
  'Al digitat: doble toc per tocar o fer pausa, i llisca a esquerra o dreta per anar a l\'acord següent o a l\'anterior. L\'ull fa tres passos: esborrona un acord sí i un no, els amaga tots i els torna a mostrar. El botó del costat obre el mode escenari, amb només el digitat i els acords.':
    'On the digits: double tap to play or pause, and swipe left or right to go to the next or the previous chord. The eye has three steps: it blurs every other chord, hides them all, and shows them again. The button next to it opens stage mode, with only the digits and the chords.',
  'Tecles: espai per tocar o fer pausa, A per a l\'ull, F per al mode escenari, fletxes esquerra i dreta per canviar d\'acord, E per editar els acords, Esc per aturar (i treure el bucle), fletxes amunt i avall per canviar el tempo.':
    'Keys: space to play or pause, A for the eye, F for stage mode, left and right arrows to change chord, E to edit the chords, Esc to stop (and clear the loop), up and down arrows to change the tempo.',
  'Esborrona la meitat dels acords': 'Blur every other chord', 'Esborrona la meitat dels acords (A)': 'Blur every other chord (A)', 'Amaga els acords (A)': 'Hide the chords (A)', 'Mostra els acords (A)': 'Show the chords (A)',
  'Mode escenari': 'Stage mode', 'Mode escenari (F)': 'Stage mode (F)', 'Surt del mode escenari': 'Leave stage mode', 'Surt del mode escenari (Esc)': 'Leave stage mode (Esc)',
  'Doble toc al digitat: toca o fa pausa. Llisca: canvia d\'acord. ✕ o Esc per sortir.': 'Double tap the digits to play or pause. Swipe to change chord. ✕ or Esc to leave.',
  'Atura la música per canviar d\'acord.': 'Stop the music to change chord.',
  'Registre d\'estudi': 'Practice log', 'Aquesta setmana': 'This week', 'dia seguit': 'day in a row', 'dies seguits': 'days in a row', 'els darrers 7 dies': 'last 7 days', 'en total': 'in total',
  'Encara no hi ha res aquesta setmana. Prem ▶ i comença!': 'Nothing yet this week. Press ▶ and start!',
  'Es compta el temps que l\'exercici sona. El registre es guarda en aquest dispositiu i les actualitzacions de l\'app no l\'esborren. Si vols, en pots desar una còpia.': 'It counts the time the exercise is playing. The log is kept on this device and app updates never erase it. You can save a copy if you like.',
  'Desa una còpia': 'Save a copy', 'Recupera una còpia': 'Restore a copy', 'Còpia recuperada i afegida al registre.': 'Copy restored and added to the log.',
  'Aquest fitxer no és una còpia del registre de JazzDojo.': 'That file is not a copy of a JazzDojo practice log.',
  'Comparteix l\'exercici': 'Share the exercise', 'Es pot compartir un exercici de Digitacions.': 'You can share a Fingerings exercise.',
  'Enllaç copiat. Qui l\'obri tindrà l\'exercici amb aquestes opcions.': 'Link copied. Whoever opens it gets the exercise with these options.',
  'Aquest enllaç no porta cap exercici de JazzDojo.': 'This link has no JazzDojo exercise in it.', 'JazzDojo ja funciona sense connexió.': 'JazzDojo now works with no connection.',
  'cap': 'none', 'Dues substitucions per compàs': 'Two substitutions per bar', 'Importa': 'Import', 'Fitxer': 'File',
  'Enganxa l\'enllaç del set': 'Paste the set\'s link', 'Enllaç del set': 'Set link', 'Tria un fitxer': 'Choose a file', 'Comparteix': 'Share',
  'Mostra els graus amb les alteracions de l\'acord (♭3, ♭7…)': 'Show the degrees with the chord\'s accidentals (♭3, ♭7…)', 'Comença des d\'aquí': 'Start from here',
  'Estàndards de jazz': 'Jazz standards', 'Ja és als teus exercicis': 'Already in your exercises', 'Buscant…': 'Searching…', 'Carregant…': 'Loading…',
  'No he pogut llegir aquest tema.': 'I couldn\'t read this tune.', 'Afina la cerca per veure\'n més.': 'Narrow the search to see more.',
  'El teu nom': 'Your name', 'Per exemple: Marta': 'For example: Marta', 'Així sé qui m\'escriu.': 'So I know who is writing.',
  'El so no ha arrencat. Torna a tocar ▶.': 'The sound didn\'t start. Tap ▶ again.', 'iPad: icona a la pantalla d\'inici': 'iPad: home-screen icon', 'iPad: Safari': 'iPad: Safari',
  'Això no sembla un set de JazzDojo.': 'That doesn\'t look like a JazzDojo set.', 'Enllaç copiat. Qui l\'obri tindrà el set.': 'Link copied. Whoever opens it gets the set.', 'Tema clar': 'Light theme', 'Tema fosc': 'Dark theme', 'Toca per canviar-la': 'Tap to change it', 'Edita els acords (tecla E)': 'Edit the chords (E key)',
  // how it works, substitutions mode
  'El mode substitucions serveix per aprendre a substituir acords dins dels ii–V–I. La partitura mostra cada acord i, a sota en daurat, la substitució que has de tocar.':
    'The substitutions mode is for learning to substitute chords in ii–V–I progressions. The chart shows each chord and, under it in gold, the substitution to play.',
  'Tria un exercici a «Exercicis»: hi ha els ii–V–I en totes les tonalitats, majors i menors. També en pots importar d\'iReal Pro.':
    'Pick an exercise in “Exercises”: there are ii–V–Is in every key, major and minor. You can also import one from iReal Pro.',
  'A Substitucions tria què vols practicar: el tipus (tritò, tercera menor o major, semitò), de quin acord surt i on apareix. Amb «Do mòbil» l\'escrius com si fos en Do i l\'app la porta a cada to. «Random» te\'n proposa unes quantes a l\'atzar.':
    'In Substitutions choose what to practise: the kind (tritone, minor or major third, half step), which chord it comes from and where it appears. With “Movable do” you write it as if it were in C and the app takes it to every key. “Random” suggests a few for you.',
  'Tria si vols la mateixa substitució a tot arreu, una de diferent a cada to o de noves a cada volta. Les substitucions actives es poden desar com un set i recuperar-les després.':
    'Choose the same substitution everywhere, a different one in each key or new ones each lap. You can save the active substitutions as a set and load it again later.',
  'Prem ▶ i toca les substitucions sobre la banda, que fa els acords originals. Amb «Let me solo» una guitarra improvisa un solo que hi passa per sobre.':
    'Press ▶ and play the substitutions over the band, which plays the original chords. With “Let me solo” a guitar improvises a solo through them.',
  'Amb el llapis pots canviar els acords o escriure tu mateix la substitució d\'un acord. L\'ull les amaga. Al mòbil, les opcions surten per la dreta amb la pestanya ‹.':
    'With the pencil you can change the chords or type the substitution for a chord yourself. The eye hides them. On a phone, the options slide in from the right with the ‹ tab.',
  'A l\'ordinador: espai per tocar o fer pausa, A per amagar o mostrar les substitucions, E per editar, Esc per aturar (i treure el bucle), fletxes amunt i avall per canviar el tempo. Si edites a mà, Ctrl+Z (⌘Z al Mac) desfà l\'últim canvi i Ctrl+Maj+Z (⌘⇧Z) el refà.':
    'On a computer: space to play or pause, A to hide or show the substitutions, E to edit, Esc to stop (and clear the loop), up and down arrows to change the tempo. If you edit by hand, Ctrl+Z (⌘Z on a Mac) undoes the last change and Ctrl+Shift+Z (⌘⇧Z) redoes it.',
};

// Messages with variable parts (replaced anywhere in a text, so joined messages work too)
const PATTERNS_EN = [
  [/Acords en (.+?)\. El so continua sent el real\./g, 'Chords in $1. The sound stays at concert pitch.'],
  [/Importat amb èxit: «(.+?)»\./g, 'Imported: “$1”.'],
  [/Importades amb èxit (\d+) cançons; obro «(.+?)»\./g, 'Imported $1 songs; opening “$2”.'],
  [/Atenció: no reconec (.+?), i sonaran com a silenci\./g, 'Note: I don\'t recognise $1; they will be silent.'],
  [/Exercici creat amb èxit \((\d+) acords\)\./g, 'Exercise created ($1 chords).'],
  [/Exercici creat amb èxit: «(.+?)»\./g, 'Exercise created: “$1”.'],
  [/Exercici «(.+?)» afegit a la teva llista\./g, 'Exercise “$1” added to your list.'],
  [/Ja tenies «(.+?)»: l'he obert amb les opcions de l'enllaç\./g, 'You already had “$1”: opened with the link\'s options.'],
  [/(\d+) h (\d+)$/g, '$1 h $2'], [/fins a (\d+) bpm/g, 'up to $1 bpm'],
  [/No reconec aquests acords: /g, 'I don\'t recognise these chords: '],
  [/^Edita «(.+)»$/g, 'Edit “$1”'], [/^Esborra «(.+)»$/g, 'Delete “$1”'],
  [/^Cinturó (.+)$/g, (m, b) => `${EN[b] || b} belt`],
  [/^Compàs (\d+\/\d+)$/g, 'Time $1'],
  [/\b(\d+) acords\b/g, '$1 chords'], [/ · en ([A-G][♭♯b#]?m?)$/g, ' · in $1'],
  [/corxeres/g, 'eighths'], [/ \(còpia\)/g, ' (copy)'],
  [/\b(\d+) compassos\b/g, '$1 bars'],
  [/^Creada per (.+?) · Llicència /g, 'Created by $1 · Licence '],
  [/Sons: contrabaix de D\. Smolken \(CC0\); piano Salamander Grand Piano d'Alexander Holm \(CC BY 3\.0\); Rhodes i vibràfon de MusyngKite, guitarres i baix elèctric de FatBoy/g,
    'Sounds: double bass by D. Smolken (CC0); Salamander Grand Piano by Alexander Holm (CC BY 3.0); Rhodes and vibraphone from MusyngKite, guitars and electric bass from FatBoy'],
  [/bateria Virtuosity Drums/g, 'drums Virtuosity Drums'], [/Tipografies Saira i Fira Sans/g, 'Fonts Saira and Fira Sans'],
  // substitutions mode: rule names and sets
  [/^Estàndards de jazz · (\d+)$/g, 'Jazz standards · $1'], [/^(\d+) temes · toca per obrir$/g, '$1 tunes · tap to open'], [/^(\d+) temes · toca per tancar$/g, '$1 tunes · tap to close'],
  [/^1 volta$/g, '1 lap'], [/^(\d+) voltes$/g, '$1 laps'],
  [/guitarra del solo Karoryfer Emilyguitar/g, 'solo guitar Karoryfer Emilyguitar'],
  [/^Set «(.+)» desat\.$/g, 'Set “$1” saved.'], [/^Set «(.+)» importat\.$/g, 'Set “$1” imported.'], [/^Ja tens el set «(.+)»\.$/g, 'You already have the set “$1”.'], [/^Comparteix «(.+)»$/g, 'Share “$1”'], [/^Set «(.+)» carregat\.$/g, 'Set “$1” loaded.'],
  [/Tritò/g, 'Tritone'], [/ totes\b/g, ' all'], [/\btots\b/g, 'all'], [/(\d)a ([↑↓])/g, '$1th $2'],
];

let DICT = null, PATTERNS = [];

export function tr(text) {
  const trimmed = text.trim();
  if (!trimmed) return text;
  const hit = DICT[trimmed];
  if (hit !== undefined) return text.replace(trimmed, hit);
  let out = text;
  for (const [re, rep] of PATTERNS) { re.lastIndex = 0; out = out.replace(re, rep); }
  return out;
}

const ATTRS = ['aria-label', 'title', 'placeholder'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA']);
function translateNode(node) {
  if (node.nodeType === 3) {
    const p = node.parentNode;
    if (p && SKIP.has(p.nodeName)) return;
    const v = node.nodeValue, t = tr(v);
    if (t !== v) node.nodeValue = t;
    return;
  }
  if (node.nodeType !== 1 || node.id === 'rows' || node.id === 'progress') return;
  for (const a of ATTRS) {
    const v = node.getAttribute(a);
    if (v) { const t = tr(v); if (t !== v) node.setAttribute(a, t); }
  }
  if (SKIP.has(node.nodeName)) return;
  for (const c of node.childNodes) translateNode(c);
}

/** Translate the page now and keep translating whatever the app renders later. */
export function startI18n(lang) {
  document.documentElement.lang = lang;
  if (lang === 'ca') return;
  DICT = EN; PATTERNS = PATTERNS_EN;
  translateNode(document.body);
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else if (m.type === 'attributes') translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
