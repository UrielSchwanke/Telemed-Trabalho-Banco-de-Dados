// Conexão com o MySQL (pool de conexões)
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'telemed',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,       // datas voltam como texto 'YYYY-MM-DD HH:MM:SS'
  decimalNumbers: true
});

// Consulta simples: const linhas = await query('SELECT ...', [params])
async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

// Chama uma stored procedure com parâmetro OUT.
// Ex.: await callProc('sp_agendar_consulta', [a, b, c], 'ag', usuarioId)
// -> executa CALL sp_agendar_consulta(?, ?, ?, @ag) e devolve o valor de @ag
async function callProc(nome, params, outVar, usuarioId = null) {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET @usuario_logado = ?', [usuarioId]);
    const marcadores = params.map(() => '?').join(', ');
    const sufixo = outVar ? (params.length ? ', ' : '') + `@${outVar}` : '';
    const [res] = await conn.query(`CALL ${nome}(${marcadores}${sufixo})`, params);
    if (!outVar) return res;
    const [[linha]] = await conn.query(`SELECT @${outVar} AS valor`);
    return linha.valor;
  } finally {
    conn.release();
  }
}

// Registra uma ação na trilha de auditoria (LGPD)
async function auditar(usuarioId, acao, tabela, registroId, detalhes, ip) {
  try {
    await query(
      'INSERT INTO logs_auditoria (usuario_id, acao, tabela, registro_id, detalhes, ip) VALUES (?, ?, ?, ?, ?, ?)',
      [usuarioId, acao, tabela, registroId, detalhes, ip]
    );
  } catch (e) {
    console.error('Falha ao auditar:', e.message);
  }
}

module.exports = { pool, query, callProc, auditar };
