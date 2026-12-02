// Registra o uso de serviços de autoatendimento (FAQ, 2ª via, resultado de exame, chat)
const router = require('express').Router();
const { query } = require('../db');

const SERVICOS = ['segunda_via', 'resultado_exame', 'faq', 'chat', 'reagendamento'];

// POST /autoatendimentos  { servico, resolvido, duracao_seg }
router.post('/', async (req, res) => {
  const { servico, resolvido = true, duracao_seg = null } = req.body;
  if (!SERVICOS.includes(servico)) return res.status(400).json({ erro: 'Serviço inválido.' });
  await query('INSERT INTO autoatendimentos (usuario_id, servico, canal, duracao_seg, resolvido) VALUES (?, ?, ?, ?, ?)',
    [req.usuario.id, servico, 'app', duracao_seg, Boolean(resolvido)]);
  res.status(201).json({ ok: true });
});

// GET /autoatendimentos/exames  -> exames do paciente (serviço "resultado de exame")
router.get('/exames', async (req, res) => {
  res.json(await query(
    `SELECT ex.id, ex.exame, ex.status, ex.resultado_url, c.inicio AS data_consulta
     FROM exames_solicitados ex
     JOIN consultas c    ON c.id = ex.consulta_id
     JOIN agendamentos a ON a.id = c.agendamento_id
     WHERE a.paciente_id = ? ORDER BY c.inicio DESC LIMIT 50`, [req.usuario.paciente_id]));
});

module.exports = router;
