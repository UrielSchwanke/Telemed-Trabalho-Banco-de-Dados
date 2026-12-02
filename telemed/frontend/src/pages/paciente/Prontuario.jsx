import { api, formatarData } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Cartao, Carregando, Erro, Titulo, Vazio, useDados } from '../../components/ui.jsx';

export const NOMES_SINAIS = {
  frequencia_cardiaca: ['Frequência cardíaca', 'bpm'],
  spo2: ['Saturação (SpO₂)', '%'],
  pressao_sistolica: ['Pressão sistólica', 'mmHg'],
  pressao_diastolica: ['Pressão diastólica', 'mmHg'],
  temperatura: ['Temperatura', '°C'],
  glicemia: ['Glicemia', 'mg/dL']
};

// Usado pelo paciente (próprio prontuário) e pelo profissional (prop pacienteId)
export function VisaoProntuario({ pacienteId }) {
  const p = useDados(() => api(`/consultas/prontuario/${pacienteId}`), [pacienteId]);
  if (p.carregando) return <Carregando />;
  if (p.erro) return <Erro mensagem={p.erro} />;
  const { paciente, ultimos_sinais, consultas } = p.dados;
  const idade = paciente.data_nascimento
    ? Math.floor((Date.now() - new Date(paciente.data_nascimento)) / 31557600000) : null;

  return (
    <>
      <Cartao className="ficha">
        <strong>{paciente.nome}</strong>
        <div className="ficha-grade">
          <span><small>Idade</small>{idade ?? '-'}</span>
          <span><small>Tipo sanguíneo</small>{paciente.tipo_sanguineo || '-'}</span>
          <span><small>Convênio</small>{paciente.convenio || '-'}</span>
          <span><small>Alergias</small>{paciente.alergias || 'Nenhuma informada'}</span>
        </div>
      </Cartao>

      {ultimos_sinais.length > 0 && (
        <>
          <h3 className="secao">Últimos sinais vitais</h3>
          <div className="grade-sinais">
            {ultimos_sinais.map((s) => (
              <Cartao key={s.tipo} className="sinal">
                <small>{NOMES_SINAIS[s.tipo][0]}</small>
                <strong>{Number(s.valor)}<em>{NOMES_SINAIS[s.tipo][1]}</em></strong>
                <small>{formatarData(s.data_hora, false)}</small>
              </Cartao>
            ))}
          </div>
        </>
      )}

      <h3 className="secao">Histórico de consultas</h3>
      {consultas.length === 0 ? <Vazio>Nenhuma consulta registrada.</Vazio> : consultas.map((c) => (
        <Cartao key={c.consulta_id} className="registro">
          <div className="linha-entre">
            <strong>{c.diagnostico || 'Consulta'}</strong>
            {c.cid10 && <span className="selo neutro">CID {c.cid10}</span>}
          </div>
          <small>{c.profissional} · {c.especialidade} · {formatarData(c.inicio, false)}</small>
          {c.conduta && <p>{c.conduta}</p>}
          <small className="contagem">{c.qtd_prescricoes} prescrição(ões) · {c.qtd_exames} exame(s)</small>
        </Cartao>
      ))}
    </>
  );
}

export default function Prontuario() {
  const { usuario, ir } = useApp();
  return (
    <>
      <Titulo voltar={() => ir('home')}>Meu prontuário</Titulo>
      <VisaoProntuario pacienteId={usuario.paciente_id} />
    </>
  );
}
