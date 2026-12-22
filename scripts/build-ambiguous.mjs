// Builds the curated `ambiguous` form -> [{ lemma, pos }] table in data/es/forms.json
// for high-frequency Spanish homographs (e.g. camino/caminar, cena/cenar, vino/venir, traje/traer).
// Keeps every existing form mapping intact (only adds the `ambiguous` key to forms.json).
//
// Usage: node scripts/build-ambiguous.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fold } from '../src/model/text.js';

// High-frequency Spanish ambiguous forms where two common lemmas collide on the same surface form.
// Format: [surfaceForm, [[lemma1, pos1], [lemma2, pos2]]]
// Includes regular noun/verb pairs, participle-noun/verb pairs, and irregular homographs (vino, traje, era, etc.).
const AMBIGUOUS_PAIRS = [
  ['camino', [['camino', 'noun'], ['caminar', 'verb']]],
  ['cena', [['cena', 'noun'], ['cenar', 'verb']]],
  ['trabajo', [['trabajo', 'noun'], ['trabajar', 'verb']]],
  ['viaje', [['viaje', 'noun'], ['viajar', 'verb']]],
  ['cambio', [['cambio', 'noun'], ['cambiar', 'verb']]],
  ['beso', [['beso', 'noun'], ['besar', 'verb']]],
  ['cuento', [['cuento', 'noun'], ['contar', 'verb']]],
  ['cuenta', [['cuenta', 'noun'], ['contar', 'verb']]],
  ['baile', [['baile', 'noun'], ['bailar', 'verb']]],
  ['paseo', [['paseo', 'noun'], ['pasear', 'verb']]],
  ['regalo', [['regalo', 'noun'], ['regalar', 'verb']]],
  ['ayuda', [['ayuda', 'noun'], ['ayudar', 'verb']]],
  ['compra', [['compra', 'noun'], ['comprar', 'verb']]],
  ['duda', [['duda', 'noun'], ['dudar', 'verb']]],
  ['espera', [['espera', 'noun'], ['esperar', 'verb']]],
  ['pago', [['pago', 'noun'], ['pagar', 'verb']]],
  ['corte', [['corte', 'noun'], ['cortar', 'verb']]],
  ['cierre', [['cierre', 'noun'], ['cerrar', 'verb']]],
  ['vuelo', [['vuelo', 'noun'], ['volar', 'verb']]],
  ['juego', [['juego', 'noun'], ['jugar', 'verb']]],
  ['sueño', [['sueño', 'noun'], ['soñar', 'verb']]],
  ['estudio', [['estudio', 'noun'], ['estudiar', 'verb']]],
  ['uso', [['uso', 'noun'], ['usar', 'verb']]],
  ['peso', [['peso', 'noun'], ['pesar', 'verb']]],
  ['paso', [['paso', 'noun'], ['pasar', 'verb']]],
  ['salto', [['salto', 'noun'], ['saltar', 'verb']]],
  ['grito', [['grito', 'noun'], ['gritar', 'verb']]],
  ['abrazo', [['abrazo', 'noun'], ['abrazar', 'verb']]],
  ['canto', [['canto', 'noun'], ['cantar', 'verb']]],
  ['visita', [['visita', 'noun'], ['visitar', 'verb']]],
  ['vuelta', [['vuelta', 'noun'], ['volver', 'verb']]],
  ['muestra', [['muestra', 'noun'], ['mostrar', 'verb']]],
  ['prueba', [['prueba', 'noun'], ['probar', 'verb']]],
  ['lucha', [['lucha', 'noun'], ['luchar', 'verb']]],
  ['charla', [['charla', 'noun'], ['charlar', 'verb']]],
  ['entrega', [['entrega', 'noun'], ['entregar', 'verb']]],
  ['firma', [['firma', 'noun'], ['firmar', 'verb']]],
  ['marca', [['marca', 'noun'], ['marcar', 'verb']]],
  ['mancha', [['mancha', 'noun'], ['manchar', 'verb']]],
  ['mejora', [['mejora', 'noun'], ['mejorar', 'verb']]],
  ['multa', [['multa', 'noun'], ['multar', 'verb']]],
  ['renta', [['renta', 'noun'], ['rentar', 'verb']]],
  ['llamada', [['llamada', 'noun'], ['llamar', 'verb']]],
  ['entrada', [['entrada', 'noun'], ['entrar', 'verb']]],
  ['salida', [['salida', 'noun'], ['salir', 'verb']]],
  ['caída', [['caída', 'noun'], ['caer', 'verb']]],
  ['comida', [['comida', 'noun'], ['comer', 'verb']]],
  ['bebida', [['bebida', 'noun'], ['beber', 'verb']]],
  ['herida', [['herida', 'noun'], ['herir', 'verb']]],
  ['medida', [['medida', 'noun'], ['medir', 'verb']]],
  ['parada', [['parada', 'noun'], ['parar', 'verb']]],
  ['mirada', [['mirada', 'noun'], ['mirar', 'verb']]],
  ['llegada', [['llegada', 'noun'], ['llegar', 'verb']]],
  ['subida', [['subida', 'noun'], ['subir', 'verb']]],
  ['bajada', [['bajada', 'noun'], ['bajar', 'verb']]],
  ['desayuno', [['desayuno', 'noun'], ['desayunar', 'verb']]],
  ['almuerzo', [['almuerzo', 'noun'], ['almorzar', 'verb']]],
  ['descanso', [['descanso', 'noun'], ['descansar', 'verb']]],
  ['apoyo', [['apoyo', 'noun'], ['apoyar', 'verb']]],
  ['intento', [['intento', 'noun'], ['intentar', 'verb']]],
  ['deseo', [['deseo', 'noun'], ['desear', 'verb']]],
  ['respeto', [['respeto', 'noun'], ['respetar', 'verb']]],
  ['cuidado', [['cuidado', 'noun'], ['cuidar', 'verb']]],
  ['olvido', [['olvido', 'noun'], ['olvidar', 'verb']]],
  ['recuerdo', [['recuerdo', 'noun'], ['recordar', 'verb']]],
  ['encuentro', [['encuentro', 'noun'], ['encontrar', 'verb']]],
  ['acuerdo', [['acuerdo', 'noun'], ['acordar', 'verb']]],
  ['regreso', [['regreso', 'noun'], ['regresar', 'verb']]],
  ['comienzo', [['comienzo', 'noun'], ['comenzar', 'verb']]],
  ['envío', [['envío', 'noun'], ['enviar', 'verb']]],
  ['gasto', [['gasto', 'noun'], ['gastar', 'verb']]],
  ['ahorro', [['ahorro', 'noun'], ['ahorrar', 'verb']]],
  ['robo', [['robo', 'noun'], ['robar', 'verb']]],
  ['daño', [['daño', 'noun'], ['dañar', 'verb']]],
  ['fallo', [['fallo', 'noun'], ['fallar', 'verb']]],
  ['logro', [['logro', 'noun'], ['lograr', 'verb']]],
  ['trato', [['trato', 'noun'], ['tratar', 'verb']]],
  ['giro', [['giro', 'noun'], ['girar', 'verb']]],
  ['tiro', [['tiro', 'noun'], ['tirar', 'verb']]],
  ['piso', [['piso', 'noun'], ['pisar', 'verb']]],
  ['aviso', [['aviso', 'noun'], ['avisar', 'verb']]],
  ['castigo', [['castigo', 'noun'], ['castigar', 'verb']]],
  ['empleo', [['empleo', 'noun'], ['emplear', 'verb']]],
  ['enojo', [['enojo', 'noun'], ['enojar', 'verb']]],
  ['estreno', [['estreno', 'noun'], ['estrenar', 'verb']]],
  ['freno', [['freno', 'noun'], ['frenar', 'verb']]],
  ['manejo', [['manejo', 'noun'], ['manejar', 'verb']]],
  ['pase', [['pase', 'noun'], ['pasar', 'verb']]],
  ['toque', [['toque', 'noun'], ['tocar', 'verb']]],
  ['choque', [['choque', 'noun'], ['chocar', 'verb']]],
  ['ataque', [['ataque', 'noun'], ['atacar', 'verb']]],
  ['enfoque', [['enfoque', 'noun'], ['enfocar', 'verb']]],
  ['escape', [['escape', 'noun'], ['escapar', 'verb']]],
  ['rescate', [['rescate', 'noun'], ['rescatar', 'verb']]],
  ['debate', [['debate', 'noun'], ['debatir', 'verb']]],
  ['combate', [['combate', 'noun'], ['combatir', 'verb']]],
  ['alcance', [['alcance', 'noun'], ['alcanzar', 'verb']]],
  ['avance', [['avance', 'noun'], ['avanzar', 'verb']]],
  ['ajuste', [['ajuste', 'noun'], ['ajustar', 'verb']]],
  ['cruce', [['cruce', 'noun'], ['cruzar', 'verb']]],
  ['disfrute', [['disfrute', 'noun'], ['disfrutar', 'verb']]],
  ['enlace', [['enlace', 'noun'], ['enlazar', 'verb']]],
  ['empuje', [['empuje', 'noun'], ['empujar', 'verb']]],
  ['reporte', [['reporte', 'noun'], ['reportar', 'verb']]],
  ['soporte', [['soporte', 'noun'], ['soportar', 'verb']]],
  ['transporte', [['transporte', 'noun'], ['transportar', 'verb']]],
  ['aporte', [['aporte', 'noun'], ['aportar', 'verb']]],
  ['importe', [['importe', 'noun'], ['importar', 'verb']]],
  ['búsqueda', [['búsqueda', 'noun']]], // skipped below (<2 options)
  ['reserva', [['reserva', 'noun'], ['reservar', 'verb']]],
  ['queja', [['queja', 'noun'], ['quejar', 'verb']]],
  ['rebaja', [['rebaja', 'noun'], ['rebajar', 'verb']]],
  ['oferta', [['oferta', 'noun'], ['ofertar', 'verb']]],
  ['consulta', [['consulta', 'noun'], ['consultar', 'verb']]],
  ['respuesta', [['respuesta', 'noun'], ['responder', 'verb']]],
  ['propuesta', [['propuesta', 'noun'], ['proponer', 'verb']]],
  ['apuesta', [['apuesta', 'noun'], ['apostar', 'verb']]],
  ['cuesta', [['cuesta', 'noun'], ['costar', 'verb']]],
  ['falta', [['falta', 'noun'], ['faltar', 'verb']]],
  ['nota', [['nota', 'noun'], ['notar', 'verb']]],
  ['planta', [['planta', 'noun'], ['plantar', 'verb']]],
  ['pinta', [['pinta', 'noun'], ['pintar', 'verb']]],
  ['marcha', [['marcha', 'noun'], ['marchar', 'verb']]],
  ['ducha', [['ducha', 'noun'], ['duchar', 'verb']]],
  ['limpieza', [['limpieza', 'noun']]],
  ['casa', [['casa', 'noun'], ['casar', 'verb']]],
  ['broma', [['broma', 'noun'], ['bromear', 'verb']]],
  ['pelea', [['pelea', 'noun'], ['pelear', 'verb']]],
  // Irregular & high-value non-noun/verb homographs
  ['vino', [['vino', 'noun'], ['venir', 'verb']]],
  ['traje', [['traje', 'noun'], ['traer', 'verb']]],
  ['era', [['era', 'noun'], ['ser', 'verb']]],
  ['puesto', [['puesto', 'noun'], ['poner', 'verb']]],
  ['hecho', [['hecho', 'noun'], ['hacer', 'verb']]],
  ['dicho', [['dicho', 'noun'], ['decir', 'verb']]],
  ['bajo', [['bajo', 'adj'], ['bajar', 'verb']]],
  ['sobre', [['sobre', 'prep'], ['sobrar', 'verb']]],
  ['para', [['para', 'prep'], ['parar', 'verb']]],
  ['entre', [['entre', 'prep'], ['entrar', 'verb']]],
  ['como', [['como', 'conj'], ['comer', 'verb']]],
  ['cerca', [['cerca', 'adv'], ['cercar', 'verb']]],
  ['llama', [['llama', 'noun'], ['llamar', 'verb']]],
  ['sal', [['sal', 'noun'], ['salir', 'verb']]],
  ['ve', [['ir', 'verb'], ['ver', 'verb']]],
  ['fui', [['ir', 'verb'], ['ser', 'verb']]],
  ['fue', [['ir', 'verb'], ['ser', 'verb']]],
  ['fueron', [['ir', 'verb'], ['ser', 'verb']]],
  ['fuimos', [['ir', 'verb'], ['ser', 'verb']]],
  ['fuiste', [['ir', 'verb'], ['ser', 'verb']]],
  ['siento', [['sentir', 'verb'], ['sentar', 'verb']]],
  ['siente', [['sentir', 'verb'], ['sentar', 'verb']]],
  ['sienten', [['sentir', 'verb'], ['sentar', 'verb']]],
  ['sientes', [['sentir', 'verb'], ['sentar', 'verb']]],
  ['di', [['dar', 'verb'], ['decir', 'verb']]],
  ['sol', [['sol', 'noun']]],
  ['amo', [['amo', 'noun'], ['amar', 'verb']]],
  ['odio', [['odio', 'noun'], ['odiar', 'verb']]],
  ['mando', [['mando', 'noun'], ['mandar', 'verb']]],
  ['cargo', [['cargo', 'noun'], ['cargar', 'verb']]],
  ['riesgo', [['riesgo', 'noun']]],
  ['juicio', [['juicio', 'noun']]],
  ['gusto', [['gusto', 'noun'], ['gustar', 'verb']]],
  ['lamento', [['lamento', 'noun'], ['lamentar', 'verb']]],
  ['disparo', [['disparo', 'noun'], ['disparar', 'verb']]],
  ['paro', [['paro', 'noun'], ['parar', 'verb']]],
  ['reclamo', [['reclamo', 'noun'], ['reclamar', 'verb']]],
  ['repaso', [['repaso', 'noun'], ['repasar', 'verb']]],
  ['atraso', [['atraso', 'noun'], ['atrasar', 'verb']]],
  ['retraso', [['retraso', 'noun'], ['retrasar', 'verb']]],
  ['rechazo', [['rechazo', 'noun'], ['rechazar', 'verb']]],
  ['reemplazo', [['reemplazo', 'noun'], ['reemplazar', 'verb']]],
  ['ingreso', [['ingreso', 'noun'], ['ingresar', 'verb']]],
  ['progreso', [['progreso', 'noun'], ['progresar', 'verb']]],
  ['acceso', [['acceso', 'noun']]],
  ['consumo', [['consumo', 'noun'], ['consumir', 'verb']]],
  ['estornudo', [['estornudo', 'noun'], ['estornudar', 'verb']]],
  ['bostezo', [['bostezo', 'noun'], ['bostezar', 'verb']]],
  ['mareo', [['mareo', 'noun'], ['marear', 'verb']]],
  ['agobio', [['agobio', 'noun'], ['agobiar', 'verb']]],
];

const freq = JSON.parse(await readFile(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
const formsObj = JSON.parse(await readFile(new URL('../data/es/forms.json', import.meta.url), 'utf8'));
const knownLemmas = new Set([...freq.words, ...(freq.retired || []), ...Object.values(formsObj.forms)]);

const ambiguous = {};
for (const [rawForm, opts] of AMBIGUOUS_PAIRS) {
  const f = fold(rawForm);
  if (opts.length < 2) continue;
  const cleaned = [];
  const seen = new Set();
  for (const [lem, pos] of opts) {
    const fl = fold(lem);
    if (seen.has(fl)) continue;
    // Ensure both candidate lemmas are valid Spanish words (either in frequency or forms, or llamada)
    if (!knownLemmas.has(fl) && fl !== 'llamada') continue;
    seen.add(fl);
    cleaned.push({ lemma: fl, pos });
  }
  if (cleaned.length >= 2) ambiguous[f] = cleaned;
}

// Make sure `llamada` has a meaning & pos in frequency.json if selected as noun
if (!freq.meanings.llamada) {
  freq.meanings.llamada = 'call, phone call';
  freq.pos.llamada = 'noun';
  await writeFile(new URL('../data/es/frequency.json', import.meta.url), JSON.stringify(freq));
}

await writeFile(new URL('../data/es/forms.json', import.meta.url), JSON.stringify({ forms: formsObj.forms, ambiguous }));
console.log(`Wrote ${Object.keys(ambiguous).length} ambiguous forms to data/es/forms.json`);
