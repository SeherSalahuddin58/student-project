# Student Management System (DevOps Project)

3 containers: frontend (Nginx), backend (Flask), db (MySQL) + 1 Jenkins container.

## 1. App local chalana
    docker compose up -d --build
Browser: http://localhost

## 2. GitHub par push
    git init
    git add .
    git commit -m "first commit"
    git branch -M main
    git remote add origin https://github.com/<USERNAME>/student-project.git
    git push -u origin main

## 3. Jenkins chalana
(Pehle app wala compose band kar den ya ports free rakhein: Jenkins 8080 use karta hai)
    cd jenkins
    docker compose up -d --build
    docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
Browser: http://localhost:8080 -> password daalen -> "Install suggested plugins".

## 4. Pipeline job
- New Item -> Pipeline
- Definition: "Pipeline script from SCM" -> Git -> apna GitHub repo URL -> Branch: main
- Script Path: Jenkinsfile
- Save -> Build Now

## 5. Auto trigger
Jenkinsfile me pollSCM laga hai, har 2 minute me GitHub check hota hai.
Test: index.html me title badlo -> git push -> Jenkins khud build nikalega.

Note: Test stage me host.docker.internal use hua hai. Linux par agar fail ho to
jenkins/docker-compose.yml me yeh add karein:
    extra_hosts:
      - "host.docker.internal:host-gateway"
