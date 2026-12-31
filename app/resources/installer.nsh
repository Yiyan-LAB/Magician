; 安裝檔的附加步驟（package.json 的 nsis.include）。
; 打包工具會在使用者資料夾另外存一份安裝檔（資料夾名是 package.json 的 name 加上 -updater）。
; Magician 用不到那一份：裝完就清掉，解除安裝時也清。

!macro magicianCleanInstallerCopy
  ${if} $installMode == "all"
    SetShellVarContext current
  ${endif}
  RMDir /r "$LOCALAPPDATA\magician-updater"
  ${if} $installMode == "all"
    SetShellVarContext all
  ${endif}
!macroend

!macro customInstall
  !insertmacro magicianCleanInstallerCopy
!macroend

!macro customUnInstall
  !insertmacro magicianCleanInstallerCopy
!macroend
