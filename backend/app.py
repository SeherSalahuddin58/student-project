import os, time, socket
from datetime import date, datetime, timedelta
from decimal import Decimal
from functools import wraps
from flask import Flask, request, jsonify, g
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, BadSignature
import mysql.connector

app = Flask(__name__)
CORS(app)
ser = URLSafeTimedSerializer(os.getenv("SECRET_KEY", "dev-secret-change-me"))

# ------------------------------------------------------------------ helpers
def get_db():
    return mysql.connector.connect(
        host=os.getenv("DB_HOST", "db"), user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASS", "root"), database=os.getenv("DB_NAME", "students"))

def _c(v):
    if isinstance(v, datetime): return v.strftime("%Y-%m-%d %H:%M")
    if isinstance(v, date): return v.isoformat()
    if isinstance(v, Decimal): return float(v)
    return v

def q(sql, params=(), one=False, commit=False):
    conn = get_db(); cur = conn.cursor(dictionary=True)
    try:
        cur.execute(sql, params)
        if commit:
            conn.commit(); return cur.lastrowid
        rows = [{k: _c(v) for k, v in r.items()} for r in cur.fetchall()]
        return (rows[0] if rows else None) if one else rows
    finally:
        cur.close(); conn.close()

def err(m, c=400): return jsonify({"error": m}), c
def hp(p): return generate_password_hash(p, method="pbkdf2:sha256")
def s(v): return (v or "").strip()

def auth(*roles):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            h = request.headers.get("Authorization", "")
            if not h.startswith("Bearer "): return err("Please sign in", 401)
            try: uid = ser.loads(h[7:], max_age=86400)["id"]
            except BadSignature: return err("Session expired, please sign in again", 401)
            u = q("SELECT id,name,email,role,course_id,phone FROM users WHERE id=%s", (uid,), one=True)
            if not u: return err("Account not found", 401)
            if roles and u["role"] not in roles: return err("Access denied for your role", 403)
            g.user = u
            return f(*a, **k)
        return w
    return deco

def owns(course_id):
    if g.user["role"] == "admin": return True
    if not course_id: return False
    return bool(q("SELECT id FROM courses WHERE id=%s AND teacher_id=%s", (course_id, g.user["id"]), one=True))

def session(uid):
    u = q("SELECT id,name,email,role,course_id,phone FROM users WHERE id=%s", (uid,), one=True)
    return jsonify(token=ser.dumps({"id": uid}), user=u)

@app.errorhandler(mysql.connector.IntegrityError)
def integrity(e):
    return err("This record already exists (duplicate email or name) or the data is invalid")

# ------------------------------------------------------------------ database
COURSES = [
    ("DevOps", "4 months", "Linux, Git, Docker, Kubernetes and CI/CD pipelines with Jenkins."),
    ("Python Programming", "3 months", "Python fundamentals, OOP, file handling and small projects."),
    ("Web Development", "4 months", "HTML, CSS, JavaScript and building REST API based web apps."),
    ("Cyber Security", "6 months", "Networking basics, ethical hacking and system hardening."),
    ("Data Science", "6 months", "Data analysis, visualisation and introductory machine learning."),
]

def init_db():
    for attempt in range(40):  # wait until MySQL is ready
        try:
            q("""CREATE TABLE IF NOT EXISTS courses (
                id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) UNIQUE NOT NULL,
                duration VARCHAR(50) DEFAULT '3 months', description TEXT, teacher_id INT NULL)""", commit=True)
            q("""CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL,
                email VARCHAR(120) UNIQUE NOT NULL, password_hash VARCHAR(255) NOT NULL,
                role VARCHAR(10) NOT NULL, course_id INT NULL, phone VARCHAR(30),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE SET NULL)""", commit=True)
            q("""CREATE TABLE IF NOT EXISTS attendance (
                id INT AUTO_INCREMENT PRIMARY KEY, student_id INT NOT NULL, day DATE NOT NULL,
                status VARCHAR(10) NOT NULL, UNIQUE KEY uq (student_id, day),
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE)""", commit=True)
            q("""CREATE TABLE IF NOT EXISTS assignments (
                id INT AUTO_INCREMENT PRIMARY KEY, course_id INT NOT NULL, title VARCHAR(150) NOT NULL,
                description TEXT, due_date DATE, created_by INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE)""", commit=True)
            q("""CREATE TABLE IF NOT EXISTS submissions (
                id INT AUTO_INCREMENT PRIMARY KEY, assignment_id INT NOT NULL, student_id INT NOT NULL,
                note TEXT, submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE KEY uq (assignment_id, student_id),
                FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE)""", commit=True)
            q("""CREATE TABLE IF NOT EXISTS grades (
                id INT AUTO_INCREMENT PRIMARY KEY, student_id INT NOT NULL, course_id INT NOT NULL,
                title VARCHAR(100) NOT NULL, marks DECIMAL(6,2) NOT NULL, total DECIMAL(6,2) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq (student_id, course_id, title),
                FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
                FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE)""", commit=True)
            q("""CREATE TABLE IF NOT EXISTS announcements (
                id INT AUTO_INCREMENT PRIMARY KEY, title VARCHAR(150) NOT NULL, body TEXT,
                audience VARCHAR(10) DEFAULT 'all', author_id INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""", commit=True)
            seed()
            print("Database ready", flush=True)
            return
        except Exception as e:
            print("DB init retry:", e, flush=True)
            time.sleep(2)

def seed():
    if q("SELECT COUNT(*) AS n FROM users", one=True)["n"]: return
    cid = {n: q("INSERT INTO courses (name,duration,description) VALUES (%s,%s,%s)", (n, d, x), commit=True) for n, d, x in COURSES}
    def mk(name, email, pw, role, course=None):
        return q("INSERT INTO users (name,email,password_hash,role,course_id) VALUES (%s,%s,%s,%s,%s)",
                 (name, email, hp(pw), role, cid.get(course)), commit=True)
    mk("System Admin", "admin@school.com", "admin123", "admin")
    t1 = mk("Sara Khan", "teacher@school.com", "teacher123", "teacher")
    t2 = mk("Imran Sheikh", "imran@school.com", "teacher123", "teacher")
    for c, t in [("DevOps", t1), ("Python Programming", t1), ("Web Development", t2), ("Cyber Security", t2)]:
        q("UPDATE courses SET teacher_id=%s WHERE id=%s", (t, cid[c]), commit=True)
    studs = [("Ali Raza", "student@school.com", "DevOps"), ("Ayesha Noor", "ayesha@school.com", "DevOps"),
             ("Hina Malik", "hina@school.com", "DevOps"), ("Hamza Ahmed", "hamza@school.com", "Python Programming"),
             ("Fatima Zahra", "fatima@school.com", "Web Development"), ("Usman Tariq", "usman@school.com", "Cyber Security")]
    ids = [mk(n, e, "student123", "student", c) for n, e, c in studs]
    for i in range(1, 6):
        for sid in ids:
            q("INSERT INTO attendance (student_id,day,status) VALUES (%s,%s,%s)",
              (sid, date.today() - timedelta(days=i), "Present" if (sid + i) % 5 else "Absent"), commit=True)
    a1 = q("INSERT INTO assignments (course_id,title,description,due_date,created_by) VALUES (%s,%s,%s,%s,%s)",
           (cid["DevOps"], "Dockerize a Flask application", "Write a Dockerfile and docker-compose.yml for a small Flask app and upload the repository link.",
            date.today() + timedelta(days=5), t1), commit=True)
    q("INSERT INTO assignments (course_id,title,description,due_date,created_by) VALUES (%s,%s,%s,%s,%s)",
      (cid["DevOps"], "Create a Jenkins pipeline", "Create a Jenkinsfile with build, test and deploy stages.", date.today() + timedelta(days=10), t1), commit=True)
    q("INSERT INTO assignments (course_id,title,description,due_date,created_by) VALUES (%s,%s,%s,%s,%s)",
      (cid["Python Programming"], "Build a CLI calculator", "Menu driven calculator with error handling.", date.today() + timedelta(days=7), t1), commit=True)
    q("INSERT INTO submissions (assignment_id,student_id,note) VALUES (%s,%s,%s)", (a1, ids[0], "Repository link shared in class."), commit=True)
    for sid, m in [(ids[0], 8), (ids[1], 9), (ids[2], 6)]:
        q("INSERT INTO grades (student_id,course_id,title,marks,total) VALUES (%s,%s,%s,%s,%s)", (sid, cid["DevOps"], "Quiz 1", m, 10), commit=True)
    q("INSERT INTO grades (student_id,course_id,title,marks,total) VALUES (%s,%s,%s,%s,%s)", (ids[3], cid["Python Programming"], "Quiz 1", 7, 10), commit=True)
    q("INSERT INTO announcements (title,body,audience,author_id) VALUES (%s,%s,%s,1)",
      ("Welcome to the new term", "Classes start this week. Please check your course page and complete your profile.", "all"), commit=True)
    q("INSERT INTO announcements (title,body,audience,author_id) VALUES (%s,%s,%s,1)",
      ("Mid-term schedule", "Mid-term assessments begin in four weeks. Attendance above 75% is required.", "students"), commit=True)

# ------------------------------------------------------------------ public + auth
@app.get("/health")
def health(): return "ok"

@app.get("/info")
def info(): return jsonify(version=os.getenv("APP_VERSION", "local"), container=socket.gethostname())

@app.get("/public/courses")
def pub_courses(): return jsonify(q("SELECT id,name FROM courses ORDER BY name"))

@app.get("/public/stats")
def pub_stats():
    n = lambda sql: q(sql, one=True)["n"]
    return jsonify(students=n("SELECT COUNT(*) AS n FROM users WHERE role='student'"),
                   teachers=n("SELECT COUNT(*) AS n FROM users WHERE role='teacher'"),
                   courses=n("SELECT COUNT(*) AS n FROM courses"))

@app.post("/register")
def register():
    d = request.json or {}
    name, email, pw, role = s(d.get("name")), s(d.get("email")).lower(), d.get("password") or "", d.get("role")
    if role not in ("student", "teacher"): return err("Please choose Student or Teacher")
    if not name or "@" not in email: return err("Enter a valid name and email address")
    if len(pw) < 6: return err("Password must be at least 6 characters")
    if q("SELECT id FROM users WHERE email=%s", (email,), one=True): return err("This email is already registered")
    uid = q("INSERT INTO users (name,email,password_hash,role,course_id) VALUES (%s,%s,%s,%s,%s)",
            (name, email, hp(pw), role, (d.get("course_id") or None) if role == "student" else None), commit=True)
    return session(uid), 201

@app.post("/login")
def login():
    d = request.json or {}
    u = q("SELECT * FROM users WHERE email=%s", (s(d.get("email")).lower(),), one=True)
    if not u or not check_password_hash(u["password_hash"], d.get("password") or ""): return err("Invalid email or password", 401)
    if d.get("role") and u["role"] != d["role"]: return err(f"This account is not registered as {d['role']}. Choose the correct portal.", 403)
    return session(u["id"])

@app.get("/me")
@auth()
def me(): return jsonify(g.user)

@app.put("/me")
@auth()
def me_update():
    d = request.json or {}
    if not s(d.get("name")): return err("Name is required")
    course = (d.get("course_id") or None) if g.user["role"] == "student" else g.user["course_id"]
    q("UPDATE users SET name=%s, phone=%s, course_id=%s WHERE id=%s", (s(d["name"]), s(d.get("phone")), course, g.user["id"]), commit=True)
    return session(g.user["id"])

@app.post("/me/password")
@auth()
def me_password():
    d = request.json or {}
    u = q("SELECT password_hash FROM users WHERE id=%s", (g.user["id"],), one=True)
    if not check_password_hash(u["password_hash"], d.get("old") or ""): return err("Current password is incorrect")
    if len(d.get("new") or "") < 6: return err("New password must be at least 6 characters")
    q("UPDATE users SET password_hash=%s WHERE id=%s", (hp(d["new"]), g.user["id"]), commit=True)
    return jsonify(message="Password updated")

# ------------------------------------------------------------------ admin: users
STU_SQL = """SELECT u.id,u.name,u.email,u.phone,u.course_id,u.created_at,c.name AS course,
  (SELECT ROUND(100*SUM(a.status='Present')/COUNT(*)) FROM attendance a WHERE a.student_id=u.id) AS att,
  (SELECT ROUND(AVG(100*x.marks/x.total)) FROM grades x WHERE x.student_id=u.id) AS avg_score
  FROM users u LEFT JOIN courses c ON c.id=u.course_id WHERE u.role='student' """

@app.get("/users")
@auth("admin")
def users():
    if request.args.get("role") == "teacher":
        rows = q("SELECT id,name,email,phone,created_at FROM users WHERE role='teacher' ORDER BY id DESC")
        cs = {r["teacher_id"]: r for r in q("SELECT teacher_id, GROUP_CONCAT(name SEPARATOR ', ') AS names, COUNT(*) AS n FROM courses WHERE teacher_id IS NOT NULL GROUP BY teacher_id")}
        for r in rows: r["courses"] = cs.get(r["id"], {}).get("names") or ""; r["course_count"] = cs.get(r["id"], {}).get("n") or 0
        return jsonify(rows)
    return jsonify(q(STU_SQL + "ORDER BY u.id DESC"))

@app.post("/users")
@auth("admin")
def user_add():
    d = request.json or {}
    role, email = d.get("role"), s(d.get("email")).lower()
    if role not in ("student", "teacher"): return err("Invalid role")
    if not s(d.get("name")) or "@" not in email: return err("Enter a valid name and email")
    if len(d.get("password") or "") < 6: return err("Password must be at least 6 characters")
    uid = q("INSERT INTO users (name,email,password_hash,role,course_id,phone) VALUES (%s,%s,%s,%s,%s,%s)",
            (s(d["name"]), email, hp(d["password"]), role, d.get("course_id") or None, s(d.get("phone"))), commit=True)
    return jsonify(id=uid), 201

@app.put("/users/<int:uid>")
@auth("admin")
def user_upd(uid):
    d = request.json or {}
    if not s(d.get("name")) or "@" not in s(d.get("email")): return err("Enter a valid name and email")
    q("UPDATE users SET name=%s,email=%s,phone=%s,course_id=%s WHERE id=%s AND role<>'admin'",
      (s(d["name"]), s(d["email"]).lower(), s(d.get("phone")), d.get("course_id") or None, uid), commit=True)
    if d.get("password"):
        if len(d["password"]) < 6: return err("Password must be at least 6 characters")
        q("UPDATE users SET password_hash=%s WHERE id=%s", (hp(d["password"]), uid), commit=True)
    return jsonify(message="updated")

@app.delete("/users/<int:uid>")
@auth("admin")
def user_del(uid):
    t = q("SELECT role FROM users WHERE id=%s", (uid,), one=True)
    if not t or t["role"] == "admin": return err("This account cannot be deleted")
    q("UPDATE courses SET teacher_id=NULL WHERE teacher_id=%s", (uid,), commit=True)
    q("DELETE FROM users WHERE id=%s", (uid,), commit=True)
    return jsonify(message="deleted")

@app.get("/stats")
@auth("admin")
def stats():
    n = lambda sql: q(sql, one=True)["n"]
    return jsonify(
        students=n("SELECT COUNT(*) AS n FROM users WHERE role='student'"),
        teachers=n("SELECT COUNT(*) AS n FROM users WHERE role='teacher'"),
        courses=n("SELECT COUNT(*) AS n FROM courses"),
        present_today=n("SELECT COUNT(*) AS n FROM attendance WHERE day=CURDATE() AND status='Present'"),
        by_course=q("SELECT c.name, COUNT(u.id) AS count FROM courses c LEFT JOIN users u ON u.course_id=c.id AND u.role='student' GROUP BY c.id,c.name ORDER BY c.id"),
        week=q("SELECT day, SUM(status='Present') AS present, SUM(status='Absent') AS absent FROM attendance WHERE day>=CURDATE()-INTERVAL 6 DAY GROUP BY day ORDER BY day"),
        recent=q("SELECT u.name,u.role,c.name AS course,u.created_at FROM users u LEFT JOIN courses c ON c.id=u.course_id WHERE u.role<>'admin' ORDER BY u.id DESC LIMIT 6"))

# ------------------------------------------------------------------ courses
@app.get("/courses")
@auth()
def courses():
    sql = """SELECT c.id,c.name,c.duration,c.description,c.teacher_id,t.name AS teacher,
             (SELECT COUNT(*) FROM users u WHERE u.course_id=c.id AND u.role='student') AS students
             FROM courses c LEFT JOIN users t ON t.id=c.teacher_id """
    if request.args.get("mine") and g.user["role"] == "teacher":
        return jsonify(q(sql + "WHERE c.teacher_id=%s ORDER BY c.id", (g.user["id"],)))
    return jsonify(q(sql + "ORDER BY c.id"))

@app.post("/courses")
@auth("admin")
def course_add():
    d = request.json or {}
    if not s(d.get("name")): return err("Course name is required")
    q("INSERT INTO courses (name,duration,description,teacher_id) VALUES (%s,%s,%s,%s)",
      (s(d["name"]), s(d.get("duration")) or "3 months", s(d.get("description")), d.get("teacher_id") or None), commit=True)
    return jsonify(message="added"), 201

@app.put("/courses/<int:cid>")
@auth("admin")
def course_upd(cid):
    d = request.json or {}
    if not s(d.get("name")): return err("Course name is required")
    q("UPDATE courses SET name=%s,duration=%s,description=%s,teacher_id=%s WHERE id=%s",
      (s(d["name"]), s(d.get("duration")), s(d.get("description")), d.get("teacher_id") or None, cid), commit=True)
    return jsonify(message="updated")

@app.delete("/courses/<int:cid>")
@auth("admin")
def course_del(cid):
    q("DELETE FROM courses WHERE id=%s", (cid,), commit=True)
    return jsonify(message="deleted")

# ------------------------------------------------------------------ announcements
@app.get("/announcements")
@auth()
def ann_list():
    r = g.user["role"]
    where = "1=1" if r == "admin" else ("a.audience IN ('all','teachers')" if r == "teacher" else "a.audience IN ('all','students')")
    return jsonify(q(f"SELECT a.id,a.title,a.body,a.audience,a.author_id,a.created_at,u.name AS author FROM announcements a LEFT JOIN users u ON u.id=a.author_id WHERE {where} ORDER BY a.id DESC LIMIT 50"))

@app.post("/announcements")
@auth("admin", "teacher")
def ann_add():
    d = request.json or {}
    if not s(d.get("title")) or not s(d.get("body")): return err("Title and message are required")
    aud = d.get("audience") if g.user["role"] == "admin" and d.get("audience") in ("all", "students", "teachers") else ("all" if g.user["role"] == "admin" else "students")
    q("INSERT INTO announcements (title,body,audience,author_id) VALUES (%s,%s,%s,%s)", (s(d["title"]), s(d["body"]), aud, g.user["id"]), commit=True)
    return jsonify(message="posted"), 201

@app.delete("/announcements/<int:aid>")
@auth("admin", "teacher")
def ann_del(aid):
    if g.user["role"] == "admin": q("DELETE FROM announcements WHERE id=%s", (aid,), commit=True)
    else: q("DELETE FROM announcements WHERE id=%s AND author_id=%s", (aid, g.user["id"]), commit=True)
    return jsonify(message="deleted")

# ------------------------------------------------------------------ attendance
@app.get("/attendance")
@auth("admin", "teacher")
def att_get():
    day = request.args.get("day") or date.today().isoformat()
    sql = "SELECT u.id,u.name,c.name AS course,a.status FROM users u JOIN courses c ON c.id=u.course_id LEFT JOIN attendance a ON a.student_id=u.id AND a.day=%s WHERE u.role='student'"
    p = [day]
    if request.args.get("course_id"): sql += " AND u.course_id=%s"; p.append(request.args["course_id"])
    if g.user["role"] == "teacher": sql += " AND c.teacher_id=%s"; p.append(g.user["id"])
    return jsonify(q(sql + " ORDER BY u.name", tuple(p)))

UPSERT_ATT = "INSERT INTO attendance (student_id,day,status) VALUES (%s,%s,%s) ON DUPLICATE KEY UPDATE status=VALUES(status)"

@app.post("/attendance")
@auth("admin", "teacher")
def att_mark():
    d = request.json or {}
    if d.get("status") not in ("Present", "Absent"): return err("Invalid status")
    st = q("SELECT course_id FROM users WHERE id=%s AND role='student'", (d.get("student_id"),), one=True)
    if not st or not owns(st["course_id"]): return err("Access denied", 403)
    q(UPSERT_ATT, (d["student_id"], d["day"], d["status"]), commit=True)
    return jsonify(message="saved")

@app.post("/attendance/bulk")
@auth("admin", "teacher")
def att_bulk():
    d = request.json or {}
    if d.get("status") not in ("Present", "Absent") or not d.get("course_id"): return err("Select a course first")
    if not owns(d["course_id"]): return err("Access denied", 403)
    for r in q("SELECT id FROM users WHERE role='student' AND course_id=%s", (d["course_id"],)):
        q(UPSERT_ATT, (r["id"], d["day"], d["status"]), commit=True)
    return jsonify(message="saved")

@app.get("/my/attendance")
@auth("student")
def my_att():
    return jsonify(q("SELECT day,status FROM attendance WHERE student_id=%s ORDER BY day DESC LIMIT 90", (g.user["id"],)))

# ------------------------------------------------------------------ assignments
@app.get("/assignments")
@auth()
def assignments():
    u = g.user
    base = """SELECT a.id,a.title,a.description,a.due_date,a.course_id,c.name AS course,
      (SELECT COUNT(*) FROM submissions x WHERE x.assignment_id=a.id) AS submitted,
      (SELECT COUNT(*) FROM users y WHERE y.role='student' AND y.course_id=a.course_id) AS total"""
    if u["role"] == "student":
        return jsonify(q(base + ", sb.submitted_at, sb.note AS my_note FROM assignments a JOIN courses c ON c.id=a.course_id LEFT JOIN submissions sb ON sb.assignment_id=a.id AND sb.student_id=%s WHERE a.course_id=%s ORDER BY a.due_date", (u["id"], u["course_id"] or 0)))
    if u["role"] == "teacher":
        return jsonify(q(base + " FROM assignments a JOIN courses c ON c.id=a.course_id WHERE c.teacher_id=%s ORDER BY a.due_date DESC", (u["id"],)))
    return jsonify(q(base + " FROM assignments a JOIN courses c ON c.id=a.course_id ORDER BY a.due_date DESC"))

@app.post("/assignments")
@auth("admin", "teacher")
def assign_add():
    d = request.json or {}
    if not s(d.get("title")) or not d.get("course_id"): return err("Course and title are required")
    if not owns(d["course_id"]): return err("Access denied", 403)
    q("INSERT INTO assignments (course_id,title,description,due_date,created_by) VALUES (%s,%s,%s,%s,%s)",
      (d["course_id"], s(d["title"]), s(d.get("description")), d.get("due_date") or None, g.user["id"]), commit=True)
    return jsonify(message="created"), 201

@app.delete("/assignments/<int:aid>")
@auth("admin", "teacher")
def assign_del(aid):
    a = q("SELECT course_id FROM assignments WHERE id=%s", (aid,), one=True)
    if not a or not owns(a["course_id"]): return err("Access denied", 403)
    q("DELETE FROM assignments WHERE id=%s", (aid,), commit=True)
    return jsonify(message="deleted")

@app.get("/assignments/<int:aid>/submissions")
@auth("admin", "teacher")
def assign_subs(aid):
    a = q("SELECT course_id FROM assignments WHERE id=%s", (aid,), one=True)
    if not a or not owns(a["course_id"]): return err("Access denied", 403)
    return jsonify(q("SELECT u.id,u.name,s.submitted_at,s.note FROM users u LEFT JOIN submissions s ON s.assignment_id=%s AND s.student_id=u.id WHERE u.role='student' AND u.course_id=%s ORDER BY u.name", (aid, a["course_id"])))

@app.post("/assignments/<int:aid>/submit")
@auth("student")
def assign_submit(aid):
    a = q("SELECT course_id FROM assignments WHERE id=%s", (aid,), one=True)
    if not a or a["course_id"] != g.user["course_id"]: return err("This assignment is not for your course", 403)
    q("INSERT INTO submissions (assignment_id,student_id,note) VALUES (%s,%s,%s) ON DUPLICATE KEY UPDATE note=VALUES(note), submitted_at=CURRENT_TIMESTAMP",
      (aid, g.user["id"], s((request.json or {}).get("note"))), commit=True)
    return jsonify(message="submitted")

# ------------------------------------------------------------------ grades
@app.get("/grades")
@auth()
def grades():
    u = g.user
    if u["role"] == "student":
        return jsonify(q("SELECT gr.title,gr.marks,gr.total,gr.created_at,c.name AS course FROM grades gr JOIN courses c ON c.id=gr.course_id WHERE gr.student_id=%s ORDER BY gr.id DESC", (u["id"],)))
    cid = request.args.get("course_id")
    if not owns(cid): return err("Access denied", 403)
    return jsonify(students=q("SELECT id,name FROM users WHERE role='student' AND course_id=%s ORDER BY name", (cid,)),
                   grades=q("SELECT student_id,title,marks,total FROM grades WHERE course_id=%s ORDER BY created_at,id", (cid,)))

@app.post("/grades/bulk")
@auth("admin", "teacher")
def grades_bulk():
    d = request.json or {}
    cid, title = d.get("course_id"), s(d.get("title"))
    try: total = float(d.get("total"))
    except (TypeError, ValueError): total = 0
    if not title or total <= 0: return err("Enter a title and total marks")
    if not owns(cid): return err("Access denied", 403)
    valid = {r["id"] for r in q("SELECT id FROM users WHERE role='student' AND course_id=%s", (cid,))}
    for m in d.get("marks", []):
        if m.get("marks") in (None, "") or m.get("student_id") not in valid: continue
        q("INSERT INTO grades (student_id,course_id,title,marks,total) VALUES (%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE marks=VALUES(marks), total=VALUES(total)",
          (m["student_id"], cid, title, float(m["marks"]), total), commit=True)
    return jsonify(message="saved")

@app.delete("/grades")
@auth("admin", "teacher")
def grades_del():
    cid = request.args.get("course_id")
    if not owns(cid): return err("Access denied", 403)
    q("DELETE FROM grades WHERE course_id=%s AND title=%s", (cid, request.args.get("title")), commit=True)
    return jsonify(message="deleted")

# ------------------------------------------------------------------ teacher + student dashboards
@app.get("/teacher/overview")
@auth("teacher")
def t_overview():
    me = (g.user["id"],)
    n = lambda sql: q(sql, me, one=True)["n"]
    return jsonify(
        courses=n("SELECT COUNT(*) AS n FROM courses WHERE teacher_id=%s"),
        students=n("SELECT COUNT(*) AS n FROM users u JOIN courses c ON c.id=u.course_id WHERE c.teacher_id=%s AND u.role='student'"),
        assignments=n("SELECT COUNT(*) AS n FROM assignments a JOIN courses c ON c.id=a.course_id WHERE c.teacher_id=%s"),
        avg=q("SELECT ROUND(AVG(100*gr.marks/gr.total)) AS v FROM grades gr JOIN courses c ON c.id=gr.course_id WHERE c.teacher_id=%s", me, one=True)["v"],
        present_today=n("SELECT COUNT(*) AS n FROM attendance a JOIN users u ON u.id=a.student_id JOIN courses c ON c.id=u.course_id WHERE c.teacher_id=%s AND a.day=CURDATE() AND a.status='Present'"),
        recent=q("SELECT u.name AS student,a.title,s.submitted_at FROM submissions s JOIN assignments a ON a.id=s.assignment_id JOIN courses c ON c.id=a.course_id JOIN users u ON u.id=s.student_id WHERE c.teacher_id=%s ORDER BY s.id DESC LIMIT 5", me))

@app.get("/teacher/students")
@auth("teacher")
def t_students():
    return jsonify(q(STU_SQL + "AND c.teacher_id=%s ORDER BY u.name", (g.user["id"],)))

@app.get("/student/overview")
@auth("student")
def s_overview():
    me, cid = g.user, g.user["course_id"]
    course = q("SELECT c.name,c.duration,t.name AS teacher FROM courses c LEFT JOIN users t ON t.id=c.teacher_id WHERE c.id=%s", (cid,), one=True) if cid else None
    att = q("SELECT COALESCE(SUM(status='Present'),0) AS p, COALESCE(SUM(status='Absent'),0) AS a FROM attendance WHERE student_id=%s", (me["id"],), one=True)
    avg = q("SELECT ROUND(AVG(100*marks/total)) AS v FROM grades WHERE student_id=%s", (me["id"],), one=True)["v"]
    todo = q("SELECT a.id,a.title,a.due_date,s.id AS done FROM assignments a LEFT JOIN submissions s ON s.assignment_id=a.id AND s.student_id=%s WHERE a.course_id=%s ORDER BY a.due_date", (me["id"], cid)) if cid else []
    return jsonify(course=course, present=int(att["p"]), absent=int(att["a"]), avg=avg, assignments=todo)

@app.get("/student/course")
@auth("student")
def s_course():
    cid = g.user["course_id"]
    if not cid: return jsonify(course=None, mates=[])
    return jsonify(
        course=q("SELECT c.id,c.name,c.duration,c.description,t.name AS teacher,t.email AS teacher_email FROM courses c LEFT JOIN users t ON t.id=c.teacher_id WHERE c.id=%s", (cid,), one=True),
        mates=q("SELECT id,name FROM users WHERE role='student' AND course_id=%s ORDER BY name", (cid,)))

init_db()
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
