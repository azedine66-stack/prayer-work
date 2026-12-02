@echo off
cd /d "E:\Electron\prayer-work"

set /p msg="Entrez votre message de commit : "
if "%msg%"=="" set msg=Mise a jour du code

git add .
git commit -m "%msg%"
git push

pause
