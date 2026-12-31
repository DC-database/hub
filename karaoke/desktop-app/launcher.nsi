; Small "Home Karaoke.exe" for copying file by file (25 MB limit): joins files\part1..5 the first time, then opens the app.
Unicode true
!include "LogicLib.nsh"
!define APP "Home Karaoke"
!define VER "1.2.1"
!define EXE "$INSTDIR\${APP}.exe"
Name "${APP}"
OutFile "dist\launcher\Home Karaoke.exe"
Icon "dist\.icon-ico\icon.ico"
InstallDir "$LOCALAPPDATA\Home Karaoke Portable"
RequestExecutionLevel user
SilentInstall silent
VIProductVersion "1.2.1.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP}"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "${APP}"
Section
  ClearErrors
  FileOpen $0 "$INSTDIR\ready.txt" r
  ${IfNot} ${Errors}
    FileRead $0 $1
    FileClose $0
    ${If} $1 == "${VER}"
    ${AndIf} ${FileExists} "${EXE}"
      Exec '"${EXE}" "--home=$EXEDIR"'
      Quit
    ${EndIf}
  ${EndIf}
  ${IfNot} ${FileExists} "$EXEDIR\files\part5.bin"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Keep the 'files' folder next to Home Karaoke.exe, then open it again."
    Quit
  ${EndIf}
  InitPluginsDir
  nsExec::Exec '"$SYSDIR\cmd.exe" /c copy /b /y "$EXEDIR\files\part1.bin"+"$EXEDIR\files\part2.bin"+"$EXEDIR\files\part3.bin"+"$EXEDIR\files\part4.bin"+"$EXEDIR\files\part5.bin" "$PLUGINSDIR\unpack.exe"'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "Couldn't get Home Karaoke ready. Check that this PC has about 500 MB free, then try again."
    Quit
  ${EndIf}
  ExecWait '"$PLUGINSDIR\unpack.exe" /home=$EXEDIR'
SectionEnd
