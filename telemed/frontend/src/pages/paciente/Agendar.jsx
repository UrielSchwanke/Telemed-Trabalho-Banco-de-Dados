// Agendamento: especialidade → profissional → dia e horário → confirmação
import { useState } from 'react';
import { api, formatarData, hojeISO, moeda } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Campo, Cartao, Carregando, Erro, Titulo, Vazio, useDados } from '../../components/ui.jsx';

function proximosDiasUteis(qtd) {
  const dias = [];
  for (let i = 1; dias.length < qtd; i++) {
    const iso = hojeISO(i);
    const dow = new Date(`${iso}T12:00:00`).getDay();
    if (dow !== 0 && dow !== 6) dias.push(iso);
  }
  return dias;
}

export default function Agendar() {
  const { ir, params } = useApp();
  const [passo, setPasso] = useState(params.profissional ? 3 : 1);
  const [especialidade, setEspecialidade] = useState(null);
  const [profissional, setProfissional] = useState(params.profissional || null);
  const [dia, setDia] = useState(proximosDiasUteis(1)[0]);
  const [hora, setHora] = useState('');
  const [modalidade, setModalidade] = useState(params.modalidade || 'teleconsulta');
  const [pagamento, setPagamento] = useState('pix');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [feito, setFeito] = useState(null);

  const especialidades = useDados(() => api('/catalogo/especialidades'));
  const profissionais = useDados(
    () => (especialidade ? api(`/catalogo/profissionais?especialidade_id=${especialidade.id}`) : Promise.resolve([])),
    [especialidade?.id]);
  const horarios = useDados(
    () => (profissional ? api(`/catalogo/profissionais/${profissional.id}/horarios?data=${dia}`) : Promise.resolve(null)),
    [profissional?.id, dia]);

  async function confirmar() {
    setErro('');
    setCarregando(true);
    try {
      const r = await api('/agendamentos', {
        method: 'POST',
        body: {
          profissional_id: profissional.id, data_hora: `${dia} ${hora}:00`, modalidade,
          triagem_id: params.triagem_id || null, metodo_pagamento: pagamento,
          canal: params.triagem_id ? 'autoatendimento' : 'app'
        }
      });
      setFeito(r);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }

  if (feito) {
    return (
      <div className="confirmado">
        <span className="check-grande">✓</span>
        <h1>Consulta agendada!</h1>
        <Cartao>
          <strong>{feito.profissional}</strong>
          <span>{feito.especialidade}</span>
          <span>{formatarData(feito.data_hora)}</span>
          <span>{feito.modalidade === 'teleconsulta' ? 'Teleconsulta pelo app' : 'Presencial'}</span>
        </Cartao>
        <Botao onClick={() => ir('consultas')}>Ver minhas consultas</Botao>
        <Botao variante="secundario" onClick={() => ir('home')}>Voltar ao início</Botao>
      </div>
    );
  }

  const voltar = () => (passo === 1 || (passo === 3 && params.profissional) ? ir('home') : setPasso(passo - 1));

  return (
    <>
      <Titulo voltar={voltar} sub={`Passo ${passo} de 4`}>
        {['Escolha a especialidade', 'Escolha o profissional', 'Escolha o horário', 'Confirme o agendamento'][passo - 1]}
      </Titulo>
      <div className="progresso"><span style={{ width: `${(passo / 4) * 100}%` }} /></div>

      {passo === 1 && (
        especialidades.carregando ? <Carregando /> : (
          <div className="lista-cartoes">
            {especialidades.dados?.map((e) => (
              <Cartao key={e.id} className="clicavel" onClick={() => { setEspecialidade(e); setPasso(2); }}>
                <strong>{e.nome}</strong><small>{e.descricao}</small>
              </Cartao>
            ))}
          </div>
        )
      )}

      {passo === 2 && (
        profissionais.carregando ? <Carregando /> : profissionais.dados?.length ? (
          <div className="lista-cartoes">
            {profissionais.dados.map((p) => (
              <Cartao key={p.id} className="medico clicavel" onClick={() => { setProfissional(p); setHora(''); setPasso(3); }}>
                <span className="avatar">{p.nome.replace(/^Dra?\. /, '')[0]}</span>
                <div>
                  <strong>{p.nome}</strong>
                  <small>{p.conselho} {p.numero_registro}/{p.uf_registro}</small>
                  <small>★ {Number(p.nota_media).toFixed(1)} ({p.total_avaliacoes}) · {moeda(p.valor_consulta)}</small>
                </div>
                <span className="seta">›</span>
              </Cartao>
            ))}
          </div>
        ) : <Vazio>Nenhum profissional disponível nesta especialidade.</Vazio>
      )}

      {passo === 3 && profissional && (
        <>
          <Cartao className="medico">
            <span className="avatar">{profissional.nome.replace(/^Dra?\. /, '')[0]}</span>
            <div><strong>{profissional.nome}</strong><small>{profissional.especialidade}</small></div>
          </Cartao>
          <h3 className="secao">Dia</h3>
          <div className="dias">
            {proximosDiasUteis(10).map((d) => {
              const dt = new Date(`${d}T12:00:00`);
              return (
                <button key={d} className={`dia ${d === dia ? 'marcado' : ''}`} onClick={() => { setDia(d); setHora(''); }}>
                  <small>{dt.toLocaleDateString('pt-BR', { weekday: 'short' })}</small>
                  <strong>{dt.getDate()}</strong>
                  <small>{dt.toLocaleDateString('pt-BR', { month: 'short' })}</small>
                </button>
              );
            })}
          </div>
          <h3 className="secao">Horários livres</h3>
          {horarios.carregando ? <Carregando /> : horarios.dados?.horarios_livres?.length ? (
            <div className="horarios">
              {horarios.dados.horarios_livres.map((h) => (
                <button key={h} className={`chip ${h === hora ? 'marcado' : ''}`} onClick={() => setHora(h)}>{h}</button>
              ))}
            </div>
          ) : <Vazio>Sem horários neste dia. Tente outra data.</Vazio>}
          <Erro mensagem={horarios.erro} />
          <Botao disabled={!hora} onClick={() => setPasso(4)}>Continuar</Botao>
        </>
      )}

      {passo === 4 && (
        <>
          <Cartao className="resumo">
            <div className="linha-entre"><span>Profissional</span><strong>{profissional.nome}</strong></div>
            <div className="linha-entre"><span>Data</span><strong>{formatarData(`${dia} ${hora}:00`)}</strong></div>
            {profissional.valor_consulta != null && (
              <div className="linha-entre"><span>Valor</span><strong>{pagamento === 'convenio' ? 'Coberto pelo convênio' : moeda(profissional.valor_consulta)}</strong></div>
            )}
          </Cartao>
          <Campo rotulo="Modalidade" as="select" value={modalidade} onChange={(e) => setModalidade(e.target.value)}>
            <option value="teleconsulta">Teleconsulta (vídeo pelo app)</option>
            <option value="presencial">Presencial</option>
          </Campo>
          <Campo rotulo="Pagamento" as="select" value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
            <option value="pix">Pix</option>
            <option value="cartao">Cartão de crédito</option>
            <option value="boleto">Boleto</option>
            <option value="convenio">Convênio</option>
          </Campo>
          <Erro mensagem={erro} />
          <Botao onClick={confirmar} carregando={carregando}>Confirmar agendamento</Botao>
        </>
      )}
    </>
  );
}
