// Sala de espera / teleconsulta: verifica a cada 10 s se o profissional já abriu a sala
import { useEffect, useState } from 'react';
import { api, formatarData } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Cartao, Titulo } from '../../components/ui.jsx';

export default function SalaConsulta() {
  const { ir, params } = useApp();
  const a = params.agendamento;
  const [sala, setSala] = useState(null);

  useEffect(() => {
    let vivo = true;
    const checar = () =>
      api(`/consultas/sala/${a.agendamento_id}`).then((s) => vivo && setSala(s)).catch(() => {});
    checar();
    const t = setInterval(checar, 10000);
    return () => { vivo = false; clearInterval(t); };
  }, [a.agendamento_id]);

  return (
    <>
      <Titulo voltar={() => ir('consultas')}>Teleconsulta</Titulo>
      <Cartao>
        <strong>{a.profissional}</strong>
        <small>{a.especialidade} · {formatarData(a.data_hora)}</small>
      </Cartao>

      {sala?.sala_video && sala.status === 'em_andamento' ? (
        <>
          <div className="video">
            <iframe src={sala.sala_video} title="Teleconsulta" allow="camera; microphone; fullscreen; display-capture" />
          </div>
          <a className="botao secundario" href={sala.sala_video} target="_blank" rel="noreferrer">Abrir em outra janela</a>
        </>
      ) : (
        <div className="espera">
          <div className="pulso" />
          <h2>Aguardando o profissional</h2>
          <p>Você entra automaticamente assim que a consulta for iniciada. Enquanto isso:</p>
          <ul className="lista">
            <li>Procure um lugar silencioso e bem iluminado.</li>
            <li>Permita o uso da câmera e do microfone.</li>
            <li>Tenha em mãos seus exames e remédios em uso.</li>
          </ul>
          <Botao variante="secundario" onClick={() => ir('sinais')}>Registrar meus sinais vitais</Botao>
        </div>
      )}
    </>
  );
}
