; One file, no setup: double-click to open Home Karaoke.
; The first time it unpacks itself (a few seconds), after that it opens right away.
Unicode true
!include "LogicLib.nsh"
!include "FileFunc.nsh"
Var Home ; folder of the file the person opened
!define APP "Home Karaoke"
!define VER "1.2.1"
!define EXE "$INSTDIR\${APP}.exe"
Name "${APP}"
OutFile "dist\Home Karaoke.exe"
Icon "dist\.icon-ico\icon.ico"
InstallDir "$LOCALAPPDATA\Home Karaoke Portable"
RequestExecutionLevel user
SetCompressor /SOLID lzma
AutoCloseWindow true
ShowInstDetails nevershow
Caption "Opening ${APP}..."
SubCaption 3 " "
BrandingText "First time only: getting ready"
Page instfiles
VIProductVersion "1.2.1.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP}"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "${APP}"

Function .onInit
  ${GetParameters} $2
  ${GetOptions} $2 "/home=" $Home
  ${If} ${Errors}
    StrCpy $Home $EXEDIR
  ${EndIf}
  ; ready.txt is written last, so a half-finished unpack is never opened.
  ClearErrors
  FileOpen $0 "$INSTDIR\ready.txt" r
  ${IfNot} ${Errors}
    FileRead $0 $1
    FileClose $0
    ${If} $1 == "${VER}"
    ${AndIf} ${FileExists} "${EXE}"
      Exec '"${EXE}" "--home=$Home"'
      Quit
    ${EndIf}
  ${EndIf}
FunctionEnd

Section
  nsExec::Exec 'taskkill /IM "${APP}.exe" /F /FI "PID ne 0" /FI "WINDOWTITLE eq ${APP}"'
  Delete "$INSTDIR\ready.txt"
  SetOutPath "$INSTDIR"
  File /r "dist\win-unpacked\*.*"
  FileOpen $0 "$INSTDIR\ready.txt" w
  FileWrite $0 "${VER}"
  FileClose $0
  Exec '"${EXE}" "--home=$Home"'
SectionEnd
