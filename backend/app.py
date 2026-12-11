import os, time
from flask import Flask, request, jsonify
from flask_cors import CORS
import mysql.connector

app = Flask(__name__)
CORS(app)

def get_db():
    return mysql.connector.connect(
        host=os.getenv("DB_HOST", "db"),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASS", "root"),
        database=os.getenv("DB_NAME", "students"),
    )

def init_db():
    for _ in range(30):  # database ready hone tak wait
        try:
            conn = get_db()
            cur = conn.cursor()
            cur.execute("""CREATE TABLE IF NOT EXISTS students (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(100), course VARCHAR(100))""")
            conn.commit(); conn.close()
            return
        except Exception:
            time.sleep(2)

@app.route("/students", methods=["GET"])
def list_students():
    conn = get_db(); cur = conn.cursor(dictionary=True)
    cur.execute("SELECT * FROM students")
    data = cur.fetchall(); conn.close()
    return jsonify(data)

@app.route("/students", methods=["POST"])
def add_student():
    d = request.json
    conn = get_db(); cur = conn.cursor()
    cur.execute("INSERT INTO students (name, course) VALUES (%s, %s)", (d["name"], d["course"]))
    conn.commit(); conn.close()
    return jsonify({"message": "added"}), 201

@app.route("/students/<int:sid>", methods=["DELETE"])
def delete_student(sid):
    conn = get_db(); cur = conn.cursor()
    cur.execute("DELETE FROM students WHERE id=%s", (sid,))
    conn.commit(); conn.close()
    return jsonify({"message": "deleted"})

@app.route("/health")
def health():
    return "ok"

init_db()
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
