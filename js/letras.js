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
  async function traducirTexto(texto) {
    const r = await fetch('https://api.mymemory.translated.net/get?langpair=en|es&q=' + encodeURIComponent(texto));
    const j = await r.json();
    const t = (j.responseData && j.responseData.translatedText) || '';
    if (j.quotaFinished || j.responseStatus == 429 || /MYMEMORY WARNING/i.test(t)) throw new Error('cuota');
    return j.responseStatus == 200 ? decodificar(t) : '';
  }

  // Traduce todas las líneas (sin repetir coros). Llama alAvanzar(mapa) a medida que llegan.
  async function traducirLineas(clave, textos, alAvanzar) {
    const k = 'icr_tr_' + clave;
    const mapa = leer(k) || {};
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
  function parsearWikt(t) {
    const i = t.indexOf('{{lengua|en}}'); if (i < 0) return null;
    let sec = t.slice(i + 13); const j = sec.indexOf('{{lengua|'); if (j >= 0) sec = sec.slice(0, j);
    const limpiar = s => s
      .replace(/\{\{fv-en\|([^|}]+)\|([^}]+)\}\}/g, (_, a, b) => `${b.replace(/\|/g, ' ')} de «${a}»`)
      .replace(/\{\{(?:plm|l|l\+|csem)[^|}]*\|([^}|]+)[^}]*\}\}/g, '$1')
      .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
      .replace(/'{2,}/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').replace(/^[\s.,;:]+|[\s.,;:]+$/g, '');
    const defs = [...sec.matchAll(/^;\d+[^:\n]*:\s*(.+)$/gm)].map(m => limpiar(m[1])).filter(Boolean);
    const audio = (sec.match(/audio\d*=\s*((?:en-us|En-us|LL-Q1860)[^|\n}]+)/) || [])[1];
    if (!defs.length) return null;
    return {
      es: [...new Set(defs)].slice(0, 2).join(' / ').slice(0, 80),
      audio: audio ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(audio.trim()) : null,
    };
  }
  async function wikcionario(w) {
    try {
      const j = await (await fetch(`https://es.wiktionary.org/w/api.php?action=parse&page=${encodeURIComponent(w)}&prop=wikitext&format=json&origin=*`)).json();
      return j.parse ? parsearWikt(j.parse.wikitext['*']) : null;
    } catch (e) { return null; }
  }

  // Devuelve { es, audio } para una palabra suelta.
  async function significado(w) {
    const k = 'icr_sig';
    const m = leer(k) || {};
    if (m[w]) return m[w];
    const r = (await wikcionario(w)) || { es: await traducirPalabra(w), audio: null };
    if (r.es) { m[w] = r; escribir(k, m); }
    return r;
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

  g.Letras = { cargar, parsear, norm, traducirLineas, traducirPalabra, significado, parsearWikt };
})(window);
