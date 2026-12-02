// Autoatendimento: triagem em 3 passos (sintomas → intensidade → resultado)
import { useState } from 'react';
import { api, moeda } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Campo, Cartao, Carregando, Erro, SeloRisco, Titulo, useDados } from '../../components/ui.jsx';

export default function Triagem() {
  const { ir } = useApp();
  const sintomas = useDados(() => api('/catalogo/sintomas'));
  const [passo, setPasso] = useState(1);
  const [escolhidos, setEscolhidos] = useState({});   // { sintoma_id: intensidade }
  const [queixa, setQueixa] = useState('');
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  const alternar = (id) => {
    const novo = { ...escolhidos };
    if (novo[id]) delete novo[id]; else novo[id] = 5;
    setEscolhidos(novo);
  };
  const nomeDo = (id) => sintomas.dados?.find((s) => s.id === Number(id))?.nome;

  async function enviar() {
    setErro('');
    setCarregando(true);
    try {
      const lista = Object.entries(escolhidos).map(([id, v]) => ({ sintoma_id: Number(id), intensidade: Number(v) }));
      setResultado(await api('/triagens', { method: 'POST', body: { queixa, sintomas: lista } }));
      setPasso(3);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <>
      <Titulo voltar={passo === 2 ? () => setPasso(1) : () => ir('home')} sub={`Passo ${passo} de 3`}>
        {passo === 1 ? 'O que você está sentindo?' : passo === 2 ? 'Qual a intensidade?' : 'Resultado da triagem'}
      </Titulo>
      <div className="progresso"><span style={{ width: `${(passo / 3) * 100}%` }} /></div>

      {passo === 1 && (
        <>
          {sintomas.carregando ? <Carregando /> : (
            <div className="chips">
              {sintomas.dados?.map((s) => (
                <button key={s.id} className={`chip grande ${escolhidos[s.id] ? 'marcado' : ''}`} onClick={() => alternar(s.id)}>
                  {s.nome}
                </button>
              ))}
            </div>
          )}
          <Erro mensagem={sintomas.erro} />
          <Campo rotulo="Quer contar mais? (opcional)" as="textarea" value={queixa}
                 onChange={(e) => setQueixa(e.target.value)} placeholder="Ex.: começou ontem à noite, piora ao deitar…" />
          <Botao disabled={!Object.keys(escolhidos).length} onClick={() => setPasso(2)}>
            Continuar ({Object.keys(escolhidos).length})
          </Botao>
        </>
      )}

      {passo === 2 && (
        <>
          {Object.entries(escolhidos).map(([id, v]) => (
            <Cartao key={id} className="intensidade">
              <div className="linha-entre"><strong>{nomeDo(id)}</strong><span className="nota-intensidade">{v}/10</span></div>
              <input type="range" min="1" max="10" value={v}
                     onChange={(e) => setEscolhidos({ ...escolhidos, [id]: Number(e.target.value) })} />
              <div className="linha-entre legenda"><small>Leve</small><small>Insuportável</small></div>
            </Cartao>
          ))}
          <Erro mensagem={erro} />
          <Botao onClick={enviar} carregando={carregando}>Ver resultado</Botao>
        </>
      )}

      {passo === 3 && resultado && (
        <>
          <Cartao className={`resultado risco-fundo-${resultado.classificacao_risco}`}>
            <SeloRisco risco={resultado.classificacao_risco} />
            <h2>{resultado.orientacao}</h2>
            {resultado.especialidade_sugerida && resultado.encaminhamento !== 'emergencia' && (
              <p>Especialidade indicada: <b>{resultado.especialidade_sugerida}</b></p>
            )}
          </Cartao>

          {resultado.encaminhamento === 'emergencia' && (
            <a className="botao perigo" href="tel:192">Ligar para o SAMU (192)</a>
          )}

          {resultado.profissionais_sugeridos?.length > 0 && (
            <>
              <h3 className="secao">Profissionais sugeridos</h3>
              {resultado.profissionais_sugeridos.map((p) => (
                <Cartao key={p.id} className="medico clicavel"
                        onClick={() => ir('agendar', { profissional: { ...p, especialidade: resultado.especialidade_sugerida },
                          triagem_id: resultado.id, modalidade: resultado.encaminhamento === 'presencial' ? 'presencial' : 'teleconsulta' })}>
                  <span className="avatar">{p.nome.replace(/^Dra?\. /, '')[0]}</span>
                  <div>
                    <strong>{p.nome}</strong>
                    <small>★ {Number(p.nota_media).toFixed(1)} · {moeda(p.valor_consulta)}</small>
                  </div>
                  <span className="seta">›</span>
                </Cartao>
              ))}
            </>
          )}

          {resultado.encaminhamento === 'autocuidado' && (
            <Cartao>
              <strong>Dicas de autocuidado</strong>
              <ul className="lista">
                <li>Beba bastante água e descanse.</li>
                <li>Observe a evolução dos sintomas nas próximas 48 horas.</li>
                <li>Se piorar ou surgir um sintoma novo, refaça a triagem.</li>
              </ul>
              <Botao variante="secundario" onClick={() => ir('agendar')}>Quero agendar mesmo assim</Botao>
            </Cartao>
          )}
        </>
      )}
    </>
  );
}
