// Ejercicios: escuchar y repetir, elegir significado, escuchar y elegir, completar frase.
(function (g) {
  const { esc } = App;
  const LIMITE_MS = 5 * 60 * 1000;

  App.PANTALLAS.repaso = function () {
    const preguntas = SRS.armarRepaso(App.prog, App.datosRepaso());
    if (!preguntas.length) {
      return App.pintar(`<section class="tarjeta centro grande-txt"><p class="emoji">🏆</p><h1>¡Ya aprendiste todas!</h1>
        <p>Por ahora no hay nada que repasar. Escucha una canción y sigue disfrutando.</p></section>
        <button class="btn btn-grande btn-prim" data-ir="elegirCancion">🎵 Escuchar una canción</button>
        <button class="btn btn-grande btn-ter" data-ir="inicio">⬅ Volver</button>`);
    }
    App.Repaso.iniciar({ titulo: 'Repaso', preguntas, limiteMs: LIMITE_MS });
  };

  App.Repaso = {
    iniciar(cfg) {
      const cola = cfg.preguntas.slice();
      const inicio = Date.now();
      const reintentos = new Set();
      let i = 0, total = 0, buenas = 0;
      const aprendidasHoy = [];
      const rnd = Math.random;
      const activasAntes = new Set(App.palabrasActivas());
      const todasEn = Object.keys(App.dic);
      // Distractores: palabras del programa (las de su tema primero si alcanzan).
      const poolEn = w => {
        const tema = App.datos.semanas.find(s => s.palabras.includes(w));
        const s = tema ? tema.palabras.filter(x => x !== w) : [];
        return s.length >= 2 ? s : todasEn;
      };
      const sig = w => App.dic[w].es;

      const pintarPregunta = () => {
        if (i >= cola.length || (cfg.limiteMs && Date.now() - inicio > cfg.limiteMs)) return fin();
        const q = cola[i];
        const p = App.dic[q.palabra];
        if (q.tipo === 'frase' && !(p.frase && p.frase.includes('___'))) q.tipo = 'significado'; // palabras elegidas no tienen frase
        const encabezado = `<p class="progreso">${cfg.titulo} · ${Math.min(i + 1, cola.length)} de ${cola.length}</p>
          <div class="barra barra-fina"><div style="width:${Math.round(100 * i / (cola.length || 1))}%"></div></div>
          ${q.sorpresa ? '<p class="sorpresa">🎁 ¡Pregunta sorpresa!</p>' : ''}`;
        let cuerpo = '', opts = null, correcta = null;

        if (q.tipo === 'repetir') {
          cuerpo = `<h1 class="pregunta">Escucha y repite en voz alta</h1>
            <section class="tarjeta centro"><p class="carta-w" lang="en">${esc(q.palabra)}</p>
            <p class="carta-es">${esc(p.es)}</p>${p.pron ? `<p class="carta-pron">Se dice: «${esc(p.pron)}»</p>` : ''}</section>
            <button class="btn btn-grande btn-sec" data-decir="${esc(q.palabra)}">🔊 Escuchar otra vez</button>
            <button class="btn btn-grande btn-prim" id="listo">✔ Ya lo dije</button>`;
        } else if (q.tipo === 'significado') {
          correcta = q.palabra;
          opts = SRS.opciones(q.palabra, poolEn(q.palabra), rnd, sig);
          cuerpo = `<h1 class="pregunta">¿Qué significa?</h1>
            <section class="tarjeta centro"><p class="carta-w" lang="en">${esc(q.palabra)}</p>
            <button class="btn btn-audio-ch" data-decir="${esc(q.palabra)}">🔊 Escuchar</button></section>
            <div class="opciones">${opts.map(w => `<button class="btn btn-opcion" data-op="${esc(w)}">${esc(sig(w))}</button>`).join('')}</div>`;
        } else if (q.tipo === 'escuchar') {
          correcta = q.palabra;
          opts = SRS.opciones(q.palabra, poolEn(q.palabra), rnd);
          cuerpo = `<h1 class="pregunta">Escucha y elige la palabra</h1>
            <button class="btn btn-grande btn-sec btn-escuchar" data-decir="${esc(q.palabra)}">🔊 Escuchar</button>
            <div class="opciones">${opts.map(w => `<button class="btn btn-opcion" lang="en" data-op="${esc(w)}">${esc(w)}</button>`).join('')}</div>`;
        } else { // frase
          correcta = q.palabra;
          opts = SRS.opciones(q.palabra, poolEn(q.palabra), rnd);
          const frase = esc(p.frase).replace('___', '<span class="hueco">____</span>');
          cuerpo = `<h1 class="pregunta">Completa la frase</h1>
            <section class="tarjeta centro"><p class="frase" lang="en">${frase}</p><p class="frase-es">${esc(p.fraseEs)}</p></section>
            <div class="opciones">${opts.map(w => `<button class="btn btn-opcion" lang="en" data-op="${esc(w)}">${esc(w)}</button>`).join('')}</div>`;
        }

        App.pintar(encabezado + cuerpo + `<div id="resultado" aria-live="polite"></div>`);
        if (q.tipo === 'repetir' || q.tipo === 'escuchar') setTimeout(() => App.decir(q.palabra), 350);

        if (q.tipo === 'repetir') {
          document.getElementById('listo').onclick = () => { App.decir(q.palabra); i++; pintarPregunta(); };
          return;
        }
        document.querySelectorAll('[data-op]').forEach(b => b.onclick = () => responder(q, b.dataset.op === correcta, b));
      };

      const responder = (q, ok, boton) => {
        document.querySelectorAll('[data-op]').forEach(b => {
          b.disabled = true;
          if (b.dataset.op === q.palabra) b.classList.add('op-ok');
          else if (b === boton) b.classList.add('op-no');
        });
        total++; if (ok) buenas++;
        const r = SRS.registrarRespuesta(App.prog, q.palabra, ok, !!q.sorpresa);
        App.guardar();
        const p = App.dic[q.palabra];
        let msg;
        if (ok) {
          App.decir(q.palabra, false);
          msg = `<p class="msg-ok">🎉 ${App.felicitar()}</p>`;
          if (r.aprendioAhora) { aprendidasHoy.push(q.palabra); msg += `<p class="msg-premio">🏆 ¡Aprendiste <b lang="en">${esc(q.palabra)}</b>!</p>`; }
          else if (q.sorpresa) msg += `<p class="msg-premio">⭐ ¡Todavía la recuerdas!</p>`;
        } else {
          msg = `<p class="msg-casi">Casi. Es <b lang="en">${esc(q.palabra)}</b>: ${esc(p.es)}.</p>
            <p class="msg-suave">${r.volvioAPracticar ? 'No pasa nada, la practicamos un poquito más. 💪' : 'La vamos a practicar otra vez. 💪'}</p>`;
          // Segunda oportunidad dentro del mismo repaso (una sola vez por palabra).
          if (!reintentos.has(q.palabra)) { reintentos.add(q.palabra); cola.splice(Math.min(cola.length, i + 3), 0, { palabra: q.palabra, tipo: 'significado' }); }
        }
        const res = document.getElementById('resultado');
        res.innerHTML = msg + `<button class="btn btn-grande btn-prim" id="siguiente">Siguiente ▶</button>`;
        const btnSig = document.getElementById('siguiente');
        btnSig.onclick = () => { i++; pintarPregunta(); };
        btnSig.focus(); btnSig.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };

      const fin = () => {
        SRS.marcarDia(App.prog); App.guardar();
        const racha = SRS.rachaActual(App.prog);
        const nuevas = App.palabrasActivas().filter(w => !activasAntes.has(w));
        App.pintar(`<section class="tarjeta centro grande-txt">
            <p class="emoji">🎸</p><h1>¡Terminaste!</h1>
            ${total ? `<p>Acertaste <b>${buenas}</b> ${buenas === 1 ? 'respuesta' : 'respuestas'}. ¡Muy bien!</p>` : '<p>¡Buen trabajo!</p>'}
            ${aprendidasHoy.length ? `<p>🏆 Nuevas palabras aprendidas: <b lang="en">${aprendidasHoy.map(esc).join(', ')}</b></p>` : ''}
            ${nuevas.length ? `<p class="msg-premio">🔓 Palabras nuevas para aprender: <b lang="en">${nuevas.map(esc).join(', ')}</b><br>¡Y se abrieron canciones nuevas!</p>` : ''}
            ${racha > 1 ? `<p>🔥 Llevas ${racha} días seguidos.</p>` : ''}
          </section>
          <button class="btn btn-grande btn-prim" data-ir="inicio">🏠 Volver al inicio</button>`);
      };

      if (cfg.intro) {
        App.pintar(`<section class="tarjeta centro grande-txt"><h1>${esc(cfg.titulo)}</h1><p>${cfg.intro}</p></section>
          <button class="btn btn-grande btn-prim" id="empezar">Empezar ▶</button>
          <button class="btn btn-grande btn-ter" data-ir="inicio">Ahora no</button>`);
        document.getElementById('empezar').onclick = pintarPregunta;
      } else pintarPregunta();
    },
  };
})(window);
