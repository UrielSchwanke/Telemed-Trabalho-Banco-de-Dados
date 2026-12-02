// Listas usadas pelas telas: especialidades, sintomas, convênios, profissionais e horários livres
const router = require('express').Router();
const { query } = require('../db');

router.get('/especialidades', async (req, res) => {
  res.json(await query('SELECT id, nome, descricao FROM especialidades ORDER BY nome'));
});

router.get('/sintomas', async (req, res) => {
  res.json(await query('SELECT id, nome FROM sintomas ORDER BY nome'));
});

router.get('/convenios', async (req, res) => {
  res.json(await query('SELECT id, nome FROM convenios ORDER BY id'));
});

// GET /profissionais?especialidade_id=2&pagina=1
router.get('/profissionais', async (req, res) => {
  const pagina = Math.max(1, Number(req.query.pagina || 1));
  const limite = 20;
  const params = [];
  let filtro = '';
  if (req.query.especialidade_id) {
    filtro = 'WHERE p.especialidade_id = ?';
    params.push(Number(req.query.especialidade_id));
  }
  params.push(limite, (pagina - 1) * limite);
  res.json(await query(
    `SELECT p.id, u.nome, e.nome AS especialidade, p.conselho, p.numero_registro, p.uf_registro,
            p.valor_consulta, p.nota_media, p.total_avaliacoes
     FROM profissionais p
     JOIN usuarios u       ON u.id = p.usuario_id AND u.ativo = TRUE
     JOIN especialidades e ON e.id = p.especialidade_id
     ${filtro}
     ORDER BY p.nota_media DESC, p.total_avaliacoes DESC
     LIMIT ? OFFSET ?`, params));
});

// GET /profissionais/:id/horarios?data=2026-12-01  -> horários livres do dia
router.get('/profissionais/:id/horarios', async (req, res) => {
  const id = Number(req.params.id);
  const data = req.query.data;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) {
    return res.status(400).json({ erro: 'Informe a data no formato AAAA-MM-DD.' });
  }

  const grade = await query(
    `SELECT hora_inicio, hora_fim, duracao_min FROM disponibilidades
     WHERE profissional_id = ? AND dia_semana = DAYOFWEEK(?)`, [id, data]);

  const ocupados = new Set((await query(
    `SELECT DATE_FORMAT(data_hora, '%H:%i') AS h FROM agendamentos
     WHERE profissional_id = ? AND DATE(data_hora) = ? AND status NOT IN ('cancelado','faltou')`,
    [id, data])).map(r => r.h));

  const agora = new Date();
  const livres = [];
  for (const g of grade) {
    const [hi, mi] = g.hora_inicio.split(':').map(Number);
    const [hf, mf] = g.hora_fim.split(':').map(Number);
    for (let m = hi * 60 + mi; m + g.duracao_min <= hf * 60 + mf; m += g.duracao_min) {
      const hhmm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const quando = new Date(`${data}T${hhmm}:00`);
      if (!ocupados.has(hhmm) && quando > agora) livres.push(hhmm);
    }
  }
  res.json({ profissional_id: id, data, horarios_livres: livres });
});

module.exports = router;
