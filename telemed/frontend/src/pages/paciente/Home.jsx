import { api, formatarData } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Cartao, SeloStatus, useDados } from '../../components/ui.jsx';

const ATALHOS = [
  ['triagem', 'Estou com sintomas', 'Triagem rápida e orientação', '✚', 'destaque'],
  ['agendar', 'Agendar consulta', 'Escolha o médico e o horário', '▦'],
  ['consultas', 'Minhas consultas', 'Próximas e anteriores', '◷'],
  ['sinais', 'Meus sinais vitais', 'Pressão, SpO₂, glicemia…', '♥'],
  ['prontuario', 'Prontuário', 'Receitas, exames e histórico', '☰'],
  ['ajuda', 'Autoatendimento', '2ª via, exames e dúvidas', '?']
];

export default function Home() {
  const { usuario, ir } = useApp();
  const proximas = useDados(() => api('/agendamentos/meus?futuros=1'));
  const proxima = proximas.dados?.find((a) => ['agendado', 'confirmado', 'em_andamento'].includes(a.status));
  const primeiroNome = usuario.nome.split(' ')[0];

  return (
    <>
      <div className="saudacao">
        <p>Olá,</p>
        <h1>{primeiroNome} 👋</h1>
      </div>

      {proxima && (
        <Cartao className="proxima" onClick={() => ir('consultas')}>
          <small>Próxima consulta</small>
          <strong>{proxima.profissional}</strong>
          <span>{proxima.especialidade} · {proxima.modalidade === 'teleconsulta' ? 'Teleconsulta' : 'Presencial'}</span>
          <div className="linha-entre">
            <span>{formatarData(proxima.data_hora)}</span>
            <SeloStatus status={proxima.status} />
          </div>
        </Cartao>
      )}

      <div className="grade-atalhos">
        {ATALHOS.map(([tela, titulo, sub, icone, extra]) => (
          <button key={tela} className={`atalho ${extra || ''}`} onClick={() => ir(tela)}>
            <span className="icone">{icone}</span>
            <strong>{titulo}</strong>
            <small>{sub}</small>
          </button>
        ))}
      </div>

      <p className="aviso-emergencia">Em caso de emergência, ligue <b>192 (SAMU)</b>.</p>
    </>
  );
}
