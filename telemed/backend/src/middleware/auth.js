// Senhas (scrypt, nativo do Node) e autenticação por token JWT
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// Formato salvo no banco: scrypt$<salt hex>$<hash hex>
function gerarHash(senha) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(senha, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function conferirSenha(senha, salvo) {
  const [alg, saltHex, hashHex] = String(salvo).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(senha, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

function gerarToken(dados) {
  return jwt.sign(dados, process.env.JWT_SECRET, { expiresIn: '8h' });
}

// Exige login. Coloca os dados do usuário em req.usuario
function autenticar(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ erro: 'Faça login para continuar.' });
  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ erro: 'Sessão expirada. Faça login novamente.' });
  }
}

// Restringe a rota a alguns perfis: permitir('profissional', 'admin')
function permitir(...tipos) {
  return (req, res, next) => {
    if (!tipos.includes(req.usuario.tipo)) {
      return res.status(403).json({ erro: 'Acesso não permitido para este perfil.' });
    }
    next();
  };
}

module.exports = { gerarHash, conferirSenha, gerarToken, autenticar, permitir };
