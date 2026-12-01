import pathlib, plistlib, os, re
import xml.etree.ElementTree as ET
root = pathlib.Path("ios/App")
app = root / "App"
# Append to an existing compiled source, avoiding assumptions about Xcode groups.
delegate = app / "AppDelegate.swift"
delegate.write_text(delegate.read_text() + "\n" + "\n".join(p.read_text() for p in sorted(pathlib.Path("native").glob("*.swift"))))
story = app / "Base.lproj/Main.storyboard"
tree = ET.parse(story)
controllers = [element for element in tree.iter("viewController")
               if element.get("customClass") == "CAPBridgeViewController"]
if len(controllers) != 1:
    raise RuntimeError("Expected exactly one Capacitor controller")
controller = controllers[0]
controller.set("customClass", "OddioViewController")
controller.set("customModule", "App")
controller.set("customModuleProvider", "target")
tree.write(story, encoding="utf-8", xml_declaration=True)
# Fail before Xcode if generated storyboard is not well-formed.
ET.parse(story)
plist = app / "Info.plist"
with plist.open("rb") as f: data = plistlib.load(f)
data.pop("NSAppTransportSecurity", None)
data["UIBackgroundModes"] = sorted(set(data.get("UIBackgroundModes", []) + ["audio"]))
data["CFBundleURLTypes"] = data.get("CFBundleURLTypes", []) + [{"CFBundleURLName":"online.oddio.app","CFBundleURLSchemes":["oddio"]}]
staging = os.environ.get("ODDIO_STAGING_ORIGIN", "").strip()
if staging:
    simulator_local = (staging == "http://127.0.0.1:4317" and os.environ.get("ODDIO_SIMULATOR_LOCAL_API") == "1")
    if not simulator_local and not re.fullmatch(r"https://[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.vercel\.app", staging):
        raise RuntimeError("Invalid staging origin")
    data["OddioStagingOrigin"] = staging
    if simulator_local:
        # Explicit native audio test: only the isolated macOS simulator CI may opt in.
        if os.environ.get("ODDIO_SIMULATOR_AUDIO_QA") == "1":
            data["OddioSimulatorAudioQA"] = True
        # Only macOS simulator test: do not include HTTP exceptions in release.
        data["NSAppTransportSecurity"] = {"NSAllowsLocalNetworking": True,
            "NSExceptionDomains": {"127.0.0.1": {"NSExceptionAllowsInsecureHTTPLoads": True}}}
else:
    data.pop("OddioStagingOrigin", None)
    data.pop("OddioSimulatorAudioQA", None)
with plist.open("wb") as f: plistlib.dump(data, f)
