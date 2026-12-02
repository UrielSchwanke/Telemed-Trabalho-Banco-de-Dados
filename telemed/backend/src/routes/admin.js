// Painel administrativo: indicadores (BI) a partir das views do banco
const router = require('express').Router();
const { query, callProc } = require('../db');

// GET /admin/dashboard
router.get('/dashboard', async (req, res) => {
  const [totais] = await query(`
    SELECT (SELECT COUNT(*) FROM pacientes)      AS pacientes,
           (SELECT COUNT(*) FROM profissionais)  AS profissionais,
           (SELECT COUNT(*) FROM agendamentos)   AS agendamentos,
           (SELECT COUNT(*) FROM consultas)      AS consultas,
           (SELECT COUNT(*) FROM triagens)       AS triagens`);
  const [especialidades, mensal, autoatendimento, ranking] = await Promise.all([
    query('SELECT * FROM vw_indicadores_especialidade ORDER BY total_agendamentos DESC'),
    query(`SELECT * FROM vw_agendamentos_mensal WHERE mes <= DATE_FORMAT(NOW(), '%Y-%m') ORDER BY mes DESC LIMIT 12`),
    query('SELECT * FROM vw_autoatendimento_resolutividade ORDER BY acessos DESC'),
    query('SELECT * FROM vw_ranking_profissionais WHERE total_avaliacoes >= 30 ORDER BY nota_media DESC LIMIT 10')
  ]);
  res.json({ totais, especialidades, mensal: mensal.reverse(), autoatendimento, ranking });
});

// GET /admin/relatorio/2026/10  -> usa a procedure sp_relatorio_mensal
router.get('/relatorio/:ano/:mes', async (req, res) => {
  const resultado = await callProc('sp_relatorio_mensal', [Number(req.params.ano), Number(req.params.mes)], null, req.usuario.id);
  // CALL devolve [resumo, faturamento, triagens, metadados]
  res.json({ resumo: resultado[0][0], faturamento: resultado[1], triagens: resultado[2] });
});

// GET /admin/auditoria?usuario_id=10
router.get('/auditoria', async (req, res) => {
  const params = [];
  let filtro = '';
  if (req.query.usuario_id) { filtro = 'WHERE usuario_id = ?'; params.push(Number(req.query.usuario_id)); }
  res.json(await query(`SELECT * FROM logs_auditoria ${filtro} ORDER BY data_hora DESC LIMIT 100`, params));
});

module.exports = router;
