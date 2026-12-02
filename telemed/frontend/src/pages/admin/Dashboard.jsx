// Painel de indicadores (BI sobre o "Big Data")
import { useState } from 'react';
import { api, moeda } from '../../api.js';
import { Barras, Cartao, Carregando, Colunas, Erro, Titulo, useDados } from '../../components/ui.jsx';

const SERVICOS = {
  agendamento: 'Agendamento', cancelamento: 'Cancelamento', reagendamento: 'Reagendamento', segunda_via: '2ª via',
  resultado_exame: 'Resultado de exame', triagem: 'Triagem', faq: 'Perguntas frequentes', chat: 'Chat'
};
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const num = (v) => Number(v || 0).toLocaleString('pt-BR');

function RelatorioMensal() {
  const hoje = new Date();
  const [ref, setRef] = useState({ ano: hoje.getFullYear(), mes: hoje.getMonth() === 0 ? 12 : hoje.getMonth() });
  const r = useDados(() => api(`/admin/relatorio/${ref.ano}/${ref.mes}`), [ref.ano, ref.mes]);
  return (
    <Cartao>
      <div className="linha-entre">
        <strong>Relatório mensal</strong>
        <span className="seletor">
          <select value={ref.mes} onChange={(e) => setRef({ ...ref, mes: Number(e.target.value) })}>
            {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
          </select>
          <select value={ref.ano} onChange={(e) => setRef({ ...ref, ano: Number(e.target.value) })}>
            {[2024, 2025, 2026, 2027].map((a) => <option key={a}>{a}</option>)}
          </select>
        </span>
      </div>
      {r.carregando ? <Carregando /> : r.erro ? <Erro mensagem={r.erro} /> : (
        <div className="relatorio">
          <div className="mini-kpis">
            <span><small>Agendamentos</small>{num(r.dados.resumo?.total)}</span>
            <span><small>Realizados</small>{num(r.dados.resumo?.realizados)}</span>
            <span><small>Teleconsultas</small>{num(r.dados.resumo?.teleconsultas)}</span>
            <span><small>Faturamento</small>{moeda(r.dados.faturamento.reduce((t, f) => t + Number(f.total), 0))}</span>
          </div>
          <small className="rotulo-secao">Triagens por classificação de risco</small>
          <div className="risco-faixa">
            {r.dados.triagens.map((t) => (
              <span key={t.classificacao_risco} className={`risco-${t.classificacao_risco}`} style={{ flex: Number(t.qtd) }}
                    title={`${t.classificacao_risco}: ${num(t.qtd)}`}>{num(t.qtd)}</span>
            ))}
          </div>
        </div>
      )}
    </Cartao>
  );
}

export default function Dashboard() {
  const d = useDados(() => api('/admin/dashboard'));
  if (d.carregando) return <><Titulo>Indicadores</Titulo><Carregando /></>;
  if (d.erro) return <><Titulo>Indicadores</Titulo><Erro mensagem={d.erro} /></>;
  const { totais, especialidades, mensal, autoatendimento, ranking } = d.dados;

  // Autoatendimento agregado por serviço
  const porServico = {};
  autoatendimento.forEach((a) => {
    const s = (porServico[a.servico] ||= { acessos: 0, resolvidos: 0 });
    s.acessos += Number(a.acessos);
    s.resolvidos += Number(a.acessos) * Number(a.pct_resolvido) / 100;
  });

  return (
    <>
      <Titulo sub="Visão geral da operação, calculada direto no banco">Indicadores</Titulo>

      <div className="kpis">
        {[['Pacientes', totais.pacientes], ['Profissionais', totais.profissionais], ['Agendamentos', totais.agendamentos],
          ['Consultas realizadas', totais.consultas], ['Triagens', totais.triagens]].map(([r, v]) => (
          <Cartao key={r} className="kpi"><small>{r}</small><strong>{num(v)}</strong></Cartao>
        ))}
      </div>

      <div className="grade-2">
        <Cartao>
          <strong>Agendamentos por mês</strong>
          <Colunas itens={mensal.map((m) => ({ rotulo: `${MESES[Number(m.mes.slice(5)) - 1]}/${m.mes.slice(2, 4)}`, valor: Number(m.total) }))} />
        </Cartao>
        <RelatorioMensal />
      </div>

      <div className="grade-2">
        <Cartao>
          <strong>Agendamentos por especialidade</strong>
          <Barras itens={especialidades.slice(0, 10).map((e) => ({ rotulo: e.especialidade, valor: Number(e.total_agendamentos) }))} formato={num} />
        </Cartao>
        <Cartao>
          <strong>Resolutividade do autoatendimento</strong>
          <small className="rotulo-secao">% resolvido sem atendente humano</small>
          <Barras
            itens={Object.entries(porServico).sort((a, b) => b[1].acessos - a[1].acessos)
              .map(([s, v]) => ({ rotulo: SERVICOS[s] || s, valor: Math.round((v.resolvidos / v.acessos) * 100) }))}
            formato={(v) => `${v}%`} />
        </Cartao>
      </div>

      <Cartao className="tabela-cartao">
        <strong>Desempenho por especialidade</strong>
        <table className="tabela">
          <thead><tr><th>Especialidade</th><th>Agendamentos</th><th>Realizados</th><th>Cancelados</th><th>Faltas</th><th>Absenteísmo</th><th>Teleconsulta</th></tr></thead>
          <tbody>
            {especialidades.map((e) => (
              <tr key={e.especialidade}>
                <td><strong>{e.especialidade}</strong></td>
                <td>{num(e.total_agendamentos)}</td><td>{num(e.realizados)}</td><td>{num(e.cancelados)}</td><td>{num(e.faltas)}</td>
                <td>{e.taxa_absenteismo_pct ?? 0}%</td><td>{e.pct_teleconsulta ?? 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>

      <Cartao className="tabela-cartao">
        <strong>Profissionais mais bem avaliados</strong>
        <table className="tabela">
          <thead><tr><th>#</th><th>Profissional</th><th>Especialidade</th><th>Nota</th><th>Avaliações</th><th>Valor</th></tr></thead>
          <tbody>
            {ranking.map((p, i) => (
              <tr key={p.id}>
                <td>{i + 1}</td><td><strong>{p.nome}</strong></td><td>{p.especialidade}</td>
                <td>★ {Number(p.nota_media).toFixed(2)}</td><td>{num(p.total_avaliacoes)}</td><td>{moeda(p.valor_consulta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Cartao>
    </>
  );
}
