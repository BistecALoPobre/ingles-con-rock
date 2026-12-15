// Sección "Dato del día": lecturas cortas de fútbol, tecnología e historia, una línea en inglés y su traducción.
// Si entiende, el siguiente es un poco más difícil. Si no, ese mismo dato se repite al día siguiente.
(function (g) {
  const { esc } = App;
  const TEMAS = { negocios: '💼 Negocios', futbol: '⚽ Fútbol', tecnologia: '💻 Tecnología', historia: '📜 Historia' };
  const SEGUIDOS_PARA_SUBIR = 2; // dos "sí" seguidos = sube un nivel
  let DATOS = null;

  async function cargar() {
    if (!DATOS) DATOS = (await (await fetch('data/datos.json')).json()).datos;
    return DATOS;
  }
  function estado() {
    const p = App.prog;
    p.lectura = p.lectura || { nivel: 1, seguidos: 0, vistos: {}, pendiente: null, hoy: null };
    return p.lectura;
  }
  const nivelMax = () => Math.max(...DATOS.map(d => d.nivel));

  // Primero lo que no entendió; luego uno nuevo del nivel más cercano al suyo.
  function siguiente(L, excepto) {
    if (L.pendiente && L.pendiente !== excepto && DATOS.some(d => d.id === L.pendiente)) return L.pendiente;
    const nuevos = DATOS.filter(d => !L.vistos[d.id] && d.id !== excepto);
    if (nuevos.length) return nuevos.sort((a, b) => Math.abs(a.nivel - L.nivel) - Math.abs(b.nivel - L.nivel) || a.nivel - b.nivel)[0].id;
    // Ya leyó todos: el que menos entendió o el que leyó hace más tiempo.
    const v = DATOS.filter(d => d.id !== excepto).sort((a, b) => (L.vistos[a.id].entendio - L.vistos[b.id].entendio) || (L.vistos[a.id].fecha < L.vistos[b.id].fecha ? -1 : 1));
    return (v[0] || DATOS[0]).id;
  }

  // Para el botón del inicio: ¿hay dato sin leer hoy?
  App.hayDatoNuevo = () => { const L = estado(); return !L.hoy || L.hoy.fecha !== SRS.hoy() || !L.hoy.leido; };

  App.PANTALLAS.dato = async function (idExtra) {
    App.pintar('<p class="tarjeta centro">Cargando…</p>');
    try { await cargar(); } catch (e) { return App.pintar(`<p class="tarjeta">No se pudieron cargar los datos. Revisa tu internet.</p><button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>`); }
    if (App.pantalla !== 'dato') return;
    const L = estado();
    for (const k of Object.keys(L.vistos)) if (!DATOS.some(d => d.id === k)) delete L.vistos[k]; // datos que ya no existen
    if (!L.hoy || L.hoy.fecha !== SRS.hoy() || !DATOS.some(d => d.id === L.hoy.id)) { L.hoy = { fecha: SRS.hoy(), id: siguiente(L), leido: false }; App.guardar(); }
    const id = idExtra || L.hoy.id;
    const d = DATOS.find(x => x.id === id) || DATOS[0];
    const repetido = L.vistos[d.id] && !L.vistos[d.id].entendio;

    const lineaHtml = (en, i) => {
      const partes = en.split(/([A-Za-z’']+)/);
      // El signo que va pegado a la palabra (punto, coma, !) no se separa de ella al cortar la línea.
      return partes.map((tok, k) => {
        if (k % 2 === 0) return esc(k > 0 ? tok.replace(/^\S+/, '') : tok);
        const pegado = ((partes[k + 1] || '').match(/^\S+/) || [''])[0];
        return `<span class="nw"><button class="w-dato" data-l="${i}" data-k="${(k - 1) / 2}">${esc(tok)}</button>${esc(pegado)}</span>`;
      }).join('');
    };
    App.pintar(`
      <h1 class="titulo-pant">📰 ${idExtra ? 'Otro dato' : 'Dato del día'}</h1>
      <p class="tema-dato">${TEMAS[d.tema] || ''} · Nivel ${d.nivel}${repetido ? ' · 🔁 Lo leemos otra vez' : ''}</p>
      <section class="tarjeta lectura">
        <h2>${esc(d.titulo)}</h2>
        ${d.lineas.map(([en, es], i) => `<div class="linea-dato">
          <div class="linea-en"><p lang="en">${lineaHtml(en, i)}</p><button class="btn-audio btn-audio-sm" data-linea="${i}" aria-label="Escuchar la frase">🔊</button></div>
          <p class="linea-es">${esc(es)}</p></div>`).join('')}
      </section>
      <p class="ayuda centro">Toca una palabra en inglés para ver qué significa.</p>
      <div id="pregunta-dato">
        <h2 class="pregunta">¿Entendiste?</h2>
        <div class="fila-btn">
          <button class="btn btn-grande btn-prim" id="d-si">👍 Sí, entendí</button>
          <button class="btn btn-grande btn-sec" id="d-no">🤔 No todo</button>
        </div>
      </div>
      <button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>
      <div id="popup-dato"></div>`);

    document.querySelectorAll('[data-linea]').forEach(b => b.onclick = () => App.hablar(d.lineas[+b.dataset.linea][0]));
    document.querySelector('.lectura').onclick = e => {
      const b = e.target.closest('.w-dato'); if (!b) return;
      const [en, es] = d.lineas[+b.dataset.l];
      abrirPalabra(b, en, es, +b.dataset.k);
    };

    const responder = entendio => {
      const v = L.vistos[d.id] || { veces: 0 };
      L.vistos[d.id] = { veces: v.veces + 1, entendio, fecha: SRS.hoy() };
      let subio = false;
      if (entendio) {
        if (L.pendiente === d.id) L.pendiente = null;
        L.seguidos++;
        if (L.seguidos >= SEGUIDOS_PARA_SUBIR && L.nivel < nivelMax()) { L.nivel++; L.seguidos = 0; subio = true; }
      } else { L.pendiente = d.id; L.seguidos = 0; }
      if (!idExtra) L.hoy.leido = true;
      SRS.marcarDia(App.prog); App.guardar();
      document.getElementById('pregunta-dato').innerHTML = entendio
        ? `<p class="msg-ok">🎉 ${App.felicitar()}</p>
           ${subio ? `<p class="msg-premio">⬆ ¡Subiste al nivel ${L.nivel}! El próximo dato será un poquito más difícil.</p>` : ''}
           <p class="msg-suave">Mañana hay un dato nuevo.</p>
           <button class="btn btn-grande btn-sec" id="d-otro">📰 Leer otro dato</button>`
        : `<p class="msg-casi">No pasa nada 💪 Mañana lo volvemos a leer.</p>
           <p class="msg-suave">Toca las palabras que no conoces para ver qué significan.</p>
           <button class="btn btn-grande btn-sec" id="d-otra-vez">🔁 Leerlo otra vez ahora</button>`;
      const otro = document.getElementById('d-otro');
      if (otro) otro.onclick = () => App.ir('dato', siguiente(L, d.id));
      const otraVez = document.getElementById('d-otra-vez');
      if (otraVez) otraVez.onclick = () => { App.ir('dato', d.id); };
    };
    document.getElementById('d-si').onclick = () => responder(true);
    document.getElementById('d-no').onclick = () => responder(false);
  };

  // Ventana con el significado de la palabra tocada (con expresión si va junto con otras).
  let cerrar = null;
  async function abrirPalabra(boton, en, es, k) {
    const exprs = Letras.expresionesEn(en, k);
    const larga = exprs.find(x => x.largo > 1), corta = exprs.find(x => x.largo === 1);
    const w = (corta && corta.base) || Letras.norm(boton.textContent);
    const cont = document.getElementById('popup-dato');
    let r = null, principal = '';
    const pintar = () => {
      const cur = App.dic[w];
      let sig = '';
      if (cur) { principal = cur.es; sig = `<p class="carta-es">${esc(cur.es)}</p>`; }
      else if (!r) sig = '<p class="nota-osc">Buscando significado…</p>';
      else if (r.defs.length) {
        const i = larga ? -1 : Letras.enContexto(r.defs, es);
        const d = r.defs[Math.max(0, i)]; principal = d.es;
        const tipo = Letras.explicarTipo(d.tipo);
        sig = `<p class="carta-es">${esc(d.es)}</p>${tipo || d.nota ? `<p class="sig-tipo">${esc(tipo)}${tipo && d.nota ? ' · ' : ''}${d.nota ? 'en ' + esc(d.nota) : ''}</p>` : ''}`;
      }
      const obj = larga ? { clave: larga.texto, es: larga.es } : { clave: w, es: principal || (corta && corta.es) || '' };
      const ya = !!App.dic[obj.clave];
      cont.innerHTML = `<div class="overlay" role="dialog" aria-modal="true"><div class="carta">
        <p class="carta-w" lang="en">${esc(boton.textContent)}</p>
        ${[larga, corta].filter(x => x && (x.es || x.nota)).map(x => `<div class="expr">${x.largo > 1 ? '<p class="sig-label">En esta frase va junto:</p>' : ''}
          <p class="expr-t" lang="en">${esc(x.texto)}${x.es ? ` = <span class="expr-es">${esc(x.es)}</span>` : ''}</p>${x.nota ? `<p class="sig-tipo">${esc(x.nota)}</p>` : ''}</div>`).join('')}
        ${larga || corta ? `<p class="sig-label">La palabra sola «${esc(w)}»:</p>` : ''}
        ${sig}
        <button class="btn btn-grande btn-sec" id="pd-oir">🔊 Escuchar</button>
        ${ya ? `<p class="ok-txt centro">✔ «${esc(obj.clave)}» está en tus palabras</p>` : `<button class="btn btn-grande btn-prim" id="pd-add" ${obj.es ? '' : 'disabled'}>📌 Agregar «${esc(obj.clave)}»</button>`}
        <button class="btn btn-grande btn-ter" id="pd-cerrar">✕ Cerrar</button>
      </div></div>`;
      document.getElementById('pd-oir').onclick = () => larga ? App.decir(larga.texto) : (r && r.audio ? App.decirUrl(r.audio, w) : App.decir(w));
      const add = document.getElementById('pd-add');
      if (add) add.onclick = () => { App.agregarExtra(obj.clave, obj.es, larga ? null : r && r.audio); pintar(); };
      document.getElementById('pd-cerrar').onclick = cerrar;
    };
    cerrar = () => { cont.innerHTML = ''; cerrar = null; };
    App.atras = () => { if (cerrar) { cerrar(); return true; } return false; };
    if (larga) App.decir(larga.texto);
    pintar();
    if (App.dic[w]) { if (!larga) App.decir(w); return; }
    r = await Letras.significado(w);
    if (!cerrar) return;
    if (!larga) { if (r.audio) App.decirUrl(r.audio, w); else App.decir(w); }
    pintar();
  }
})(window);
