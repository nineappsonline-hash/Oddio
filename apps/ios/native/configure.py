import pathlib, plistlib, shutil, re
root = pathlib.Path("ios/App")
app = root / "App"
# Append to an existing compiled source, avoiding assumptions about Xcode groups.
delegate = app / "AppDelegate.swift"
delegate.write_text(delegate.read_text() + "\n" + "\n".join(p.read_text() for p in sorted(pathlib.Path("native").glob("*.swift"))))
story = app / "Base.lproj/Main.storyboard"
s = story.read_text()
s, count = re.subn(r'customClass="CAPBridgeViewController"[^>]*', 'customClass="OddioViewController" customModule="App" customModuleProvider="target"', s, count=1)
if count != 1: raise RuntimeError("Cannot locate Capacitor controller")
story.write_text(s)
plist = app / "Info.plist"
with plist.open("rb") as f: data = plistlib.load(f)
data["UIBackgroundModes"] = sorted(set(data.get("UIBackgroundModes", []) + ["audio"]))
data["CFBundleURLTypes"] = data.get("CFBundleURLTypes", []) + [{"CFBundleURLName":"online.oddio.app","CFBundleURLSchemes":["oddio"]}]
with plist.open("wb") as f: plistlib.dump(data, f)
