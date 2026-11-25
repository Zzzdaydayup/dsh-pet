' Restart the watchdog: kill any running watchdog.ps1 powershell processes, then start a fresh
' hidden instance. Must run detached (wscript) so the kill does not touch the caller's shell.
Option Explicit
Dim fso, shell, scriptDir, wmi, procs, p, ps1, cmd, killed
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
ps1 = fso.BuildPath(scriptDir, "watchdog.ps1")

killed = 0
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
Set procs = wmi.ExecQuery("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='powershell.exe'")
For Each p In procs
  If Not IsNull(p.CommandLine) Then
    If InStr(LCase(p.CommandLine), "watchdog.ps1") > 0 Then
      On Error Resume Next
      shell.Run "taskkill /PID " & p.ProcessId & " /F", 0, True
      On Error GoTo 0
      killed = killed + 1
    End If
  End If
Next

WScript.Sleep 2000
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ps1 & """"
shell.Run cmd, 0, False
