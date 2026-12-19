"""Check the store archives and rebuild the submission from extracted source."""
import json
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
src = root / 'src'
version = json.loads((src / 'manifest.json').read_bytes())['version']
prefix = 'markdown-here-viewing-mode-' + version
dist = root / 'dist'
packages = [f'{prefix}-firefox.xpi', f'{prefix}-chromium.zip']
source = f'{prefix}-review-source.zip'

for name in packages:
    with ZipFile(dist / name) as archive:
        manifest = json.loads(archive.read('manifest.json'))
        assert manifest['version'] == version
        assert archive.read('LICENSE') == (root / 'LICENSE').read_bytes()
        assert all('common/test/' not in path and not path.startswith('src/') for path in archive.namelist())
        for lib in ('marked', 'dompurify', 'highlight-js'):
            assert archive.read(f'common/vendor/licenses/{lib}.txt')
        if name.endswith('.xpi'):
            gecko = manifest['browser_specific_settings']['gecko']
            assert gecko['id'] == 'markdown-here-viewing-mode@blohojo'
            assert gecko['data_collection_permissions'] == {
                'required': ['none'], 'optional': ['personalCommunications']}
            assert set(manifest['background']) == {'page'}
        else:
            assert 'browser_specific_settings' not in manifest
            assert set(manifest['background']) == {'service_worker'}
        for icons in (manifest['icons'], manifest['action']['default_icon']):
            for size, path in icons.items():
                png = archive.read(path)
                assert png.startswith(b'\x89PNG\r\n\x1a\n')
                assert struct.unpack('>II', png[16:24]) == (int(size), int(size))
                assert png == (src / path).read_bytes()
        options = archive.read('common/options.html')
        assert b'paypalobjects.com' not in options
        assert b'https://www.paypal.com/cgi-bin/webscr' in options
        assert b'9PNMFUUB4WVGY' in options and b'https://markdown-here.com/about.html' in options

with TemporaryDirectory() as tmp:
    with ZipFile(dist / source) as archive:
        archive.extractall(tmp)
    subprocess.run([sys.executable, 'utils/build_release.py'], cwd=tmp, check=True)
    for name in packages + [source, 'SHA256SUMS.txt']:
        assert (dist / name).read_bytes() == (Path(tmp) / 'dist' / name).read_bytes(), name

print('Verified package contents and byte-for-byte rebuild from the review source ZIP.')
