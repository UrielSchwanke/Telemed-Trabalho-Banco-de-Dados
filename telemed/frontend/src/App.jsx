// Estrutura do app: sessão, navegação entre telas e layout de cada perfil
import { createContext, useContext, useEffect, useState } from 'react';
import { lerUsuario, limparSessao } from './api.js';

import Login from './pages/auth/Login.jsx';
import Cadastro from './pages/auth/Cadastro.jsx';

import Home from './pages/paciente/Home.jsx';
import Triagem from './pages/paciente/Triagem.jsx';
import Agendar from './pages/paciente/Agendar.jsx';
import MinhasConsultas from './pages/paciente/MinhasConsultas.jsx';
import SalaConsulta from './pages/paciente/SalaConsulta.jsx';
import Prontuario from './pages/paciente/Prontuario.jsx';
import Sinais from './pages/paciente/Sinais.jsx';
import Ajuda from './pages/paciente/Ajuda.jsx';

import Agenda from './pages/profissional/Agenda.jsx';
import Atendimento from './pages/profissional/Atendimento.jsx';

import Dashboard from './pages/admin/Dashboard.jsx';
import Auditoria from './pages/admin/Auditoria.jsx';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

const TELAS = {
  login: Login, cadastro: Cadastro,
  home: Home, triagem: Triagem, agendar: Agendar, consultas: MinhasConsultas,
  sala: SalaConsulta, prontuario: Prontuario, sinais: Sinais, ajuda: Ajuda,
  agenda: Agenda, atendimento: Atendimento,
  dashboard: Dashboard, auditoria: Auditoria
};

const INICIAL = { paciente: 'home', profissional: 'agenda', admin: 'dashboard' };

const MENUS = {
  paciente: [
    ['home', 'Início', '⌂'], ['triagem', 'Sintomas', '✚'], ['consultas', 'Consultas', '▦'],
    ['sinais', 'Sinais', '♥'], ['ajuda', 'Ajuda', '?']
  ],
  profissional: [['agenda', 'Agenda', '▦']],
  admin: [['dashboard', 'Indicadores', '▤'], ['auditoria', 'Auditoria', '⛨']]
};

export default function App() {
  const [usuario, setUsuario] = useState(lerUsuario());
  const [rota, setRota] = useState({ tela: usuario ? INICIAL[usuario.tipo] : 'login', params: {} });

  const ir = (tela, params = {}) => {
    setRota({ tela, params });
    window.scrollTo(0, 0);
  };

  const entrar = (u) => {
    setUsuario(u);
    ir(INICIAL[u.tipo]);
  };

  const sair = () => {
    limparSessao();
    setUsuario(null);
    setRota({ tela: 'login', params: {} });
  };

  useEffect(() => {
    const h = () => { setUsuario(null); setRota({ tela: 'login', params: {} }); };
    window.addEventListener('telemed:sair', h);
    return () => window.removeEventListener('telemed:sair', h);
  }, []);

  const Tela = TELAS[rota.tela] || Login;
  const ctx = { usuario, ir, entrar, sair, params: rota.params };

  if (!usuario) {
    return (
      <AppCtx.Provider value={ctx}>
        <div className="auth-fundo"><Tela /></div>
      </AppCtx.Provider>
    );
  }

  if (usuario.tipo === 'paciente') {
    return (
      <AppCtx.Provider value={ctx}>
        <div className="mobile">
          <header className="topo">
            <span className="marca">TELEMED<b>+</b></span>
            <button className="link" onClick={sair}>Sair</button>
          </header>
          <main className="conteudo"><Tela key={rota.tela + JSON.stringify(rota.params)} /></main>
          <nav className="nav-inferior">
            {MENUS.paciente.map(([t, rotulo, icone]) => (
              <button key={t} className={rota.tela === t ? 'ativo' : ''} onClick={() => ir(t)}>
                <span className="icone">{icone}</span>{rotulo}
              </button>
            ))}
          </nav>
        </div>
      </AppCtx.Provider>
    );
  }

  // Profissional e admin: layout de computador com menu lateral
  return (
    <AppCtx.Provider value={ctx}>
      <div className="desktop">
        <aside className="lateral">
          <span className="marca">TELEMED<b>+</b></span>
          <p className="perfil">{usuario.nome}<small>{usuario.tipo === 'admin' ? 'Administrador' : 'Profissional de saúde'}</small></p>
          {MENUS[usuario.tipo].map(([t, rotulo, icone]) => (
            <button key={t} className={rota.tela === t ? 'ativo' : ''} onClick={() => ir(t)}>
              <span className="icone">{icone}</span>{rotulo}
            </button>
          ))}
          <button className="sair" onClick={sair}>Sair</button>
        </aside>
        <main className="conteudo-desktop"><Tela key={rota.tela + JSON.stringify(rota.params)} /></main>
      </div>
    </AppCtx.Provider>
  );
}
