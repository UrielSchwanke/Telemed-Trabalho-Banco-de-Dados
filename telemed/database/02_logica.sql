-- =====================================================================
--  TELEMED+  |  Arquivo 02 - Views, Triggers e Stored Procedures
--  Rode depois do 01_schema.sql
-- =====================================================================
USE telemed;

-- Variável de sessão usada pelo gerador de dados em massa para
-- desligar as validações dos triggers durante a carga (@carga_massa = 1).

-- =====================================================================
-- VIEWS
-- =====================================================================

-- Agenda do dia/semana de cada profissional (tela "Minha agenda")
CREATE OR REPLACE VIEW vw_agenda_profissional AS
SELECT a.id               AS agendamento_id,
       a.profissional_id,
       up.nome            AS profissional,
       e.nome             AS especialidade,
       a.paciente_id,
       uu.nome            AS paciente,
       a.data_hora,
       a.modalidade,
       a.status,
       t.classificacao_risco,
       t.queixa_principal,
       c.id               AS consulta_id,
       c.sala_video,
       (av.id IS NOT NULL) AS avaliada
FROM agendamentos a
JOIN profissionais p   ON p.id  = a.profissional_id
JOIN usuarios up       ON up.id = p.usuario_id
JOIN especialidades e  ON e.id  = p.especialidade_id
JOIN pacientes pa      ON pa.id = a.paciente_id
JOIN usuarios uu       ON uu.id = pa.usuario_id
LEFT JOIN triagens t   ON t.id  = a.triagem_id
LEFT JOIN consultas c  ON c.agendamento_id = a.id
LEFT JOIN avaliacoes av ON av.consulta_id = c.id;

-- Prontuário: histórico de consultas do paciente
CREATE OR REPLACE VIEW vw_prontuario AS
SELECT pa.id        AS paciente_id,
       uu.nome      AS paciente,
       c.id         AS consulta_id,
       c.inicio,
       c.fim,
       up.nome      AS profissional,
       e.nome       AS especialidade,
       c.diagnostico,
       c.cid10,
       c.anamnese,
       c.conduta,
       (SELECT COUNT(*) FROM prescricoes pr WHERE pr.consulta_id = c.id)       AS qtd_prescricoes,
       (SELECT COUNT(*) FROM exames_solicitados ex WHERE ex.consulta_id = c.id) AS qtd_exames
FROM consultas c
JOIN agendamentos a   ON a.id  = c.agendamento_id
JOIN pacientes pa     ON pa.id = a.paciente_id
JOIN usuarios uu      ON uu.id = pa.usuario_id
JOIN profissionais p  ON p.id  = a.profissional_id
JOIN usuarios up      ON up.id = p.usuario_id
JOIN especialidades e ON e.id  = p.especialidade_id;

-- Indicadores por especialidade (dashboard do admin)
CREATE OR REPLACE VIEW vw_indicadores_especialidade AS
SELECT e.nome AS especialidade,
       COUNT(a.id)                                         AS total_agendamentos,
       SUM(a.status = 'realizado')                         AS realizados,
       SUM(a.status = 'cancelado')                         AS cancelados,
       SUM(a.status = 'faltou')                            AS faltas,
       ROUND(100 * SUM(a.status = 'faltou') / NULLIF(COUNT(a.id),0), 2) AS taxa_absenteismo_pct,
       ROUND(100 * SUM(a.modalidade = 'teleconsulta') / NULLIF(COUNT(a.id),0), 2) AS pct_teleconsulta
FROM especialidades e
LEFT JOIN profissionais p ON p.especialidade_id = e.id
LEFT JOIN agendamentos a  ON a.profissional_id  = p.id
GROUP BY e.id, e.nome;

-- Evolução mensal de agendamentos
CREATE OR REPLACE VIEW vw_agendamentos_mensal AS
SELECT DATE_FORMAT(data_hora, '%Y-%m') AS mes,
       COUNT(*)                         AS total,
       SUM(status = 'realizado')        AS realizados,
       SUM(status = 'cancelado')        AS cancelados,
       SUM(status = 'faltou')           AS faltas,
       SUM(canal_origem = 'autoatendimento') AS via_autoatendimento
FROM agendamentos
GROUP BY DATE_FORMAT(data_hora, '%Y-%m');

-- Resolutividade do autoatendimento (quanto foi resolvido sem atendente)
CREATE OR REPLACE VIEW vw_autoatendimento_resolutividade AS
SELECT servico,
       canal,
       COUNT(*)                                  AS acessos,
       ROUND(100 * AVG(resolvido), 2)            AS pct_resolvido,
       ROUND(AVG(duracao_seg))                   AS duracao_media_seg
FROM autoatendimentos
GROUP BY servico, canal;

-- Último valor de cada sinal vital por paciente
CREATE OR REPLACE VIEW vw_ultimos_sinais AS
SELECT paciente_id, tipo, valor, data_hora
FROM (
  SELECT sv.*, ROW_NUMBER() OVER (PARTITION BY paciente_id, tipo ORDER BY data_hora DESC) AS rn
  FROM sinais_vitais sv
) x
WHERE rn = 1;

-- Ranking de profissionais
CREATE OR REPLACE VIEW vw_ranking_profissionais AS
SELECT p.id, u.nome, e.nome AS especialidade, p.nota_media, p.total_avaliacoes, p.valor_consulta
FROM profissionais p
JOIN usuarios u       ON u.id = p.usuario_id
JOIN especialidades e ON e.id = p.especialidade_id
WHERE u.ativo = TRUE;

-- =====================================================================
-- TRIGGERS
-- =====================================================================
DELIMITER $$

-- Impede dois agendamentos ativos no mesmo horário para o mesmo profissional
-- e impede agendar no passado.
CREATE TRIGGER trg_agendamento_bi
BEFORE INSERT ON agendamentos
FOR EACH ROW
BEGIN
  IF @carga_massa IS NULL OR @carga_massa = 0 THEN
    IF NEW.data_hora < NOW() THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Não é possível agendar em data passada.';
    END IF;
    IF EXISTS (SELECT 1 FROM agendamentos
               WHERE profissional_id = NEW.profissional_id
                 AND data_hora = NEW.data_hora
                 AND status NOT IN ('cancelado','faltou')) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Horário já ocupado para este profissional.';
    END IF;
  END IF;
END$$

-- Registra mudanças de status do agendamento na auditoria
CREATE TRIGGER trg_agendamento_au
AFTER UPDATE ON agendamentos
FOR EACH ROW
BEGIN
  IF (@carga_massa IS NULL OR @carga_massa = 0) AND NEW.status <> OLD.status THEN
    INSERT INTO logs_auditoria (usuario_id, acao, tabela, registro_id, detalhes)
    VALUES (@usuario_logado, 'UPDATE_STATUS', 'agendamentos', NEW.id,
            CONCAT(OLD.status, ' -> ', NEW.status));
  END IF;
END$$

-- Atualiza a nota média do profissional a cada avaliação nova
CREATE TRIGGER trg_avaliacao_ai
AFTER INSERT ON avaliacoes
FOR EACH ROW
BEGIN
  IF @carga_massa IS NULL OR @carga_massa = 0 THEN
    UPDATE profissionais p
    JOIN agendamentos a ON a.profissional_id = p.id
    JOIN consultas c    ON c.agendamento_id = a.id
    SET p.nota_media       = ROUND((p.nota_media * p.total_avaliacoes + NEW.nota) / (p.total_avaliacoes + 1), 2),
        p.total_avaliacoes = p.total_avaliacoes + 1
    WHERE c.id = NEW.consulta_id;
  END IF;
END$$

-- Só permite avaliar consulta já finalizada
CREATE TRIGGER trg_avaliacao_bi
BEFORE INSERT ON avaliacoes
FOR EACH ROW
BEGIN
  IF @carga_massa IS NULL OR @carga_massa = 0 THEN
    IF (SELECT fim FROM consultas WHERE id = NEW.consulta_id) IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A consulta ainda não foi finalizada.';
    END IF;
  END IF;
END$$

-- =====================================================================
-- STORED PROCEDURES
-- =====================================================================

-- ---------------------------------------------------------------------
-- Triagem do autoatendimento.
-- p_sintomas é um JSON: '[{"sintoma_id":3,"intensidade":8},{"sintoma_id":1,"intensidade":5}]'
-- Calcula pontuação, classificação de risco, encaminhamento e especialidade.
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_registrar_triagem(
  IN  p_paciente_id INT UNSIGNED,
  IN  p_queixa      VARCHAR(255),
  IN  p_sintomas    JSON,
  OUT p_triagem_id  BIGINT UNSIGNED
)
BEGIN
  DECLARE v_pontos    INT DEFAULT 0;
  DECLARE v_critico   INT DEFAULT 0;
  DECLARE v_risco     VARCHAR(10);
  DECLARE v_encam     VARCHAR(15);
  DECLARE v_espec     SMALLINT UNSIGNED;

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  INSERT INTO triagens (paciente_id, queixa_principal) VALUES (p_paciente_id, p_queixa);
  SET p_triagem_id = LAST_INSERT_ID();

  INSERT INTO triagem_sintomas (triagem_id, sintoma_id, intensidade)
  SELECT p_triagem_id, j.sintoma_id, j.intensidade
  FROM JSON_TABLE(p_sintomas, '$[*]' COLUMNS (
         sintoma_id  SMALLINT UNSIGNED PATH '$.sintoma_id',
         intensidade TINYINT UNSIGNED  PATH '$.intensidade')) AS j;

  -- pontuação = soma(peso x intensidade); crítico = sintoma grave (peso 5) com intensidade >= 7
  SELECT COALESCE(SUM(s.peso * ts.intensidade), 0),
         COALESCE(SUM(s.peso = 5 AND ts.intensidade >= 7), 0)
    INTO v_pontos, v_critico
  FROM triagem_sintomas ts
  JOIN sintomas s ON s.id = ts.sintoma_id
  WHERE ts.triagem_id = p_triagem_id;

  SET v_risco = CASE
      WHEN v_critico > 0  THEN 'vermelho'
      WHEN v_pontos >= 60 THEN 'laranja'
      WHEN v_pontos >= 35 THEN 'amarelo'
      WHEN v_pontos >= 12 THEN 'verde'
      ELSE 'azul' END;

  SET v_encam = CASE v_risco
      WHEN 'vermelho' THEN 'emergencia'
      WHEN 'laranja'  THEN 'presencial'
      WHEN 'amarelo'  THEN 'teleconsulta'
      WHEN 'verde'    THEN 'teleconsulta'
      ELSE 'autocuidado' END;

  -- especialidade do sintoma que mais pesou
  SELECT s.especialidade_sugerida_id INTO v_espec
  FROM triagem_sintomas ts
  JOIN sintomas s ON s.id = ts.sintoma_id
  WHERE ts.triagem_id = p_triagem_id
  ORDER BY s.peso * ts.intensidade DESC
  LIMIT 1;

  UPDATE triagens
     SET pontuacao = v_pontos,
         classificacao_risco = v_risco,
         encaminhamento = v_encam,
         especialidade_sugerida_id = COALESCE(v_espec, 1)
   WHERE id = p_triagem_id;

  INSERT INTO autoatendimentos (usuario_id, servico, canal, resolvido)
  SELECT usuario_id, 'triagem', 'app', TRUE FROM pacientes WHERE id = p_paciente_id;

  COMMIT;
END$$

-- ---------------------------------------------------------------------
-- Agendamento com validação da grade do profissional + pagamento pendente
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_agendar_consulta(
  IN  p_paciente_id     INT UNSIGNED,
  IN  p_profissional_id INT UNSIGNED,
  IN  p_data_hora       DATETIME,
  IN  p_modalidade      VARCHAR(15),
  IN  p_canal           VARCHAR(20),
  IN  p_triagem_id      BIGINT UNSIGNED,
  IN  p_metodo_pag      VARCHAR(10),
  OUT p_agendamento_id  BIGINT UNSIGNED
)
BEGIN
  DECLARE v_valor DECIMAL(8,2);

  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF NOT EXISTS (
      SELECT 1 FROM disponibilidades
      WHERE profissional_id = p_profissional_id
        AND dia_semana = DAYOFWEEK(p_data_hora)
        AND TIME(p_data_hora) >= hora_inicio
        AND TIME(p_data_hora) <  hora_fim) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Profissional não atende neste dia/horário.';
  END IF;

  START TRANSACTION;

  INSERT INTO agendamentos (paciente_id, profissional_id, triagem_id, data_hora, modalidade, canal_origem)
  VALUES (p_paciente_id, p_profissional_id, p_triagem_id, p_data_hora,
          COALESCE(p_modalidade, 'teleconsulta'), COALESCE(p_canal, 'app'));
  SET p_agendamento_id = LAST_INSERT_ID();

  SELECT valor_consulta INTO v_valor FROM profissionais WHERE id = p_profissional_id;

  INSERT INTO pagamentos (agendamento_id, valor, metodo, status)
  VALUES (p_agendamento_id,
          IF(p_metodo_pag = 'convenio', 0, v_valor),
          COALESCE(p_metodo_pag, 'pix'),
          IF(p_metodo_pag = 'convenio', 'pago', 'pendente'));

  IF p_canal = 'autoatendimento' THEN
    INSERT INTO autoatendimentos (usuario_id, servico, canal, resolvido)
    SELECT usuario_id, 'agendamento', 'app', TRUE FROM pacientes WHERE id = p_paciente_id;
  END IF;

  COMMIT;
END$$

-- ---------------------------------------------------------------------
-- Cancelamento (com estorno se já foi pago)
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_cancelar_agendamento(
  IN p_agendamento_id BIGINT UNSIGNED,
  IN p_motivo         VARCHAR(255)
)
BEGIN
  DECLARE v_status VARCHAR(15);

  SELECT status INTO v_status FROM agendamentos WHERE id = p_agendamento_id;

  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Agendamento não encontrado.';
  ELSEIF v_status NOT IN ('agendado','confirmado') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Só é possível cancelar agendamentos ativos.';
  END IF;

  UPDATE agendamentos
     SET status = 'cancelado', motivo_cancelamento = p_motivo
   WHERE id = p_agendamento_id;

  UPDATE pagamentos
     SET status = IF(status = 'pago', 'estornado', status)
   WHERE agendamento_id = p_agendamento_id;
END$$

-- ---------------------------------------------------------------------
-- Início da teleconsulta: cria o registro de consulta e o link da sala
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_iniciar_consulta(
  IN  p_agendamento_id BIGINT UNSIGNED,
  OUT p_consulta_id    BIGINT UNSIGNED
)
BEGIN
  IF (SELECT status FROM agendamentos WHERE id = p_agendamento_id) NOT IN ('agendado','confirmado') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Agendamento não está apto a iniciar.';
  END IF;

  INSERT INTO consultas (agendamento_id, inicio, sala_video)
  VALUES (p_agendamento_id, NOW(),
          CONCAT('https://meet.jit.si/telemed-', p_agendamento_id, '-', SUBSTRING(MD5(RAND()), 1, 8)));
  SET p_consulta_id = LAST_INSERT_ID();

  UPDATE agendamentos SET status = 'em_andamento' WHERE id = p_agendamento_id;
END$$

-- ---------------------------------------------------------------------
-- Finalização: grava o prontuário e fecha o agendamento
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_finalizar_consulta(
  IN p_consulta_id BIGINT UNSIGNED,
  IN p_anamnese    TEXT,
  IN p_diagnostico VARCHAR(255),
  IN p_cid10       VARCHAR(6),
  IN p_conduta     TEXT
)
BEGIN
  UPDATE consultas
     SET fim = NOW(), anamnese = p_anamnese, diagnostico = p_diagnostico,
         cid10 = p_cid10, conduta = p_conduta
   WHERE id = p_consulta_id;

  UPDATE agendamentos a
  JOIN consultas c ON c.agendamento_id = a.id
     SET a.status = 'realizado'
   WHERE c.id = p_consulta_id;
END$$

-- ---------------------------------------------------------------------
-- Relatório gerencial de um mês
-- ---------------------------------------------------------------------
CREATE PROCEDURE sp_relatorio_mensal(IN p_ano INT, IN p_mes INT)
BEGIN
  DECLARE v_ini DATETIME DEFAULT MAKEDATE(p_ano, 1) + INTERVAL (p_mes - 1) MONTH;
  DECLARE v_fim DATETIME DEFAULT MAKEDATE(p_ano, 1) + INTERVAL p_mes MONTH;

  -- 1) Resumo de agendamentos
  SELECT COUNT(*) AS total,
         SUM(status='realizado') AS realizados,
         SUM(status='cancelado') AS cancelados,
         SUM(status='faltou')    AS faltas,
         SUM(modalidade='teleconsulta') AS teleconsultas
  FROM agendamentos
  WHERE data_hora >= v_ini AND data_hora < v_fim;

  -- 2) Faturamento
  SELECT metodo, COUNT(*) AS qtd, SUM(valor) AS total
  FROM pagamentos
  WHERE status = 'pago' AND pago_em >= v_ini AND pago_em < v_fim
  GROUP BY metodo;

  -- 3) Triagens por classificação de risco
  SELECT classificacao_risco, COUNT(*) AS qtd
  FROM triagens
  WHERE data_hora >= v_ini AND data_hora < v_fim
  GROUP BY classificacao_risco
  ORDER BY FIELD(classificacao_risco,'vermelho','laranja','amarelo','verde','azul');
END$$

DELIMITER ;
