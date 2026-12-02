// Trilha de auditoria (LGPD)
import { useState } from 'react';
import { api, formatarData } from '../../api.js';
import { Botao, Cartao, Carregando, Erro, Titulo, Vazio, useDados } from '../../components/ui.jsx';

export default function Auditoria() {
  const [filtro, setFiltro] = useState('');
  const [aplicado, setAplicado] = useState('');
  const logs = useDados(() => api(`/admin/auditoria${aplicado ? `?usuario_id=${aplicado}` : ''}`), [aplicado]);

  return (
    <>
      <Titulo sub="Quem acessou ou alterou dados, e quando (LGPD)">Auditoria</Titulo>
      <form className="barra-dia" onSubmit={(e) => { e.preventDefault(); setAplicado(filtro.trim()); }}>
        <input placeholder="Filtrar por ID do usuário" value={filtro} onChange={(e) => setFiltro(e.target.value)} inputMode="numeric" />
        <Botao className="botao secundario pequeno" type="submit">Filtrar</Botao>
        {aplicado && <button type="button" className="botao texto pequeno" onClick={() => { setFiltro(''); setAplicado(''); }}>Limpar</button>}
      </form>
      <Erro mensagem={logs.erro} />
      {logs.carregando ? <Carregando /> : !logs.dados?.length ? <Vazio>Nenhum registro.</Vazio> : (
        <Cartao className="tabela-cartao">
          <table className="tabela">
            <thead><tr><th>Data</th><th>Usuário</th><th>Ação</th><th>Tabela</th><th>Registro</th><th>Detalhes</th><th>IP</th></tr></thead>
            <tbody>
              {logs.dados.map((l) => (
                <tr key={`${l.id}-${l.data_hora}`}>
                  <td>{formatarData(l.data_hora)}</td><td>{l.usuario_id ?? '—'}</td>
                  <td><span className={`selo ${l.acao.includes('FALHA') ? 'status-cancelado' : 'neutro'}`}>{l.acao}</span></td>
                  <td>{l.tabela || '—'}</td><td>{l.registro_id ?? '—'}</td><td>{l.detalhes || '—'}</td><td><code>{l.ip || '—'}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Cartao>
      )}
    </>
  );
}
