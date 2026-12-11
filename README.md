# Student Management System - DevOps Project (v4)

Containers: frontend (Nginx), backend (Flask API), db (MySQL) + Jenkins (CI/CD).

## Website
- Home page with sliding banner, portal cards, live statistics
- Sliding Sign In / Sign Up panel
- 3 portals (same colour theme): Admin, Teacher, Student

### Demo accounts (created automatically on first start)
| Portal  | Email               | Password    |
|---------|---------------------|-------------|
| Admin   | admin@school.com    | admin123    |
| Teacher | teacher@school.com  | teacher123  |
| Student | student@school.com  | student123  |

Other demo users: imran@school.com (teacher, password teacher123),
ayesha@school.com, hina@school.com, hamza@school.com ... (students, password student123).
New students and teachers can register from the Sign Up page. Admin accounts cannot self-register.

## 1. Run locally
    docker compose down -v        # needed when upgrading from an older version
    docker compose up -d --build
Open http://localhost (wait about 40 seconds on first start while MySQL initialises)

## 2. Push to GitHub
    git init
    git add .
    git commit -m "Student Management System v4"
    git branch -M main
    git remote add origin https://github.com/<USERNAME>/student-project.git
    git push -u origin main

## 3. Jenkins
    cd jenkins
    docker compose up -d --build
    docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
Open http://localhost:8080 and install the suggested plugins.

## 4. Pipeline job
- New Item -> Pipeline
- Definition: Pipeline script from SCM -> Git -> your repo URL -> branch main
- Script Path: Jenkinsfile -> Save -> Build Now
Jenkinsfile polls GitHub every 2 minutes (pollSCM). Push any change and a new build starts.
The build number is shown in the sidebar footer of every portal.

## Production note
Change SECRET_KEY (docker-compose.yml) and the demo passwords before any real use.
