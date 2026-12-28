#!/bin/sh
# Reúne las migraciones en supabase/instalar.sql, para pegarlas de una vez en el SQL Editor.
cd "$(dirname "$0")" || exit 1
{
  echo '-- FRAMECUT: todas las tablas, para pegar una sola vez en el SQL Editor de Supabase.'
  echo '-- Generado por supabase/generar-instalar.sh. Si algo falla, no se aplica nada.'
  echo 'begin;'
  for file in migrations/*.sql; do
    printf '\n-- %s\n' "$(basename "$file")"
    cat "$file"
  done
  printf '\ncommit;\n'
} > instalar.sql
