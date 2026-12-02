// Teleconsulta, prontuário e avaliação
const router = require('express').Router();
const { pool, query, callProc, auditar } = require('../db');
const { permitir } = require('../middleware/auth');

async function agendamentoDoProfissional(agendamentoId, profissionalId) {
  const [ag] = await query('SELECT id FROM agendamentos WHERE id = ? AND profissional_id = ?', [agendamentoId, profissionalId]);
  return Boolean(ag);
}

// POST /consultas/iniciar/:agendamentoId  (profissional) -> cria a sala de vídeo
router.post('/iniciar/:agendamentoId', permitir('profissional'), async (req, res) => {
  const agId = Number(req.params.agendamentoId);
  if (!(await agendamentoDoProfissional(agId, req.usuario.profissional_id))) {
    return res.status(403).json({ erro: 'Este agendamento não é seu.' });
  }
  const consultaId = await callProc('sp_iniciar_consulta', [agId], 'cons', req.usuario.id);
  const [c] = await query('SELECT id, agendamento_id, inicio, sala_video FROM consultas WHERE id = ?', [consultaId]);
  res.status(201).json(c);
});

// GET /consultas/sala/:agendamentoId  (paciente entra na sala)
router.get('/sala/:agendamentoId', permitir('paciente'), async (req, res) => {
  const [c] = await query(
    `SELECT c.id, c.sala_video, a.status FROM consultas c
     JOIN agendamentos a ON a.id = c.agendamento_id
     WHERE a.id = ? AND a.paciente_id = ?`, [Number(req.params.agendamentoId), req.usuario.paciente_id]);
  if (!c) return res.status(404).json({ erro: 'A consulta ainda não foi iniciada pelo profissional.' });
  res.json(c);
});

// PATCH /consultas/:id/finalizar  (profissional)
// { anamnese, diagnostico, cid10, conduta, prescricoes: [{medicamento, dosagem, posologia, duracao_dias}], exames: ['Hemograma'] }
router.patch('/:id/finalizar', permitir('profissional'), async (req, res) => {
  const id = Number(req.params.id);
  const [c] = await query(
    `SELECT c.id FROM consultas c JOIN agendamentos a ON a.id = c.agendamento_id
     WHERE c.id = ? AND a.profissional_id = ?`, [id, req.usuario.profissional_id]);
  if (!c) return res.status(403).json({ erro: 'Consulta não encontrada para este profissional.' });

  const { anamnese, diagnostico, cid10, conduta, prescricoes = [], exames = [] } = req.body;
  await callProc('sp_finalizar_consulta', [id, anamnese || null, diagnostico || null, cid10 || null, conduta || null],
    null, req.usuario.id);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const p of prescricoes) {
      await conn.query(
        'INSERT INTO prescricoes (consulta_id, medicamento, dosagem, posologia, duracao_dias) VALUES (?, ?, ?, ?, ?)',
        [id, p.medicamento, p.dosagem || null, p.posologia || null, p.duracao_dias || null]);
    }
    for (const exame of exames) {
      await conn.query('INSERT INTO exames_solicitados (consulta_id, exame) VALUES (?, ?)', [id, exame]);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  res.json({ ok: true, mensagem: 'Consulta finalizada e prontuário salvo.' });
});

// POST /consultas/:id/avaliacao  (paciente)  { nota: 1-5, comentario }
router.post('/:id/avaliacao', permitir('paciente'), async (req, res) => {
  const id = Number(req.params.id);
  const [c] = await query(
    `SELECT c.id FROM consultas c JOIN agendamentos a ON a.id = c.agendamento_id
     WHERE c.id = ? AND a.paciente_id = ?`, [id, req.usuario.paciente_id]);
  if (!c) return res.status(404).json({ erro: 'Consulta não encontrada.' });
  try {
    await query('INSERT INTO avaliacoes (consulta_id, nota, comentario) VALUES (?, ?, ?)',
      [id, Number(req.body.nota), req.body.comentario || null]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ erro: 'Você já avaliou esta consulta.' });
    throw e;
  }
  res.status(201).json({ ok: true });
});

// GET /consultas/prontuario/:pacienteId  (profissional, admin ou o próprio paciente)
router.get('/prontuario/:pacienteId', async (req, res) => {
  const pacienteId = Number(req.params.pacienteId);
  const u = req.usuario;
  if (u.tipo === 'paciente' && u.paciente_id !== pacienteId) {
    return res.status(403).json({ erro: 'Você só pode ver o seu próprio prontuário.' });
  }
  if (u.tipo === 'profissional') {
    // profissional só vê prontuário de quem já atendeu ou tem consulta marcada com ele
    const [vinculo] = await query('SELECT 1 FROM agendamentos WHERE paciente_id = ? AND profissional_id = ? LIMIT 1',
      [pacienteId, u.profissional_id]);
    if (!vinculo) return res.status(403).json({ erro: 'Sem vínculo de atendimento com este paciente.' });
  }

  const [paciente] = await query(
    `SELECT pa.id, us.nome, us.data_nascimento, us.sexo, pa.tipo_sanguineo, pa.alergias, c.nome AS convenio
     FROM pacientes pa JOIN usuarios us ON us.id = pa.usuario_id
     LEFT JOIN convenios c ON c.id = pa.convenio_id WHERE pa.id = ?`, [pacienteId]);
  if (!paciente) return res.status(404).json({ erro: 'Paciente não encontrado.' });

  const consultas = await query('SELECT * FROM vw_prontuario WHERE paciente_id = ? ORDER BY inicio DESC LIMIT 50', [pacienteId]);
  const sinais = await query('SELECT tipo, valor, data_hora FROM vw_ultimos_sinais WHERE paciente_id = ?', [pacienteId]);

  await auditar(u.id, 'VIEW_PRONTUARIO', 'pacientes', pacienteId, null, req.ip);
  res.json({ paciente, ultimos_sinais: sinais, consultas });
});

module.exports = router;
