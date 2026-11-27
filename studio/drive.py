"""Google Drive erişimi (işletme sahibinin kendi hesabıyla, OAuth).

İlk çalıştırmada tarayıcı açılır ve Drive izni istenir; izin `token.json` içinde saklanır.
Gerekenler: Google Cloud'da "Masaüstü uygulaması" OAuth istemcisi -> client_secret.json
"""
from __future__ import annotations

import io
import re
from datetime import datetime, timedelta
from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload, MediaIoBaseDownload

SCOPES = ["https://www.googleapis.com/auth/drive"]
FOLDER = "application/vnd.google-apps.folder"
OUTPUT_FOLDER_NAME = "Hazır Reels (Otomatik)"


class Drive:
    def __init__(self, client_secret: Path, token: Path):
        creds = None
        if token.exists():
            creds = Credentials.from_authorized_user_file(str(token), SCOPES)
        if not creds or not creds.valid:
            if creds and creds.expired and creds.refresh_token:
                creds.refresh(Request())
            else:
                flow = InstalledAppFlow.from_client_secrets_file(str(client_secret), SCOPES)
                creds = flow.run_local_server(port=0)
            token.write_text(creds.to_json())
        self.svc = build("drive", "v3", credentials=creds, cache_discovery=False)

    def _list(self, q: str, fields: str):
        out, page = [], None
        while True:
            r = self.svc.files().list(q=q, fields=f"nextPageToken, files({fields})", pageSize=1000,
                                      pageToken=page, supportsAllDrives=True, includeItemsFromAllDrives=True).execute()
            out += r.get("files", [])
            page = r.get("nextPageToken")
            if not page:
                return out

    def subfolders(self, parent: str) -> list[dict]:
        return self._list(f"'{parent}' in parents and mimeType = '{FOLDER}' and trashed = false", "id, name")

    def videos(self, folder: str) -> list[dict]:
        """Klasördeki ham videolar (DJI .lrf önizlemeleri ve çıktı klasörü hariç)."""
        files = self._list(f"'{folder}' in parents and mimeType contains 'video/' and trashed = false",
                           "id, name, size, createdTime, videoMediaMetadata")
        return [f for f in files if not is_edited_export(f["name"])]

    def download(self, file_id: str, dest: Path):
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        req = self.svc.files().get_media(fileId=file_id, supportsAllDrives=True)
        with io.FileIO(tmp, "wb") as fh:
            dl = MediaIoBaseDownload(fh, req, chunksize=64 * 1024 * 1024)
            done = False
            while not done:
                _, done = dl.next_chunk()
        tmp.rename(dest)

    def ensure_folder(self, parent: str, name: str = OUTPUT_FOLDER_NAME) -> str:
        safe = name.replace("'", "\\'")
        found = self._list(f"'{parent}' in parents and name = '{safe}' and mimeType = '{FOLDER}' and trashed = false", "id")
        if found:
            return found[0]["id"]
        return self.svc.files().create(body={"name": name, "mimeType": FOLDER, "parents": [parent]},
                                       fields="id", supportsAllDrives=True).execute()["id"]

    def upload(self, path: Path, parent: str, name: str | None = None, description: str = "",
               existing_id: str | None = None) -> dict:
        media = MediaFileUpload(str(path), mimetype="video/mp4", resumable=True, chunksize=32 * 1024 * 1024)
        if existing_id:
            return self.svc.files().update(fileId=existing_id, media_body=media, body={"description": description},
                                           fields="id, webViewLink", supportsAllDrives=True).execute()
        body = {"name": name or path.name, "parents": [parent], "description": description}
        return self.svc.files().create(body=body, media_body=media, fields="id, webViewLink",
                                       supportsAllDrives=True).execute()


# Ham çekim olmayan dosyalar: DJI düşük çözünürlüklü kopyaları, CapCut/InShot/VN çıktıları,
# sistemin kendi ürettiği Reels'ler
EDITED_PATTERNS = (r"\.lrf$", r"^lv_\d", r"^inshot_", r"^vn_", r"^capcut", r"edit", r"reels?", r"^\d{4}-\d{2}-\d{2} - ")


def is_edited_export(name: str) -> bool:
    n = name.lower()
    return any(re.search(p, n) for p in EDITED_PATTERNS)


def shoot_date_of(f: dict) -> tuple[str, str | None]:
    """(çekim günü, kayıt zamanı). Önce dosya adındaki zaman damgası, yoksa Drive'a yüklenme günü
    (çekimler aynı gün Drive'a yükleniyor)."""
    m = re.search(r"(20\d{6})[_-]?(\d{6})", f["name"])
    if m:
        try:
            dt = datetime.strptime(m.group(1) + m.group(2), "%Y%m%d%H%M%S")
            return dt.date().isoformat(), dt.isoformat()
        except ValueError:
            pass
    created = datetime.fromisoformat(f["createdTime"].replace("Z", "+00:00")).replace(tzinfo=None) + timedelta(hours=3)
    return created.date().isoformat(), None
