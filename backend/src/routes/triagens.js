// Autoatendimento: triagem de sintomas
const router = require('express').Router();
const { query, callProc } = require('../db');
const { permitir } = require('../middleware/auth');

// POST /triagens  { queixa, sintomas: [{ sintoma_id, intensidade }] }
router.post('/', permitir('paciente'), async (req, res) => {
  const { queixa, sintomas } = req.body;
  if (!Array.isArray(sintomas) || sintomas.length === 0) {
    return res.status(400).json({ erro: 'Selecione pelo menos um sintoma.' });
  }
  for (const s of sintomas) {
    if (!Number.isInteger(s.sintoma_id) || !Number.isInteger(s.intensidade) || s.intensidade < 1 || s.intensidade > 10) {
      return res.status(400).json({ erro: 'Cada sintoma precisa de sintoma_id e intensidade de 1 a 10.' });
    }
  }

  const triagemId = await callProc('sp_registrar_triagem',
    [req.usuario.paciente_id, queixa || null, JSON.stringify(sintomas)], 'tri', req.usuario.id);

  const [triagem] = await query(
    `SELECT t.id, t.data_hora, t.pontuacao, t.classificacao_risco, t.encaminhamento,
            t.especialidade_sugerida_id, e.nome AS especialidade_sugerida
     FROM triagens t LEFT JOIN especialidades e ON e.id = t.especialidade_sugerida_id
     WHERE t.id = ?`, [triagemId]);

  const orientacao = {
    vermelho: 'Procure um pronto-socorro AGORA ou ligue 192 (SAMU).',
    laranja: 'Recomendamos atendimento presencial o quanto antes.',
    amarelo: 'Agende uma teleconsulta nas próximas 24 horas.',
    verde: 'Você pode agendar uma teleconsulta.',
    azul: 'Sintomas leves: siga as orientações de autocuidado e observe a evolução.'
  }[triagem.classificacao_risco];

  // Sugere até 3 profissionais da especialidade indicada
  const sugeridos = triagem.encaminhamento === 'emergencia' ? [] : await query(
    `SELECT p.id, u.nome, p.nota_media, p.valor_consulta
     FROM profissionais p JOIN usuarios u ON u.id = p.usuario_id
     WHERE p.especialidade_id = ? ORDER BY p.nota_media DESC LIMIT 3`,
    [triagem.especialidade_sugerida_id]);

  res.status(201).json({ ...triagem, orientacao, profissionais_sugeridos: sugeridos });
});

// GET /triagens/minhas
router.get('/minhas', permitir('paciente'), async (req, res) => {
  res.json(await query(
    `SELECT t.id, t.data_hora, t.queixa_principal, t.classificacao_risco, t.encaminhamento, e.nome AS especialidade
     FROM triagens t LEFT JOIN especialidades e ON e.id = t.especialidade_sugerida_id
     WHERE t.paciente_id = ? ORDER BY t.data_hora DESC LIMIT 50`, [req.usuario.paciente_id]));
});

module.exports = router;
