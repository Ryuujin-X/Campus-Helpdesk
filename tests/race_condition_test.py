#!/usr/bin/env python3
"""
Uji race condition (Lost Update Anomaly) untuk Campus Helpdesk System.

Skenario:
  1. Login sebagai teknisi1 dan teknisi2 untuk mendapatkan dua Bearer Token.
  2. Ambil tiket berstatus "Open" beserta nilai version terbarunya.
  3. Tembakkan dua request PATCH /api/tickets/{id}/status -> "In Progress"
     dengan version yang sama persis, secara paralel (barrier + thread).
  4. Cetak status HTTP dan body JSON kedua response.
  5. Verifikasi otomatis:
       - tepat satu request mendapat 200 OK dan satu mendapat 409 Conflict;
       - response 409 berisi error_code STALE_TICKET_VERSION;
       - version tiket di database naik tepat +1;
       - technician_id konsisten dengan teknisi pemenang;
       - hanya ada 1 baris audit log transisi baru (tidak ada duplikasi).

Verifikasi database memakai client `mysql` (dicari di PATH atau instalasi
XAMPP). Bila client tidak tersedia, skrip jatuh ke verifikasi lewat API
(GET /api/tickets/{id}) dan memberi peringatan.

Contoh pemakaian (dari root proyek):
    python tests/race_condition_test.py
    python tests/race_condition_test.py --ticket-id 1
    python tests/race_condition_test.py --fresh --reset
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
ENV_FILE = BACKEND_DIR / ".env"

DEFAULT_API_BASE = os.environ.get("HELPDESK_API_BASE", "http://127.0.0.1:8000/api")
DEFAULT_PASSWORD = os.environ.get("HELPDESK_DEMO_PASSWORD", "password")
TECHNICIAN_EMAILS = [
    os.environ.get("HELPDESK_TECHNICIAN_1", "teknisi1@kampus.ac.id"),
    os.environ.get("HELPDESK_TECHNICIAN_2", "teknisi2@kampus.ac.id"),
]

MYSQL_CANDIDATES = [
    os.environ.get("MYSQL_CLIENT", ""),
    shutil.which("mysql") or "",
    r"C:\xampp\mysql\bin\mysql.exe",
    "/usr/bin/mysql",
    "/usr/local/bin/mysql",
    "/opt/homebrew/bin/mysql",
]

REQUEST_TIMEOUT = 20


# --------------------------------------------------------------------------
# HTTP helpers
# --------------------------------------------------------------------------

def http_json(method: str, path: str, token: str | None = None, body: dict | None = None) -> tuple[int, dict | None]:
    """Kirim request JSON dan kembalikan (status_code, payload)."""
    url = f"{API_BASE}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    request = urllib.request.Request(url, data=data, method=method)
    request.add_header("Accept", "application/json")

    if body is not None:
        request.add_header("Content-Type", "application/json")

    if token:
        request.add_header("Authorization", f"Bearer {token}")

    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            raw = response.read().decode("utf-8", errors="replace")
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read().decode("utf-8", errors="replace")

        try:
            payload = json.loads(raw) if raw else None
        except json.JSONDecodeError:
            payload = {"raw": raw}

        return error.code, payload


def login(email: str) -> dict:
    status, payload = http_json(
        "POST",
        "/auth/login",
        body={"email": email, "password": DEFAULT_PASSWORD, "device_name": "race-condition-test"},
    )

    if status != 200 or not payload or not payload.get("data", {}).get("token"):
        raise RuntimeError(f"Login gagal untuk {email} (HTTP {status}): {json.dumps(payload, ensure_ascii=False)}")

    return payload["data"]


def list_tickets(token: str) -> list[dict]:
    status, payload = http_json("GET", "/tickets", token=token)

    if status != 200:
        raise RuntimeError(f"Gagal mengambil daftar tiket (HTTP {status}): {json.dumps(payload, ensure_ascii=False)}")

    return payload.get("data", [])


def ticket_detail(ticket_id: int, token: str) -> dict:
    status, payload = http_json("GET", f"/tickets/{ticket_id}", token=token)

    if status != 200:
        raise RuntimeError(f"Gagal mengambil detail tiket #{ticket_id} (HTTP {status})")

    return payload["data"]


# --------------------------------------------------------------------------
# Database inspector (mysql client, fallback ke API)
# --------------------------------------------------------------------------

def load_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}

    if not path.exists():
        return values

    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()

        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        value = value.strip()

        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]

        values[key.strip()] = value

    return values


class DbInspector:
    """Snapshot tiket + audit log langsung dari database MySQL."""

    def __init__(self) -> None:
        self.client = next((candidate for candidate in MYSQL_CANDIDATES if candidate and Path(candidate).exists()), None)
        env = load_dotenv(ENV_FILE)

        self.host = os.environ.get("DB_HOST", env.get("DB_HOST", "127.0.0.1"))
        self.port = os.environ.get("DB_PORT", env.get("DB_PORT", "3306"))
        self.database = os.environ.get("DB_DATABASE", env.get("DB_DATABASE", "campus_helpdesk"))
        self.username = os.environ.get("DB_USERNAME", env.get("DB_USERNAME", "root"))
        self.password = os.environ.get("DB_PASSWORD", env.get("DB_PASSWORD", ""))

    @property
    def available(self) -> bool:
        return self.client is not None

    def query(self, sql: str) -> list[list[str]]:
        if not self.client:
            raise RuntimeError("Client mysql tidak tersedia")

        environment = os.environ.copy()

        if self.password:
            environment["MYSQL_PWD"] = self.password

        command = [
            self.client,
            "--protocol=TCP",
            "-h", self.host,
            "-P", str(self.port),
            "-u", self.username,
            "-N",
            "-B",
            "--default-character-set=utf8mb4",
            "-e", sql,
            self.database,
        ]

        completed = subprocess.run(
            command,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=environment,
            timeout=30,
        )

        if completed.returncode != 0:
            raise RuntimeError(f"Query database gagal: {completed.stderr.strip()}")

        return [line.split("\t") for line in completed.stdout.splitlines() if line.strip()]

    def snapshot(self, ticket_id: int) -> dict:
        row = self.query(
            "SELECT version, status, COALESCE(technician_id, 0), "
            f"(SELECT COUNT(*) FROM ticket_audit_logs WHERE ticket_id = {ticket_id}) "
            f"FROM tickets WHERE id = {ticket_id}"
        )

        if not row:
            raise RuntimeError(f"Tiket #{ticket_id} tidak ditemukan di database")

        version, status, technician_id, audit_count = row[0]

        latest = self.query(
            "SELECT COALESCE(actor_id, 0), action, COALESCE(old_status, ''), "
            "COALESCE(new_status, ''), COALESCE(version_after, 0) "
            f"FROM ticket_audit_logs WHERE ticket_id = {ticket_id} ORDER BY id DESC LIMIT 1"
        )

        return {
            "source": "database",
            "version": int(version),
            "status": status,
            "technician_id": int(technician_id),
            "audit_count": int(audit_count),
            "latest_audit": self._parse_latest(latest[0]) if latest else None,
        }

    @staticmethod
    def _parse_latest(row: list[str]) -> dict:
        return {
            "actor_id": int(row[0]),
            "action": row[1],
            "old_status": row[2],
            "new_status": row[3],
            "version_after": int(row[4]),
        }


def api_snapshot(ticket_id: int, token: str) -> dict:
    ticket = ticket_detail(ticket_id, token)
    logs = sorted(ticket.get("audit_logs") or [], key=lambda log: log.get("id") or 0)
    latest = logs[-1] if logs else None

    return {
        "source": "api",
        "version": int(ticket["version"]),
        "status": ticket["status"],
        "technician_id": int((ticket.get("technician") or {}).get("id") or 0),
        "audit_count": len(logs),
        "latest_audit": None if latest is None else {
            "actor_id": int((latest.get("actor") or {}).get("id") or 0),
            "action": latest.get("action") or "",
            "old_status": latest.get("old_status") or "",
            "new_status": latest.get("new_status") or "",
            "version_after": int(latest.get("version_after") or 0),
        },
    }


# --------------------------------------------------------------------------
# Race
# --------------------------------------------------------------------------

def fire_parallel_claims(ticket_id: int, version: int, sessions: list[dict]) -> list[dict]:
    """Kirim dua PATCH pada saat yang hampir bersamaan memakai barrier."""
    barrier = threading.Barrier(len(sessions))
    results: list[dict | None] = [None] * len(sessions)

    def worker(index: int, session: dict) -> None:
        body = {
            "status": "In Progress",
            "version": version,
            "notes": f"Klaim paralel oleh {session['user']['email']} pada uji race condition.",
        }

        barrier.wait()
        started = time.perf_counter()
        status, payload = http_json("PATCH", f"/tickets/{ticket_id}/status", token=session["token"], body=body)
        elapsed_ms = (time.perf_counter() - started) * 1000

        results[index] = {
            "email": session["user"]["email"],
            "user_id": int(session["user"]["id"]),
            "sent_version": version,
            "status": status,
            "payload": payload,
            "elapsed_ms": elapsed_ms,
        }

    with ThreadPoolExecutor(max_workers=len(sessions)) as executor:
        futures = [executor.submit(worker, index, session) for index, session in enumerate(sessions)]

        for future in futures:
            future.result()

    return [result for result in results if result is not None]


# --------------------------------------------------------------------------
# Assertions & output
# --------------------------------------------------------------------------

class Reporter:
    def __init__(self) -> None:
        self.checks: list[tuple[str, bool, str]] = []

    def check(self, name: str, condition: bool, detail: str = "") -> None:
        self.checks.append((name, bool(condition), detail))
        marker = "PASS" if condition else "FAIL"
        suffix = f"  ({detail})" if detail else ""
        print(f"  [{marker}] {name}{suffix}")

    def summary(self) -> bool:
        passed = sum(1 for _, ok, _ in self.checks if ok)
        total = len(self.checks)
        print(f"\n  Hasil: {passed}/{total} pemeriksaan lolos")

        return passed == total


def print_response(result: dict) -> None:
    print(f"\n  {result['email']}  ->  HTTP {result['status']}  ({result['elapsed_ms']:.1f} ms)")
    print("  " + json.dumps(result["payload"], indent=2, ensure_ascii=False).replace("\n", "\n  "))


def run_artisan(arguments: list[str]) -> None:
    print(f"\n  Menjalankan: php artisan {' '.join(arguments)}")

    completed = subprocess.run(
        ["php", "artisan", *arguments],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=180,
    )

    if completed.returncode != 0:
        raise RuntimeError(f"artisan gagal: {completed.stderr.strip() or completed.stdout.strip()}")

    for line in completed.stdout.strip().splitlines()[-4:]:
        print(f"  {line}")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(description="Uji race condition PATCH /api/tickets/{id}/status")
    parser.add_argument("--api-base", default=DEFAULT_API_BASE, help="Base URL API (default: %(default)s)")
    parser.add_argument("--ticket-id", type=int, help="ID tiket Open yang dipakai (default: tiket Open pertama)")
    parser.add_argument("--fresh", action="store_true", help="Jalankan migrate:fresh --seed sebelum pengujian")
    parser.add_argument("--reset", action="store_true", help="Jalankan migrate:fresh --seed setelah pengujian")
    parser.add_argument("--no-db-check", action="store_true", help="Lewati verifikasi langsung ke database")
    arguments = parser.parse_args()

    global API_BASE
    API_BASE = arguments.api_base.rstrip("/")

    print("=" * 78)
    print("  Campus Helpdesk - Uji Race Condition (Lost Update Anomaly)")
    print("=" * 78)
    print(f"  API : {API_BASE}")

    try:
        if arguments.fresh:
            run_artisan(["migrate:fresh", "--seed", "--force"])

        sessions = [login(email) for email in TECHNICIAN_EMAILS]

        for session in sessions:
            user = session["user"]
            print(f"  Login: {user['email']} (id {user['id']}, role {user['role']})")

        tickets = list_tickets(sessions[0]["token"])

        if arguments.ticket_id is not None:
            target = next((ticket for ticket in tickets if int(ticket["id"]) == arguments.ticket_id), None)

            if target is None:
                raise RuntimeError(f"Tiket #{arguments.ticket_id} tidak ditemukan")
        else:
            target = next((ticket for ticket in tickets if ticket["status"] == "Open"), None)

        if target is None:
            raise RuntimeError(
                "Tidak ada tiket berstatus Open. Jalankan 'php artisan migrate:fresh --seed' "
                "atau pakai opsi --fresh sebelum pengujian."
            )

        ticket_id = int(target["id"])
        version = int(target["version"])

        print(f"  Tiket: #{ticket_id} {target['ticket_code']} - {target['title']}")
        print(f"         status={target['status']} version={version}")
        print(f"  Menembakkan {len(sessions)} request PATCH secara paralel dengan version={version} ...")

        inspector = DbInspector()
        db_mode = inspector.available and not arguments.no_db_check

        if db_mode:
            before = inspector.snapshot(ticket_id)
            print(f"  Snapshot awal (database): {before}")
        else:
            before = api_snapshot(ticket_id, sessions[0]["token"])
            print("  Peringatan: client mysql tidak ditemukan / dimatikan; verifikasi memakai API.")
            print(f"  Snapshot awal (API): {before}")

        results = fire_parallel_claims(ticket_id, version, sessions)

        for result in results:
            print_response(result)

        if db_mode:
            after = inspector.snapshot(ticket_id)
        else:
            after = api_snapshot(ticket_id, sessions[0]["token"])

        print(f"\n  Snapshot akhir ({after['source']}): {after}")

        reporter = Reporter()
        statuses = sorted(result["status"] for result in results)
        winners = [result for result in results if result["status"] == 200]
        losers = [result for result in results if result["status"] == 409]

        print("\n  Verifikasi:")

        reporter.check(
            "Tepat satu request 200 OK dan satu request 409 Conflict",
            statuses == [200, 409],
            f"status={statuses}",
        )

        if losers:
            reporter.check(
                "Response 409 memakai error_code STALE_TICKET_VERSION",
                (losers[0]["payload"] or {}).get("error_code") == "STALE_TICKET_VERSION",
                f"error_code={(losers[0]['payload'] or {}).get('error_code')}",
            )
        else:
            reporter.check("Response 409 memakai error_code STALE_TICKET_VERSION", False, "tidak ada 409")

        if winners:
            winner = winners[0]
            winner_payload = winner["payload"] or {}
            winner_data = winner_payload.get("data") or {}
            winner_technician_id = int((winner_data.get("technician") or {}).get("id") or 0)

            reporter.check(
                "Response 200 mengembalikan status In Progress",
                winner_data.get("status") == "In Progress",
                f"status={winner_data.get('status')}",
            )
            reporter.check(
                "Response 200 mengembalikan version lama + 1",
                int(winner_data.get("version") or 0) == version + 1,
                f"version={winner_data.get('version')} (dikirim {version})",
            )
            reporter.check(
                "technician_id di database = teknisi pemenang",
                after["technician_id"] == winner["user_id"] == winner_technician_id,
                f"db={after['technician_id']} winner={winner['user_id']} payload={winner_technician_id}",
            )
        else:
            winner = None
            reporter.check("Response 200 mengembalikan status In Progress", False, "tidak ada 200")
            reporter.check("Response 200 mengembalikan version lama + 1", False, "tidak ada 200")
            reporter.check("technician_id di database = teknisi pemenang", False, "tidak ada 200")

        reporter.check(
            "Version tiket naik tepat +1 (tidak ada lost update)",
            after["version"] == before["version"] + 1 == version + 1,
            f"awal={before['version']} akhir={after['version']} dikirim={version}",
        )
        reporter.check(
            "Status tiket di database menjadi In Progress",
            after["status"] == "In Progress",
            f"status={after['status']}",
        )
        reporter.check(
            "Hanya 1 baris audit log transisi baru",
            after["audit_count"] - before["audit_count"] == 1,
            f"awal={before['audit_count']} akhir={after['audit_count']}",
        )

        latest = after.get("latest_audit") or {}
        reporter.check(
            "Audit log terbaru mencatat Open -> In Progress dengan version_after yang benar",
            latest.get("old_status") == "Open"
            and latest.get("new_status") == "In Progress"
            and int(latest.get("version_after") or 0) == version + 1,
            f"audit={latest}",
        )

        if winner is not None:
            reporter.check(
                "Audit log terbaru ditulis oleh teknisi pemenang",
                int(latest.get("actor_id") or 0) == winner["user_id"],
                f"actor={latest.get('actor_id')} winner={winner['user_id']}",
            )

        all_passed = reporter.summary()

        print("\n  " + ("SEMUA PEMERIKSAAN LOLOS: optimistic locking bekerja." if all_passed
                        else "ADA PEMERIKSAAN GAGAL: periksa log di atas."))

        if arguments.reset:
            run_artisan(["migrate:fresh", "--seed", "--force"])
            print("  Data demo dikembalikan ke kondisi seed.")

        print("=" * 78)

        return 0 if all_passed else 1
    except Exception as error:  # noqa: BLE001 - CLI harus selalu memberi pesan jelas
        print(f"\n  [ERROR] {error}")
        print("=" * 78)

        return 2


if __name__ == "__main__":
    sys.exit(main())
