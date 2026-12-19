import csv
import hashlib
import os
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone

import firebase_admin
from firebase_admin import firestore

# Config from environment
PEPPER = os.environ.get("CLINIC_CODE_PEPPER", "").strip()
APP_ID = os.environ.get("RUSHLINE_APP_ID", "").strip()
COHORT_ID = os.environ.get("CLINIC_COHORT_ID", "winter-cohort-2027").strip()
EXPIRES_DAYS = int(os.environ.get("CLINIC_CODE_EXPIRES_DAYS", "60"))

# Alphabet omits lookalikes (0/O, 1/I/L) so parents don't mistype codes
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def hash_clinic_code(normalized_code: str, pepper: str) -> str:
    # Matches functions/clinicVerificationHelpers.js: `${pepper.trim()}:${normalizedCode}`
    return sha256_hex(f"{pepper}:{normalized_code}")


def generate_access_code(prefix: str = "RL") -> str:
    part1 = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
    part2 = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
    # Format: RL-ABCD-2345 (12 chars; satisfies 8-24 char [A-Z0-9-] rule)
    return f"{prefix}-{part1}-{part2}"


def parse_optional_float(raw: str):
    val = (raw or "").strip().rstrip("sS").replace("%", "")
    if not val:
        return None
    try:
        num = float(val)
        return num if num > 0 else None
    except ValueError:
        return None


def main():
    if not PEPPER or not APP_ID:
        sys.exit("Error: Set CLINIC_CODE_PEPPER and RUSHLINE_APP_ID environment variables first.")
    if len(sys.argv) < 2:
        sys.exit("Usage: python import_clinic_codes.py <input_clinic_results.csv>")

    input_csv = sys.argv[1]
    output_csv = f"mailerlite_codes_{COHORT_ID}.csv"

    firebase_admin.initialize_app()
    db = firestore.client()

    now_ms = int(time.time() * 1000)
    expires_at_ms = int((datetime.now(timezone.utc) + timedelta(days=EXPIRES_DAYS)).timestamp() * 1000)

    mailerlite_rows = []
    batch = db.batch()
    ops_in_batch = 0
    total_written = 0

    with open(input_csv, mode="r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            athlete_name = (row.get("athlete_name") or "").strip()
            guardian_email = (row.get("guardian_email") or "").strip().lower()
            if not athlete_name or not guardian_email:
                print(f"Skipping row with missing name/email: {row}")
                continue

            plain_code = generate_access_code("RL")
            code_hash = hash_clinic_code(plain_code, PEPPER)

            verified_metrics = {}
            for key in ("forty", "shuttle", "threeCone", "flagPull", "catching", "throwing", "fly10m"):
                num = parse_optional_float(row.get(key, ""))
                if num is not None:
                    verified_metrics[key] = num

            doc_ref = db.document(f"artifacts/{APP_ID}/public/data/clinicCodes/{code_hash}")
            doc_data = {
                "status": "unused",
                "clinicCohortId": COHORT_ID,
                "clinicDate": (row.get("clinic_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d")).strip(),
                "clinicEvent": (row.get("clinic_event") or COHORT_ID).strip(),
                "clinicLocation": (row.get("clinic_location") or "").strip(),
                "primaryPos": (row.get("primary_pos") or "ATH").strip().upper(),
                "gradYear": int(row["grad_year"]) if (row.get("grad_year") or "").strip().isdigit() else None,
                "expectedGuardianEmailHash": sha256_hex(guardian_email),
                "verifiedMetrics": verified_metrics,
                "speedVerifications": {
                    "sprint": "laser",
                    "shuttle": "laser",
                    "lDrill": "laser",
                },
                "expiresAt": expires_at_ms,
                "createdAt": now_ms,
            }

            batch.set(doc_ref, doc_data)
            ops_in_batch += 1
            total_written += 1

            # Firestore batch limit is 500 writes
            if ops_in_batch >= 450:
                batch.commit()
                batch = db.batch()
                ops_in_batch = 0

            mailerlite_rows.append({
                "email": guardian_email,
                "athlete_name": athlete_name,
                "clinic_access_code": plain_code,
                "clinic_cohort_id": COHORT_ID,
            })

    if ops_in_batch > 0:
        batch.commit()

    with open(output_csv, mode="w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["email", "athlete_name", "clinic_access_code", "clinic_cohort_id"],
        )
        writer.writeheader()
        writer.writerows(mailerlite_rows)

    print(f"Done. Wrote {total_written} clinicCodes docs to Firestore (cohort: {COHORT_ID}).")
    print(f"MailerLite import CSV saved to: {output_csv}")


if __name__ == "__main__":
    main()
