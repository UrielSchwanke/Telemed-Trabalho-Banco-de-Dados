// Central de autoatendimento: serviços sem atendente (cada uso é registrado no banco)
import { useState } from 'react';
import { api, formatarData } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Cartao, Carregando, Titulo, Vazio, useDados } from '../../components/ui.jsx';

const FAQ = [
  ['Como funciona a teleconsulta?', 'No horário marcado, abra "Minhas consultas" e toque em "Sala de espera". Quando o profissional iniciar, o vídeo abre sozinho.'],
  ['Posso cancelar uma consulta?', 'Sim. Em "Minhas consultas", toque em "Cancelar". Se o pagamento já foi feito, o estorno é automático.'],
  ['A receita digital vale na farmácia?', 'Sim. A prescrição fica no seu prontuário, com os dados do profissional e do conselho de classe.'],
  ['Meus dados estão protegidos?', 'Sim. Seguimos a LGPD: só os profissionais que te atendem acessam seu prontuário e todo acesso fica registrado.'],
  ['O que a cor da triagem significa?', 'Azul e verde: sem urgência. Amarelo: atendimento em até 24 h. Laranja: atendimento presencial logo. Vermelho: emergência.']
];

function Exames() {
  const exames = useDados(() => api('/autoatendimentos/exames'));
  if (exames.carregando) return <Carregando />;
  if (!exames.dados?.length) return <Vazio>Você não tem exames solicitados.</Vazio>;
  return exames.dados.map((e) => (
    <div key={e.id} className="linha-entre item-lista">
      <span>{e.exame}<small>{formatarData(e.data_consulta, false)}</small></span>
      <span className={`selo ${e.status === 'resultado_disponivel' ? 'status-realizado' : 'neutro'}`}>
        {e.status === 'resultado_disponivel' ? 'Resultado pronto' : 'Solicitado'}
      </span>
    </div>
  ));
}

export default function Ajuda() {
  const { ir } = useApp();
  const [aberto, setAberto] = useState(null);
  const registrar = (servico) => api('/autoatendimentos', { method: 'POST', body: { servico } }).catch(() => {});

  const abrir = (chave, servico) => {
    setAberto(aberto === chave ? null : chave);
    if (aberto !== chave && servico) registrar(servico);
  };

  return (
    <>
      <Titulo sub="Resolva sem esperar um atendente">Autoatendimento</Titulo>

      <div className="grade-atalhos">
        <button className="atalho" onClick={() => ir('triagem')}><span className="icone">✚</span><strong>Triagem</strong><small>Avaliar sintomas</small></button>
        <button className="atalho" onClick={() => ir('agendar')}><span className="icone">▦</span><strong>Agendar</strong><small>Nova consulta</small></button>
        <button className="atalho" onClick={() => abrir('exames', 'resultado_exame')}><span className="icone">⎘</span><strong>Exames</strong><small>Ver resultados</small></button>
        <button className="atalho" onClick={() => { registrar('segunda_via'); ir('prontuario'); }}><span className="icone">⎙</span><strong>2ª via</strong><small>Receitas e atestados</small></button>
      </div>

      {aberto === 'exames' && <Cartao><strong>Meus exames</strong><Exames /></Cartao>}

      <h3 className="secao">Perguntas frequentes</h3>
      {FAQ.map(([p, r], i) => (
        <Cartao key={p} className="faq clicavel" onClick={() => abrir(`faq${i}`, 'faq')}>
          <div className="linha-entre"><strong>{p}</strong><span>{aberto === `faq${i}` ? '−' : '+'}</span></div>
          {aberto === `faq${i}` && <p>{r}</p>}
        </Cartao>
      ))}

      <Cartao className="contato">
        <strong>Não encontrou o que precisava?</strong>
        <small>Fale com a nossa equipe pelo WhatsApp (19) 99999-0000, de segunda a sexta, das 8h às 18h.</small>
      </Cartao>
    </>
  );
}
