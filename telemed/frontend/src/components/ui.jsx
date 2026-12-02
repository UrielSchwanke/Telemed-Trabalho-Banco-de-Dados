// Componentes reutilizáveis (equivalem aos componentes do Figma)
import { useEffect, useState } from 'react';

export function Botao({ variante = 'primario', carregando, children, ...props }) {
  return (
    <button className={`botao ${variante}`} disabled={carregando || props.disabled} {...props}>
      {carregando ? 'Aguarde…' : children}
    </button>
  );
}

export function Campo({ rotulo, as, children, ...props }) {
  return (
    <label className="campo">
      <span>{rotulo}</span>
      {as === 'select' ? (
        <select {...props}>{children}</select>
      ) : as === 'textarea' ? (
        <textarea rows={3} {...props} />
      ) : (
        <input {...props} />
      )}
    </label>
  );
}

export function Cartao({ children, className = '', ...props }) {
  return <div className={`cartao ${className}`} {...props}>{children}</div>;
}

export function Erro({ mensagem }) {
  if (!mensagem) return null;
  return <div className="alerta erro">{mensagem}</div>;
}

export function Sucesso({ mensagem }) {
  if (!mensagem) return null;
  return <div className="alerta sucesso">{mensagem}</div>;
}

export function Carregando() {
  return <div className="carregando"><span /><span /><span /></div>;
}

export function Vazio({ children }) {
  return <p className="vazio">{children}</p>;
}

const RISCO = {
  azul: 'Não urgente', verde: 'Pouco urgente', amarelo: 'Urgente',
  laranja: 'Muito urgente', vermelho: 'Emergência'
};
export function SeloRisco({ risco }) {
  if (!risco) return null;
  return <span className={`selo risco-${risco}`}>{RISCO[risco]}</span>;
}

const STATUS = {
  agendado: 'Agendada', confirmado: 'Confirmada', em_andamento: 'Em andamento',
  realizado: 'Realizada', cancelado: 'Cancelada', faltou: 'Faltou'
};
export function SeloStatus({ status }) {
  return <span className={`selo status-${status}`}>{STATUS[status] || status}</span>;
}

export function Titulo({ children, sub, voltar }) {
  return (
    <div className="titulo">
      {voltar && <button className="voltar" onClick={voltar} aria-label="Voltar">←</button>}
      <div>
        <h1>{children}</h1>
        {sub && <p>{sub}</p>}
      </div>
    </div>
  );
}

// Hook para carregar dados da API: const { dados, erro, carregando, recarregar } = useDados(() => api('/x'))
export function useDados(buscar, deps = []) {
  const [estado, setEstado] = useState({ dados: null, erro: '', carregando: true });
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    setEstado((e) => ({ ...e, carregando: true, erro: '' }));
    buscar()
      .then((dados) => vivo && setEstado({ dados, erro: '', carregando: false }))
      .catch((e) => vivo && setEstado({ dados: null, erro: e.message, carregando: false }));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, versao]);
  return { ...estado, recarregar: () => setVersao((v) => v + 1) };
}

// Gráfico de linha simples em SVG (sem biblioteca)
export function GraficoLinha({ pontos, unidade = '', faixa }) {
  if (!pontos || pontos.length < 2) return <Vazio>Ainda não há medições suficientes para o gráfico.</Vazio>;
  const L = 340, A = 150, m = { e: 34, d: 10, t: 10, b: 22 };
  const vals = pontos.map((p) => p.valor);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (faixa) { min = Math.min(min, faixa[0]); max = Math.max(max, faixa[1]); }
  if (max === min) { max += 1; min -= 1; }
  const x = (i) => m.e + (i / (pontos.length - 1)) * (L - m.e - m.d);
  const y = (v) => m.t + (1 - (v - min) / (max - min)) * (A - m.t - m.b);
  const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.valor).toFixed(1)}`).join(' ');
  const ticks = [min, (min + max) / 2, max];
  return (
    <svg viewBox={`0 0 ${L} ${A}`} className="grafico" role="img" aria-label="Gráfico das medições">
      {faixa && (
        <rect x={m.e} width={L - m.e - m.d} y={y(faixa[1])} height={y(faixa[0]) - y(faixa[1])} className="faixa-normal" />
      )}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={m.e} x2={L - m.d} y1={y(t)} y2={y(t)} className="grade" />
          <text x={m.e - 6} y={y(t) + 4} textAnchor="end" className="eixo">{Math.round(t)}</text>
        </g>
      ))}
      <path d={caminho} className="linha" />
      <circle cx={x(pontos.length - 1)} cy={y(vals[vals.length - 1])} r="4" className="ponto" />
      <text x={m.e} y={A - 4} className="eixo">{pontos[0].rotulo}</text>
      <text x={L - m.d} y={A - 4} textAnchor="end" className="eixo">{pontos[pontos.length - 1].rotulo} {unidade}</text>
    </svg>
  );
}

// Gráfico de barras horizontais simples
export function Barras({ itens, formato = (v) => v }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div className="barras">
      {itens.map((i) => (
        <div key={i.rotulo} className="barra-linha">
          <span className="barra-rotulo">{i.rotulo}</span>
          <span className="barra-trilho"><span className="barra" style={{ width: `${(i.valor / max) * 100}%` }} /></span>
          <span className="barra-valor">{formato(i.valor)}</span>
        </div>
      ))}
    </div>
  );
}

// Colunas verticais (série mensal)
export function Colunas({ itens }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div className="colunas">
      {itens.map((i) => (
        <div key={i.rotulo} className="coluna" title={`${i.rotulo}: ${i.valor.toLocaleString('pt-BR')}`}>
          <span className="coluna-barra" style={{ height: `${(i.valor / max) * 100}%` }} />
          <small>{i.rotulo}</small>
        </div>
      ))}
    </div>
  );
}
