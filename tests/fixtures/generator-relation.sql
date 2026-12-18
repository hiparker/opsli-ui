-- 仅限一次性 OPSLI 测试库，依赖初始化 test_car 元数据，勿在业务库执行
SET NAMES utf8mb4;
UPDATE gen_table_column SET iz_show_list='1',iz_show_form='1',show_type=IF(field_name='produce_data','4','0'),java_type=IF(field_name='produce_data','Date','String'),query_type=IF(field_name='car_name','EQ',NULL)
 WHERE table_id=1561923364129443842 AND field_name IN ('car_name','produce_data','car_type','car_brand','iz_usable');
CREATE TABLE test_maintenance (
 id bigint primary key, work_name varchar(20) not null,car_id bigint not null,tenant_id bigint,deleted char(1) default '0',version int default 0,create_by bigint,create_time datetime,update_by bigint,update_time datetime,ts timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,org_ids varchar(255), INDEX idx_owner(car_id));
INSERT INTO gen_table SELECT 311002,'test_maintenance','test_maintenance',table_type,'车辆保养',jdbc_type,iz_sync,remark,version,create_by,create_time,update_by,update_time FROM gen_table WHERE id=1561923364129443842;
INSERT INTO gen_table_column SELECT (311002000+ROW_NUMBER() OVER(ORDER BY id)),311002,field_name,field_type,field_length,field_precision,field_comments,iz_pk,iz_not_null,iz_show_list,iz_show_form,query_type,java_type,show_type,dict_type_code,sort,validate_type,version,create_by,create_time,update_by,update_time FROM gen_table_column WHERE table_id=1561923364129443842 AND field_name NOT IN ('produce_data','iz_usable','car_brand');
UPDATE gen_table_column SET field_name='car_id',field_type='bigint',field_length=19,field_comments='车辆编号' WHERE table_id=311002 AND field_name='car_type';
UPDATE gen_table_column SET field_name='work_name',field_comments='保养项目' WHERE table_id=311002 AND field_name='car_name';
