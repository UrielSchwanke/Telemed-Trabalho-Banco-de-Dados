-- =====================================================================
--  TELEMED+  |  Arquivo 03 - Gerador de dados em massa ("Big Data")
--  Rode depois do 01 e do 02.
--
--  Gera dados sintéticos e coerentes entre si (pacientes, médicos,
--  triagens, agendamentos, consultas, prescrições, pagamentos,
--  avaliações, autoatendimento, sinais vitais e logs).
--
--  Tudo é feito "em conjunto" (INSERT ... SELECT), sem loop linha a linha,
--  por isso milhões de linhas levam poucos minutos.
--
--  O "aleatório" usa CRC32 do número da linha: os dados são sempre
--  os mesmos a cada execução (reprodutível — bom para relatório).
--
--  >>> No MySQL Workbench, aumente o timeout antes de rodar:
--      Edit > Preferences > SQL Editor > DBMS connection read timeout = 3600
-- =====================================================================
USE telemed;

DROP FUNCTION  IF EXISTS fn_hash;
DROP FUNCTION  IF EXISTS fn_dia_util;
DROP PROCEDURE IF EXISTS sp_gerar_dados;

DELIMITER $$

-- Número pseudoaleatório 0..(p_max-1) a partir de (linha, "semente")
CREATE FUNCTION fn_hash(p_n BIGINT, p_salt VARCHAR(10), p_max INT)
RETURNS INT DETERMINISTIC NO SQL
RETURN MOD(CRC32(CONCAT(p_salt, '-', p_n)), p_max)$$

-- Dia útil a partir de 2024-01-01 (segunda-feira) + k dias; pula fim de semana
CREATE FUNCTION fn_dia_util(p_k INT)
RETURNS DATE DETERMINISTIC NO SQL
RETURN DATE('2024-01-01') + INTERVAL (p_k + CASE MOD(p_k, 7) WHEN 5 THEN 2 WHEN 6 THEN 1 ELSE 0 END) DAY$$

CREATE PROCEDURE sp_gerar_dados(
  IN p_pacientes     INT,   -- ex.: 50000
  IN p_profissionais INT,   -- ex.: 800
  IN p_agendamentos  INT,   -- ex.: 500000
  IN p_sinais        INT,   -- ex.: 3000000
  IN p_autoatend     INT,   -- ex.: 300000
  IN p_logs          INT    -- ex.: 1000000
)
BEGIN
  -- senha de todos os usuários gerados: senha123 (hash scrypt, igual ao da API)
  DECLARE v_hash VARCHAR(255) DEFAULT
    'scrypt$a1b2c3d4e5f60718293a4b5c6d7e8f90$74d4a0f1c672ef546d2a89284a989060c79a514e724470fa726d6cdca54758096ab324e4777a93d686e47843f05bd47995a4be9a518a3fe4a2474a25dd64adef';
  DECLARE v_lote   INT DEFAULT 1000000;
  DECLARE v_feito  BIGINT DEFAULT 0;
  DECLARE v_qtd    INT;
  DECLARE v_resto  INT;
  DECLARE v_dias    INT DEFAULT DATEDIFF(CURDATE() + INTERVAL 4 MONTH, '2024-01-01'); -- agenda vai até +4 meses
  DECLARE v_passado INT DEFAULT DATEDIFF(CURDATE(), '2024-01-01') - 6;                -- histórico até hoje

  SET @carga_massa = 1;                       -- desliga validações dos triggers
  SET FOREIGN_KEY_CHECKS = 0;

  -- -------------------------------------------------------------------
  -- Tabela auxiliar de sequência 1..1.000.000
  -- -------------------------------------------------------------------
  DROP TABLE IF EXISTS aux_seq;
  CREATE TABLE aux_seq (n INT UNSIGNED PRIMARY KEY) ENGINE=InnoDB;
  INSERT INTO aux_seq (n)
  WITH RECURSIVE d AS (SELECT 0 AS x UNION ALL SELECT x + 1 FROM d WHERE x < 9)
  SELECT a.x + b.x*10 + c.x*100 + e.x*1000 + f.x*10000 + g.x*100000 + 1
  FROM d a, d b, d c, d e, d f, d g;

  -- -------------------------------------------------------------------
  -- 1. Usuários: 1 admin + profissionais + pacientes
  -- -------------------------------------------------------------------
  INSERT INTO usuarios (nome, email, senha_hash, cpf, telefone, data_nascimento, sexo, tipo, aceite_lgpd_em, criado_em)
  VALUES ('Administrador', 'admin@telemed.com', v_hash, '00000000000', '19999990000', '1990-01-01', 'O', 'admin', NOW(), '2023-12-01');

  INSERT INTO usuarios (nome, email, senha_hash, cpf, telefone, data_nascimento, sexo, tipo, aceite_lgpd_em, criado_em)
  SELECT CONCAT(IF(fn_hash(n,'sx',2)=0,'Dra. ','Dr. '),
                ELT(1+fn_hash(n,'pn',20),'Ana','Bruno','Carla','Daniel','Eduarda','Felipe','Gabriela','Henrique','Isabela','João',
                    'Karina','Lucas','Mariana','Nicolas','Olívia','Pedro','Renata','Samuel','Thaís','Vinícius'), ' ',
                ELT(1+fn_hash(n,'ps',20),'Silva','Santos','Oliveira','Souza','Lima','Pereira','Costa','Ferreira','Almeida','Ribeiro',
                    'Carvalho','Gomes','Martins','Araújo','Rocha','Barbosa','Mendes','Nunes','Moura','Teixeira')),
         CONCAT('prof', n, '@telemed.com'),
         v_hash,
         LPAD(90000000000 + n, 11, '0'),
         CONCAT('1998', LPAD(fn_hash(n,'tel',10000000), 7, '0')),
         DATE('1960-01-01') + INTERVAL fn_hash(n,'nasc',13000) DAY,
         IF(fn_hash(n,'sx',2)=0,'F','M'),
         'profissional',
         '2024-01-01',
         DATE('2023-06-01') + INTERVAL fn_hash(n,'cad',200) DAY
  FROM aux_seq WHERE n <= p_profissionais;

  INSERT INTO usuarios (nome, email, senha_hash, cpf, telefone, data_nascimento, sexo, tipo, aceite_lgpd_em, criado_em)
  SELECT CONCAT(ELT(1+fn_hash(n,'nn',30),'Alice','Arthur','Beatriz','Bernardo','Camila','Caio','Débora','Davi','Elisa','Enzo',
                    'Fernanda','Gustavo','Helena','Heitor','Júlia','Lorenzo','Laura','Matheus','Manuela','Miguel',
                    'Natália','Otávio','Patrícia','Rafael','Sofia','Theo','Valentina','Vitor','Yasmin','Lara'), ' ',
                ELT(1+fn_hash(n,'s1',25),'Silva','Santos','Oliveira','Souza','Rodrigues','Ferreira','Alves','Pereira','Lima','Gomes',
                    'Costa','Ribeiro','Martins','Carvalho','Almeida','Lopes','Soares','Fernandes','Vieira','Barbosa',
                    'Rocha','Dias','Nascimento','Andrade','Moreira'), ' ',
                ELT(1+fn_hash(n,'s2',10),'Prado','Campos','Freitas','Cardoso','Ramos','Pinto','Cunha','Machado','Reis','Duarte')),
         CONCAT('paciente', n, '@email.com'),
         v_hash,
         LPAD(10000000000 + n, 11, '0'),
         CONCAT('199', LPAD(fn_hash(n,'tel',100000000), 8, '0')),
         DATE('1940-01-01') + INTERVAL fn_hash(n,'nasc',30000) DAY,
         ELT(1+fn_hash(n,'sx',100) DIV 49, 'F','M','O'),   -- ~49% F, ~49% M, ~2% O
         'paciente',
         DATE('2024-01-01') + INTERVAL fn_hash(n,'cad',700) DAY,
         DATE('2024-01-01') + INTERVAL fn_hash(n,'cad',700) DAY
  FROM aux_seq WHERE n <= p_pacientes;

  -- -------------------------------------------------------------------
  -- 2. Profissionais + grade de atendimento (seg a sex)
  -- -------------------------------------------------------------------
  INSERT INTO profissionais (usuario_id, especialidade_id, conselho, numero_registro, uf_registro, valor_consulta)
  SELECT u.id, x.esp,
         CASE x.esp WHEN 6 THEN 'CRP' WHEN 12 THEN 'CRN' WHEN 15 THEN 'CREFITO' ELSE 'CRM' END,
         LPAD(100000 + x.n, 6, '0'),
         ELT(1+fn_hash(x.n,'uf',6),'SP','SP','SP','MG','RJ','PR'),
         120 + 10 * fn_hash(x.n,'val',29)                      -- R$120 a R$400
  FROM (SELECT n, IF(n <= 15, n, 1 + fn_hash(n,'esp',15)) AS esp
        FROM aux_seq WHERE n <= p_profissionais) x
  JOIN usuarios u ON u.email = CONCAT('prof', x.n, '@telemed.com');

  INSERT INTO disponibilidades (profissional_id, dia_semana, hora_inicio, hora_fim, duracao_min)
  SELECT p.id, s.n + 1,
         IF(fn_hash(p.id,'turno',3)=2, '13:00:00', '08:00:00'),
         IF(fn_hash(p.id,'turno',3)=1, '12:00:00', '18:00:00'),
         30
  FROM profissionais p
  JOIN aux_seq s ON s.n BETWEEN 1 AND 5;     -- dia_semana 2..6 = seg..sex

  -- índice auxiliar: n-ésimo profissional de cada especialidade
  DROP TABLE IF EXISTS aux_prof;
  CREATE TABLE aux_prof (
    especialidade_id SMALLINT UNSIGNED, rn INT, id INT UNSIGNED, total INT,
    PRIMARY KEY (especialidade_id, rn));
  INSERT INTO aux_prof
  SELECT especialidade_id,
         ROW_NUMBER() OVER (PARTITION BY especialidade_id ORDER BY id),
         id,
         COUNT(*)     OVER (PARTITION BY especialidade_id)
  FROM profissionais;

  -- -------------------------------------------------------------------
  -- 3. Pacientes
  -- -------------------------------------------------------------------
  INSERT INTO pacientes (usuario_id, cartao_sus, convenio_id, tipo_sanguineo, alergias, cidade, uf)
  SELECT u.id,
         IF(fn_hash(u.id,'sus',10) < 7, LPAD(fn_hash(u.id,'sus2',2000000000), 15, '7'), NULL),
         1 + fn_hash(u.id,'conv',8),
         ELT(1+fn_hash(u.id,'sang',8),'O+','O+','A+','A+','B+','O-','A-','AB+'),
         ELT(1+fn_hash(u.id,'alg',12),NULL,NULL,NULL,NULL,NULL,NULL,NULL,'Dipirona','Penicilina','Lactose','AAS','Frutos do mar'),
         ELT(1+fn_hash(u.id,'cid',12),'Campinas','Campinas','Campinas','São Paulo','São Paulo','Valinhos','Vinhedo',
             'Hortolândia','Sumaré','Indaiatuba','Belo Horizonte','Curitiba'),
         'SP'
  FROM usuarios u WHERE u.tipo = 'paciente';
  UPDATE pacientes SET uf = 'MG' WHERE cidade = 'Belo Horizonte';
  UPDATE pacientes SET uf = 'PR' WHERE cidade = 'Curitiba';

  -- -------------------------------------------------------------------
  -- 4. Triagens do autoatendimento (~40% do nº de agendamentos)
  -- -------------------------------------------------------------------
  SET v_qtd = LEAST(ROUND(p_agendamentos * 0.4), 1000000);

  INSERT INTO triagens (paciente_id, data_hora, queixa_principal, pontuacao, classificacao_risco, encaminhamento, especialidade_sugerida_id)
  SELECT 1 + fn_hash(n,'tpac',p_pacientes),
         TIMESTAMP(fn_dia_util(fn_hash(n,'tdia',v_passado))) + INTERVAL (7 + fn_hash(n,'th',14)) HOUR + INTERVAL fn_hash(n,'tm',60) MINUTE,
         ELT(1+fn_hash(n,'tq',10),'Estou com febre há 2 dias','Dor de cabeça forte','Tosse persistente','Dor nas costas',
             'Crises de ansiedade','Manchas na pele','Dor de garganta','Cansaço o tempo todo','Dor no peito','Falta de ar'),
         CASE r.cls WHEN 1 THEN 1+fn_hash(n,'pt',11) WHEN 2 THEN 12+fn_hash(n,'pt',23) WHEN 3 THEN 35+fn_hash(n,'pt',25)
                    WHEN 4 THEN 60+fn_hash(n,'pt',30) ELSE 70+fn_hash(n,'pt',50) END,
         ELT(r.cls,'azul','verde','amarelo','laranja','vermelho'),
         ELT(r.cls,'autocuidado','teleconsulta','teleconsulta','presencial','emergencia'),
         1 + fn_hash(n,'tesp',15)
  FROM (SELECT n,
               CASE WHEN fn_hash(n,'cls',100) < 30 THEN 1 WHEN fn_hash(n,'cls',100) < 65 THEN 2
                    WHEN fn_hash(n,'cls',100) < 85 THEN 3 WHEN fn_hash(n,'cls',100) < 96 THEN 4 ELSE 5 END AS cls
        FROM aux_seq WHERE n <= v_qtd) r;

  INSERT IGNORE INTO triagem_sintomas (triagem_id, sintoma_id, intensidade)
  SELECT t.id, 1 + fn_hash(t.id * 10 + k.n, 'sint', 24), 1 + fn_hash(t.id * 10 + k.n, 'int', 10)
  FROM triagens t
  JOIN aux_seq k ON k.n <= 1 + fn_hash(t.id,'qs',3);           -- 1 a 3 sintomas

  -- -------------------------------------------------------------------
  -- 5. Agendamentos
  --    5a) vindos da triagem (mesmo paciente, especialidade sugerida, 1-5 dias depois)
  -- -------------------------------------------------------------------
  INSERT INTO agendamentos (paciente_id, profissional_id, triagem_id, data_hora, modalidade, canal_origem, criado_em)
  SELECT t.paciente_id,
         ap.id,
         t.id,
         TIMESTAMP(DATE(t.data_hora) + INTERVAL (1 + fn_hash(t.id,'gap',5)) DAY)
           + INTERVAL (8 + fn_hash(t.id,'ah',9)) HOUR + INTERVAL (30 * fn_hash(t.id,'am',2)) MINUTE,
         IF(t.encaminhamento = 'presencial', 'presencial', 'teleconsulta'),
         'autoatendimento',
         t.data_hora
  FROM triagens t
  JOIN (SELECT especialidade_id, MAX(total) AS total FROM aux_prof GROUP BY especialidade_id) tot
       ON tot.especialidade_id = t.especialidade_sugerida_id
  JOIN aux_prof ap
       ON ap.especialidade_id = t.especialidade_sugerida_id
      AND ap.rn = 1 + fn_hash(t.id,'aprof', tot.total)
  WHERE t.encaminhamento IN ('teleconsulta','presencial');

  -- fim de semana -> segunda-feira
  UPDATE agendamentos
     SET data_hora = data_hora + INTERVAL IF(DAYOFWEEK(data_hora)=7, 2, 1) DAY
   WHERE DAYOFWEEK(data_hora) IN (1,7);

  --    5b) agendamentos diretos (sem triagem), em lotes de até 1 milhão
  SET v_resto = p_agendamentos - (SELECT COUNT(*) FROM agendamentos);
  SET v_feito = 0;
  WHILE v_resto > 0 DO
    SET v_qtd = LEAST(v_resto, v_lote);
    INSERT INTO agendamentos (paciente_id, profissional_id, data_hora, modalidade, canal_origem, criado_em)
    SELECT 1 + fn_hash(n + v_feito,'apac',p_pacientes),
           1 + fn_hash(n + v_feito,'aprf',p_profissionais),
           TIMESTAMP(fn_dia_util(fn_hash(n + v_feito,'adia',v_dias)))
             + INTERVAL (8 + fn_hash(n + v_feito,'ah',9)) HOUR + INTERVAL (30 * fn_hash(n + v_feito,'am',2)) MINUTE,
           IF(fn_hash(n + v_feito,'mod',100) < 70, 'teleconsulta', 'presencial'),
           ELT(1 + fn_hash(n + v_feito,'can',10) DIV 4, 'app','app','central'),   -- 40% app, 40% app, 20% central
           LEAST(NOW(), TIMESTAMP(fn_dia_util(fn_hash(n + v_feito,'adia',v_dias))) - INTERVAL (1 + fn_hash(n + v_feito,'ant',30)) DAY)
    FROM aux_seq WHERE n <= v_qtd;
    SET v_feito = v_feito + v_qtd;
    SET v_resto = v_resto - v_qtd;
  END WHILE;

  -- status coerente com a data (passado x futuro)
  UPDATE agendamentos
     SET status = CASE
           WHEN data_hora < NOW() THEN
             CASE WHEN fn_hash(id,'st',100) < 74 THEN 'realizado'
                  WHEN fn_hash(id,'st',100) < 86 THEN 'cancelado'
                  ELSE 'faltou' END
           ELSE IF(fn_hash(id,'st',100) < 70, 'agendado', IF(fn_hash(id,'st',100) < 92, 'confirmado', 'cancelado'))
         END;
  UPDATE agendamentos
     SET motivo_cancelamento = ELT(1+fn_hash(id,'mot',5),'Imprevisto pessoal','Melhorou dos sintomas',
                                   'Conflito de horário','Problema de conexão','Remarcado com outro profissional')
   WHERE status = 'cancelado';

  -- -------------------------------------------------------------------
  -- 6. Consultas realizadas (prontuário)
  -- -------------------------------------------------------------------
  INSERT INTO consultas (agendamento_id, inicio, fim, sala_video, anamnese, diagnostico, cid10, conduta)
  SELECT a.id,
         a.data_hora + INTERVAL fn_hash(a.id,'atr',10) MINUTE,
         a.data_hora + INTERVAL (fn_hash(a.id,'atr',10) + 15 + fn_hash(a.id,'dur',30)) MINUTE,
         IF(a.modalidade='teleconsulta', CONCAT('https://meet.jit.si/telemed-', a.id), NULL),
         'Paciente relata queixa principal conforme triagem. Sem outras intercorrências.',
         ELT(1+d.k,'Infecção de vias aéreas superiores','Hipertensão essencial','Diabetes tipo 2','Ansiedade generalizada',
             'Episódio depressivo','Lombalgia','Cefaleia tensional','Dermatite','Gastrite','Rinite alérgica',
             'Faringite aguda','Asma','Hipotireoidismo','Enxaqueca','Check-up de rotina'),
         ELT(1+d.k,'J06.9','I10','E11','F41.1','F32','M54.5','G44.2','L30.9','K29.7','J30.4',
             'J02.9','J45','E03.9','G43','Z00.0'),
         ELT(1+fn_hash(a.id,'cond',4),'Orientações gerais e retorno em 30 dias.','Prescrição medicamentosa e reavaliação.',
             'Solicitação de exames complementares.','Encaminhamento para especialista.')
  FROM agendamentos a
  JOIN (SELECT id, fn_hash(id,'diag',15) AS k FROM agendamentos WHERE status = 'realizado') d ON d.id = a.id;

  -- Prescrições (~60% das consultas, 1 ou 2 itens)
  INSERT INTO prescricoes (consulta_id, medicamento, dosagem, posologia, duracao_dias, criado_em)
  SELECT c.id,
         ELT(1+fn_hash(c.id * 3 + s.n,'med',12),'Dipirona','Paracetamol','Amoxicilina','Losartana','Metformina','Sertralina','Omeprazol',
             'Loratadina','Ibuprofeno','Levotiroxina','Salbutamol','Escitalopram'),
         ELT(1+fn_hash(c.id * 3 + s.n,'med',12),'500 mg','750 mg','500 mg','50 mg','850 mg','50 mg','20 mg','10 mg','400 mg','50 mcg','100 mcg/dose','10 mg'),
         ELT(1+fn_hash(c.id + s.n,'pos',4),'1 vez ao dia','2 vezes ao dia','A cada 8 horas','Se necessário'),
         ELT(1+fn_hash(c.id + s.n,'dd',4), 5, 7, 30, 90),
         c.fim
  FROM consultas c
  JOIN aux_seq s ON s.n <= 1 + fn_hash(c.id,'qp',2)
  WHERE fn_hash(c.id,'tempresc',10) < 6;

  -- Exames (~30% das consultas)
  INSERT INTO exames_solicitados (consulta_id, exame, status)
  SELECT id,
         ELT(1+fn_hash(id,'ex',8),'Hemograma completo','Glicemia de jejum','Hemoglobina glicada','TSH',
             'Perfil lipídico','Raio-X de tórax','Eletrocardiograma','Ultrassom abdominal'),
         IF(inicio < NOW() - INTERVAL 15 DAY, 'resultado_disponivel', 'solicitado')
  FROM consultas WHERE fn_hash(id,'temex',10) < 3;

  -- -------------------------------------------------------------------
  -- 7. Pagamentos
  -- -------------------------------------------------------------------
  INSERT INTO pagamentos (agendamento_id, valor, metodo, status, pago_em)
  SELECT a.id,
         IF(pa.convenio_id = 1, p.valor_consulta, 0),                    -- 1 = Particular
         IF(pa.convenio_id = 1, ELT(1+fn_hash(a.id,'met',3),'pix','cartao','boleto'), 'convenio'),
         CASE a.status WHEN 'realizado' THEN 'pago' WHEN 'faltou' THEN 'pago'
                       WHEN 'cancelado' THEN IF(fn_hash(a.id,'est',2)=0,'estornado','pendente')
                       ELSE IF(fn_hash(a.id,'pp',2)=0,'pago','pendente') END,
         CASE WHEN a.status IN ('realizado','faltou') THEN a.criado_em + INTERVAL 1 HOUR
              WHEN a.status = 'cancelado' THEN a.criado_em + INTERVAL 1 HOUR
              ELSE IF(fn_hash(a.id,'pp',2)=0, a.criado_em + INTERVAL 1 HOUR, NULL) END
  FROM agendamentos a
  JOIN pacientes pa     ON pa.id = a.paciente_id
  JOIN profissionais p  ON p.id  = a.profissional_id;
  UPDATE pagamentos SET pago_em = NULL WHERE status = 'pendente';

  -- -------------------------------------------------------------------
  -- 8. Avaliações (~50% das consultas) e nota média dos profissionais
  -- -------------------------------------------------------------------
  INSERT INTO avaliacoes (consulta_id, nota, comentario, criado_em)
  SELECT id,
         ELT(1+fn_hash(id,'nota',20), 5,5,5,5,5,5,5,5,4,4,4,4,4,3,3,3,2,2,1,5),
         ELT(1+fn_hash(id,'com',6),'Ótimo atendimento!','Médico muito atencioso.',NULL,
             'Consulta rápida e objetiva.','A conexão caiu algumas vezes.',NULL),
         fim + INTERVAL 2 HOUR
  FROM consultas WHERE fn_hash(id,'temav',2) = 0;

  UPDATE profissionais p
  JOIN (SELECT a.profissional_id, ROUND(AVG(av.nota),2) AS media, COUNT(*) AS qtd
        FROM avaliacoes av
        JOIN consultas c    ON c.id = av.consulta_id
        JOIN agendamentos a ON a.id = c.agendamento_id
        GROUP BY a.profissional_id) x ON x.profissional_id = p.id
  SET p.nota_media = x.media, p.total_avaliacoes = x.qtd;

  -- -------------------------------------------------------------------
  -- 9. Autoatendimento (outros serviços além da triagem)
  -- -------------------------------------------------------------------
  INSERT INTO autoatendimentos (usuario_id, servico, canal, data_hora, duracao_seg, resolvido)
  SELECT pa.usuario_id, 'triagem', 'app', t.data_hora, 60 + fn_hash(t.id,'dur',240), TRUE
  FROM triagens t JOIN pacientes pa ON pa.id = t.paciente_id;

  SET v_resto = p_autoatend;
  SET v_feito = 0;
  WHILE v_resto > 0 DO
    SET v_qtd = LEAST(v_resto, v_lote);
    INSERT INTO autoatendimentos (usuario_id, servico, canal, data_hora, duracao_seg, resolvido)
    SELECT p_profissionais + 1 + 1 + fn_hash(n + v_feito,'uu',p_pacientes),   -- ids dos usuários-paciente
           ELT(1+fn_hash(n + v_feito,'srv',7),'agendamento','cancelamento','reagendamento','segunda_via',
               'resultado_exame','faq','chat'),
           ELT(1+fn_hash(n + v_feito,'ch',10),'app','app','app','app','app','web','web','totem','whatsapp','whatsapp'),
           TIMESTAMP(DATE('2024-01-01') + INTERVAL fn_hash(n + v_feito,'adt',v_passado) DAY)
             + INTERVAL fn_hash(n + v_feito,'ahr',86400) SECOND,
           20 + fn_hash(n + v_feito,'adur',600),
           fn_hash(n + v_feito,'res',100) < 82
    FROM aux_seq WHERE n <= v_qtd;
    SET v_feito = v_feito + v_qtd;
    SET v_resto = v_resto - v_qtd;
  END WHILE;

  -- -------------------------------------------------------------------
  -- 10. Sinais vitais (tabela particionada - maior volume do banco)
  -- -------------------------------------------------------------------
  SET v_resto = p_sinais;
  SET v_feito = 0;
  WHILE v_resto > 0 DO
    SET v_qtd = LEAST(v_resto, v_lote);
    INSERT INTO sinais_vitais (paciente_id, data_hora, tipo, valor, origem)
    SELECT 1 + fn_hash(n + v_feito,'svp',p_pacientes),
           TIMESTAMP(DATE('2024-01-01') + INTERVAL fn_hash(n + v_feito,'svd',v_passado) DAY)
             + INTERVAL fn_hash(n + v_feito,'svh',86400) SECOND,
           ELT(1+x.t,'frequencia_cardiaca','spo2','pressao_sistolica','pressao_diastolica','temperatura','glicemia'),
           CASE x.t
             WHEN 0 THEN 55 + fn_hash(n + v_feito,'v',66)                    -- 55-120 bpm
             WHEN 1 THEN 88 + fn_hash(n + v_feito,'v',13)                    -- 88-100 %
             WHEN 2 THEN 95 + fn_hash(n + v_feito,'v',76)                    -- 95-170 mmHg
             WHEN 3 THEN 60 + fn_hash(n + v_feito,'v',46)                    -- 60-105 mmHg
             WHEN 4 THEN 35.5 + fn_hash(n + v_feito,'v',41) / 10             -- 35.5-39.5 °C
             ELSE        70 + fn_hash(n + v_feito,'v',181)                   -- 70-250 mg/dL
           END,
           IF(fn_hash(n + v_feito,'ori',10) < 6, 'dispositivo', 'manual')
    FROM (SELECT n, fn_hash(n + v_feito,'svt',6) AS t FROM aux_seq WHERE n <= v_qtd) x;
    SET v_feito = v_feito + v_qtd;
    SET v_resto = v_resto - v_qtd;
  END WHILE;

  -- -------------------------------------------------------------------
  -- 11. Logs de auditoria (tabela particionada)
  -- -------------------------------------------------------------------
  SET v_resto = p_logs;
  SET v_feito = 0;
  WHILE v_resto > 0 DO
    SET v_qtd = LEAST(v_resto, v_lote);
    INSERT INTO logs_auditoria (usuario_id, acao, tabela, registro_id, detalhes, ip, data_hora)
    SELECT 1 + fn_hash(n + v_feito,'lu',p_pacientes + p_profissionais + 1),
           ELT(1+fn_hash(n + v_feito,'la',6),'LOGIN','LOGIN','LOGIN','VIEW_PRONTUARIO','UPDATE','LOGOUT'),
           NULL, NULL, NULL,
           CONCAT('177.', fn_hash(n + v_feito,'i1',256), '.', fn_hash(n + v_feito,'i2',256), '.', fn_hash(n + v_feito,'i3',256)),
           TIMESTAMP(DATE('2024-01-01') + INTERVAL fn_hash(n + v_feito,'ld',v_passado) DAY)
             + INTERVAL fn_hash(n + v_feito,'lh',86400) SECOND
    FROM aux_seq WHERE n <= v_qtd;
    SET v_feito = v_feito + v_qtd;
    SET v_resto = v_resto - v_qtd;
  END WHILE;

  DROP TABLE IF EXISTS aux_seq;
  DROP TABLE IF EXISTS aux_prof;
  SET FOREIGN_KEY_CHECKS = 1;
  SET @carga_massa = 0;

  -- Resumo do que foi gerado
  SELECT 'usuarios' AS tabela, COUNT(*) AS linhas FROM usuarios
  UNION ALL SELECT 'pacientes',          COUNT(*) FROM pacientes
  UNION ALL SELECT 'profissionais',      COUNT(*) FROM profissionais
  UNION ALL SELECT 'disponibilidades',   COUNT(*) FROM disponibilidades
  UNION ALL SELECT 'triagens',           COUNT(*) FROM triagens
  UNION ALL SELECT 'triagem_sintomas',   COUNT(*) FROM triagem_sintomas
  UNION ALL SELECT 'agendamentos',       COUNT(*) FROM agendamentos
  UNION ALL SELECT 'consultas',          COUNT(*) FROM consultas
  UNION ALL SELECT 'prescricoes',        COUNT(*) FROM prescricoes
  UNION ALL SELECT 'exames_solicitados', COUNT(*) FROM exames_solicitados
  UNION ALL SELECT 'pagamentos',         COUNT(*) FROM pagamentos
  UNION ALL SELECT 'avaliacoes',         COUNT(*) FROM avaliacoes
  UNION ALL SELECT 'autoatendimentos',   COUNT(*) FROM autoatendimentos
  UNION ALL SELECT 'sinais_vitais',      COUNT(*) FROM sinais_vitais
  UNION ALL SELECT 'logs_auditoria',     COUNT(*) FROM logs_auditoria;
END$$

DELIMITER ;

-- =====================================================================
-- EXECUÇÃO
-- Escolha UMA das chamadas abaixo.
-- =====================================================================

-- Teste rápido (~1 minuto, ~150 mil linhas):
-- CALL sp_gerar_dados(5000, 100, 30000, 50000, 20000, 30000);

-- Versão "Big Data" (~5 a 15 minutos, ~6 milhões de linhas):
CALL sp_gerar_dados(50000, 800, 500000, 3000000, 300000, 1000000);

ANALYZE TABLE usuarios, pacientes, profissionais, triagens, agendamentos,
              consultas, pagamentos, avaliacoes, autoatendimentos, sinais_vitais, logs_auditoria;
