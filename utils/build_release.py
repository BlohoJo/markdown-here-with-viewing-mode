"""Build unsigned Firefox and Chromium WebExtensions using only Python 3."""

from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src'
DIST = ROOT / 'dist'


def runtime_files():
    # Include only extension resources, never the test suite or store metadata.
    files = {'LICENSE': (ROOT / 'LICENSE').read_bytes()}
    for pattern in ('chrome/**/*', 'common/**/*', '_locales/*/messages.json'):
        for path in SRC.glob(pattern):
            name = path.relative_to(SRC).as_posix()
            if not path.is_file() or name.startswith('common/test/'):
                continue
            # Only the supplied fork PNGs are used. The legacy SVG artwork
            # remains in the repository for historical reference.
            if name.startswith('common/images/') and path.suffix != '.png':
                continue
            if path.name.startswith('.') or path.name in ('Thumbs.db', 'desktop.ini'):
                continue
            files[name] = path.read_bytes()
            if path.suffix == '.json':
                json.loads(files[name])
    for name, digest in json.loads((ROOT / 'utils/vendor-sha256.json').read_bytes()).items():
        if sha256(files[name]).hexdigest() != digest:
            raise ValueError(f'Vendored file differs from its reviewed release: {name}')
    return files


def write_archive(output, contents):
    with ZipFile(output, 'w') as archive:
        for name, data in sorted(contents.items()):
            # Fixed timestamps, permissions and file order for repeatable builds.
            entry = ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED)
    with ZipFile(output) as archive:
        if archive.testzip():
            raise ValueError(f'Invalid archive {output.name}')
    return output


def review_source(files):
    # Only include explicit build inputs, with the original two-browser manifest.
    contents = {('src/' + name if name != 'LICENSE' else name): data
                for name, data in files.items()}
    for name in ('src/manifest.json', 'utils/build_release.py', 'utils/vendor-sha256.json',
                 'utils/REVIEW.md', 'PRIVACY.md'):
        contents[name] = (ROOT / name).read_bytes()
    contents['README.md'] = contents['utils/REVIEW.md']
    version = json.loads(contents['src/manifest.json'])['version']
    return write_archive(DIST / f'markdown-here-viewing-mode-{version}-review-source.zip', contents)


def build(browser, suffix, files):
    manifest = json.loads((SRC / 'manifest.json').read_bytes())
    version = manifest['version']
    if not re.fullmatch(r'[0-9]+(?:\.[0-9]+){0,3}', version):
        raise ValueError(f'Invalid manifest version {version!r}')
    if 'key' in manifest or 'update_url' in manifest:
        raise ValueError('Unexpected Chrome Web Store identity or update URL')
    manifest['action'].pop('browser_style', None)
    if browser == 'firefox':
        del manifest['background']['service_worker']
        addon_id = manifest['browser_specific_settings']['gecko']['id']
        if not addon_id or addon_id == 'markdown-here-webext@adam.pritchard':
            raise ValueError('The fork needs a separate Firefox add-on ID')
    else:
        del manifest['background']['page']
        del manifest['browser_specific_settings']

    required = {
        'chrome/backgroundscript.js', 'chrome/contentscript.js',
        manifest['options_ui']['page'], f"_locales/{manifest['default_locale']}/messages.json",
        *manifest['icons'].values(), *manifest['action']['default_icon'].values(),
    }
    background_key = 'page' if browser == 'firefox' else 'service_worker'
    required.add(manifest['background'][background_key].split('#')[0])
    for script in manifest.get('content_scripts', []):
        required.update(script.get('js', []), script.get('css', []))
    missing = {name.lstrip('/') for name in required} - files.keys()
    if missing:
        raise ValueError(f'Missing extension resources: {sorted(missing)}')

    output = DIST / f'markdown-here-viewing-mode-{version}-{browser}.{suffix}'
    contents = files.copy()
    contents['manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()
    write_archive(output, contents)
    with ZipFile(output) as archive:
        if json.loads(archive.read('manifest.json')) != manifest:
            raise ValueError(f'Invalid package {output.name}')
    return output


if __name__ == '__main__':
    DIST.mkdir(exist_ok=True)
    resources = runtime_files()
    packages = [build('firefox', 'xpi', resources), build('chromium', 'zip', resources)]
    review_source(resources)
    checksums = ''.join(f'{sha256(p.read_bytes()).hexdigest()}  {p.name}\n' for p in packages)
    (DIST / 'SHA256SUMS.txt').write_bytes(checksums.encode())
    print(checksums, end='')
