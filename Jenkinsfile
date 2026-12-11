pipeline {
    agent any

    triggers {
        // Webhook na ho to har 2 minute me GitHub check karega
        pollSCM('H/2 * * * *')
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build Images') {
            steps {
                sh 'docker compose -p student build'
            }
        }

        stage('Deploy') {
            steps {
                sh 'docker compose -p student up -d'
            }
        }

        stage('Test') {
            steps {
                sh '''
                  for i in $(seq 1 30); do
                    if curl -sf http://host.docker.internal:5000/health && curl -sf http://host.docker.internal/api/public/stats; then
                      echo "Backend + Frontend OK"; exit 0
                    fi
                    sleep 3
                  done
                  echo "Health check FAILED"; exit 1
                '''
            }
        }
    }

    post {
        success { echo "Build #${env.BUILD_NUMBER} SUCCESS - website live: http://localhost" }
        failure { echo "Build #${env.BUILD_NUMBER} FAILED" }
    }
}
