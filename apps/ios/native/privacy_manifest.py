import plistlib
from pathlib import Path

# First-party inventory; reconcile against server retention and SDK manifests before submission.
def collected(kind, linked, purposes):
    return {
        "NSPrivacyCollectedDataType": "NSPrivacyCollectedDataType" + kind,
        "NSPrivacyCollectedDataTypeLinked": linked,
        "NSPrivacyCollectedDataTypeTracking": False,
        "NSPrivacyCollectedDataTypePurposes": ["NSPrivacyCollectedDataTypePurpose" + p for p in purposes],
    }

manifest = {
    "NSPrivacyTracking": False,
    "NSPrivacyTrackingDomains": [],
    "NSPrivacyCollectedDataTypes": [
        collected("EmailAddress", True, ["AppFunctionality"]),
        collected("Name", True, ["AppFunctionality"]),
        collected("UserID", True, ["AppFunctionality"]),
        collected("ProductInteraction", True, ["AppFunctionality", "Analytics", "ProductPersonalization"]),
        collected("SearchHistory", True, ["AppFunctionality"]),
        collected("OtherUserContent", True, ["AppFunctionality"]),
    ],
    "NSPrivacyAccessedAPITypes": [
        {"NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategorySystemBootTime",
         "NSPrivacyAccessedAPITypeReasons": ["35F9.1"]},
    ],
}
if __name__ == "__main__":
    path = Path("ios/App/App/PrivacyInfo.xcprivacy")
    with path.open("wb") as stream:
        plistlib.dump(manifest, stream)
    with path.open("rb") as stream:
        assert plistlib.load(stream) == manifest

    # Register in the Xcode resources build phase before compilation/signing.
    project = Path("ios/App/App.xcodeproj/project.pbxproj")
    content = project.read_text()
    if "PrivacyInfo.xcprivacy in Resources" not in content:
        import re
        ref = "0DD100000000000000000001"
        build = "0DD100000000000000000002"
        if ref in content or build in content:
            raise RuntimeError("Privacy resource identifier collision")
        def insert_after(marker, addition):
            global content
            if content.count(marker) != 1:
                raise RuntimeError("Unexpected Xcode project layout: " + marker)
            content = content.replace(marker, marker + "\n" + addition, 1)
        insert_after("/* Begin PBXBuildFile section */",
            f"\t\t{build} /* PrivacyInfo.xcprivacy in Resources */ = {{isa = PBXBuildFile; fileRef = {ref} /* PrivacyInfo.xcprivacy */; }};")
        insert_after("/* Begin PBXFileReference section */",
            f"\t\t{ref} /* PrivacyInfo.xcprivacy */ = {{isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = \"<group>\"; }};")
        groups = list(re.finditer(r"(\b[0-9A-Fa-f]{24} /\* App \*/ = \{\s*isa = PBXGroup;\s*children = \()", content))
        if len(groups) != 1:
            raise RuntimeError("Expected one App source group")
        pos = groups[0].end()
        content = content[:pos] + f"\n\t\t\t\t{ref} /* PrivacyInfo.xcprivacy */," + content[pos:]
        phases = list(re.finditer(r"(isa = PBXResourcesBuildPhase;\s*buildActionMask = \d+;\s*files = \()", content))
        if len(phases) != 1:
            raise RuntimeError("Expected one app resource phase")
        pos = phases[0].end()
        content = content[:pos] + f"\n\t\t\t\t{build} /* PrivacyInfo.xcprivacy in Resources */," + content[pos:]
        project.write_text(content)
