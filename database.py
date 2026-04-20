
import sqlite3
import json
import os
from datetime import datetime
from pathlib import Path

DB_PATH = Path(__file__).parent / "detection_history.db"


def get_connection():
    """Get a database connection with row factory."""
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Initialize the database and create tables if they don't exist."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS captures (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            filename TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            detections TEXT NOT NULL,
            notes TEXT DEFAULT ''
        )
    ''')
    conn.commit()
    conn.close()
    print(f"✅ Database initialized: {DB_PATH}")


def save_capture(filename: str, detections: list) -> tuple:
    """
    Save a capture record to the database.
    Returns (capture_id, timestamp).
    """
    conn = get_connection()
    cursor = conn.cursor()
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    cursor.execute(
        "INSERT INTO captures (filename, timestamp, detections) VALUES (?, ?, ?)",
        (filename, timestamp, json.dumps(detections, ensure_ascii=False))
    )
    conn.commit()
    capture_id = cursor.lastrowid
    conn.close()
    return capture_id, timestamp


def get_all_captures() -> list:
    """Get all capture records, newest first."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM captures ORDER BY id DESC")
    rows = cursor.fetchall()
    conn.close()
    results = []
    for row in rows:
        record = dict(row)
        record["detections"] = json.loads(record["detections"])
        results.append(record)
    return results


def get_capture_count() -> int:
    """Get total number of captures."""
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM captures")
    count = cursor.fetchone()[0]
    conn.close()
    return count


def delete_capture(capture_id: int, captures_dir: str = "captures") -> bool:
    """
    Delete a capture record and its image file.
    Returns True if deleted, False if not found.
    """
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT filename FROM captures WHERE id = ?", (capture_id,))
    row = cursor.fetchone()
    if row:
        # Delete image file
        filepath = Path(__file__).parent / captures_dir / row["filename"]
        if filepath.exists():
            os.remove(str(filepath))
        # Delete database record
        cursor.execute("DELETE FROM captures WHERE id = ?", (capture_id,))
        conn.commit()
        conn.close()
        return True
    conn.close()
    return False


def delete_all_captures(captures_dir: str = "captures") -> int:
    """
    Delete all capture records and their image files.
    Returns count of deleted records.
    """
    conn = get_connection()
    cursor = conn.cursor()
    
    # Get all filenames first
    cursor.execute("SELECT filename FROM captures")
    rows = cursor.fetchall()
    
    # Delete all image files
    captures_path = Path(__file__).parent / captures_dir
    for row in rows:
        filepath = captures_path / row["filename"]
        if filepath.exists():
            os.remove(str(filepath))
    
    # Delete all records
    cursor.execute("DELETE FROM captures")
    count = cursor.rowcount
    conn.commit()
    conn.close()
    return count
