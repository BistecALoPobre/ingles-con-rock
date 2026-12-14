// Letras sincronizadas en vivo (lrclib.net) y traducción automática (MyMemory).
// No se guardan en el repositorio: solo en la memoria del celular para no volver a bajarlas.
(function (g) {
  const leer = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // Normaliza una palabra para compararla con la lista ("Love's" -> "love").
  const norm = s => s.toLowerCase().replace(/[’`]/g, "'").replace(/^'+|'+$/g, '').replace(/'s$/, '');

  function parsear(lrc) {
    const lineas = [];
    for (const raw of lrc.split(/\r?\n/)) {
      const tiempos = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].map(m => +m[1] * 60 + +m[2]);
      if (!tiempos.length) continue;
      const texto = raw.replace(/\[[^\]]*\]/g, '').replace(/<[^>]*>/g, '').trim();
      for (const t of tiempos) lineas.push({ t, texto });
    }
    lineas.sort((a, b) => a.t - b.t);
    lineas.forEach((l, i) => { l.fin = i + 1 < lineas.length ? lineas[i + 1].t : l.t + 5; });
    return lineas;
  }

  // Devuelve [{t, fin, texto}] o null si no hay letra.
  async function cargar(c, duracion) {
    const k = 'icr_lrc_' + (c.lrclibId || c.id);
    const enCache = leer(k);
    if (enCache) return enCache;
    let j = null;
    try {
      if (c.lrclibId) {
        const r = await fetch('https://lrclib.net/api/get/' + c.lrclibId);
        if (r.ok) j = await r.json();
      }
      if (!j || !j.syncedLyrics) {
        // Canciones agregadas en el editor: buscar la versión con la misma duración que el video.
        const r = await fetch(`https://lrclib.net/api/search?track_name=${encodeURIComponent(c.titulo)}&artist_name=${encodeURIComponent(c.artista)}`);
        const lista = r.ok ? (await r.json()).filter(x => x.syncedLyrics) : [];
        if (duracion) lista.sort((a, b) => Math.abs(a.duration - duracion) - Math.abs(b.duration - duracion));
        j = lista[0] && (!duracion || Math.abs(lista[0].duration - duracion) <= 4) ? lista[0] : null;
      }
    } catch (e) { return null; }
    if (!j || !j.syncedLyrics) return null;
    const lineas = parsear(j.syncedLyrics);
    escribir(k, lineas);
    return lineas;
  }

  const decodificar = s => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
  // La traducción automática usa español de España: pasar a español latino (coger suena mal en Perú).
  const LATAM = Object.entries({
    coger: 'tomar', cogerte: 'tomarte', cogerla: 'tomarla', cogerlo: 'tomarlo', cojo: 'tomo', coges: 'tomas', coge: 'toma',
    cogemos: 'tomamos', cogen: 'toman', 'cogí': 'tomé', 'cogió': 'tomó', cogido: 'tomado', cogiendo: 'tomando', coja: 'tome',
    vosotros: 'ustedes', vuestro: 'su', vuestra: 'su', coche: 'carro', 'móvil': 'celular', gafas: 'lentes', guay: 'chévere',
  }).map(([a, b]) => [new RegExp(`(?<!\\p{L})${a}(?!\\p{L})`, 'giu'), b]);
  const latam = s => LATAM.reduce((t, [re, r]) => t.replace(re, m => m[0] === m[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r), s || '');
  async function traducirTexto(texto) {
    const r = await fetch('https://api.mymemory.translated.net/get?langpair=en|es&q=' + encodeURIComponent(texto));
    const j = await r.json();
    const t = (j.responseData && j.responseData.translatedText) || '';
    if (j.quotaFinished || j.responseStatus == 429 || /MYMEMORY WARNING/i.test(t)) throw new Error('cuota');
    return j.responseStatus == 200 ? latam(decodificar(t)) : '';
  }

  // Traduce todas las líneas (sin repetir coros). Llama alAvanzar(mapa) a medida que llegan.
  async function traducirLineas(clave, textos, alAvanzar) {
    const k = 'icr_tr_' + clave;
    const mapa = leer(k) || {};
    for (const t in mapa) mapa[t] = latam(mapa[t]); // también arregla lo que ya estaba guardado
    const faltan = [...new Set(textos.filter(t => t && !(t in mapa)))];
    if (!faltan.length) { alAvanzar(mapa); return mapa; }
    alAvanzar(mapa);
    let i = 0, cortado = false;
    const trabajador = async () => {
      while (i < faltan.length && !cortado) {
        const t = faltan[i++];
        try { mapa[t] = await traducirTexto(t); escribir(k, mapa); alAvanzar(mapa); }
        catch (e) { if (e.message === 'cuota') cortado = true; }
      }
    };
    await Promise.all([trabajador(), trabajador(), trabajador()]);
    return mapa;
  }

  // Wikcionario en español: definición de la palabra inglesa + nombre de su grabación humana.
  // Explicación simple del tipo de palabra, para alguien que no sabe gramática.
  const TIPOS = {
    sustantivo: 'una cosa o persona', adjetivo: 'describe cómo es algo', verbo: 'una acción', adverbio: 'dice cómo o cuándo pasa algo',
    pronombre: 'reemplaza a una persona o cosa', preposición: 'une palabras', conjunción: 'une frases', interjección: 'una exclamación',
    'forma verbal': 'forma de un verbo', 'forma flexiva': 'forma de otra palabra', 'forma sustantiva': 'plural o forma de una cosa', 'forma adjetiva': 'forma de un adjetivo',
  };
  // Verbos base frecuentes, para explicar "forma pasada de «be»" -> "(ser / estar)".
  const BASES = {
    be: 'ser / estar', have: 'tener / haber', do: 'hacer', go: 'ir', get: 'conseguir / llegar', make: 'hacer', say: 'decir', see: 'ver',
    come: 'venir', take: 'tomar / llevar', know: 'saber / conocer', give: 'dar', find: 'encontrar', think: 'pensar', tell: 'decir / contar',
    feel: 'sentir', leave: 'dejar / irse', keep: 'mantener / guardar', let: 'dejar / permitir', begin: 'empezar', run: 'correr', bring: 'traer',
    buy: 'comprar', fall: 'caer', hold: 'sostener / abrazar', lose: 'perder', meet: 'conocer / encontrarse', pay: 'pagar', sit: 'sentarse',
    stand: 'estar de pie', win: 'ganar', break: 'romper', fly: 'volar', drive: 'manejar', eat: 'comer', drink: 'beber', sing: 'cantar',
    write: 'escribir', speak: 'hablar', sleep: 'dormir', cry: 'llorar', die: 'morir', lie: 'mentir / echarse', love: 'amar', want: 'querer',
    need: 'necesitar', try: 'intentar', call: 'llamar', play: 'jugar / tocar', walk: 'caminar', talk: 'hablar', live: 'vivir', look: 'mirar',
    cut: 'cortar', put: 'poner', hurt: 'doler / lastimar', shine: 'brillar', hide: 'esconder', wake: 'despertar', ride: 'montar / pasear',
  };
  const simplificar = s => s
    .replace(/participio pasado( de)?/i, 'forma pasada$1').replace(/pretérito( de)?/i, 'pasado$1')
    .replace(/gerundio( de)?/i, 'forma «-ando / -iendo»$1').replace(/tercera persona del singular del presente( de)?/i, 'forma de él/ella$1')
    .replace(/de «([a-z]+)»/, (m, b) => BASES[b] ? `de «${b}» (${BASES[b]})` : m);

  function parsearWikt(t) {
    const i = t.indexOf('{{lengua|en}}'); if (i < 0) return null;
    let sec = t.slice(i + 13); const j = sec.indexOf('{{lengua|'); if (j >= 0) sec = sec.slice(0, j);
    const limpiar = s => s
      .replace(/\{\{fv-en\|([^|}]+)\|([^}]+)\}\}/g, (_, a, b) => `${b.replace(/\|/g, ' ')} de «${a}»`)
      .replace(/\{\{(?:plm|l|l\+)[^|}]*\|([^}|]+)[^}]*\}\}/g, '$1')
      .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
      .replace(/'{2,}/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/^[\s.,;:]+|[\s.,;:]+$/g, '');
    const defs = [];
    let tipo = '';
    for (const linea of sec.split('\n')) {
      const h = linea.match(/^={3,}\s*(?:\{\{([^|}]+)[^}]*\}\}|([^=]+?))\s*={3,}/);
      if (h) { tipo = (h[1] || h[2] || '').trim().toLowerCase(); continue; }
      const m = linea.match(/^;\d+\s*([^:\n]*):\s*(.+)$/);
      if (!m) continue;
      const temas = [...m[1].matchAll(/\{\{csem\|([^}]+)\}\}/g)].flatMap(x => x[1].split('|')).filter(x => !x.includes('=')).map(x => x.trim().toLowerCase());
      const es = simplificar(limpiar(m[2]));
      const t = Object.keys(TIPOS).find(k => tipo.startsWith(k)) || '';
      if (es && !defs.some(d => d.es === es)) defs.push({ es, tipo: t, nota: temas.join(', ') });
    }
    const audio = (sec.match(/audio\d*=\s*((?:en-us|En-us|LL-Q1860)[^|\n}]+)/) || [])[1];
    if (!defs.length) return null;
    return { defs: defs.slice(0, 5), audio: audio ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(audio.trim()) : null };
  }
  const explicarTipo = t => TIPOS[t] || '';
  async function wikcionario(w) {
    try {
      const j = await (await fetch(`https://es.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(w)}&prop=wikitext&format=json&origin=*`)).json();
      return j.parse ? parsearWikt(j.parse.wikitext['*']) : null;
    } catch (e) { return null; }
  }

  // Devuelve { defs: [{es, tipo, nota}], audio } para una palabra suelta.
  async function significado(w) {
    const k = 'icr_sig2';
    const m = leer(k) || {};
    if (m[w]) return m[w];
    let r = await wikcionario(w);
    if (!r) { const t = await traducirPalabra(w); r = { defs: t ? [{ es: t, tipo: '', nota: '' }] : [], audio: null }; }
    if (r.defs.length) { m[w] = r; escribir(k, m); }
    return r;
  }

  // Elige el significado que aparece en la traducción de la frase ("en esta frase significa…").
  const sinTildes = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function enContexto(defs, fraseEs) {
    if (!fraseEs) return -1;
    const toks = sinTildes(fraseEs).split(/[^a-zñ]+/).filter(x => x.length >= 3);
    return defs.findIndex(d => sinTildes(d.es).split(/[^a-zñ]+/).filter(x => x.length >= 3)
      .some(p => toks.some(t => t === p || (p.length >= 4 && t.length >= 4 && t.slice(0, Math.max(4, p.length - 2)) === p.slice(0, Math.max(4, p.length - 2))))));
  }

  async function traducirPalabra(w) {
    const k = 'icr_trw';
    const m = leer(k) || {};
    if (m[w]) return m[w];
    try {
      const j = await (await fetch('https://api.mymemory.translated.net/get?langpair=en|es&q=' + encodeURIComponent(w))).json();
      // La principal a veces devuelve la misma palabra en inglés: probar las alternativas.
      const opciones = [j.responseData && j.responseData.translatedText, ...(j.matches || []).sort((a, b) => b.match - a.match).map(x => x.translation)]
        .map(x => decodificar(x || '').toLowerCase().replace(/[.!?¡¿"]/g, '').trim())
        .filter(x => x && x !== w && !/mymemory/i.test(x) && x.split(' ').length <= 4);
      const t = opciones[0] || '';
      if (t) { m[w] = t; escribir(k, m); }
      return t;
    } catch (e) { return ''; }
  }

  // ---------- Expresiones (let's go, give up, gonna…) ----------
  let EXPR = [];
  const tokRaw = s => s.toLowerCase().replace(/[’`]/g, "'");
  // Mismas palabras que los botones del subtítulo, en el mismo orden.
  const tokensDe = texto => (texto.match(/[A-Za-z’']+/g) || []).map(tokRaw);
  async function cargarExpresiones() {
    try {
      const j = await (await fetch('data/expresiones.json')).json();
      EXPR = Object.entries(j.expresiones).map(([clave, [es, nota]]) => ({
        clave: clave.split('|')[0], es, nota,
        formas: clave.split('|').map(f => tokRaw(f).split(/[^a-z']+/).filter(Boolean)),
      }));
    } catch (e) { EXPR = []; }
  }
  // Expresiones de la frase que incluyen la palabra número k. Las más largas primero.
  function expresionesEn(texto, k) {
    const toks = tokensDe(texto);
    const out = [];
    for (const x of EXPR) {
      for (const f of x.formas) {
        for (let s = Math.max(0, k - f.length + 1); s <= k && s + f.length <= toks.length; s++) {
          if (f.every((t, j) => toks[s + j] === t)) { out.push({ clave: x.clave, es: x.es, nota: x.nota, texto: toks.slice(s, s + f.length).join(' '), desde: s, hasta: s + f.length - 1, largo: f.length }); break; }
        }
        if (out.length && out[out.length - 1].clave === x.clave) break;
      }
    }
    // Forma hablada terminada en «in'» (lovin' = loving).
    const t = toks[k];
    if (t && /[a-z]in'$/.test(t) && !out.some(o => o.largo === 1)) out.push({ clave: t, es: '', nota: `forma hablada de «${t.slice(0, -1)}g»`, texto: t, desde: k, hasta: k, largo: 1, base: t.slice(0, -1) + 'g' });
    return out.sort((a, b) => b.largo - a.largo).slice(0, 2);
  }

  g.Letras = { cargarExpresiones, expresionesEn, tokensDe, cargar, parsear, norm, traducirLineas, traducirPalabra, significado, parsearWikt, enContexto, explicarTipo };
})(window);
