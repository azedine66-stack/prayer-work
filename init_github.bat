@echo off
cd /d "E:\Electron\prayer-work"

echo Creation du fichier .gitignore...
(
echo backend/node_modules/
echo backend/target/
echo frontend/node_modules/
) > .gitignore

echo Initialisation et envoi vers GitHub...
git init
git add .
git commit -m "Premier commit : ajout backend et frontend"
git branch -M main
git remote add origin https://github.com/azedine66-stack/prayer-work.git
git push -u origin main

echo Termine !
pause
