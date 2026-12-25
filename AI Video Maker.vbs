' Запуск AI Video Maker как приложения: сервер стартует скрытно, окно — Chromium/Edge в режиме --app.
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "node """ & dir & "\server.mjs"" --app", 0, False
