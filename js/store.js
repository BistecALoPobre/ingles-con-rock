// Datos (canciones/palabras) y progreso en localStorage.
(function (g) {
  const K_DATOS = 'icr_datos', K_PROGRESO = 'icr_progreso';

  function leer(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function escribir(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  // Usa los cambios del editor guardados en el celular, salvo que el archivo publicado sea una versión más nueva.
  async function cargarDatos() {
    const local = leer(K_DATOS);
    let remoto = null;
    try { remoto = await (await fetch('data/canciones.json', { cache: 'no-cache' })).json(); } catch (e) {}
    if (local && validar(local) === '' && (!remoto || (local.version || 1) >= (remoto.version || 1))) return local;
    if (local && remoto) localStorage.removeItem(K_DATOS);
    if (!remoto) throw new Error('sin datos');
    return remoto;
  }

  // Devuelve '' si está bien, o el problema en texto.
  function validar(d) {
    if (!d || typeof d !== 'object') return 'No es un JSON válido.';
    if (!Array.isArray(d.semanas) || !d.semanas.length) return 'Falta "semanas".';
    if (!d.palabras || typeof d.palabras !== 'object') return 'Falta "palabras".';
    if (!Array.isArray(d.canciones)) return 'Falta "canciones".';
    for (const s of d.semanas) {
      if (!Array.isArray(s.palabras) || !Array.isArray(s.canciones)) return 'Semana ' + s.numero + ' incompleta.';
      for (const w of s.palabras) if (!d.palabras[w]) return 'La palabra "' + w + '" no tiene significado.';
      for (const c of s.canciones) if (!d.canciones.find(x => x.id === c)) return 'La canción "' + c + '" no existe.';
    }
    return '';
  }

  g.Store = {
    cargarDatos, validar,
    guardarDatos: d => escribir(K_DATOS, d),
    borrarDatosLocales: () => localStorage.removeItem(K_DATOS),
    hayDatosLocales: () => !!leer(K_DATOS),
    cargarProgreso: () => leer(K_PROGRESO) || SRS.estadoInicial(),
    guardarProgreso: p => escribir(K_PROGRESO, p),
    borrarProgreso: () => localStorage.removeItem(K_PROGRESO),
  };
})(window);
