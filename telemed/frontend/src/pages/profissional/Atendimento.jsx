// Atendimento: abre a sala de vídeo, mostra o prontuário e registra a consulta
import { useEffect, useState } from 'react';
import { api, formatarData } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Campo, Cartao, Carregando, Erro, SeloRisco, Sucesso, Titulo } from '../../components/ui.jsx';
import { VisaoProntuario } from '../paciente/Prontuario.jsx';

const RECEITA_VAZIA = { medicamento: '', dosagem: '', posologia: '', duracao_dias: '' };

export default function Atendimento() {
  const { ir, params } = useApp();
  const a = params.agendamento;
  const [consulta, setConsulta] = useState(a.consulta_id ? { id: a.consulta_id, sala_video: a.sala_video } : null);
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [f, setF] = useState({ anamnese: '', diagnostico: '', cid10: '', conduta: '' });
  const [receitas, setReceitas] = useState([]);
  const [exames, setExames] = useState('');

  // Ao abrir, inicia a consulta (cria a sala) se ainda não foi iniciada
  useEffect(() => {
    if (consulta || params.somenteLeitura) return;
    api(`/consultas/iniciar/${a.agendamento_id}`, { method: 'POST' })
      .then(setConsulta)
      .catch((e) => setErro(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mudar = (c) => (e) => setF({ ...f, [c]: e.target.value });
  const mudarReceita = (i, c) => (e) => setReceitas(receitas.map((r, j) => (j === i ? { ...r, [c]: e.target.value } : r)));

  async function finalizar() {
    setErro('');
    setSalvando(true);
    try {
      await api(`/consultas/${consulta.id}/finalizar`, {
        method: 'PATCH',
        body: {
          ...f,
          prescricoes: receitas.filter((r) => r.medicamento.trim())
            .map((r) => ({ ...r, duracao_dias: r.duracao_dias ? Number(r.duracao_dias) : null })),
          exames: exames.split('\n').map((x) => x.trim()).filter(Boolean)
        }
      });
      setMsg('Consulta finalizada e prontuário salvo.');
      setTimeout(() => ir('agenda'), 1200);
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <Titulo voltar={() => ir('agenda')} sub={`${formatarData(a.data_hora)} · ${a.modalidade === 'teleconsulta' ? 'Teleconsulta' : 'Presencial'}`}>
        {a.paciente}
      </Titulo>
      {a.classificacao_risco && (
        <p className="triagem-linha">Triagem: <SeloRisco risco={a.classificacao_risco} /> {a.queixa_principal && `“${a.queixa_principal}”`}</p>
      )}

      <div className="atendimento">
        <section>
          {!params.somenteLeitura && a.modalidade === 'teleconsulta' && (
            <Cartao>
              <strong>Sala de vídeo</strong>
              {consulta?.sala_video ? (
                <>
                  <div className="video"><iframe src={consulta.sala_video} title="Teleconsulta" allow="camera; microphone; fullscreen; display-capture" /></div>
                  <a href={consulta.sala_video} target="_blank" rel="noreferrer">Abrir em outra janela ↗</a>
                </>
              ) : !erro && <Carregando />}
            </Cartao>
          )}
          <h3 className="secao">Prontuário do paciente</h3>
          <VisaoProntuario pacienteId={a.paciente_id} />
        </section>

        {!params.somenteLeitura && (
          <section>
            <Cartao className="formulario">
              <strong>Registro da consulta</strong>
              <Campo rotulo="Anamnese" as="textarea" value={f.anamnese} onChange={mudar('anamnese')} />
              <div className="duas">
                <Campo rotulo="Diagnóstico" value={f.diagnostico} onChange={mudar('diagnostico')} />
                <Campo rotulo="CID-10" value={f.cid10} onChange={mudar('cid10')} maxLength={6} placeholder="J02.9" />
              </div>
              <Campo rotulo="Conduta" as="textarea" value={f.conduta} onChange={mudar('conduta')} />

              <div className="linha-entre"><strong>Prescrição</strong>
                <button className="botao texto pequeno" onClick={() => setReceitas([...receitas, { ...RECEITA_VAZIA }])}>+ Medicamento</button>
              </div>
              {receitas.map((r, i) => (
                <div key={i} className="receita">
                  <input placeholder="Medicamento" value={r.medicamento} onChange={mudarReceita(i, 'medicamento')} />
                  <input placeholder="Dose" value={r.dosagem} onChange={mudarReceita(i, 'dosagem')} />
                  <input placeholder="Posologia" value={r.posologia} onChange={mudarReceita(i, 'posologia')} />
                  <input placeholder="Dias" value={r.duracao_dias} onChange={mudarReceita(i, 'duracao_dias')} inputMode="numeric" />
                  <button className="remover" onClick={() => setReceitas(receitas.filter((_, j) => j !== i))} aria-label="Remover">×</button>
                </div>
              ))}

              <Campo rotulo="Exames solicitados (um por linha)" as="textarea" value={exames} onChange={(e) => setExames(e.target.value)} />
              <Erro mensagem={erro} />
              <Sucesso mensagem={msg} />
              <Botao onClick={finalizar} carregando={salvando} disabled={!consulta}>Finalizar consulta</Botao>
            </Cartao>
          </section>
        )}
      </div>
    </>
  );
}
