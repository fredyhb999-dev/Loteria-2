$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$fallos = 0

function Ok($texto) { Write-Host "  OK    $texto" -ForegroundColor Green }
function Falla($texto) { Write-Host "  FALLA $texto" -ForegroundColor Red; $script:fallos++ }
function Seccion($texto) { Write-Host ""; Write-Host $texto -ForegroundColor Yellow }

function Leer($rel) {
  $ruta = Join-Path $raiz $rel
  if (-not (Test-Path -LiteralPath $ruta)) { return $null }
  return [System.IO.File]::ReadAllText($ruta, [System.Text.Encoding]::UTF8)
}

Write-Host ""
Write-Host "Lotería 2 · verificación" -ForegroundColor Cyan
Write-Host ""

Seccion "1. Archivos base"
$archivos = @(
  "index.html", "juego.html", "tele.html", "panel.html",
  "assets\estilos.css", "assets\datos.js", "assets\nucleo.js", "assets\base.js",
  "assets\entrada.js", "assets\preparacion.js", "assets\ganadores.js",
  "assets\control.js", "assets\juego.js", "assets\tele.js", "assets\panel.js",
  "assets\rimas1.json", "assets\rimas2.json", "assets\reloj.png", "assets\icono.ico",
  "assets\reversos\reverso1.jpg", "assets\reversos\reverso2.jpg", "assets\reversos\reverso3.jpg",
  "assets\reversos\reverso4.jpg", "assets\reversos\reverso5.jpg",
  "assets\icono.png", "assets\fondos\celular.jpg", "assets\fondos\tele.jpg",
  "firestore.rules", "README.md", "docs\reglas.md",
  "docs\publicar.md", "docs\rimas.md", "docs\pruebas.md"
)
foreach ($rel in $archivos) {
  $ruta = Join-Path $raiz $rel
  if (Test-Path -LiteralPath $ruta) { Ok $rel } else { Falla "Falta $rel" }
}

$paginas = @(Get-ChildItem -LiteralPath $raiz -Filter *.html | ForEach-Object { $_.Name } | Where-Object { $_ -notin @("index.html", "juego.html", "tele.html", "panel.html") })
if ($paginas.Count -gt 0) { Falla "Páginas que no deberían existir: $($paginas -join ', ')" } else { Ok "Solo existen las cuatro páginas previstas" }
$antesViejos = $fallos
foreach ($viejo in @("mando.html", "assets\mando.js", "assets\guia.js")) {
  if (Test-Path -LiteralPath (Join-Path $raiz $viejo)) { Falla "No debe existir $viejo" }
}
if ($fallos -eq $antesViejos) { Ok "Sin páginas ni scripts del mando o la guía" }

Seccion "2. Cartas"
$cartasMal = 0
for ($n = 1; $n -le 40; $n++) {
  $rel = "assets\cartas\{0:D2}.jpg" -f $n
  $ruta = Join-Path $raiz $rel
  if (-not (Test-Path -LiteralPath $ruta)) { Falla "Falta $rel"; $cartasMal++ }
  elseif ((Get-Item -LiteralPath $ruta).Length -lt 10KB) { Falla "Carta muy pequeña: $rel"; $cartasMal++ }
}
if ($cartasMal -eq 0) { Ok "40 cartas presentes" }

Seccion "3. Rimas"
foreach ($archivoRimas in @("assets\rimas1.json", "assets\rimas2.json")) {
  try {
    $rimas = Get-Content -LiteralPath (Join-Path $raiz $archivoRimas) -Raw -Encoding UTF8 | ConvertFrom-Json
    $claves = @($rimas.PSObject.Properties.Name)
    $faltan = @()
    for ($n = 1; $n -le 40; $n++) {
      $clave = "{0:D2}" -f $n
      if ($claves -notcontains $clave) { $faltan += $clave }
    }
    if ($faltan.Count -gt 0) { Falla "Faltan rimas en ${archivoRimas}: $($faltan -join ', ')" }
    else { Ok "40 rimas declaradas en $archivoRimas" }
  } catch {
    Falla "$archivoRimas no es válido: $($_.Exception.Message)"
  }
}

Seccion "4. JavaScript"
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  Get-ChildItem -LiteralPath (Join-Path $raiz "assets") -Filter *.js | ForEach-Object {
    $salida = & node --check $_.FullName 2>&1
    if ($LASTEXITCODE -ne 0) { Falla "JS con error: $($_.Name)"; Write-Host ($salida | Out-String) }
    else { Ok "JS $($_.Name)" }
  }
} else {
  Falla "Node no está instalado; no se pudo revisar el JavaScript"
}

Seccion "5. HTML"
$paginasEsperadas = @{
  "index.html" = @{
    "Scripts" = @("assets/datos.js", "assets/nucleo.js", "assets/base.js", "assets/entrada.js");
    "Marcas" = @("id=`"entradaContenido`"", "data-estado-base", "Lotería 2")
  };
  "juego.html" = @{
    "Scripts" = @("assets/datos.js", "assets/nucleo.js", "assets/base.js", "assets/preparacion.js", "assets/ganadores.js", "assets/control.js", "assets/juego.js");
    "Marcas" = @("id=`"app`"", "id=`"cartaCompleta`"", "id=`"cartaCompletaImg`"", "id=`"modal`"", "id=`"modalTitulo`"", "id=`"modalTexto`"", "id=`"modalCancelar`"", "id=`"modalOk`"", "id=`"modalGane`"", "id=`"ganeTitulo`"", "id=`"ganeTexto`"", "id=`"ganeOk`"", "id=`"avisoJuego`"", "Lotería 2")
  };
  "tele.html" = @{
    "Scripts" = @("assets/datos.js", "assets/nucleo.js", "assets/base.js", "assets/preparacion.js", "assets/ganadores.js", "assets/control.js", "assets/tele.js");
    "Marcas" = @("id=`"app`"", "id=`"cartaViva`"", "id=`"anuncioGanador`"", "id=`"fuegos`"", "id=`"anuncioKicker`"", "id=`"anuncioTitulo`"", "id=`"anuncioDetalle`"", "id=`"anuncioPie`"", "id=`"rankingTele`"", "id=`"rankingTeleDetalle`"", "id=`"teleModos`"", "id=`"modosTele`"", "id=`"cartaTimerTele`"", "id=`"cuentaPanel`"", "id=`"cuentaNum`"", "id=`"qrPanel`"", "id=`"btnSonido`"", "id=`"btnPantallaCompleta`"", "data-invitados", "data-entro", "data-pozo", "data-listos", "data-fuera", "Lotería 2")
  };
  "panel.html" = @{
    "Scripts" = @("assets/datos.js", "assets/nucleo.js", "assets/base.js", "assets/preparacion.js", "assets/control.js", "assets/panel.js");
    "Marcas" = @("id=`"formInvitado`"", "id=`"nombreInvitado`"", "id=`"listaInvitados`"", "id=`"btnVaciar`"", "id=`"adminSelect`"", "id=`"btnAsignarAdmin`"", "id=`"adminActual`"", "id=`"precioTabla`"", "id=`"btnGuardarPrecio`"", "id=`"pctLinea`"", "id=`"pctEsquina`"", "id=`"pctTache`"", "id=`"pctMarco`"", "id=`"pctAbsoluto`"", "id=`"btnGuardarPct`"", "id=`"modoCarta`"", "id=`"segundosCarta`"", "id=`"btnGuardarModoCarta`"", "id=`"rimasVersion`"", "id=`"vozTele`"", "id=`"btnGuardarRimasVoz`"", "id=`"reversoCarta`"", "id=`"btnGuardarReverso`"", "id=`"previewReverso`"", "id=`"btnComenzarJuego`"", "id=`"urlEntrada`"", "id=`"btnCopiar`"", "id=`"estadoPanel`"", "id=`"avisoPanel`"", "id=`"avisoAjustes`"", "id=`"avisoNueva`"", "Lotería 2")
  }
}
foreach ($h in $paginasEsperadas.Keys) {
  $txt = Leer $h
  if ($null -eq $txt) { continue }
  if ($txt -notmatch "<!DOCTYPE html>" -or $txt -notmatch "</html>") { Falla "HTML incompleto: $h" }
  else { Ok "HTML $h" }

  foreach ($s in $paginasEsperadas[$h]["Scripts"]) {
    if ($txt -notmatch ("src=`"" + [regex]::Escape($s) + "`"")) { Falla "$h no carga $s" }
  }
  foreach ($m in $paginasEsperadas[$h]["Marcas"]) {
    if (-not $txt.Contains($m)) { Falla "$h no contiene $m" }
  }

  foreach ($m in [regex]::Matches($txt, '(?:src|href)="(assets/[^"]+)"')) {
    $rel = $m.Groups[1].Value.Replace("/", "\")
    if (-not (Test-Path -LiteralPath (Join-Path $raiz $rel))) { Falla "$h apunta a un archivo que falta: $($m.Groups[1].Value)" }
  }
}

Seccion "6. Base de datos y textos"
$nucleo = Leer "assets\nucleo.js"
if ($nucleo -notmatch 'projectId:\s*"loteria-2"') { Falla "nucleo.js no apunta al proyecto loteria-2" } else { Ok "Proyecto Firebase: loteria-2" }
foreach ($col in @('juego:\s*"juego"', 'gente:\s*"gente"', 'tableros:\s*"tableros"')) {
  if ($nucleo -notmatch $col) { Falla "nucleo.js no declara la colección $col" }
}
$reglas = Leer "firestore.rules"
foreach ($col in @("/juego/", "/gente/", "/tableros/")) {
  if ($reglas -notmatch [regex]::Escape($col)) { Falla "firestore.rules no cubre $col" }
}
if ($reglas -match "lot_") { Falla "firestore.rules menciona colecciones viejas lot_" } else { Ok "Reglas de Firestore para juego, gente y tableros" }

$texto = ""
$archivosTexto = @(Get-ChildItem -LiteralPath $raiz -Filter *.html) + @(Get-ChildItem -LiteralPath (Join-Path $raiz "assets") -Filter *.js)
foreach ($f in $archivosTexto) {
  $texto += "`n--- $($f.Name) ---`n" + [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
}
$prohibidos = @(
  "mando.html", "guia.js", "mando.js", "lot_yo", "lot_gane", "navidad-mision",
  "lot_estado", "lot_gente", "lot_ronda", "lot_tableros", "lot_apuestas",
  "lot_eventos", "lot_ajustes", "betTele", "data-dentro", "data-faltan",
  "vitrina", "Año Nuevo", "apuesta", "presencia", "latido"
)
$encontrados = @()
foreach ($p in $prohibidos) {
  if ($texto.IndexOf($p, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $encontrados += $p }
}
if ($encontrados.Count -gt 0) { Falla "Quedan restos de la versión anterior: $($encontrados -join ', ')" }
else { Ok "Sin restos de apuestas, mando, guía, presencia ni proyecto viejo" }

$js = $texto
if ($js -notmatch 'lot2_yo') { Falla "No se encontró la clave local lot2_yo" } else { Ok "Clave local: lot2_yo" }
if ($js -notmatch 'lot2_gane') { Falla "No se encontró la clave local lot2_gane" } else { Ok "Clave local: lot2_gane" }
if ($js -notmatch 'lot2_auto_marca') { Falla "No se encontró el toque especial de Fredy (lot2_auto_marca)" } else { Ok "Toque especial de Fredy: lot2_auto_marca" }
if ($js -notmatch 'data-accion="juego-nuevo"') { Falla "El celular del encargado no tiene el botón de juego nuevo" } else { Ok "Comenzar juego nuevo en el celular del encargado" }

Write-Host ""
if ($fallos -eq 0) {
  Write-Host "Verificación en verde." -ForegroundColor Green
  exit 0
} else {
  Write-Host "$fallos fallo(s)." -ForegroundColor Red
  exit 1
}
