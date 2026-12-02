import { useState } from 'react';
import { api, formatarData } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Cartao, Carregando, Erro, SeloStatus, Sucesso, Titulo, Vazio, useDados } from '../../components/ui.jsx';

function Avaliar({ consultaId, aoTerminar }) {
  const [nota, setNota] = useState(0);
  const [comentario, setComentario] = useState('');
  const [erro, setErro] = useState('');
  async function enviar() {
    try {
      await api(`/consultas/${consultaId}/avaliacao`, { method: 'POST', body: { nota, comentario } });
      aoTerminar();
    } catch (e) { setErro(e.message); }
  }
  return (
    <div className="avaliar">
      <div className="estrelas">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className={n <= nota ? 'cheia' : ''} onClick={() => setNota(n)} aria-label={`${n} estrelas`}>★</button>
        ))}
      </div>
      <textarea rows={2} placeholder="Conte como foi (opcional)" value={comentario} onChange={(e) => setComentario(e.target.value)} />
      <Erro mensagem={erro} />
      <Botao disabled={!nota} onClick={enviar}>Enviar avaliação</Botao>
    </div>
  );
}

export default function MinhasConsultas() {
  const { ir } = useApp();
  const [aba, setAba] = useState('proximas');
  const [avaliando, setAvaliando] = useState(null);
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const lista = useDados(() => api(aba === 'proximas' ? '/agendamentos/meus?futuros=1' : '/agendamentos/meus'), [aba]);

  const itens = (lista.dados || []).filter((a) =>
    aba === 'proximas'
      ? ['agendado', 'confirmado', 'em_andamento'].includes(a.status)
      : new Date(a.data_hora.replace(' ', 'T')) < new Date());

  async function cancelar(a) {
    if (!window.confirm(`Cancelar a consulta com ${a.profissional}?`)) return;
    setErro(''); setMsg('');
    try {
      await api(`/agendamentos/${a.agendamento_id}/cancelar`, { method: 'PATCH', body: { motivo: 'Cancelado pelo paciente no app' } });
      setMsg('Consulta cancelada.');
      lista.recarregar();
    } catch (e) { setErro(e.message); }
  }

  return (
    <>
      <Titulo>Minhas consultas</Titulo>
      <div className="abas">
        <button className={aba === 'proximas' ? 'ativa' : ''} onClick={() => setAba('proximas')}>Próximas</button>
        <button className={aba === 'anteriores' ? 'ativa' : ''} onClick={() => setAba('anteriores')}>Anteriores</button>
      </div>
      <Sucesso mensagem={msg} />
      <Erro mensagem={erro || lista.erro} />

      {lista.carregando ? <Carregando /> : itens.length === 0 ? (
        <Vazio>{aba === 'proximas' ? 'Você não tem consultas marcadas.' : 'Nenhuma consulta anterior.'}</Vazio>
      ) : itens.map((a) => (
        <Cartao key={a.agendamento_id} className="consulta">
          <div className="linha-entre">
            <strong>{a.profissional}</strong>
            <SeloStatus status={a.status} />
          </div>
          <small>{a.especialidade} · {a.modalidade === 'teleconsulta' ? 'Teleconsulta' : 'Presencial'}</small>
          <span className="data">{formatarData(a.data_hora)}</span>

          {aba === 'proximas' && (
            <div className="acoes">
              {a.modalidade === 'teleconsulta' && (
                <Botao variante={a.status === 'em_andamento' ? 'primario' : 'secundario'}
                       onClick={() => ir('sala', { agendamento: a })}>
                  {a.status === 'em_andamento' ? 'Entrar agora' : 'Sala de espera'}
                </Botao>
              )}
              {a.status !== 'em_andamento' && <Botao variante="texto" onClick={() => cancelar(a)}>Cancelar</Botao>}
            </div>
          )}

          {aba === 'anteriores' && a.status === 'realizado' && a.consulta_id && !Number(a.avaliada) && (
            avaliando === a.consulta_id
              ? <Avaliar consultaId={a.consulta_id} aoTerminar={() => { setAvaliando(null); setMsg('Obrigado pela avaliação!'); lista.recarregar(); }} />
              : <Botao variante="secundario" onClick={() => setAvaliando(a.consulta_id)}>Avaliar atendimento</Botao>
          )}
        </Cartao>
      ))}
    </>
  );
}
