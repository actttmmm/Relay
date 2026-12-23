Option Explicit
Dim sh, fs, env, cmd, rc
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
sh.CurrentDirectory = fs.GetParentFolderName(WScript.ScriptFullName)
Set env = sh.Environment("Process")
env("RELAY_HIDDEN_HOST") = "1"
cmd = "node.exe start.mjs"
If Not fs.FileExists("dist\index.html") Or Not fs.FolderExists("node_modules") Then cmd = "cmd.exe /d /c Start.cmd"
If WScript.Arguments.Count = 1 Then
  If WScript.Arguments(0) = "stop" Then cmd = "cmd.exe /d /c Stop.cmd"
End If
rc = sh.Run(cmd, 0, False)
If rc <> 0 Then MsgBox "Relay could not start or stop. Run Start.cmd or Stop.cmd to see details.", 48, "Relay"
