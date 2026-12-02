// Cadastro e login
const router = require('express').Router();
const { pool, query, auditar } = require('../db');
const { gerarHash, conferirSenha, gerarToken } = require('../middleware/auth');

// POST /auth/cadastro  -> cria um usuário paciente
router.post('/cadastro', async (req, res) => {
  const { nome, email, senha, cpf, telefone, data_nascimento, sexo, convenio_id, cidade, uf, aceite_lgpd } = req.body;
  if (!nome || !email || !senha || !cpf) {
    return res.status(400).json({ erro: 'Nome, e-mail, senha e CPF são obrigatórios.' });
  }
  if (!aceite_lgpd) {
    return res.status(400).json({ erro: 'É preciso aceitar os termos de uso e a política de privacidade (LGPD).' });
  }
  if (String(senha).length < 6) {
    return res.status(400).json({ erro: 'A senha precisa ter pelo menos 6 caracteres.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [u] = await conn.query(
      `INSERT INTO usuarios (nome, email, senha_hash, cpf, telefone, data_nascimento, sexo, tipo, aceite_lgpd_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'paciente', NOW())`,
      [nome, email, gerarHash(senha), String(cpf).replace(/\D/g, ''), telefone || null,
       data_nascimento || null, sexo || null]
    );
    const [p] = await conn.query(
      'INSERT INTO pacientes (usuario_id, convenio_id, cidade, uf) VALUES (?, ?, ?, ?)',
      [u.insertId, convenio_id || 1, cidade || null, uf || null]
    );
    await conn.commit();
    res.status(201).json({ usuario_id: u.insertId, paciente_id: p.insertId });
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ erro: 'E-mail ou CPF já cadastrado.' });
    throw e;
  } finally {
    conn.release();
  }
});

// POST /auth/login  -> devolve o token JWT
router.post('/login', async (req, res) => {
  const { email, senha } = req.body;
  const [u] = await query(
    `SELECT u.id, u.nome, u.tipo, u.senha_hash, u.ativo, pa.id AS paciente_id, pr.id AS profissional_id
     FROM usuarios u
     LEFT JOIN pacientes pa     ON pa.usuario_id = u.id
     LEFT JOIN profissionais pr ON pr.usuario_id = u.id
     WHERE u.email = ?`, [email]);

  if (!u || !u.ativo || !conferirSenha(senha || '', u.senha_hash)) {
    await auditar(u ? u.id : null, 'LOGIN_FALHA', 'usuarios', null, email, req.ip);
    return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });
  }

  const dados = { id: u.id, nome: u.nome, tipo: u.tipo, paciente_id: u.paciente_id, profissional_id: u.profissional_id };
  await auditar(u.id, 'LOGIN', 'usuarios', u.id, null, req.ip);
  res.json({ token: gerarToken(dados), usuario: dados });
});

// GET /auth/convenios  -> lista pública para a tela de cadastro
router.get('/convenios', async (req, res) => {
  res.json(await query('SELECT id, nome FROM convenios ORDER BY id'));
});

module.exports = router;
