"""Chép dữ liệu Sổ Học Tập Gia Đình từ Firestore dự án cũ sang Firestore của app (một lần).

- Chỉ ĐỌC dự án cũ, không xóa hay sửa gì ở đó.
- Chép nguyên văn từng document (giữ đúng kiểu dữ liệu) trong collection gốc "families"
  và mọi collection con của nó (vd: families/gia-dinh/kids/...), sang đúng đường dẫn ở dự án mới.
- Mặc định chỉ chạy thử (liệt kê, không ghi). Thêm --write để ghi thật.

Cần 2 file service account key (Firebase Console > Project settings > Service accounts >
Generate new private key), để trong thư mục secrets/ (đã được .gitignore, KHÔNG commit):
    secrets/so-hoc-tap-key.json      (dự án so-hoc-tap-gia-dinh)
    secrets/doanvinh-ap-key.json     (dự án doanvinh-ap)

Chạy:
    python tools/migrate_so_hoc_tap.py            # chạy thử
    python tools/migrate_so_hoc_tap.py --write    # ghi sang dự án mới rồi kiểm tra lại
"""
import json
import os
import sys

from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_KEY = os.path.join(ROOT, 'secrets', 'so-hoc-tap-key.json')
DST_KEY = os.path.join(ROOT, 'secrets', 'doanvinh-ap-key.json')
ROOT_COLLECTIONS = ['families']
SCOPES = ['https://www.googleapis.com/auth/datastore']


def session(key_path):
    if not os.path.exists(key_path):
        sys.exit(f'Thiếu file key: {key_path}')
    creds = service_account.Credentials.from_service_account_file(key_path, scopes=SCOPES)
    with open(key_path, encoding='utf-8') as f:
        project = json.load(f)['project_id']
    base = f'https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents'
    return AuthorizedSession(creds), base, project


def check(r):
    if r.status_code >= 300:
        sys.exit(f'Lỗi {r.status_code}: {r.text[:500]}')
    return r.json() if r.text else {}


def list_docs(s, base, parent, coll):
    """Mọi document trong collection (kể cả document 'ảo' chỉ có collection con)."""
    url = f'{base}/{parent + "/" if parent else ""}{coll}'
    token = None
    while True:
        params = {'pageSize': 300, 'showMissing': 'true'}
        if token:
            params['pageToken'] = token
        data = check(s.get(url, params=params))
        for d in data.get('documents', []):
            yield d
        token = data.get('nextPageToken')
        if not token:
            break


def list_subcollections(s, base, doc_path):
    data = check(s.post(f'{base}/{doc_path}:listCollectionIds', json={'pageSize': 300}))
    return data.get('collectionIds', [])


def walk(s, base, parent, coll, out):
    for d in list_docs(s, base, parent, coll):
        rel = d['name'].split('/documents/', 1)[1]
        if 'fields' in d or 'createTime' in d:      # document có thật (không phải chỉ là đường dẫn)
            out.append((rel, d.get('fields', {})))
        for sub in list_subcollections(s, base, rel):
            walk(s, base, rel, sub, out)


def collect(s, base):
    out = []
    for c in ROOT_COLLECTIONS:
        walk(s, base, '', c, out)
    return out


def main():
    write = '--write' in sys.argv
    src, src_base, src_proj = session(SRC_KEY)
    dst, dst_base, dst_proj = session(DST_KEY)
    if src_proj == dst_proj:
        sys.exit('Hai file key cùng một dự án, kiểm tra lại.')
    print(f'Nguồn: {src_proj}  ->  Đích: {dst_proj}')

    docs = collect(src, src_base)
    print(f'Tìm thấy {len(docs)} document:')
    for rel, fields in docs:
        print(f'  {rel}  ({len(fields)} trường)')
    if not write:
        print('\nChạy thử xong, chưa ghi gì. Thêm --write để chép sang dự án mới.')
        return

    for rel, fields in docs:
        check(dst.patch(f'{dst_base}/{rel}', json={'fields': fields}))   # ghi đè nguyên document
    print(f'\nĐã ghi {len(docs)} document sang {dst_proj}.')

    # Kiểm tra lại: đọc từ dự án mới và so sánh từng document
    copied = dict(collect(dst, dst_base))
    bad = [rel for rel, fields in docs if copied.get(rel) != fields]
    if bad:
        print('KHÁC NHAU ở:', *bad, sep='\n  ')
        sys.exit(1)
    print('Kiểm tra: dữ liệu ở dự án mới khớp hoàn toàn với dự án cũ.')


if __name__ == '__main__':
    main()
