# Constroi o agente-levantamento.jar (Java 8), com o driver do PostgreSQL dentro.
# Usa o JDK 8 pelo caminho completo: nao instala nada e nao muda JAVA_HOME nem PATH.
# Rodar:  powershell -ExecutionPolicy Bypass -File agente\construir.ps1
#   -Jdk "C:\...\bin"   outra pasta bin de um JDK 8 (padrao: jdk1.8.0_111)
#   -SoTestes           compila e roda os testes, sem montar o .jar
param(
  [string]$Jdk = "C:\Program Files\Java\jdk1.8.0_111\bin",
  [switch]$SoTestes
)
$ErrorActionPreference = "Stop"
$raiz = $PSScriptRoot
$versaoDriver = "42.7.4"
$driver = Join-Path $raiz "lib\postgresql-$versaoDriver.jar"
# Montagem fora do Google Drive: a sincronizacao prende os milhares de arquivos temporarios.
$build = Join-Path $env:TEMP "agente-levantamento-build"
$dist = Join-Path $raiz "dist"

foreach ($exe in "javac.exe", "java.exe", "jar.exe") {
  if (-not (Test-Path (Join-Path $Jdk $exe))) { throw "Nao achei $exe em $Jdk. Informe -Jdk com a pasta bin de um JDK 8." }
}
$javac = Join-Path $Jdk "javac.exe"; $java = Join-Path $Jdk "java.exe"; $jar = Join-Path $Jdk "jar.exe"

# 1. Driver do PostgreSQL (uma vez), conferido pelo SHA-1 publicado no Maven Central.
if (-not (Test-Path $driver)) {
  New-Item -ItemType Directory -Force (Split-Path $driver) | Out-Null
  $url = "https://repo1.maven.org/maven2/org/postgresql/postgresql/$versaoDriver/postgresql-$versaoDriver.jar"
  Write-Host "Baixando o driver do PostgreSQL $versaoDriver..."
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $tmp = "$driver.baixando"
  Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $tmp
  $esperado = (Invoke-WebRequest -UseBasicParsing -Uri "$url.sha1").Content
  if ($esperado -is [byte[]]) { $esperado = [Text.Encoding]::ASCII.GetString($esperado) }
  $esperado = $esperado.Trim().Split(" ")[0].ToLower()
  $obtido = (Get-FileHash -Algorithm SHA1 $tmp).Hash.ToLower()
  if ($obtido -ne $esperado) { Remove-Item $tmp; throw "O driver baixado nao confere (SHA-1 $obtido, esperado $esperado)." }
  Move-Item $tmp $driver
}

# 2. Compila o agente e os testes (Java 8).
if (Test-Path $build) { Remove-Item -Recurse -Force $build }
New-Item -ItemType Directory -Force "$build\classes", "$build\testes" | Out-Null
$fontes = Get-ChildItem (Join-Path $raiz "src\agente") -Filter *.java | ForEach-Object { $_.FullName }
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -cp $driver -d "$build\classes" $fontes
if ($LASTEXITCODE -ne 0) { throw "Falhou ao compilar o agente." }
$testes = Get-ChildItem (Join-Path $raiz "testes\agente") -Filter *.java | ForEach-Object { $_.FullName }
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -cp "$build\classes;$driver" -d "$build\testes" $testes
if ($LASTEXITCODE -ne 0) { throw "Falhou ao compilar os testes." }

# 3. Testes.
& $java -cp "$build\classes;$build\testes;$driver" agente.Testes
if ($LASTEXITCODE -ne 0) { throw "Testes do agente falharam." }
if ($SoTestes) { return }

# 4. Monta o .jar com o driver dentro.
$fat = "$build\jar"
New-Item -ItemType Directory -Force $fat | Out-Null
Push-Location $fat
try {
  & $jar xf $driver
  if ($LASTEXITCODE -ne 0) { throw "Falhou ao abrir o driver." }
  Remove-Item -Force "META-INF\MANIFEST.MF" -ErrorAction SilentlyContinue
} finally { Pop-Location }
Copy-Item -Recurse -Force "$build\classes\agente" "$fat\agente"
"Main-Class: agente.Servidor`r`n" | Set-Content -Encoding ASCII "$build\manifesto.txt"
if (-not (Test-Path $dist)) { New-Item -ItemType Directory -Force $dist | Out-Null }
& $jar cfm "$dist\agente-levantamento.jar" "$build\manifesto.txt" -C $fat .
if ($LASTEXITCODE -ne 0) { throw "Falhou ao montar o .jar." }
Copy-Item -Force (Join-Path $raiz "iniciar-agente.bat"), (Join-Path $raiz "iniciar-agente.sh") $dist
Write-Host "Pronto: $dist\agente-levantamento.jar"
