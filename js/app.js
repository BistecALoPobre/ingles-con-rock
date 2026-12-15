// Pantallas principales: inicio, elegir canción, mis palabras. Navegación simple.
(function (g) {
  const $app = () => document.getElementById('app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const ARTISTAS = {
    'The Beatles': { icono: '🪲', clase: 'a-beatles' },
    "Guns N' Roses": { icono: '🌹', clase: 'a-gnr' },
    'Michael Jackson': { icono: '🧤', clase: 'a-mj' },
  };
  const artista = n => ARTISTAS[n] || { icono: '🎵', clase: 'a-otro' };

  const FELICITACIONES = ['¡Muy bien!', '¡Excelente!', '¡Eso es!', '¡Perfecto!', '¡Bravazo!', '¡Así se hace!'];
  const felicitar = () => FELICITACIONES[Math.floor(Math.random() * FELICITACIONES.length)];

  // Voz: primero grabación humana (audio/<palabra>.mp3). Si no hay, la mejor voz del celular.
  let vozEn = null;
  function buscarVoz() {
    const vs = speechSynthesis.getVoices().filter(v => /^en[-_]US/i.test(v.lang));
    vozEn = vs.find(v => /natural|neural|enhanced|premium/i.test(v.name)) || vs.find(v => /google/i.test(v.name)) || vs[0] || null;
  }
  if ('speechSynthesis' in g) { buscarVoz(); speechSynthesis.onvoiceschanged = buscarVoz; }
  function hablarTTS(texto, lento) {
    if (!('speechSynthesis' in g)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'en-US'; if (vozEn) u.voice = vozEn;
    u.rate = lento === false ? 0.9 : 0.75;
    speechSynthesis.speak(u);
  }
  let sonando = null;
  // Grabación humana de Wikimedia Commons; si no existe, voz del celular.
  function decir(texto, lento) {
    const w = String(texto).toLowerCase();
    const info = App.dic && App.dic[w];
    decirUrl((info && info.audio) || 'https://commons.wikimedia.org/wiki/Special:FilePath/En-us-' + encodeURIComponent(w) + '.ogg', texto, lento);
  }
  function decirUrl(url, texto, lento) {
    if ('speechSynthesis' in g) speechSynthesis.cancel();
    if (sonando) { sonando.pause(); sonando = null; }
    const a = new Audio(url);
    let respaldo = false;
    const usarTTS = () => { if (!respaldo) { respaldo = true; hablarTTS(texto, lento); } };
    a.preservesPitch = true;
    a.playbackRate = lento === false ? 1 : 0.85;
    a.onerror = usarTTS;
    a.play().catch(e => { if (e.name !== 'AbortError') usarTTS(); });
    sonando = a;
  }

  const App = g.App = {
    datos: null, prog: null, esc, artista, felicitar, decir, decirUrl,
    // Leer una frase entera en inglés (voz del celular, despacio).
    hablar(texto) { if (sonando) { sonando.pause(); sonando = null; } hablarTTS(texto, true); },
    guardar() { Store.guardarProgreso(App.prog); },
    // Diccionario = palabras del JSON + palabras que tu papá agregó tocando los subtítulos.
    dic: {},
    armarDic() {
      const extras = App.prog.extras || {};
      App.dic = {};
      for (const [w, x] of Object.entries(extras)) App.dic[w] = { es: x.es || '', pron: '', frase: null, fraseEs: '', audio: x.audio || null };
      Object.assign(App.dic, App.datos.palabras);
    },
    agregarExtra(w, es, audio) {
      App.prog.extras = App.prog.extras || {};
      if (App.datos.palabras[w] || App.prog.extras[w]) return false;
      App.prog.extras[w] = { es, audio: audio || null, fecha: SRS.hoy() };
      App.guardar(); App.armarDic(); return true;
    },
    quitarExtra(w) { delete App.prog.extras[w]; App.guardar(); App.armarDic(); },
    // Para el repaso: la lista personal cuenta como "semana 0" (siempre activa).
    datosRepaso() { return { semanas: [{ numero: 0, palabras: Object.keys(App.prog.extras || {}), canciones: [] }, ...App.datos.semanas], palabras: App.dic }; },
    // Palabras que hacen pausar la canción: todas las no aprendidas hasta esta semana + la lista personal.
    palabrasPausa() { return new Set(SRS.palabrasHasta(App.datosRepaso(), App.prog.semana).filter(w => App.dic[w] && !SRS.ficha(App.prog, w).aprendida)); },
    semanaActual() { return App.datos.semanas.find(s => s.numero === App.prog.semana) || App.datos.semanas[0]; },
    cancion: id => App.datos.canciones.find(c => c.id === id),
    pintar(html) { const el = $app(); el.innerHTML = html; el.scrollTop = 0; g.scrollTo(0, 0); const h = el.querySelector('h1,h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } },
    ir(pantalla, arg) {
      if (App.salirPantalla) { const f = App.salirPantalla; App.salirPantalla = null; f(); }
      if ('speechSynthesis' in g) speechSynthesis.cancel();
      if (sonando) { sonando.pause(); sonando = null; }
      App.pantalla = pantalla; App.atras = null;
      PANTALLAS[pantalla](arg);
    },
  };

  const PANTALLAS = App.PANTALLAS = {
    inicio() {
      const sem = App.semanaActual();
      const aprendidas = sem.palabras.filter(w => SRS.ficha(App.prog, w).aprendida).length;
      const racha = SRS.rachaActual(App.prog);
      const chips = sem.palabras.map(w => {
        const f = SRS.ficha(App.prog, w);
        const meta = SRS.ACIERTOS_PARA_APRENDER;
        const estrellas = f.aprendida ? '✅' : '★'.repeat(Math.min(f.aciertos, meta)) + '☆'.repeat(Math.max(0, meta - f.aciertos));
        return `<button class="chip ${f.aprendida ? 'chip-ok' : ''}" data-decir="${esc(w)}" aria-label="${esc(w)}: ${esc(App.dic[w].es)}">
          <span class="chip-w" lang="en">${esc(w)}</span><span class="chip-s" aria-hidden="true">${estrellas}</span></button>`;
      }).join('');
      App.pintar(`
        <header class="top"><h1>🎸 Codylingo</h1>
          ${racha > 0 ? `<p class="racha">🔥 ${racha} ${racha === 1 ? 'día' : 'días seguidos'}</p>` : ''}</header>
        <section class="tarjeta">
          <h2>Mis palabras de esta semana</h2>
          <p class="sub">Semana ${sem.numero}${sem.titulo ? ` · ${esc(sem.titulo)}` : ''}<br><b>${aprendidas} de ${sem.palabras.length}</b> aprendidas</p>
          <div class="barra"><div style="width:${Math.round(100 * aprendidas / (sem.palabras.length || 1))}%"></div></div>
          <p class="ayuda">Toca una palabra para escucharla.</p>
          <div class="chips chips-grid">${chips}</div>
        </section>
        <button class="btn btn-grande btn-prim" data-ir="elegirCancion">🎵 Escuchar una canción</button>
        <button class="btn btn-grande btn-sec" data-ir="repaso">🧠 Repasar (5 minutos)</button>
        <button class="btn btn-grande btn-dato" data-ir="dato">📰 Dato del día ${App.hayDatoNuevo() ? '<span class="nuevo">¡Nuevo!</span>' : '✔'}</button>
        <button class="btn btn-grande btn-ter" data-ir="misPalabras">⭐ Mis palabras</button>
        <button class="btn-editor" data-ir="pin" aria-label="Editor">⚙</button>`);
    },

    nuevaSemana() {
      const sem = App.semanaActual();
      App.pintar(`
        <section class="tarjeta centro grande-txt">
          <p class="emoji">🎉</p>
          <h1>¡Nueva semana!</h1>
          <p>Empieza la <b>semana ${sem.numero}</b>${sem.titulo ? `: <b>${esc(sem.titulo)}</b>` : ''} con ${sem.palabras.length} palabras nuevas.</p>
          <p>Las palabras que aún estás aprendiendo siguen en tus repasos.</p>
        </section>
        <button class="btn btn-grande btn-prim" data-ir="inicio">¡Vamos!</button>`);
    },

    // Todas las canciones de la semana a la vista, con lo que aprende en cada una. Él elige.
    elegirCancion() {
      const sem = App.semanaActual();
      const semanaDe = id => App.datos.semanas.find(s => s.canciones.includes(id));
      const tarjeta = c => {
        const a = artista(c.artista), s = semanaDe(c.id) || sem;
        const palabras = [...new Set(c.marcas.map(m => m.palabra))].filter(w => s.palabras.includes(w));
        const veces = App.prog.escuchadas[c.id] || 0;
        return `<button class="card-cancion ${a.clase}" data-ir="player" data-arg="${esc(c.id)}">
          <span class="cc-icono" aria-hidden="true">${a.icono}</span>
          <span class="cc-info">
            <span class="cc-titulo" lang="en">${esc(c.titulo)}</span>
            <span class="cc-artista">${esc(c.artista)}${c.anio ? ' · ' + esc(c.anio) : ''}</span>
            ${palabras.length ? `<span class="cc-aprende">Aprendes: <b lang="en">${palabras.slice(0, 6).map(esc).join(', ')}${palabras.length > 6 ? '…' : ''}</b></span>` : ''}
          </span>
          ${veces ? '<span class="cc-visto" aria-label="Ya la escuchaste">✔</span>' : ''}
        </button>`;
      };
      const deSemana = sem.canciones.map(App.cancion).filter(Boolean);
      const otras = App.datos.canciones.filter(c => !sem.canciones.includes(c.id));
      App.pintar(`
        <h1 class="titulo-pant">🎵 Elige una canción</h1>
        <p class="sub centro">Semana ${sem.numero}${sem.titulo ? ': ' + esc(sem.titulo) : ''}</p>
        <div class="lista-canciones">${deSemana.map(tarjeta).join('') || '<p class="tarjeta">Esta semana no tiene canciones todavía.</p>'}</div>
        ${otras.length ? `<h2 class="sub-lista">Más canciones</h2><div class="lista-canciones">${otras.map(tarjeta).join('')}</div>` : ''}
        <button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>`);
    },

    misPalabras() {
      const todas = SRS.palabrasHasta(App.datosRepaso(), App.prog.semana).filter((w, i, a) => a.indexOf(w) === i && App.dic[w]);
      const aprendidas = todas.filter(w => SRS.ficha(App.prog, w).aprendida);
      const extras = Object.keys(App.prog.extras || {}).filter(w => !SRS.ficha(App.prog, w).aprendida);
      const fila = (w, quitar) => `<li class="fila-pal">
          <button class="btn-audio" data-decir="${esc(w)}" aria-label="Escuchar ${esc(w)}">🔊</button>
          <div><span class="pal" lang="en">${esc(w)}</span><span class="sig">${esc(App.dic[w].es)}</span>${App.dic[w].pron ? `<span class="pron">Se dice: «${esc(App.dic[w].pron)}»</span>` : ''}</div>
          ${quitar ? `<button class="btn-mini btn-borrar" data-quitar-extra="${esc(w)}" aria-label="Quitar ${esc(w)}">🗑</button>` : ''}</li>`;
      App.pintar(`
        <h1 class="titulo-pant">⭐ Mis palabras</h1>
        <p class="tarjeta centro">Ya aprendiste <b>${aprendidas.length}</b> ${aprendidas.length === 1 ? 'palabra' : 'palabras'}.${aprendidas.length ? ' ¡Felicitaciones!' : ''}</p>
        ${aprendidas.length ? `<ul class="lista-pal">${aprendidas.map(w => fila(w)).join('')}</ul>`
          : `<p class="tarjeta">Todavía no hay palabras aprendidas. Una palabra se aprende cuando la aciertas 5 veces en el repaso. ¡Tú puedes!</p>`}
        <h2>📌 Palabras que elegí</h2>
        ${extras.length ? `<ul class="lista-pal">${extras.map(w => fila(w, true)).join('')}</ul>`
          : `<p class="tarjeta">Cuando suene una canción, toca cualquier palabra del subtítulo para agregarla aquí.</p>`}
        <button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>`);
      document.querySelectorAll('[data-quitar-extra]').forEach(b => b.onclick = () => { App.quitarExtra(b.dataset.quitarExtra); App.ir('misPalabras'); });
    },
  };

  // Eventos: un solo listener para todos los botones.
  document.addEventListener('click', e => {
    const b = e.target.closest('button,[data-ir]');
    if (!b) return;
    if (b.dataset.decir) { decir(b.dataset.decir); return; }
    if (b.dataset.ir) { e.preventDefault(); const a = b.dataset.arg; App.ir(b.dataset.ir, a != null && /^-?\d+$/.test(a) ? Number(a) : a); }
  });

  // Flecha atrás de Android: primero cierra lo abierto, luego vuelve al inicio.
  // Solo desde el inicio sale de la app.
  function atras() {
    if (App.atras && App.atras()) return true;
    if (!App.pantalla || App.pantalla === 'inicio') return false;
    App.ir(/^ed[A-Z]/.test(App.pantalla) ? 'editor' : 'inicio');
    return true;
  }
  g.addEventListener('popstate', () => {
    if (atras()) history.pushState({ icr: 1 }, '');
    else history.back();
  });

  async function iniciar() {
    history.replaceState({ icr: 0 }, '');
    history.pushState({ icr: 1 }, '');
    try { App.datos = await Store.cargarDatos(); }
    catch (e) { App.pintar(`<p class="tarjeta">No se pudo cargar la app. Revisa tu internet y vuelve a abrirla.</p>`); return; }
    App.prog = Store.cargarProgreso();
    if (!App.datos.semanas.find(s => s.numero === App.prog.semana)) App.prog.semana = App.datos.semanas[0].numero;
    // Datos nuevos (por ejemplo, el cambio a palabras de negocios): empezar desde la semana 1.
    if ((App.prog.datosVersion || 1) !== (App.datos.version || 1)) {
      App.prog.datosVersion = App.datos.version || 1;
      App.prog.semana = App.datos.semanas[0].numero; App.prog.inicioSemana = SRS.hoy();
    }
    App.armarDic();
    Letras.cargarExpresiones();
    const cambio = SRS.revisarSemana(App.prog, Math.max(...App.datos.semanas.map(s => s.numero)));
    App.guardar();
    App.ir(cambio ? 'nuevaSemana' : 'inicio');
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('DOMContentLoaded', iniciar);
})(window);
