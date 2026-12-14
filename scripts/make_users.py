"""Create / reset public/data/users.json with hashed passwords (PBKDF2-SHA256, 100k iterations).

    python scripts/make_users.py                       # writes the two starter logins
    python scripts/make_users.py add you@x.com "Name" admin 'Password'   # add or replace one login

After the first deploy, manage logins from the Admin panel instead (Users tab)."""
import base64, hashlib, json, os, sys
from datetime import datetime, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public/data/users.json"
ITER = 100_000

def make(email, name, role, pw, contacts):
    salt = os.urandom(16)
    h = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, ITER, dklen=32)
    return {"id": base64.urlsafe_b64encode(os.urandom(6)).decode().rstrip("="), "email": email.lower(), "name": name, "role": role,
            "canViewContacts": contacts, "active": True, "salt": base64.b64encode(salt).decode(), "hash": base64.b64encode(h).decode(),
            "iter": ITER, "createdAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}

if len(sys.argv) >= 6 and sys.argv[1] == "add":
    cur = json.loads(OUT.read_text())["users"] if OUT.exists() else []
    _, _, email, name, role, pw = sys.argv[:6]
    cur = [u for u in cur if u["email"] != email.lower()] + [make(email, name, role, pw, role == "admin")]
    users = cur
else:
    users = [make("myntra@netscribes.com", "Netscribes Admin", "admin", "Myntra@2026", True),
             make("myntraclient@netscribes.com", "Myntra Client", "client", "MyntraClient@2026", False)]
OUT.write_text(json.dumps({"users": users}, indent=2) + "\n")
print("wrote", OUT, [u["email"] for u in users])
