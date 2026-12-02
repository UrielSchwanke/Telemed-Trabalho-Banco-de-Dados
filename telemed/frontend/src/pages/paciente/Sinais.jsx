// Sinais vitais: registrar medição e ver gráfico
import { useState } from 'react';
import { api } from '../../api.js';
import { Botao, Campo, Cartao, Carregando, Erro, GraficoLinha, Sucesso, Titulo, useDados } from '../../components/ui.jsx';
import { NOMES_SINAIS } from './Prontuario.jsx';

const FAIXA_NORMAL = {
  frequencia_cardiaca: [60, 100], spo2: [95, 100], pressao_sistolica: [90, 120],
  pressao_diastolica: [60, 80], temperatura: [36, 37.5], glicemia: [70, 99]
};

export default function Sinais() {
  const [tipo, setTipo] = useState('spo2');
  const [dias, setDias] = useState(365);
  const [valor, setValor] = useState('');
  const [erro, setErro] = useState('');
  const [msg, setMsg] = useState('');
  const serie = useDados(() => api(`/sinais?tipo=${tipo}&dias=${dias}`), [tipo, dias]);

  async function registrar(e) {
    e.preventDefault();
    setErro(''); setMsg('');
    try {
      const r = await api('/sinais', { method: 'POST', body: { tipo, valor: Number(valor.replace(',', '.')), origem: 'manual' } });
      setMsg(r.alertas?.length ? `Atenção: ${r.alertas.join(' ')}` : 'Medição registrada!');
      setValor('');
      serie.recarregar();
    } catch (err) { setErro(err.message); }
  }

  const pontos = (serie.dados || []).map((s) => ({
    valor: Number(s.valor),
    rotulo: new Date(s.data_hora.replace(' ', 'T')).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  }));
  const ultimo = pontos[pontos.length - 1];
  const media = pontos.length ? pontos.reduce((t, p) => t + p.valor, 0) / pontos.length : null;
  const [nome, unidade] = NOMES_SINAIS[tipo];

  return (
    <>
      <Titulo sub="Digite uma medição ou envie pelo seu dispositivo">Meus sinais vitais</Titulo>
      <div className="chips rolagem">
        {Object.entries(NOMES_SINAIS).map(([t, [n]]) => (
          <button key={t} className={`chip ${t === tipo ? 'marcado' : ''}`} onClick={() => setTipo(t)}>{n}</button>
        ))}
      </div>

      <Cartao>
        <div className="linha-entre">
          <div>
            <small>Última medição</small>
            <div className="valor-grande">{ultimo ? ultimo.valor : '-'}<em>{unidade}</em></div>
          </div>
          <div className="direita">
            <small>Média ({dias} dias)</small>
            <div className="valor-medio">{media ? media.toFixed(1) : '-'}</div>
          </div>
        </div>
        {serie.carregando ? <Carregando /> : <GraficoLinha pontos={pontos} unidade={unidade} faixa={FAIXA_NORMAL[tipo]} />}
        <small className="legenda-faixa">Faixa sombreada = valores de referência</small>
        <div className="abas pequenas">
          {[7, 30, 90, 365].map((d) => (
            <button key={d} className={d === dias ? 'ativa' : ''} onClick={() => setDias(d)}>{d === 365 ? '1 ano' : `${d} dias`}</button>
          ))}
        </div>
      </Cartao>

      <form onSubmit={registrar} className="formulario">
        <Campo rotulo={`Nova medição de ${nome.toLowerCase()} (${unidade})`} value={valor}
               onChange={(e) => setValor(e.target.value)} inputMode="decimal" required />
        <Erro mensagem={erro || serie.erro} />
        <Sucesso mensagem={msg} />
        <Botao type="submit">Registrar</Botao>
      </form>
    </>
  );
}
