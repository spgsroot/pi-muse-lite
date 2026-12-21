@echo off
setlocal DisableDelayedExpansion
for %%I in ("%~dp0..") do set "ROOT=%%~fI"
for %%I in (node.exe) do set "NODE=%%~$PATH:I"
if not defined NODE (
  echo Node.js 24 required. 1>&2
  exit /b 1
)
if not exist "%~dp0context-url" (
  echo Run npm ci and npm run setup in the pi-muse-lite directory first. 1>&2
  exit /b 1
)
set "PI_CODING_AGENT_DIR=%ROOT%\agent"
set "PI_CODING_AGENT_SESSION_DIR=%PI_CODING_AGENT_DIR%\sessions"
set "PI_OFFLINE=1"
set "NO_PROXY=127.0.0.1,localhost,::1"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "PATH=%USERPROFILE%\.pi\agent\bin;%PATH%"
set "PICLI=%ROOT%\node_modules\@earendil-works\pi-coding-agent\dist\cli.js"
set /p CTX_MODULE=<"%~dp0context-url"
set "FLAGS=--offline --no-approve --no-extensions -e builtin:mcp --no-skills --no-prompt-templates --no-context-files --no-themes --model bxd/muse-glimmer-uncensored"
if not "%MUSE_GUARD%"=="0" set FLAGS=%FLAGS% -e "%ROOT%\guard\index.ts"
if "%MUSE_ACCESS%"=="full" goto full
"%NODE%" --permission --allow-fs-read=* --allow-fs-write="%CD%" --allow-fs-write="%PI_CODING_AGENT_DIR%" --allow-child-process --import "%CTX_MODULE%" "%PICLI%" %FLAGS% --tools read,grep,find,edit,write,mcp__web__browser %*
exit /b %errorlevel%
:full
"%NODE%" --import "%CTX_MODULE%" "%PICLI%" %FLAGS% --tools read,bash,edit,write,mcp__web__browser %*
exit /b %errorlevel%
