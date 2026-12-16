; Let companion screens (stage display, phone remote, OBS overlay) reach this
; machine. Without an inbound rule Windows Firewall silently refuses the
; connection and a phone on the same Wi-Fi just times out, which is the single
; most common reason those features appear not to work.
;
; The rule is scoped to remoteip=localsubnet, so only devices on the same
; network can connect - never the wider internet - and it is not tied to a
; firewall profile, so it keeps working whether Windows has decided the church
; Wi-Fi is Private or Public.
;
; This is best effort. A per-user install runs unelevated and netsh will fail,
; which is fine: the app detects that case and offers to add the rule itself
; from Settings, with a proper elevation prompt. Failing here must never block
; the install, so nothing is checked and nothing is reported.

; A running Vifug is closed for the update, without asking, and opened again
; afterwards.
;
; electron-builder's own check stops the installer with "Vifug is running,
; click OK to close it", and people did not know what to do: some cancelled,
; some had a copy hidden behind another window that kept its files locked.
; Here the installer asks Vifug to close (it blanks its screens on the way
; out, as when the operator closes it), waits for it, ends it if it is still
; there after about eight seconds, and remembers it was open so customInstall
; can start it again once the new files are in.
;
; The in-app updater runs the installer silently with --force-run, which
; makes electron-builder reopen the app itself, so the reopen here is only for
; an installer someone ran by hand.

Var vifugWasRunning

!macro vifugFindApp _OUT
  nsExec::Exec `%SYSTEMROOT%\System32\cmd.exe /c tasklist /FI "USERNAME eq %USERNAME%" /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO csv | %SYSTEMROOT%\System32\find.exe "${APP_EXECUTABLE_FILENAME}"`
  Pop ${_OUT}
!macroend

!macro customCheckAppRunning
  StrCpy $vifugWasRunning "0"
  !insertmacro vifugFindApp $R0
  ${If} $R0 == 0
    StrCpy $vifugWasRunning "1"
    DetailPrint `Closing ${PRODUCT_NAME} for the update. It opens again when the update is done.`
    ${IfNot} ${isUpdated}
      ; Ask it to close, the way closing its window does.
      nsExec::Exec `%SYSTEMROOT%\System32\cmd.exe /c taskkill /im "${APP_EXECUTABLE_FILENAME}" /fi "USERNAME eq %USERNAME%"`
    ${EndIf}
    StrCpy $R1 0
    ${Do}
      Sleep 500
      IntOp $R1 $R1 + 1
      !insertmacro vifugFindApp $R0
      ${If} $R0 != 0
        ${ExitDo}
      ${EndIf}
      ${If} $R1 >= 16
        ; Still there: end it, with anything it started (ffmpeg for a stream).
        nsExec::Exec `%SYSTEMROOT%\System32\cmd.exe /c taskkill /f /t /im "${APP_EXECUTABLE_FILENAME}" /fi "USERNAME eq %USERNAME%"`
      ${EndIf}
      ${If} $R1 >= 40
        ; Twenty seconds and it will not go: most likely it was started as
        ; administrator. Only then is there anything to ask.
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
        Quit
        StrCpy $R1 16
      ${EndIf}
    ${Loop}
    ; Let Windows release the files it had open.
    Sleep 500
  ${EndIf}
!macroend

!macro customInstall
  ; Vifug Studio: the same Vifug, opened straight into its design window.
  CreateShortCut "$SMPROGRAMS\Vifug Studio.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--studio" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" 0
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Vifug companion screens"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Vifug companion screens" dir=in action=allow program="$INSTDIR\Vifug.exe" enable=yes profile=any remoteip=localsubnet'
  !insertmacro vifugEnsureVcRuntime
  ; Vifug was open when the update started (see customCheckAppRunning): open
  ; it again. A silent install with --force-run is reopened by electron-builder.
  ${If} $vifugWasRunning == "1"
  ${AndIfNot} ${Silent}
    ${StdUtils.ExecShellAsUser} $0 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "open" "--updated"
  ${EndIf}
!macroend

; Microsoft Visual C++ runtime.
;
; Vifug's database module needs VCRUNTIME140.dll. Without it the app does not
; open at all, and plenty of PCs - fresh or tightly managed ones - do not have
; it. The installer carries Microsoft's own vc_redist.x64.exe (put in build/ by
; win-runtime.ts), so this works with no internet, which is how a lot of
; churches install.
;
; Only run when missing, and only after saying why: the redistributable installs
; for the whole machine, so Windows asks for an administrator even though Vifug
; itself installs just for this user. Declining is not fatal - the app also
; carries app-local copies of the DLLs beside the module that needs them - so
; nothing here can fail the install.
;
; Skipped for a silent install (/S): a UAC prompt nobody is watching for is
; worse than relying on the app-local copies.
!macro vifugEnsureVcRuntime
  IfSilent vifug_vc_done

  SetRegView 64
  ClearErrors
  ReadRegDWORD $R0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  SetRegView lastused
  ${If} $R0 == 1
    Goto vifug_vc_done
  ${EndIf}

  MessageBox MB_YESNO|MB_ICONINFORMATION "Vifug needs the Microsoft Visual C++ Runtime, which is not installed on this PC.$\r$\n$\r$\nInstall it now? Windows will ask for permission, because it is shared by other programs on this computer.$\r$\n$\r$\nIt comes with this installer, so no internet is needed." IDNO vifug_vc_declined

  InitPluginsDir
  File "/oname=$PLUGINSDIR\vc_redist.x64.exe" "${BUILD_RESOURCES_DIR}\vc_redist.x64.exe"
  DetailPrint "Installing the Microsoft Visual C++ Runtime..."
  ${StdUtils.ExecShellWaitEx} $R1 $R2 "$PLUGINSDIR\vc_redist.x64.exe" "runas" "/install /passive /norestart"
  ${If} $R1 != "ok"
    ; Usually the Windows permission prompt was refused.
    Goto vifug_vc_declined
  ${EndIf}
  ${StdUtils.WaitForProcEx} $R3 $R2
  ; 0 = installed, 3010 = installed but wants a restart, 1638 = a newer one is already there.
  ${If} $R3 == 0
  ${OrIf} $R3 == 3010
  ${OrIf} $R3 == 1638
    DetailPrint "Microsoft Visual C++ Runtime installed."
    Goto vifug_vc_done
  ${EndIf}
  DetailPrint "The Microsoft Visual C++ Runtime installer returned $R3."

  vifug_vc_declined:
    MessageBox MB_OK|MB_ICONEXCLAMATION "The Microsoft Visual C++ Runtime was not installed.$\r$\n$\r$\nVifug includes its own copy and should still open. If it does not, install the runtime from:$\r$\nhttps://aka.ms/vs/17/release/vc_redist.x64.exe"

  vifug_vc_done:
!macroend

; Leaving a rule behind pointing at a deleted executable is untidy and confusing
; to anyone auditing their firewall later.
!macro customUnInstall
  Delete "$SMPROGRAMS\Vifug Studio.lnk"
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Vifug companion screens"'
!macroend
