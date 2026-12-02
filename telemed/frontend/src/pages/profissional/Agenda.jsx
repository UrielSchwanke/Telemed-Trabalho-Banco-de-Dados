import { useState } from 'react';
import { api, hojeISO } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Cartao, Carregando, Erro, SeloRisco, SeloStatus, Titulo, Vazio, useDados } from '../../components/ui.jsx';

export default function Agenda() {
  const { usuario, ir } = useApp();
  const [dia, setDia] = useState(hojeISO());
  const agenda = useDados(() => api(`/agendamentos/meus?dia=${dia}`), [dia]);
  const itens = agenda.dados || [];
  const conta = (st) => itens.filter((a) => st.includes(a.status)).length;
  const mudarDia = (n) => {
    const d = new Date(`${dia}T12:00:00`);
    d.setDate(d.getDate() + n);
    setDia(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  };

  return (
    <>
      <Titulo sub={`Bom trabalho, ${usuario.nome}`}>Minha agenda</Titulo>

      <div className="barra-dia">
        <button className="botao secundario pequeno" onClick={() => mudarDia(-1)}>‹ Anterior</button>
        <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} />
        <button className="botao secundario pequeno" onClick={() => mudarDia(1)}>Próximo ›</button>
        <button className="botao texto pequeno" onClick={() => setDia(hojeISO())}>Hoje</button>
      </div>

      <div className="kpis">
        <Cartao className="kpi"><small>Pacientes no dia</small><strong>{conta(['agendado', 'confirmado', 'em_andamento', 'realizado', 'faltou'])}</strong></Cartao>
        <Cartao className="kpi"><small>A atender</small><strong>{conta(['agendado', 'confirmado', 'em_andamento'])}</strong></Cartao>
        <Cartao className="kpi"><small>Realizadas</small><strong>{conta(['realizado'])}</strong></Cartao>
        <Cartao className="kpi"><small>Canceladas / faltas</small><strong>{conta(['cancelado', 'faltou'])}</strong></Cartao>
      </div>

      <Erro mensagem={agenda.erro} />
      {agenda.carregando ? <Carregando /> : itens.length === 0 ? <Vazio>Nenhum paciente neste dia.</Vazio> : (
        <Cartao className="tabela-cartao">
          <table className="tabela">
            <thead>
              <tr><th>Horário</th><th>Paciente</th><th>Triagem</th><th>Modalidade</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {itens.map((a) => (
                <tr key={a.agendamento_id}>
                  <td className="hora">{a.data_hora.slice(11, 16)}</td>
                  <td><strong>{a.paciente}</strong>{a.queixa_principal && <small>“{a.queixa_principal}”</small>}</td>
                  <td>{a.classificacao_risco ? <SeloRisco risco={a.classificacao_risco} /> : <small>—</small>}</td>
                  <td>{a.modalidade === 'teleconsulta' ? 'Teleconsulta' : 'Presencial'}</td>
                  <td><SeloStatus status={a.status} /></td>
                  <td className="direita">
                    {['agendado', 'confirmado'].includes(a.status) && (
                      <Botao className="botao primario pequeno" onClick={() => ir('atendimento', { agendamento: a })}>Iniciar</Botao>
                    )}
                    {a.status === 'em_andamento' && (
                      <Botao className="botao primario pequeno" onClick={() => ir('atendimento', { agendamento: a })}>Continuar</Botao>
                    )}
                    {a.status === 'realizado' && (
                      <Botao className="botao texto pequeno" onClick={() => ir('atendimento', { agendamento: a, somenteLeitura: true })}>Prontuário</Botao>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Cartao>
      )}
    </>
  );
}
