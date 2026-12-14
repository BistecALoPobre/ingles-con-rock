// Modo editor (PIN). Marcar tiempos, canciones, semanas, palabras, exportar/importar.
(function (g) {
  const { esc } = App;
  const PIN = '1604';
  let desbloqueado = false;

  const guardarDatos = () => {
    App.armarDic();
    const err = Store.validar(App.datos);
    Store.guardarDatos(App.datos);
    return err;
  };
  const volver = `<button class="btn btn-ter" data-ir="editor">⬅ Volver al editor</button>`;
  const semanaDe = id => App.datos.semanas.find(s => s.canciones.includes(id));
  const idYouTube = txt => {
    txt = (txt || '').trim();
    const m = txt.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{11}$/.test(txt) ? txt : null;
  };
  const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cancion';

  App.PANTALLAS.pin = function () {
    if (desbloqueado) return App.ir('editor');
    App.pintar(`<h1 class="titulo-pant">🔒 Editor</h1>
      <section class="tarjeta"><label for="pin">PIN</label>
      <input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" class="campo campo-pin">
      <p id="pin-msg" class="msg-suave" aria-live="polite"></p></section>
      <button class="btn btn-grande btn-prim" id="pin-ok">Entrar</button>
      <button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>`);
    const inp = document.getElementById('pin');
    const probar = () => {
      if (inp.value === PIN) { desbloqueado = true; App.ir('editor'); }
      else { document.getElementById('pin-msg').textContent = 'PIN incorrecto.'; inp.value = ''; inp.focus(); }
    };
    document.getElementById('pin-ok').onclick = probar;
    inp.onkeydown = e => { if (e.key === 'Enter') probar(); };
    inp.focus();
  };

  App.PANTALLAS.editor = function () {
    if (!desbloqueado) return App.ir('pin');
    App.pintar(`<h1 class="titulo-pant">⚙ Editor</h1>
      <div class="editor-menu">
        <button class="btn btn-sec" data-ir="edTiempos">⏱ Marcar tiempos</button>
        <button class="btn btn-sec" data-ir="edCanciones">🎵 Canciones</button>
        <button class="btn btn-sec" data-ir="edSemanas">📅 Semanas y palabras</button>
        <button class="btn btn-sec" data-ir="edProgreso">👤 Semana actual y progreso</button>
        <button class="btn btn-sec" data-ir="edArchivo">💾 Exportar / Importar</button>
      </div>
      <p class="ayuda">${Store.hayDatosLocales() ? 'Usando tus cambios guardados en este celular.' : 'Usando los datos originales (data/canciones.json).'}</p>
      <button class="btn btn-ter" data-ir="inicio">🏠 Salir del editor</button>`);
  };

  // ---------- Marcar tiempos ----------
  App.PANTALLAS.edTiempos = function (idSel) {
    const canciones = App.datos.canciones;
    if (!canciones.length) return App.pintar(`<p class="tarjeta">No hay canciones.</p>${volver}`);
    const c = canciones.find(x => x.id === idSel) || canciones[0];
    const sem = semanaDe(c.id);
    const palabrasBtn = sem ? sem.palabras : Object.keys(App.datos.palabras);
    App.pintar(`<h1 class="titulo-pant">⏱ Marcar tiempos</h1>
      <label for="ed-cancion">Canción</label>
      <select id="ed-cancion" class="campo">${canciones.map(x => `<option value="${esc(x.id)}" ${x.id === c.id ? 'selected' : ''}>${esc(x.titulo)} — ${esc(x.artista)}</option>`).join('')}</select>
      <div class="video"><div id="yt-ed"></div></div>
      <p class="reloj" id="reloj">0.0 s</p>
      <p class="ayuda">Cuando suene una palabra, toca su botón. Se guarda el segundo exacto.</p>
      <div class="chips" id="ed-pal">${palabrasBtn.map(w => `<button class="chip" data-marca="${esc(w)}"><span class="chip-w" lang="en">${esc(w)}</span></button>`).join('')}</div>
      <h2>Marcas (${c.marcas.length})</h2>
      <ul class="lista-marcas" id="ed-marcas"></ul>
      ${volver}`);

    let player = null, timer = null;
    App.salirPantalla = () => { clearInterval(timer); try { player && player.destroy(); } catch (e) {} };
    const ahora = () => (player && player.getCurrentTime ? player.getCurrentTime() : 0);

    const pintarMarcas = () => {
      c.marcas.sort((a, b) => (a.segundo == null) - (b.segundo == null) || a.segundo - b.segundo);
      document.getElementById('ed-marcas').innerHTML = c.marcas.map((m, k) => `<li>
        <span class="pal" lang="en">${esc(m.palabra)}</span>
        <span class="seg">${m.segundo == null ? 'sin tiempo' : m.segundo.toFixed(1) + ' s'}${m.porVerificar ? ' <small>(por verificar)</small>' : ''}</span>
        <span class="acciones">
          <button class="btn-mini" data-k="${k}" data-acc="ir" aria-label="Escuchar desde aquí">▶</button>
          <button class="btn-mini" data-k="${k}" data-acc="-1">−1</button>
          <button class="btn-mini" data-k="${k}" data-acc="+1">+1</button>
          <button class="btn-mini" data-k="${k}" data-acc="ok" aria-label="Marcar como verificada">✔</button>
          <button class="btn-mini btn-borrar" data-k="${k}" data-acc="borrar" aria-label="Borrar">🗑</button>
        </span></li>`).join('');
      document.querySelector('h2').textContent = `Marcas (${c.marcas.length})`;
    };
    pintarMarcas();

    document.getElementById('ed-cancion').onchange = e => App.ir('edTiempos', e.target.value);
    document.getElementById('ed-pal').onclick = e => {
      const b = e.target.closest('[data-marca]'); if (!b) return;
      const w = b.dataset.marca, t = Math.round(ahora() * 10) / 10;
      const ex = c.marcas.find(m => m.palabra === w);
      // Una marca por palabra (la app usa la primera vez que suena).
      if (ex) { ex.segundo = t; ex.porVerificar = false; } else c.marcas.push({ palabra: w, segundo: t, porVerificar: false });
      guardarDatos(); pintarMarcas();
      b.classList.add('chip-ok'); setTimeout(() => b.classList.remove('chip-ok'), 600);
    };
    document.getElementById('ed-marcas').onclick = e => {
      const b = e.target.closest('[data-acc]'); if (!b) return;
      const m = c.marcas[+b.dataset.k];
      const acc = b.dataset.acc;
      if (acc === 'ir') { if (player && m.segundo != null) { player.seekTo(Math.max(0, m.segundo - 5), true); player.playVideo(); } return; }
      if (acc === 'borrar') c.marcas.splice(+b.dataset.k, 1);
      else if (acc === 'ok') m.porVerificar = false;
      else { m.segundo = Math.max(0, Math.round(((m.segundo || 0) + Number(acc)) * 10) / 10); m.porVerificar = false; }
      guardarDatos(); pintarMarcas();
    };

    App.cargarYT().then(YT => {
      if (!document.getElementById('yt-ed')) return;
      player = new YT.Player('yt-ed', {
        videoId: c.youtube, playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => { timer = setInterval(() => { const r = document.getElementById('reloj'); if (r) r.textContent = ahora().toFixed(1) + ' s'; }, 100); },
          onError: () => { document.getElementById('reloj').textContent = 'Este video no se puede embeber. Prueba con otro link.'; },
        },
      });
    }).catch(() => { document.getElementById('reloj').textContent = 'Sin internet: no se puede cargar YouTube.'; });
  };

  // ---------- Canciones ----------
  App.PANTALLAS.edCanciones = function () {
    const opSem = App.datos.semanas.map(s => `<option value="${s.numero}">Semana ${s.numero}</option>`).join('');
    App.pintar(`<h1 class="titulo-pant">🎵 Canciones</h1>
      <section class="tarjeta"><h2>Agregar canción</h2>
        <label>Link de YouTube<input id="c-link" class="campo" placeholder="https://youtu.be/..."></label>
        <label>Título<input id="c-titulo" class="campo"></label>
        <label>Artista<input id="c-artista" class="campo" list="artistas"></label>
        <datalist id="artistas"><option value="The Beatles"><option value="Guns N' Roses"><option value="Michael Jackson"></datalist>
        <label>Año<input id="c-anio" class="campo" inputmode="numeric"></label>
        <label>Semana<select id="c-sem" class="campo">${opSem}</select></label>
        <p id="c-msg" class="msg-suave" aria-live="polite"></p>
        <button class="btn btn-prim" id="c-add">➕ Agregar</button>
      </section>
      <h2>Todas las canciones</h2>
      <ul class="lista-marcas">${App.datos.canciones.map(c => {
        const s = semanaDe(c.id);
        return `<li><span class="pal" lang="en">${esc(c.titulo)}</span><span class="seg">${esc(c.artista)} · ${s ? 'Semana ' + s.numero : 'sin semana'} · ${c.marcas.length} marcas</span>
          <span class="acciones"><button class="btn-mini" data-ir="edTiempos" data-arg="${esc(c.id)}">⏱</button>
          <button class="btn-mini btn-borrar" data-borrar="${esc(c.id)}" aria-label="Borrar">🗑</button></span></li>`;
      }).join('')}</ul>
      ${volver}`);

    document.getElementById('c-add').onclick = () => {
      const msg = document.getElementById('c-msg');
      const yt = idYouTube(document.getElementById('c-link').value);
      const titulo = document.getElementById('c-titulo').value.trim();
      const artista = document.getElementById('c-artista').value.trim();
      if (!yt) return msg.textContent = 'No reconozco ese link de YouTube.';
      if (!titulo || !artista) return msg.textContent = 'Falta título o artista.';
      let id = slug(titulo), n = 2;
      while (App.datos.canciones.some(c => c.id === id)) id = slug(titulo) + '-' + n++;
      App.datos.canciones.push({ id, titulo, artista, anio: Number(document.getElementById('c-anio').value) || null, youtube: yt, marcas: [] });
      App.datos.semanas.find(s => s.numero === Number(document.getElementById('c-sem').value)).canciones.push(id);
      guardarDatos();
      App.ir('edTiempos', id);
    };
    document.querySelectorAll('[data-borrar]').forEach(b => b.onclick = () => {
      const c = App.cancion(b.dataset.borrar);
      if (!confirm(`¿Borrar "${c.titulo}"?`)) return;
      App.datos.canciones = App.datos.canciones.filter(x => x.id !== c.id);
      App.datos.semanas.forEach(s => s.canciones = s.canciones.filter(x => x !== c.id));
      guardarDatos(); App.ir('edCanciones');
    });
  };

  // ---------- Semanas y palabras ----------
  App.PANTALLAS.edSemanas = function (num) {
    const sems = App.datos.semanas;
    const s = sems.find(x => x.numero === num) || sems.find(x => x.numero === App.prog.semana) || sems[0];
    App.pintar(`<h1 class="titulo-pant">📅 Semanas y palabras</h1>
      <label for="s-sel">Semana</label>
      <select id="s-sel" class="campo">${sems.map(x => `<option value="${x.numero}" ${x === s ? 'selected' : ''}>Semana ${x.numero} (${x.palabras.length} palabras, ${x.canciones.length} canciones)</option>`).join('')}</select>
      <ul class="lista-marcas">${s.palabras.map(w => { const p = App.datos.palabras[w] || {}; return `<li>
        <span class="pal" lang="en">${esc(w)}</span><span class="seg">${esc(p.es)} · «${esc(p.pron)}»</span>
        <span class="acciones"><button class="btn-mini" data-editar="${esc(w)}">✏</button><button class="btn-mini btn-borrar" data-quitar="${esc(w)}" aria-label="Quitar">🗑</button></span></li>`; }).join('')}</ul>
      <section class="tarjeta"><h2 id="p-titulo">Agregar palabra</h2>
        <label>Palabra en inglés<input id="p-en" class="campo" autocapitalize="off"></label>
        <label>Significado<input id="p-es" class="campo"></label>
        <label>Pronunciación (para hispanohablantes)<input id="p-pron" class="campo"></label>
        <label>Frase de ejemplo (con ___ donde va la palabra)<input id="p-frase" class="campo" placeholder="I ___ my family."></label>
        <label>Traducción de la frase<input id="p-frasees" class="campo"></label>
        <p id="p-msg" class="msg-suave" aria-live="polite"></p>
        <button class="btn btn-prim" id="p-add">💾 Guardar palabra</button>
      </section>
      <button class="btn btn-sec" id="s-nueva">➕ Nueva semana</button>
      ${sems.length > 1 ? `<button class="btn btn-ter btn-borrar" id="s-borrar">🗑 Borrar la última semana</button>` : ''}
      ${volver}`);

    document.getElementById('s-sel').onchange = e => App.ir('edSemanas', Number(e.target.value));
    const campos = ['en', 'es', 'pron', 'frase', 'frasees'].map(k => document.getElementById('p-' + k));
    document.querySelectorAll('[data-editar]').forEach(b => b.onclick = () => {
      const w = b.dataset.editar, p = App.datos.palabras[w];
      [w, p.es, p.pron, p.frase, p.fraseEs].forEach((v, k) => campos[k].value = v || '');
      document.getElementById('p-titulo').textContent = 'Editar palabra'; campos[1].focus();
    });
    document.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => {
      if (!confirm(`¿Quitar "${b.dataset.quitar}" de la semana ${s.numero}?`)) return;
      s.palabras = s.palabras.filter(w => w !== b.dataset.quitar);
      guardarDatos(); App.ir('edSemanas', s.numero);
    });
    document.getElementById('p-add').onclick = () => {
      const [en, es, pron, frase, fraseEs] = campos.map(x => x.value.trim());
      const w = en.toLowerCase();
      const msg = document.getElementById('p-msg');
      if (!w || !es) return msg.textContent = 'Falta la palabra o el significado.';
      if (frase && !frase.includes('___')) return msg.textContent = 'La frase debe tener ___ donde va la palabra.';
      App.datos.palabras[w] = Object.assign(App.datos.palabras[w] || {}, { es, pron, frase: frase || '___', fraseEs });
      if (!s.palabras.includes(w)) s.palabras.push(w);
      guardarDatos(); App.ir('edSemanas', s.numero);
    };
    document.getElementById('s-nueva').onclick = () => {
      const n = Math.max(...sems.map(x => x.numero)) + 1;
      sems.push({ numero: n, palabras: [], canciones: [] });
      guardarDatos(); App.ir('edSemanas', n);
    };
    const bb = document.getElementById('s-borrar');
    if (bb) bb.onclick = () => {
      const ult = sems[sems.length - 1];
      if (!confirm(`¿Borrar la semana ${ult.numero}? Sus canciones quedan sin semana.`)) return;
      sems.pop();
      if (App.prog.semana > sems[sems.length - 1].numero) { App.prog.semana = sems[sems.length - 1].numero; App.guardar(); }
      guardarDatos(); App.ir('edSemanas');
    };
  };

  // ---------- Semana actual y progreso ----------
  App.PANTALLAS.edProgreso = function () {
    const pr = App.prog;
    const aprendidas = Object.entries(pr.palabras).filter(([, f]) => f.aprendida).map(([w]) => w);
    App.pintar(`<h1 class="titulo-pant">👤 Semana actual y progreso</h1>
      <section class="tarjeta">
        <p>Semana actual: <b>${pr.semana}</b> (desde ${esc(pr.inicioSemana)}). Cambia sola a los 7 días.</p>
        <label>Cambiar a<select id="g-sem" class="campo">${App.datos.semanas.map(s => `<option value="${s.numero}" ${s.numero === pr.semana ? 'selected' : ''}>Semana ${s.numero}</option>`).join('')}</select></label>
        <button class="btn btn-prim" id="g-ok">Cambiar semana</button>
      </section>
      <section class="tarjeta">
        <p>Racha: <b>${SRS.rachaActual(pr)}</b> días · Canciones escuchadas: <b>${Object.values(pr.escuchadas).reduce((a, b) => a + b, 0)}</b></p>
        <p>Aprendidas (${aprendidas.length}): <span lang="en">${aprendidas.map(esc).join(', ') || '—'}</span></p>
        <p>Más falladas: <span lang="en">${Object.entries(pr.palabras).filter(([, f]) => f.fallos).sort((a, b) => b[1].fallos - a[1].fallos).slice(0, 8).map(([w, f]) => `${esc(w)} (${f.fallos})`).join(', ') || '—'}</span></p>
        <button class="btn btn-ter btn-borrar" id="g-reset">🗑 Borrar todo el progreso</button>
      </section>
      ${volver}`);
    document.getElementById('g-ok').onclick = () => {
      pr.semana = Number(document.getElementById('g-sem').value); pr.inicioSemana = SRS.hoy();
      App.guardar(); App.ir('edProgreso');
    };
    document.getElementById('g-reset').onclick = () => {
      if (!confirm('¿Borrar TODO el progreso de tu papá? No se puede deshacer.')) return;
      App.prog = SRS.estadoInicial(); App.guardar(); App.ir('edProgreso');
    };
  };

  // ---------- Exportar / Importar ----------
  App.PANTALLAS.edArchivo = function () {
    App.pintar(`<h1 class="titulo-pant">💾 Exportar / Importar</h1>
      <section class="tarjeta">
        <button class="btn btn-prim" id="x-exp">⬇ Descargar canciones.json</button>
        <label class="btn btn-sec">⬆ Importar JSON<input id="x-imp" type="file" accept=".json,application/json" hidden></label>
        <p id="x-msg" class="msg-suave" aria-live="polite"></p>
      </section>
      <section class="tarjeta">
        <p>Para que los cambios queden para siempre (también en otros celulares), reemplaza <b>data/canciones.json</b> en GitHub con el archivo descargado.</p>
        <button class="btn btn-ter btn-borrar" id="x-reset">↩ Volver a los datos originales</button>
      </section>
      ${volver}`);
    const msg = document.getElementById('x-msg');
    document.getElementById('x-exp').onclick = () => {
      const blob = new Blob([JSON.stringify(App.datos, null, 2)], { type: 'application/json' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'canciones.json' });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    document.getElementById('x-imp').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      let d; try { d = JSON.parse(await f.text()); } catch (err) { msg.textContent = 'El archivo no es un JSON válido.'; return; }
      const err = Store.validar(d);
      if (err) { msg.textContent = 'No se importó: ' + err; return; }
      App.datos = d; Store.guardarDatos(d); App.armarDic();
      msg.textContent = '✔ Importado: ' + d.semanas.length + ' semanas, ' + d.canciones.length + ' canciones.';
    };
    document.getElementById('x-reset').onclick = async () => {
      if (!confirm('¿Borrar tus cambios y volver a los datos originales?')) return;
      Store.borrarDatosLocales();
      App.datos = await Store.cargarDatos(); App.armarDic();
      msg.textContent = '✔ Datos originales cargados.';
    };
  };
})(window);
