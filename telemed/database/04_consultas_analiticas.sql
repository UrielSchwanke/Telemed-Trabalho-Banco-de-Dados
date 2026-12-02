-- =====================================================================
--  TELEMED+  |  Arquivo 04 - Consultas analíticas (Big Data / BI)
--  Use para o relatório e para mostrar o banco funcionando.
-- =====================================================================
USE telemed;

-- 1) Volume total por tabela (tamanho do "Big Data")
SELECT table_name AS tabela,
       table_rows AS linhas_aprox,
       ROUND((data_length + index_length) / 1024 / 1024, 1) AS tamanho_mb
FROM information_schema.tables
WHERE table_schema = 'telemed' AND table_type = 'BASE TABLE'
ORDER BY tamanho_mb DESC;

-- 2) Indicadores por especialidade
SELECT * FROM vw_indicadores_especialidade ORDER BY total_agendamentos DESC;

-- 3) Evolução mensal de agendamentos (série temporal)
SELECT * FROM vw_agendamentos_mensal ORDER BY mes;

-- 4) Taxa de faltas por dia da semana e horário (ajuda a planejar a agenda)
SELECT ELT(x.dia_num,'Dom','Seg','Ter','Qua','Qui','Sex','Sáb') AS dia, x.hora, x.total, x.pct_faltas
FROM (SELECT DAYOFWEEK(data_hora) AS dia_num,
             HOUR(data_hora)      AS hora,
             COUNT(*)             AS total,
             ROUND(100 * AVG(status = 'faltou'), 2) AS pct_faltas
      FROM agendamentos
      WHERE data_hora < NOW()
      GROUP BY dia_num, hora) x
ORDER BY x.dia_num, x.hora;

-- 5) Teleconsulta x presencial: faltas e avaliação
SELECT a.modalidade,
       COUNT(*)                               AS agendamentos,
       ROUND(100 * AVG(a.status = 'faltou'), 2) AS pct_faltas,
       ROUND(AVG(av.nota), 2)                 AS nota_media
FROM agendamentos a
LEFT JOIN consultas c  ON c.agendamento_id = a.id
LEFT JOIN avaliacoes av ON av.consulta_id = c.id
GROUP BY a.modalidade;

-- 6) Funil do autoatendimento: triagem -> encaminhamento -> consulta realizada
SELECT t.classificacao_risco,
       t.encaminhamento,
       COUNT(DISTINCT t.id)                         AS triagens,
       COUNT(DISTINCT a.id)                         AS viraram_agendamento,
       COUNT(DISTINCT IF(a.status='realizado', a.id, NULL)) AS consultas_realizadas
FROM triagens t
LEFT JOIN agendamentos a ON a.triagem_id = t.id
GROUP BY t.classificacao_risco, t.encaminhamento
ORDER BY FIELD(t.classificacao_risco,'vermelho','laranja','amarelo','verde','azul');

-- 7) Sintomas mais relatados na triagem
SELECT s.nome, COUNT(*) AS vezes, ROUND(AVG(ts.intensidade),1) AS intensidade_media
FROM triagem_sintomas ts
JOIN sintomas s ON s.id = ts.sintoma_id
GROUP BY s.id, s.nome
ORDER BY vezes DESC
LIMIT 10;

-- 8) Resolutividade do autoatendimento por serviço e canal
SELECT * FROM vw_autoatendimento_resolutividade ORDER BY acessos DESC;

-- 9) Diagnósticos (CID-10) mais frequentes por faixa etária
SELECT CASE WHEN TIMESTAMPDIFF(YEAR, u.data_nascimento, c.inicio) < 18 THEN '0-17'
            WHEN TIMESTAMPDIFF(YEAR, u.data_nascimento, c.inicio) < 40 THEN '18-39'
            WHEN TIMESTAMPDIFF(YEAR, u.data_nascimento, c.inicio) < 60 THEN '40-59'
            ELSE '60+' END AS faixa_etaria,
       c.cid10, c.diagnostico, COUNT(*) AS casos
FROM consultas c
JOIN agendamentos a ON a.id = c.agendamento_id
JOIN pacientes p    ON p.id = a.paciente_id
JOIN usuarios u     ON u.id = p.usuario_id
GROUP BY faixa_etaria, c.cid10, c.diagnostico
ORDER BY faixa_etaria, casos DESC;

-- 10) Medicamentos mais prescritos
SELECT medicamento, COUNT(*) AS prescricoes
FROM prescricoes GROUP BY medicamento ORDER BY prescricoes DESC;

-- 11) Faturamento mensal por método de pagamento
SELECT DATE_FORMAT(pago_em,'%Y-%m') AS mes, metodo, COUNT(*) AS qtd, SUM(valor) AS total_reais
FROM pagamentos
WHERE status = 'pago'
GROUP BY mes, metodo
ORDER BY mes, metodo;

-- 12) Top 10 profissionais (mínimo de 30 avaliações)
SELECT * FROM vw_ranking_profissionais
WHERE total_avaliacoes >= 30
ORDER BY nota_media DESC, total_avaliacoes DESC
LIMIT 10;

-- 13) Sinais vitais: pacientes com SpO2 baixa (< 92%) nos últimos 90 dias
--     (consulta que usa a PARTIÇÃO do ano corrente — veja o EXPLAIN abaixo)
SELECT sv.paciente_id, u.nome, MIN(sv.valor) AS menor_spo2, COUNT(*) AS medicoes_baixas
FROM sinais_vitais sv
JOIN pacientes p ON p.id = sv.paciente_id
JOIN usuarios u  ON u.id = p.usuario_id
WHERE sv.tipo = 'spo2' AND sv.valor < 92
  AND sv.data_hora >= NOW() - INTERVAL 90 DAY
GROUP BY sv.paciente_id, u.nome
ORDER BY medicoes_baixas DESC
LIMIT 20;

-- 14) Média móvel de 7 dias da frequência cardíaca de um paciente (função de janela)
SELECT DATE(data_hora) AS dia,
       ROUND(AVG(valor),1) AS fc_media_dia,
       ROUND(AVG(AVG(valor)) OVER (ORDER BY DATE(data_hora) ROWS BETWEEN 6 PRECEDING AND CURRENT ROW),1) AS media_movel_7d
FROM sinais_vitais
WHERE paciente_id = 1 AND tipo = 'frequencia_cardiaca'
GROUP BY DATE(data_hora)
ORDER BY dia;

-- 15) Prova de desempenho: o MySQL só lê a partição necessária (partition pruning)
EXPLAIN SELECT COUNT(*) FROM sinais_vitais
WHERE data_hora BETWEEN '2026-01-01' AND '2026-06-30';
-- -> coluna "partitions" deve mostrar apenas p2026

-- 16) Prova de desempenho: uso de índice composto
EXPLAIN SELECT * FROM agendamentos
WHERE profissional_id = 10 AND data_hora >= '2026-11-01'
ORDER BY data_hora;
-- -> "key" deve mostrar idx_ag_prof_data

-- 17) Relatório gerencial pronto (procedure)
CALL sp_relatorio_mensal(2026, 10);

-- =====================================================================
-- Testes das regras de negócio (procedures + triggers)
-- =====================================================================

-- Triagem pelo autoatendimento: dor no peito (8) + falta de ar (7) -> vermelho / emergência
CALL sp_registrar_triagem(1, 'Dor no peito e falta de ar',
     '[{"sintoma_id":4,"intensidade":8},{"sintoma_id":3,"intensidade":7}]', @tri);
SELECT * FROM triagens WHERE id = @tri;

-- Triagem leve: dor de garganta (6x1) + febre (5x2) = 16 pontos -> verde / teleconsulta
CALL sp_registrar_triagem(2, 'Dor de garganta',
     '[{"sintoma_id":18,"intensidade":6},{"sintoma_id":1,"intensidade":5}]', @tri2);
SELECT * FROM triagens WHERE id = @tri2;

-- Agendar no próximo dia útil às 09:15 (ou 14:15) com o profissional 1
SET @dia := CURDATE() + INTERVAL 1 DAY;
SET @dia := @dia + INTERVAL IF(DAYOFWEEK(@dia)=7, 2, IF(DAYOFWEEK(@dia)=1, 1, 0)) DAY;
SET @horario := TIMESTAMP(@dia, IF((SELECT hora_inicio FROM disponibilidades WHERE profissional_id = 1 LIMIT 1) = '13:00:00', '14:15:00', '09:15:00'));
CALL sp_agendar_consulta(2, 1, @horario, 'teleconsulta', 'autoatendimento', @tri2, 'pix', @ag);
SELECT * FROM vw_agenda_profissional WHERE agendamento_id = @ag;

-- Tentar agendar o MESMO horário de novo -> o trigger deve bloquear com erro
-- CALL sp_agendar_consulta(3, 1, @horario, 'teleconsulta', 'app', NULL, 'pix', @ag2);

-- Iniciar e finalizar a teleconsulta, depois avaliar
CALL sp_iniciar_consulta(@ag, @cons);
CALL sp_finalizar_consulta(@cons, 'Odinofagia há 3 dias, sem febre alta.', 'Faringite aguda', 'J02.9', 'Sintomáticos e retorno se piora.');
INSERT INTO avaliacoes (consulta_id, nota, comentario) VALUES (@cons, 5, 'Excelente!');
SELECT nota_media, total_avaliacoes FROM profissionais WHERE id = 1;   -- atualizado pelo trigger

-- Auditoria gerada automaticamente pelo trigger
SELECT * FROM logs_auditoria WHERE tabela = 'agendamentos' AND registro_id = @ag;
