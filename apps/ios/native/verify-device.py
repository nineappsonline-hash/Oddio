"""Refuse to package simulator builds or test-backend configurations as device IPAs."""
import plistlib
import subprocess
import sys
from pathlib import Path


def verify(app):
    app = Path(app)
    with (app / 'Info.plist').open('rb') as stream:
        info = plistlib.load(stream)
    if info.get('CFBundleSupportedPlatforms') != ['iPhoneOS']:
        raise ValueError('Expected a physical iPhone build, not an iOS Simulator app')
    if info.get('CFBundleIdentifier') != 'online.oddio.app':
        raise ValueError('Unexpected Oddio bundle identifier')
    if any(key in info for key in ('OddioStagingOrigin', 'OddioSimulatorAudioQA', 'NSAppTransportSecurity')):
        raise ValueError('Test backend or transport exceptions present in device build')
    if 'audio' not in info.get('UIBackgroundModes', []):
        raise ValueError('Native background audio configuration missing')
    with (app / 'PrivacyInfo.xcprivacy').open('rb') as stream:
        plistlib.load(stream)
    executable = app / info['CFBundleExecutable']
    architectures = subprocess.check_output(['lipo', '-archs', str(executable)], text=True).split()
    if architectures != ['arm64']:
        raise ValueError(f'Expected device ARM64 binary, got {architectures}')
    print('PASS: physical iPhone ARM64, production API, background audio, privacy manifest')


if __name__ == '__main__':
    verify(sys.argv[1])
