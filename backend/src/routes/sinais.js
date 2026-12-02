// Sinais vitais (digitados pelo paciente ou enviados por um dispositivo/wearable)
const router = require('express').Router();
const { query } = require('../db');
const { permitir } = require('../middleware/auth');

const LIMITES = {
  frequencia_cardiaca: [20, 250],
  spo2: [50, 100],
  pressao_sistolica: [50, 260],
  pressao_diastolica: [30, 160],
  temperatura: [30, 45],
  glicemia: [20, 600]
};

// POST /sinais  { tipo, valor, origem: 'manual' | 'dispositivo', data_hora? }
// Aceita também uma lista: { leituras: [{ tipo, valor, data_hora }, ...] }
router.post('/', permitir('paciente'), async (req, res) => {
  const leituras = Array.isArray(req.body.leituras) ? req.body.leituras : [req.body];
  const linhas = [];
  for (const l of leituras) {
    const faixa = LIMITES[l.tipo];
    const valor = Number(l.valor);
    if (!faixa) return res.status(400).json({ erro: `Tipo inválido: ${l.tipo}` });
    if (Number.isNaN(valor) || valor < faixa[0] || valor > faixa[1]) {
      return res.status(400).json({ erro: `Valor fora da faixa para ${l.tipo}.` });
    }
    linhas.push([req.usuario.paciente_id, l.data_hora || new Date(), l.tipo, valor, l.origem || req.body.origem || 'manual']);
  }
  await query('INSERT INTO sinais_vitais (paciente_id, data_hora, tipo, valor, origem) VALUES ?', [linhas]);

  // alerta simples
  const alertas = linhas
    .filter(([, , tipo, valor]) => (tipo === 'spo2' && valor < 92) || (tipo === 'temperatura' && valor >= 38.5) ||
                                   (tipo === 'frequencia_cardiaca' && (valor < 45 || valor > 130)))
    .map(([, , tipo, valor]) => `${tipo} = ${valor}: recomendamos fazer a triagem no app.`);

  res.status(201).json({ gravados: linhas.length, alertas });
});

// GET /sinais?tipo=spo2&dias=30  -> série para gráfico
router.get('/', permitir('paciente'), async (req, res) => {
  const dias = Math.min(365, Number(req.query.dias || 30));
  const params = [req.usuario.paciente_id, dias];
  let filtro = '';
  if (req.query.tipo) { filtro = 'AND tipo = ?'; params.push(req.query.tipo); }
  res.json(await query(
    `SELECT tipo, valor, data_hora, origem FROM sinais_vitais
     WHERE paciente_id = ? AND data_hora >= NOW() - INTERVAL ? DAY ${filtro}
     ORDER BY data_hora`, params));
});

module.exports = router;
