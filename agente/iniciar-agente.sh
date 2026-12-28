#!/bin/sh
# Abre o agente do Levantamento (deixe este terminal aberto enquanto usa o site).
# Usa o Java que ja esta instalado. Nao muda nada no Java.
cd "$(dirname "$0")" || exit 1
exec java -jar agente-levantamento.jar
