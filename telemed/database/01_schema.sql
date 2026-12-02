-- =====================================================================
--  TELEMED+  |  Banco de dados do app de Telemedicina e Autoatendimento
--  SGBD: MySQL 8.0+
--  Arquivo 01 - Estrutura (tabelas, chaves, índices, particionamento)
-- =====================================================================

DROP DATABASE IF EXISTS telemed;
CREATE DATABASE telemed
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
USE telemed;

-- ---------------------------------------------------------------------
-- 1. CADASTROS BÁSICOS
-- ---------------------------------------------------------------------

-- Todo mundo que faz login no app (paciente, profissional ou admin)
CREATE TABLE usuarios (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome            VARCHAR(120)  NOT NULL,
  email           VARCHAR(150)  NOT NULL,
  senha_hash      VARCHAR(255)  NOT NULL,
  cpf             CHAR(11)      NOT NULL,
  telefone        VARCHAR(20),
  data_nascimento DATE,
  sexo            ENUM('F','M','O') ,
  tipo            ENUM('paciente','profissional','admin') NOT NULL,
  ativo           BOOLEAN       NOT NULL DEFAULT TRUE,
  aceite_lgpd_em  DATETIME,                       -- consentimento LGPD
  criado_em       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_usuarios_email (email),
  UNIQUE KEY uk_usuarios_cpf   (cpf),
  KEY idx_usuarios_tipo (tipo)
) ENGINE=InnoDB;

CREATE TABLE convenios (
  id           SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome         VARCHAR(100) NOT NULL,
  registro_ans VARCHAR(10),
  UNIQUE KEY uk_convenios_nome (nome)
) ENGINE=InnoDB;

CREATE TABLE pacientes (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id      INT UNSIGNED NOT NULL,
  cartao_sus      CHAR(15),
  convenio_id     SMALLINT UNSIGNED NULL,
  tipo_sanguineo  ENUM('A+','A-','B+','B-','AB+','AB-','O+','O-'),
  alergias        VARCHAR(255),
  cidade          VARCHAR(80),
  uf              CHAR(2),
  UNIQUE KEY uk_pacientes_usuario (usuario_id),
  KEY idx_pacientes_uf (uf),
  CONSTRAINT fk_pac_usuario  FOREIGN KEY (usuario_id)  REFERENCES usuarios(id)  ON DELETE CASCADE,
  CONSTRAINT fk_pac_convenio FOREIGN KEY (convenio_id) REFERENCES convenios(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE especialidades (
  id        SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome      VARCHAR(80) NOT NULL,
  descricao VARCHAR(255),
  UNIQUE KEY uk_especialidades_nome (nome)
) ENGINE=InnoDB;

CREATE TABLE profissionais (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id       INT UNSIGNED NOT NULL,
  especialidade_id SMALLINT UNSIGNED NOT NULL,
  conselho         ENUM('CRM','COREN','CRP','CRN','CREFITO','CRF') NOT NULL,
  numero_registro  VARCHAR(15) NOT NULL,
  uf_registro      CHAR(2)     NOT NULL,
  valor_consulta   DECIMAL(8,2) NOT NULL DEFAULT 0,
  nota_media       DECIMAL(3,2) NOT NULL DEFAULT 0,   -- atualizada por trigger
  total_avaliacoes INT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uk_prof_usuario  (usuario_id),
  UNIQUE KEY uk_prof_registro (conselho, numero_registro, uf_registro),
  KEY idx_prof_especialidade (especialidade_id),
  CONSTRAINT fk_prof_usuario FOREIGN KEY (usuario_id)       REFERENCES usuarios(id) ON DELETE CASCADE,
  CONSTRAINT fk_prof_espec   FOREIGN KEY (especialidade_id) REFERENCES especialidades(id)
) ENGINE=InnoDB;

-- Grade semanal de atendimento do profissional
CREATE TABLE disponibilidades (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  profissional_id INT UNSIGNED NOT NULL,
  dia_semana      TINYINT UNSIGNED NOT NULL,          -- 1=domingo ... 7=sábado (DAYOFWEEK)
  hora_inicio     TIME NOT NULL,
  hora_fim        TIME NOT NULL,
  duracao_min     TINYINT UNSIGNED NOT NULL DEFAULT 30,
  KEY idx_disp_prof_dia (profissional_id, dia_semana),
  CONSTRAINT fk_disp_prof FOREIGN KEY (profissional_id) REFERENCES profissionais(id) ON DELETE CASCADE,
  CONSTRAINT ck_disp_dia  CHECK (dia_semana BETWEEN 1 AND 7),
  CONSTRAINT ck_disp_hora CHECK (hora_fim > hora_inicio)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. AUTOATENDIMENTO E TRIAGEM
-- ---------------------------------------------------------------------

CREATE TABLE sintomas (
  id    SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nome  VARCHAR(80) NOT NULL,
  peso  TINYINT UNSIGNED NOT NULL DEFAULT 1,          -- gravidade usada na pontuação
  especialidade_sugerida_id SMALLINT UNSIGNED NULL,
  UNIQUE KEY uk_sintomas_nome (nome),
  CONSTRAINT fk_sint_espec FOREIGN KEY (especialidade_sugerida_id) REFERENCES especialidades(id)
) ENGINE=InnoDB;

-- Triagem feita pelo próprio paciente no app (classificação estilo Manchester)
CREATE TABLE triagens (
  id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  paciente_id         INT UNSIGNED NOT NULL,
  data_hora           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  queixa_principal    VARCHAR(255),
  pontuacao           SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  classificacao_risco ENUM('azul','verde','amarelo','laranja','vermelho') NOT NULL DEFAULT 'azul',
  encaminhamento      ENUM('autocuidado','teleconsulta','presencial','emergencia') NOT NULL DEFAULT 'autocuidado',
  especialidade_sugerida_id SMALLINT UNSIGNED NULL,
  KEY idx_triagem_paciente (paciente_id, data_hora),
  KEY idx_triagem_risco_data (classificacao_risco, data_hora),
  CONSTRAINT fk_tri_paciente FOREIGN KEY (paciente_id) REFERENCES pacientes(id) ON DELETE CASCADE,
  CONSTRAINT fk_tri_espec    FOREIGN KEY (especialidade_sugerida_id) REFERENCES especialidades(id)
) ENGINE=InnoDB;

CREATE TABLE triagem_sintomas (
  triagem_id  BIGINT UNSIGNED   NOT NULL,
  sintoma_id  SMALLINT UNSIGNED NOT NULL,
  intensidade TINYINT UNSIGNED  NOT NULL,            -- 1 a 10
  PRIMARY KEY (triagem_id, sintoma_id),
  KEY idx_ts_sintoma (sintoma_id),
  CONSTRAINT fk_ts_triagem FOREIGN KEY (triagem_id) REFERENCES triagens(id) ON DELETE CASCADE,
  CONSTRAINT fk_ts_sintoma FOREIGN KEY (sintoma_id) REFERENCES sintomas(id),
  CONSTRAINT ck_ts_intens  CHECK (intensidade BETWEEN 1 AND 10)
) ENGINE=InnoDB;

-- Cada uso de um serviço de autoatendimento (totem/app/chatbot)
CREATE TABLE autoatendimentos (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id    INT UNSIGNED NOT NULL,
  servico       ENUM('agendamento','cancelamento','reagendamento','segunda_via',
                     'resultado_exame','triagem','faq','chat') NOT NULL,
  canal         ENUM('app','web','totem','whatsapp') NOT NULL DEFAULT 'app',
  data_hora     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  duracao_seg   SMALLINT UNSIGNED,
  resolvido     BOOLEAN NOT NULL DEFAULT TRUE,     -- FALSE = precisou de atendente humano
  KEY idx_auto_servico_data (servico, data_hora),
  KEY idx_auto_usuario (usuario_id),
  CONSTRAINT fk_auto_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. AGENDA, CONSULTA E PRONTUÁRIO
-- ---------------------------------------------------------------------

CREATE TABLE agendamentos (
  id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  paciente_id         INT UNSIGNED NOT NULL,
  profissional_id     INT UNSIGNED NOT NULL,
  triagem_id          BIGINT UNSIGNED NULL,
  data_hora           DATETIME NOT NULL,
  modalidade          ENUM('teleconsulta','presencial') NOT NULL DEFAULT 'teleconsulta',
  status              ENUM('agendado','confirmado','em_andamento','realizado','cancelado','faltou')
                      NOT NULL DEFAULT 'agendado',
  canal_origem        ENUM('app','autoatendimento','central') NOT NULL DEFAULT 'app',
  motivo_cancelamento VARCHAR(255),
  criado_em           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ag_prof_data   (profissional_id, data_hora),
  KEY idx_ag_pac_data    (paciente_id, data_hora),
  KEY idx_ag_status_data (status, data_hora),
  CONSTRAINT fk_ag_paciente FOREIGN KEY (paciente_id)     REFERENCES pacientes(id),
  CONSTRAINT fk_ag_prof     FOREIGN KEY (profissional_id) REFERENCES profissionais(id),
  CONSTRAINT fk_ag_triagem  FOREIGN KEY (triagem_id)      REFERENCES triagens(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Consulta realizada = registro do prontuário eletrônico
CREATE TABLE consultas (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  agendamento_id  BIGINT UNSIGNED NOT NULL,
  inicio          DATETIME NOT NULL,
  fim             DATETIME,
  sala_video      VARCHAR(255),                 -- link da sala (Jitsi/WebRTC)
  anamnese        TEXT,
  diagnostico     VARCHAR(255),
  cid10           VARCHAR(6),
  conduta         TEXT,
  UNIQUE KEY uk_cons_agendamento (agendamento_id),
  KEY idx_cons_cid (cid10),
  KEY idx_cons_inicio (inicio),
  CONSTRAINT fk_cons_ag FOREIGN KEY (agendamento_id) REFERENCES agendamentos(id)
) ENGINE=InnoDB;

CREATE TABLE prescricoes (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  consulta_id  BIGINT UNSIGNED NOT NULL,
  medicamento  VARCHAR(120) NOT NULL,
  dosagem      VARCHAR(40),
  posologia    VARCHAR(120),
  duracao_dias SMALLINT UNSIGNED,
  criado_em    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_presc_consulta (consulta_id),
  KEY idx_presc_medicamento (medicamento),
  CONSTRAINT fk_presc_cons FOREIGN KEY (consulta_id) REFERENCES consultas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE exames_solicitados (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  consulta_id  BIGINT UNSIGNED NOT NULL,
  exame        VARCHAR(120) NOT NULL,
  status       ENUM('solicitado','agendado','resultado_disponivel') NOT NULL DEFAULT 'solicitado',
  resultado_url VARCHAR(255),
  KEY idx_exame_consulta (consulta_id),
  CONSTRAINT fk_exame_cons FOREIGN KEY (consulta_id) REFERENCES consultas(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE pagamentos (
  id             BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  agendamento_id BIGINT UNSIGNED NOT NULL,
  valor          DECIMAL(8,2) NOT NULL,
  metodo         ENUM('pix','cartao','convenio','boleto') NOT NULL,
  status         ENUM('pendente','pago','estornado') NOT NULL DEFAULT 'pendente',
  pago_em        DATETIME,
  UNIQUE KEY uk_pag_agendamento (agendamento_id),
  KEY idx_pag_status (status, pago_em),
  CONSTRAINT fk_pag_ag FOREIGN KEY (agendamento_id) REFERENCES agendamentos(id)
) ENGINE=InnoDB;

CREATE TABLE avaliacoes (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  consulta_id BIGINT UNSIGNED NOT NULL,
  nota        TINYINT UNSIGNED NOT NULL,
  comentario  VARCHAR(500),
  criado_em   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_aval_consulta (consulta_id),
  CONSTRAINT fk_aval_cons FOREIGN KEY (consulta_id) REFERENCES consultas(id) ON DELETE CASCADE,
  CONSTRAINT ck_aval_nota CHECK (nota BETWEEN 1 AND 5)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. TABELAS DE ALTO VOLUME ("BIG DATA") - PARTICIONADAS POR ANO
--    Obs.: no MySQL, tabela particionada não aceita FOREIGN KEY,
--    e a coluna da partição precisa fazer parte da PRIMARY KEY.
--    A integridade é garantida pela API e pelos índices.
-- ---------------------------------------------------------------------

-- Sinais vitais enviados pelo paciente ou por dispositivos IoT/wearables
CREATE TABLE sinais_vitais (
  id          BIGINT UNSIGNED AUTO_INCREMENT,
  paciente_id INT UNSIGNED NOT NULL,
  data_hora   DATETIME NOT NULL,
  tipo        ENUM('frequencia_cardiaca','spo2','pressao_sistolica',
                   'pressao_diastolica','temperatura','glicemia') NOT NULL,
  valor       DECIMAL(6,2) NOT NULL,
  origem      ENUM('manual','dispositivo') NOT NULL DEFAULT 'manual',
  PRIMARY KEY (id, data_hora),
  KEY idx_sv_paciente_tipo_data (paciente_id, tipo, data_hora)
) ENGINE=InnoDB
PARTITION BY RANGE (YEAR(data_hora)) (
  PARTITION p2024 VALUES LESS THAN (2025),
  PARTITION p2025 VALUES LESS THAN (2026),
  PARTITION p2026 VALUES LESS THAN (2027),
  PARTITION p2027 VALUES LESS THAN (2028),
  PARTITION pmax  VALUES LESS THAN MAXVALUE
);

-- Trilha de auditoria (LGPD: quem acessou/alterou o quê e quando)
CREATE TABLE logs_auditoria (
  id          BIGINT UNSIGNED AUTO_INCREMENT,
  usuario_id  INT UNSIGNED NULL,
  acao        VARCHAR(40)  NOT NULL,          -- LOGIN, INSERT, UPDATE, VIEW_PRONTUARIO...
  tabela      VARCHAR(40),
  registro_id BIGINT UNSIGNED,
  detalhes    VARCHAR(255),
  ip          VARCHAR(45),
  data_hora   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id, data_hora),
  KEY idx_log_usuario_data (usuario_id, data_hora),
  KEY idx_log_acao (acao)
) ENGINE=InnoDB
PARTITION BY RANGE (YEAR(data_hora)) (
  PARTITION p2024 VALUES LESS THAN (2025),
  PARTITION p2025 VALUES LESS THAN (2026),
  PARTITION p2026 VALUES LESS THAN (2027),
  PARTITION p2027 VALUES LESS THAN (2028),
  PARTITION pmax  VALUES LESS THAN MAXVALUE
);

-- ---------------------------------------------------------------------
-- 5. DADOS DE REFERÊNCIA (domínios fixos)
-- ---------------------------------------------------------------------

INSERT INTO especialidades (nome, descricao) VALUES
 ('Clínica Geral',   'Atendimento primário e encaminhamentos'),
 ('Cardiologia',     'Doenças do coração e do sistema circulatório'),
 ('Dermatologia',    'Pele, cabelos e unhas'),
 ('Pediatria',       'Saúde da criança e do adolescente'),
 ('Psiquiatria',     'Saúde mental'),
 ('Psicologia',      'Psicoterapia e acompanhamento psicológico'),
 ('Endocrinologia',  'Hormônios e metabolismo'),
 ('Ginecologia',     'Saúde da mulher'),
 ('Ortopedia',       'Ossos, músculos e articulações'),
 ('Neurologia',      'Sistema nervoso'),
 ('Pneumologia',     'Sistema respiratório'),
 ('Nutrição',        'Orientação alimentar'),
 ('Gastroenterologia','Sistema digestório'),
 ('Otorrinolaringologia','Ouvido, nariz e garganta'),
 ('Fisioterapia',    'Reabilitação física');

INSERT INTO convenios (nome, registro_ans) VALUES
 ('Particular', NULL), ('SUS', NULL), ('Unimed', '000000'),
 ('Bradesco Saúde', '000001'), ('SulAmérica', '000002'),
 ('Amil', '000003'), ('Hapvida', '000004'), ('NotreDame Intermédica', '000005');

INSERT INTO sintomas (nome, peso, especialidade_sugerida_id) VALUES
 ('Febre',                    2, 1),
 ('Tosse',                    1, 11),
 ('Falta de ar',              5, 11),
 ('Dor no peito',             5, 2),
 ('Palpitação',               3, 2),
 ('Dor de cabeça',            1, 10),
 ('Tontura',                  2, 10),
 ('Dor abdominal',            2, 13),
 ('Náusea / vômito',          2, 13),
 ('Diarreia',                 1, 13),
 ('Manchas na pele',          1, 3),
 ('Coceira',                  1, 3),
 ('Dor nas costas',           1, 9),
 ('Dor nas articulações',     1, 9),
 ('Ansiedade',                2, 6),
 ('Tristeza persistente',     2, 5),
 ('Insônia',                  1, 5),
 ('Dor de garganta',          1, 14),
 ('Dor de ouvido',            1, 14),
 ('Cansaço excessivo',        1, 7),
 ('Sede excessiva',           2, 7),
 ('Desmaio',                  5, 10),
 ('Sangramento',              4, 1),
 ('Confusão mental',          5, 10);
