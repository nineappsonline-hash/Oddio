import importlib.util
import plistlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location(
    'verify_device', Path(__file__).resolve().parents[1] / 'native/verify-device.py')
device = importlib.util.module_from_spec(spec)
spec.loader.exec_module(device)


class DevicePackageTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.app = Path(self.directory.name)
        self.info = {
            'CFBundleSupportedPlatforms': ['iPhoneOS'],
            'CFBundleIdentifier': 'online.oddio.app',
            'CFBundleExecutable': 'App',
            'UIBackgroundModes': ['audio'],
        }
        (self.app / 'PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps({}))

    def verify(self):
        (self.app / 'Info.plist').write_bytes(plistlib.dumps(self.info))
        device.verify(self.app)

    @patch.object(device.subprocess, 'check_output', return_value='arm64\n')
    def test_accepts_production_device_build(self, lipo):
        self.verify()
        lipo.assert_called_once()

    def test_rejects_arm64_simulator_before_binary_check(self):
        self.info['CFBundleSupportedPlatforms'] = ['iPhoneSimulator']
        with self.assertRaisesRegex(ValueError, 'physical iPhone'):
            self.verify()

    def test_rejects_test_backend_and_transport_exceptions(self):
        for key, value in [('OddioStagingOrigin', 'https://test.vercel.app'),
                           ('OddioSimulatorAudioQA', True), ('NSAppTransportSecurity', {})]:
            with self.subTest(key=key):
                self.info[key] = value
                with self.assertRaisesRegex(ValueError, 'Test backend'):
                    self.verify()
                self.info.pop(key)

    @patch.object(device.subprocess, 'check_output', return_value='x86_64\n')
    def test_rejects_non_device_binary(self, lipo):
        with self.assertRaisesRegex(ValueError, 'ARM64'):
            self.verify()

    def test_requires_privacy_manifest(self):
        (self.app / 'PrivacyInfo.xcprivacy').unlink()
        with self.assertRaises(FileNotFoundError):
            self.verify()
