// Lógica de aprendizaje (sin DOM, se puede probar en Node).
// Base: práctica de recuperación espaciada en días distintos; funciona igual en adultos mayores
// (Logan & Balota 2008; Kang et al. 2014). Nunca se quitan aciertos por error en práctica normal.
(function (g) {
  const ACIERTOS_PARA_APRENDER = 5;
  const MAX_ACIERTOS_POR_DIA = 2;      // repetir el mismo día no es "espaciado"
  const DIAS_SORPRESA = [3, 7, 14, 30]; // examen sorpresa: cada vez más espaciado
  const DIAS_SEMANA = 7;

  function hoy(d) {
    d = d || new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function diasEntre(a, b) {
    if (!a || !b) return Infinity;
    const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }

  function estadoInicial(fecha) {
    return { semana: 1, inicioSemana: fecha || hoy(), palabras: {}, escuchadas: {}, racha: { dias: 0, ultimo: null } };
  }

  function ficha(st, w) {
    if (!st.palabras[w]) st.palabras[w] = { aciertos: 0, fallos: 0, aprendida: false, fechaAprendida: null, examenes: 0, ultimoExamen: null, dia: null, aciertosDia: 0 };
    return st.palabras[w];
  }

  // Devuelve { aprendioAhora, volvioAPracticar }
  function registrarRespuesta(st, w, correcta, sorpresa, fecha) {
    fecha = fecha || hoy();
    const f = ficha(st, w);
    if (f.dia !== fecha) { f.dia = fecha; f.aciertosDia = 0; }
    const r = { aprendioAhora: false, volvioAPracticar: false };
    if (correcta) {
      if (sorpresa && f.aprendida) { f.examenes++; f.ultimoExamen = fecha; return r; }
      if (f.aciertosDia < MAX_ACIERTOS_POR_DIA) { f.aciertos++; f.aciertosDia++; }
      if (!f.aprendida && f.aciertos >= ACIERTOS_PARA_APRENDER) {
        f.aprendida = true; f.fechaAprendida = fecha; f.ultimoExamen = fecha; f.examenes = 0;
        r.aprendioAhora = true;
      }
    } else {
      f.fallos++;
      if (sorpresa && f.aprendida) {
        // falló el examen sorpresa: vuelve a practicar, pero conserva casi todo lo ganado
        f.aprendida = false; f.aciertos = ACIERTOS_PARA_APRENDER - 2; f.examenes = 0;
        r.volvioAPracticar = true;
      }
    }
    return r;
  }

  function marcarDia(st, fecha) {
    fecha = fecha || hoy();
    const d = diasEntre(st.racha.ultimo, fecha);
    if (d === 0) return;
    st.racha.dias = d === 1 ? st.racha.dias + 1 : 1;
    st.racha.ultimo = fecha;
  }

  function rachaActual(st, fecha) {
    const d = diasEntre(st.racha.ultimo, fecha || hoy());
    return d <= 1 ? st.racha.dias : 0;
  }

  // Pasa de semana sola a los 7 días. Devuelve true si cambió.
  function revisarSemana(st, totalSemanas, fecha) {
    fecha = fecha || hoy();
    if (st.semana < totalSemanas && diasEntre(st.inicioSemana, fecha) >= DIAS_SEMANA) {
      st.semana++; st.inicioSemana = fecha; return true;
    }
    return false;
  }

  function palabrasHasta(data, semana) {
    return data.semanas.filter(s => s.numero <= semana).flatMap(s => s.palabras);
  }

  function tocaSorpresa(f, fecha) {
    if (!f.aprendida) return false;
    const espera = DIAS_SORPRESA[Math.min(f.examenes, DIAS_SORPRESA.length - 1)];
    return diasEntre(f.ultimoExamen, fecha) >= espera;
  }

  function sortearPonderado(items, pesos, n, rnd) {
    items = items.slice(); pesos = pesos.slice();
    const out = [];
    while (out.length < n && items.length) {
      const total = pesos.reduce((a, b) => a + b, 0);
      let x = rnd() * total, i = 0;
      while (i < pesos.length - 1 && x >= pesos[i]) { x -= pesos[i]; i++; }
      out.push(items[i]); items.splice(i, 1); pesos.splice(i, 1);
    }
    return out;
  }

  // Lista de preguntas del repaso. Las falladas pesan más; las aprendidas salen solo como sorpresa.
  function armarRepaso(st, data, opts) {
    opts = opts || {};
    const n = opts.n || 8, rnd = opts.rnd || Math.random, fecha = opts.fecha || hoy();
    const todas = [...new Set(palabrasHasta(data, st.semana))].filter(w => data.palabras[w]);
    const practicar = todas.filter(w => !ficha(st, w).aprendida);
    const pesos = practicar.map(w => {
      const f = ficha(st, w);
      let p = (1 + 2 * f.fallos) / (1 + f.aciertos);
      if (f.dia === fecha && f.aciertosDia >= MAX_ACIERTOS_POR_DIA) p *= 0.3;
      return p;
    });
    const sorpresas = sortearPonderado(todas.filter(w => tocaSorpresa(ficha(st, w), fecha)), todas.filter(w => tocaSorpresa(ficha(st, w), fecha)).map(() => 1), 2, rnd);
    const elegidas = sortearPonderado(practicar, pesos, n - sorpresas.length, rnd);
    const preguntas = [];
    for (const w of elegidas) {
      const f = ficha(st, w);
      if (f.aciertos === 0 && f.fallos === 0) preguntas.push({ palabra: w, tipo: 'repetir' });
      preguntas.push({ palabra: w, tipo: tipoPara(f.aciertos, rnd) });
    }
    for (const w of sorpresas) {
      const pos = 1 + Math.floor(rnd() * Math.max(1, preguntas.length));
      preguntas.splice(pos, 0, { palabra: w, tipo: rnd() < 0.5 ? 'significado' : 'escuchar', sorpresa: true });
    }
    return preguntas;
  }

  // De lo más fácil a lo más difícil según cuánto la conoce.
  function tipoPara(aciertos, rnd) {
    if (aciertos < 1) return 'significado';
    if (aciertos < 3) return rnd() < 0.5 ? 'significado' : 'escuchar';
    return ['significado', 'escuchar', 'frase'][Math.floor(rnd() * 3)];
  }

  // 3 opciones: la correcta + 2 distintas, mezcladas.
  function opciones(correcta, pool, rnd, clave) {
    clave = clave || (x => x);
    const otras = pool.filter(x => x !== correcta && clave(x) !== clave(correcta));
    const dist = [];
    while (dist.length < 2 && otras.length) dist.push(otras.splice(Math.floor(rnd() * otras.length), 1)[0]);
    const todas = [correcta, ...dist];
    for (let i = todas.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [todas[i], todas[j]] = [todas[j], todas[i]]; }
    return todas;
  }

  g.SRS = { ACIERTOS_PARA_APRENDER, hoy, diasEntre, estadoInicial, ficha, registrarRespuesta, marcarDia, rachaActual, revisarSemana, palabrasHasta, armarRepaso, opciones, tocaSorpresa };
})(typeof window !== 'undefined' ? window : globalThis);
