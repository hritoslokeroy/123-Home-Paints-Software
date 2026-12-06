!ifndef BUILD_UNINSTALLER
  !include "LogicLib.nsh"
  !include "MUI2.nsh"
  !include "nsDialogs.nsh"
  !include "StrFunc.nsh"

  !ifndef VISUALIZER_INSTALLER_SERIAL_DIGEST
    ; SHA-256 of the uppercase serial without separators, encoded as UTF-16LE.
    !define VISUALIZER_INSTALLER_SERIAL_DIGEST "315af2ae12cfc9122ee0c64c292fe6dcf8a8961c7cecba0a0269b087c269c6d0"
  !endif

  ${StrRep}
  ${StrCase}

  Var VisualizerSerialField

  Function CheckVisualizerSerial
    Exch $0
    Push $1
    Push $2
    Push $3
    Push $4

    ${StrRep} $0 $0 "-" ""
    ${StrRep} $0 $0 " " ""
    ${StrCase} $0 $0 "U"
    StrLen $1 $0
    StrCpy $4 0

    ${If} $1 = 20
      ; Hash the UTF-16LE text, excluding the terminator.
      IntOp $1 $1 * 2
      System::Alloc 32
      Pop $2
      ${If} $2 P<> 0
        System::Call 'crypt32::CryptHashCertificate2(w "SHA256", i 0, p 0, w r0, i r1, p r2, *i 32) i.r3'
        ${If} $3 = 1
          ; Convert the digest to hex without line breaks.
          System::Call 'crypt32::CryptBinaryToStringW(p r2, i 32, i 0x4000000c, w .r0, *i 65) i.r3'
          ${If} $3 = 1
          ${AndIf} $0 == "${VISUALIZER_INSTALLER_SERIAL_DIGEST}"
            StrCpy $4 1
          ${EndIf}
        ${EndIf}
        System::Free $2
      ${EndIf}
    ${EndIf}

    StrCpy $0 $4
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Exch $0
  FunctionEnd

  Function ShowVisualizerSerialPage
    !insertmacro MUI_HEADER_TEXT "Serial key" "Enter your serial key to install 123 Home Visualizer."
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == "error"
      MessageBox MB_OK|MB_ICONSTOP "Setup could not open the serial key page. Please restart the installer."
      SetErrorLevel 2
      Quit
    ${EndIf}

    ${NSD_CreateLabel} 0 6u 100% 12u "Serial key"
    Pop $0
    ${NSD_CreateText} 0 22u 100% 14u ""
    Pop $VisualizerSerialField
    ${NSD_CreateLabel} 0 42u 100% 14u "Enter the four groups of five characters from your serial key."
    Pop $0
    ${NSD_SetFocus} $VisualizerSerialField
    nsDialogs::Show
  FunctionEnd

  Function ConfirmVisualizerSerial
    ${NSD_GetText} $VisualizerSerialField $0
    Push $0
    Call CheckVisualizerSerial
    Pop $0
    ${If} $0 != 1
      MessageBox MB_OK|MB_ICONEXCLAMATION "Enter a valid serial key to continue."
      ${NSD_SetFocus} $VisualizerSerialField
      Abort
    ${EndIf}
  FunctionEnd

  !macro customPageAfterChangeDir
    Page custom ShowVisualizerSerialPage ConfirmVisualizerSerial
  !macroend

  !macro customInit
    ${If} ${Silent}
      ReadEnvStr $0 "VISUALIZER_INSTALLER_SERIAL"
      Push $0
      Call CheckVisualizerSerial
      Pop $0
      ${If} $0 != 1
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
  !macroend
!endif
