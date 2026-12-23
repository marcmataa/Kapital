-- Catálogo de bancos ampliado (Configuración · fase 2): 23 entidades más para `cuentas.entidad`.
-- Solo amplía la lista: las 10 de antes siguen igual, no se toca ninguna fila ni ningún movimiento.
-- `nombre_entidad` da el nombre visible de cada una (crear_banco y completar_onboarding la usan
-- para validar la entidad y para el nombre por defecto). Mismos permisos que antes.
-- Aplicar ANTES de desplegar la web que ofrece estos bancos.

alter table cuentas
  drop constraint cuentas_entidad_check,
  add constraint cuentas_entidad_check check (entidad in (
    'caixabank', 'santander', 'bbva', 'sabadell', 'bankinter',
    'ing', 'unicaja', 'openbank', 'revolut', 'trade_republic',
    'abanca', 'andbank', 'arquia', 'b100', 'banca_march',
    'mediolanum', 'bunq', 'caixa_enginyers', 'caja_rural', 'cajamar',
    'deutsche_bank', 'eurocaja_rural', 'ibercaja', 'imagin', 'kutxabank',
    'laboral_kutxa', 'myinvestor', 'n26', 'paypal', 'pibank',
    'renta4', 'triodos', 'wise'));

create or replace function nombre_entidad(p_entidad text) returns text
language sql immutable set search_path = public as $$
  select case p_entidad
    when 'caixabank'       then 'CaixaBank'
    when 'santander'       then 'Santander'
    when 'bbva'            then 'BBVA'
    when 'sabadell'        then 'Banco Sabadell'
    when 'bankinter'       then 'Bankinter'
    when 'ing'             then 'ING'
    when 'unicaja'         then 'Unicaja'
    when 'openbank'        then 'Openbank'
    when 'revolut'         then 'Revolut'
    when 'trade_republic'  then 'Trade Republic'
    when 'abanca'          then 'Abanca'
    when 'andbank'         then 'Andbank'
    when 'arquia'          then 'Arquia'
    when 'b100'            then 'B100'
    when 'banca_march'     then 'Banca March'
    when 'mediolanum'      then 'Banco Mediolanum'
    when 'bunq'            then 'bunq'
    when 'caixa_enginyers' then 'Caixa d''Enginyers'
    when 'caja_rural'      then 'Caja Rural'
    when 'cajamar'         then 'Cajamar'
    when 'deutsche_bank'   then 'Deutsche Bank'
    when 'eurocaja_rural'  then 'Eurocaja Rural'
    when 'ibercaja'        then 'Ibercaja'
    when 'imagin'          then 'imagin'
    when 'kutxabank'       then 'Kutxabank'
    when 'laboral_kutxa'   then 'Laboral Kutxa'
    when 'myinvestor'      then 'MyInvestor'
    when 'n26'             then 'N26'
    when 'paypal'          then 'PayPal'
    when 'pibank'          then 'Pibank'
    when 'renta4'          then 'Renta 4'
    when 'triodos'         then 'Triodos'
    when 'wise'            then 'Wise'
  end
$$;

revoke execute on function nombre_entidad(text) from public, anon, authenticated;
grant execute on function nombre_entidad(text) to authenticated;
