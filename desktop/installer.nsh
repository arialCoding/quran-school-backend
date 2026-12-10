; Allow inbound LAN connections for the packaged host without asking the user
; to edit Windows Firewall manually. Runs elevated because the NSIS installer
; is per-machine.

!macro customInstall
  ExecWait 'netsh advfirewall firewall delete rule name="Quran School"'
  ExecWait 'netsh advfirewall firewall add rule name="Quran School" dir=in action=allow program="$INSTDIR\Quran School.exe" enable=yes profile=private,domain description="Quran School local LAN host"'
!macroend

!macro customUnInstall
  ExecWait 'netsh advfirewall firewall delete rule name="Quran School"'
!macroend
