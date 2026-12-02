// Servidor da API TELEMED+  (Express 5 já trata erros de rotas async)
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { query } = require('./db');
const { autenticar, permitir } = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Rota de saúde: confirma que a API e o banco estão no ar
app.get('/', async (req, res) => {
  const [r] = await query('SELECT COUNT(*) AS pacientes FROM pacientes');
  res.json({ api: 'TELEMED+', status: 'ok', banco: 'conectado', pacientes: r.pacientes });
});

app.use('/auth', require('./routes/auth'));
app.use('/catalogo', autenticar, require('./routes/catalogo'));
app.use('/triagens', autenticar, require('./routes/triagens'));
app.use('/agendamentos', autenticar, require('./routes/agendamentos'));
app.use('/consultas', autenticar, require('./routes/consultas'));
app.use('/sinais', autenticar, require('./routes/sinais'));
app.use('/autoatendimentos', autenticar, require('./routes/autoatendimento'));
app.use('/admin', autenticar, permitir('admin'), require('./routes/admin'));

// Erros: mensagens das procedures/triggers (SIGNAL 45000) viram erro 400 para o app
app.use((err, req, res, next) => {
  if (err.sqlState === '45000') return res.status(400).json({ erro: err.sqlMessage });
  if (err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(400).json({ erro: 'Registro relacionado não existe.' });
  console.error(err);
  res.status(500).json({ erro: 'Erro interno no servidor.' });
});

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => console.log(`API TELEMED+ rodando em http://localhost:${PORT}`));
