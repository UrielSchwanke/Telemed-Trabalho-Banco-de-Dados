# TELEMED+ · App de Telemedicina e Autoatendimento

Projeto completo em 4 camadas (todas incluídas aqui, menos o arquivo do Figma):

```
Figma (telas)  →  Front-end (app)  →  Back-end (API Node.js)  →  MySQL ("Big Data")
```

```
telemed/
├── database/
│   ├── 01_schema.sql              ← cria o banco, 18 tabelas, índices e partições
│   ├── 02_logica.sql              ← 7 views, 4 triggers, 6 stored procedures
│   ├── 03_gerar_big_data.sql      ← gera ~6 milhões de linhas sintéticas
│   └── 04_consultas_analiticas.sql← consultas de BI + testes das regras
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── teste_api.http             ← todas as chamadas prontas para testar
│   └── src/
│       ├── server.js
│       ├── db.js
│       ├── middleware/auth.js
│       └── routes/ (auth, catalogo, triagens, agendamentos, consultas, sinais, autoatendimento, admin)
└── frontend/                      ← app React (Vite) ligado à API
    ├── package.json
    ├── index.html
    └── src/
        ├── App.jsx                ← sessão, navegação e layout por perfil
        ├── api.js                 ← todas as chamadas à API
        ├── styles.css             ← design system (cores, tipografia, componentes)
        ├── components/ui.jsx      ← botões, campos, selos de risco, gráficos
        └── pages/
            ├── auth/          Login, Cadastro
            ├── paciente/      Home, Triagem, Agendar, MinhasConsultas, SalaConsulta, Prontuario, Sinais, Ajuda
            ├── profissional/  Agenda, Atendimento
            └── admin/         Dashboard, Auditoria
```

### Para rodar tudo (resumo)
1. MySQL: rode os 4 arquivos da pasta `database/` no Workbench (seção 1).
2. Terminal 1: `cd backend` → `npm install` → configure o `.env` → `npm start`
3. Terminal 2: `cd frontend` → `npm install` → `npm run dev`
4. Abra **http://localhost:5173** e use os botões de acesso de demonstração da tela de login.

---

## 1. Banco de dados (MySQL 8)

### Como rodar
1. Instale o **MySQL Server 8** e o **MySQL Workbench**.
2. No Workbench: **Edit → Preferences → SQL Editor → DBMS connection read timeout = 3600** (a geração em massa demora alguns minutos).
3. Abra e execute (ícone do raio ⚡) nesta ordem:
   1. `01_schema.sql`
   2. `02_logica.sql`
   3. `03_gerar_big_data.sql`
   4. `04_consultas_analiticas.sql` (rode as consultas uma a uma para mostrar os resultados)

> Para um teste rápido, no final do arquivo 03 comente a chamada grande e descomente a pequena.
> Para recomeçar do zero, basta rodar o 01 de novo (ele apaga e recria o banco).

### Modelo Entidade-Relacionamento

```mermaid
erDiagram
    USUARIOS ||--o| PACIENTES : "é"
    USUARIOS ||--o| PROFISSIONAIS : "é"
    CONVENIOS ||--o{ PACIENTES : cobre
    ESPECIALIDADES ||--o{ PROFISSIONAIS : possui
    PROFISSIONAIS ||--o{ DISPONIBILIDADES : define
    PACIENTES ||--o{ TRIAGENS : faz
    TRIAGENS ||--o{ TRIAGEM_SINTOMAS : contem
    SINTOMAS ||--o{ TRIAGEM_SINTOMAS : aparece
    ESPECIALIDADES ||--o{ SINTOMAS : sugerida
    PACIENTES ||--o{ AGENDAMENTOS : marca
    PROFISSIONAIS ||--o{ AGENDAMENTOS : atende
    TRIAGENS |o--o{ AGENDAMENTOS : origina
    AGENDAMENTOS ||--o| CONSULTAS : vira
    AGENDAMENTOS ||--|| PAGAMENTOS : gera
    CONSULTAS ||--o{ PRESCRICOES : tem
    CONSULTAS ||--o{ EXAMES_SOLICITADOS : pede
    CONSULTAS ||--o| AVALIACOES : recebe
    USUARIOS ||--o{ AUTOATENDIMENTOS : usa
    PACIENTES ||--o{ SINAIS_VITAIS : registra
    USUARIOS ||--o{ LOGS_AUDITORIA : gera
```

(O GitHub e o VS Code desenham esse diagrama automaticamente. No Workbench você também pode gerar o DER visual em **Database → Reverse Engineer**.)

### Tabelas

| Grupo | Tabelas | Para quê |
|---|---|---|
| Cadastro | `usuarios`, `pacientes`, `profissionais`, `especialidades`, `convenios`, `disponibilidades` | Login, perfis e grade de horários |
| Autoatendimento | `sintomas`, `triagens`, `triagem_sintomas`, `autoatendimentos` | Triagem com classificação de risco (cores tipo Manchester) e registro de cada serviço usado sem atendente |
| Telemedicina | `agendamentos`, `consultas`, `prescricoes`, `exames_solicitados`, `pagamentos`, `avaliacoes` | Agenda, sala de vídeo, prontuário eletrônico, receita, exames, pagamento e nota |
| Big Data | `sinais_vitais`, `logs_auditoria` | Tabelas de alto volume **particionadas por ano** |

### O que justifica chamar de "Big Data"
- **Volume:** ~6 milhões de linhas na chamada padrão (dá para subir para dezenas de milhões só mudando os parâmetros do `CALL sp_gerar_dados(...)`).
- **Particionamento** (`PARTITION BY RANGE (YEAR(data_hora))`): uma consulta de 2026 lê só a partição `p2026`. Isso é comprovado com `EXPLAIN` no arquivo 04.
- **Índices compostos** pensados para as consultas do app (ex.: `profissional_id + data_hora`).
- **Geração em conjunto** (`INSERT ... SELECT`), sem laço linha a linha. Os dados são reprodutíveis (mesma semente CRC32) e coerentes: consulta só existe para agendamento realizado, triagem leva a médico da especialidade sugerida, etc.
- **Consultas analíticas** com funções de janela (média móvel, ranking), funil triagem → consulta, absenteísmo por horário, CID-10 por faixa etária e faturamento.

### Regras de negócio no banco
| Objeto | O que faz |
|---|---|
| `sp_registrar_triagem` | Recebe os sintomas em JSON, calcula a pontuação (peso × intensidade), classifica o risco (azul → vermelho), define o encaminhamento e sugere a especialidade |
| `sp_agendar_consulta` | Confere a grade do profissional, agenda e cria o pagamento pendente |
| `sp_cancelar_agendamento` | Cancela e estorna o pagamento, se já tiver sido pago |
| `sp_iniciar_consulta` / `sp_finalizar_consulta` | Abrem a sala de vídeo e gravam o prontuário |
| `sp_relatorio_mensal` | Relatório gerencial do mês |
| `trg_agendamento_bi` | Bloqueia horário duplicado e agendamento no passado |
| `trg_agendamento_au` | Grava toda mudança de status na auditoria |
| `trg_avaliacao_bi` / `_ai` | Só deixa avaliar consulta finalizada e recalcula a nota do médico |

### Segurança / LGPD
- Senhas guardadas só como hash **scrypt** com salt (nunca em texto).
- Data do consentimento salva (`aceite_lgpd_em`).
- Controle de acesso por perfil na API: o profissional só abre o prontuário de quem atendeu.
- Toda visualização de prontuário, login e mudança de status fica registrada em `logs_auditoria`.

---

## 2. Back-end (API REST)

### Como rodar
1. Instale o **Node.js 20+**.
2. No terminal, dentro de `backend/`:
   ```bash
   npm install
   cp .env.example .env      # no Windows: copy .env.example .env
   ```
3. Abra o `.env` e coloque a senha do seu MySQL.
4. `npm start` → aparece `API TELEMED+ rodando em http://localhost:3000`
5. Abra `http://localhost:3000` no navegador: deve aparecer `"banco": "conectado"`.
6. Teste tudo com o `teste_api.http` (extensão **REST Client** do VS Code) ou no Postman.

**Logins prontos** (senha `senha123` para todos):
`paciente1@email.com` … `paciente50000@email.com` · `prof1@telemed.com` … `prof800@telemed.com` · `admin@telemed.com`

### Rotas

| Método | Rota | Quem usa | Tela |
|---|---|---|---|
| POST | `/auth/cadastro` | público | Cadastro |
| POST | `/auth/login` | público | Login |
| GET | `/catalogo/especialidades`, `/catalogo/sintomas`, `/catalogo/convenios` | todos | listas e filtros |
| GET | `/catalogo/profissionais?especialidade_id=` | paciente | Escolher médico |
| GET | `/catalogo/profissionais/:id/horarios?data=` | paciente | Escolher horário |
| POST | `/triagens` | paciente | Triagem (autoatendimento) |
| GET | `/triagens/minhas` | paciente | Histórico de triagens |
| POST | `/agendamentos` | paciente | Confirmar agendamento |
| GET | `/agendamentos/meus?futuros=1` | paciente / profissional | Minhas consultas / Minha agenda |
| PATCH | `/agendamentos/:id/cancelar` | paciente / profissional | Cancelar |
| POST | `/consultas/iniciar/:agendamentoId` | profissional | Iniciar teleconsulta |
| GET | `/consultas/sala/:agendamentoId` | paciente | Entrar na sala |
| PATCH | `/consultas/:id/finalizar` | profissional | Prontuário + receita |
| POST | `/consultas/:id/avaliacao` | paciente | Avaliar consulta |
| GET | `/consultas/prontuario/:pacienteId` | paciente / profissional | Prontuário |
| POST / GET | `/sinais` | paciente | Meus sinais vitais (gráfico) |
| POST | `/autoatendimentos` · GET `/autoatendimentos/exames` | paciente | Central de autoatendimento |
| GET | `/admin/dashboard`, `/admin/relatorio/:ano/:mes`, `/admin/auditoria` | admin | Painel de gestão |

Os erros das regras do banco (ex.: "Horário já ocupado para este profissional.") chegam ao app como erro 400 com a mensagem pronta para exibir.

---

## 3. Telas no Figma

Monte primeiro um **mini design system** (página "Componentes"): cores (primária azul-saúde, sucesso, alerta e as 5 cores de risco da triagem), tipografia (ex.: Inter 14/16/20/24), botão primário e secundário, campo de texto, card de médico, card de consulta, chip de status, barra de navegação inferior.

Frame sugerido: **iPhone 14 (390 × 844)** para o paciente e **Desktop (1440 × 1024)** para o painel do médico e do admin.

### Paciente (app)
1. **Splash / Boas-vindas**: logo, "Entrar" e "Criar conta"
2. **Login**: e-mail, senha → `POST /auth/login`
3. **Cadastro**: dados pessoais, convênio e checkbox de LGPD → `POST /auth/cadastro`
4. **Home**: atalhos grandes para *Estou com sintomas*, *Agendar consulta*, *Minhas consultas*, *Meus sinais*, *Prontuário*
5. **Triagem 1, sintomas**: chips com os sintomas → `GET /catalogo/sintomas`
6. **Triagem 2, intensidade**: slider de 1 a 10 para cada sintoma escolhido
7. **Triagem 3, resultado**: cartão com a cor do risco, orientação e médicos sugeridos → `POST /triagens`. Faça uma variação vermelha com o botão "Ligar 192".
8. **Escolher especialidade / médico**: lista com nota e preço → `GET /catalogo/profissionais`
9. **Escolher horário**: calendário + grade de horários livres → `GET .../horarios`
10. **Confirmar e pagar**: resumo, Pix / cartão / convênio → `POST /agendamentos`
11. **Minhas consultas**: abas Próximas / Anteriores, botão cancelar → `GET /agendamentos/meus`
12. **Sala de espera / Teleconsulta**: vídeo, microfone, câmera, encerrar → `GET /consultas/sala/:id`
13. **Avaliar consulta**: estrelas + comentário → `POST /consultas/:id/avaliacao`
14. **Prontuário / Receitas e exames** → `GET /consultas/prontuario/:id`
15. **Meus sinais vitais**: cards com o último valor + gráfico de linha + "Adicionar medição" → `/sinais`
16. **Autoatendimento / Ajuda**: FAQ, 2ª via, resultado de exame, chat

### Profissional (web)
17. **Agenda do dia**: lista com a cor de risco da triagem de cada paciente
18. **Atendimento**: vídeo de um lado, prontuário do outro (anamnese, diagnóstico, CID-10, conduta, receita, exames) → iniciar e finalizar

### Admin (web)
19. **Dashboard**: cartões com totais, gráfico mensal, tabela por especialidade, resolutividade do autoatendimento e ranking → `GET /admin/dashboard`
20. **Auditoria (LGPD)**: tabela de logs com filtro

### Protótipo navegável
No modo **Prototype**, ligue os botões às telas (On click → Navigate to). Use *Smart Animate* entre os passos da triagem e crie o fluxo principal: Login → Home → Triagem → Resultado → Médico → Horário → Confirmar → Minhas consultas → Teleconsulta → Avaliar.

---

## 4. Front-end (React + Vite)

### Como rodar
Com a API já rodando (seção 2), em outro terminal:
```bash
cd frontend
npm install
npm run dev
```
Abra **http://localhost:5173**. A tela de login tem botões de acesso de demonstração (Paciente, Profissional e Admin), todos com a senha `senha123`.
Se a API estiver em outro endereço, copie `.env.example` para `.env` e ajuste `VITE_API_URL`.

### O que cada perfil vê
- **Paciente (layout de celular):** início com a próxima consulta · triagem em 3 passos com cor de risco e médicos sugeridos · agendamento em 4 passos (especialidade → médico → dia/horário livre → pagamento) · minhas consultas (cancelar, sala de espera, avaliar com estrelas) · sala de teleconsulta · prontuário · sinais vitais com gráfico e faixa de referência · central de autoatendimento (exames, 2ª via, perguntas frequentes).
- **Profissional (computador):** agenda do dia com a cor da triagem de cada paciente · tela de atendimento com vídeo, prontuário do paciente e registro da consulta (anamnese, diagnóstico, CID-10, conduta, receita, exames).
- **Admin (computador):** painel de indicadores (totais, agendamentos por mês, especialidades, resolutividade do autoatendimento, ranking, relatório mensal) e auditoria LGPD.

> **Vídeo:** a sala usa o Jitsi Meet público (`meet.jit.si`), que funciona embutido só como demonstração (limite de alguns minutos). Para apresentar, use o link **"Abrir em outra janela"**. Em produção, o caminho seria um servidor Jitsi próprio ou um serviço pago de vídeo.

### Do Figma para este código
O `styles.css` já define o design system: cores, raio dos cantos, tipografia Inter e as 5 cores de risco. Use **os mesmos valores no Figma** para as telas e o código ficarem iguais. Cada arquivo em `pages/` corresponde a uma tela (ou a um fluxo de telas) do roteiro da seção 3. Se mudarem o visual no Figma, é só ajustar as cores e espaçamentos no `styles.css` e nos componentes de `components/ui.jsx`.

---

## 5. Ligando o Figma ao back-end (como o front chama a API)

O Figma desenha as telas, mas quem chama a API é o código do front-end. Caminhos possíveis:

- **React (web) ou React Native / Expo (celular)** recriando as telas do Figma com o **Dev Mode** (ele mostra medidas, cores e CSS de cada elemento).
- **Plugins que exportam Figma → código** (ex.: Locofy, Anima, Builder.io). Depois você só liga os botões à API.

Exemplo de chamada no front (vale para React e React Native):

```js
const API = 'http://localhost:3000';

async function login(email, senha) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, senha })
  });
  const dados = await r.json();
  if (!r.ok) throw new Error(dados.erro);
  localStorage.setItem('token', dados.token);   // no React Native use AsyncStorage
  return dados.usuario;
}

async function enviarTriagem(sintomas) {
  const r = await fetch(`${API}/triagens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('token')}`
    },
    body: JSON.stringify({ queixa: 'Dor de garganta', sintomas })
  });
  return r.json();   // { classificacao_risco, orientacao, profissionais_sugeridos, ... }
}
```

---

## 6. Roteiro sugerido de entrega
1. Banco rodando + prints do `04_consultas_analiticas.sql` (contagem de linhas, `EXPLAIN` com partição, dashboards).
2. API rodando + prints das chamadas do `teste_api.http`.
3. Protótipo navegável no Figma (link de apresentação).
4. Front-end rodando e conectado à API: grave um vídeo curto do fluxo login → triagem → agendamento → teleconsulta → prontuário → painel do admin.
5. Documento: requisitos, DER, dicionário de dados, regras de negócio, segurança/LGPD e resultados.
