// Agendamentos: marcar, listar e cancelar
const router = require('express').Router();
const { query, callProc } = require('../db');
const { permitir } = require('../middleware/auth');

// POST /agendamentos
// { profissional_id, data_hora: '2026-12-01 09:00:00', modalidade, triagem_id, metodo_pagamento, canal }
router.post('/', permitir('paciente'), async (req, res) => {
  const { profissional_id, data_hora, modalidade, triagem_id, metodo_pagamento, canal } = req.body;
  if (!profissional_id || !data_hora) {
    return res.status(400).json({ erro: 'Informe o profissional e o horário.' });
  }
  const agendamentoId = await callProc('sp_agendar_consulta', [
    req.usuario.paciente_id, profissional_id, data_hora,
    modalidade || 'teleconsulta', canal || 'app', triagem_id || null, metodo_pagamento || 'pix'
  ], 'ag', req.usuario.id);

  const [ag] = await query('SELECT * FROM vw_agenda_profissional WHERE agendamento_id = ?', [agendamentoId]);
  res.status(201).json(ag);
});

// GET /agendamentos/meus?futuros=1  (serve para paciente e para profissional)
router.get('/meus', async (req, res) => {
  const { tipo, paciente_id, profissional_id } = req.usuario;
  let campo, id;
  if (tipo === 'paciente') { campo = 'paciente_id'; id = paciente_id; }
  else if (tipo === 'profissional') { campo = 'profissional_id'; id = profissional_id; }
  else return res.status(400).json({ erro: 'Use o painel administrativo.' });

  // ?futuros=1 -> só os próximos | ?dia=2026-12-01 -> só aquele dia
  const params = [id];
  let filtro = '';
  if (req.query.futuros === '1') filtro = 'AND data_hora >= NOW()';
  if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.dia || '')) { filtro = 'AND DATE(data_hora) = ?'; params.push(req.query.dia); }
  res.json(await query(
    `SELECT * FROM vw_agenda_profissional
     WHERE ${campo} = ? ${filtro}
     ORDER BY data_hora ${filtro ? 'ASC' : 'DESC'} LIMIT 100`, params));
});

// PATCH /agendamentos/:id/cancelar  { motivo }
router.patch('/:id/cancelar', async (req, res) => {
  const id = Number(req.params.id);
  const [ag] = await query('SELECT paciente_id, profissional_id FROM agendamentos WHERE id = ?', [id]);
  if (!ag) return res.status(404).json({ erro: 'Agendamento não encontrado.' });

  const dono = (req.usuario.tipo === 'paciente' && ag.paciente_id === req.usuario.paciente_id) ||
               (req.usuario.tipo === 'profissional' && ag.profissional_id === req.usuario.profissional_id) ||
               req.usuario.tipo === 'admin';
  if (!dono) return res.status(403).json({ erro: 'Você não pode cancelar este agendamento.' });

  await callProc('sp_cancelar_agendamento', [id, req.body.motivo || null], null, req.usuario.id);
  if (req.usuario.tipo === 'paciente') {
    await query(`INSERT INTO autoatendimentos (usuario_id, servico, canal) VALUES (?, 'cancelamento', 'app')`, [req.usuario.id]);
  }
  res.json({ ok: true, mensagem: 'Agendamento cancelado.' });
});

module.exports = router;
