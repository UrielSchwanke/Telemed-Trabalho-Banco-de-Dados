import { useState } from 'react';
import { api, salvarSessao } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Campo, Erro } from '../../components/ui.jsx';

const DEMO = [
  ['Paciente', 'paciente1@email.com'],
  ['Profissional', 'prof1@telemed.com'],
  ['Admin', 'admin@telemed.com']
];

export default function Login() {
  const { entrar, ir } = useApp();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { email, senha } });
      salvarSessao(r.token, r.usuario);
      entrar(r.usuario);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="auth-caixa">
      <div className="auth-marca">
        <span className="logo-circulo">+</span>
        <h1>TELEMED<b>+</b></h1>
        <p>Cuidado médico onde você estiver.</p>
      </div>
      <form onSubmit={enviar} className="formulario">
        <Campo rotulo="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        <Campo rotulo="Senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required autoComplete="current-password" />
        <Erro mensagem={erro} />
        <Botao type="submit" carregando={carregando}>Entrar</Botao>
        <Botao type="button" variante="secundario" onClick={() => ir('cadastro')}>Criar conta</Botao>
      </form>
      <div className="demo">
        <small>Acesso de demonstração (senha <code>senha123</code>):</small>
        <div>
          {DEMO.map(([r, e]) => (
            <button key={r} type="button" className="chip" onClick={() => { setEmail(e); setSenha('senha123'); }}>{r}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
