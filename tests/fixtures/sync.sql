-- 仅在一次性 OPSLI 测试库中初始化，每个前端使用独立样例
CREATE TABLE qa_sync_recover (id BIGINT NOT NULL PRIMARY KEY, label VARCHAR(40) NULL, extra VARCHAR(100) NULL);
CREATE TABLE qa_sync_add (id BIGINT NOT NULL PRIMARY KEY, label VARCHAR(40) NULL, UNIQUE KEY uq_label (label));
INSERT INTO qa_sync_add VALUES (9123,'保留数据');
CREATE TABLE qa_sync_block (id BIGINT NOT NULL PRIMARY KEY, label VARCHAR(80) NULL);
INSERT INTO qa_sync_block VALUES (9124,'不允许缩短');
INSERT INTO gen_table SELECT idx, n, n, '0', 'QA', 'mysql','0',NULL,0,1,NOW(),1,NOW()
FROM (SELECT 7301 idx, 'qa_sync_add' n UNION ALL SELECT 7302,'qa_sync_new' UNION ALL SELECT 7303,'qa_sync_block' UNION ALL SELECT 7304,'qa_sync_recover') t;
INSERT INTO gen_table_column
SELECT t.id * 10 + seq, t.id, col, kind, len, 0, col, pk, pk, '0','0',NULL,'String','0',NULL,seq,'',0,1,NOW(),1,NOW()
FROM gen_table t CROSS JOIN (SELECT 1 seq, 'id' col, 'bigint' kind, 19 len, '1' pk UNION ALL SELECT 2,'label','varchar',40,'0' UNION ALL SELECT 3,'extra','varchar',100,'0') c
WHERE t.id BETWEEN 7301 AND 7304;

CREATE TABLE qa_sync_ant_recover (id BIGINT NOT NULL PRIMARY KEY, label VARCHAR(40) NULL, extra VARCHAR(100) NULL);
CREATE TABLE qa_sync_ant_add (id BIGINT NOT NULL PRIMARY KEY, label VARCHAR(40) NULL, UNIQUE KEY uq_label (label));
INSERT INTO qa_sync_ant_add VALUES (9123,'保留数据');
CREATE TABLE qa_sync_ant_block (id BIGINT NOT NULL PRIMARY KEY, label VARCHAR(80) NULL);
INSERT INTO qa_sync_ant_block VALUES (9124,'不允许缩短');
INSERT INTO gen_table SELECT idx, n, n, '0', 'QA', 'mysql','0',NULL,0,1,NOW(),1,NOW()
FROM (SELECT 7311 idx, 'qa_sync_ant_add' n UNION ALL SELECT 7312,'qa_sync_ant_new' UNION ALL SELECT 7313,'qa_sync_ant_block' UNION ALL SELECT 7314,'qa_sync_ant_recover') t;
INSERT INTO gen_table_column
SELECT t.id * 10 + seq, t.id, col, kind, len, 0, col, pk, pk, '0','0',NULL,'String','0',NULL,seq,'',0,1,NOW(),1,NOW()
FROM gen_table t CROSS JOIN (SELECT 1 seq, 'id' col, 'bigint' kind, 19 len, '1' pk UNION ALL SELECT 2,'label','varchar',40,'0' UNION ALL SELECT 3,'extra','varchar',100,'0') c
WHERE t.id BETWEEN 7311 AND 7314;
