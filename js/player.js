// Reproductor: video de YouTube + subtítulos en inglés y español (en vivo).
// La primera vez que suena una palabra que aún no aprende, se pausa y sale la tarjeta.
// Las siguientes veces solo se resalta. Cualquier palabra del subtítulo se puede tocar y guardar.
(function (g) {
  const { esc } = App;
  let ytPromise = null;

  App.cargarYT = function () {
    if (g.YT && g.YT.Player) return Promise.resolve(g.YT);
    if (ytPromise) return ytPromise;
    ytPromise = new Promise((res, rej) => {
      const prev = g.onYouTubeIframeAPIReady;
      g.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(g.YT); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { ytPromise = null; rej(new Error('sin internet')); };
      document.head.appendChild(s);
      setTimeout(() => { if (!(g.YT && g.YT.Player)) { ytPromise = null; rej(new Error('timeout')); } }, 15000);
    });
    return ytPromise;
  };

  App.linkYouTube = id => 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);

  // Variantes en español de una palabra ("amor / amar" -> ["amor","amar"]) para resaltarla en la traducción.
  const sinTildes = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function variantesEs(w) {
    const p = App.dic[w];
    if (!p || !p.es) return [];
    return p.es.split(/[\/,;]/).map(x => sinTildes(x.replace(/\(.*?\)/g, '').trim())).filter(x => x.length >= 2).flatMap(x => x.split(/\s+/).length > 1 ? [x] : [x]);
  }
  function resaltarEs(texto, palabras) {
    const vars = palabras.flatMap(variantesEs);
    if (!vars.length) return esc(texto);
    return texto.split(/(\s+)/).map(tok => {
      const n = sinTildes(tok.replace(/[^\p{L}]/gu, ''));
      const hit = n && vars.some(v => n === v || (v.length >= 5 && n.startsWith(v.slice(0, v.length - 2))));
      return hit ? `<mark>${esc(tok)}</mark>` : esc(tok);
    }).join('');
  }

  App.PANTALLAS.player = function (id) {
    const c = App.cancion(id);
    if (!c) return App.ir('inicio');
    const pausables = App.palabrasPausa();

    App.pintar(`
      <h1 class="titulo-player" lang="en">${esc(c.titulo)} <small>· ${esc(c.artista)}</small></h1>
      <div class="zona-video" id="zona">
        <div class="col-video">
          <div class="video"><div id="yt"></div></div>
          <div class="subs" id="subs" aria-live="off">
            <p class="sub-en" id="sub-en" lang="en"></p>
            <p class="sub-es" id="sub-es"></p>
          </div>
        </div>
        <div id="capa"></div>
        <button class="btn btn-prim btn-salir-grande" id="chico">✕ Salir de pantalla grande</button>
      </div>
      <p id="estado" class="estado" aria-live="polite">Cargando la canción…</p>
      <div class="fila-btn">
        <button class="btn btn-ter" id="repetir">⏪ Repetir frase</button>
        <button class="btn btn-sec" id="grande">⛶ Ver grande</button>
      </div>
      <p class="ayuda centro">Toca cualquier palabra del subtítulo para ver qué significa.</p>
      <button class="btn btn-grande btn-ter" id="terminar">⏹ Terminar canción</button>
      <div id="popup"></div>`);

    const $ = s => document.getElementById(s);
    const $estado = $('estado'), $capa = $('capa'), $zona = $('zona'), $subEn = $('sub-en'), $subEs = $('sub-es');
    let player = null, timer = null, cartaAbierta = false, popupAbierto = false, ultimoT = 0, terminado = false, arranco = false;
    let lineas = null, traduccion = {}, lineaActual = -1, foco = null, contexto = null;
    let marcas = [];            // primera aparición de cada palabra pausable
    const vistas = new Set();   // palabras que ya pausaron en esta escucha

    // ---------- Pantalla grande y pantalla encendida ----------
    const salirGrande = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $zona.classList.remove('grande'); };
    $('grande').onclick = () => {
      $zona.classList.add('grande');
      if ($zona.requestFullscreen) $zona.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
    };
    $('chico').onclick = salirGrande;
    const alCambiarFS = () => { if (!document.fullscreenElement) $zona.classList.remove('grande'); };
    document.addEventListener('fullscreenchange', alCambiarFS);
    let wakeLock = null;
    const pedirPantalla = () => { if ('wakeLock' in navigator && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(w => { wakeLock = w; }).catch(() => {}); };
    const alVolver = () => { if (document.visibilityState === 'visible' && !terminado) pedirPantalla(); };
    pedirPantalla();
    document.addEventListener('visibilitychange', alVolver);

    function limpiar() {
      clearInterval(timer); timer = null;
      try { player && player.destroy(); } catch (e) {}
      player = null;
      salirGrande();
      document.removeEventListener('fullscreenchange', alCambiarFS);
      document.removeEventListener('visibilitychange', alVolver);
      if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    }
    App.salirPantalla = limpiar;

    // ---------- Marcas: desde la letra en vivo, o desde el JSON si no hay letra ----------
    function armarMarcas() {
      const out = [];
      if (lineas) {
        lineas.forEach((l, i) => {
          if (!l.texto) return;
          const dur = Math.min(l.fin - l.t, 7);
          for (const m of l.texto.matchAll(/[A-Za-z’']+/g)) {
            const w = Letras.norm(m[0]);
            if (!pausables.has(w) || out.some(x => x.palabra === w)) continue;
            const tPal = l.t + dur * (m.index + m[0].length / 2) / Math.max(1, l.texto.length);
            out.push({ palabra: w, linea: i, pausa: Math.min(l.fin - 0.25, l.t + 7), desde: Math.max(0, Math.min(tPal - 4, l.t - 0.5)), hasta: Math.max(tPal + 4, Math.min(l.fin, l.t + 7)) });
          }
        });
      } else {
        const ya = new Set();
        c.marcas.filter(m => pausables.has(m.palabra) && m.segundo != null).sort((a, b) => a.segundo - b.segundo).forEach(m => {
          if (ya.has(m.palabra)) return; ya.add(m.palabra);
          out.push({ palabra: m.palabra, linea: -1, pausa: m.segundo, desde: Math.max(0, m.segundo - 7), hasta: m.segundo + 1 });
        });
      }
      return out.sort((a, b) => a.pausa - b.pausa);
    }

    // ---------- Subtítulos ----------
    function htmlLineaEn(texto) {
      // Partes impares = palabras (botones), pares = espacios y signos.
      return texto.split(/([A-Za-z’']+)/).map((tok, k) => {
        if (k % 2 === 0) return esc(tok);
        const w = Letras.norm(tok);
        let cls = 'w';
        if (w === foco) cls += ' w-foco';
        else if (pausables.has(w)) cls += ' w-meta';
        else if (App.dic[w]) cls += ' w-ok';
        return `<button class="${cls}" data-w="${esc(w)}">${esc(tok)}</button>`;
      }).join('');
    }
    function pintarSub(i, forzar) {
      if (i === lineaActual && !forzar) return;
      lineaActual = i;
      const l = lineas && lineas[i];
      if (!l || !l.texto) { $subEn.innerHTML = '<span class="nota">♪</span>'; $subEs.textContent = ''; return; }
      $subEn.innerHTML = htmlLineaEn(l.texto);
      const enLinea = [...l.texto.matchAll(/[A-Za-z’']+/g)].map(m => Letras.norm(m[0])).filter(w => App.dic[w] && (w === foco || pausables.has(w)));
      const es = traduccion[l.texto];
      $subEs.innerHTML = es ? resaltarEs(es, enLinea) : (es === undefined ? '<span class="nota">…</span>' : '');
    }
    const lineaEn = t => { if (!lineas) return -1; let i = -1; for (let k = 0; k < lineas.length; k++) { if (lineas[k].t <= t + 0.15) i = k; else break; } return i; };

    // ---------- Tarjeta de palabra (debajo del video: el video sigue visible) ----------
    function mostrarCartas(lista, textoFinal, despues) {
      cartaAbierta = true;
      let i = 0;
      const paso = () => {
        const m = lista[i];
        vistas.add(m.palabra); foco = m.palabra;
        if (m.linea >= 0) pintarSub(m.linea, true);
        const p = App.dic[m.palabra] || { es: '' };
        const ultima = i === lista.length - 1;
        $capa.innerHTML = `<div class="carta carta-inline" role="dialog" aria-label="Palabra nueva">
          <p class="carta-n">${lista.length > 1 ? `Palabra ${i + 1} de ${lista.length}` : '¡Palabra nueva!'}</p>
          <p class="carta-w" lang="en">${esc(m.palabra)}</p>
          <p class="carta-es">${esc(p.es)}</p>
          ${p.pron ? `<p class="carta-pron">Se dice: «${esc(p.pron)}»</p>` : ''}
          <div class="fila-btn">
            <button class="btn btn-sec" id="c-sola">🔊 Escuchar sola</button>
            <button class="btn btn-sec" id="c-ctx">🎵 En la canción</button>
          </div>
          <button class="btn btn-grande btn-prim" id="carta-seguir">${ultima ? textoFinal : 'Siguiente palabra ▶'}</button>
        </div>`;
        setTimeout(() => App.decir(m.palabra), 300);
        $('c-sola').onclick = () => App.decir(m.palabra);
        $('c-ctx').onclick = () => {
          if (!player) return;
          contexto = { hasta: m.hasta };
          $estado.textContent = '🎵 Escuchando en la canción…';
          player.seekTo(m.desde, true); player.playVideo();
        };
        $('carta-seguir').onclick = () => {
          contexto = null;
          if (!ultima) { i++; paso(); return; }
          $capa.innerHTML = ''; cartaAbierta = false; foco = null; pintarSub(lineaActual, true);
          despues();
        };
        // Que se vea el video y la tarjeta juntos.
        if (!$zona.classList.contains('grande')) g.scrollTo({ top: $zona.getBoundingClientRect().top + g.scrollY - 8, behavior: 'smooth' });
      };
      paso();
    }

    // ---------- Popup al tocar una palabra del subtítulo ----------
    $('subs').onclick = async e => {
      const b = e.target.closest('[data-w]'); if (!b || popupAbierto) return;
      const w = b.dataset.w;
      const sonaba = player && player.getPlayerState && player.getPlayerState() === 1;
      if (sonaba) player.pauseVideo();
      popupAbierto = true;
      const enDic = App.dic[w];
      let audio = null;
      const pintarPopup = es => {
        const yaEsta = !!App.dic[w];
        $('popup').innerHTML = `<div class="overlay" role="dialog" aria-modal="true"><div class="carta">
          <p class="carta-w" lang="en">${esc(w)}</p>
          <p class="carta-es">${es ? esc(es) : '<span class="nota">Buscando significado…</span>'}</p>
          <button class="btn btn-grande btn-sec" data-decir="${esc(w)}">🔊 Escuchar</button>
          ${yaEsta ? '<p class="ok-txt centro">✔ Ya está en tus palabras</p>' : `<button class="btn btn-grande btn-prim" id="p-add" ${es && !es.startsWith('(') ? '' : 'disabled'}>📌 Agregar a mi lista</button>`}
          <button class="btn btn-grande btn-ter" id="p-cerrar">${sonaba ? '▶ Seguir escuchando' : 'Cerrar'}</button>
        </div></div>`;
        const add = $('p-add');
        if (add) add.onclick = () => { App.agregarExtra(w, es, audio); pausables.add(w); vistas.add(w); pintarPopup(es); pintarSub(lineaActual, true); $estado.textContent = `📌 «${w}» agregada a tu lista`; };
        $('p-cerrar').onclick = () => { $('popup').innerHTML = ''; popupAbierto = false; if (sonaba && player && !cartaAbierta) player.playVideo(); };
      };
      if (enDic) { App.decir(w); pintarPopup(enDic.es); }
      else {
        pintarPopup('');
        const r = await Letras.significado(w);
        audio = r.audio;
        if (audio) App.decirUrl(audio, w); else App.decir(w);
        if (popupAbierto) pintarPopup(r.es || '(no encontré el significado)');
      }
    };

    // ---------- Bucle: subtítulos, contexto y pausas ----------
    function tic() {
      if (!player || typeof player.getCurrentTime !== 'function') return;
      const t = player.getCurrentTime();
      if (lineas) pintarSub(lineaEn(t));
      const estado = player.getPlayerState();
      if (contexto) {
        if (estado === 1 && t >= contexto.hasta) { player.pauseVideo(); contexto = null; $estado.textContent = '⏸ Pausa para aprender'; }
        return;
      }
      if (cartaAbierta || popupAbierto || terminado || estado !== 1) return;
      if (t < ultimoT - 3) marcas.forEach(m => { if (m.pausa > t + 0.5) vistas.delete(m.palabra); }); // retrocedió
      ultimoT = t;
      const toca = marcas.filter(m => !vistas.has(m.palabra) && m.pausa <= t && m.pausa > t - 6);
      if (toca.length) {
        player.pauseVideo();
        $estado.textContent = '⏸ Pausa para aprender';
        mostrarCartas(toca, '▶ Seguir escuchando', () => { player.playVideo(); $estado.textContent = '🎵 Escuchando…'; });
      }
    }

    $('repetir').onclick = () => {
      if (!player || cartaAbierta) return;
      const t = player.getCurrentTime();
      const i = lineaEn(t);
      const desde = i >= 0 ? Math.max(0, lineas[i].t - 0.3) : Math.max(0, t - 6);
      ultimoT = desde; // no cuenta como retroceso: no vuelve a pausar lo ya visto
      player.seekTo(desde, true); player.playVideo();
    };

    function finalizar() {
      if (terminado) return;
      terminado = true;
      try { player && player.pauseVideo(); } catch (e) {}
      App.prog.escuchadas[c.id] = (App.prog.escuchadas[c.id] || 0) + 1;
      SRS.marcarDia(App.prog); App.guardar();
      const palabras = [...vistas].filter(w => App.dic[w]);
      const faltan = marcas.filter(m => !vistas.has(m.palabra) && !lineas);
      const repaso = () => {
        const todas = [...new Set([...palabras, ...faltan.map(m => m.palabra)])];
        if (!todas.length) return App.ir('inicio');
        limpiar();
        App.Repaso.iniciar({
          titulo: 'Mini repaso',
          intro: `¡Terminaste <span lang="en">${esc(c.titulo)}</span>! 🎸 Ahora un repaso rapidito de las palabras que salieron.`,
          preguntas: todas.map(w => ({ palabra: w, tipo: 'significado' })),
        });
      };
      if (faltan.length) mostrarCartas(faltan, 'Ir al repaso ▶', repaso); else repaso();
    }

    function errorVideo() {
      limpiar();
      $estado.innerHTML = `Este video no se puede ver dentro de la app.<br>Puedes escucharlo en YouTube y luego volver aquí.`;
      document.querySelector('.video').innerHTML = `<div class="video-error"><span>📺</span></div>`;
      const t = $('terminar');
      t.insertAdjacentHTML('beforebegin', `<a class="btn btn-grande btn-prim" href="${App.linkYouTube(c.youtube)}" target="_blank" rel="noopener">▶ Abrir en YouTube</a>`);
      t.textContent = '📖 Ver las palabras de la canción';
    }

    $('terminar').onclick = () => { if (vistas.size || !player) finalizar(); else App.ir('inicio'); };

    // ---------- Arranque ----------
    App.cargarYT().then(YT => {
      if (!$('yt')) return; // ya salió de la pantalla
      player = new YT.Player('yt', {
        videoId: c.youtube,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, autoplay: 1, fs: 0, cc_load_policy: 0, iv_load_policy: 3 },
        events: {
          onReady: async () => {
            $estado.textContent = '🎵 Escuchando…';
            player.playVideo();
            setTimeout(() => { if (!arranco && !terminado) $estado.textContent = '👆 Toca ▶ en el video para empezar'; }, 2500);
            timer = setInterval(tic, 200);
            lineas = await Letras.cargar(c, player.getDuration && player.getDuration());
            if (!player || !$('subs')) return; // salió de la pantalla mientras cargaba
            if (lineas) {
              Letras.traducirLineas(c.lrclibId || c.id, lineas.map(l => l.texto), m => { traduccion = m; pintarSub(lineaActual, true); });
            } else { $('subs').innerHTML = '<p class="sub-es"><span class="nota">Sin subtítulos para esta canción.</span></p>'; }
            marcas = armarMarcas();
          },
          onStateChange: e => {
            if (e.data === 1) { arranco = true; if (!cartaAbierta && !contexto) $estado.textContent = '🎵 Escuchando…'; }
            if (e.data === 0) finalizar(); // terminó
          },
          onError: errorVideo,
        },
      });
    }).catch(() => {
      $estado.innerHTML = 'Para escuchar canciones necesitas internet. 📶<br>Revisa tu conexión y vuelve a intentar.';
      $('terminar').textContent = '⬅ Volver';
      $('terminar').onclick = () => App.ir('inicio');
    });
  };
})(window);
