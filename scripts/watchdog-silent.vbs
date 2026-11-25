' Silent launcher for the dsh-pet-games watchdog.
' Keeps the watchdog detached from any terminal/session so it survives DSH crashes.
' Placed in the user's Startup folder to auto-run at logon.
Dim shell, fso, scriptDir, ps1, cmd
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = fso.BuildPath(scriptDir, "watchdog.ps1")
If Not fso.FileExists(ps1) Then
  ps1 = fso.BuildPath(fso.GetParentFolderName(scriptDir), "watchdog.ps1")
End If
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """"
shell.Run cmd, 0, False
