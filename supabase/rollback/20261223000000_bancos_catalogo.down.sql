-- Rollback de 20261223000000_bancos_catalogo.sql: vuelve al catálogo de 10 entidades.
-- Falla (y no cambia nada) si alguna cuenta usa una de las entidades nuevas: antes habría que
-- pasarlas a «Otro» (entidad null) a mano. Desplegar antes la web anterior.

alter table cuentas
  drop constraint cuentas_entidad_check,
  add constraint cuentas_entidad_check check (entidad in (
    'caixabank', 'santander', 'bbva', 'sabadell', 'bankinter',
    'ing', 'unicaja', 'openbank', 'revolut', 'trade_republic'));

create or replace function nombre_entidad(p_entidad text) returns text
language sql immutable set search_path = public as $$
  select case p_entidad
    when 'caixabank'      then 'CaixaBank'
    when 'santander'      then 'Santander'
    when 'bbva'           then 'BBVA'
    when 'sabadell'       then 'Banco Sabadell'
    when 'bankinter'      then 'Bankinter'
    when 'ing'            then 'ING'
    when 'unicaja'        then 'Unicaja'
    when 'openbank'       then 'Openbank'
    when 'revolut'        then 'Revolut'
    when 'trade_republic' then 'Trade Republic'
  end
$$;

revoke execute on function nombre_entidad(text) from public, anon, authenticated;
grant execute on function nombre_entidad(text) to authenticated;
