; User-level registration for Windows Open With and Default Apps.
; The user still chooses whether ChalkViewPDF becomes the default PDF application.
!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\ChalkViewPDF.exe" "FriendlyAppName" "ChalkViewPDF"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\ChalkViewPDF.exe\DefaultIcon" "" "$INSTDIR\ChalkViewPDF.exe,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\ChalkViewPDF.exe\SupportedTypes" ".pdf" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\ChalkViewPDF.exe\shell\open\command" "" '$\"$INSTDIR\ChalkViewPDF.exe$\" $\"%1$\"'
  WriteRegStr SHELL_CONTEXT "Software\ChalkViewPDF\Capabilities" "ApplicationName" "ChalkViewPDF"
  WriteRegStr SHELL_CONTEXT "Software\ChalkViewPDF\Capabilities" "ApplicationDescription" "Offline PDF reader for touch displays"
  WriteRegStr SHELL_CONTEXT "Software\ChalkViewPDF\Capabilities" "ApplicationIcon" "$INSTDIR\ChalkViewPDF.exe,0"
  WriteRegStr SHELL_CONTEXT "Software\ChalkViewPDF\Capabilities\FileAssociations" ".pdf" "ChalkViewPDF.PDF"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "ChalkViewPDF" "Software\ChalkViewPDF\Capabilities"
!macroend

!macro customUnInstall
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Applications\ChalkViewPDF.exe"
  DeleteRegKey SHELL_CONTEXT "Software\ChalkViewPDF"
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "ChalkViewPDF"
!macroend
