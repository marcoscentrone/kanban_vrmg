@echo off
rem Abre o agente do Levantamento (deixe esta janela aberta enquanto usa o site).
rem Usa o Java que ja esta instalado (o mesmo do VRImplantacao). Nao muda nada no Java.
title Agente do Levantamento
cd /d "%~dp0"
java -jar agente-levantamento.jar
pause
