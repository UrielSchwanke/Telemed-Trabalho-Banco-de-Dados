import { useState } from 'react';
import { api, salvarSessao } from '../../api.js';
import { useApp } from '../../App.jsx';
import { Botao, Campo, Erro, Titulo, useDados } from '../../components/ui.jsx';

export default function Cadastro() {
  const { ir, entrar } = useApp();
  const convenios = useDados(() => api('/auth/convenios'));
  const [f, setF] = useState({
    nome: '', email: '', senha: '', cpf: '', telefone: '', data_nascimento: '',
    sexo: 'F', convenio_id: 1, cidade: '', uf: 'SP', aceite_lgpd: false
  });
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const mudar = (campo) => (e) => setF({ ...f, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function enviar(e) {
    e.preventDefault();
    setErro('');
    setCarregando(true);
    try {
      await api('/auth/cadastro', { method: 'POST', body: { ...f, convenio_id: Number(f.convenio_id) } });
      const r = await api('/auth/login', { method: 'POST', body: { email: f.email, senha: f.senha } });
      salvarSessao(r.token, r.usuario);
      entrar(r.usuario);
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="auth-caixa larga">
      <Titulo voltar={() => ir('login')} sub="Leva menos de 1 minuto">Criar conta</Titulo>
      <form onSubmit={enviar} className="formulario">
        <Campo rotulo="Nome completo" value={f.nome} onChange={mudar('nome')} required />
        <div className="duas">
          <Campo rotulo="CPF (só números)" value={f.cpf} onChange={mudar('cpf')} inputMode="numeric" maxLength={14} required />
          <Campo rotulo="Nascimento" type="date" value={f.data_nascimento} onChange={mudar('data_nascimento')} />
        </div>
        <div className="duas">
          <Campo rotulo="Celular" value={f.telefone} onChange={mudar('telefone')} inputMode="tel" />
          <Campo rotulo="Sexo" as="select" value={f.sexo} onChange={mudar('sexo')}>
            <option value="F">Feminino</option><option value="M">Masculino</option><option value="O">Outro</option>
          </Campo>
        </div>
        <Campo rotulo="Convênio" as="select" value={f.convenio_id} onChange={mudar('convenio_id')}>
          {(convenios.dados || [{ id: 1, nome: 'Particular' }]).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Campo>
        <div className="duas">
          <Campo rotulo="Cidade" value={f.cidade} onChange={mudar('cidade')} />
          <Campo rotulo="UF" value={f.uf} onChange={mudar('uf')} maxLength={2} />
        </div>
        <Campo rotulo="E-mail" type="email" value={f.email} onChange={mudar('email')} required />
        <Campo rotulo="Senha (mínimo 6 caracteres)" type="password" value={f.senha} onChange={mudar('senha')} minLength={6} required />
        <label className="check">
          <input type="checkbox" checked={f.aceite_lgpd} onChange={mudar('aceite_lgpd')} />
          <span>Li e aceito os Termos de Uso e a Política de Privacidade. Autorizo o uso dos meus dados de saúde para o atendimento, conforme a LGPD.</span>
        </label>
        <Erro mensagem={erro} />
        <Botao type="submit" carregando={carregando} disabled={!f.aceite_lgpd}>Criar conta</Botao>
      </form>
    </div>
  );
}
