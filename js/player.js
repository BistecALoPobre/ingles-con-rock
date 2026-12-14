// Reproductor: YouTube IFrame API. Se pausa solo en cada palabra de la semana y muestra la tarjeta.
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

  // Tarjeta grande de palabra (se usa aquí y en el editor de vista previa).
  App.htmlCarta = function (w, n, total, textoBoton) {
    const p = App.datos.palabras[w] || { es: '', pron: '' };
    return `<div class="overlay" role="dialog" aria-modal="true" aria-label="Palabra nueva"><div class="carta">
      ${total > 1 ? `<p class="carta-n">Palabra ${n} de ${total}</p>` : '<p class="carta-n">¡Palabra de la semana!</p>'}
      <p class="carta-w" lang="en">${esc(w)}</p>
      <p class="carta-es">${esc(p.es)}</p>
      <p class="carta-pron">Se dice: «${esc(p.pron)}»</p>
      <button class="btn btn-grande btn-sec" data-decir="${esc(w)}">🔊 Escuchar</button>
      <button class="btn btn-grande btn-prim" id="carta-seguir">${textoBoton}</button>
    </div></div>`;
  };

  App.PANTALLAS.player = function (id) {
    const c = App.cancion(id);
    if (!c) return App.ir('inicio');
    const sem = App.semanaActual();
    const deLaSemana = sem.canciones.includes(c.id);
    // Primera vez que aparece cada palabra de la semana en la canción.
    const vistas = new Set();
    const marcas = c.marcas
      .filter(m => !deLaSemana || sem.palabras.includes(m.palabra))
      .filter(m => App.datos.palabras[m.palabra])
      .slice().sort((a, b) => (a.segundo == null) - (b.segundo == null) || a.segundo - b.segundo)
      .filter(m => !vistas.has(m.palabra) && vistas.add(m.palabra))
      .map(m => ({ palabra: m.palabra, segundo: m.segundo, visto: false }));

    App.pintar(`
      <h1 class="titulo-pant" lang="en">${esc(c.titulo)}</h1>
      <p class="sub centro">${esc(c.artista)}</p>
      <div class="zona-video" id="zona">
        <div class="video"><div id="yt"></div></div>
        <button class="btn btn-prim btn-salir-grande" id="chico">✕ Salir de pantalla grande</button>
        <div id="capa"></div>
      </div>
      <p id="estado" class="tarjeta centro" aria-live="polite">Cargando la canción…</p>
      <button class="btn btn-grande btn-sec" id="grande">⛶ Ver video grande</button>
      <div class="chips chips-chicas" id="chips-cancion">${marcas.map(m => `<span class="chip" data-w="${esc(m.palabra)}"><span class="chip-w" lang="en">${esc(m.palabra)}</span></span>`).join('')}</div>
      <button class="btn btn-grande btn-ter" id="terminar">⏹ Terminar canción</button>`);

    const $estado = document.getElementById('estado');
    const $capa = document.getElementById('capa');
    const $zona = document.getElementById('zona');
    let player = null, timer = null, cartaAbierta = false, ultimoT = 0, terminado = false, arranco = false;

    // Pantalla grande: la tarjeta de palabra va dentro, así se ve encima del video.
    const salirGrande = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); $zona.classList.remove('grande'); };
    document.getElementById('grande').onclick = () => {
      $zona.classList.add('grande');
      if ($zona.requestFullscreen) $zona.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
    };
    document.getElementById('chico').onclick = salirGrande;
    const alCambiarFS = () => { if (!document.fullscreenElement) $zona.classList.remove('grande'); };
    document.addEventListener('fullscreenchange', alCambiarFS);

    // Que la pantalla no se apague mientras suena la canción.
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

    function marcarChip(w) { const ch = document.querySelector(`#chips-cancion [data-w="${CSS.escape(w)}"]`); if (ch) ch.classList.add('chip-ok'); }

    // Muestra varias tarjetas seguidas; al final ejecuta "despues".
    function mostrarCartas(lista, textoFinal, despues) {
      cartaAbierta = true;
      let i = 0;
      const paso = () => {
        const m = lista[i];
        m.visto = true; marcarChip(m.palabra);
        const ultima = i === lista.length - 1;
        $capa.innerHTML = App.htmlCarta(m.palabra, i + 1, lista.length, ultima ? textoFinal : 'Siguiente palabra ▶');
        setTimeout(() => App.decir(m.palabra), 400);
        document.getElementById('carta-seguir').onclick = () => {
          if (!ultima) { i++; paso(); return; }
          $capa.innerHTML = ''; cartaAbierta = false; despues();
        };
        document.getElementById('carta-seguir').focus();
      };
      paso();
    }

    function revisar() {
      if (!player || cartaAbierta || terminado || typeof player.getPlayerState !== 'function') return;
      if (player.getPlayerState() !== 1) return; // 1 = reproduciendo
      const t = player.getCurrentTime();
      if (t < ultimoT - 3) marcas.forEach(m => { if (m.segundo != null && m.segundo > t + 0.5) m.visto = false; }); // retrocedió
      ultimoT = t;
      // Ventana de 6 s: si adelantó mucho, esas palabras salen al final.
      const toca = marcas.filter(m => !m.visto && m.segundo != null && m.segundo <= t && m.segundo > t - 6);
      if (toca.length) {
        player.pauseVideo();
        $estado.textContent = '⏸ Pausa para aprender';
        mostrarCartas(toca, '▶ Seguir escuchando', () => { player.playVideo(); $estado.textContent = '🎵 Escuchando…'; });
      }
    }

    function finalizar() {
      if (terminado) return;
      terminado = true;
      try { player && player.pauseVideo(); } catch (e) {}
      App.prog.escuchadas[c.id] = (App.prog.escuchadas[c.id] || 0) + 1;
      SRS.marcarDia(App.prog); App.guardar();
      const faltan = marcas.filter(m => !m.visto);
      const repaso = () => {
        const palabras = marcas.map(m => m.palabra);
        if (!palabras.length) return App.ir('inicio');
        limpiar();
        App.Repaso.iniciar({
          titulo: 'Mini repaso',
          intro: `¡Terminaste <span lang="en">${esc(c.titulo)}</span>! 🎸 Ahora un repaso rapidito de las palabras que salieron.`,
          preguntas: palabras.map(w => ({ palabra: w, tipo: 'significado' })),
        });
      };
      if (faltan.length) mostrarCartas(faltan, 'Ir al repaso ▶', repaso); else repaso();
    }

    function errorVideo() {
      limpiar();
      $estado.innerHTML = `Este video no se puede ver dentro de la app.<br>Puedes escucharlo en YouTube y luego volver aquí.`;
      document.querySelector('.video').innerHTML = `<div class="video-error"><span>📺</span></div>`;
      const t = document.getElementById('terminar');
      t.insertAdjacentHTML('beforebegin', `<a class="btn btn-grande btn-prim" href="${App.linkYouTube(c.youtube)}" target="_blank" rel="noopener">▶ Abrir en YouTube</a>`);
      t.textContent = '📖 Ver las palabras de la canción';
    }

    document.getElementById('terminar').onclick = () => {
      if (marcas.some(m => m.visto) || !player) finalizar(); else App.ir('inicio');
    };

    App.cargarYT().then(YT => {
      if (!document.getElementById('yt')) return; // ya salió de la pantalla
      player = new YT.Player('yt', {
        videoId: c.youtube,
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, autoplay: 1, fs: 0 },
        events: {
          onReady: () => {
            $estado.textContent = '🎵 Escuchando…';
            player.playVideo();
            setTimeout(() => { if (!arranco && !terminado) $estado.textContent = '👆 Toca ▶ en el video para empezar'; }, 2500);
            timer = setInterval(revisar, 200);
          },
          onStateChange: e => {
            if (e.data === 1) { arranco = true; if (!cartaAbierta) $estado.textContent = '🎵 Escuchando…'; }
            if (e.data === 0) finalizar(); // terminó
          },
          onError: errorVideo,
        },
      });
    }).catch(() => {
      $estado.innerHTML = 'Para escuchar canciones necesitas internet. 📶<br>Revisa tu conexión y vuelve a intentar.';
      document.getElementById('terminar').textContent = '⬅ Volver';
      document.getElementById('terminar').onclick = () => App.ir('inicio');
    });
  };
})(window);
