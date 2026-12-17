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
    VERSION: 10,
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
    // Se aprende de a 5 palabras. Al aprender una, se abre la siguiente de la lista (los temas van en orden).
    ACTIVAS: 5,
    curriculo() { return [...new Set(App.datos.semanas.flatMap(s => s.palabras))].filter(w => App.datos.palabras[w]); },
    aprendida: w => SRS.ficha(App.prog, w).aprendida,
    palabrasActivas() { return App.curriculo().filter(w => !App.aprendida(w)).slice(0, App.ACTIVAS); },
    temaDe(w) { const s = App.datos.semanas.find(x => x.palabras.includes(w)); return s ? s.titulo || '' : ''; },
    // Para el repaso: lista personal + palabras activas + las ya aprendidas (salen como pregunta sorpresa).
    datosRepaso() {
      const extras = Object.keys(App.prog.extras || {});
      const enJuego = [...App.curriculo().filter(App.aprendida), ...App.palabrasActivas()];
      return { semanas: [{ numero: 0, palabras: extras, canciones: [] }, { numero: 1, palabras: enJuego, canciones: [] }], palabras: App.dic };
    },
    // Palabras que hacen pausar la canción: las 5 activas + la lista personal no aprendida.
    palabrasPausa() {
      return new Set([...App.palabrasActivas(), ...Object.keys(App.prog.extras || {}).filter(w => !App.aprendida(w))].filter(w => App.dic[w]));
    },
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
      const activas = App.palabrasActivas();
      const total = App.curriculo().length;
      const aprendidas = App.curriculo().filter(App.aprendida).length;
      const pct = Math.round(100 * aprendidas / (total || 1));
      const racha = SRS.rachaActual(App.prog);
      const meta = SRS.ACIERTOS_PARA_APRENDER;
      const hora = new Date().getHours();
      const saludo = hora < 12 ? '¡Buenos días!' : hora < 19 ? '¡Buenas tardes!' : '¡Buenas noches!';
      const nCanciones = App.datos.canciones.filter(c => c.marcas.some(m => activas.includes(m.palabra))).length;
      const nMias = App.curriculo().filter(App.aprendida).length + Object.keys(App.prog.extras || {}).length;
      const chips = activas.map(w => {
        const f = SRS.ficha(App.prog, w);
        const n = Math.min(f.aciertos, meta);
        const estrellas = Array.from({ length: meta }, (_, i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('');
        return `<button class="palabra" data-decir="${esc(w)}" aria-label="${esc(w)}: ${esc(App.dic[w].es)}. ${n} de ${meta} estrellas">
          <span class="pw" lang="en">${esc(w)}</span>
          <span class="pes">${esc(App.dic[w].es.split(' / ')[0])}</span>
          <span class="pst" aria-hidden="true">${estrellas}</span>
          <span class="poir" aria-hidden="true">🔊</span></button>`;
      }).join('');
      const tema = activas.length ? App.temaDe(activas[0]) : '';
      const item = (ir, ic, titulo, sub, cls, extra) => `<button class="menu-item ${cls}" data-ir="${ir}">
          <span class="mi-ic" aria-hidden="true">${ic}</span>
          <span class="mi-tx"><b>${titulo}${extra || ''}</b><small>${sub}</small></span>
          <span class="mi-flecha" aria-hidden="true">›</span></button>`;
      App.pintar(`
        <header class="top">
          <p class="top-saludo">${saludo}</p>
          <h1>🎸 Cody-lingo</h1>
          <p class="top-lema">Inglés de negocios con tu música</p>
          ${racha > 0 ? `<p class="racha">🔥 ${racha} ${racha === 1 ? 'día' : 'días seguidos'}</p>` : ''}
        </header>

        <section class="tarjeta progreso-card">
          <div class="pc-cabeza">
            <div>
              <p class="eyebrow">Tus palabras de ahora</p>
              <h2>${esc(tema || '¡Completaste todo!')}</h2>
              <p class="sub"><b>${aprendidas}</b> de ${total} aprendidas</p>
            </div>
            <div class="anillo" style="--p:${pct}" role="img" aria-label="${pct}% aprendido"><span>${pct}%</span></div>
          </div>
          ${activas.length ? `<div class="palabras">${chips}</div>
          <p class="ayuda">Junta ${meta} ★ en el repaso y la palabra queda aprendida. Entonces se abre otra nueva.</p>`
          : '<p class="msg-premio">🏆 ¡Aprendiste todas las palabras!</p>'}
        </section>

        <nav class="menu" aria-label="Menú">
          ${item('elegirCancion', '🎵', 'Escuchar una canción', `${nCanciones} canciones con tus palabras`, 'mi-prim')}
          ${item('repaso', '🧠', 'Repasar', '5 minutos para ganar estrellas', 'mi-sec')}
          ${item('dato', '📰', 'Dato del día', App.hayDatoNuevo() ? 'Fútbol y tecnología en inglés' : 'Ya leíste el de hoy ✔', 'mi-dato', App.hayDatoNuevo() ? ' <span class="nuevo">¡Nuevo!</span>' : '')}
          ${item('misPalabras', '⭐', 'Mis palabras', nMias ? `${nMias} guardadas` : 'Aquí se juntan las que aprendes', 'mi-ter')}
        </nav>

        <footer class="pie">
          <span>Cody-lingo · versión ${App.VERSION}</span>
          <button class="btn-editor" data-ir="pin" aria-label="Editor">⚙</button>
        </footer>`);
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

    // Solo las canciones que tienen alguna de sus 5 palabras de ahora; primero las que tienen más. Él elige.
    elegirCancion() {
      const activas = App.palabrasActivas();
      const enCancion = c => [...new Set(c.marcas.map(m => m.palabra))].filter(w => activas.includes(w));
      const lista = App.datos.canciones.map(c => ({ c, ws: enCancion(c) })).filter(x => x.ws.length)
        .sort((a, b) => b.ws.length - a.ws.length || (App.prog.escuchadas[a.c.id] || 0) - (App.prog.escuchadas[b.c.id] || 0));
      // Canciones con palabras que ya aprendió: siguen abiertas para volver a escucharlas.
      const enLista = new Set(lista.map(x => x.c.id));
      const sabidas = App.datos.canciones.filter(c => !enLista.has(c.id))
        .map(c => ({ c, ws: [...new Set(c.marcas.map(m => m.palabra))].filter(App.aprendida) })).filter(x => x.ws.length);
      const cerradas = App.datos.canciones.length - lista.length - sabidas.length;
      const tarjeta = ({ c, ws }) => {
        const a = artista(c.artista);
        const veces = App.prog.escuchadas[c.id] || 0;
        return `<button class="card-cancion ${a.clase}" data-ir="player" data-arg="${esc(c.id)}">
          <span class="cc-img"><img src="https://i.ytimg.com/vi/${encodeURIComponent(c.youtube)}/mqdefault.jpg" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'cc-icono',textContent:'${a.icono}'}))"></span>
          <span class="cc-info">
            <span class="cc-titulo" lang="en">${esc(c.titulo)}</span>
            <span class="cc-artista">${a.icono} ${esc(c.artista)}${c.anio ? ' · ' + esc(c.anio) : ''}</span>
            <span class="cc-aprende">${ws.every(App.aprendida) ? 'Repasas' : 'Aprendes'}: <b lang="en">${ws.map(esc).join(', ')}</b></span>
          </span>
          ${veces ? '<span class="cc-visto" aria-label="Ya la escuchaste">✔</span>' : ''}
        </button>`;
      };
      App.pintar(`
        <h1 class="titulo-pant">🎵 Elige una canción</h1>
        <p class="sub centro">Canciones con tus palabras de ahora: <b lang="en">${activas.map(esc).join(', ')}</b></p>
        <div class="lista-canciones">${lista.map(tarjeta).join('') || '<p class="tarjeta">No hay canciones con estas palabras.</p>'}</div>
        ${sabidas.length ? `<h2 class="sub-lista">🎧 Para volver a escuchar</h2><div class="lista-canciones">${sabidas.map(tarjeta).join('')}</div>` : ''}
        ${cerradas > 0 ? `<p class="tarjeta centro">🔒 Hay <b>${cerradas}</b> canciones más. Se abren cuando aprendas nuevas palabras.</p>` : ''}
        <button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>`);
    },

    misPalabras() {
      const todas = [...App.curriculo(), ...Object.keys(App.prog.extras || {})].filter((w, i, a) => a.indexOf(w) === i && App.dic[w]);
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
    App.guardar();
    App.ir('inicio');
  }

  // Actualización: busca versión nueva al abrir y al volver a la app; cuando llega, recarga sola una vez.
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const habiaControl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habiaControl || recargando || App.pantalla === 'player') return; // no cortar una canción
      recargando = true; location.reload();
    });
  }
  document.addEventListener('DOMContentLoaded', iniciar);
})(window);
