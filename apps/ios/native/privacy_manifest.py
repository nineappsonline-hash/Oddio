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
